import { query, transaction } from '../config/database';

/**
 * Shared 30-second cooldown for manual syncs, used by both
 *   POST /api/sync/trigger          (per project)
 *   POST /api/workspaces/:id/sync   (per workspace)
 *
 * Claiming a slot is atomic: inside one transaction holding a per-scope
 * advisory lock, it checks the last manual sync and inserts an 'in_progress'
 * row before any sync work starts. Two quick clicks can therefore never both
 * pass the check (MVP validation, Manager T2).
 *
 * Rows live in sync_logs. 'rate_limited' rows are written for the History
 * view but never count as "the last sync", otherwise every blocked attempt
 * would push the cooldown window forward forever.
 */

export const SYNC_COOLDOWN_SECONDS = 30;
// An 'in_progress' row older than this is treated as a crashed sync and no
// longer blocks new ones.
const SYNC_STALE_SECONDS = 10 * 60;

// Marks rows written by this helper. WorkspaceSyncService also logs per-sheet
// events (e.g. 'sync_completed', including webhook-driven syncs) into
// sync_logs with a workspace_id; those must not start a manual cooldown.
const MANUAL_EVENT = 'manual_sync';

export type SyncScope = { kind: 'project'; id: string } | { kind: 'workspace'; id: string };

export type SyncClaim =
  | { blocked: true; remainingSeconds: number }
  | { blocked: false; logId: string };

function scopeSql(scope: SyncScope) {
  return scope.kind === 'project'
    ? { column: 'project_id', where: `project_id = $1` }
    : { column: 'workspace_id', where: `workspace_id = $1 AND event_type = '${MANUAL_EVENT}'` };
}

function cooldownFrom(last: { status: string; created_at: string | Date } | undefined) {
  if (!last) return { onCooldown: false, remainingSeconds: 0 };
  const elapsed = (Date.now() - new Date(last.created_at).getTime()) / 1000;
  const stillRunning = last.status === 'in_progress' && elapsed < SYNC_STALE_SECONDS;
  if (stillRunning) return { onCooldown: true, remainingSeconds: SYNC_COOLDOWN_SECONDS };
  if (elapsed < SYNC_COOLDOWN_SECONDS) {
    return { onCooldown: true, remainingSeconds: Math.ceil(SYNC_COOLDOWN_SECONDS - elapsed) };
  }
  return { onCooldown: false, remainingSeconds: 0 };
}

/** Atomically checks the cooldown and, if free, claims the slot for this sync. */
export async function claimSyncSlot(scope: SyncScope, userId: string): Promise<SyncClaim> {
  const { column, where } = scopeSql(scope);
  return transaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`sync:${scope.kind}:${scope.id}`]);

    const lastResult = await client.query(
      `SELECT status, created_at FROM sync_logs
       WHERE ${where} AND status != 'rate_limited'
       ORDER BY created_at DESC LIMIT 1`,
      [scope.id]
    );

    const { onCooldown, remainingSeconds } = cooldownFrom(lastResult.rows[0]);
    if (onCooldown) {
      await client.query(
        `INSERT INTO sync_logs (${column}, triggered_by, status, synced_count, event_type)
         VALUES ($1, $2, 'rate_limited', 0, '${MANUAL_EVENT}')`,
        [scope.id, userId]
      );
      return { blocked: true, remainingSeconds };
    }

    const inserted = await client.query(
      `INSERT INTO sync_logs (${column}, triggered_by, status, synced_count, event_type)
       VALUES ($1, $2, 'in_progress', 0, '${MANUAL_EVENT}')
       RETURNING id`,
      [scope.id, userId]
    );
    return { blocked: false, logId: inserted.rows[0].id };
  });
}

/**
 * Marks a claimed slot finished. created_at is reset to NOW() so the cooldown
 * counts from when the sync ended, not when it started.
 */
export async function finishSyncSlot(
  logId: string,
  status: 'success' | 'failed',
  syncedCount: number,
  errorMessage: string | null
): Promise<void> {
  await query(
    `UPDATE sync_logs
     SET status = $2, synced_count = $3, error_message = $4, created_at = NOW()
     WHERE id = $1`,
    [logId, status, syncedCount, errorMessage]
  );
}

/** Body for a 429 response; the frontend shows `remainingSeconds` as a countdown. */
export function cooldownResponse(remainingSeconds: number) {
  return {
    error: 'Sync rate limit active',
    remainingSeconds,
    message: `Please wait ${remainingSeconds} seconds before syncing again`,
  };
}

/** Last real sync for a project plus the current cooldown state (for GET /sync/status). */
export async function getProjectSyncStatus(projectId: string) {
  const result = await query(
    `SELECT sl.created_at, sl.status, sl.synced_count, sl.triggered_by,
            u.name as triggered_by_name
     FROM sync_logs sl
     LEFT JOIN users u ON sl.triggered_by = u.id
     WHERE sl.project_id = $1 AND sl.status != 'rate_limited'
     ORDER BY sl.created_at DESC
     LIMIT 1`,
    [projectId]
  );
  const lastSync = result.rows[0] || null;
  return { lastSync, ...cooldownFrom(lastSync || undefined), cooldownSeconds: SYNC_COOLDOWN_SECONDS };
}
