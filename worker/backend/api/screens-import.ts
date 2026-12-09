import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";
import { normalizeTheatreName } from "../../lib/normalize.ts";
import type { MultiTierSeatLayout } from "../../../shared/seat-layout-pattern.ts";

const importRowSchema = z.object({
  label: z.string().trim().min(1).max(6),
  elevation: z.number().optional().default(0.2),
  seats: z.array(z.number().int().min(0).max(2)).min(1).max(60),
});

export const screenImportSchema = z.object({
  theatreName: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(80),
  area: z.string().trim().max(80).optional(),
  state: z.string().trim().max(40).default("IN-TN"),
  screenName: z.string().trim().min(1).max(60),
  soundSpec: z.string().trim().max(60).optional(),
  projection: z.string().trim().max(60).optional(),
  rows: z.array(importRowSchema).min(1).max(45),
});

function resolveScreenType(soundSpec?: string, projection?: string): string {
  const combined = `${soundSpec ?? ""} ${projection ?? ""}`.toLowerCase();
  if (combined.includes("imax")) return "IMAX";
  if (combined.includes("4dx")) return "4DX";
  if (combined.includes("atmos")) return "DOLBY_ATMOS";
  if (combined.includes("3d")) return "3D";
  return "2D";
}

export async function handleScreenImport(
  db: D1Database,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = screenImportSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid screen import payload.", 400, corsHeaders);
  }

  const data = parsed.data;
  const rawState = data.state.trim().toUpperCase();
  const stateId = rawState.startsWith("IN-") ? rawState.slice(3) : rawState;
  const normalizedName = normalizeTheatreName(data.theatreName);

  const existingTheatre = await db
    .prepare("SELECT id FROM theatres WHERE normalized_name = ? AND LOWER(COALESCE(city, '')) = LOWER(?) LIMIT 1")
    .bind(normalizedName, data.city)
    .first<{ id: string }>();

  let theatreId = existingTheatre?.id;
  if (!theatreId) {
    theatreId = crypto.randomUUID();
    const cityId = `city-${stateId.toLowerCase()}-default`;
    await db
      .prepare("INSERT OR IGNORE INTO cities (id, state_id, name, slug) VALUES (?, ?, ?, ?)")
      .bind(cityId, stateId, data.city, data.city.toLowerCase().replace(/[^a-z0-9]+/g, "-"))
      .run();

    await db
      .prepare(
        `INSERT INTO theatres (
          id, name, normalized_name, state_id, state, city_id, city, area, address,
          cinema_type, screen_count, data_source_id, source_attribution,
          verification_status, has_seat_map, request_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'MULTIPLEX', 1, 'manual_admin', 'KARTHIK.MOVIES', 'VERIFIED', 1, 0)`
      )
      .bind(
        theatreId,
        data.theatreName,
        normalizedName,
        stateId,
        stateId,
        cityId,
        data.city,
        data.area ?? null,
        [data.area, data.city, stateId].filter(Boolean).join(", ")
      )
      .run();
  }

  const capacity = data.rows.reduce(
    (sum, r) => sum + r.seats.filter((s) => s === 1 || s === 2).length,
    0
  );

  const multiTierLayout: MultiTierSeatLayout = {
    screenName: data.screenName,
    screenPosition: "front",
    numberingDirection: "ltr",
    tiers: [
      {
        name: "Main Hall",
        elevation: "lower",
        rows: data.rows.map((r) => {
          let num = 1;
          return {
            rowLabel: r.label.toUpperCase(),
            seats: r.seats.map((s) => (s === 0 ? null : num++)),
          };
        }),
      },
    ],
  };

  const screenId = crypto.randomUUID();
  const layoutVersionId = crypto.randomUUID();
  const colsCount = Math.max(1, ...data.rows.map((r) => r.seats.length));
  const layoutJson = JSON.stringify(multiTierLayout);
  const screenType = resolveScreenType(data.soundSpec, data.projection);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO screens (id, theatre_id, name, screen_type, orientation, total_seats, active_layout_version_id, layout_json) VALUES (?, ?, ?, ?, 'FRONT_SCREEN', ?, ?, ?)"
      )
      .bind(screenId, theatreId, data.screenName, screenType, capacity, layoutVersionId, layoutJson),
    db
      .prepare(
        "INSERT INTO seat_layouts (id, screen_id, theatre_id, screen_name, screen_position, numbering_direction, layout_json, total_seats, created_by_uid) VALUES (?, ?, ?, ?, 'front', 'ltr', ?, ?, 'import')"
      )
      .bind(crypto.randomUUID(), screenId, theatreId, data.screenName, layoutJson, capacity),
    db
      .prepare(
        "INSERT INTO seat_layout_versions (id, screen_id, version_number, rows_count, cols_count, verification_status, created_by_uid) VALUES (?, ?, 1, ?, ?, 'VERIFIED', 'import')"
      )
      .bind(layoutVersionId, screenId, data.rows.length, colsCount),
    db
      .prepare("UPDATE theatres SET has_seat_map = 1, updated_at = datetime('now') WHERE id = ?")
      .bind(theatreId),
  ];

  // Keep every D1 statement under 15 bound parameters (10 params per seat) and batch in chunks of 25
  data.rows.forEach((row, rIdx) => {
    let seatNum = 1;
    row.seats.forEach((cell, cIdx) => {
      if (cell === 0) return;
      const numStr = String(seatNum++);
      const rowLabel = row.label.toUpperCase();
      stmts.push(
        db
          .prepare(
            "INSERT INTO seats (id, layout_version_id, row_label, seat_number, seat_code, grid_row, grid_col, category, base_price_paise, is_accessible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)"
          )
          .bind(
            crypto.randomUUID(),
            layoutVersionId,
            rowLabel,
            numStr,
            `${rowLabel}${numStr}`,
            rIdx,
            cIdx,
            cell === 2 ? "RECLINER" : "REGULAR"
          )
      );
    });
  });

  for (let i = 0; i < stmts.length; i += 25) {
    await db.batch(stmts.slice(i, i + 25));
  }

  return jsonResponse(
    { ok: true, theatreId, screenId, capacity, screenName: data.screenName },
    201,
    corsHeaders
  );
}

const parseImageSchema = z.object({
  imageBase64: z.string().min(10),
  mimeType: z.string().trim().min(3).default("image/png"),
});

export async function handlePublicParseImage(
  geminiApiKey: string | undefined,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = parseImageSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "imageBase64 is required.", 400, corsHeaders);
  }

  if (!geminiApiKey) {
    return jsonResponse(
      {
        ok: true,
        source: "fallback",
        rows: [],
        message: "GEMINI_API_KEY is not configured; returning empty grid template.",
      },
      200,
      corsHeaders
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    geminiApiKey
  )}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: 'Extract the cinema seat layout from this image as JSON: { "rows": [{ "label": "A", "elevation": 0.2, "seats": [1, 1, 0, 1] }] } where 0 = aisle gap, 1 = regular seat, 2 = recliner/VIP.',
            },
            { inline_data: { mime_type: parsed.data.mimeType, data: parsed.data.imageBase64 } },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });

  if (!res.ok) {
    return errorResponse("UPSTREAM_ERROR", `Gemini API returned ${res.status}.`, 502, corsHeaders);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{"rows":[]}';
  const parsedRows = JSON.parse(rawText) as { rows?: unknown[] };
  return jsonResponse({ ok: true, source: "gemini-2.5-flash", rows: parsedRows.rows ?? [] }, 200, corsHeaders);
}
