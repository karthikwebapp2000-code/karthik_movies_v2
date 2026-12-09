import type { MultiTierSeatLayout } from "../../../shared/seat-layout-pattern.ts";
import { errorResponse, jsonResponse } from "../../lib/http.ts";
import {
  normalizeAndValidateSeats,
  resolveSeatLayoutPayload,
  type NormalizedSeatRecord,
} from "../processing/validator.ts";

/**
 * Builds D1 statements to insert seat rows in chunks of 8 (80 bound params, safely within D1's 100-param limit).
 */
export function buildBatchedSeatInsertStatements(
  db: D1Database,
  layoutVersionId: string,
  seats: NormalizedSeatRecord[]
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  const CHUNK_SIZE = 8;
  for (let i = 0; i < seats.length; i += CHUNK_SIZE) {
    const chunk = seats.slice(i, i + CHUNK_SIZE);
    const placeholders = chunk.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
    const params: unknown[] = [];
    for (const seat of chunk) {
      params.push(
        seat.id,
        layoutVersionId,
        seat.rowLabel,
        seat.seatNumber,
        seat.seatCode,
        seat.gridRow,
        seat.gridCol,
        seat.category,
        seat.basePricePaise,
        seat.isAccessible
      );
    }
    stmts.push(
      db
        .prepare(
          `INSERT INTO seats (id, layout_version_id, row_label, seat_number, seat_code, grid_row, grid_col, category, base_price_paise, is_accessible) VALUES ${placeholders}`
        )
        .bind(...params)
    );
  }
  return stmts;
}

export function buildPersistScreenLayoutStatements(params: {
  db: D1Database;
  screenId: string;
  theatreId: string;
  adminUid: string;
  versionNumber: number;
  rowsCount: number;
  colsCount: number;
  seats: NormalizedSeatRecord[];
  multiTierLayout: MultiTierSeatLayout;
  publishImmediately: boolean;
}): { layoutVersionId: string; statements: D1PreparedStatement[] } {
  const {
    db,
    screenId,
    theatreId,
    adminUid,
    versionNumber,
    rowsCount,
    colsCount,
    seats,
    multiTierLayout,
    publishImmediately,
  } = params;

  const layoutVersionId = crypto.randomUUID();
  const verificationStatus = publishImmediately ? "VERIFIED" : "PENDING";
  const layoutJson = JSON.stringify(multiTierLayout);

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO seat_layout_versions (id, screen_id, version_number, rows_count, cols_count, verification_status, created_by_uid) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(layoutVersionId, screenId, versionNumber, rowsCount, colsCount, verificationStatus, adminUid),
    ...buildBatchedSeatInsertStatements(db, layoutVersionId, seats),
  ];

  if (publishImmediately) {
    statements.push(
      db
        .prepare(
          `INSERT INTO seat_layouts (
            id, screen_id, theatre_id, screen_name, screen_position, numbering_direction,
            layout_json, total_seats, created_by_uid, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          ON CONFLICT(screen_id) DO UPDATE SET
            screen_name = excluded.screen_name,
            screen_position = excluded.screen_position,
            numbering_direction = excluded.numbering_direction,
            layout_json = excluded.layout_json,
            total_seats = excluded.total_seats,
            updated_at = datetime('now')`
        )
        .bind(
          crypto.randomUUID(),
          screenId,
          theatreId,
          multiTierLayout.screenName,
          multiTierLayout.screenPosition,
          multiTierLayout.numberingDirection,
          layoutJson,
          seats.length,
          adminUid
        ),
      db
        .prepare(
          `UPDATE screens
           SET active_layout_version_id = ?,
               total_seats = ?,
               screen_position = ?,
               numbering_direction = ?,
               layout_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(
          layoutVersionId,
          seats.length,
          multiTierLayout.screenPosition,
          multiTierLayout.numberingDirection,
          layoutJson,
          screenId
        ),
      db
        .prepare("UPDATE theatres SET has_seat_map = 1, updated_at = datetime('now') WHERE id = ?")
        .bind(theatreId)
    );
  }

  return { layoutVersionId, statements };
}

export async function handleSaveSeatLayout(
  db: D1Database,
  screenId: string,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const screenRow = await db
    .prepare("SELECT id, theatre_id, name FROM screens WHERE id = ?")
    .bind(screenId)
    .first<{ id: string; theatre_id: string; name: string }>();

  if (!screenRow) {
    return errorResponse("NOT_FOUND", "Screen not found.", 404, corsHeaders);
  }

  const resolved = resolveSeatLayoutPayload(body, screenRow.name);
  if (!resolved.ok) {
    return errorResponse("VALIDATION_ERROR", resolved.error, 400, corsHeaders);
  }

  const normalized = normalizeAndValidateSeats(resolved.data);
  if (!normalized.ok) {
    return errorResponse("VALIDATION_ERROR", normalized.error, 400, corsHeaders);
  }

  const maxVerRow = await db
    .prepare("SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM seat_layout_versions WHERE screen_id = ?")
    .bind(screenId)
    .first<{ max_ver: number }>();

  const versionNumber = (maxVerRow?.max_ver ?? 0) + 1;
  const verificationStatus = resolved.data.publishImmediately ? "VERIFIED" : "PENDING";

  const { layoutVersionId, statements } = buildPersistScreenLayoutStatements({
    db,
    screenId,
    theatreId: screenRow.theatre_id,
    adminUid,
    versionNumber,
    rowsCount: resolved.data.rowsCount,
    colsCount: resolved.data.colsCount,
    seats: normalized.seats,
    multiTierLayout: resolved.multiTierLayout,
    publishImmediately: resolved.data.publishImmediately,
  });

  statements.push(
    db
      .prepare(
        "INSERT INTO audit_logs (id, actor_uid, actor_role, action, target_type, target_id, metadata_json) VALUES (?, ?, 'admin', 'SAVE_SEAT_LAYOUT', 'seat_layout_version', ?, ?)"
      )
      .bind(
        crypto.randomUUID(),
        adminUid,
        layoutVersionId,
        JSON.stringify({
          screenId,
          theatreId: screenRow.theatre_id,
          versionNumber,
          totalSeats: normalized.seats.length,
        })
      )
  );

  await db.batch(statements);
  return jsonResponse(
    {
      ok: true,
      layoutVersionId,
      versionNumber,
      totalSeats: normalized.seats.length,
      verificationStatus,
      multiTierLayout: resolved.multiTierLayout,
    },
    201,
    corsHeaders
  );
}
