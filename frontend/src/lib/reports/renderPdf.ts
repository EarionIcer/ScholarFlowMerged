import { HEADING_RGB, ReportModel, ReportTable } from './reportModel';

/**
 * Renders a report model as a landscape A4 PDF using jspdf (loaded on demand
 * so it never runs during server rendering). Returns the file as a Blob.
 */
export async function renderReportPdf(model: ReportModel): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const pageW = doc.internal.pageSize.getWidth();   // 297 mm
  const pageH = doc.internal.pageSize.getHeight();  // 210 mm
  const margin = 14;
  const safeBottom = pageH - margin - 5;

  // Header band
  doc.setFillColor(...HEADING_RGB);
  doc.rect(0, 0, pageW, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfSafe(model.title), margin, 14);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Generated ${model.generatedAt.toLocaleString()}`, pageW - margin, 14, { align: 'right' });

  // Meta row
  let y = 28;
  doc.setTextColor(70, 70, 70);
  doc.setFontSize(9);
  doc.text(pdfSafe(model.metaParts.join('   |   ')), margin, y);
  y += 8;

  const newPage = () => {
    doc.addPage();
    doc.setFillColor(...HEADING_RGB);
    doc.rect(0, 0, pageW, 14, 'F');
    return 18;
  };

  for (const block of model.blocks) {
    if (block.kind === 'heading') {
      // Keep a heading together with at least a couple of rows below it
      if (y + 20 > safeBottom) y = newPage();
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...HEADING_RGB);
      doc.text(pdfSafe(block.text), margin, y);
      doc.setDrawColor(...HEADING_RGB);
      doc.setLineWidth(0.3);
      doc.line(margin, y + 1.5, margin + 50, y + 1.5);
      y += 6;
    } else if (block.kind === 'note') {
      if (y + 6 > safeBottom) y = newPage();
      doc.setFontSize(8);
      doc.setFont('helvetica', 'italic');
      if (block.tone === 'danger') doc.setTextColor(220, 38, 38);
      else doc.setTextColor(80, 80, 80);
      doc.text(pdfSafe(block.text), margin, y);
      y += 5;
    } else {
      y = drawTable(doc, block.table, { startX: margin, startY: y, safeBottom, newPage });
      y += 6;
    }
  }

  // Footer on every page
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 160);
    doc.setFont('helvetica', 'normal');
    doc.text(`ScholarFlow — ${model.title} — Page ${i} of ${pageCount}`, pageW / 2, pageH - 5, { align: 'center' });
  }

  return doc.output('blob');
}

// jspdf's built-in Helvetica only covers the WinAnsi character set, which has
// no arrow glyph; swap it so dependency types don't print as garbage.
function pdfSafe(text: string): string {
  return text.replace(/→/g, '->');
}

function truncateText(doc: any, text: string, maxW: number): string {
  const s = pdfSafe(String(text || '—'));
  if (doc.getTextWidth(s) <= maxW) return s;
  let t = s;
  while (t.length > 1 && doc.getTextWidth(t + '…') > maxW) t = t.slice(0, -1);
  return t + '…';
}

function drawTable(
  doc: any,
  table: ReportTable,
  opts: { startX: number; startY: number; safeBottom: number; newPage: () => number }
): number {
  const { startX, safeBottom, newPage } = opts;
  const { headers, rows, widths } = table;
  const rowH = table.rowHeight ?? 7;
  const fontSize = 8;
  const totalW = widths.reduce((s, w) => s + w, 0);

  const drawHeader = (y: number): number => {
    doc.setFillColor(...HEADING_RGB);
    doc.rect(startX, y, totalW, rowH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSize);
    let cx = startX;
    for (let i = 0; i < headers.length; i++) {
      doc.text(truncateText(doc, headers[i], widths[i] - 2), cx + 1.5, y + rowH - 2);
      cx += widths[i];
    }
    return y + rowH;
  };

  let y = opts.startY;
  if (y + rowH * 2 > safeBottom) y = newPage();
  y = drawHeader(y);

  for (let ri = 0; ri < rows.length; ri++) {
    if (y + rowH > safeBottom) {
      y = drawHeader(newPage());
    }
    if (ri % 2 === 1) {
      doc.setFillColor(245, 247, 255);
      doc.rect(startX, y, totalW, rowH, 'F');
    }
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    let cx = startX;
    for (let ci = 0; ci < rows[ri].length; ci++) {
      doc.text(truncateText(doc, String(rows[ri][ci] ?? '—'), widths[ci] - 2), cx + 1.5, y + rowH - 2);
      cx += widths[ci];
    }
    doc.setDrawColor(220, 228, 240);
    doc.setLineWidth(0.15);
    doc.line(startX, y + rowH, startX + totalW, y + rowH);
    y += rowH;
  }
  return y;
}
