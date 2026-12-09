import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";

const adminTheatresQuerySchema = z.object({
  filter: z.enum(["all", "unmapped", "mapped"]).optional(),
  sort: z.enum(["most_requested", "name", "recent"]).default("name"),
  state: z.string().trim().min(1).max(60).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function handleAdminTheatresList(
  db: D1Database,
  url: URL,
  corsHeaders: Record<string, string>
) {
  const parsed = adminTheatresQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid admin theatre query parameters.", 400, corsHeaders);
  }

  const { sort, state, q, limit, offset } = parsed.data;
  const effectiveFilter = parsed.data.filter ?? (sort === "most_requested" ? "unmapped" : "all");

  const clauses: string[] = ["1 = 1"];
  const bindings: unknown[] = [];

  if (effectiveFilter === "unmapped") {
    clauses.push("COALESCE(t.has_seat_map, 0) = 0");
  } else if (effectiveFilter === "mapped") {
    clauses.push("COALESCE(t.has_seat_map, 0) = 1");
  }

  if (state) {
    const cleanState = state.toUpperCase();
    const stateCode = cleanState.startsWith("IN-") ? cleanState.slice(3) : cleanState;
    clauses.push("(t.state_id = ? OR UPPER(COALESCE(t.state, '')) = ?)");
    bindings.push(stateCode, cleanState);
  }

  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push(
      "(t.normalized_name LIKE ? OR LOWER(t.name) LIKE ? OR LOWER(COALESCE(t.city, c.name, '')) LIKE ? OR LOWER(COALESCE(t.district, '')) LIKE ?)"
    );
    bindings.push(like, like, like, like);
  }

  const whereSql = clauses.join(" AND ");
  const fromSql = "FROM theatres t LEFT JOIN cities c ON c.id = t.city_id";
  const orderBy =
    sort === "most_requested"
      ? "COALESCE(t.request_count, 0) DESC, t.name ASC"
      : sort === "recent"
      ? "t.updated_at DESC, t.name ASC"
      : "t.name ASC";

  const [countRow, theatreRows] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS total ${fromSql} WHERE ${whereSql}`).bind(...bindings).first<{ total: number }>(),
    db
      .prepare(
        `SELECT t.id, t.osm_id, t.name, t.state_id,
                COALESCE(t.state, s.name) AS state,
                t.district, t.city_id,
                COALESCE(t.city, c.name, '') AS city,
                COALESCE(t.city, c.name, '') AS city_name,
                COALESCE(t.lat, t.latitude) AS lat,
                COALESCE(t.lng, t.longitude) AS lng,
                t.cinema_type, t.screen_count,
                COALESCE(t.has_seat_map, 0) AS has_seat_map,
                COALESCE(t.request_count, 0) AS request_count,
                t.verification_status, t.updated_at
         ${fromSql}
         LEFT JOIN states s ON s.id = t.state_id
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`
      )
      .bind(...bindings, limit, offset)
      .all(),
  ]);
  const total = Number(countRow?.total ?? 0);

  return jsonResponse(
    {
      ok: true,
      theatres: theatreRows.results,
      filter: effectiveFilter,
      sort,
      limit,
      offset,
      total,
    },
    200,
    corsHeaders
  );
}
