export type CinemaType =
  | "MULTIPLEX"
  | "SINGLE_SCREEN"
  | "PREMIUM"
  | "LUXURY"
  | "IMAX"
  | "4DX"
  | "INDEPENDENT"
  | "RURAL";

const STOP_WORDS = new Set([
  "cinema",
  "cinemas",
  "theatre",
  "theatres",
  "theater",
  "theaters",
  "talkies",
  "multiplex",
  "movies",
  "movie",
  "the",
]);

export function normalizeTheatreName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = cleaned.split(" ").filter((t) => t.length > 0 && !STOP_WORDS.has(t));
  return tokens.length > 0 ? tokens.join(" ") : cleaned;
}

export function validateIndiaCoordinates(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== "number" || typeof lng !== "number" || Number.isNaN(lat) || Number.isNaN(lng)) {
    return false;
  }
  // India bounding box (approx 6.0N-37.5N, 68.0E-97.5E)
  return lat >= 6.0 && lat <= 37.5 && lng >= 68.0 && lng <= 97.5;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function mapOsmTagsToCinemaType(tags: Record<string, string | undefined>): CinemaType {
  const name = (tags.name ?? "").toLowerCase();
  const screens = Number(tags.screens ?? tags["cinema:screens"] ?? "1");

  if (name.includes("imax")) return "IMAX";
  if (name.includes("4dx")) return "4DX";
  if (name.includes("luxe") || name.includes("gold class") || name.includes("insignia")) {
    return "LUXURY";
  }
  if (!Number.isNaN(screens) && screens >= 2) return "MULTIPLEX";
  if (name.includes("pvr") || name.includes("inox") || name.includes("cinepolis")) {
    return "MULTIPLEX";
  }
  return "SINGLE_SCREEN";
}
