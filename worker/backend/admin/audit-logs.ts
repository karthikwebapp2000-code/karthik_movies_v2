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

async function countOrZero(db: D1Database, sql: string): Promise<number> {
  try {
    const row = await db.prepare(sql).first<{ count: number }>();
    return Number(row?.count ?? 0);
  } catch (err) {
    console.error("Admin overview count query failed:", {
      sql,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return 0;
  }
}

export async function handleGetAdminOverview(db: D1Database, corsHeaders: Record<string, string>) {
  const [verifiedTheatres, pendingStaging, totalScreens, totalLayouts, totalImportRuns] = await Promise.all([
    countOrZero(db, "SELECT COUNT(*) AS count FROM theatres WHERE verification_status = 'VERIFIED'"),
    countOrZero(db, "SELECT COUNT(*) AS count FROM theatre_staging WHERE review_status = 'PENDING'"),
    countOrZero(db, "SELECT COUNT(*) AS count FROM screens WHERE is_active = 1"),
    countOrZero(db, "SELECT COUNT(*) AS count FROM seat_layout_versions"),
    countOrZero(db, "SELECT COUNT(*) AS count FROM import_runs"),
  ]);
  return jsonResponse(
    {
      ok: true,
      overview: {
        verifiedTheatres,
        pendingStaging,
        totalScreens,
        totalLayouts,
        totalImportRuns,
      },
    },
    200,
    corsHeaders
  );
}
