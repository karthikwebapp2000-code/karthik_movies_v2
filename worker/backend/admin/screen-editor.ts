import { z } from "zod";
import { errorResponse, jsonResponse } from "../../lib/http.ts";
import { writeAuditLog } from "./audit-logs.ts";

const createScreenSchema = z.object({
  name: z.string().trim().min(1).max(60),
  screenType: z.enum(["2D", "3D", "IMAX", "4DX", "DOLBY_ATMOS"]).default("2D"),
  orientation: z.enum(["FRONT_SCREEN", "REAR_SCREEN"]).default("FRONT_SCREEN"),
});

export async function handleCreateScreen(
  db: D1Database,
  theatreId: string,
  adminUid: string,
  body: unknown,
  corsHeaders: Record<string, string>
) {
  const parsed = createScreenSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid screen payload.", 400, corsHeaders);
  }
  const screenId = crypto.randomUUID();
  await db
    .prepare("INSERT INTO screens (id, theatre_id, name, screen_type, orientation) VALUES (?, ?, ?, ?, ?)")
    .bind(screenId, theatreId, parsed.data.name, parsed.data.screenType, parsed.data.orientation)
    .run();
  await writeAuditLog(db, {
    actorUid: adminUid,
    action: "CREATE_SCREEN",
    targetType: "screen",
    targetId: screenId,
  });
  return jsonResponse({ ok: true, screenId }, 201, corsHeaders);
}
