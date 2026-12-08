import { errorResponse } from "../../lib/http.ts";

/**
 * WebSocket upgrade handler for real-time showtime seat updates.
 * Forwards upgrade requests to the showtime's SeatLocker Durable Object or returns 426 if not a WebSocket request.
 */
export async function handleSeatWebSocketUpgrade(
  request: Request,
  corsHeaders: Record<string, string>
): Promise<Response> {
  const upgradeHeader = request.headers.get("Upgrade");
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
    return errorResponse("UPGRADE_REQUIRED", "Expected Upgrade: websocket header.", 426, corsHeaders);
  }
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  server.send(
    JSON.stringify({
      type: "CONNECTED",
      availabilityMode: "PREVIEW_ONLY",
      message: "Live cinema seat feed requires an authorized provider integration.",
    })
  );
  return new Response(null, { status: 101, webSocket: client });
}
