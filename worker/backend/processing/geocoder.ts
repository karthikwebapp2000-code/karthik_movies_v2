import { haversineDistanceMeters } from "./duplicate-detector.ts";

export interface CityGeoCandidate {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export function findNearestCityForCoords(
  cities: CityGeoCandidate[],
  lat: number,
  lng: number
): CityGeoCandidate | null {
  let nearest: CityGeoCandidate | null = null;
  let bestDist = Infinity;
  for (const c of cities) {
    const d = haversineDistanceMeters(c.latitude, c.longitude, lat, lng);
    if (d < bestDist) {
      bestDist = d;
      nearest = c;
    }
  }
  return nearest;
}
