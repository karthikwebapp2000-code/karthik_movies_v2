import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";

const theatreQuerySchema = z.object({
  state: z.string().trim().min(2).max(4).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  // `q` remains an alias for compatibility with existing clients.
  search: z.string().trim().min(1).max(80).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  type: z
    .enum(["MULTIPLEX", "SINGLE_SCREEN", "PREMIUM", "LUXURY", "IMAX", "4DX", "INDEPENDENT", "RURAL"])
    .optional(),
  mappedOnly: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(24),
  // Keep supporting legacy offset-based clients while page is the standard interface.
  offset: z.coerce.number().int().min(0).optional(),
});

export async function handleTheatresSearchRequest(
  db: D1Database,
  url: URL,
  corsHeaders: Record<string, string>
) {
  const parsed = theatreQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid theatre search parameters.", 400, corsHeaders);
  }
  const { state, city, type, mappedOnly, page, limit, offset: requestedOffset } = parsed.data;
  const search = parsed.data.search ?? parsed.data.q;
  const clauses = ["t.verification_status = 'VERIFIED'"];
  const bindings: unknown[] = [];

  if (mappedOnly === "1" || mappedOnly === "true") {
    clauses.push("COALESCE(t.has_seat_map, 0) = 1");
  }

  if (state) {
    clauses.push("t.state_id = ?");
    bindings.push(state.toUpperCase());
  }
  if (city) {
    // Match the denormalized OSM city first, then the relational city name. For legacy
    // OSM rows without either city value, address matching is a best-effort fallback.
    clauses.push(`(
      LOWER(COALESCE(NULLIF(TRIM(t.city), ''), c.name, '')) = LOWER(?)
      OR (NULLIF(TRIM(t.city), '') IS NULL AND LOWER(COALESCE(t.address, '')) LIKE ?)
      OR c.slug = ?
    )`);
    bindings.push(city, `%${city.toLowerCase()}%`, city.toLowerCase());
  }
  if (type) {
    clauses.push("t.cinema_type = ?");
    bindings.push(type);
  }
  if (search) {
    clauses.push("(LOWER(t.name) LIKE ? OR t.normalized_name LIKE ?)");
    const like = `%${search.toLowerCase()}%`;
    bindings.push(like, like);
  }

  const whereSql = clauses.join(" AND ");
  const fromSql = "FROM theatres t LEFT JOIN cities c ON c.id = t.city_id";
  const offset = requestedOffset ?? (page - 1) * limit;
  const [countRow, theatreRows] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS total ${fromSql} WHERE ${whereSql}`).bind(...bindings).first<{ total: number }>(),
    db
      .prepare(
        `SELECT t.id, t.name, t.state_id, COALESCE(t.state, '') AS state, t.district, t.city_id,
                COALESCE(t.city, c.name, '') AS city_name, t.area, t.address,
                t.latitude, t.longitude, t.cinema_type, t.screen_count,
                COALESCE(t.has_seat_map, 0) AS has_seat_map,
                COALESCE(t.request_count, 0) AS request_count,
                t.source_attribution, t.updated_at
         ${fromSql}
         WHERE ${whereSql}
         ORDER BY COALESCE(t.has_seat_map, 0) DESC, t.name ASC
         LIMIT ? OFFSET ?`
      )
      .bind(...bindings, limit, offset)
      .all(),
  ]);
  const total = Number(countRow?.total ?? 0);
  return jsonResponse(
    { ok: true, theatres: theatreRows.results, total, page, limit, offset, totalPages: Math.ceil(total / limit) },
    200,
    corsHeaders
  );
}
