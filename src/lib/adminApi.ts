import type { User } from "firebase/auth";

async function adminRequest<T>(user: User, path: string, options: RequestInit = {}): Promise<T> {
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");

  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!res.ok) {
    throw new Error(data?.error?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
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
  getStatus: (user: User) => adminRequest<{ ok: boolean; role: string; uid: string }>(user, "/api/v1/admin/status"),
  getOverview: (user: User) => adminRequest<{ ok: boolean; overview: AdminOverview }>(user, "/api/v1/admin/overview"),
  getStaging: (user: User, status = "PENDING") =>
    adminRequest<{ ok: boolean; staging: StagedTheatreRow[] }>(user, `/api/v1/admin/staging?status=${encodeURIComponent(status)}`),
  triggerOsmImport: (user: User, cityId: string, radiusMeters = 25000) =>
    adminRequest<{ ok: boolean; summary: { recordsFetched: number; recordsStaged: number } }>(user, "/api/v1/admin/imports/osm", {
      method: "POST",
      body: JSON.stringify({ cityId, radiusMeters }),
    }),
  triggerOsmStateImport: (user: User, stateCode: string) =>
    adminRequest<{ ok: boolean; summary: { recordsFetched: number; recordsStaged: number; duplicatesFlagged: number } }>(
      user,
      "/api/v1/admin/imports/osm-state",
      {
        method: "POST",
        body: JSON.stringify({ stateCode }),
      }
    ),
  reviewStaging: (user: User, stagingId: string, decision: "APPROVE" | "REJECT") =>
    adminRequest<{ ok: boolean; status: string }>(user, `/api/v1/admin/staging/${stagingId}/review`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    }),
  createScreen: (
    user: User,
    theatreId: string,
    payload: { name: string; screenType: "2D" | "3D" | "IMAX" | "4DX" | "DOLBY_ATMOS"; orientation: "FRONT_SCREEN" | "REAR_SCREEN" }
  ) =>
    adminRequest<{ ok: boolean; screenId: string }>(user, `/api/v1/admin/theatres/${theatreId}/screens`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  saveSeatLayout: (user: User, screenId: string, payload: unknown) =>
    adminRequest<{ ok: boolean; layoutVersionId: string; versionNumber: number; totalSeats: number }>(
      user,
      `/api/v1/admin/screens/${screenId}/layouts`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  getAuditLogs: (user: User) =>
    adminRequest<{ ok: boolean; auditLogs: Array<Record<string, unknown>> }>(user, "/api/v1/admin/audit-logs"),
};
