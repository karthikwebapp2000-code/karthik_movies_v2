import { jsonResponse } from "../../lib/http.ts";

export async function handleShowtimeSeatState(
  seatLocker: DurableObjectNamespace,
  showtimeId: string,
  corsHeaders: Record<string, string>
) {
  const stub = seatLocker.get(seatLocker.idFromName(showtimeId));
  const data = await (await stub.fetch("https://seat-locker/state")).json();
  return jsonResponse(data, 200, corsHeaders);
}
