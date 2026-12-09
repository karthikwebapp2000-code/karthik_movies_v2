import { afterEach, describe, expect, it, vi } from "vitest";
import { handleSaveSeatLayout } from "../../worker/backend/admin/layout-editor";
import {
  handleBulkImportScreens,
  handleCloneScreen,
  pickNextCloneScreenName,
} from "../../worker/backend/admin/screen-editor";
import { handleAdminTheatresList } from "../../worker/backend/admin/theatres-queue";
import { runOsmStateImport } from "../../worker/lib/ingestion";
import { mapOverpassElements } from "../../worker/lib/sources/osm-overpass";

interface RecordedQuery {
  sql: string;
  params: unknown[];
}

function createTrackingDb(handlers: {
  first?: (sql: string, params: unknown[]) => unknown;
  all?: (sql: string, params: unknown[]) => unknown[];
}) {
  const queries: RecordedQuery[] = [];
  const batches: RecordedQuery[][] = [];

  function makeStmt(sql: string, params: unknown[] = []) {
    return {
      sql,
      params,
      bind(...bound: unknown[]) {
        return makeStmt(sql, bound);
      },
      async first<T>() {
        queries.push({ sql, params });
        return (handlers.first ? handlers.first(sql, params) : null) as T;
      },
      async all<T>() {
        queries.push({ sql, params });
        return { results: (handlers.all ? handlers.all(sql, params) : []) as T[] };
      },
      async run() {
        queries.push({ sql, params });
        return { success: true };
      },
    };
  }

  const db = {
    prepare(sql: string) {
      return makeStmt(sql);
    },
    async batch(stmts: Array<{ sql?: string; params?: unknown[] }>) {
      batches.push(stmts.map((s) => ({ sql: s.sql ?? "", params: s.params ?? [] })));
      return stmts.map(() => ({ success: true, results: [] }));
    },
  } as unknown as D1Database;

  return { db, queries, batches };
}

