export interface ExternalTheatreRecord {
  sourceRecordId: string;
  name: string;
  address: string;
  area?: string;
  cityName?: string;
  districtName?: string;
  stateName?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  operatorName?: string;
  screenCount: number;
  tags: Record<string, string | undefined>;
  rawPayload: unknown;
}

const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
] as const;

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

export function mapOverpassElements(elements: OverpassElement[]): ExternalTheatreRecord[] {
  const records: ExternalTheatreRecord[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const name = tags.name?.trim();
    if (!name) continue;

    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const cityName =
      tags["addr:city"]?.trim() ||
      tags["is_in:city"]?.trim() ||
      tags["addr:town"]?.trim() ||
      tags["addr:village"]?.trim() ||
      undefined;
    const districtName =
      tags["addr:district"]?.trim() ||
      tags["is_in:district"]?.trim() ||
      tags["addr:subdistrict"]?.trim() ||
      undefined;
    const addressParts = [
      tags["addr:housenumber"],
      tags["addr:street"],
      tags["addr:suburb"] ?? tags["addr:neighbourhood"],
      cityName,
      districtName,
      tags["addr:state"],
      tags["addr:postcode"],
    ].filter((part): part is string => Boolean(part && part.trim().length > 0));

    const screensParsed = Number(tags.screens ?? tags["cinema:screens"] ?? "1");
    const screenCount = !Number.isNaN(screensParsed) && screensParsed >= 1 ? Math.floor(screensParsed) : 1;

    records.push({
      sourceRecordId: `${el.type}/${el.id}`,
      name,
      address: addressParts.length > 0 ? addressParts.join(", ") : `${name} (OSM ${el.type}/${el.id})`,
      area: tags["addr:suburb"] ?? tags["addr:neighbourhood"] ?? undefined,
      cityName,
      districtName,
      stateName: tags["addr:state"]?.trim() || undefined,
      postalCode: tags["addr:postcode"]?.trim() || undefined,
      latitude: lat,
      longitude: lng,
      operatorName: tags.operator?.trim() || undefined,
      screenCount,
      tags,
      rawPayload: el,
    });
  }
  return records;
}

async function postOverpassQuery(query: string): Promise<ExternalTheatreRecord[]> {
  let lastError = "Overpass API request failed";
  for (const endpoint of OVERPASS_MIRRORS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded; charset=utf-8",
          "user-agent": "KARTHIK.MOVIES-V2/1.0 (OpenStreetMap ODbL theatre ingestion)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(15_000),
      });

      if (response.status === 429 || response.status === 504 || response.status >= 500) {
        lastError = `${endpoint} returned HTTP ${response.status}`;
        continue;
      }

      if (!response.ok) {
        throw new Error(`Overpass API returned HTTP ${response.status}`);
      }

      const json = (await response.json()) as { elements?: OverpassElement[] };
      return mapOverpassElements(json.elements ?? []);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

export async function fetchOsmCinemasNearCity(params: {
  cityLat: number;
  cityLng: number;
  radiusMeters?: number;
}): Promise<ExternalTheatreRecord[]> {
  const radius = Math.min(Math.max(params.radiusMeters ?? 25000, 1000), 50000);
  const query = `
[out:json][timeout:25];
(
  node["amenity"="cinema"](around:${radius},${params.cityLat},${params.cityLng});
  way["amenity"="cinema"](around:${radius},${params.cityLat},${params.cityLng});
  relation["amenity"="cinema"](around:${radius},${params.cityLat},${params.cityLng});
);
out center tags;
`.trim();
  return postOverpassQuery(query);
}

/**
 * State-wide Overpass query by ISO3166-2 code (e.g. "IN-TN" for Tamil Nadu).
 */
export async function fetchOsmCinemasInState(iso3166_2: string): Promise<ExternalTheatreRecord[]> {
  const normalized = iso3166_2.trim().toUpperCase();
  const isoCode = normalized.startsWith("IN-") ? normalized : `IN-${normalized}`;
  if (!/^IN-[A-Z0-9]{2,3}$/.test(isoCode)) {
    throw new Error(`Invalid ISO3166-2 state code: ${iso3166_2}`);
  }
  const query = `
[out:json][timeout:25];
area["ISO3166-2"="${isoCode}"]->.a;
(
  nwr["amenity"="cinema"](area.a);
);
out center tags;
`.trim();
  return postOverpassQuery(query);
}
