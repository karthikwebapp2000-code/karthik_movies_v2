import { describe, expect, it } from "vitest";
import {
  haversineDistanceMeters,
  mapOsmTagsToCinemaType,
  normalizeTheatreName,
  validateIndiaCoordinates,
} from "../../worker/lib/normalize";

describe("theatre normalization and deduplication", () => {
  it("normalizes Indian theatre names consistently", () => {
    expect(normalizeTheatreName("Vetri Cinemas 4K Dolby")).toBe("vetri 4k dolby");
    expect(normalizeTheatreName("Sathyam Theatre & Multiplex!")).toBe("sathyam and");
  });

  it("validates coordinates within India's bounding box", () => {
    expect(validateIndiaCoordinates(9.9252, 78.1198)).toBe(true); // Madurai
    expect(validateIndiaCoordinates(51.5074, -0.1278)).toBe(false); // London
    expect(validateIndiaCoordinates(null, 78.1198)).toBe(false);
  });

  it("calculates short distances accurately for duplicate detection", () => {
    const meters = haversineDistanceMeters(9.9252, 78.1198, 9.9258, 78.1202);
    expect(meters).toBeGreaterThan(50);
    expect(meters).toBeLessThan(150);
  });

  it("maps OSM tags to cinema types", () => {
    expect(mapOsmTagsToCinemaType({ name: "PVR IMAX" })).toBe("IMAX");
    expect(mapOsmTagsToCinemaType({ name: "Inox", screens: "6" })).toBe("MULTIPLEX");
    expect(mapOsmTagsToCinemaType({ name: "Sri Murugan Talkies" })).toBe("SINGLE_SCREEN");
  });
});
