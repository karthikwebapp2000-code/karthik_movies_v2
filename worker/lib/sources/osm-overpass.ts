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
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter",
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

  constructor(details: string) {
    super("All OpenStreetMap Overpass servers failed to return valid JSON.");
    this.name = "OverpassImportError";
    this.details = details;
  }
}

/** Remove UI suffixes such as "(TN)" or "(IN-TN)" before using a name in Overpass QL. */
export function stripBoundarySuffix(value: string): string {
  return value.trim().replace(/\s*\((?:IN-)?[A-Z0-9-]{2,6}\)\s*$/i, "").trim();
}

function escapeOverpassRegex(value: string): string {
  return stripBoundarySuffix(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

async function postOverpassQuery(query: string): Promise<ExternalTheatreRecord[]> {
  const failures: string[] = [];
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

      if (!response.ok) {
        failures.push(`${endpoint}: HTTP ${response.status}${extractRemark(text) ? ` - ${extractRemark(text)}` : ""}`);
        continue;
      }
      if (!trimmed || trimmed.startsWith("<")) {
        failures.push(`${endpoint}: ${extractRemark(text) ?? "returned an empty or non-JSON response"}`);
        continue;
      }

      let payload: { elements?: unknown };
      try {
        payload = JSON.parse(trimmed) as { elements?: unknown };
      } catch {
        failures.push(`${endpoint}: response was not valid JSON`);
        continue;
      }
      if (!Array.isArray(payload.elements)) {
        failures.push(`${endpoint}: JSON response did not contain an elements array`);
        continue;
      }
      return mapOverpassElements(payload.elements as OverpassElement[]);
    } catch (err) {
      failures.push(`${endpoint}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new OverpassImportError(failures.join("; ").slice(0, 1500));
}

export async function fetchOsmCinemasNearCity(params: {
  cityLat: number;
  cityLng: number;
  cityName?: string;
  stateName?: string;
  stateIsoCode?: string;
  radiusMeters?: number;
}): Promise<ExternalTheatreRecord[]> {
  const radius = Math.min(Math.max(params.radiusMeters ?? 25000, 1000), 50000);
  const cityName = params.cityName ? escapeOverpassRegex(params.cityName) : "";
  const stateCode = params.stateIsoCode?.trim().toUpperCase();
  const stateArea = stateCode
    ? `area["ISO3166-2"="${stateCode.startsWith("IN-") ? stateCode : `IN-${stateCode}`}"]->.stateArea;`
    : "";
  const cityBoundaryFilter = cityName
    ? `relation["boundary"="administrative"]["name"~"^${cityName}$",i]["admin_level"~"^(6|7|8|9|10)$"]${stateCode ? "(area.stateArea)" : ""};\n  way["boundary"="administrative"]["name"~"^${cityName}$",i]["admin_level"~"^(6|7|8|9|10)$"]${stateCode ? "(area.stateArea)" : ""};`
    : `is_in(${params.cityLat},${params.cityLng})->.containingAreas;\n  area.containingAreas["admin_level"~"^(6|7|8|9|10)$"]->.cityAreas;`;
  const boundarySet = cityName ? ".cityBoundaries" : ".cityAreas";
  const boundaryDeclaration = cityName ? `(${cityBoundaryFilter})->.cityBoundaries;\n.cityBoundaries map_to_area->.cityAreas;` : cityBoundaryFilter;
  const query = `
[out:json][timeout:25];
${stateArea}
${boundaryDeclaration}
(
  node["amenity"="cinema"](area.cityAreas);
  way["amenity"="cinema"](area.cityAreas);
);
out center tags;
`.trim();
  // Keep the variable explicit to make the intended city/district boundary source clear to future edits.
  void boundarySet;
  const boundaryResults = await postOverpassQuery(query);
  if (boundaryResults.length > 0 || cityName || !stateCode) return boundaryResults;

  // Some Overpass instances do not return areas for is_in(); retain a coordinate-radius fallback.
  const fallbackQuery = `
[out:json][timeout:25];
(
  node["amenity"="cinema"](around:${radius},${params.cityLat},${params.cityLng});
  way["amenity"="cinema"](around:${radius},${params.cityLat},${params.cityLng});
);
out center tags;
`.trim();
  return postOverpassQuery(fallbackQuery);
}

/** State-wide Overpass query by ISO3166-2 code (e.g. "IN-TN" for Tamil Nadu). */
export async function fetchOsmCinemasInState(iso3166_2: string, stateName?: string): Promise<ExternalTheatreRecord[]> {
  const normalized = iso3166_2.trim().toUpperCase();
  const isoCode = normalized.startsWith("IN-") ? normalized : `IN-${normalized}`;
  if (!/^IN-[A-Z0-9]{2,3}$/.test(isoCode)) {
    throw new Error(`Invalid ISO3166-2 state code: ${iso3166_2}`);
  }
  const cleanStateName = stateName ? escapeOverpassRegex(stateName) : "";
  const namedBoundaryQuery = cleanStateName
    ? `\n  relation["boundary"="administrative"]["name"~"^${cleanStateName}$",i];\n  way["boundary"="administrative"]["name"~"^${cleanStateName}$",i];`
    : "";
  const query = `
[out:json][timeout:25];
area["ISO3166-2"="${isoCode}"]->.stateArea;
(
  node["amenity"="cinema"](area.stateArea);
  way["amenity"="cinema"](area.stateArea);${namedBoundaryQuery}
);
out center tags;
`.trim();
  return postOverpassQuery(query);
}
