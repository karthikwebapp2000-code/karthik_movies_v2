import { describe, expect, it } from "vitest";
import { pruneExpiredLocks, tryAcquireSeatLocks, type SeatLockEntry } from "../../worker/durable-objects/SeatLocker";

describe("SeatLocker concurrency and expiry", () => {
  it("prevents double-booking while another user holds an active lock", () => {
    const now = 1_000_000;
    const first = tryAcquireSeatLocks({
      existingLocks: [],
      bookedSeats: [],
      seatCodes: ["A1", "A2"],
      ownerUid: "user-a",
      lockId: "lock-1",
      nowMs: now,
      ttlMs: 300_000,
    });
    expect(first.ok).toBe(true);

    if (first.ok) {
      const second = tryAcquireSeatLocks({
        existingLocks: first.locks,
        bookedSeats: [],
        seatCodes: ["A2", "A3"],
        ownerUid: "user-b",
        lockId: "lock-2",
        nowMs: now + 10_000,
        ttlMs: 300_000,
      });
      expect(second.ok).toBe(false);
      if (!second.ok) {
        expect(second.conflictSeats).toEqual(["A2"]);
      }
    }
  });

  it("releases expired locks automatically", () => {
    const locks: SeatLockEntry[] = [
      { seatCode: "B1", ownerUid: "user-a", lockId: "lock-1", expiresAt: 1000 },
    ];
    expect(pruneExpiredLocks(locks, 2000)).toEqual([]);

    const reacquired = tryAcquireSeatLocks({
      existingLocks: locks,
      bookedSeats: [],
      seatCodes: ["B1"],
      ownerUid: "user-b",
      lockId: "lock-2",
      nowMs: 2000,
      ttlMs: 300_000,
    });
    expect(reacquired.ok).toBe(true);
  });
});
