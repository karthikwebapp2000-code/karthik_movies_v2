import { describe, expect, it } from "vitest";
import { normalizeAndValidateSeats } from "../../worker/lib/seat-layout";

describe("seat layout validation", () => {
  it("normalizes valid seats and flags wheelchair accessibility", () => {
    const res = normalizeAndValidateSeats({
      rowsCount: 5,
      colsCount: 5,
      publishImmediately: true,
      seats: [
        { rowLabel: "a", seatNumber: "1", gridRow: 0, gridCol: 0, category: "REGULAR" },
        { rowLabel: "a", seatNumber: "2", gridRow: 0, gridCol: 1, category: "WHEELCHAIR" },
      ],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.seats[0].seatCode).toBe("A1");
      expect(res.seats[1].isAccessible).toBe(1);
      expect(res.seats[0].basePricePaise).toBeNull();
    }
  });

  it("rejects duplicate seat codes", () => {
    const res = normalizeAndValidateSeats({
      rowsCount: 5,
      colsCount: 5,
      publishImmediately: true,
      seats: [
        { rowLabel: "A", seatNumber: "1", gridRow: 0, gridCol: 0, category: "REGULAR" },
        { rowLabel: "a", seatNumber: "1", gridRow: 0, gridCol: 1, category: "REGULAR" },
      ],
    });
    expect(res.ok).toBe(false);
  });
});
