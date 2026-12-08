import type { User } from "firebase/auth";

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
      summary: { recordsFetched: number; recordsStaged: number; duplicatesFlagged: number };
    }>(user, "/api/v1/admin/imports/osm-state", {
      method: "POST",
      body: JSON.stringify({ stateCode }),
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
    }
  ) =>
    adminRequest<{ ok: boolean; screenId: string }>(
      user,
      `/api/v1/admin/theatres/${theatreId}/screens`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  saveSeatLayout: (user: User, screenId: string, payload: unknown) =>
    adminRequest<{
      ok: boolean;
      layoutVersionId: string;
      versionNumber: number;
      totalSeats: number;
    }>(user, `/api/v1/admin/screens/${screenId}/layouts`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAuditLogs: (user: User) =>
    adminRequest<{ ok: boolean; auditLogs: Array<Record<string, unknown>> }>(
      user,
      "/api/v1/admin/audit-logs"
    ),
};
