import { errorResponse, jsonResponse } from "../../lib/http.ts";

export async function handleScreenLayoutRequest(
  db: D1Database,
  screenId: string,
  corsHeaders: Record<string, string>
) {
  const screen = await db
    .prepare(
      "SELECT id, name, screen_type, orientation, active_layout_version_id FROM screens WHERE id = ? AND is_active = 1"
    )
    .bind(screenId)
    .first<{
      id: string;
      name: string;
      screen_type: string;
      orientation: string;
      active_layout_version_id: string | null;
    }>();

  if (!screen || !screen.active_layout_version_id) {
    return errorResponse("NOT_FOUND", "No active seat layout found for this screen.", 404, corsHeaders);
  }

  const version = await db
    .prepare(
      "SELECT id, version_number, rows_count, cols_count, verification_status FROM seat_layout_versions WHERE id = ?"
    )
    .bind(screen.active_layout_version_id)
    .first();

  const seats = await db
    .prepare(
      "SELECT id, row_label, seat_number, seat_code, grid_row, grid_col, category, base_price_paise, is_accessible FROM seats WHERE layout_version_id = ? ORDER BY grid_row ASC, grid_col ASC"
    )
    .bind(screen.active_layout_version_id)
    .all();

  return jsonResponse({ ok: true, screen, layoutVersion: version, seats: seats.results }, 200, corsHeaders);
}
