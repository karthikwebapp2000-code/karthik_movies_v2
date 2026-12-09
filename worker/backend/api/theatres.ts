import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";

const theatreQuerySchema = z.object({
  state: z.string().trim().min(2).max(4).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  type: z
    .enum(["MULTIPLEX", "SINGLE_SCREEN", "PREMIUM", "LUXURY", "IMAX", "4DX", "INDEPENDENT", "RURAL"])
    .optional(),
  mappedOnly: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(1000),
  offset: z.coerce.number().int().min(0).default(0),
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
  const { state, city, q, type, mappedOnly, limit, offset } = parsed.data;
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
    clauses.push("c.slug = ?");
    bindings.push(city.toLowerCase());
  }
  if (type) {
    clauses.push("t.cinema_type = ?");
    bindings.push(type);
  }
  if (q) {
    clauses.push("(t.normalized_name LIKE ? OR t.area LIKE ?)");
    const like = `%${q.toLowerCase()}%`;
    bindings.push(like, like);
  }

  const sql = `
    SELECT t.id, t.name, t.state_id, COALESCE(t.state, '') AS state, t.district, t.city_id,
           COALESCE(t.city, c.name, '') AS city_name, t.area, t.address,
           t.latitude, t.longitude, t.cinema_type, t.screen_count,
           COALESCE(t.has_seat_map, 0) AS has_seat_map,
           COALESCE(t.request_count, 0) AS request_count,
           t.source_attribution, t.updated_at
    FROM theatres t
    LEFT JOIN cities c ON c.id = t.city_id
    WHERE ${clauses.join(" AND ")}
    ORDER BY COALESCE(t.has_seat_map, 0) DESC, t.name ASC
    LIMIT ? OFFSET ?
  `;
  bindings.push(limit, offset);
  const { results } = await db.prepare(sql).bind(...bindings).all();
  return jsonResponse({ ok: true, theatres: results, limit, offset }, 200, corsHeaders);
}
