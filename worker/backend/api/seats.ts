import { errorResponse, jsonResponse } from "../../lib/http.ts";

export async function handleScreenLayoutRequest(
  db: D1Database,
  screenId: string,
  corsHeaders: Record<string, string>
) {
  const screen = await db
    .prepare(
      `SELECT s.id, s.name, s.screen_type, s.orientation, s.screen_position, s.numbering_direction,
              s.active_layout_version_id, COALESCE(sl.layout_json, s.layout_json) AS layout_json
       FROM screens s
       LEFT JOIN seat_layouts sl ON sl.screen_id = s.id
       WHERE s.id = ? AND s.is_active = 1`
    )
    .bind(screenId)
    .first<{
      id: string;
      name: string;
      screen_type: string;
      orientation: string;
      screen_position?: string | null;
      numbering_direction?: string | null;
      active_layout_version_id: string | null;
      layout_json?: string | null;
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

  let multiTierLayout: unknown = null;
  if (screen.layout_json) {
    try {
      multiTierLayout = JSON.parse(screen.layout_json);
    } catch {
      multiTierLayout = null;
    }
  }

  return jsonResponse(
    { ok: true, screen, layoutVersion: version, seats: seats.results, multiTierLayout },
    200,
    corsHeaders
  );
}
