import {
  haversineDistanceMeters,
  mapOsmTagsToCinemaType,
  normalizeTheatreName,
  validateIndiaCoordinates,
} from "./normalize.ts";
import { fetchOsmCinemasInState, fetchOsmCinemasNearCity } from "./sources/osm-overpass.ts";

export interface ImportSummary {
  importRunId: string;
  status: "COMPLETED" | "FAILED";
  recordsFetched: number;
  recordsStaged: number;
  duplicatesFlagged: number;
  errorCount: number;
}

export async function runOsmCityImport(params: {
  db: D1Database;
  cityId: string;
  adminUid: string;
  radiusMeters?: number;
}): Promise<ImportSummary> {
  const { db, cityId, adminUid, radiusMeters } = params;
  const city = await db
    .prepare("SELECT id, state_id, name, latitude, longitude FROM cities WHERE id = ?")
    .bind(cityId)
    .first<{ id: string; state_id: string; name: string; latitude: number | null; longitude: number | null }>();

  if (!city || city.latitude == null || city.longitude == null) {
    throw new Error("City not found or missing coordinates.");
  }

  const importRunId = crypto.randomUUID();
  await db
    .prepare("INSERT INTO import_runs (id, data_source_id, triggered_by_uid, status) VALUES (?, 'osm_overpass', ?, 'RUNNING')")
    .bind(importRunId, adminUid)
    .run();

  let recordsFetched = 0;
  let recordsStaged = 0;
  let duplicatesFlagged = 0;
  let errorCount = 0;

  try {
    const externalRecords = await fetchOsmCinemasNearCity({
      cityLat: city.latitude,
      cityLng: city.longitude,
      radiusMeters,
    });
    recordsFetched = externalRecords.length;

    const existingTheatres = await db
      .prepare("SELECT id, normalized_name, latitude, longitude, source_record_id FROM theatres WHERE city_id = ?")
      .bind(city.id)
      .all<{ id: string; normalized_name: string; latitude: number | null; longitude: number | null; source_record_id: string | null }>();

    for (const rec of externalRecords) {
      if (!validateIndiaCoordinates(rec.latitude, rec.longitude)) {
        errorCount += 1;
        await db
          .prepare("INSERT INTO import_errors (id, import_run_id, source_record_id, error_code, error_message) VALUES (?, ?, ?, 'INVALID_COORDINATES', 'Coordinates missing or outside India')")
          .bind(crypto.randomUUID(), importRunId, rec.sourceRecordId)
          .run();
        continue;
      }

      const normalizedName = normalizeTheatreName(rec.name);
      let duplicateId: string | null = null;
      for (const existing of existingTheatres.results) {
        if (existing.source_record_id === rec.sourceRecordId) {
          duplicateId = existing.id;
          break;
        }
        if (existing.normalized_name === normalizedName && existing.latitude != null && existing.longitude != null) {
          if (haversineDistanceMeters(existing.latitude, existing.longitude, rec.latitude!, rec.longitude!) <= 250) {
            duplicateId = existing.id;
            break;
          }
        }
      }
      if (duplicateId) duplicatesFlagged += 1;

      await db
        .prepare(
          `INSERT INTO theatre_staging (
            id, import_run_id, data_source_id, source_record_id, raw_payload_json,
            normalized_name, state_code, city_name, latitude, longitude, duplicate_of_theatre_id, review_status
          ) VALUES (?, ?, 'osm_overpass', ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        )
        .bind(
          crypto.randomUUID(),
          importRunId,
          rec.sourceRecordId,
          JSON.stringify({ ...rec, inferredCinemaType: mapOsmTagsToCinemaType(rec.tags), suggestedCityId: city.id, suggestedStateId: city.state_id }),
          normalizedName,
          city.state_id,
          rec.cityName ?? city.name,
          rec.latitude,
          rec.longitude,
          duplicateId
        )
        .run();
      recordsStaged += 1;
    }

    await db
      .prepare("UPDATE import_runs SET status = 'COMPLETED', records_fetched = ?, records_staged = ?, duplicates_flagged = ?, error_count = ?, finished_at = datetime('now') WHERE id = ?")
      .bind(recordsFetched, recordsStaged, duplicatesFlagged, errorCount, importRunId)
      .run();

    return { importRunId, status: "COMPLETED", recordsFetched, recordsStaged, duplicatesFlagged, errorCount };
  } catch (err) {
    errorCount += 1;
    await db
      .prepare("INSERT INTO import_errors (id, import_run_id, error_code, error_message) VALUES (?, ?, 'IMPORT_FAILED', ?)")
      .bind(crypto.randomUUID(), importRunId, (err instanceof Error ? err.message : "Unknown error").slice(0, 500))
      .run();
    await db
      .prepare("UPDATE import_runs SET status = 'FAILED', records_fetched = ?, records_staged = ?, duplicates_flagged = ?, error_count = ?, finished_at = datetime('now') WHERE id = ?")
      .bind(recordsFetched, recordsStaged, duplicatesFlagged, errorCount, importRunId)
      .run();
    return { importRunId, status: "FAILED", recordsFetched, recordsStaged, duplicatesFlagged, errorCount };
  }
}

export async function runOsmStateImport(params: {
  db: D1Database;
  stateCode: string;
  adminUid: string;
}): Promise<ImportSummary> {
  const stateCode = params.stateCode.toUpperCase();
  const importRunId = crypto.randomUUID();
  await params.db
    .prepare("INSERT INTO import_runs (id, data_source_id, triggered_by_uid, status) VALUES (?, 'osm_overpass', ?, 'RUNNING')")
    .bind(importRunId, params.adminUid)
    .run();

  let recordsFetched = 0;
  let recordsStaged = 0;
  let duplicatesFlagged = 0;
  let errorCount = 0;

  try {
    const cities = await params.db
      .prepare("SELECT id, name, latitude, longitude FROM cities WHERE state_id = ? AND latitude IS NOT NULL AND longitude IS NOT NULL")
      .bind(stateCode)
      .all<{ id: string; name: string; latitude: number; longitude: number }>();

    const existingTheatres = await params.db
      .prepare("SELECT id, normalized_name, latitude, longitude, source_record_id FROM theatres WHERE state_id = ?")
      .bind(stateCode)
      .all<{ id: string; normalized_name: string; latitude: number | null; longitude: number | null; source_record_id: string | null }>();

    const externalRecords = await fetchOsmCinemasInState(`IN-${stateCode}`);
    recordsFetched = externalRecords.length;

    const batchStmts: D1PreparedStatement[] = [];
    for (const rec of externalRecords) {
      if (!validateIndiaCoordinates(rec.latitude, rec.longitude)) {
        errorCount += 1;
        continue;
      }

      let nearestCity = cities.results[0];
      let bestDist = Infinity;
      for (const c of cities.results) {
        const d = haversineDistanceMeters(c.latitude, c.longitude, rec.latitude!, rec.longitude!);
        if (d < bestDist) {
          bestDist = d;
          nearestCity = c;
        }
      }

      const normalizedName = normalizeTheatreName(rec.name);
      let duplicateId: string | null = null;
      for (const existing of existingTheatres.results) {
        if (existing.source_record_id === rec.sourceRecordId) {
          duplicateId = existing.id;
          break;
        }
      }
      if (duplicateId) duplicatesFlagged += 1;

      batchStmts.push(
        params.db
          .prepare(
            `INSERT INTO theatre_staging (
              id, import_run_id, data_source_id, source_record_id, raw_payload_json,
              normalized_name, state_code, city_name, latitude, longitude, duplicate_of_theatre_id, review_status
            ) VALUES (?, ?, 'osm_overpass', ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
          )
          .bind(
            crypto.randomUUID(),
            importRunId,
            rec.sourceRecordId,
            JSON.stringify({
              ...rec,
              inferredCinemaType: mapOsmTagsToCinemaType(rec.tags),
              suggestedCityId: nearestCity?.id,
              suggestedStateId: stateCode,
            }),
            normalizedName,
            stateCode,
            rec.cityName ?? nearestCity?.name ?? stateCode,
            rec.latitude,
            rec.longitude,
            duplicateId
          )
      );
      recordsStaged += 1;
    }

    for (let i = 0; i < batchStmts.length; i += 50) {
      await params.db.batch(batchStmts.slice(i, i + 50));
    }

    await params.db
      .prepare("UPDATE import_runs SET status = 'COMPLETED', records_fetched = ?, records_staged = ?, duplicates_flagged = ?, error_count = ?, finished_at = datetime('now') WHERE id = ?")
      .bind(recordsFetched, recordsStaged, duplicatesFlagged, errorCount, importRunId)
      .run();

    return { importRunId, status: "COMPLETED", recordsFetched, recordsStaged, duplicatesFlagged, errorCount };
  } catch (err) {
    errorCount += 1;
    await params.db
      .prepare("UPDATE import_runs SET status = 'FAILED', records_fetched = ?, records_staged = ?, duplicates_flagged = ?, error_count = ?, finished_at = datetime('now') WHERE id = ?")
      .bind(recordsFetched, recordsStaged, duplicatesFlagged, errorCount, importRunId)
      .run();
    throw err;
  }
}
