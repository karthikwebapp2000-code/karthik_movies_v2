import { jsonResponse } from "../../lib/http.ts";

export async function handleTheatreScreensRequest(
  db: D1Database,
  theatreId: string,
  corsHeaders: Record<string, string>
) {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.theatre_id, s.name, s.screen_type, s.orientation, s.total_seats, s.active_layout_version_id
       FROM screens s
       JOIN theatres t ON t.id = s.theatre_id
       WHERE s.theatre_id = ? AND s.is_active = 1 AND t.verification_status = 'VERIFIED'
       ORDER BY s.name ASC`
    )
    .bind(theatreId)
    .all();
  return jsonResponse({ ok: true, screens: results }, 200, corsHeaders);
}
