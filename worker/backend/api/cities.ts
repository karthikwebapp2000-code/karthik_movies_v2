import { jsonResponse } from "../../lib/http.ts";

export async function handleStatesRequest(db: D1Database, corsHeaders: Record<string, string>) {
  const { results } = await db
    .prepare(
      "SELECT id, name, slug, type, ('IN-' || id) AS iso_code FROM states WHERE is_active = 1 ORDER BY name ASC"
    )
    .all();
  return jsonResponse({ ok: true, states: results }, 200, corsHeaders);
}

export async function handleCitiesRequest(
  db: D1Database,
  stateCode: string | undefined,
  corsHeaders: Record<string, string>
) {
  const stmt = stateCode
    ? db
        .prepare(
          "SELECT id, state_id, name, slug, latitude, longitude FROM cities WHERE is_active = 1 AND state_id = ? ORDER BY name ASC"
        )
        .bind(stateCode.toUpperCase())
    : db.prepare(
        "SELECT id, state_id, name, slug, latitude, longitude FROM cities WHERE is_active = 1 ORDER BY name ASC LIMIT 100"
      );
  const { results } = await stmt.all();
  return jsonResponse({ ok: true, cities: results }, 200, corsHeaders);
}
