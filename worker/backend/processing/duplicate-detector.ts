import { haversineDistanceMeters } from "../../lib/normalize.ts";

export { haversineDistanceMeters };

export interface ExistingTheatreCandidate {
  id: string;
  normalized_name: string;
  latitude: number | null;
  longitude: number | null;
  source_record_id: string | null;
}

export function findDuplicateTheatre(
  candidates: ExistingTheatreCandidate[],
  params: {
    sourceRecordId: string;
    normalizedName: string;
    latitude?: number | null;
    longitude?: number | null;
  }
): string | null {
  for (const existing of candidates) {
    if (existing.source_record_id && existing.source_record_id === params.sourceRecordId) {
      return existing.id;
    }
    if (
      existing.normalized_name === params.normalizedName &&
      existing.latitude != null &&
      existing.longitude != null &&
      params.latitude != null &&
      params.longitude != null
    ) {
      const dist = haversineDistanceMeters(
        existing.latitude,
        existing.longitude,
        params.latitude,
        params.longitude
      );
      if (dist <= 250) {
        return existing.id;
      }
    }
  }
  return null;
}