describe("admin directory, OSM state importer, and multi-tier screen endpoints", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes Overpass node, way, and relation elements", () => {
    const records = mapOverpassElements([
      {
        type: "node",
        id: 101,
        lat: 9.9252,
        lon: 78.1198,
        tags: { name: "Vetri Cinemas", "addr:city": "Madurai", "addr:district": "Madurai" },
      },
      {
        type: "way",
        id: 202,
        center: { lat: 13.0604, lon: 80.2496 },
        tags: { name: "Sathyam Cinemas", "addr:city": "Chennai", screens: "6" },
      },
      {
        type: "relation",
        id: 303,
        center: { lat: 11.0168, lon: 76.9558 },
        tags: { name: "KG Cinemas", "is_in:district": "Coimbatore" },
      },
    ]);

    expect(records).toHaveLength(3);
    expect(records[0]).toMatchObject({
      sourceRecordId: "node/101",
      cityName: "Madurai",
      districtName: "Madurai",
      latitude: 9.9252,
      longitude: 78.1198,
    });
    expect(records[1]).toMatchObject({
      sourceRecordId: "way/202",
      screenCount: 6,
      latitude: 13.0604,
      longitude: 80.2496,
    });
    expect(records[2]).toMatchObject({
      sourceRecordId: "relation/303",
      districtName: "Coimbatore",
    });
  });

  it("upserts OSM state theatres in chunks of 50 without resetting has_seat_map", async () => {
    const elements = Array.from({ length: 55 }, (_, i) => ({
      type: "node" as const,
      id: 1000 + i,
      lat: 13.08 + i * 0.001,
      lon: 80.27,
      tags: { name: `Theatre ${i + 1}`, "addr:city": "Chennai", "addr:district": "Chennai" },
    }));

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ elements }), { status: 200 }))
    );

    const { db, batches } = createTrackingDb({
      first(sql) {
        if (sql.includes("FROM states")) return { id: "TN", name: "Tamil Nadu" };
        return null;
      },
      all(sql) {
        if (sql.includes("FROM cities")) {
          return [{ id: "city-chennai", name: "Chennai", latitude: 13.0827, longitude: 80.2707 }];
        }
        return [];
      },
    });

    const summary = await runOsmStateImport({ db, stateCode: "IN-TN", adminUid: "admin-1" });
    expect(summary.recordsFetched).toBe(55);
    expect(summary.recordsUpserted).toBe(55);
    expect(batches).toHaveLength(3);
    expect(batches[0]).toHaveLength(25);
    expect(batches[1]).toHaveLength(25);
    expect(batches[2]).toHaveLength(5);
    expect(batches[0][0].params.length).toBeLessThan(10);

    const upsertSql = batches[0][0].sql;
    expect(upsertSql).toContain("ON CONFLICT(osm_id) DO UPDATE SET");
    expect(upsertSql).not.toContain("has_seat_map = excluded");
  });

  it("queries most requested unmapped theatres ordered by request_count DESC", async () => {
    const { db, queries } = createTrackingDb({
      all() {
        return [
          { id: "th-1", name: "High Demand Cinema", has_seat_map: 0, request_count: 48 },
        ];
      },
    });

    const res = await handleAdminTheatresList(
      db,
      new URL("https://example.com/api/v1/admin/theatres?filter=unmapped&sort=most_requested"),
      {}
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; theatres: Array<{ id: string }> };
    expect(body.ok).toBe(true);
    expect(body.theatres).toHaveLength(1);
    expect(queries[0].sql).toContain("COALESCE(t.has_seat_map, 0) = 0");
    expect(queries[0].sql).toContain("ORDER BY COALESCE(t.request_count, 0) DESC");
  });

  it("clones an existing multi-tier screen to Screen 2 in one batch transaction", async () => {
    expect(pickNextCloneScreenName(["Screen 1"])).toBe("Screen 2");
    expect(pickNextCloneScreenName(["Screen 1", "Screen 2"])).toBe("Screen 3");

    const sampleLayout = {
      screenName: "Screen 1",
      screenPosition: "front",
      numberingDirection: "ltr",
      tiers: [
        {
          name: "Balcony",
          elevation: "upper",
          rows: [{ rowLabel: "P", seats: [1, 2, null, 3, 4] }],
        },
      ],
    };

    const { db, batches } = createTrackingDb({
      first(sql) {
        if (sql.includes("FROM screens s")) {
          return {
            id: "scr-1",
            theatre_id: "th-1",
            name: "Screen 1",
            screen_type: "2D",
            orientation: "FRONT_SCREEN",
            screen_position: "front",
            numbering_direction: "ltr",
            total_seats: 4,
            active_layout_version_id: "ver-1",
            layout_json: JSON.stringify(sampleLayout),
          };
        }
        return null;
      },
      all(sql) {
        if (sql.includes("SELECT name FROM screens")) {
          return [{ name: "Screen 1" }];
        }
        return [];
      },
    });

    const res = await handleCloneScreen(db, "scr-1", "admin-1", {}, {});
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; screen: { name: string; total_seats: number } };
    expect(body.ok).toBe(true);
    expect(body.screen.name).toBe("Screen 2");
    expect(body.screen.total_seats).toBe(4);
    expect(batches).toHaveLength(1);
    expect(batches[0].some((s) => s.sql.includes("UPDATE theatres SET has_seat_map = 1"))).toBe(true);
  });

  it("bulk imports multiple screens in a single D1 batch and sets has_seat_map = 1", async () => {
    const { db, batches } = createTrackingDb({
      first(sql) {
        if (sql.includes("SELECT id, screen_count FROM theatres")) {
          return { id: "th-1", screen_count: 1 };
        }
        return null;
      },
    });

    const payload = {
      theatreId: "th-1",
      screens: [
        {
          screenName: "Screen 1",
          screenPosition: "front",
          numberingDirection: "ltr",
          tiers: [{ name: "First Class", elevation: "lower", rows: [{ rowLabel: "A", seats: [1, 2] }] }],
        },
        {
          screenName: "Screen 2",
          screenPosition: "front",
          numberingDirection: "rtl",
          tiers: [{ name: "Balcony", elevation: "upper", rows: [{ rowLabel: "P", seats: [3, 2, 1] }] }],
        },
      ],
    };

    const res = await handleBulkImportScreens(db, "th-1", "admin-1", payload, {});
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; screensImported: number; totalSeats: number };
    expect(body.ok).toBe(true);
    expect(body.screensImported).toBe(2);
    expect(body.totalSeats).toBe(5);
    expect(batches).toHaveLength(1);
    expect(batches[0].some((s) => s.sql.includes("INSERT INTO seat_layouts"))).toBe(true);
    expect(batches[0].some((s) => s.sql.includes("UPDATE theatres SET has_seat_map = 1"))).toBe(true);
  });

  it("saves a multi-tier layout directly via handleSaveSeatLayout and marks theatre mapped", async () => {
    const { db, batches } = createTrackingDb({
      first(sql) {
        if (sql.includes("SELECT id, theatre_id, name FROM screens")) {
          return { id: "scr-1", theatre_id: "th-1", name: "Screen 1" };
        }
        if (sql.includes("MAX(version_number)")) {
          return { max_ver: 0 };
        }
        return null;
      },
    });

    const res = await handleSaveSeatLayout(
      db,
      "scr-1",
      "admin-1",
      {
        screenName: "Screen 1",
        screenPosition: "front",
        numberingDirection: "ltr",
        publishImmediately: true,
        tiers: [
          { name: "Balcony - Recliner", elevation: "upper", rows: [{ rowLabel: "P", seats: [1, 2, null, 3] }] },
        ],
      },
      {}
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; totalSeats: number; versionNumber: number };
    expect(body.ok).toBe(true);
    expect(body.totalSeats).toBe(3);
    expect(body.versionNumber).toBe(1);
    expect(batches).toHaveLength(1);
    expect(batches[0].some((s) => s.sql.includes("UPDATE theatres SET has_seat_map = 1"))).toBe(true);
  });
});
