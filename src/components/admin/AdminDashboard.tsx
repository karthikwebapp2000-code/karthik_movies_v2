import { useEffect, useRef, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import { adminApi, type AdminOverview, type StagedTheatreRow } from "../../lib/adminApi";
import { SeatLayoutEditor } from "./SeatLayoutEditor";

type AdminTab = "overview" | "staging" | "seating" | "audit";
type AdminVerification = { uid: string; isAdminVerified: boolean };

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
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [importCityId, setImportCityId] = useState("city-madurai");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const uid = user?.uid ?? null;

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

      const [overviewResult, stagingResult] = await Promise.allSettled([
        adminApi.getOverview(activeUser),
        adminApi.getStaging(activeUser, "PENDING"),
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
      if (errors.length > 0) setDashboardError(errors.join(" "));
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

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
          Sign in with an account holding the server-verified Firebase{" "}
          <code className="text-amber-300">admin</code> claim.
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

  async function handleTamilNaduImport() {
    const activeUser = userRef.current;
    if (!activeUser) return;
    setStatusMsg("Fetching all mapped Tamil Nadu cinemas from OpenStreetMap (ODbL)...");
    setDashboardError(null);
    try {
      const res = await adminApi.triggerOsmStateImport(activeUser, "TN");
      const st = await adminApi.getStaging(activeUser, "PENDING");
      setStaging(st.staging);
      setStatusMsg(
        `Tamil Nadu import done: ${res.summary.recordsFetched} fetched, ${res.summary.recordsStaged} staged (${res.summary.duplicatesFlagged} duplicates flagged).`
      );
    } catch (err) {
      const message = errorMessage(err, "Tamil Nadu import failed.");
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
        <div
          role="alert"
          className="rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-200"
        >
          {dashboardError}
        </div>
      )}

      {tab === "overview" && overview && (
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

      {tab === "staging" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
            <select
              value={importCityId}
              onChange={(e) => setImportCityId(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            >
              <option value="city-chennai">Chennai (TN)</option>
              <option value="city-madurai">Madurai (TN)</option>
              <option value="city-coimbatore">Coimbatore (TN)</option>
              <option value="city-trichy">Tiruchirappalli (TN)</option>
              <option value="city-salem">Salem (TN)</option>
              <option value="city-tirunelveli">Tirunelveli (TN)</option>
            </select>
            <button
              type="button"
              onClick={handleTriggerImport}
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-semibold text-white"
            >
              Import City
            </button>
            <button
              type="button"
              onClick={handleTamilNaduImport}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-black"
            >
              1-Click Import All Tamil Nadu (OSM)
            </button>
            {statusMsg && <span className="text-xs text-zinc-300">{statusMsg}</span>}
          </div>

          <div className="space-y-2">
            {staging.length === 0 ? (
              <p className="text-sm text-zinc-400">No pending staged theatres.</p>
            ) : (
              staging.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3"
                >
                  <div>
                    <div className="font-medium">{row.normalized_name}</div>
                    <div className="text-xs text-zinc-400">
                      {row.city_name ?? "Unknown city"} · {row.source_record_id}
                      {row.duplicate_of_theatre_id ? " · ⚠️ Possible duplicate" : ""}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReview(row.id, "APPROVE")}
                      className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReview(row.id, "REJECT")}
                      className="rounded-md bg-rose-700 px-3 py-1 text-xs font-semibold text-white"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "seating" && <SeatLayoutEditor user={user} />}

      {tab === "audit" && (
        <div className="space-y-2">
          {auditLogs.map((log) => (
            <div key={String(log.id)} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs">
              <span className="font-semibold text-amber-400">{String(log.action)}</span> ·{" "}
              {String(log.target_type)} ({String(log.target_id)}) · {String(log.created_at)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
