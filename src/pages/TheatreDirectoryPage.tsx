import { useEffect, useState } from "react";
import { PageShell } from "./Pages";

type StateOption = { id: string; name: string };
type Theatre = {
  id: string;
  name: string;
  city_name: string;
  address: string;
  cinema_type: string;
  screen_count: number;
};
type TheatreResponse = { theatres?: Theatre[]; total?: number; totalPages?: number };

const PAGE_SIZE = 24;

function pageNumbers(current: number, total: number): Array<number | "ellipsis-start" | "ellipsis-end"> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages: Array<number | "ellipsis-start" | "ellipsis-end"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("ellipsis-start");
  for (let page = start; page <= end; page += 1) pages.push(page);
  if (end < total - 1) pages.push("ellipsis-end");
  pages.push(total);
  return pages;
}

export function TheatreDirectoryPage({
  onNavigate,
  selectedCity,
}: {
  onNavigate: (to: string) => void;
  selectedCity: string;
}) {
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [allIndia, setAllIndia] = useState(false);
  const [states, setStates] = useState<StateOption[]>([]);
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/states")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Could not load states."))))
      .then((data: { states?: StateOption[] }) => {
        if (!cancelled) setStates(data.states ?? []);
      })
      .catch(() => {
        if (!cancelled) setStates([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchText.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (stateFilter) params.set("state", stateFilter);
    if (typeFilter) params.set("type", typeFilter);
    if (!allIndia && selectedCity.trim()) params.set("city", selectedCity.trim());

    setLoading(true);
    setLoadError(null);
    fetch(`/api/v1/theatres?${params.toString()}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Could not load theatres."))))
      .then((data: TheatreResponse) => {
        if (cancelled) return;
        setTheatres(data.theatres ?? []);
        setTotal(Number(data.total ?? 0));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setTheatres([]);
        setTotal(0);
        setLoadError(error instanceof Error ? error.message : "Could not load theatres.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, stateFilter, typeFilter, page, selectedCity, allIndia]);

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const firstResult = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastResult = Math.min(page * PAGE_SIZE, total);

  return (
    <PageShell title="India Verified Theatre Directory" subtitle="Only admin-verified theatres from Cloudflare D1 appear here.">
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Showing Theatres in {allIndia ? "India" : (selectedCity || "India")}
            </h2>
            {!allIndia && (
              <button
                type="button"
                onClick={() => onNavigate("/location")}
                className="mt-1 text-sm font-medium text-amber-400 hover:text-amber-300"
              >
                Change City
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setAllIndia((current) => !current);
              setPage(1);
            }}
            aria-pressed={allIndia}
            className="rounded-lg border border-amber-500/60 px-3 py-2 text-sm font-semibold text-amber-300 hover:bg-amber-500/10"
          >
            {allIndia ? "Show Theatres in My City" : "Show All India Theatres"}
          </button>
        </div>
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={searchText}
            onChange={(event) => {
              setSearchText(event.target.value);
              setPage(1);
            }}
            placeholder="Search theatre name..."
            aria-label="Search theatres by name"
            className="w-full max-w-xs rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2 text-sm text-white"
          />
          <select
            value={stateFilter}
            onChange={(event) => {
              setStateFilter(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by state"
            className="min-w-52 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
          >
            <option value="">All States &amp; Union Territories</option>
            {states.map((state) => (
              <option key={state.id} value={state.id}>{state.name}</option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by theatre format"
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
          >
            <option value="">All Formats</option>
            <option value="MULTIPLEX">Multiplex</option>
            <option value="SINGLE_SCREEN">Single Screen</option>
            <option value="IMAX">IMAX</option>
            <option value="4DX">4DX</option>
            <option value="LUXURY">Luxury</option>
          </select>
        </div>
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-300">{loadError}</p>
      ) : loading ? (
        <p className="text-sm text-zinc-400" role="status">Loading theatres...</p>
      ) : theatres.length === 0 ? (
        <p className="text-sm text-zinc-400">
          No verified theatres matched {allIndia ? "your filters" : `in ${selectedCity || "this city"}`}. Try changing your search or filters.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {theatres.map((theatre) => (
            <div key={theatre.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
              <div className="text-xs text-amber-400">
                {theatre.cinema_type} · {theatre.city_name} · {theatre.screen_count} screen(s)
              </div>
              <div className="mt-1 font-bold text-white">{theatre.name}</div>
              <div className="text-xs text-zinc-400">{theatre.address}</div>
              <button
                type="button"
                onClick={() => onNavigate(`/theatres/${theatre.id}`)}
                className="mt-3 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
              >
                View Screens &amp; Seating
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col items-center justify-between gap-3 border-t border-zinc-800 pt-4 sm:flex-row">
        <p className="text-sm text-zinc-400" aria-live="polite">
          Showing {firstResult}–{lastResult} of {total} theatres
        </p>
        {totalPages > 0 && (
          <nav aria-label="Theatre directory pagination" className="flex flex-wrap items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-white hover:border-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            {pageNumbers(page, totalPages).map((item) => typeof item === "number" ? (
              <button
                key={item}
                type="button"
                onClick={() => setPage(item)}
                aria-current={page === item ? "page" : undefined}
                aria-label={`Page ${item}`}
                className={`min-w-9 rounded-lg border px-3 py-2 text-sm ${page === item ? "border-amber-500 bg-amber-500 text-black" : "border-zinc-700 text-white hover:border-amber-500"}`}
              >
                {item}
              </button>
            ) : (
              <span key={item} className="px-1 text-zinc-500" aria-hidden="true">…</span>
            ))}
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page >= totalPages || loading}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-white hover:border-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </nav>
        )}
      </div>
    </PageShell>
  );
}
