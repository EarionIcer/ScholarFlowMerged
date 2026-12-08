import { query } from '../config/database';
import logger from '../config/logger';
import { sseService } from './sse.service';

/**
 * Re-reads a task and pushes a `task_updated` event to its organisation's
 * task stream (/api/sse/tasks/:orgId), the same event task.routes.ts sends,
 * so every open board and task view refreshes without a reload.
 *
 * Used after changes made outside task.routes (dependencies, conflict
 * resolution). Never throws: a failed broadcast must not fail the save.
 */
export async function broadcastTaskChanged(taskId: string | null | undefined): Promise<void> {
  if (!taskId) return;
  try {
    const result = await query(
      `SELECT t.*, p.organization_id AS broadcast_org_id
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       WHERE t.id = $1`,
      [taskId]
    );
    const row = result.rows[0];
    if (!row) return;
    const { broadcast_org_id, ...task } = row;
    sseService.broadcastTaskUpdate(broadcast_org_id, task, 'task_updated');
  } catch (error: any) {
    logger.warn(`Task broadcast failed for ${taskId}: ${error?.message || error}`);
  }
}
