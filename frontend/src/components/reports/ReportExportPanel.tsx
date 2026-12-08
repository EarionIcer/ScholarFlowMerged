'use client';

import React, { useEffect, useRef, useState } from 'react';
import { apiClient, getErrorMessage } from '@/lib/api/client';
import { ReportDependency, ReportTask } from '@/lib/reports/reportModel';
import {
  buildReportFile, saveFile, FORMAT_LABELS, GeneratedReportFile, ReportFileFormat,
} from '@/lib/reports/download';
import { FileText, Download, ExternalLink, Clock, RefreshCw, CheckCircle2, AlertCircle, FileDown, X } from 'lucide-react';

interface Report {
  id: string;
  title: string;
  report_type: string;
  format: string;
  sprint_label: string | null;
  google_doc_url: string | null;
  pdf_url: string | null;
  generated_by_name: string;
  created_at: string;
  status: string;
  date_range_start?: string | null;
  date_range_end?: string | null;
}

interface Props {
  projectId: string;
  organizationId: string;
  projectName?: string;
}

const REPORT_TYPES = [
  { value: 'sprint_summary',    label: 'Sprint Summary',     desc: 'Task progress by sprint' },
  { value: 'team_performance',  label: 'Team Performance',   desc: 'Per-member stats' },
  { value: 'task_status',       label: 'Task Status Report', desc: 'Status breakdown' },
  { value: 'dependency_report', label: 'Dependency Report',  desc: 'Task dependencies' },
  { value: 'custom',            label: 'Custom Report',      desc: 'All task details' },
];

const FORMAT_OPTIONS: { value: ReportFileFormat; label: string; icon: string }[] = [
  { value: 'pdf',  label: 'PDF',         icon: '📄' },
  { value: 'docx', label: 'Word (.docx)', icon: '📝' },
];

// Label for a history row's stored format (older rows may be google_doc)
const HISTORY_FORMAT_LABELS: Record<string, string> = { pdf: 'PDF', docx: 'Word', google_doc: 'Google Doc' };

// A history row re-downloads in its own format; Google Doc rows fall back to PDF
const downloadFormatFor = (report: Report): ReportFileFormat => (report.format === 'docx' ? 'docx' : 'pdf');

type Banner =
  | { type: 'success'; file: GeneratedReportFile; fromHistory?: boolean }
  | { type: 'error'; message: string; actionLabel: string; action: () => void };

const GENERATE_FAILED = 'Report could not be generated. Please try again.';

