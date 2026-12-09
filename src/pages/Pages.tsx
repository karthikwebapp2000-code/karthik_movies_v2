import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { AuthPanel } from "../auth/AuthPanel";
import { AdminDashboard } from "../components/admin/AdminDashboard";
import { Auditorium3D } from "../components/seating/Auditorium3D";
import { SeatGrid2D, type SeatItem } from "../components/seating/SeatGrid2D";
import { sampleMovies } from "../data/movies";
import { listSavedMovies, listUserBookings, toggleSavedMovie, updateUserProfile } from "../lib/userData";

export function PageShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

export function MoviesDiscoveryPage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [q, setQ] = useState("");
  const filtered = sampleMovies.filter((m) =>
    `${m.title} ${m.language} ${m.genre}`.toLowerCase().includes(q.toLowerCase())
  );
  return (
    <PageShell title="Discover Indian Cinema" subtitle="Explore movies and browse verified theatres across India.">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by title, language, or genre..."
        className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-sm text-white"
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((m) => (
          <div key={m.id} className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-2">
            <div className="text-xs font-semibold text-amber-400">{m.language} · {m.genre}</div>
            <h2 className="text-lg font-bold text-white">{m.title}</h2>
            <p className="text-xs text-zinc-400">{m.status}</p>
            <button
              type="button"
              onClick={() => onNavigate(`/movies/${m.id}`)}
              className="mt-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
            >
              View Details
            </button>
          </div>
        ))}
      </div>
    </PageShell>
  );
}

export function LocationSelectPage({
  selectedCity,
  onSelectCity,
  onNavigate,
}: {
  selectedCity: string;
  onSelectCity: (city: string) => void;
  onNavigate: (to: string) => void;
}) {
  const [states, setStates] = useState<Array<{ id: string; name: string }>>([]);
  const [cities, setCities] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [stateCode, setStateCode] = useState("TN");

  useEffect(() => {
    fetch("/api/v1/states")
      .then((r) => r.json())
      .then((d: { states?: Array<{ id: string; name: string }> }) => setStates(d.states ?? []))
      .catch(() => setStates([]));
  }, []);

  useEffect(() => {
    fetch(`/api/v1/cities?state=${encodeURIComponent(stateCode)}`)
      .then((r) => r.json())
      .then((d: { cities?: Array<{ id: string; name: string; slug: string }> }) => setCities(d.cities ?? []))
      .catch(() => setCities([]));
  }, [stateCode]);

  return (
    <PageShell title="Select State & City" subtitle={`Current selection: ${selectedCity || "None"}`}>
      <div className="flex flex-wrap gap-3">
        <select
          value={stateCode}
          onChange={(e) => setStateCode(e.target.value)}
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
        >
          {states.length === 0 ? (
            <option value="TN">Tamil Nadu (connect D1 for all 36)</option>
          ) : (
            states.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))
          )}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cities.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              onSelectCity(c.name);
              onNavigate("/theatres");
            }}
            className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-left hover:border-amber-500"
          >
            <div className="font-semibold text-white">{c.name}</div>
          </button>
        ))}
      </div>
    </PageShell>
  );
}

