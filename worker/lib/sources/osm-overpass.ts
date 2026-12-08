export interface ExternalTheatreRecord {
  sourceRecordId: string;
  name: string;
  address: string;
  area?: string;
  cityName?: string;
  stateName?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  operatorName?: string;
  screenCount: number;
  tags: Record<string, string | undefined>;
  rawPayload: unknown;
}

const OVERPASS_ENDPOINT = "https://overpass-api.de/api/interpreter";

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

function mapOverpassElements(elements: OverpassElement[]): ExternalTheatreRecord[] {
  const records: ExternalTheatreRecord[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const name = tags.name?.trim();
    if (!name) continue;

    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const addressParts = [
      tags["addr:housenumber"],
      tags["addr:street"],
      tags["addr:suburb"] ?? tags["addr:neighbourhood"],
      tags["addr:city"],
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
      cityName: tags["addr:city"] ?? undefined,
      stateName: tags["addr:state"] ?? undefined,
      postalCode: tags["addr:postcode"] ?? undefined,
      latitude: lat,
      longitude: lng,
      operatorName: tags.operator ?? undefined,
      screenCount,
      tags,
      rawPayload: el,
    });
  }
  return records;
}

async function postOverpassQuery(query: string): Promise<ExternalTheatreRecord[]> {
  const response = await fetch(OVERPASS_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded; charset=utf-8",
      "user-agent": "KARTHIK.MOVIES-V2/1.0 (OpenStreetMap ODbL theatre ingestion)",
    },
    body: `data=${encodeURIComponent(query)}`,
  });

  if (!response.ok) {
    throw new Error(`Overpass API returned HTTP ${response.status}`);
  }

  const json = (await response.json()) as { elements?: OverpassElement[] };
  return mapOverpassElements(json.elements ?? []);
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
  const query = `
[out:json][timeout:45];
area["ISO3166-2"="${iso3166_2}"]->.searchArea;
(
  node["amenity"="cinema"](area.searchArea);
  way["amenity"="cinema"](area.searchArea);
  relation["amenity"="cinema"](area.searchArea);
);
out center tags;
`.trim();
  return postOverpassQuery(query);
}
