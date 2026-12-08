import { errorResponse, jsonResponse } from "../../lib/http.ts";

export async function handleMoviesListRequest(
  db: D1Database,
  url: URL,
  corsHeaders: Record<string, string>
) {
  const status = url.searchParams.get("status");
  const stmt = status
    ? db
        .prepare(
          "SELECT id, title, original_title, slug, poster_url, languages_json, genres_json, runtime_minutes, age_rating, release_date, status FROM movies WHERE is_published = 1 AND status = ? ORDER BY release_date DESC LIMIT 50"
        )
        .bind(status)
    : db.prepare(
        "SELECT id, title, original_title, slug, poster_url, languages_json, genres_json, runtime_minutes, age_rating, release_date, status FROM movies WHERE is_published = 1 ORDER BY release_date DESC LIMIT 50"
      );
  const { results } = await stmt.all();
  return jsonResponse({ ok: true, movies: results }, 200, corsHeaders);
}

export async function handleMovieDetailsRequest(
  db: D1Database,
  movieId: string,
  corsHeaders: Record<string, string>
) {
  const movie = await db
    .prepare("SELECT * FROM movies WHERE id = ? AND is_published = 1")
    .bind(movieId)
    .first();
  if (!movie) {
    return errorResponse("NOT_FOUND", "Movie not found.", 404, corsHeaders);
  }
  return jsonResponse({ ok: true, movie }, 200, corsHeaders);
}
