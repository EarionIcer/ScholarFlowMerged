/**
 * Format-independent description of an exported report.
 *
 * buildReportModel() turns tasks into headings, notes and tables once; the PDF
 * and DOCX renderers draw the same model, so both formats always carry the
 * same content. Imports stay relative (no "@/") so the module can also run
 * outside Next.js.
 */

export interface ReportTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  wbs_code?: string;
  due_date?: string;
  start_date?: string;
  progress_percent?: number;
  estimated_hours?: number;
  actual_hours?: number;
  complexity_weight?: number;
  assigned_to_name?: string;
  assignee_names?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface ReportDependency {
  dependency_type: string;
  from_title: string;
  from_wbs: string | null;
  from_status: string;
  to_title: string;
  to_wbs: string | null;
  to_status: string;
}

export interface ReportMeta {
  projectName: string;
  sprintLabel?: string;
  dateStart?: string;
  dateEnd?: string;
  generatedBy?: string;
}

export interface ReportTable {
  headers: string[];
  /** Relative column widths (PDF uses them as millimetres on landscape A4). */
  widths: number[];
  rows: string[][];
  rowHeight?: number;
}

export type ReportBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'note'; text: string; tone: 'muted' | 'danger' }
  | { kind: 'table'; table: ReportTable };

export interface ReportModel {
  title: string;
  generatedAt: Date;
  /** "Project: X", "Sprint: Y", "From: …", "To: …", "By: …" */
  metaParts: string[];
  blocks: ReportBlock[];
}

export const REPORT_TYPE_LABELS: Record<string, string> = {
  sprint_summary: 'Sprint Summary',
  team_performance: 'Team Performance',
  task_status: 'Task Status Report',
  dependency_report: 'Dependency Report',
  custom: 'Custom Report',
};

/** Heading colour shared by both formats (#1E40AF). */
export const HEADING_RGB: [number, number, number] = [30, 64, 175];
export const HEADING_HEX = '1E40AF';

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return '—'; }
}

function pct(n: number | null | undefined) {
  return n != null ? `${Math.round(n)}%` : '0%';
}

