import { errorResponse, jsonResponse } from "../../lib/http.ts";
import { createSeatLayoutSchema, normalizeAndValidateSeats } from "../processing/validator.ts";

export async function handleSaveSeatLayout(
  db: D1Database,
  screenId: string,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = createSeatLayoutSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid seat layout payload.", 400, corsHeaders);
  }
  const normalized = normalizeAndValidateSeats(parsed.data);
  if (!normalized.ok) {
    return errorResponse("VALIDATION_ERROR", normalized.error, 400, corsHeaders);
  }

  const maxVerRow = await db
    .prepare("SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM seat_layout_versions WHERE screen_id = ?")
    .bind(screenId)
    .first<{ max_ver: number }>();

  const versionNumber = (maxVerRow?.max_ver ?? 0) + 1;
  const layoutVersionId = crypto.randomUUID();
  const verificationStatus = parsed.data.publishImmediately ? "VERIFIED" : "PENDING";

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO seat_layout_versions (id, screen_id, version_number, rows_count, cols_count, verification_status, created_by_uid) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(
        layoutVersionId,
        screenId,
        versionNumber,
        parsed.data.rowsCount,
        parsed.data.colsCount,
        verificationStatus,
        adminUid
      ),
  ];

  for (const seat of normalized.seats) {
    statements.push(
      db
        .prepare(
          "INSERT INTO seats (id, layout_version_id, row_label, seat_number, seat_code, grid_row, grid_col, category, base_price_paise, is_accessible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(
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
        )
    );
  }

  if (parsed.data.publishImmediately) {
    statements.push(
      db
        .prepare("UPDATE screens SET active_layout_version_id = ?, total_seats = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(layoutVersionId, normalized.seats.length, screenId)
    );
  }

  statements.push(
    db
      .prepare(
        "INSERT INTO audit_logs (id, actor_uid, actor_role, action, target_type, target_id, metadata_json) VALUES (?, ?, 'admin', 'SAVE_SEAT_LAYOUT', 'seat_layout_version', ?, ?)"
      )
      .bind(
        crypto.randomUUID(),
        adminUid,
        layoutVersionId,
        JSON.stringify({ screenId, versionNumber, totalSeats: normalized.seats.length })
      )
  );

  await db.batch(statements);
  return jsonResponse(
    { ok: true, layoutVersionId, versionNumber, totalSeats: normalized.seats.length, verificationStatus },
    201,
    corsHeaders
  );
}
