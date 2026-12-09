import { handleBookingConfirm, handleLockAcquire, handleLockRelease } from "./backend/api/bookings.ts";
import { handleCitiesRequest, handleStatesRequest } from "./backend/api/cities.ts";
import { handleMovieDetailsRequest, handleMoviesListRequest } from "./backend/api/movies.ts";
import { handleTheatreScreensRequest } from "./backend/api/screens.ts";
import { handleScreenLayoutRequest } from "./backend/api/seats.ts";
import { handlePublicParseImage, handleScreenImport } from "./backend/api/screens-import.ts";
import { handleShowtimesRequest } from "./backend/api/showtimes.ts";
import { handleTheatresSearchRequest } from "./backend/api/theatres.ts";
import { handleGetAdminOverview, handleGetAuditLogs, writeAuditLog } from "./backend/admin/audit-logs.ts";
import { handleSaveSeatLayout } from "./backend/admin/layout-editor.ts";
import {
  handleBulkImportScreens,
  handleCloneScreen,
  handleCreateScreen,
  handleListAdminTheatreScreens,
} from "./backend/admin/screen-editor.ts";
import { handleListStaging, handleReviewStaging } from "./backend/admin/theatre-approval.ts";
import { handleParseSeatScreenshot } from "./backend/admin/screenshot-parser.ts";
import { handleAdminTheatresList } from "./backend/admin/theatres-queue.ts";
import { runOsmCityImport, runOsmStateImport } from "./backend/processing/verification.ts";
import { handleShowtimeSeatState } from "./backend/realtime/seat-availability.ts";
import { SeatLocker } from "./backend/realtime/seat-locks.ts";
import { handleSeatWebSocketUpgrade } from "./backend/realtime/websocket.ts";
import { buildCorsHeaders } from "./lib/cors.ts";
import { verifyFirebaseIdToken } from "./lib/firebase-auth.ts";
import { errorResponse, jsonResponse, SECURITY_HEADERS } from "./lib/http.ts";

export { SeatLocker };

export interface Env {
  ASSETS: Fetcher;
  APP_ENV: string;
  ALLOWED_ORIGINS?: string;
  FIREBASE_PROJECT_ID?: string;
  GEMINI_API_KEY?: string;
  DB?: D1Database;
  SEAT_LOCKER?: DurableObjectNamespace;
}

