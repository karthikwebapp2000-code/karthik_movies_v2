import { useEffect, useRef, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import {
  adminApi,
  type AdminOverview,
  type AdminTheatreRow,
  type StagedTheatreRow,
  type StateOption,
} from "../../lib/adminApi";
import { SeatLayoutEditor } from "./SeatLayoutEditor";

type AdminTab = "overview" | "staging" | "seating" | "audit";
type AdminVerification = { uid: string; isAdminVerified: boolean };
type DirectoryQueueMode = "most_requested" | "all" | "mapped";
const ADMIN_THEATRES_PAGE_SIZE = 24;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function AdminDashboard() {
  const { user, authReady } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;

  const [tab, setTab] = useState<AdminTab>("overview");
  const [adminVerification, setAdminVerification] = useState<AdminVerification | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [staging, setStaging] = useState<StagedTheatreRow[]>([]);
  const [states, setStates] = useState<StateOption[]>([]);
  const [selectedIsoState, setSelectedIsoState] = useState("IN-TN");
  const [queueMode, setQueueMode] = useState<DirectoryQueueMode>("most_requested");
  const [directoryTheatres, setDirectoryTheatres] = useState<AdminTheatreRow[]>([]);
  const [directoryTotal, setDirectoryTotal] = useState(0);
  const [directoryPage, setDirectoryPage] = useState(1);
  const [directorySearch, setDirectorySearch] = useState("");
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [selectedSeatingTheatreId, setSelectedSeatingTheatreId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [importCityId, setImportCityId] = useState("city-madurai");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const uid = user?.uid ?? null;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/states")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load states"))))
      .then((d: { states?: StateOption[] }) => {
        if (cancelled) return;
        const list = d.states ?? [];
        setStates(list);
        if (list.length > 0) {
          const hasTn = list.some((s) => (s.iso_code ?? `IN-${s.id}`) === "IN-TN");
          if (!hasTn) setSelectedIsoState(list[0].iso_code ?? `IN-${list[0].id}`);
        }
      })
      .catch(() => {
        if (!cancelled) setStates([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!uid || !userRef.current) {
      setAdminVerification(null);
      return;
    }

    const activeUser = userRef.current;
    let cancelled = false;
    setDashboardError(null);

    void (async () => {
      try {
        await adminApi.getStatus(activeUser);
      } catch (err) {
        if (!cancelled) {
          setAdminVerification({ uid, isAdminVerified: false });
          setDashboardError(errorMessage(err, "Admin status check failed."));
        }
        return;
      }

      if (cancelled) return;
      setAdminVerification({ uid, isAdminVerified: true });

      const [overviewResult, stagingResult, theatresResult] = await Promise.allSettled([
        adminApi.getOverview(activeUser),
        adminApi.getStaging(activeUser, "PENDING"),
        adminApi.getTheatres(activeUser, { filter: "unmapped", sort: "most_requested", limit: ADMIN_THEATRES_PAGE_SIZE, offset: 0 }),
      ]);
      if (cancelled) return;

      const errors: string[] = [];
      if (overviewResult.status === "fulfilled") {
        setOverview(overviewResult.value.overview);
      } else {
        errors.push(`Overview: ${errorMessage(overviewResult.reason, "Could not load overview data.")}`);
      }
      if (stagingResult.status === "fulfilled") {
        setStaging(stagingResult.value.staging);
      } else {
        errors.push(`Staging: ${errorMessage(stagingResult.reason, "Could not load staging data.")}`);
      }
      if (theatresResult.status === "fulfilled") {
        setDirectoryTheatres(theatresResult.value.theatres);
        setDirectoryTotal(theatresResult.value.total);
      }
      if (errors.length > 0) setDashboardError(errors.join(" "));
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  async function refreshDirectoryQueue(
    mode: DirectoryQueueMode,
    requestedPage = directoryPage,
    requestedSearch = directorySearch
  ) {
    const activeUser = userRef.current;
    if (!activeUser) return;
    setDirectoryLoading(true);
    try {
      const params = {
        filter: mode === "most_requested" ? "unmapped" as const : mode === "mapped" ? "mapped" as const : "all" as const,
        sort: mode === "most_requested" ? "most_requested" as const : "name" as const,
        limit: ADMIN_THEATRES_PAGE_SIZE,
        offset: (requestedPage - 1) * ADMIN_THEATRES_PAGE_SIZE,
        ...(requestedSearch.trim() ? { q: requestedSearch.trim() } : {}),
      };
      const res = await adminApi.getTheatres(activeUser, params);
      setDirectoryTheatres(res.theatres);
      setDirectoryTotal(res.total);
      setDashboardError(null);
    } catch (err) {
      setDashboardError(errorMessage(err, "Could not load theatre queue."));
    } finally {
      setDirectoryLoading(false);
    }
  }

  const isAdminVerified =
    user && adminVerification?.uid === user.uid ? adminVerification.isAdminVerified : null;

  if (!authReady || (user && isAdminVerified === null)) {
    return <p className="p-6 text-center text-sm text-zinc-400">Verifying admin privileges...</p>;
  }

  if (!user || isAdminVerified === false) {
    return (
      <section className="mx-auto max-w-3xl rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center">
        <ShieldAlert className="mx-auto mb-3 text-amber-400" size={32} />
        <h2 className="text-lg font-semibold text-white">Administrator Access Required</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Sign in with an account holding the server-verified Firebase <code className="text-amber-300">admin</code> claim.
        </p>
      </section>
    );
  }

  async function handleTriggerImport() {
    const activeUser = userRef.current;
    if (!activeUser) return;
    setStatusMsg("Running OpenStreetMap city import...");
    setDashboardError(null);
    try {
      const res = await adminApi.triggerOsmImport(activeUser, importCityId);
      const st = await adminApi.getStaging(activeUser, "PENDING");
      setStaging(st.staging);
      setStatusMsg(`Fetched ${res.summary.recordsFetched}, staged ${res.summary.recordsStaged}.`);
    } catch (err) {
      const message = errorMessage(err, "Import failed.");
      setStatusMsg(message);
      setDashboardError(`Import: ${message}`);
    }
  }

  async function handleStateImport() {
    const activeUser = userRef.current;
    if (!activeUser) return;
    setStatusMsg(`Fetching cinemas for ${selectedIsoState} from OpenStreetMap (ODbL)...`);
    setDashboardError(null);
    try {
      const res = await adminApi.triggerOsmStateImport(activeUser, selectedIsoState);
      const [overviewRes] = await Promise.allSettled([
        adminApi.getOverview(activeUser),
        refreshDirectoryQueue(queueMode),
      ]);
      if (overviewRes.status === "fulfilled") setOverview(overviewRes.value.overview);
      const upserted = res.summary.recordsUpserted ?? res.summary.recordsStaged;
      setStatusMsg(
        `${res.summary.isoCode ?? selectedIsoState} import complete: ${res.summary.recordsFetched} fetched, ${upserted} upserted into D1.`
      );
    } catch (err) {
      const message = errorMessage(err, "State import failed.");
      setStatusMsg(message);
      setDashboardError(`Import: ${message}`);
    }
  }

  async function handleReview(id: string, decision: "APPROVE" | "REJECT") {
    const activeUser = userRef.current;
    if (!activeUser) return;
    try {
      await adminApi.reviewStaging(activeUser, id, decision);
      setStaging((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setDashboardError(errorMessage(err, "Could not update this staged theatre."));
    }
  }

  async function loadAuditLogs() {
    const activeUser = userRef.current;
    if (!activeUser) return;
    try {
      const res = await adminApi.getAuditLogs(activeUser);
      setAuditLogs(res.auditLogs);
      setDashboardError(null);
    } catch (err) {
      setDashboardError(`Audit logs: ${errorMessage(err, "Could not load audit logs.")}`);
    }
  }

  const directoryPageCount = Math.ceil(directoryTotal / ADMIN_THEATRES_PAGE_SIZE);
  const directoryFirst = directoryTotal === 0 ? 0 : (directoryPage - 1) * ADMIN_THEATRES_PAGE_SIZE + 1;
  const directoryLast = Math.min(directoryPage * ADMIN_THEATRES_PAGE_SIZE, directoryTotal);

  return (
    <section className="mx-auto max-w-5xl space-y-5 p-4 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-amber-400" size={22} />
          <h2 className="text-xl font-bold">KARTHIK.MOVIES Admin Dashboard</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["overview", "staging", "seating", "audit"] as AdminTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                if (t === "audit") void loadAuditLogs();
                if (t === "overview") void refreshDirectoryQueue(queueMode);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium uppercase ${
                tab === t ? "bg-amber-500 text-black" : "bg-zinc-900 text-zinc-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {dashboardError && (
        <div role="alert" className="rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-200">
          {dashboardError}
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-5">
          {overview && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ["Verified Theatres", overview.verifiedTheatres],
                ["Pending Review", overview.pendingStaging],
                ["Active Screens", overview.totalScreens],
                ["Seat Layouts", overview.totalLayouts],
                ["Import Runs", overview.totalImportRuns],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="text-xs text-zinc-400">{label}</div>
                  <div className="mt-1 text-2xl font-bold text-amber-400">{val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Theatre Directory</h3>
                <p className="text-xs text-zinc-400">Browse the directory one page at a time, and search by theatre, city, or district.</p>
              </div>
              <select
                aria-label="Theatre queue sort and filter"
                value={queueMode}
                onChange={(event) => {
                  const next = event.target.value as DirectoryQueueMode;
                  setQueueMode(next);
                  setDirectoryPage(1);
                  void refreshDirectoryQueue(next, 1);
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white"
              >
                <option value="most_requested">Most Requested (Unmapped)</option>
                <option value="all">All Theatres (A–Z)</option>
                <option value="mapped">Mapped Only</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={directorySearch}
                onChange={(event) => {
                  const value = event.target.value;
                  setDirectorySearch(value);
                  setDirectoryPage(1);
                  void refreshDirectoryQueue(queueMode, 1, value);
                }}
                placeholder="Search theatre, city, or district..."
                aria-label="Search admin theatre directory"
                className="w-full max-w-sm rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
              <span className="text-xs text-zinc-400">{directoryTotal} matching theatres</span>
            </div>

            {directoryLoading ? (
              <p className="text-xs text-zinc-400" role="status">Loading theatre directory...</p>
            ) : directoryTheatres.length === 0 ? (
              <p className="text-xs text-zinc-400">No theatres matched this filter.</p>
            ) : (
              <div className="space-y-2">
                {directoryTheatres.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-white">{t.name}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          t.has_seat_map === 1 ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"
                        }`}>
                          {t.has_seat_map === 1 ? "Mapped" : "Unmapped"}
                        </span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                          {t.request_count} request{t.request_count === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-400">
                        {[t.city_name || t.city, t.district, t.state ?? t.state_id].filter(Boolean).join(" · ")}
                        {t.osm_id ? ` · ${t.osm_id}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeatingTheatreId(t.id);
                        setTab("seating");
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
                    >
                      Map Seats →
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col items-center justify-between gap-3 border-t border-zinc-800 pt-3 sm:flex-row">
              <p className="text-xs text-zinc-400" aria-live="polite">
                Showing {directoryFirst}–{directoryLast} of {directoryTotal} theatres
              </p>
              {directoryPageCount > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextPage = Math.max(1, directoryPage - 1);
                      setDirectoryPage(nextPage);
                      void refreshDirectoryQueue(queueMode, nextPage);
                    }}
                    disabled={directoryPage <= 1 || directoryLoading}
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-white disabled:opacity-40"
                  >Previous</button>
                  <span className="text-xs text-zinc-300">Page {directoryPage} of {directoryPageCount}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextPage = Math.min(directoryPageCount, directoryPage + 1);
                      setDirectoryPage(nextPage);
                      void refreshDirectoryQueue(queueMode, nextPage);
                    }}
                    disabled={directoryPage >= directoryPageCount || directoryLoading}
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-white disabled:opacity-40"
                  >Next</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "staging" && (
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Indian State or Union Territory"
                value={selectedIsoState}
                onChange={(event) => setSelectedIsoState(event.target.value)}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
              >
                {states.length === 0 ? <option value="IN-TN">Tamil Nadu (IN-TN)</option> : states.map((state) => {
                  const iso = state.iso_code ?? `IN-${state.id}`;
                  return <option key={iso} value={iso}>{state.name} ({iso})</option>;
                })}
              </select>
              <button type="button" onClick={handleStateImport} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-black">
                Import State Theatres (OSM)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
              <select value={importCityId} onChange={(event) => setImportCityId(event.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
                <option value="city-chennai">Chennai (TN)</option>
                <option value="city-madurai">Madurai (TN)</option>
                <option value="city-coimbatore">Coimbatore (TN)</option>
                <option value="city-trichy">Tiruchirappalli (TN)</option>
                <option value="city-salem">Salem (TN)</option>
                <option value="city-tirunelveli">Tirunelveli (TN)</option>
              </select>
              <button type="button" onClick={handleTriggerImport} className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-semibold text-white">
                Import City
              </button>
              {statusMsg && <span className="text-xs text-zinc-300">{statusMsg}</span>}
            </div>
          </div>

          <div className="space-y-2">
            {staging.length === 0 ? <p className="text-sm text-zinc-400">No pending staged theatres.</p> : staging.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div>
                  <div className="font-medium">{row.normalized_name}</div>
                  <div className="text-xs text-zinc-400">{row.city_name ?? "Unknown city"} · {row.source_record_id}{row.duplicate_of_theatre_id ? " · ⚠️ Possible duplicate" : ""}</div>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void handleReview(row.id, "APPROVE")} className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">Approve</button>
                  <button type="button" onClick={() => void handleReview(row.id, "REJECT")} className="rounded-md bg-rose-700 px-3 py-1 text-xs font-semibold text-white">Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "seating" && <SeatLayoutEditor user={user} initialTheatreId={selectedSeatingTheatreId} />}

      {tab === "audit" && (
        <div className="space-y-2">
          {auditLogs.map((log) => (
            <div key={String(log.id)} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs">
              <span className="font-semibold text-amber-400">{String(log.action)}</span> · {String(log.target_type)} ({String(log.target_id)}) · {String(log.created_at)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