export function TheatreSearchPage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [q, setQ] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [theatres, setTheatres] = useState<
    Array<{ id: string; name: string; city_name: string; address: string; cinema_type: string; screen_count: number }>
  >([]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (stateFilter) params.set("state", stateFilter);
    if (typeFilter) params.set("type", typeFilter);
    fetch(`/api/v1/theatres?${params.toString()}`)
      .then((r) => r.json())
      .then((d: { theatres?: typeof theatres }) => setTheatres(d.theatres ?? []))
      .catch(() => setTheatres([]));
  }, [q, stateFilter, typeFilter]);

  return (
    <PageShell title="India Verified Theatre Directory" subtitle="Only admin-verified theatres from Cloudflare D1 appear here.">
      <div className="flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search theatre name or area..."
          className="w-full max-w-xs rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2 text-sm text-white"
        />
        <input
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value.toUpperCase())}
          placeholder="State (e.g. TN, MH)"
          maxLength={4}
          className="w-36 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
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
      {theatres.length === 0 ? (
        <p className="text-sm text-zinc-400">
          No verified theatres matched yet. Use Admin Dashboard → Staging to import and verify OpenStreetMap cinemas.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {theatres.map((t) => (
            <div key={t.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
              <div className="text-xs text-amber-400">
                {t.cinema_type} · {t.city_name} · {t.screen_count} screen(s)
              </div>
              <div className="mt-1 font-bold text-white">{t.name}</div>
              <div className="text-xs text-zinc-400">{t.address}</div>
              <button
                type="button"
                onClick={() => onNavigate(`/theatres/${t.id}`)}
                className="mt-3 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
              >
                View Screens & Seating
              </button>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}

export function TheatreDetailsPage({
  theatreId,
  onNavigate,
}: {
  theatreId: string;
  onNavigate: (to: string) => void;
}) {
  const [screens, setScreens] = useState<
    Array<{ id: string; name: string; screen_type: string; total_seats: number; active_layout_version_id: string | null }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/v1/theatres/${encodeURIComponent(theatreId)}/screens`)
      .then((r) => r.json())
      .then((d: { screens?: typeof screens }) => setScreens(d.screens ?? []))
      .catch(() => setScreens([]))
      .finally(() => setLoading(false));
  }, [theatreId]);

  return (
    <PageShell title="Theatre Screens & Seating" subtitle="Select a verified screen to view its exact seat arrangement.">
      {loading ? (
        <p className="text-sm text-zinc-400">Loading screens...</p>
      ) : screens.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
          <p className="text-sm text-zinc-400">
            No screens have been added to this theatre yet. Add a screen and publish its seat layout in Admin → Seating.
          </p>
          <button
            type="button"
            onClick={() => onNavigate("/admin")}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
          >
            Open Admin Seating Editor
          </button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {screens.map((s) => (
            <div key={s.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 space-y-2">
              <div className="text-xs font-semibold text-amber-400">{s.screen_type}</div>
              <div className="font-bold text-white">{s.name}</div>
              <div className="text-xs text-zinc-400">{s.total_seats} verified seats</div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate(`/seats/2d?screenId=${encodeURIComponent(s.id)}`)}
                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
                >
                  2D Seat Map
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(`/seats/3d?screenId=${encodeURIComponent(s.id)}`)}
                  className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  3D Auditorium
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}

export function SeatExperiencePage({
  initialMode,
  screenId,
  onNavigate,
}: {
  initialMode: "2d" | "3d" | "preview";
  screenId?: string;
  onNavigate: (to: string) => void;
}) {
  const [mode, setMode] = useState<"2d" | "3d">(initialMode === "3d" || initialMode === "preview" ? "3d" : "2d");
  const [selected, setSelected] = useState<string[]>([]);
  const [rowsCount, setRowsCount] = useState(0);
  const [colsCount, setColsCount] = useState(0);
  const [seats, setSeats] = useState<SeatItem[]>([]);
  const [screenName, setScreenName] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!screenId) {
      setSeats([]);
      setErrorMsg("No theatre screen selected. Pick a verified theatre and screen first.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    fetch(`/api/v1/screens/${encodeURIComponent(screenId)}/layout`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("No verified seat layout published for this screen yet."))))
      .then((d: { screen?: { name: string }; layoutVersion?: { rows_count: number; cols_count: number }; seats?: SeatItem[] }) => {
        if (!d.layoutVersion || !d.seats || d.seats.length === 0) {
          setErrorMsg("No verified seat layout published for this screen yet.");
          setSeats([]);
          return;
        }
        setScreenName(d.screen?.name ?? "");
        setRowsCount(d.layoutVersion.rows_count);
        setColsCount(d.layoutVersion.cols_count);
        setSeats(d.seats);
      })
      .catch((err) => {
        setSeats([]);
        setErrorMsg(err instanceof Error ? err.message : "Could not load screen layout.");
      })
      .finally(() => setLoading(false));
  }, [screenId]);

  function toggleSeat(seat: SeatItem) {
    setSelected((prev) =>
      prev.includes(seat.seat_code) ? prev.filter((c) => c !== seat.seat_code) : [...prev, seat.seat_code]
    );
  }

  return (
    <PageShell
      title={mode === "2d" ? "2D Seat Arrangement" : "3D Auditorium & Screen View"}
      subtitle={screenName ? `Verified layout for ${screenName}` : "Theatre-specific seat arrangement from Cloudflare D1"}
    >
      {loading ? (
        <p className="text-sm text-zinc-400">Loading verified seat layout...</p>
      ) : errorMsg || seats.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-6">
          <p className="text-sm text-zinc-300">{errorMsg ?? "No seat layout available."}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate("/theatres")}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black"
            >
              Browse Verified Theatres
            </button>
            <button
              type="button"
              onClick={() => onNavigate("/admin")}
              className="rounded-lg bg-zinc-800 px-4 py-2 text-xs font-semibold text-white"
            >
              Publish Layout in Admin
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode("2d")}
                className={`rounded-lg px-4 py-2 text-xs font-semibold ${mode === "2d" ? "bg-amber-500 text-black" : "bg-zinc-900 text-white"}`}
              >
                2D Grid
              </button>
              <button
                type="button"
                onClick={() => setMode("3d")}
                className={`rounded-lg px-4 py-2 text-xs font-semibold ${mode === "3d" ? "bg-amber-500 text-black" : "bg-zinc-900 text-white"}`}
              >
                3D Auditorium & Screen View
              </button>
            </div>
            <div className="text-xs text-zinc-400">
              {selected.length > 0 ? `Selected: ${selected.join(", ")}` : `${seats.length} verified seats`}
            </div>
          </div>

          {mode === "2d" ? (
            <SeatGrid2D
              rowsCount={rowsCount}
              colsCount={colsCount}
              seats={seats}
              selectedCodes={selected}
              onToggleSeat={toggleSeat}
            />
          ) : (
            <Auditorium3D
              rowsCount={rowsCount}
              colsCount={colsCount}
              seats={seats}
              selectedCodes={selected}
              onSelectSeat={toggleSeat}
            />
          )}
        </>
      )}
    </PageShell>
  );
}

export function ProfileAndAccountPage({ section }: { section: "profile" | "bookings" | "favourites" }) {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [saved, setSaved] = useState<Array<{ movieId: string; title: string }>>([]);
  const [bookings, setBookings] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName ?? "");
    void listSavedMovies(user.uid).then(setSaved);
    void listUserBookings(user.uid).then(setBookings);
  }, [user]);

  if (!user) {
    return (
      <PageShell title="Account Required" subtitle="Sign in to view your profile, favourites, or booking history.">
        <AuthPanel />
      </PageShell>
    );
  }

  return (
    <PageShell
      title={section === "profile" ? "Your Profile" : section === "bookings" ? "Booking History" : "Favourites"}
    >
      {section === "profile" && (
        <div className="max-w-md space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
          <div className="text-xs text-zinc-400">Signed in as {user.email}</div>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Display Name"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            onClick={async () => {
              await updateUserProfile(user.uid, { displayName });
              setMsg("Profile saved to Firestore.");
            }}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black"
          >
            Save Profile
          </button>
          {msg && <p className="text-xs text-emerald-400">{msg}</p>}
        </div>
      )}
      {section === "bookings" && (
        <div className="space-y-2">
          {bookings.length === 0 ? (
            <p className="text-sm text-zinc-400">No confirmed bookings yet. Live bookings activate when an authorized provider is connected.</p>
          ) : (
            bookings.map((b) => (
              <div key={String(b.id)} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm">
                Booking {String(b.id)}
              </div>
            ))
          )}
        </div>
      )}
      {section === "favourites" && (
        <div className="space-y-2">
          {saved.length === 0 ? (
            <p className="text-sm text-zinc-400">No saved movies yet.</p>
          ) : (
            saved.map((m) => (
              <div key={m.movieId} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <span>{m.title}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await toggleSavedMovie(user.uid, m.movieId, m.title, false);
                    setSaved((prev) => prev.filter((x) => x.movieId !== m.movieId));
                  }}
                  className="text-xs text-rose-400"
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </PageShell>
  );
}

export function AdminRoutePage() {
  return (
    <PageShell title="Administration">
      <AdminDashboard />
    </PageShell>
  );
}

export function ContributePage() {
  return (
    <PageShell
      title="Contribute to KARTHIK.MOVIES"
      subtitle="Help keep the theatre directory accurate and useful for moviegoers across India."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="font-semibold text-white">Suggest a theatre update</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Let us know about a missing theatre, an incorrect address, or outdated cinema details. Listings are reviewed before they appear in the verified directory.
          </p>
          <a
            href="mailto:support@karthik.movies?subject=Theatre%20directory%20suggestion"
            className="mt-4 inline-flex rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black"
          >
            Email a suggestion
          </a>
        </section>
        <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="font-semibold text-white">Improve map data</h2>
          <p className="mt-2 text-sm text-zinc-400">
            Theatre location data uses OpenStreetMap. You can help improve the underlying map by contributing directly to the OpenStreetMap project.
          </p>
          <a
            href="https://www.openstreetmap.org/"
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-white hover:border-amber-500"
          >
            Visit OpenStreetMap
          </a>
        </section>
      </div>
      <p className="text-xs text-zinc-500">
        Suggestions are not published automatically; theatre listings and seating layouts require verification.
      </p>
    </PageShell>
  );
}

export function LegalPage({ type }: { type: "privacy" | "terms" | "contact" }) {
  return (
    <PageShell
      title={type === "privacy" ? "Privacy Policy" : type === "terms" ? "Terms & Conditions" : "Contact KARTHIK.MOVIES"}
    >
      <div className="max-w-3xl space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-sm text-zinc-300">
        {type === "privacy" && (
          <p>
            KARTHIK.MOVIES stores your authentication profile and favourites privately in Firebase Firestore under strict per-user security rules. Theatre location data includes OpenStreetMap contributors’ data, available under ODbL.
          </p>
        )}
        {type === "terms" && (
          <p>
            Seat layouts represent verified screen geometries. Live ticket availability and reservations require an authorized cinema or ticketing partner integration.
          </p>
        )}
        {type === "contact" && (
          <p>
            For cinema operator listings, data corrections, or support, contact the KARTHIK.MOVIES team at support@karthik.movies.
          </p>
        )}
      </div>
    </PageShell>
  );
}