export default function ReportExportPanel({ projectId, organizationId, projectName = 'Project' }: Props) {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [reportType, setReportType] = useState('sprint_summary');
  const [format, setFormat] = useState<ReportFileFormat>('pdf');
  const [sprintLabel, setSprintLabel] = useState('');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [banner, setBanner] = useState<Banner | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  // The banner sits at the top of the panel; bring it into view so users
  // always see whether the report was produced (MVP validation, Manager T7).
  useEffect(() => {
    if (banner) bannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [banner]);

  useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => setHighlightId(null), 6000);
    return () => clearTimeout(t);
  }, [highlightId]);

  const loadReports = async () => {
    try {
      const res = await apiClient.get(`/export/reports?project_id=${projectId}`);
      setReports(res.data.reports || []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadReports(); }, [projectId]);

  const buildTitle = () => {
    const typeLabel = REPORT_TYPES.find(r => r.value === reportType)?.label ?? 'Report';
    return `${typeLabel}${sprintLabel ? ` — ${sprintLabel}` : ''} — ${new Date().toLocaleDateString()}`;
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setBanner(null);
    const title = buildTitle();
    const fileFormat = format;
    const retry = { actionLabel: 'Try again', action: handleGenerate };

    let res;
    try {
      res = await apiClient.post('/export/generate', {
        project_id: projectId,
        organization_id: organizationId,
        report_type: reportType,
        format: fileFormat,
        sprint_label: sprintLabel || null,
        date_range_start: dateStart || null,
        date_range_end: dateEnd || null,
        title,
      });
    } catch (err) {
      // e.g. "No tasks in the selected date range", or a connection problem
      setBanner({ type: 'error', message: getErrorMessage(err, GENERATE_FAILED), ...retry });
      setGenerating(false);
      return;
    }

    try {
      const tasks: ReportTask[] = res.data.data?.tasks ?? [];
      const dependencies: ReportDependency[] = res.data.data?.dependencies ?? [];
      const file = await buildReportFile(fileFormat, reportType, title, tasks, {
        projectName,
        sprintLabel: sprintLabel || undefined,
        dateStart: dateStart || undefined,
        dateEnd: dateEnd || undefined,
        generatedBy: res.data.report?.generated_by_name,
      }, dependencies);
      saveFile(file);
      setBanner({ type: 'success', file });
      if (res.data.report?.id) setHighlightId(res.data.report.id);
    } catch (err) {
      console.error('Report rendering failed:', err);
      setBanner({ type: 'error', message: GENERATE_FAILED, ...retry });
    } finally {
      setGenerating(false);
      loadReports();
    }
  };

  // Re-download a report from history in that report's format, using its
  // saved filters. Does not create a new history entry.
  const handleDownload = async (report: Report) => {
    setDownloadingId(report.id);
    setBanner(null);
    const regenerate = { actionLabel: 'Regenerate', action: () => handleDownload(report) };
    try {
      const res = await apiClient.get(`/export/reports/${report.id}/data`);
      const tasks: ReportTask[] = res.data.data?.tasks ?? [];
      if (tasks.length === 0) {
        setBanner({ type: 'error', message: `"${report.title}" has no tasks in its date range any more, so there is nothing to download.`, ...regenerate });
        return;
      }
      const file = await buildReportFile(downloadFormatFor(report), report.report_type, report.title, tasks, {
        projectName,
        sprintLabel: report.sprint_label || undefined,
        dateStart: report.date_range_start || undefined,
        dateEnd: report.date_range_end || undefined,
        generatedBy: report.generated_by_name,
      }, res.data.data?.dependencies ?? []);
      saveFile(file);
      setBanner({ type: 'success', file, fromHistory: true });
    } catch (err) {
      console.error('Report re-download failed:', err);
      setBanner({ type: 'error', message: getErrorMessage(err, `"${report.title}" could not be regenerated. Please try again.`), ...regenerate });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Result banner — top of the panel */}
      {banner && (
        <div
          ref={bannerRef}
          role={banner.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-start gap-3 rounded-2xl px-5 py-4 border-2 shadow-sm ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-400 text-emerald-900 dark:text-emerald-100'
              : 'bg-red-50 dark:bg-red-900/30 border-red-400 text-red-800 dark:text-red-100'
          }`}
        >
          {banner.type === 'success'
            ? <CheckCircle2 className="h-6 w-6 flex-shrink-0 text-emerald-600" />
            : <AlertCircle className="h-6 w-6 flex-shrink-0 text-red-600" />}
          <div className="flex-1 min-w-0">
            {banner.type === 'success' ? (
              <>
                <p className="text-base font-semibold">
                  {banner.fromHistory ? 'Report downloaded again' : 'Report ready'}
                </p>
                <p className="text-sm mt-0.5 break-all">
                  <span className="font-medium">{banner.file.fileName}</span>
                  {' · '}{FORMAT_LABELS[banner.file.format]}
                  {' · '}check your browser&apos;s downloads.
                </p>
              </>
            ) : (
              <>
                <p className="text-base font-semibold">Report not downloaded</p>
                <p className="text-sm mt-0.5">{banner.message}</p>
              </>
            )}
          </div>
          {banner.type === 'success' ? (
            <button
              onClick={() => saveFile(banner.file)}
              className="flex items-center gap-1.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-3 py-1.5 whitespace-nowrap"
            >
              <Download className="h-4 w-4" /> Download
            </button>
          ) : (
            <button
              onClick={banner.action}
              disabled={generating || downloadingId !== null}
              className="flex items-center gap-1.5 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg px-3 py-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" /> {banner.actionLabel}
            </button>
          )}
          <button onClick={() => setBanner(null)} aria-label="Dismiss" className="p-1 opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Generate Report Form */}
      <div className="bg-white/70 dark:bg-slate-800/70 backdrop-blur-xl rounded-2xl border border-white/40 dark:border-slate-700/40 shadow-lg overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-white/40 dark:border-slate-700/40 bg-white/30 dark:bg-slate-800/30">
          <FileText className="h-4 w-4 text-sky-500" />
          <h2 className="font-semibold text-slate-700 dark:text-slate-200 text-sm">Generate Report</h2>
        </div>

        <div className="p-5 space-y-5">
          {/* Report Type */}
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide block mb-2">Report Type</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {REPORT_TYPES.map(t => (
                <button
                  key={t.value}
                  onClick={() => setReportType(t.value)}
                  className={`text-xs py-2.5 px-3 rounded-xl text-left transition-all duration-200 ${
                    reportType === t.value
                      ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white font-medium shadow-md'
                      : 'bg-white/50 dark:bg-slate-700/50 border border-gray-200 dark:border-slate-600 text-slate-600 hover:bg-white/80 dark:hover:bg-slate-600 hover:border-gray-300 dark:hover:border-slate-500'
                  }`}
                >
                  <div className="font-semibold">{t.label}</div>
                  <div className={`text-[10px] mt-0.5 ${reportType === t.value ? 'text-white/80' : 'text-slate-400'}`}>{t.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Export Format */}
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide block mb-2">Export Format</label>
            <div className="flex gap-2 flex-wrap">
              {FORMAT_OPTIONS.map(f => (
                <button
                  key={f.value}
                  onClick={() => setFormat(f.value)}
                  aria-pressed={format === f.value}
                  className={`flex items-center gap-1.5 text-xs py-2 px-4 rounded-xl transition-all duration-200 ${
                    format === f.value
                      ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white font-medium shadow-md'
                      : 'bg-white/50 dark:bg-slate-700/50 border border-gray-200 dark:border-slate-600 text-slate-600 hover:bg-white/80 dark:hover:bg-slate-600'
                  }`}
                >
                  <span>{f.icon}</span>
                  {f.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              {format === 'pdf'
                ? 'Downloads a PDF that opens in any PDF viewer.'
                : 'Downloads a Word document (.docx) you can open and edit in Microsoft Word or Google Docs.'}
            </p>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Sprint Label <span className="text-slate-300">(optional)</span></label>
              <input
                value={sprintLabel}
                onChange={e => setSprintLabel(e.target.value)}
                placeholder="e.g. Sprint 3"
                className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Date From</label>
              <input type="date" value={dateStart} onChange={e => setDateStart(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200" />
            </div>
            <div>
              <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Date To</label>
              <input type="date" value={dateEnd} onChange={e => setDateEnd(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200" />
            </div>
          </div>

          <button
            onClick={handleGenerate}
            disabled={generating}
            className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-blue-500 to-cyan-500 hover:shadow-lg hover:scale-[1.02] disabled:opacity-50 disabled:hover:scale-100 disabled:hover:shadow-none text-white text-sm font-medium py-2.5 rounded-xl transition-all duration-300"
          >
            {generating ? (
              <><RefreshCw className="h-4 w-4 animate-spin" /> Generating…</>
            ) : (
              <><FileDown className="h-4 w-4" /> Generate &amp; Download {REPORT_TYPES.find(r => r.value === reportType)?.label} ({format === 'pdf' ? 'PDF' : 'Word'})</>
            )}
          </button>
        </div>
      </div>

      {/* Report History */}
      <div className="bg-white/70 dark:bg-slate-800/70 backdrop-blur-xl rounded-2xl border border-white/40 dark:border-slate-700/40 shadow-lg overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-white/40 dark:border-slate-700/40 bg-white/30 dark:bg-slate-800/30">
          <Clock className="h-4 w-4 text-sky-500" />
          <h2 className="font-semibold text-slate-700 dark:text-slate-200 text-sm">Report History</h2>
        </div>

        {loading ? (
          <div className="py-8 text-center text-slate-400 text-sm">Loading reports…</div>
        ) : reports.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-sm">No reports generated yet.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {reports.map(report => {
              const fileFormat = downloadFormatFor(report);
              const busy = downloadingId === report.id;
              return (
                <div key={report.id} className={`flex items-center justify-between px-5 py-3 hover:bg-gray-50/80 dark:hover:bg-slate-700 transition-colors ${
                  highlightId === report.id ? 'bg-emerald-50 dark:bg-emerald-900/20 ring-1 ring-inset ring-emerald-300' : ''
                }`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{report.title}</p>
                    <p className="text-xs text-slate-400">
                      {REPORT_TYPES.find(r => r.value === report.report_type)?.label}
                      {' • '}
                      {HISTORY_FORMAT_LABELS[report.format] ?? report.format}
                      {' • by '}{report.generated_by_name}
                      {' • '}{new Date(report.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                    {report.google_doc_url && (
                      <a href={report.google_doc_url} target="_blank" rel="noopener noreferrer"
                         className="flex items-center gap-1 text-xs text-[#1a73e8] hover:underline">
                        <ExternalLink className="h-3 w-3" /> Open Doc
                      </a>
                    )}
                    <button
                      onClick={() => handleDownload(report)}
                      disabled={busy}
                      className="flex items-center gap-1 text-xs text-slate-500 hover:text-sky-600 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1 transition-colors disabled:opacity-50"
                      title={`Download as ${FORMAT_LABELS[fileFormat]}`}
                    >
                      {busy ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                      {busy ? 'Downloading…' : `Download .${fileFormat}`}
                    </button>
                  </div>
                </div>
              );
            })}
            {reports.length === 10 && (
              <p className="px-5 py-2.5 text-center text-xs text-slate-400">
                Showing the 10 most recent reports
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
