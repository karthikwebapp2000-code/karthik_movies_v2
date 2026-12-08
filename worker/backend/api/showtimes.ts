import { jsonResponse } from "../../lib/http.ts";

export async function handleShowtimesRequest(
  db: D1Database,
  url: URL,
  corsHeaders: Record<string, string>
) {
  const movieId = url.searchParams.get("movieId");
  const theatreId = url.searchParams.get("theatreId");
  const clauses = ["s.is_published = 1"];
  const bindings: unknown[] = [];

  if (movieId) {
    clauses.push("s.movie_id = ?");
    bindings.push(movieId);
  }
  if (theatreId) {
    clauses.push("s.theatre_id = ?");
    bindings.push(theatreId);
  }

  const { results } = await db
    .prepare(
      `SELECT s.id, s.movie_id, s.theatre_id, s.screen_id, s.starts_at, s.language, s.format,
              s.source_name, s.last_updated_at, COALESCE(p.status, 'UNCONFIGURED') AS provider_status
       FROM showtimes s
       LEFT JOIN provider_integrations p ON p.id = s.provider_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY s.starts_at ASC LIMIT 100`
    )
    .bind(...bindings)
    .all();

  return jsonResponse({ ok: true, showtimes: results }, 200, corsHeaders);
}
