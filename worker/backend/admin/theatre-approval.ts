import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";
import { mapOsmTagsToCinemaType, normalizeTheatreName } from "../processing/normalizer.ts";
import { writeAuditLog } from "./audit-logs.ts";

const stagingReviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  cityId: z.string().trim().min(2).max(80).optional(),
  cinemaType: z
    .enum(["MULTIPLEX", "SINGLE_SCREEN", "PREMIUM", "LUXURY", "IMAX", "4DX", "INDEPENDENT", "RURAL"])
    .optional(),
});

export async function handleListStaging(
  db: D1Database,
  status: string,
  corsHeaders: Record<string, string>
) {
  const staged = await db
    .prepare("SELECT * FROM theatre_staging WHERE review_status = ? ORDER BY created_at DESC LIMIT 50")
    .bind(status)
    .all();
  return jsonResponse({ ok: true, staging: staged.results }, 200, corsHeaders);
}

export async function handleReviewStaging(
  db: D1Database,
  stagingId: string,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = stagingReviewSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid review payload.", 400, corsHeaders);
  }

  const row = await db
    .prepare("SELECT * FROM theatre_staging WHERE id = ?")
    .bind(stagingId)
    .first<{ id: string; data_source_id: string; source_record_id: string; raw_payload_json: string }>();

  if (!row) {
    return errorResponse("NOT_FOUND", "Staged theatre record not found.", 404, corsHeaders);
  }

  if (parsed.data.decision === "REJECT") {
    await db.prepare("UPDATE theatre_staging SET review_status = 'REJECTED' WHERE id = ?").bind(stagingId).run();
    await writeAuditLog(db, {
      actorUid: adminUid,
      action: "REJECT_STAGED_THEATRE",
      targetType: "theatre_staging",
      targetId: stagingId,
    });
    return jsonResponse({ ok: true, status: "REJECTED" }, 200, corsHeaders);
  }

  const payload = JSON.parse(row.raw_payload_json) as {
    name: string;
    address: string;
    area?: string;
    postalCode?: string;
    latitude?: number;
    longitude?: number;
    operatorName?: string;
    screenCount?: number;
    tags?: Record<string, string | undefined>;
    suggestedCityId?: string;
    suggestedStateId?: string;
  };

  const targetCityId = parsed.data.cityId ?? payload.suggestedCityId;
  if (!targetCityId || !payload.suggestedStateId) {
    return errorResponse("VALIDATION_ERROR", "cityId is required to approve staged theatre.", 400, corsHeaders);
  }

  const theatreId = crypto.randomUUID();
  const cinemaType = parsed.data.cinemaType ?? mapOsmTagsToCinemaType(payload.tags ?? {});

  await db
    .prepare(
      `INSERT INTO theatres (
        id, name, normalized_name, state_id, city_id, area, address, postal_code,
        latitude, longitude, operator_name, cinema_type, screen_count,
        data_source_id, source_record_id, source_attribution,
        verification_status, verified_by_uid, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '© OpenStreetMap contributors (ODbL)', 'VERIFIED', ?, datetime('now'))`
    )
    .bind(
      theatreId,
      payload.name,
      normalizeTheatreName(payload.name),
      payload.suggestedStateId,
      targetCityId,
      payload.area ?? null,
      payload.address,
      payload.postalCode ?? null,
      payload.latitude ?? null,
      payload.longitude ?? null,
      payload.operatorName ?? null,
      cinemaType,
      payload.screenCount ?? 1,
      row.data_source_id,
      row.source_record_id,
      adminUid
    )
    .run();

  await db.prepare("UPDATE theatre_staging SET review_status = 'APPROVED' WHERE id = ?").bind(stagingId).run();
  await writeAuditLog(db, {
    actorUid: adminUid,
    action: "APPROVE_STAGED_THEATRE",
    targetType: "theatre",
    targetId: theatreId,
  });

  return jsonResponse({ ok: true, status: "APPROVED", theatreId }, 200, corsHeaders);
}
