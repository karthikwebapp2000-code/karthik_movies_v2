import { z } from "zod";
import {
  bulkImportScreensSchema,
  flattenMultiTierLayout,
  multiTierSeatLayoutSchema,
  type MultiTierSeatLayout,
} from "../../../shared/seat-layout-pattern.ts";
import { errorResponse, jsonResponse } from "../../lib/http.ts";
import { normalizeAndValidateSeats, resolveSeatLayoutPayload } from "../processing/validator.ts";
import { writeAuditLog } from "./audit-logs.ts";
import { buildPersistScreenLayoutStatements } from "./layout-editor.ts";

const createScreenSchema = z.object({
  name: z.string().trim().min(1).max(60),
  screenType: z.enum(["2D", "3D", "IMAX", "4DX", "DOLBY_ATMOS"]).default("2D"),
  orientation: z.enum(["FRONT_SCREEN", "REAR_SCREEN"]).default("FRONT_SCREEN"),
  screenPosition: z.string().trim().min(1).max(20).default("front"),
  numberingDirection: z.enum(["ltr", "rtl"]).default("ltr"),
});

const cloneScreenSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
});

export async function handleListAdminTheatreScreens(
  db: D1Database,
  theatreId: string,
  corsHeaders: Record<string, string>
) {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.theatre_id, s.name, s.screen_type, s.orientation,
              s.screen_position, s.numbering_direction, s.total_seats,
              s.active_layout_version_id, COALESCE(sl.layout_json, s.layout_json) AS layout_json
       FROM screens s
       LEFT JOIN seat_layouts sl ON sl.screen_id = s.id
       WHERE s.theatre_id = ? AND s.is_active = 1
       ORDER BY s.name ASC`
    )
    .bind(theatreId)
    .all();
  return jsonResponse({ ok: true, screens: results }, 200, corsHeaders);
}

export async function handleCreateScreen(
  db: D1Database,
  theatreId: string,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = createScreenSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid screen payload.", 400, corsHeaders);
  }
  const screenId = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO screens (id, theatre_id, name, screen_type, orientation, screen_position, numbering_direction) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(
      screenId,
      theatreId,
      parsed.data.name,
      parsed.data.screenType,
      parsed.data.orientation,
      parsed.data.screenPosition,
      parsed.data.numberingDirection
    )
    .run();
  await writeAuditLog(db, {
    actorUid: adminUid,
    action: "CREATE_SCREEN",
    targetType: "screen",
    targetId: screenId,
  });
  return jsonResponse({ ok: true, screenId }, 201, corsHeaders);
}

export function pickNextCloneScreenName(existingNames: string[]): string {
  const used = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  let n = 2;
  while (used.has(`screen ${n}`)) {
    n += 1;
  }
  return `Screen ${n}`;
}

export async function handleCloneScreen(
  db: D1Database,
  sourceScreenId: string,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsedBody = cloneScreenSchema.safeParse(body ?? {});
  if (!parsedBody.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid clone payload.", 400, corsHeaders);
  }

  const source = await db
    .prepare(
      `SELECT s.id, s.theatre_id, s.name, s.screen_type, s.orientation,
              s.screen_position, s.numbering_direction, s.total_seats,
              s.active_layout_version_id, COALESCE(sl.layout_json, s.layout_json) AS layout_json
       FROM screens s
       LEFT JOIN seat_layouts sl ON sl.screen_id = s.id
       WHERE s.id = ?`
    )
    .bind(sourceScreenId)
    .first<{
      id: string;
      theatre_id: string;
      name: string;
      screen_type: string;
      orientation: string;
      screen_position: string | null;
      numbering_direction: string | null;
      total_seats: number;
      active_layout_version_id: string | null;
      layout_json: string | null;
    }>();

  if (!source) {
    return errorResponse("NOT_FOUND", "Source screen not found.", 404, corsHeaders);
  }

  const siblingScreens = await db
    .prepare("SELECT name FROM screens WHERE theatre_id = ? AND is_active = 1")
    .bind(source.theatre_id)
    .all<{ name: string }>();

  const clonedName =
    parsedBody.data.name?.trim() || pickNextCloneScreenName(siblingScreens.results.map((r) => r.name));
  const clonedScreenId = crypto.randomUUID();
  const screenPosition = source.screen_position ?? "front";
  const numberingDirection = source.numbering_direction === "rtl" ? "rtl" : "ltr";

  let multiTierLayout: MultiTierSeatLayout | null = null;
  if (source.layout_json) {
    try {
      const parsedJson = multiTierSeatLayoutSchema.safeParse(JSON.parse(source.layout_json));
      if (parsedJson.success) {
        multiTierLayout = {
          ...parsedJson.data,
          screenName: clonedName,
        };
      }
    } catch {
      multiTierLayout = null;
    }
  }

  // Fallback: reconstruct from active_layout_version_id + seats if layout_json wasn't stored yet
  if (!multiTierLayout && source.active_layout_version_id) {
    const versionRow = await db
      .prepare("SELECT rows_count, cols_count FROM seat_layout_versions WHERE id = ?")
      .bind(source.active_layout_version_id)
      .first<{ rows_count: number; cols_count: number }>();

    const seatRows = await db
      .prepare(
        "SELECT row_label, seat_number, grid_row, grid_col, category, is_accessible FROM seats WHERE layout_version_id = ? ORDER BY grid_row ASC, grid_col ASC"
      )
      .bind(source.active_layout_version_id)
      .all<{
        row_label: string;
        seat_number: string;
        grid_row: number;
        grid_col: number;
        category: "REGULAR" | "PREMIUM" | "RECLINER" | "VIP" | "COUPLE" | "WHEELCHAIR";
        is_accessible: number;
      }>();

    if (versionRow && seatRows.results.length > 0) {
      const resolved = resolveSeatLayoutPayload(
        {
          rowsCount: versionRow.rows_count,
          colsCount: versionRow.cols_count,
          publishImmediately: true,
          seats: seatRows.results.map((s) => ({
            rowLabel: s.row_label,
            seatNumber: s.seat_number,
            gridRow: s.grid_row,
            gridCol: s.grid_col,
            category: s.category,
            basePricePaise: null,
            isAccessible: s.is_accessible === 1,
          })),
        },
        clonedName
      );
      if (resolved.ok) {
        multiTierLayout = resolved.multiTierLayout;
      }
    }
  }

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        "INSERT INTO screens (id, theatre_id, name, screen_type, orientation, screen_position, numbering_direction, total_seats, layout_json) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)"
      )
      .bind(
        clonedScreenId,
        source.theatre_id,
        clonedName,
        source.screen_type,
        source.orientation,
        screenPosition,
        numberingDirection,
        multiTierLayout ? JSON.stringify(multiTierLayout) : null
      ),
  ];

  let totalSeats = 0;
  if (multiTierLayout) {
    const flattened = flattenMultiTierLayout(multiTierLayout);
    const normalized = normalizeAndValidateSeats({
      rowsCount: flattened.rowsCount,
      colsCount: flattened.colsCount,
      publishImmediately: true,
      seats: flattened.seats,
      multiTierLayout,
    });
    if (!normalized.ok) {
      return errorResponse("VALIDATION_ERROR", normalized.error, 400, corsHeaders);
    }
    totalSeats = normalized.seats.length;
    const persist = buildPersistScreenLayoutStatements({
      db,
      screenId: clonedScreenId,
      theatreId: source.theatre_id,
      adminUid,
      versionNumber: 1,
      rowsCount: flattened.rowsCount,
      colsCount: flattened.colsCount,
      seats: normalized.seats,
      multiTierLayout,
      publishImmediately: true,
    });
    statements.push(...persist.statements);
  }

  statements.push(
    db
      .prepare(
        "UPDATE theatres SET screen_count = MAX(screen_count, ?), updated_at = datetime('now') WHERE id = ?"
      )
      .bind(siblingScreens.results.length + 1, source.theatre_id),
    db
      .prepare(
        "INSERT INTO audit_logs (id, actor_uid, actor_role, action, target_type, target_id, metadata_json) VALUES (?, ?, 'admin', 'CLONE_SCREEN', 'screen', ?, ?)"
      )
      .bind(
        crypto.randomUUID(),
        adminUid,
        clonedScreenId,
        JSON.stringify({ sourceScreenId, theatreId: source.theatre_id, clonedName, totalSeats })
      )
  );

  await db.batch(statements);

  return jsonResponse(
    {
      ok: true,
      screen: {
        id: clonedScreenId,
        theatre_id: source.theatre_id,
        name: clonedName,
        screen_type: source.screen_type,
        orientation: source.orientation,
        screen_position: screenPosition,
        numbering_direction: numberingDirection,
        total_seats: totalSeats,
        layout_json: multiTierLayout ? JSON.stringify(multiTierLayout) : null,
      },
    },
    201,
    corsHeaders
  );
}

export async function handleBulkImportScreens(
  db: D1Database,
  routeTheatreId: string | null,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = bulkImportScreensSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid bulk screens JSON payload.", 400, corsHeaders);
  }

  const theatreId = routeTheatreId ?? parsed.data.theatreId;
  if (!theatreId) {
    return errorResponse("VALIDATION_ERROR", "theatreId is required.", 400, corsHeaders);
  }

  const theatre = await db
    .prepare("SELECT id, screen_count FROM theatres WHERE id = ?")
    .bind(theatreId)
    .first<{ id: string; screen_count: number }>();

  if (!theatre) {
    return errorResponse("NOT_FOUND", "Theatre not found.", 404, corsHeaders);
  }

  const preparedScreens: Array<{
    screenId: string;
    screenName: string;
    screenType: string;
    orientation: string;
    layout: MultiTierSeatLayout;
    rowsCount: number;
    colsCount: number;
    seats: ReturnType<typeof normalizeAndValidateSeats>;
  }> = [];

  for (const sc of parsed.data.screens) {
    const layout: MultiTierSeatLayout = {
      screenName: sc.screenName,
      screenPosition: sc.screenPosition,
      numberingDirection: sc.numberingDirection,
      tiers: sc.tiers,
    };
    const flattened = flattenMultiTierLayout(layout);
    const normalized = normalizeAndValidateSeats({
      rowsCount: flattened.rowsCount,
      colsCount: flattened.colsCount,
      publishImmediately: true,
      seats: flattened.seats,
      multiTierLayout: layout,
    });
    if (!normalized.ok) {
      return errorResponse(
        "VALIDATION_ERROR",
        `Screen "${sc.screenName}": ${normalized.error}`,
        400,
        corsHeaders
      );
    }
    preparedScreens.push({
      screenId: crypto.randomUUID(),
      screenName: sc.screenName,
      screenType: sc.screenType ?? "2D",
      orientation: sc.orientation ?? "FRONT_SCREEN",
      layout,
      rowsCount: flattened.rowsCount,
      colsCount: flattened.colsCount,
      seats: normalized,
    });
  }

  const statements: D1PreparedStatement[] = [];
  let totalSeatsImported = 0;
  const createdSummaries: Array<{ id: string; name: string; totalSeats: number }> = [];

  for (const item of preparedScreens) {
    if (!item.seats.ok) continue;
    statements.push(
      db
        .prepare(
          "INSERT INTO screens (id, theatre_id, name, screen_type, orientation, screen_position, numbering_direction, total_seats, layout_json) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)"
        )
        .bind(
          item.screenId,
          theatreId,
          item.screenName,
          item.screenType,
          item.orientation,
          item.layout.screenPosition,
          item.layout.numberingDirection,
          JSON.stringify(item.layout)
        )
    );

    const persist = buildPersistScreenLayoutStatements({
      db,
      screenId: item.screenId,
      theatreId,
      adminUid,
      versionNumber: 1,
      rowsCount: item.rowsCount,
      colsCount: item.colsCount,
      seats: item.seats.seats,
      multiTierLayout: item.layout,
      publishImmediately: true,
    });
    statements.push(...persist.statements);
    totalSeatsImported += item.seats.seats.length;
    createdSummaries.push({
      id: item.screenId,
      name: item.screenName,
      totalSeats: item.seats.seats.length,
    });
  }

  statements.push(
    db
      .prepare(
        "UPDATE theatres SET has_seat_map = 1, screen_count = MAX(screen_count, ?), updated_at = datetime('now') WHERE id = ?"
      )
      .bind(preparedScreens.length, theatreId),
    db
      .prepare(
        "INSERT INTO audit_logs (id, actor_uid, actor_role, action, target_type, target_id, metadata_json) VALUES (?, ?, 'admin', 'BULK_IMPORT_SCREENS', 'theatre', ?, ?)"
      )
      .bind(
        crypto.randomUUID(),
        adminUid,
        theatreId,
        JSON.stringify({ screensImported: createdSummaries.length, totalSeats: totalSeatsImported })
      )
  );

  await db.batch(statements);

  return jsonResponse(
    {
      ok: true,
      theatreId,
      screensImported: createdSummaries.length,
      totalSeats: totalSeatsImported,
      screens: createdSummaries,
    },
    201,
    corsHeaders
  );
}
