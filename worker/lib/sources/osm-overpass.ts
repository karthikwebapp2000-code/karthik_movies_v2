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
  warnings?: string[];
}

const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
] as const;
const USER_AGENT = "KarthikMoviesAdmin/1.0 (admin@sendhurpandian.in)";
const OVERPASS_REQUEST_TIMEOUT_MS = 12_000;
const STATE_TILE_DEGREES = 1.5;
const STATE_TILE_CONCURRENCY = 5;

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

type NominatimResult = {
  lat?: string;
  lon?: string;
  boundingbox?: [string, string, string, string];
};

export class OverpassImportError extends Error {
  readonly details: string;
  readonly debugQuery: string;
  readonly lastStatus?: number;
  readonly responsePreview?: string;

  constructor(details: string, debugQuery: string, lastStatus?: number, responsePreview?: string) {
    const statusText = lastStatus === undefined ? "no HTTP response" : `last HTTP status ${lastStatus}`;
    const previewText = responsePreview ? `; response: ${responsePreview.slice(0, 150)}` : "";
    super(`All OpenStreetMap Overpass servers failed (${statusText}${previewText}).`);
    this.name = "OverpassImportError";
    this.details = details;
    this.debugQuery = debugQuery;
    this.lastStatus = lastStatus;
    this.responsePreview = responsePreview?.slice(0, 150);
  }
}

export function cleanOsmPlaceName(value: string): string {
  return value.trim().replace(/\s*\([^)]*\)\s*$/, "").trim();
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
  return elements.flatMap((el) => {
    const tags = el.tags ?? {};
    const name = tags.name?.trim();
    if (!name) return [];
    const latitude = el.lat ?? el.center?.lat;
    const longitude = el.lon ?? el.center?.lon;
    const cityName = tags["addr:city"]?.trim() || tags["is_in:city"]?.trim() || tags["addr:town"]?.trim() || tags["addr:village"]?.trim() || undefined;
    const districtName = tags["addr:district"]?.trim() || tags["is_in:district"]?.trim() || tags["addr:subdistrict"]?.trim() || undefined;
    const addressParts = [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"] ?? tags["addr:neighbourhood"], cityName, districtName, tags["addr:state"], tags["addr:postcode"]]
      .filter((part): part is string => Boolean(part?.trim()));
    const parsedScreens = Number(tags.screens ?? tags["cinema:screens"] ?? "1");
    return [{
      sourceRecordId: `${el.type}/${el.id}`,
      name,
      address: addressParts.length ? addressParts.join(", ") : `${name} (OSM ${el.type}/${el.id})`,
      area: tags["addr:suburb"] ?? tags["addr:neighbourhood"] ?? undefined,
      cityName,
      districtName,
      stateName: tags["addr:state"]?.trim() || undefined,
      postalCode: tags["addr:postcode"]?.trim() || undefined,
      latitude,
      longitude,
      operatorName: tags.operator?.trim() || undefined,
      screenCount: Number.isFinite(parsedScreens) && parsedScreens >= 1 ? Math.floor(parsedScreens) : 1,
      tags,
      rawPayload: el,
    }];
  });
}

async function lookupNominatim(placeName: string, context: string): Promise<NominatimResult> {
  const cleanName = cleanOsmPlaceName(placeName);
  const query = [cleanName, cleanOsmPlaceName(context), "India"].filter(Boolean).join(", ");
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Nominatim lookup failed with HTTP ${response.status}: ${text.trim().slice(0, 150)}`);
  let results: NominatimResult[];
  try {
    results = JSON.parse(text) as NominatimResult[];
  } catch {
    throw new Error(`Nominatim returned non-JSON data: ${text.trim().slice(0, 150)}`);
  }
  const first = results[0];
  if (!first || !Number.isFinite(Number(first.lat)) || !Number.isFinite(Number(first.lon))) {
    throw new Error(`Nominatim found no coordinates for "${query}".`);
  }
  return first;
}

async function postOverpassQuery(query: string): Promise<OverpassFetchResult> {
  const failures: string[] = [];
  let lastStatus: number | undefined;
  let lastPreview = "";
  for (const endpoint of OVERPASS_MIRRORS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(OVERPASS_REQUEST_TIMEOUT_MS),
      });
      const text = await response.text();
      const trimmed = text.trim();
      lastStatus = response.status;
      lastPreview = trimmed.slice(0, 150);
      if (!response.ok) {
        failures.push(`${endpoint}: HTTP ${response.status}${extractRemark(text) ? ` - ${extractRemark(text)}` : ""}; response: ${lastPreview}`);
        continue;
      }
      if (!trimmed || trimmed.startsWith("<")) {
        failures.push(`${endpoint}: ${extractRemark(text) ?? "non-JSON response"}; response: ${lastPreview}`);
        continue;
      }
      let payload: { elements?: unknown };
      try {
        payload = JSON.parse(trimmed) as { elements?: unknown };
      } catch {
        failures.push(`${endpoint}: malformed JSON; response: ${lastPreview}`);
        continue;
      }
      if (!Array.isArray(payload.elements)) {
        failures.push(`${endpoint}: response has no elements array; response: ${lastPreview}`);
        continue;
      }
      const elements = payload.elements as OverpassElement[];
      return { records: mapOverpassElements(elements), rawCount: elements.length, debugQuery: query };
    } catch (error) {
      failures.push(`${endpoint}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new OverpassImportError(failures.join("; ").slice(0, 2500), query, lastStatus, lastPreview);
}

