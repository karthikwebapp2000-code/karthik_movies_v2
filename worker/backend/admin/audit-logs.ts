import { jsonResponse } from "../../lib/http.ts";

export async function writeAuditLog(
  db: D1Database,
  params: {
    actorUid: string;
    actorRole?: string;
    action: string;
    targetType: string;
    targetId: string;
    metadata?: unknown;
  }
) {
  await db
    .prepare(
      "INSERT INTO audit_logs (id, actor_uid, actor_role, action, target_type, target_id, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(
      crypto.randomUUID(),
      params.actorUid,
      params.actorRole ?? "admin",
      params.action,
      params.targetType,
      params.targetId,
      JSON.stringify(params.metadata ?? {})
    )
    .run();
}

export async function handleGetAuditLogs(db: D1Database, corsHeaders: Record<string, string>) {
  const { results } = await db.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50").all();
  return jsonResponse({ ok: true, auditLogs: results }, 200, corsHeaders);
}

export async function handleGetAdminOverview(db: D1Database, corsHeaders: Record<string, string>) {
  const [verified, pending, screens, layouts, imports] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS count FROM theatres WHERE verification_status = 'VERIFIED'").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM theatre_staging WHERE review_status = 'PENDING'").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM screens WHERE is_active = 1").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM seat_layout_versions").first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM import_runs").first<{ count: number }>(),
  ]);
  return jsonResponse(
    {
      ok: true,
      overview: {
        verifiedTheatres: verified?.count ?? 0,
        pendingStaging: pending?.count ?? 0,
        totalScreens: screens?.count ?? 0,
        totalLayouts: layouts?.count ?? 0,
        totalImportRuns: imports?.count ?? 0,
      },
    },
    200,
    corsHeaders
  );
}
