import { Router, Response } from 'express';
import { AuthRequest, authenticateToken } from '../middleware/auth.middleware';
import { query } from '../config/database';
import logger from '../config/logger';
import {
  SYNC_COOLDOWN_SECONDS, claimSyncSlot, finishSyncSlot, cooldownResponse, getProjectSyncStatus,
} from '../services/syncCooldown.service';

const router = Router();

// GET /api/sync/sheets?project_id= — sheets connected to a project
router.get('/sync/sheets', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { project_id } = req.query;
    if (!project_id) return res.status(400).json({ error: 'project_id is required' });

    const result = await query(
      `SELECT ss.id, ss.sheet_id, ss.sheet_name, ss.last_synced_at, ss.sync_status,
              (SELECT COUNT(*) FROM sheet_tasks WHERE synced_sheet_id = ss.id) AS task_count
       FROM synced_sheets ss
       WHERE ss.project_id = $1
       ORDER BY ss.created_at DESC`,
      [project_id]
    );

    res.json({ sheets: result.rows });
  } catch (error) {
    logger.error('Error fetching connected sheets:', error);
    res.status(500).json({ error: 'Failed to fetch connected sheets' });
  }
});

// DELETE /api/sync/sheets/:sheetId — unlink a sheet from a project
router.delete('/sync/sheets/:sheetId', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { sheetId } = req.params;
    await query(`DELETE FROM synced_sheets WHERE id = $1`, [sheetId]);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error removing connected sheet:', error);
    res.status(500).json({ error: 'Failed to remove sheet' });
  }
});

// GET /api/sync/status?project_id= — last sync time + cooldown state
router.get('/sync/status', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { project_id } = req.query;
    if (!project_id) return res.status(400).json({ error: 'project_id is required' });

    // Shared with /sync/trigger: 'rate_limited' rows never count as the last sync
    res.json(await getProjectSyncStatus(String(project_id)));
  } catch (error) {
    logger.error('Error fetching sync status:', error);
    res.status(500).json({ error: 'Failed to fetch sync status' });
  }
});

// GET /api/sync/logs?project_id= — recent sync history
router.get('/sync/logs', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { project_id } = req.query;
    if (!project_id) return res.status(400).json({ error: 'project_id is required' });

    const result = await query(
      `SELECT sl.*, u.name as triggered_by_name
       FROM sync_logs sl
       LEFT JOIN users u ON sl.triggered_by = u.id
       WHERE sl.project_id = $1
       ORDER BY sl.created_at DESC
       LIMIT 20`,
      [project_id]
    );

    res.json({ logs: result.rows });
  } catch (error) {
    logger.error('Error fetching sync logs:', error);
    res.status(500).json({ error: 'Failed to fetch sync logs' });
  }
});

// POST /api/sync/trigger — manual sync with rate-limit enforcement
router.post('/sync/trigger', authenticateToken, async (req: AuthRequest, res: Response) => {
  // Set once this request has claimed the sync slot, so an unexpected error
  // can mark the row failed instead of leaving it 'in_progress'.
  let claimedLogId: string | null = null;
  try {
    const { project_id } = req.body;
    const userId = req.user!.id;

    if (!project_id) return res.status(400).json({ error: 'project_id is required' });

    // Check the 30s cooldown and claim the sync slot in one atomic step
    // (shared with POST /workspaces/:id/sync — see syncCooldown.service.ts)
    const claim = await claimSyncSlot({ kind: 'project', id: project_id }, userId);
    if (claim.blocked) {
      return res.status(429).json(cooldownResponse(claim.remainingSeconds));
    }
    const logId = claim.logId;
    claimedLogId = logId;
    const finishLog = (status: 'success' | 'failed', count: number, message: string | null) =>
      finishSyncSlot(logId, status, count, message);

    // Perform the actual sync (re-use existing workspace sync logic)
    const { WorkspaceSyncService } = await import('../services/workspace.service');
    const syncService = new WorkspaceSyncService();

    // Get project's synced sheets
    // synced_sheets.project_id is the direct link — no workspace JOIN needed
    const sheetsResult = await query(
      `SELECT ss.id FROM synced_sheets ss WHERE ss.project_id = $1`,
      [project_id]
    );

    if (sheetsResult.rows.length === 0) {
      // No sheets linked to this project — succeed with a helpful message
      await finishLog('success', 0, 'No sheets connected to this project');
      claimedLogId = null;
      return res.json({ success: true, syncedCount: 0, cooldownSeconds: SYNC_COOLDOWN_SECONDS, message: 'No Google Sheets are connected to this project yet. Link a sheet via the workspace panel first.' });
    }

    // Fetch user-defined column_mappings for this project and pass them as
    // status overrides so custom values (e.g. "Not Started" → "todo") are respected
    const mappingsResult = await query(
      `SELECT LOWER(sheet_column) as sheet_column, kanban_column
       FROM column_mappings
       WHERE project_id = $1 AND is_active = true`,
      [project_id]
    );
    const statusOverrides: Record<string, string> = {};
    for (const m of mappingsResult.rows) {
      statusOverrides[m.sheet_column] = m.kanban_column;
    }

    let syncedCount = 0;
    let syncError: string | null = null;

    try {
      for (const sheet of sheetsResult.rows) {
        await syncService.syncSheet(sheet.id, Object.keys(statusOverrides).length ? statusOverrides : undefined);
        syncedCount++;
      }
    } catch (err: any) {
      syncError = err.message;
    }

    await finishLog(syncError ? 'failed' : 'success', syncedCount, syncError);
    claimedLogId = null;

    res.json({
      success: !syncError,
      syncedCount,
      error: syncError,
      cooldownSeconds: SYNC_COOLDOWN_SECONDS
    });
  } catch (error) {
    logger.error('Error triggering sync:', error);
    if (claimedLogId) {
      await finishSyncSlot(claimedLogId, 'failed', 0, (error as any)?.message || 'Sync failed').catch(() => {});
    }
    res.status(500).json({ error: 'Failed to trigger sync' });
  }
});

export default router;