async function requireAuth(request: Request, env: Env) {
  if (!env.FIREBASE_PROJECT_ID) {
    return { error: errorResponse("AUTH_NOT_CONFIGURED", "FIREBASE_PROJECT_ID is not set.", 503) };
  }
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ") || authHeader.length <= 7) {
    return { error: errorResponse("UNAUTHORIZED", "Missing Bearer token.", 401) };
  }
  try {
    const user = await verifyFirebaseIdToken(authHeader.slice(7).trim(), env.FIREBASE_PROJECT_ID);
    return { user };
  } catch {
    return { error: errorResponse("UNAUTHORIZED", "Invalid or expired Firebase ID token.", 401) };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request.headers.get("Origin"), env.ALLOWED_ORIGINS);

    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...corsHeaders } });
    }

    try {
      if (request.method === "GET" && url.pathname === "/api/health") {
        let d1Status: "CONNECTED" | "NOT_CONFIGURED" | "ERROR" = "NOT_CONFIGURED";
        if (env.DB) {
          try {
            await env.DB.prepare("SELECT 1").first();
            d1Status = "CONNECTED";
          } catch {
            d1Status = "ERROR";
          }
        }
        return jsonResponse(
          {
            ok: true,
            service: "karthik-movies-api",
            environment: env.APP_ENV ?? "unknown",
            timestamp: new Date().toISOString(),
            bindings: {
              d1: d1Status,
              seatLocker: env.SEAT_LOCKER ? "BOUND" : "NOT_CONFIGURED",
              firebaseAuthVerifier: env.FIREBASE_PROJECT_ID ? "CONFIGURED" : "NOT_CONFIGURED",
            },
          },
          200,
          corsHeaders
        );
      }

      // Public API routes
      if (request.method === "GET" && url.pathname === "/api/v1/states") {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleStatesRequest(env.DB, corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/v1/cities") {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleCitiesRequest(env.DB, url.searchParams.get("state") ?? undefined, corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/v1/theatres") {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleTheatresSearchRequest(env.DB, url, corsHeaders);
      }

      const requestSeatMapMatch = /^\/api\/v1\/theatres\/([^/]+)\/request$/.exec(url.pathname);
      if (request.method === "POST" && requestSeatMapMatch) {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        const theatreId = requestSeatMapMatch[1];
        await env.DB.prepare(
          "UPDATE theatres SET request_count = COALESCE(request_count, 0) + 1, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(theatreId)
          .run();
        const row = await env.DB.prepare("SELECT request_count FROM theatres WHERE id = ?")
          .bind(theatreId)
          .first<{ request_count: number }>();
        if (!row) return errorResponse("NOT_FOUND", "Theatre not found.", 404, corsHeaders);
        return jsonResponse({ ok: true, theatreId, request_count: row.request_count }, 200, corsHeaders);
      }

      const theatreScreensMatch = /^\/api\/v1\/theatres\/([^/]+)\/screens$/.exec(url.pathname);
      if (request.method === "GET" && theatreScreensMatch) {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleTheatreScreensRequest(env.DB, theatreScreensMatch[1], corsHeaders);
      }

      const screenLayoutMatch = /^\/api\/v1\/screens\/([^/]+)\/layout$/.exec(url.pathname);
      if (request.method === "GET" && screenLayoutMatch) {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleScreenLayoutRequest(env.DB, screenLayoutMatch[1], corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/v1/movies") {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleMoviesListRequest(env.DB, url, corsHeaders);
      }

      const movieDetailMatch = /^\/api\/v1\/movies\/([^/]+)$/.exec(url.pathname);
      if (request.method === "GET" && movieDetailMatch) {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleMovieDetailsRequest(env.DB, movieDetailMatch[1], corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/v1/showtimes") {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleShowtimesRequest(env.DB, url, corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/v1/search-movies") {
        const q = url.searchParams.get("q")?.trim();
        if (!q) return errorResponse("VALIDATION_ERROR", "Query parameter q is required.", 400, corsHeaders);
        if (!env.GEMINI_API_KEY) {
          return errorResponse("GEMINI_NOT_CONFIGURED", "GEMINI_API_KEY is not configured.", 503, corsHeaders);
        }
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          env.GEMINI_API_KEY
        )}`;
        const gemRes = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: q }] }],
            tools: [{ google_search: {} }],
          }),
        });
        if (!gemRes.ok) {
          return errorResponse("UPSTREAM_ERROR", `Gemini API returned ${gemRes.status}.`, 502, corsHeaders);
        }
        const data = await gemRes.json();
        return jsonResponse({ ok: true, data }, 200, corsHeaders);
      }

      if (request.method === "POST" && url.pathname === "/api/v1/screens/import") {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        return await handleScreenImport(env.DB, await request.json().catch(() => null), corsHeaders);
      }

      if (request.method === "POST" && url.pathname === "/api/v1/screens/parse-image") {
        return await handlePublicParseImage(
          env.GEMINI_API_KEY,
          await request.json().catch(() => null),
          corsHeaders
        );
      }

      if (request.method === "POST" && (url.pathname === "/api/v1/contribute" || url.pathname === "/api/v1/contributions")) {
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);
        const body = (await request.json().catch(() => null)) as {
          theatreName?: string;
          cityName?: string;
          stateCode?: string;
          screenName?: string;
        } | null;
        if (!body?.theatreName?.trim() || !body?.cityName?.trim()) {
          return errorResponse("VALIDATION_ERROR", "theatreName and cityName are required.", 400, corsHeaders);
        }
        const runId = `community-${crypto.randomUUID()}`;
        await env.DB.prepare(
          "INSERT OR IGNORE INTO import_runs (id, data_source_id, triggered_by_uid, status, records_fetched, records_staged) VALUES (?, 'operator_submission', 'community', 'COMPLETED', 1, 1)"
        )
          .bind(runId)
          .run();
        const stagingId = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO theatre_staging (
            id, import_run_id, data_source_id, source_record_id, raw_payload_json,
            normalized_name, state_code, city_name, review_status
          ) VALUES (?, ?, 'operator_submission', ?, ?, ?, ?, ?, 'PENDING')`
        )
          .bind(
            stagingId,
            runId,
            `community/${stagingId}`,
            JSON.stringify(body),
            body.theatreName.trim().toLowerCase(),
            body.stateCode?.trim().toUpperCase() ?? null,
            body.cityName.trim()
          )
          .run();
        return jsonResponse({ ok: true, stagingId, status: "PENDING" }, 201, corsHeaders);
      }

      // Realtime seat state & WebSocket
      const seatStateMatch = /^\/api\/v1\/showtimes\/([^/]+)\/seats\/state$/.exec(url.pathname);
      if (request.method === "GET" && seatStateMatch) {
        if (!env.SEAT_LOCKER) return errorResponse("SEAT_LOCKER_NOT_CONFIGURED", "SeatLocker DO binding missing.", 503, corsHeaders);
        return await handleShowtimeSeatState(env.SEAT_LOCKER, seatStateMatch[1], corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/api/v1/realtime/ws") {
        return await handleSeatWebSocketUpgrade(request, corsHeaders);
      }

      // Auth & Booking lock routes
      if (request.method === "GET" && url.pathname === "/api/v1/auth/me") {
        const authResult = await requireAuth(request, env);
        if (authResult.error) return authResult.error;
        return jsonResponse({ ok: true, user: authResult.user }, 200, corsHeaders);
      }

      if (request.method === "POST" && url.pathname === "/api/v1/bookings/locks/acquire") {
        const authResult = await requireAuth(request, env);
        if (authResult.error) return authResult.error;
        if (!env.SEAT_LOCKER) return errorResponse("SEAT_LOCKER_NOT_CONFIGURED", "SeatLocker DO binding missing.", 503, corsHeaders);
        return await handleLockAcquire(request, env.SEAT_LOCKER, authResult.user.uid, corsHeaders);
      }

      if (request.method === "POST" && url.pathname === "/api/v1/bookings/locks/release") {
        const authResult = await requireAuth(request, env);
        if (authResult.error) return authResult.error;
        if (!env.SEAT_LOCKER) return errorResponse("SEAT_LOCKER_NOT_CONFIGURED", "SeatLocker DO binding missing.", 503, corsHeaders);
        return await handleLockRelease(request, env.SEAT_LOCKER, authResult.user.uid, corsHeaders);
      }

      if (request.method === "POST" && url.pathname === "/api/v1/bookings/confirm") {
        const authResult = await requireAuth(request, env);
        if (authResult.error) return authResult.error;
        return await handleBookingConfirm(request, authResult.user.uid, corsHeaders);
      }

      // Admin routes
      if (url.pathname.startsWith("/api/v1/admin/")) {
        const authResult = await requireAuth(request, env);
        if (authResult.error) return authResult.error;
        if (!authResult.user.isAdmin) return errorResponse("FORBIDDEN", "Administrator privileges required.", 403, corsHeaders);
        if (!env.DB) return errorResponse("D1_NOT_CONFIGURED", "D1 binding (DB) not configured.", 503, corsHeaders);

        if (request.method === "GET" && url.pathname === "/api/v1/admin/status") {
          return jsonResponse({ ok: true, role: "admin", uid: authResult.user.uid }, 200, corsHeaders);
        }
        if (request.method === "GET" && url.pathname === "/api/v1/admin/overview") {
          return await handleGetAdminOverview(env.DB, corsHeaders);
        }
        if (request.method === "GET" && url.pathname === "/api/v1/admin/audit-logs") {
          return await handleGetAuditLogs(env.DB, corsHeaders);
        }
        if (request.method === "GET" && url.pathname === "/api/v1/admin/imports") {
          const runs = await env.DB.prepare("SELECT * FROM import_runs ORDER BY started_at DESC LIMIT 25").all();
          return jsonResponse({ ok: true, importRuns: runs.results }, 200, corsHeaders);
        }
        if (request.method === "POST" && url.pathname === "/api/v1/admin/imports/osm") {
          const body = (await request.json().catch(() => null)) as { cityId?: string; radiusMeters?: number } | null;
          if (!body?.cityId) return errorResponse("VALIDATION_ERROR", "cityId is required.", 400, corsHeaders);
          const summary = await runOsmCityImport({
            db: env.DB,
            cityId: body.cityId,
            adminUid: authResult.user.uid,
            radiusMeters: body.radiusMeters,
          });
          await writeAuditLog(env.DB, {
            actorUid: authResult.user.uid,
            action: "TRIGGER_OSM_IMPORT",
            targetType: "import_run",
            targetId: summary.importRunId,
            metadata: summary,
          });
          return jsonResponse({ ok: true, summary }, 200, corsHeaders);
        }
        if (request.method === "POST" && url.pathname === "/api/v1/admin/imports/osm-state") {
          const body = (await request.json().catch(() => null)) as {
            stateCode?: string;
            isoCode?: string;
          } | null;
          const rawCode = body?.isoCode ?? body?.stateCode;
          if (!rawCode) {
            return errorResponse("VALIDATION_ERROR", "stateCode or isoCode is required.", 400, corsHeaders);
          }
          try {
            const summary = await runOsmStateImport({
              db: env.DB,
              stateCode: rawCode,
              adminUid: authResult.user.uid,
            });
            await writeAuditLog(env.DB, {
              actorUid: authResult.user.uid,
              action: "TRIGGER_OSM_STATE_IMPORT",
              targetType: "import_run",
              targetId: summary.importRunId,
              metadata: summary,
            });
            return jsonResponse({ ok: true, summary }, 200, corsHeaders);
          } catch (err) {
            const msg = err instanceof Error ? err.message : "State import failed.";
            const status = msg.startsWith("Unknown Indian State/UT") || msg.startsWith("Invalid ISO3166-2") ? 400 : 502;
            return errorResponse(status === 400 ? "VALIDATION_ERROR" : "UPSTREAM_ERROR", msg, status, corsHeaders);
          }
        }
        if (request.method === "GET" && url.pathname === "/api/v1/admin/theatres") {
          return await handleAdminTheatresList(env.DB, url, corsHeaders);
        }
        if (request.method === "GET" && url.pathname === "/api/v1/admin/staging") {
          return await handleListStaging(env.DB, url.searchParams.get("status") ?? "PENDING", corsHeaders);
        }
        const reviewMatch = /^\/api\/v1\/admin\/staging\/([^/]+)\/review$/.exec(url.pathname);
        if (request.method === "POST" && reviewMatch) {
          return await handleReviewStaging(env.DB, reviewMatch[1], authResult.user.uid, await request.json().catch(() => null), corsHeaders);
        }
        const listScreensMatch = /^\/api\/v1\/admin\/theatres\/([^/]+)\/screens$/.exec(url.pathname);
        if (request.method === "GET" && listScreensMatch) {
          return await handleListAdminTheatreScreens(env.DB, listScreensMatch[1], corsHeaders);
        }
        const bulkScreensMatch = /^\/api\/v1\/admin\/theatres\/([^/]+)\/screens\/bulk$/.exec(url.pathname);
        if (request.method === "POST" && bulkScreensMatch) {
          return await handleBulkImportScreens(
            env.DB,
            bulkScreensMatch[1],
            authResult.user.uid,
            await request.json().catch(() => null),
            corsHeaders
          );
        }
        if (request.method === "POST" && url.pathname === "/api/v1/admin/screens/bulk") {
          return await handleBulkImportScreens(
            env.DB,
            null,
            authResult.user.uid,
            await request.json().catch(() => null),
            corsHeaders
          );
        }
        const createScreenMatch = /^\/api\/v1\/admin\/theatres\/([^/]+)\/screens$/.exec(url.pathname);
        if (request.method === "POST" && createScreenMatch) {
          return await handleCreateScreen(env.DB, createScreenMatch[1], authResult.user.uid, await request.json().catch(() => null), corsHeaders);
        }
        const cloneScreenMatch = /^\/api\/v1\/admin\/screens\/([^/]+)\/clone$/.exec(url.pathname);
        if (request.method === "POST" && cloneScreenMatch) {
          return await handleCloneScreen(
            env.DB,
            cloneScreenMatch[1],
            authResult.user.uid,
            await request.json().catch(() => null),
            corsHeaders
          );
        }
        if (request.method === "POST" && url.pathname === "/api/v1/admin/screens/parse-image") {
          return await handleParseSeatScreenshot(
            env.GEMINI_API_KEY,
            await request.json().catch(() => null),
            corsHeaders
          );
        }
        const saveLayoutMatch = /^\/api\/v1\/admin\/screens\/([^/]+)\/layouts$/.exec(url.pathname);
        if (request.method === "POST" && saveLayoutMatch) {
          return await handleSaveSeatLayout(env.DB, saveLayoutMatch[1], authResult.user.uid, await request.json().catch(() => null), corsHeaders);
        }
      }

      if (url.pathname.startsWith("/api/")) {
        return errorResponse("NOT_FOUND", `Route ${request.method} ${url.pathname} not found.`, 404, corsHeaders);
      }

      return await env.ASSETS.fetch(request);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      console.error("Unhandled worker error:", {
        method: request.method,
        pathname: url.pathname,
        message,
        stack,
      });
      return jsonResponse({ ok: false, error: message }, 500, corsHeaders);
    }
  },
};
