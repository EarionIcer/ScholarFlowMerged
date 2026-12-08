import { buildReportModel, ReportDependency, ReportMeta, ReportTask, reportFileBase } from './reportModel';
import { renderReportPdf } from './renderPdf';
import { renderReportDocx } from './renderDocx';

export type ReportFileFormat = 'pdf' | 'docx';

export const FORMAT_LABELS: Record<ReportFileFormat, string> = {
  pdf: 'PDF',
  docx: 'Word (.docx)',
};

export interface GeneratedReportFile {
  blob: Blob;
  fileName: string;
  format: ReportFileFormat;
}

/** Builds the report and renders it in the requested format. */
export async function buildReportFile(
  format: ReportFileFormat,
  reportType: string,
  title: string,
  tasks: ReportTask[],
  meta: ReportMeta,
  dependencies: ReportDependency[] = []
): Promise<GeneratedReportFile> {
  const model = buildReportModel(reportType, title, tasks, meta, dependencies);
  const blob = format === 'docx' ? await renderReportDocx(model) : await renderReportPdf(model);
  return { blob, fileName: `${reportFileBase(title)}.${format}`, format };
}

/** Starts a browser download for an already-built file. */
export function saveFile(file: { blob: Blob; fileName: string }) {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before releasing the URL
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
