import type { User } from "firebase/auth";
import type { MultiTierSeatLayout } from "../../shared/seat-layout-pattern";

async function parseErrorMessage(res: Response): Promise<string> {
  const rawText = await res.text().catch(() => "");
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string }; message?: string };
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      const trimmed = rawText.trim();
      if (trimmed && !trimmed.startsWith("<")) {
        return trimmed.slice(0, 200);
      }
    }
  }
  return `Request failed (${res.status})`;
}

async function adminRequest<T>(
  user: User,
  path: string,
  options: RequestInit = {},
  allowTokenRetry = true
): Promise<T> {
  const token = await user.getIdToken(false);
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...options, headers });

  if (res.status === 401 && allowTokenRetry) {
    const freshToken = await user.getIdToken(true);
    const retryHeaders = new Headers(options.headers);
    retryHeaders.set("Authorization", `Bearer ${freshToken}`);
    if (options.body !== undefined && !retryHeaders.has("Content-Type")) {
      retryHeaders.set("Content-Type", "application/json");
    }
    const retryRes = await fetch(path, { ...options, headers: retryHeaders });
    if (!retryRes.ok) {
      throw new Error(await parseErrorMessage(retryRes));
    }
    return (await retryRes.json()) as T;
  }

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return (await res.json()) as T;
}

export interface AdminOverview {
  verifiedTheatres: number;
  pendingStaging: number;
  totalScreens: number;
  totalLayouts: number;
  totalImportRuns: number;
}

export interface StateOption {
  id: string;
  name: string;
  slug: string;
  type: "STATE" | "UNION_TERRITORY";
  iso_code?: string;
}

export interface AdminTheatreRow {
  id: string;
  osm_id: string | null;
  name: string;
  state_id: string;
  state: string | null;
  district: string | null;
  city_id: string;
  city: string | null;
  city_name: string;
  lat: number | null;
  lng: number | null;
  cinema_type: string;
  screen_count: number;
  has_seat_map: 0 | 1;
  request_count: number;
  verification_status: string;
}

export interface AdminScreenRow {
  id: string;
  theatre_id: string;
  name: string;
  screen_type: string;
  orientation: string;
  screen_position?: string | null;
  numbering_direction?: "ltr" | "rtl" | null;
  total_seats: number;
  active_layout_version_id?: string | null;
  layout_json?: string | null;
}

export interface StagedTheatreRow {
  id: string;
  source_record_id: string;
  normalized_name: string;
  state_code: string | null;
  city_name: string | null;
  duplicate_of_theatre_id: string | null;
  review_status: string;
  raw_payload_json: string;
}