function cap(s: string) {
  return (s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function primaryAssignee(task: ReportTask): string {
  if (task.assigned_to_name) return task.assigned_to_name;
  if (task.assignee_names?.length) return task.assignee_names[0];
  return 'Unassigned';
}

// Priority rank used to sort report task lists in descending order (highest priority first).
// Matches the `priority` CHECK constraint values ('low' | 'medium' | 'high' | 'critical');
// unknown/missing values sort last.
const PRIORITY_RANK: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
function priorityRank(p: string | null | undefined): number {
  return PRIORITY_RANK[(p || '').toLowerCase()] ?? 0;
}

const isDone = (t: ReportTask) => t.status === 'done' || t.status === 'completed';

// ─── Builder ──────────────────────────────────────────────────────────────────

export function buildReportModel(
  reportType: string,
  title: string,
  inputTasks: ReportTask[],
  meta: ReportMeta,
  dependencies: ReportDependency[] = [],
  generatedAt: Date = new Date()
): ReportModel {
  const today = generatedAt;
  const blocks: ReportBlock[] = [];
  const heading = (text: string) => blocks.push({ kind: 'heading', text });
  const note = (text: string, tone: 'muted' | 'danger' = 'muted') => blocks.push({ kind: 'note', text, tone });
  const table = (headers: string[], widths: number[], rows: string[][], rowHeight?: number) =>
    blocks.push({ kind: 'table', table: { headers, widths, rows, rowHeight } });

  // Sort every task list by priority, highest first, so "Priority" columns and
  // groupings consistently read Critical → High → Medium → Low.
  const tasks = [...inputTasks].sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority));
  const isOverdue = (t: ReportTask) => !!t.due_date && new Date(t.due_date) < today && !isDone(t);

  // ── Summary stats row (every report type) ──────────────────────────────────
  heading('Summary');
  table(
    ['Total Tasks', 'Completed', 'In Progress', 'In Review', 'Blocked', 'Overdue'],
    [40, 40, 40, 40, 40, 40],
    [[
      String(tasks.length),
      String(tasks.filter(isDone).length),
      String(tasks.filter(t => t.status === 'in_progress').length),
      String(tasks.filter(t => t.status === 'review').length),
      String(tasks.filter(t => t.status === 'blocked').length),
      String(tasks.filter(isOverdue).length),
    ]],
  );

  // ── SPRINT SUMMARY — velocity, carry-overs, full task list ─────────────────
  if (reportType === 'sprint_summary') {
    const done = tasks.filter(isDone);
    const todo = tasks.filter(t => t.status === 'todo');
    const inProg = tasks.filter(t => t.status === 'in_progress');
    const velocity = done.reduce((s, t) => s + (t.complexity_weight || 1), 0);

    heading('Sprint Overview');
    table(['Metric', 'Value', 'Metric', 'Value'], [80, 30, 80, 30], [
      ['Total Tasks', String(tasks.length), 'Completed', String(done.length)],
      ['In Progress', String(inProg.length), 'In Review', String(tasks.filter(t => t.status === 'review').length)],
      ['Blocked', String(tasks.filter(t => t.status === 'blocked').length), 'Carry-over', String(todo.length + inProg.length)],
      ['Velocity (complexity pts)', String(velocity), 'Overdue', String(tasks.filter(isOverdue).length)],
    ]);

    heading('Task List');
    table(
      ['#', 'WBS', 'Task Title', 'Status', 'Priority', 'Assignee', 'Progress', 'Due Date', 'Complexity'],
      [8, 18, 82, 27, 24, 42, 20, 26, 22],
      tasks.map((t, i) => [
        String(i + 1), t.wbs_code || '—', t.title, cap(t.status), cap(t.priority),
        primaryAssignee(t), pct(t.progress_percent), fmtDate(t.due_date), String(t.complexity_weight ?? 1),
      ]),
    );
  }

  // ── TASK STATUS — status distribution, priority split, overdue, all tasks ──
  else if (reportType === 'task_status') {
    const statusGroups: Record<string, number> = {};
    const priorityGroups: Record<string, number> = {};
    tasks.forEach(t => {
      statusGroups[t.status || 'unknown'] = (statusGroups[t.status || 'unknown'] || 0) + 1;
      priorityGroups[t.priority] = (priorityGroups[t.priority] || 0) + 1;
    });
    const share = (n: number) => `${tasks.length ? Math.round(n / tasks.length * 100) : 0}%`;
    const overdueTasks = tasks.filter(isOverdue);

    heading('Status Distribution');
    table(['Status', 'Count', '% of Total'], [90, 30, 40],
      Object.entries(statusGroups).sort((a, b) => b[1] - a[1]).map(([s, c]) => [cap(s), String(c), share(c)]));

    heading('Priority Breakdown');
    table(['Priority', 'Count', '% of Total'], [90, 30, 40],
      Object.entries(priorityGroups)
        .sort((a, b) => priorityRank(b[0]) - priorityRank(a[0]))
        .map(([p, c]) => [cap(p), String(c), share(c)]));

    if (overdueTasks.length > 0) {
      heading(`Overdue Tasks (${overdueTasks.length})`);
      note('Tasks past their due date that are not yet completed', 'danger');
      table(
        ['WBS', 'Task Title', 'Status', 'Assignee', 'Due Date', 'Days Overdue'],
        [18, 90, 27, 50, 27, 30],
        overdueTasks.map(t => [
          t.wbs_code || '—', t.title, cap(t.status), primaryAssignee(t), fmtDate(t.due_date),
          String(Math.floor((today.getTime() - new Date(t.due_date!).getTime()) / 86400000)),
        ]),
      );
    }

    heading('All Tasks');
    table(
      ['WBS', 'Task Title', 'Status', 'Priority', 'Assignee', 'Due Date', 'Progress'],
      [18, 88, 27, 22, 42, 27, 19],
      tasks.map(t => [
        t.wbs_code || '—', t.title, cap(t.status), cap(t.priority), primaryAssignee(t),
        fmtDate(t.due_date), pct(t.progress_percent),
      ]),
    );
  }

  // ── TEAM PERFORMANCE — per-member stats + task details by member ───────────
  else if (reportType === 'team_performance') {
    type MemberStat = { total: number; done: number; inProg: number; review: number; blocked: number; estHrs: number; actHrs: number };
    const memberMap: Record<string, MemberStat> = {};
    tasks.forEach(t => {
      const name = primaryAssignee(t);
      const m = memberMap[name] ??= { total: 0, done: 0, inProg: 0, review: 0, blocked: 0, estHrs: 0, actHrs: 0 };
      m.total++;
      if (isDone(t)) m.done++;
      else if (t.status === 'in_progress') m.inProg++;
      else if (t.status === 'review') m.review++;
      else if (t.status === 'blocked') m.blocked++;
      m.estHrs += t.estimated_hours ?? 0;
      m.actHrs += t.actual_hours ?? 0;
    });

    heading('Member Performance Summary');
    table(
      ['Team Member', 'Total', 'Done', 'In Prog', 'Review', 'Blocked', 'Completion %', 'Est. Hrs', 'Act. Hrs'],
      [52, 18, 18, 20, 20, 20, 30, 22, 22],
      Object.entries(memberMap).sort((a, b) => b[1].done - a[1].done).map(([name, s]) => [
        name, String(s.total), String(s.done), String(s.inProg), String(s.review), String(s.blocked),
        `${s.total > 0 ? Math.round(s.done / s.total * 100) : 0}%`,
        s.estHrs > 0 ? String(s.estHrs) : '—',
        s.actHrs > 0 ? String(s.actHrs) : '—',
      ]),
      8,
    );

    heading('Task Details by Member');
    table(
      ['Assignee', 'WBS', 'Task Title', 'Status', 'Priority', 'Due Date', 'Progress', 'Est.Hrs'],
      [42, 18, 78, 27, 22, 26, 20, 20],
      [...tasks].sort((a, b) => primaryAssignee(a).localeCompare(primaryAssignee(b))).map(t => [
        primaryAssignee(t), t.wbs_code || '—', t.title, cap(t.status), cap(t.priority),
        fmtDate(t.due_date), pct(t.progress_percent),
        t.estimated_hours != null ? String(t.estimated_hours) : '—',
      ]),
    );
  }

  // ── DEPENDENCY REPORT — dependency links + timeline overview ───────────────
  else if (reportType === 'dependency_report') {
    const depTypeLabel: Record<string, string> = {
      finish_to_start: 'Finish → Start',
      start_to_start: 'Start → Start',
      finish_to_finish: 'Finish → Finish',
      start_to_finish: 'Start → Finish',
    };

    if (dependencies.length > 0) {
      heading(`Dependency Links (${dependencies.length})`);
      note('Arrow reads: "Predecessor must complete before Successor can proceed."');
      table(
        ['Predecessor WBS', 'Predecessor Task', 'Pred. Status', 'Type', 'Successor WBS', 'Successor Task', 'Succ. Status'],
        [24, 68, 28, 32, 24, 68, 28],
        dependencies.map(d => [
          d.from_wbs || '—', d.from_title, cap(d.from_status),
          depTypeLabel[d.dependency_type] || cap(d.dependency_type),
          d.to_wbs || '—', d.to_title, cap(d.to_status),
        ]),
      );
    } else {
      heading('Dependency Links');
      note('No dependency links defined for this project yet.');
    }

    heading('All Tasks (Timeline Overview)');
    table(
      ['WBS', 'Task Title', 'Status', 'Priority', 'Assignee', 'Start Date', 'Due Date', 'Progress'],
      [18, 82, 27, 22, 40, 27, 27, 20],
      tasks.map(t => [
        t.wbs_code || '—', t.title, cap(t.status), cap(t.priority), primaryAssignee(t),
        fmtDate(t.start_date), fmtDate(t.due_date), pct(t.progress_percent),
      ]),
    );
  }

  // ── CUSTOM — all available fields ───────────────────────────────────────────
  else {
    heading('Complete Task Details');
    note('All task fields — use the date filters on the Reports page to narrow the range.');
    table(
      ['#', 'WBS', 'Task Title', 'Status', 'Priority', 'Assignee', 'Progress', 'Start', 'Due', 'Est.Hrs', 'Act.Hrs', 'Complexity'],
      [8, 16, 68, 25, 20, 36, 18, 22, 22, 16, 16, 22],
      tasks.map((t, i) => [
        String(i + 1), t.wbs_code || '—', t.title, cap(t.status), cap(t.priority), primaryAssignee(t),
        pct(t.progress_percent), fmtDate(t.start_date), fmtDate(t.due_date),
        t.estimated_hours != null ? String(t.estimated_hours) : '—',
        t.actual_hours != null ? String(t.actual_hours) : '—',
        String(t.complexity_weight ?? 1),
      ]),
    );
  }

  const metaParts = [
    `Project: ${meta.projectName}`,
    meta.sprintLabel ? `Sprint: ${meta.sprintLabel}` : null,
    meta.dateStart ? `From: ${fmtDate(meta.dateStart)}` : null,
    meta.dateEnd ? `To: ${fmtDate(meta.dateEnd)}` : null,
    meta.generatedBy ? `By: ${meta.generatedBy}` : null,
  ].filter(Boolean) as string[];

  return { title, generatedAt, metaParts, blocks };
}

/** File-system-safe base name for a report (same rule the PDF export always used). */
export function reportFileBase(title: string) {
  return title.replace(/[^a-z0-9]/gi, '_');
}
