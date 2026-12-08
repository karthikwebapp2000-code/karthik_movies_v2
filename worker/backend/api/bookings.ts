import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";
import { UnconfiguredTicketingProvider } from "../ingestion/cinema-partners.ts";

const lockAcquireSchema = z.object({
  showtimeId: z.string().trim().min(1).max(100),
  seatCodes: z.array(z.string().trim().min(1).max(10)).min(1).max(10),
});

const lockReleaseSchema = z.object({
  showtimeId: z.string().trim().min(1).max(100),
  seatCodes: z.array(z.string().trim().min(1).max(10)).optional(),
});

const confirmBookingSchema = z.object({
  showtimeId: z.string().trim().min(1).max(100),
  lockId: z.string().trim().min(1).max(100),
  seatCodes: z.array(z.string().trim().min(1).max(10)).min(1).max(10),
});

export async function handleLockAcquire(
  request: Request,
  seatLocker: DurableObjectNamespace,
  uid: string,
  corsHeaders: Record<string, string>
) {
  const parsed = lockAcquireSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid seat lock request.", 400, corsHeaders);
  }
  const stub = seatLocker.get(seatLocker.idFromName(parsed.data.showtimeId));
  const doRes = await stub.fetch("https://seat-locker/acquire", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seatCodes: parsed.data.seatCodes, ownerUid: uid }),
  });
  return jsonResponse(await doRes.json(), doRes.status, corsHeaders);
}

export async function handleLockRelease(
  request: Request,
  seatLocker: DurableObjectNamespace,
  uid: string,
  corsHeaders: Record<string, string>
) {
  const parsed = lockReleaseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid lock release request.", 400, corsHeaders);
  }
  const stub = seatLocker.get(seatLocker.idFromName(parsed.data.showtimeId));
  const doRes = await stub.fetch("https://seat-locker/release", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ownerUid: uid, seatCodes: parsed.data.seatCodes }),
  });
  return jsonResponse(await doRes.json(), doRes.status, corsHeaders);
}

export async function handleBookingConfirm(
  request: Request,
  uid: string,
  corsHeaders: Record<string, string>
) {
  const parsed = confirmBookingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid booking confirmation payload.", 400, corsHeaders);
  }
  const provider = new UnconfiguredTicketingProvider();
  const result = await provider.confirmSeats({
    showtimeId: parsed.data.showtimeId,
    seatCodes: parsed.data.seatCodes,
    userUid: uid,
    lockId: parsed.data.lockId,
  });
  if (!result.confirmed) {
    return errorResponse(
      "PROVIDER_NOT_CONFIGURED",
      result.reason ?? "Authorized ticketing provider required.",
      503,
      corsHeaders
    );
  }
  return jsonResponse({ ok: true, result }, 200, corsHeaders);
}
