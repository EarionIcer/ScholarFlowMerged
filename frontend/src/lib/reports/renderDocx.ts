import { HEADING_HEX, ReportModel, ReportTable } from './reportModel';

// Landscape US Letter: 11in × 8.5in, 0.5in margins (1in = 1440 twips).
const PAGE_W_PORTRAIT = 12240;
const PAGE_H_PORTRAIT = 15840;
const MARGIN = 720;
const CONTENT_W = PAGE_H_PORTRAIT - MARGIN * 2; // 14400 twips across in landscape
// The PDF lays tables out on landscape A4 with 14 mm margins (269 mm usable);
// scale the same relative widths onto the Word page.
const PDF_USABLE_MM = 297 - 14 * 2;

const BORDER_COLOR = 'DCE4F0';
const STRIPE_FILL = 'F5F7FF';

/**
 * Renders a report model as a Word document (.docx) with the `docx` package,
 * loaded on demand so Next.js never bundles it for the server. Mirrors the PDF:
 * same title, project/date line, summary row, headings and tables; landscape
 * US Letter, Calibri, #1E40AF headings, "Page X of Y" footer.
 */
export async function renderReportDocx(model: ReportModel): Promise<Blob> {
  const d = await import('docx');
  const {
    Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, Footer,
    WidthType, ShadingType, AlignmentType, PageOrientation, PageNumber, BorderStyle, TableLayoutType,
  } = d;

  const children: any[] = [];

  // Title + generated time + meta line
  children.push(new Paragraph({
    spacing: { after: 60 },
    children: [new TextRun({ text: model.title, bold: true, size: 32, color: HEADING_HEX })],
  }));
  children.push(new Paragraph({
    spacing: { after: 60 },
    children: [new TextRun({ text: `Generated ${model.generatedAt.toLocaleString()}`, size: 16, color: '6B7280' })],
  }));
  children.push(new Paragraph({
    spacing: { after: 200 },
    children: [new TextRun({ text: model.metaParts.join('   |   '), size: 18, color: '464646' })],
  }));

  const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR };

  const buildTable = (table: ReportTable) => {
    const colWidths = table.widths.map(w => Math.floor((w / PDF_USABLE_MM) * CONTENT_W));
    const totalWidth = colWidths.reduce((s, w) => s + w, 0);

    const cell = (text: string, width: number, opts: { header?: boolean; stripe?: boolean }) =>
      new TableCell({
        width: { size: width, type: WidthType.DXA },
        margins: { top: 40, bottom: 40, left: 80, right: 80 },
        shading: opts.header
          ? { fill: HEADING_HEX, type: ShadingType.CLEAR, color: 'auto' }
          : opts.stripe ? { fill: STRIPE_FILL, type: ShadingType.CLEAR, color: 'auto' } : undefined,
        children: [new Paragraph({
          children: [new TextRun({
            text: text ?? '—',
            size: 16,
            bold: !!opts.header,
            color: opts.header ? 'FFFFFF' : '1E293B',
          })],
        })],
      });

    const rows = [
      new TableRow({
        tableHeader: true, // repeats on every page the table spans
        cantSplit: true,
        children: table.headers.map((h, i) => cell(h, colWidths[i], { header: true })),
      }),
      ...table.rows.map((row, ri) => new TableRow({
        cantSplit: true,
        children: row.map((v, i) => cell(String(v ?? '—'), colWidths[i], { stripe: ri % 2 === 1 })),
      })),
    ];

    return new Table({
      width: { size: totalWidth, type: WidthType.DXA },
      columnWidths: colWidths,
      layout: TableLayoutType.FIXED,
      borders: {
        top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder,
        insideHorizontal: cellBorder, insideVertical: cellBorder,
      },
      rows,
    });
  };

  for (const block of model.blocks) {
    if (block.kind === 'heading') {
      children.push(new Paragraph({
        keepNext: true,
        spacing: { before: 240, after: 100 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: HEADING_HEX, space: 1 } },
        children: [new TextRun({ text: block.text, bold: true, size: 22, color: HEADING_HEX })],
      }));
    } else if (block.kind === 'note') {
      children.push(new Paragraph({
        keepNext: true,
        spacing: { after: 80 },
        children: [new TextRun({
          text: block.text, italics: true, size: 16,
          color: block.tone === 'danger' ? 'DC2626' : '505050',
        })],
      }));
    } else {
      children.push(buildTable(block.table));
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    }
  }

  const doc = new Document({
    creator: 'ScholarFlow',
    title: model.title,
    styles: {
      default: { document: { run: { font: 'Calibri', size: 20 } } },
    },
    sections: [{
      properties: {
        page: {
          // docx swaps width/height when orientation is landscape
          size: { width: PAGE_W_PORTRAIT, height: PAGE_H_PORTRAIT, orientation: PageOrientation.LANDSCAPE },
          margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
        },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({
              size: 14,
              color: 'A0A0A0',
              children: [`ScholarFlow — ${model.title} — Page `, PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES],
            })],
          })],
        }),
      },
      children,
    }],
  });

  return Packer.toBlob(doc);
}
