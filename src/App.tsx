import { useState } from "react";
import { Clapperboard, MapPin, Menu, X } from "lucide-react";
import { AuthPanel } from "./auth/AuthPanel";
import { usePathname } from "./lib/router";
import {
  AdminRoutePage,
  LegalPage,
  MoviesDiscoveryPage,
  PageShell,
  ProfileAndAccountPage,
  SeatExperiencePage,
  TheatreDetailsPage,
} from "./pages/Pages";
import { TheatreDirectoryPage } from "./pages/TheatreDirectoryPage";
import { LocationSelectPage } from "./pages/LocationSelectPage";
import { ContributePage } from "./pages/ContributePage";

function readSavedCity(): string {
  try {
    return window.localStorage.getItem("selectedCity")?.trim() || "Madurai";
  } catch {
    return "Madurai";
  }
}

export default function App() {
  const [fullPath, navigate] = usePathname();
  const [pathname, search] = fullPath.split("?");
  const queryParams = new URLSearchParams(search ?? "");
  const screenId = queryParams.get("screenId") ?? undefined;

  const [mobileMenu, setMobileMenu] = useState(false);
  const [selectedCity, setSelectedCity] = useState(readSavedCity);

  function updateSelectedCity(city: string) {
    const nextCity = city.trim() || "Madurai";
    setSelectedCity(nextCity);
    try {
      window.localStorage.setItem("selectedCity", nextCity);
    } catch {
      // Keep the in-memory selection if browser storage is unavailable.
    }
  }

  function renderRoute() {
    if (pathname === "/" || pathname === "/movies") return <MoviesDiscoveryPage onNavigate={navigate} />;
    if (pathname.startsWith("/movies/")) {
      return (
        <PageShell title="Movie Details" subtitle="Showtimes require an authorized feed or verified theatre schedule.">
          <button
            type="button"
            onClick={() => navigate("/theatres")}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black"
          >
            Browse Verified Theatres
          </button>
        </PageShell>
      );
    }
    if (pathname === "/location") {
      return <LocationSelectPage selectedCity={selectedCity} onSelectCity={updateSelectedCity} onNavigate={navigate} />;
    }
    if (pathname === "/theatres" || pathname === "/showtimes") {
      return <TheatreDirectoryPage onNavigate={navigate} selectedCity={selectedCity} />;
    }
    if (pathname.startsWith("/theatres/")) {
      const theatreId = pathname.replace("/theatres/", "");
      return <TheatreDetailsPage theatreId={theatreId} onNavigate={navigate} />;
    }
    if (pathname === "/seats/2d") return <SeatExperiencePage initialMode="2d" screenId={screenId} onNavigate={navigate} />;
    if (pathname === "/seats/3d") return <SeatExperiencePage initialMode="3d" screenId={screenId} onNavigate={navigate} />;
    if (pathname === "/seats/preview") return <SeatExperiencePage initialMode="preview" screenId={screenId} onNavigate={navigate} />;
    if (pathname === "/booking-summary") {
      return (
        <PageShell
          title="Booking Summary"
          subtitle="Live seat locks and authorized payment confirmation require an authorized ticketing provider."
        >
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Provider status: NOT CONNECTED. No real charge or cinema reservation has been made.
          </div>
        </PageShell>
      );
    }
    if (pathname === "/login" || pathname === "/register" || pathname === "/profile") {
      return <ProfileAndAccountPage section="profile" />;
    }
    if (pathname === "/bookings") return <ProfileAndAccountPage section="bookings" />;
    if (pathname === "/favourites") return <ProfileAndAccountPage section="favourites" />;
    if (pathname === "/admin") return <AdminRoutePage />;
    if (pathname === "/contribute") return <ContributePage />;
    if (pathname === "/privacy") return <LegalPage type="privacy" />;
    if (pathname === "/terms") return <LegalPage type="terms" />;
    if (pathname === "/contact") return <LegalPage type="contact" />;

    return <MoviesDiscoveryPage onNavigate={navigate} />;
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-white flex flex-col">
      <header className="sticky top-0 z-30 border-b border-zinc-900 bg-[#09090b]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <button type="button" onClick={() => navigate("/")} className="flex items-center gap-2 font-bold">
            <Clapperboard className="text-amber-400" size={20} />
            <span>KARTHIK<span className="text-amber-400">.</span>MOVIES</span>
          </button>

          <nav className="hidden items-center gap-5 text-sm text-zinc-300 md:flex">
            <button type="button" onClick={() => navigate("/movies")}>Movies</button>
            <button type="button" onClick={() => navigate("/theatres")}>Theatres</button>
            <button type="button" onClick={() => navigate("/seats/3d")}>3D Seats</button>
            <button type="button" onClick={() => navigate("/bookings")}>Bookings</button>
            <button type="button" onClick={() => navigate("/admin")} className="text-amber-400">Admin</button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/location")}
              className="flex items-center gap-1 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <MapPin size={14} className="text-amber-400" /> {selectedCity}
            </button>
            <AuthPanel />
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="rounded-lg p-1.5 md:hidden"
              aria-label="Toggle menu"
            >
              {mobileMenu ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileMenu && (
          <div className="flex flex-col gap-2 border-t border-zinc-900 px-4 py-3 text-sm md:hidden">
            {[
              ["Movies", "/movies"],
              ["Theatres", "/theatres"],
              ["2D Seats", "/seats/2d"],
              ["3D Auditorium", "/seats/3d"],
              ["Bookings", "/bookings"],
              ["Favourites", "/favourites"],
              ["Profile", "/profile"],
              ["Admin", "/admin"],
            ].map(([label, to]) => (
              <button
                key={to}
                type="button"
                onClick={() => {
                  navigate(to);
                  setMobileMenu(false);
                }}
                className="text-left py-1 text-zinc-200"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1">{renderRoute()}</main>

      <footer className="border-t border-zinc-900 px-4 py-6 text-center text-xs text-zinc-500">
        <div className="flex justify-center gap-4">
          <button type="button" onClick={() => navigate("/privacy")}>Privacy</button>
          <button type="button" onClick={() => navigate("/terms")}>Terms</button>
          <button type="button" onClick={() => navigate("/contact")}>Contact</button>
        </div>
        <p className="mt-2">KARTHIK.MOVIES V2 · Theatre map data © OpenStreetMap contributors (ODbL)</p>
      </footer>
    </div>
  );
}
