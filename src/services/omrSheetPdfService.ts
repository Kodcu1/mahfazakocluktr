import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import * as pdfMakeModule from 'pdfmake/build/pdfmake';
import * as pdfFontsModule from 'pdfmake/build/vfs_fonts';
import QRCode from 'qrcode';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  formatExamTrackLabel,
} from '../config/denemeSinaviConfig';
import {
  getOmrLayoutSpec,
  OMR_A4_HEIGHT_PT,
  OMR_A4_WIDTH_PT,
} from './omrGeometry';

type PdfMakeInstance = {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  vfs?: Record<string, string>;
  createPdf: (docDefinition: TDocumentDefinitions) => {
    download: (defaultFileName?: string, cb?: () => void) => void;
    getBlob: () => Promise<Blob>;
  };
};

function getPdfMake(): PdfMakeInstance {
  const pm = ((pdfMakeModule as unknown as { default?: PdfMakeInstance }).default ||
    pdfMakeModule) as unknown as PdfMakeInstance;
  const rawFonts = pdfFontsModule as unknown as {
    default?: Record<string, string> & { pdfMake?: { vfs?: Record<string, string> }; vfs?: Record<string, string> };
    pdfMake?: { vfs?: Record<string, string> };
    vfs?: Record<string, string>;
  };
  const vfs =
    rawFonts?.default?.pdfMake?.vfs ||
    rawFonts?.pdfMake?.vfs ||
    rawFonts?.default?.vfs ||
    rawFonts?.vfs ||
    (rawFonts?.default && typeof rawFonts.default === 'object' ? rawFonts.default : undefined);

  if (vfs) {
    if (typeof pm.addVirtualFileSystem === 'function') {
      pm.addVirtualFileSystem(vfs);
    } else {
      pm.vfs = vfs;
    }
  }
  return pm;
}

const MAHFAZA_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0B6E75"/>
  <rect x="2" y="2" width="60" height="30" rx="14" fill="#14B881" fill-opacity="0.45"/>
  <path d="M16 47V17H23.5L32 31.2L40.5 17H48V47H41.2V28.4L34.1 39.8H29.9L22.8 28.4V47H16Z" fill="#FFFFFF"/>