export const adminApi = {
  getStatus: (user: User) =>
    adminRequest<{ ok: boolean; role: string; uid: string }>(user, "/api/v1/admin/status"),
  getOverview: (user: User) =>
    adminRequest<{ ok: boolean; overview: AdminOverview }>(user, "/api/v1/admin/overview"),
  getTheatres: (
    user: User,
    params: {
      filter?: "all" | "unmapped" | "mapped";
      sort?: "most_requested" | "name" | "recent";
      state?: string;
      q?: string;
      limit?: number;
      offset?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.filter) qs.set("filter", params.filter);
    if (params.sort) qs.set("sort", params.sort);
    if (params.state) qs.set("state", params.state);
    if (params.q) qs.set("q", params.q);
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const query = qs.toString();
    return adminRequest<{ ok: boolean; theatres: AdminTheatreRow[]; filter: string; sort: string }>(
      user,
      `/api/v1/admin/theatres${query ? `?${query}` : ""}`
    );
  },
  getTheatreScreens: (user: User, theatreId: string) =>
    adminRequest<{ ok: boolean; screens: AdminScreenRow[] }>(
      user,
      `/api/v1/admin/theatres/${encodeURIComponent(theatreId)}/screens`
    ),
  getStaging: (user: User, status = "PENDING") =>
    adminRequest<{ ok: boolean; staging: StagedTheatreRow[] }>(
      user,
      `/api/v1/admin/staging?status=${encodeURIComponent(status)}`
    ),
  triggerOsmImport: (user: User, cityId: string, radiusMeters = 25000) =>
    adminRequest<{ ok: boolean; summary: { recordsFetched: number; recordsStaged: number } }>(
      user,
      "/api/v1/admin/imports/osm",
      {
        method: "POST",
        body: JSON.stringify({ cityId, radiusMeters }),
      }
    ),
  triggerOsmStateImport: (user: User, stateCode: string) =>
    adminRequest<{
      ok: boolean;
      summary: {
        importRunId: string;
        status: string;
        stateCode?: string;
        isoCode?: string;
        recordsFetched: number;
        recordsStaged: number;
        recordsUpserted?: number;
        duplicatesFlagged: number;
        errorCount: number;
      };
    }>(user, "/api/v1/admin/imports/osm-state", {
      method: "POST",
      body: JSON.stringify({ stateCode, isoCode: stateCode.startsWith("IN-") ? stateCode : `IN-${stateCode}` }),
    }),
  reviewStaging: (user: User, stagingId: string, decision: "APPROVE" | "REJECT") =>
    adminRequest<{ ok: boolean; status: string }>(
      user,
      `/api/v1/admin/staging/${stagingId}/review`,
      {
        method: "POST",
        body: JSON.stringify({ decision }),
      }
    ),
  createScreen: (
    user: User,
    theatreId: string,
    payload: {
      name: string;
      screenType: "2D" | "3D" | "IMAX" | "4DX" | "DOLBY_ATMOS";
      orientation: "FRONT_SCREEN" | "REAR_SCREEN";
      screenPosition?: string;
      numberingDirection?: "ltr" | "rtl";
    }
  ) =>
    adminRequest<{ ok: boolean; screenId: string }>(
      user,
      `/api/v1/admin/theatres/${encodeURIComponent(theatreId)}/screens`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  cloneScreen: (user: User, screenId: string, name?: string) =>
    adminRequest<{ ok: boolean; screen: AdminScreenRow }>(
      user,
      `/api/v1/admin/screens/${encodeURIComponent(screenId)}/clone`,
      {
        method: "POST",
        body: JSON.stringify(name ? { name } : {}),
      }
    ),
  bulkImportScreens: (
    user: User,
    payload: {
      theatreId: string;
      screens: Array<
        MultiTierSeatLayout & {
          screenType?: "2D" | "3D" | "IMAX" | "4DX" | "DOLBY_ATMOS";
          orientation?: "FRONT_SCREEN" | "REAR_SCREEN";
        }
      >;
    }
  ) =>
    adminRequest<{
      ok: boolean;
      theatreId: string;
      screensImported: number;
      totalSeats: number;
      screens: Array<{ id: string; name: string; totalSeats: number }>;
    }>(user, `/api/v1/admin/theatres/${encodeURIComponent(payload.theatreId)}/screens/bulk`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  saveSeatLayout: (user: User, screenId: string, payload: unknown) =>
    adminRequest<{
      ok: boolean;
      layoutVersionId: string;
      versionNumber: number;
      totalSeats: number;
      multiTierLayout?: MultiTierSeatLayout;
    }>(user, `/api/v1/admin/screens/${encodeURIComponent(screenId)}/layouts`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAuditLogs: (user: User) =>
    adminRequest<{ ok: boolean; auditLogs: Array<Record<string, unknown>> }>(
      user,
      "/api/v1/admin/audit-logs"
    ),
  parseSeatScreenshot: (
    user: User,
    payload: { imageBase64: string; mimeType: string; screenName?: string }
  ) =>
    adminRequest<{ ok: boolean; source: string; pattern: string; message?: string }>(
      user,
      "/api/v1/admin/screens/parse-image",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
};
