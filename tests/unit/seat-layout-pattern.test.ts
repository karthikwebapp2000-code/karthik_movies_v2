import { describe, expect, it } from "vitest";
import {
  flattenMultiTierLayout,
  formatMultiTierLayoutToPattern,
  INDIAN_CINEMA_PRESETS,
  parseSeatPattern,
} from "../../shared/seat-layout-pattern";

describe("multi-tier seat pattern parser and presets", () => {
  it("parses bracketed tiers, elevations, row prefixes, and aisle gaps (LTR)", () => {
    const pattern = `
[Balcony - Recliner | upper]
P: XXX__XXX

[First Class | lower]
A: XX_XX
`;
    const res = parseSeatPattern(pattern, {
      screenName: "Screen 1",
      screenPosition: "front",
      numberingDirection: "ltr",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.totalSeats).toBe(10);
    expect(res.rowsCount).toBe(2);
    expect(res.colsCount).toBe(8);
    expect(res.layout.screenName).toBe("Screen 1");
    expect(res.layout.screenPosition).toBe("front");
    expect(res.layout.numberingDirection).toBe("ltr");
    expect(res.layout.tiers).toEqual([
      {
        name: "Balcony - Recliner",
        elevation: "upper",
        rows: [{ rowLabel: "P", seats: [1, 2, 3, null, null, 4, 5, 6] }],
      },
      {
        name: "First Class",
        elevation: "lower",
        rows: [{ rowLabel: "A", seats: [1, 2, null, 3, 4] }],
      },
    ]);
  });

  it("supports Right-to-Left (RTL) seat numbering", () => {
    const res = parseSeatPattern("[Main | lower]\nB: XXX__XX", {
      screenName: "Audi 2",
      numberingDirection: "rtl",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.layout.tiers[0].rows[0].seats).toEqual([5, 4, 3, null, null, 2, 1]);
  });

  it("rejects duplicate row labels and invalid characters", () => {
    const dup = parseSeatPattern("[Hall | lower]\nA: XXX\nA: XXX");
    expect(dup.ok).toBe(false);

    const badChar = parseSeatPattern("[Hall | lower]\nA: XX?XX");
    expect(badChar.ok).toBe(false);
  });

  it("parses all 4 Indian cinema presets and flattens with zero price dependencies", () => {
    expect(INDIAN_CINEMA_PRESETS).toHaveLength(4);
    for (const preset of INDIAN_CINEMA_PRESETS) {
      const parsed = parseSeatPattern(preset.pattern, {
        screenName: preset.screenName,
        screenPosition: preset.screenPosition,
        numberingDirection: preset.numberingDirection,
      });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;

      const flat = flattenMultiTierLayout(parsed.layout);
      expect(flat.totalSeats).toBe(parsed.totalSeats);
      expect(flat.seats.every((s) => s.basePricePaise === null)).toBe(true);

      const roundTrip = formatMultiTierLayoutToPattern(parsed.layout);
      const reparsed = parseSeatPattern(roundTrip, {
        screenName: preset.screenName,
        screenPosition: preset.screenPosition,
        numberingDirection: preset.numberingDirection,
      });
      expect(reparsed.ok).toBe(true);
      if (reparsed.ok) {
        expect(reparsed.totalSeats).toBe(parsed.totalSeats);
      }
    }
  });
});