</svg>`;

export interface OmrSheetPdfInput {
  examId: string;
  examTitle: string;
  examTrack: DenemeExamTrack;
  templateVersion?: number;
  sheetUid: string;
  candidateName?: string;
  examCode?: string;
  sessionLabel?: string;
  isBlankMaster?: boolean;
}

export async function downloadCalibratedOmrSheetPdf(input: OmrSheetPdfInput): Promise<void> {
  const pm = getPdfMake();
  const layout = getOmrLayoutSpec(input.examTrack);
  const trackCfg = DEFAULT_EXAM_TRACK_CONFIGS[input.examTrack];
  const version = input.templateVersion || 1;

  // Opaque QR code (ZERO PII / ZERO T.C. Kimlik)
  const qrPayload = JSON.stringify({
    s: input.sheetUid,
    c: input.examCode || '',
    t: input.examTrack,
    v: version,
    e: input.examId.slice(0, 8),
  });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 160,
    margin: 1,
    errorCorrectionLevel: 'M',
  });

  // Build absolute-positioned calibrated vector canvas covering full A4 page
  const canvasShapes: Array<Record<string, unknown>> = [];

  // 4 High-contrast Corner Fiducial Alignment Squares
  const f = layout.fiducials;
  const fw = f.sizeNormX * OMR_A4_WIDTH_PT;
  const fh = f.sizeNormY * OMR_A4_HEIGHT_PT;
  for (const corner of [f.tl, f.tr, f.bl, f.br]) {
    canvasShapes.push({
      type: 'rect',
      x: corner.x * OMR_A4_WIDTH_PT - fw / 2,
      y: corner.y * OMR_A4_HEIGHT_PT - fh / 2,
      w: fw,
      h: fh,
      color: '#0F172A',
    });
  }

  // Outer calibrated frame hairline
  canvasShapes.push({
    type: 'rect',
    x: 34,
    y: 188,
    w: OMR_A4_WIDTH_PT - 68,
    h: OMR_A4_HEIGHT_PT - 246,
    lineWidth: 0.75,
    lineColor: '#CBD5E1',
  });

  // Dynamic column separator hairlines (2 dividers for 3-col LGS, 3 dividers for 4-col YKS/KPSS)
  const isThreeColumn = layout.columns <= 3;
  const qNumOffsetPt = isThreeColumn ? 25 : 22;
  const bubbleRadiusPt = layout.bubbles[0].nr * OMR_A4_WIDTH_PT;

  for (let c = 0; c < layout.columns - 1; c += 1) {
    const prevColLastX =
      (layout.columnStartXs[c] + (layout.optionLabels.length - 1) * layout.optionStepX) *
        OMR_A4_WIDTH_PT +
      bubbleRadiusPt;
    const nextColStartX = layout.columnStartXs[c + 1] * OMR_A4_WIDTH_PT - qNumOffsetPt;
    const dividerX = (prevColLastX + nextColStartX) / 2;
    canvasShapes.push({
      type: 'line',
      x1: dividerX,
      y1: 200,
      x2: dividerX,
      y2: OMR_A4_HEIGHT_PT - 64,
      lineWidth: 0.5,
      lineColor: '#E2E8F0',
    });
  }

  // Draw exact calibrated optical bubbles matching omrGeometry.ts
  for (const b of layout.bubbles) {
    canvasShapes.push({
      type: 'ellipse',
      x: b.nx * OMR_A4_WIDTH_PT,
      y: b.ny * OMR_A4_HEIGHT_PT,
      r1: bubbleRadiusPt,
      r2: bubbleRadiusPt,
      lineWidth: 0.85,
      lineColor: '#475569',
    });
  }

  // Overlay question numbers & bubble option letters at exact calibrated positions
  const positionedLabels: Content[] = [];
  const rowsPerColumn = layout.rowsPerColumn;

  // Column option headers (A B C D [E])
  for (let colIdx = 0; colIdx < layout.columns; colIdx += 1) {
    const firstQ = colIdx * rowsPerColumn + 1;
    const sampleRow = layout.bubbles.filter((b) => b.questionOrder === firstQ);
    sampleRow.forEach((b) => {
      positionedLabels.push({
        text: b.optionLabel,
        fontSize: isThreeColumn ? 8 : 7.5,
        bold: true,
        color: '#0B6E75',
        absolutePosition: {
          x: b.nx * OMR_A4_WIDTH_PT - 2.8,
          y: b.ny * OMR_A4_HEIGHT_PT - 19,
        },
      });
    });
  }

  // Question numbers & crisp faint letter guides inside bubbles
  const seenQ = new Set<number>();
  for (const b of layout.bubbles) {
    const cx = b.nx * OMR_A4_WIDTH_PT;
    const cy = b.ny * OMR_A4_HEIGHT_PT;

    if (!seenQ.has(b.questionOrder)) {
      seenQ.add(b.questionOrder);
      const qLabel = String(b.questionOrder).padStart(b.questionOrder >= 100 ? 3 : 2, '0');
      positionedLabels.push({
        text: qLabel,
        fontSize: isThreeColumn ? 8 : 7.2,
        bold: true,
        color: '#0F172A',
        absolutePosition: {
          x: cx - (b.questionOrder >= 100 ? qNumOffsetPt + 2 : qNumOffsetPt),
          y: cy - 4.3,
        },
      });
    }

    positionedLabels.push({
      text: b.optionLabel,
      fontSize: isThreeColumn ? 5.8 : 5.2,
      color: '#94A3B8',
      absolutePosition: { x: cx - 2.0, y: cy - 3.1 },
    });
  }

  const docDefinition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [0, 0, 0, 0],
    background: () => ({
      canvas: canvasShapes as never[],
    }),
    content: [
      // Brand Header Block
      {
        absolutePosition: { x: 56, y: 42 },
        columns: [
          { svg: MAHFAZA_LOGO_SVG, width: 36 },
          {
            width: 345,
            margin: [10, 0, 0, 0],
            stack: [
              {
                text: [
                  { text: 'MAHFAZA', bold: true, fontSize: 13, color: '#0F172A' },
                  { text: '.CO', bold: true, fontSize: 13, color: '#10B981' },
                  { text: '  ·  OPTİK CEVAP FORMU', bold: true, fontSize: 9, color: '#64748B' },
                ],
              },
              {
                text: input.examTitle,
                bold: true,
                fontSize: 11,
                color: '#0F172A',
                margin: [0, 2, 0, 2],
              },
              {
                text: `${formatExamTrackLabel(input.examTrack)} · ${trackCfg.questionCount} Soru · ${trackCfg.optionCount} Seçenek · Şablon v${version} · Kod: ${input.sheetUid}`,
                fontSize: 8,
                color: '#475569',
              },
            ],
          },
        ],
      },
      // QR Code Block (Top Right)
      {
        image: qrDataUrl,
        width: 74,
        absolutePosition: { x: OMR_A4_WIDTH_PT - 130, y: 38 },
      },
      // Candidate Metadata Strip
      {
        absolutePosition: { x: 56, y: 116 },
        table: {
          widths: [170, 150, 163],
          body: [
            [
              {
                stack: [
                  { text: 'ADAY AD SOYAD', fontSize: 7, bold: true, color: '#64748B' },
                  {
                    text: input.isBlankMaster
                      ? '................................................'
                      : input.candidateName || '—',
                    fontSize: 9.5,
                    bold: true,
                    color: '#0F172A',
                    margin: [0, 3, 0, 0],
                  },
                ],
                margin: [6, 5, 6, 5],
              },
              {
                stack: [
                  { text: 'SINAV KODU', fontSize: 7, bold: true, color: '#64748B' },
                  {
                    text: input.isBlankMaster ? 'MHF-____-____' : input.examCode || '—',
                    fontSize: 9.5,
                    bold: true,
                    color: '#0B6E75',
                    margin: [0, 3, 0, 0],
                  },
                ],
                margin: [6, 5, 6, 5],
              },
              {
                stack: [
                  { text: 'SEANS / OTURUM', fontSize: 7, bold: true, color: '#64748B' },
                  {
                    text: input.sessionLabel || 'Genel Oturum',
                    fontSize: 9,
                    bold: true,
                    color: '#0F172A',
                    margin: [0, 3, 0, 0],
                  },
                ],
                margin: [6, 5, 6, 5],
              },
            ],
          ],
        },
        layout: {
          hLineColor: () => '#CBD5E1',
          vLineColor: () => '#CBD5E1',
          hLineWidth: () => 0.7,
          vLineWidth: () => 0.7,
        },
      },
      // Marking Instructions Line
      {
        text: 'İŞARETLEME TALİMATI: Daire içini yumuşak uçlu kurşun kalemle taşmadan tamamen doldurunuz. Çift işaretleme yapmayınız. Köşelerdeki siyah hizalama karelerini karalamayınız.',
        fontSize: 7.5,
        color: '#475569',
        absolutePosition: { x: 56, y: 170 },
        margin: [0, 0, 56, 0],
      },
      ...positionedLabels,
      // Footer
      {
        text: `Mahfaza.co Optik Okuma Sistemi · Form No: ${input.sheetUid} · KVKK Uyumlu (T.C. Kimlik içermez)`,
        fontSize: 7.5,
        color: '#64748B',
        absolutePosition: { x: 56, y: OMR_A4_HEIGHT_PT - 42 },
      },
    ],
  };

  const safeSlug = (input.examCode || input.sheetUid).replace(/[^A-Za-z0-9_-]/g, '_');
  const fileName = `Mahfaza_OptikForm_${input.examTrack}_${safeSlug}.pdf`;
  pm.createPdf(docDefinition).download(fileName);
}
