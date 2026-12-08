export interface SeatLockEntry {
  seatCode: string;
  ownerUid: string;
  lockId: string;
  expiresAt: number;
}

export interface SeatLockStateSnapshot {
  locks: SeatLockEntry[];
  bookedSeats: string[];
}

export function pruneExpiredLocks(locks: SeatLockEntry[], nowMs: number): SeatLockEntry[] {
  return locks.filter((l) => l.expiresAt > nowMs);
}

export function tryAcquireSeatLocks(params: {
  existingLocks: SeatLockEntry[];
  bookedSeats: string[];
  seatCodes: string[];
  ownerUid: string;
  lockId: string;
  nowMs: number;
  ttlMs: number;
}): { ok: true; locks: SeatLockEntry[]; expiresAt: number } | { ok: false; conflictSeats: string[] } {
  const active = pruneExpiredLocks(params.existingLocks, params.nowMs);
  const bookedSet = new Set(params.bookedSeats);
  const conflictSeats: string[] = [];

  for (const code of params.seatCodes) {
    if (bookedSet.has(code)) {
      conflictSeats.push(code);
      continue;
    }
    const existing = active.find((l) => l.seatCode === code);
    if (existing && existing.ownerUid !== params.ownerUid) {
      conflictSeats.push(code);
    }
  }

  if (conflictSeats.length > 0) {
    return { ok: false, conflictSeats };
  }

  const expiresAt = params.nowMs + params.ttlMs;
  const requestedSet = new Set(params.seatCodes);
  const remaining = active.filter((l) => !requestedSet.has(l.seatCode));
  const updated: SeatLockEntry[] = [
    ...remaining,
    ...params.seatCodes.map((seatCode) => ({
      seatCode,
      ownerUid: params.ownerUid,
      lockId: params.lockId,
      expiresAt,
    })),
  ];

  return { ok: true, locks: updated, expiresAt };
}

export class SeatLocker implements DurableObject {
  constructor(private readonly state: DurableObjectState) {}

  private async loadState(): Promise<SeatLockStateSnapshot> {
    const now = Date.now();
    const rawLocks = (await this.state.storage.get<SeatLockEntry[]>("locks")) ?? [];
    const bookedSeats = (await this.state.storage.get<string[]>("bookedSeats")) ?? [];
    const locks = pruneExpiredLocks(rawLocks, now);
    if (locks.length !== rawLocks.length) {
      await this.state.storage.put("locks", locks);
    }
    return { locks, bookedSeats };
  }

  async alarm(): Promise<void> {
    await this.loadState();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();

    if (request.method === "GET" && url.pathname === "/state") {
      const snapshot = await this.loadState();
      return Response.json({ ok: true, ...snapshot });
    }

    if (request.method === "POST" && url.pathname === "/acquire") {
      const body = (await request.json()) as {
        seatCodes: string[];
        ownerUid: string;
        ttlMs?: number;
      };
      const snapshot = await this.loadState();
      const lockId = crypto.randomUUID();
      const ttlMs = Math.min(Math.max(body.ttlMs ?? 300_000, 30_000), 600_000);

      const res = tryAcquireSeatLocks({
        existingLocks: snapshot.locks,
        bookedSeats: snapshot.bookedSeats,
        seatCodes: body.seatCodes,
        ownerUid: body.ownerUid,
        lockId,
        nowMs: now,
        ttlMs,
      });

      if (!res.ok) {
        return Response.json(
          { ok: false, error: "SEATS_UNAVAILABLE", conflictSeats: res.conflictSeats },
          { status: 409 }
        );
      }

      await this.state.storage.put("locks", res.locks);
      await this.state.storage.setAlarm(res.expiresAt + 1000);
      return Response.json({ ok: true, lockId, expiresAt: res.expiresAt, seatCodes: body.seatCodes });
    }

    if (request.method === "POST" && url.pathname === "/release") {
      const body = (await request.json()) as { ownerUid: string; seatCodes?: string[] };
      const snapshot = await this.loadState();
      const codeSet = body.seatCodes ? new Set(body.seatCodes) : null;

      const remaining = snapshot.locks.filter((l) => {
        if (l.ownerUid !== body.ownerUid) return true;
        if (!codeSet) return false;
        return !codeSet.has(l.seatCode);
      });

      await this.state.storage.put("locks", remaining);
      return Response.json({ ok: true, released: snapshot.locks.length - remaining.length });
    }

    if (request.method === "POST" && url.pathname === "/mark-booked") {
      const body = (await request.json()) as { ownerUid: string; lockId: string; seatCodes: string[] };
      const snapshot = await this.loadState();

      const validLocks = snapshot.locks.filter(
        (l) =>
          body.seatCodes.includes(l.seatCode) &&
          l.ownerUid === body.ownerUid &&
          l.lockId === body.lockId &&
          l.expiresAt > now
      );
      if (validLocks.length !== body.seatCodes.length) {
        return Response.json(
          { ok: false, error: "LOCK_EXPIRED_OR_INVALID" },
          { status: 409 }
        );
      }

      const bookedSet = new Set([...snapshot.bookedSeats, ...body.seatCodes]);
      const remainingLocks = snapshot.locks.filter((l) => !body.seatCodes.includes(l.seatCode));
      await this.state.storage.put("bookedSeats", Array.from(bookedSet));
      await this.state.storage.put("locks", remainingLocks);
      return Response.json({ ok: true, bookedSeats: body.seatCodes });
    }

    return Response.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  }
}