function cityRadiusQuery(lat: number, lon: number): string {
  return `
[out:json][timeout:25];
(
  node["amenity"="cinema"](around:25000,${lat},${lon});
  way["amenity"="cinema"](around:25000,${lat},${lon});
  relation["amenity"="cinema"](around:25000,${lat},${lon});
);
out center;
`.trim();
}

function stateBoundingBoxQuery(south: number, west: number, north: number, east: number): string {
  return `
[out:json][timeout:25];
(
  node["amenity"="cinema"](${south},${west},${north},${east});
  way["amenity"="cinema"](${south},${west},${north},${east});
  relation["amenity"="cinema"](${south},${west},${north},${east});
);
out center;
`.trim();
}

function splitBoundingBox(south: number, north: number, west: number, east: number): Array<[number, number, number, number]> {
  const latSteps = Math.max(1, Math.ceil((north - south) / STATE_TILE_DEGREES));
  const lonSteps = Math.max(1, Math.ceil((east - west) / STATE_TILE_DEGREES));
  const tiles: Array<[number, number, number, number]> = [];
  for (let latIndex = 0; latIndex < latSteps; latIndex++) {
    const tileSouth = south + ((north - south) * latIndex) / latSteps;
    const tileNorth = latIndex === latSteps - 1 ? north : south + ((north - south) * (latIndex + 1)) / latSteps;
    for (let lonIndex = 0; lonIndex < lonSteps; lonIndex++) {
      const tileWest = west + ((east - west) * lonIndex) / lonSteps;
      const tileEast = lonIndex === lonSteps - 1 ? east : west + ((east - west) * (lonIndex + 1)) / lonSteps;
      tiles.push([tileSouth, tileNorth, tileWest, tileEast]);
    }
  }
  return tiles;
}

async function fetchStateTiles(tiles: Array<[number, number, number, number]>): Promise<OverpassFetchResult> {
  const results: OverpassFetchResult[] = [];
  const failures: string[] = [];
  let cursor = 0;
  const worker = async () => {
    while (true) {
      const index = cursor++;
      if (index >= tiles.length) return;
      const [south, north, west, east] = tiles[index];
      const query = stateBoundingBoxQuery(south, west, north, east);
      try {
        results[index] = await postOverpassQuery(query);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(STATE_TILE_CONCURRENCY, tiles.length) }, () => worker()));

  if (results.length === 0 || results.every((result) => !result)) {
    const lastFailure = failures[failures.length - 1] ?? "No tile returned a result.";
    const lastStatusMatch = /last HTTP status (\d+)/.exec(lastFailure);
    const responseMatch = /response: ([^;]*)/.exec(lastFailure);
    const allQueries = tiles.map(([south, north, west, east]) => stateBoundingBoxQuery(south, west, north, east)).join("\n\n");
    throw new OverpassImportError(
      `All ${tiles.length} smaller state-area queries failed. ${failures.join("; ")}`.slice(0, 2500),
      allQueries,
      lastStatusMatch ? Number(lastStatusMatch[1]) : undefined,
      responseMatch?.[1]
    );
  }

  const successfulResults = results.filter((result): result is OverpassFetchResult => Boolean(result));
  const uniqueRecords = new Map<string, ExternalTheatreRecord>();
  for (const result of successfulResults) {
    for (const record of result.records) uniqueRecords.set(record.sourceRecordId, record);
  }
  const debugQuery = successfulResults.map((result) => result.debugQuery).join("\n\n");
  return {
    records: [...uniqueRecords.values()],
    rawCount: successfulResults.reduce((total, result) => total + result.rawCount, 0),
    debugQuery,
    warnings: failures.length ? [`${failures.length} of ${tiles.length} state tiles failed; results may be partial.`, ...failures].slice(0, 10) : undefined,
  };
}

export async function fetchOsmCinemasNearCity(params: {
  cityLat: number;
  cityLng: number;
  cityName: string;
  stateName: string;
}): Promise<OverpassFetchResult> {
  const location = await lookupNominatim(params.cityName, params.stateName);
  return postOverpassQuery(cityRadiusQuery(Number(location.lat), Number(location.lon)));
}

export async function fetchOsmCinemasInState(stateName: string): Promise<OverpassFetchResult> {
  const location = await lookupNominatim(stateName, "");
  const box = location.boundingbox?.map(Number);
  if (!box || box.length !== 4 || box.some((value) => !Number.isFinite(value))) {
    throw new Error(`Nominatim did not provide a valid bounding box for "${cleanOsmPlaceName(stateName)}, India".`);
  }
  const [south, north, west, east] = box;
  // State-wide queries often exceed Overpass' execution limits. Use bounded bbox tiles
  // from the outset; small concurrent queries are more reliable than one statewide query.
  return fetchStateTiles(splitBoundingBox(south, north, west, east));
}
