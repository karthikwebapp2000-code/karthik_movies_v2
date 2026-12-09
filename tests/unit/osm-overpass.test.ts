import { describe, expect, it } from "vitest";
import { cleanOsmPlaceName, mapOverpassElements } from "../../worker/lib/sources/osm-overpass";

describe("OSM Overpass helpers", () => {
  it("strips parenthetical location codes", () => {
    expect(cleanOsmPlaceName(" Madurai (TN) ")).toBe("Madurai");
    expect(cleanOsmPlaceName("Kerala (IN-KL)")).toBe("Kerala");
  });

  it("maps way center coordinates into theatre records", () => {
    const records = mapOverpassElements([{
      type: "way",
      id: 123,
      center: { lat: 9.9, lon: 78.1 },
      tags: { name: "Example Cinema", amenity: "cinema" },
    }]);
    expect(records).toHaveLength(1);
    expect(records[0].latitude).toBe(9.9);
    expect(records[0].longitude).toBe(78.1);
  });
});
