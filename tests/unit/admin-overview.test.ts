import { describe, expect, it, vi } from "vitest";
import { handleGetAdminOverview } from "../../worker/backend/admin/audit-logs";
import worker from "../../worker/index";

function createMockDb(resultsByPattern: Record<string, number | Error>): D1Database {
  return {
    prepare(sql: string) {
      return {
        async first<T>() {
          for (const [pattern, value] of Object.entries(resultsByPattern)) {
            if (sql.includes(pattern)) {
              if (value instanceof Error) throw value;
              return { count: value } as T;
            }
          }
          return { count: 0 } as T;
        },
      } as unknown as D1PreparedStatement;
    },
  } as unknown as D1Database;
}

describe("admin overview and router error handling", () => {
  it("falls back to 0 for failing counts in handleGetAdminOverview", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = createMockDb({
      "FROM theatres": 4,
      "FROM theatre_staging": new Error("no such table: theatre_staging"),
      "FROM screens": 12,
      "FROM seat_layout_versions": new Error("no such table: seat_layout_versions"),
      "FROM import_runs": 2,
    });

    const response = await handleGetAdminOverview(db, {});
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      overview: Record<string, number>;
    };
    expect(body).toEqual({
      ok: true,
      overview: {
        verifiedTheatres: 4,
        pendingStaging: 0,
        totalScreens: 12,
        totalLayouts: 0,
        totalImportRuns: 2,
      },
    });
    expect(errorSpy).toHaveBeenCalledTimes(2);
    errorSpy.mockRestore();
  });

  it("logs err.message and err.stack in the top-level router catch block", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const boom = new Error("D1 connection exploded");
    const response = await worker.fetch(
      new Request("https://example.com/api/v1/states"),
      {
        APP_ENV: "test",
        ASSETS: {} as Fetcher,
        DB: {
          prepare() {
            return {
              all() {
                return Promise.reject(boom);
              },
            };
          },
        } as unknown as D1Database,
      }
    );

    expect(response.status).toBe(500);
    expect(errorSpy).toHaveBeenCalledWith(
      "Unhandled worker error:",
      expect.objectContaining({
        method: "GET",
        pathname: "/api/v1/states",
        message: "D1 connection exploded",
        stack: expect.stringContaining("D1 connection exploded"),
      })
    );
    errorSpy.mockRestore();
  });
});
