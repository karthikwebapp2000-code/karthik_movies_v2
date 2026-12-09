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

export interface OverpassFetchResult {
  records: ExternalTheatreRecord[];
  rawCount: number;
  debugQuery: string;
}

const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
] as const;

const OVERPASS_USER_AGENT = "KarthikMoviesAdmin/1.0 (admin@sendhurpandian.in)";

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

export class OverpassImportError extends Error {
  readonly details: string;
  readonly debugQuery: string;
  readonly lastStatus?: number;
  readonly responsePreview?: string;

  constructor(details: string, debugQuery: string, lastStatus?: number, responsePreview?: string) {
    super("All OpenStreetMap Overpass servers failed to return valid JSON.");
    this.name = "OverpassImportError";
    this.details = details;
    this.debugQuery = debugQuery;
    this.lastStatus = lastStatus;
    this.responsePreview = responsePreview;
  }
}

/** Remove UI suffixes such as "(TN)" or "(IN-TN)" before querying OSM. */
export function cleanOsmPlaceName(value: string): string {
  return value.trim().replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function escapeOverpassRegex(value: string): string {
  return cleanOsmPlaceName(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractRemark(text: string): string | null {
  const match = /<remark\b[^>]*>([\s\S]*?)<\/remark>/i.exec(text);
  return match?.[1]
    ?.replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim() || null;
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

async function postOverpassQuery(query: string): Promise<OverpassFetchResult> {
  const failures: string[] = [];
  let lastStatus: number | undefined;
  let responsePreview = "";

  for (const endpoint of OVERPASS_MIRRORS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": OVERPASS_USER_AGENT,
          Accept: "application/json",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(8_000),
      });
      const text = await response.text();
      const trimmed = text.trim();
      lastStatus = response.status;
      responsePreview = trimmed.slice(0, 150);

      if (!response.ok) {
        failures.push(`${endpoint}: HTTP ${response.status}${extractRemark(text) ? ` - ${extractRemark(text)}` : ""}; response: ${responsePreview}`);
        continue;
      }
      if (!trimmed || trimmed.startsWith("<")) {
        failures.push(`${endpoint}: ${extractRemark(text) ?? "returned an empty or non-JSON response"}; response: ${responsePreview}`);
        continue;
      }

      let payload: { elements?: unknown };
      try {
        payload = JSON.parse(trimmed) as { elements?: unknown };
      } catch {
        failures.push(`${endpoint}: response was not valid JSON; response: ${responsePreview}`);
        continue;
      }
      if (!Array.isArray(payload.elements)) {
        failures.push(`${endpoint}: JSON response did not contain an elements array; response: ${responsePreview}`);
        continue;
      }
      const elements = payload.elements as OverpassElement[];
      return { records: mapOverpassElements(elements), rawCount: elements.length, debugQuery: query };
    } catch (err) {
      failures.push(`${endpoint}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new OverpassImportError(failures.join("; ").slice(0, 2500), query, lastStatus, responsePreview);
}

function buildCityAreaQuery(cityName: string): string {
  const safeName = escapeOverpassRegex(cityName);
  return `
[out:json][timeout:25];
area["boundary"="administrative"]["name"~"^${safeName}",i]->.searchArea;
(
  node["amenity"="cinema"](area.searchArea);
  way["amenity"="cinema"](area.searchArea);
  relation["amenity"="cinema"](area.searchArea);
);
out center;
`.trim();
}

function buildCityRadiusQuery(lat: number, lon: number, radius: number): string {
  return `
[out:json][timeout:25];
(
  node["amenity"="cinema"](around:${radius},${lat},${lon});
  way["amenity"="cinema"](around:${radius},${lat},${lon});
  relation["amenity"="cinema"](around:${radius},${lat},${lon});
);
out center;
`.trim();
}

export async function fetchOsmCinemasNearCity(params: {
  cityLat: number;
  cityLng: number;
  cityName?: string;
  radiusMeters?: number;
}): Promise<OverpassFetchResult> {
  const radius = Math.min(Math.max(params.radiusMeters ?? 25000, 1000), 50000);
  const cityName = params.cityName ? cleanOsmPlaceName(params.cityName) : "";

  if (cityName) {
    const areaQuery = buildCityAreaQuery(cityName);
    let areaResult: OverpassFetchResult | null = null;
    let areaFailure: unknown;
    try {
      areaResult = await postOverpassQuery(areaQuery);
      if (areaResult.rawCount > 0) return areaResult;
    } catch (err) {
      areaFailure = err;
    }

    const radiusQuery = buildCityRadiusQuery(params.cityLat, params.cityLng, radius);
    try {
      const radiusResult = await postOverpassQuery(radiusQuery);
      return {
        ...radiusResult,
        debugQuery: `${areaQuery}\n\n// 25km radius fallback\n${radiusQuery}`,
      };
    } catch (radiusFailure) {
      const details = [areaFailure, radiusFailure]
        .filter(Boolean)
        .map((err) => (err instanceof Error ? ("details" in err ? String(err.details) : err.message) : String(err)))
        .join("; ");
      if (radiusFailure instanceof OverpassImportError) {
        throw new OverpassImportError(
          details,
          `${areaQuery}\n\n// 25km radius fallback\n${radiusQuery}`,
          radiusFailure.lastStatus,
          radiusFailure.responsePreview
        );
      }
      throw radiusFailure;
    }
  }

  const query = buildCityRadiusQuery(params.cityLat, params.cityLng, radius);
  return postOverpassQuery(query);
}

/** State-wide Overpass query by ISO3166-2 code (e.g. "IN-TN" for Tamil Nadu). */
export async function fetchOsmCinemasInState(iso3166_2: string): Promise<OverpassFetchResult> {
  const normalized = iso3166_2.trim().toUpperCase();
  const isoCode = normalized.startsWith("IN-") ? normalized : `IN-${normalized}`;
  if (!/^IN-[A-Z0-9]{2,3}$/.test(isoCode)) {
    throw new Error(`Invalid ISO3166-2 state code: ${iso3166_2}`);
  }
  const query = `
[out:json][timeout:25];
area["ISO3166-2"="${isoCode}"]->.stateArea;
(
  node["amenity"="cinema"](area.stateArea);
  way["amenity"="cinema"](area.stateArea);
  relation["amenity"="cinema"](area.stateArea);
);
out center;
`.trim();
  return postOverpassQuery(query);
}
