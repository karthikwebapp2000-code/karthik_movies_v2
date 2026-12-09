import { useEffect, useMemo, useState } from "react";
import { PageShell } from "./Pages";

type StateOption = { id: string; name: string };
type CityOption = { id: string; name: string; slug: string };

export function LocationSelectPage({
  selectedCity,
  onSelectCity,
  onNavigate,
}: {
  selectedCity: string;
  onSelectCity: (city: string) => void;
  onNavigate: (to: string) => void;
}) {
  const [states, setStates] = useState<StateOption[]>([]);
  const [cities, setCities] = useState<CityOption[]>([]);
  const [stateCode, setStateCode] = useState("TN");
  const [stateSearch, setStateSearch] = useState("");
  const [citySearch, setCitySearch] = useState("");
  const [loadingCities, setLoadingCities] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/states")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Could not load states"))))
      .then((data: { states?: StateOption[] }) => {
        if (!cancelled) {
          const list = data.states ?? [];
          setStates(list);
          if (list.length > 0 && !list.some((state) => state.id === stateCode)) {
            setStateCode(list[0].id);
          }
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
    let cancelled = false;
    setLoadingCities(true);
    fetch(`/api/v1/cities?state=${encodeURIComponent(stateCode)}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Could not load cities"))))
      .then((data: { cities?: CityOption[] }) => {
        if (!cancelled) setCities(data.cities ?? []);
      })
      .catch(() => {
        if (!cancelled) setCities([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCities(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stateCode]);

  const filteredStates = useMemo(() => {
    const query = stateSearch.trim().toLowerCase();
    return query
      ? states.filter((state) => state.name.toLowerCase().includes(query) || state.id.toLowerCase().includes(query))
      : states;
  }, [states, stateSearch]);

  const filteredCities = useMemo(() => {
    const query = citySearch.trim().toLowerCase();
    return query ? cities.filter((city) => city.name.toLowerCase().includes(query)) : cities;
  }, [cities, citySearch]);

  return (
    <PageShell title="Select State & City" subtitle={`Current selection: ${selectedCity || "None"}`}>
      <div className="max-w-2xl space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-zinc-300">
            Search states
            <input
              type="search"
              value={stateSearch}
              onChange={(event) => setStateSearch(event.target.value)}
              placeholder="Search by state or code..."
              aria-label="Search states"
              className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="block text-sm text-zinc-300">
            State
            <select
              value={stateCode}
              onChange={(event) => setStateCode(event.target.value)}
              aria-label="Select state"
              className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              {filteredStates.length === 0 ? (
                <option value="TN">Tamil Nadu (connect D1 for all states)</option>
              ) : (
                filteredStates.map((state) => (
                  <option key={state.id} value={state.id}>{state.name}</option>
                ))
              )}
            </select>
          </label>
        </div>

        <label className="block max-w-md text-sm text-zinc-300">
          Search cities
          <input
            type="search"
            value={citySearch}
            onChange={(event) => setCitySearch(event.target.value)}
            placeholder="Search city..."
            aria-label="Search cities"
            className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
        </label>

        {loadingCities ? (
          <p className="text-sm text-zinc-400" role="status">Loading cities...</p>
        ) : filteredCities.length === 0 ? (
          <p className="text-sm text-zinc-400">No cities found. Try another search or state.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {filteredCities.map((city) => (
              <button
                key={city.id}
                type="button"
                onClick={() => {
                  onSelectCity(city.name);
                  onNavigate("/theatres");
                }}
                className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-left hover:border-amber-500"
              >
                <div className="font-semibold text-white">{city.name}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
