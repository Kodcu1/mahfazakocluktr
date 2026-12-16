import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import * as pdfMakeModule from 'pdfmake/build/pdfmake';
import * as pdfFontsModule from 'pdfmake/build/vfs_fonts';
import {
  ADMIN_SCHOLARSHIP_STATUS_LABELS,
  ExamResultSummary,
  formatExamTrackLabel,
} from '../config/denemeSinaviConfig';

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

const MAHFAZA_EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="38" height="38">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0B6E75"/>
  <rect x="2" y="2" width="60" height="30" rx="14" fill="#14B881" fill-opacity="0.45"/>
  <path d="M16 47V17H23.5L32 31.2L40.5 17H48V47H41.2V28.4L34.1 39.8H29.9L22.8 28.4V47H16Z" fill="#FFFFFF"/>
</svg>`;

export function buildDeneme360PdfDocumentDefinition(result: ExamResultSummary): TDocumentDefinitions {
  const reportDate = new Date(result.finalized_at || Date.now()).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const sourceLabel = result.source === 'OMR' ? 'Optik Form (OMR)' : 'Online Sınav';
  const totalQuestions = result.correct_count + result.incorrect_count + result.blank_count;
  const accuracyPct =
    totalQuestions > 0 ? Math.round((result.correct_count / totalQuestions) * 100) : 0;

  const strengths = (result.topic_results || [])
    .filter((t) => t.accuracy_pct >= 70)
    .sort((a, b) => b.accuracy_pct - a.accuracy_pct)
    .slice(0, 6);

  const priorities = (result.topic_results || [])
    .filter((t) => t.accuracy_pct < 70)
    .sort((a, b) => a.accuracy_pct - b.accuracy_pct)
    .slice(0, 6);

  const branchTableBody: TableCell[][] = [
    [
      { text: 'Branş', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0F172A' },
      { text: 'Soru', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'center' },
      { text: 'Doğru', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'center' },
      { text: 'Yanlış', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'center' },
      { text: 'Boş', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'center' },
      { text: 'Net', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'right' },
    ],
    ...(result.branch_results || []).map((b, idx): TableCell[] => {
      const fill = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      return [
        { text: b.subject, fontSize: 9, bold: true, color: '#0F172A', fillColor: fill },
        { text: String(b.total_questions), fontSize: 9, alignment: 'center', color: '#475569', fillColor: fill },
        { text: String(b.correct_count), fontSize: 9, alignment: 'center', color: '#047857', bold: true, fillColor: fill },
        { text: String(b.incorrect_count), fontSize: 9, alignment: 'center', color: '#DC2626', fillColor: fill },
        { text: String(b.blank_count), fontSize: 9, alignment: 'center', color: '#64748B', fillColor: fill },
        { text: Number(b.net).toFixed(2), fontSize: 9.5, alignment: 'right', bold: true, color: '#0B6E75', fillColor: fill },
      ];
    }),
  ];

  const reviewTableBody: TableCell[][] = [
    [
      { text: 'No', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0B6E75', alignment: 'center' },
      { text: 'Branş / Kazanım', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0B6E75' },
      { text: 'Aday', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0B6E75', alignment: 'center' },
      { text: 'Doğru', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0B6E75', alignment: 'center' },
      { text: 'Durum', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0B6E75', alignment: 'center' },
    ],
    ...(result.question_review || []).map((q, idx): TableCell[] => {
      const fill = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      const statusText =
        q.outcome === 'CORRECT' ? 'Doğru' : q.outcome === 'INCORRECT' ? 'Yanlış' : 'Boş';
      const statusColor =
        q.outcome === 'CORRECT' ? '#047857' : q.outcome === 'INCORRECT' ? '#DC2626' : '#64748B';
      return [
        { text: String(q.question_order), fontSize: 8, alignment: 'center', color: '#0F172A', fillColor: fill },
        { text: `${q.subject}${q.topic ? ` · ${q.topic}` : ''}`, fontSize: 8, color: '#334155', fillColor: fill },
        { text: q.selected_option || '—', fontSize: 8, alignment: 'center', bold: true, color: '#0F172A', fillColor: fill },
        { text: q.correct_option, fontSize: 8, alignment: 'center', bold: true, color: '#0B6E75', fillColor: fill },
        { text: statusText, fontSize: 8, alignment: 'center', bold: true, color: statusColor, fillColor: fill },
      ];
    }),
  ];

  const content: Content[] = [
    // Brand Header
    {
      columns: [
        { svg: MAHFAZA_EMBLEM_SVG, width: 42 },
        {
          width: '*',
          margin: [10, 0, 0, 0],
          stack: [
            {
              text: [
                { text: 'MAHFAZA', bold: true, fontSize: 15, color: '#0F172A' },
                { text: '.CO', bold: true, fontSize: 15, color: '#10B981' },
                { text: '  ·  360° DENEME ANALİZ RAPORU', bold: true, fontSize: 9.5, color: '#64748B' },
              ],
            },
            { text: result.exam_title, bold: true, fontSize: 11, color: '#0F172A', margin: [0, 2, 0, 0] },
            {
              text: `Rapor Tarihi: ${reportDate} · Kanal: ${sourceLabel} · Rapor Sürümü: v1.0`,
              fontSize: 8,
              color: '#64748B',
              margin: [0, 2, 0, 0],
            },
          ],
        },
      ],
      margin: [0, 0, 0, 14],
    },

    // Candidate Metadata & KPI Strip
    {
      table: {
        widths: ['*', '*', '*', '*'],
        body: [
          [
            {
              stack: [
                { text: 'ADAY AD SOYAD', fontSize: 7, bold: true, color: '#64748B' },
                { text: result.full_name, fontSize: 10, bold: true, color: '#0F172A', margin: [0, 2, 0, 0] },
              ],
              fillColor: '#F8FAFC',
              margin: [6, 6, 6, 6],
            },
            {
              stack: [
                { text: 'SINAV TÜRÜ & SINIF', fontSize: 7, bold: true, color: '#64748B' },
                {
                  text: `${formatExamTrackLabel(result.exam_track)}${result.grade_level ? ` · ${result.grade_level}` : ''}`,
                  fontSize: 9.5,
                  bold: true,
                  color: '#0F172A',
                  margin: [0, 2, 0, 0],
                },
              ],
              fillColor: '#F8FAFC',
              margin: [6, 6, 6, 6],
            },
            {
              stack: [
                { text: 'SINAV KODU & ŞEHİR', fontSize: 7, bold: true, color: '#64748B' },
                {
                  text: `${result.exam_code}${result.city ? ` · ${result.city}` : ''}`,
                  fontSize: 9.5,
                  bold: true,
                  color: '#0B6E75',
                  margin: [0, 2, 0, 0],
                },
              ],
              fillColor: '#F8FAFC',
              margin: [6, 6, 6, 6],
            },
            {
              stack: [
                { text: 'TOPLAM NET', fontSize: 7, bold: true, color: '#047857' },
                {
                  text: `${Number(result.total_net).toFixed(2)} Net`,
                  fontSize: 13,
                  bold: true,
                  color: '#0B6E75',
                  margin: [0, 1, 0, 0],
                },
              ],
              fillColor: '#ECFDF5',
              margin: [6, 5, 6, 5],
            },
          ],
        ],
      },
      layout: {
        hLineColor: () => '#E2E8F0',
        vLineColor: () => '#E2E8F0',
      },
      margin: [0, 0, 0, 12],
    },

    // Score Breakdown Line
    {
      columns: [
        {
          text: `Doğru: ${result.correct_count}   ·   Yanlış: ${result.incorrect_count}   ·   Boş: ${result.blank_count}   ·   Başarı Oranı: %${accuracyPct}`,
          fontSize: 9.5,
          bold: true,
          color: '#0F172A',
        },
      ],
      margin: [0, 0, 0, 12],
    },

    // Scholarship Evaluation Banner (clearly distinguishing candidate tier vs administrative approval)
    {
      table: {
        widths: ['*', 'auto'],
        body: [
          [
            {
              stack: [
                { text: 'BURS & KOÇLUK ÖN DEĞERLENDİRME KADEMESİ', fontSize: 7.5, bold: true, color: '#0B6E75' },
                { text: result.scholarship_candidate_tier, fontSize: 12, bold: true, color: '#0F172A', margin: [0, 2, 0, 2] },
                {
                  text: 'Not: Bu kademe sınav netine göre otomatik hesaplanan ön aday değerlendirmesidir. Kesin burs hakkı Mahfaza Akademik Kurul idari onayı sonrası geçerlilik kazanır.',
                  fontSize: 7.5,
                  color: '#475569',
                },
              ],
              fillColor: '#F0FDFA',
              margin: [8, 8, 8, 8],
            },
            {
              stack: [
                { text: 'İDARİ ONAY DURUMU', fontSize: 7, bold: true, color: '#64748B', alignment: 'right' },
                {
                  text:
                    ADMIN_SCHOLARSHIP_STATUS_LABELS[result.administrative_status] ||
                    'İnceleme Bekliyor',
                  fontSize: 9.5,
                  bold: true,
                  color: '#0B6E75',
                  alignment: 'right',
                  margin: [0, 4, 0, 0],
                },
              ],
              fillColor: '#F0FDFA',
              margin: [8, 8, 8, 8],
            },
          ],
        ],
      },
      layout: {
        hLineColor: () => '#99F6E4',
        vLineColor: () => '#99F6E4',
      },
      margin: [0, 0, 0, 14],
    },

    // Branch Breakdown Table
    { text: 'Branş Bazlı Performans Özeti', fontSize: 11, bold: true, color: '#0F172A', margin: [0, 0, 0, 6] },
    {
      table: {
        headerRows: 1,
        widths: ['*', 45, 45, 45, 45, 58],
        body: branchTableBody,
      },
      layout: {
        hLineColor: () => '#E2E8F0',
        vLineColor: () => '#E2E8F0',
        paddingTop: () => 5,
        paddingBottom: () => 5,
      },
      margin: [0, 0, 0, 14],
    },

    // Strengths & Priorities 2-Column Block
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: 'Güçlü Kazanımlar (%70 ve üzeri)', fontSize: 10, bold: true, color: '#047857', margin: [0, 0, 0, 5] },
            ...(strengths.length > 0
              ? strengths.map((t) => ({
                  text: `• ${t.subject} — ${t.topic} (%${t.accuracy_pct}, ${t.correct_count}/${t.total_questions})`,
                  fontSize: 8.5,
                  color: '#334155',
                  margin: [0, 0, 0, 3] as [number, number, number, number],
                }))
              : [{ text: 'Bu oturumda %70 üzeri güçlü konu henüz oluşmadı.', fontSize: 8.5, color: '#64748B' }]),
          ],
        },
        {
          width: '*',
          margin: [14, 0, 0, 0],
          stack: [
            { text: 'Öncelikli Gelişim Alanları', fontSize: 10, bold: true, color: '#B45309', margin: [0, 0, 0, 5] },
            ...(priorities.length > 0
              ? priorities.map((t) => ({
                  text: `• ${t.subject} — ${t.topic} (%${t.accuracy_pct}, ${t.incorrect_count}Y / ${t.blank_count}B)`,
                  fontSize: 8.5,
                  color: '#334155',
                  margin: [0, 0, 0, 3] as [number, number, number, number],
                }))
              : [{ text: 'Tüm değerlendirilen konularda hedef başarı sağlandı.', fontSize: 8.5, color: '#047857' }]),
          ],
        },
      ],
      margin: [0, 0, 0, 16],
    },

    // Question-by-Question Review Table
    {
      text: 'Soru Bazlı Cevap Anahtarı ve İnceleme Tablosu',
      fontSize: 11,
      bold: true,
      color: '#0F172A',
      margin: [0, 4, 0, 6],
    },
    {
      table: {
        headerRows: 1,
        widths: [28, '*', 42, 42, 56],
        body: reviewTableBody,
      },
      layout: {
        hLineColor: () => '#E2E8F0',
        vLineColor: () => '#E2E8F0',
        paddingTop: () => 3.5,
        paddingBottom: () => 3.5,
      },
    },
  ];

  return {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 48],
    footer: (currentPage, pageCount) => ({
      columns: [
        {
          text: 'Mahfaza.co Akademik Koçluk · mahfaza.co@gmail.com · +90 553 987 99 31 · www.mahfazaegitim.com',
          fontSize: 7.5,
          color: '#64748B',
          margin: [36, 12, 0, 0],
        },
        {
          text: `Sayfa ${currentPage} / ${pageCount}`,
          fontSize: 7.5,
          color: '#64748B',
          alignment: 'right',
          margin: [0, 12, 36, 0],
        },
      ],
    }),
    content,
  };
}

export function downloadDeneme360PdfReport(result: ExamResultSummary): void {
  const pm = getPdfMake();
  const docDef = buildDeneme360PdfDocumentDefinition(result);
  const safeName = result.full_name.replace(/[^A-Za-z0-9ğüşöçıİĞÜŞÖÇ_-]+/g, '_');
  const fileName = `Mahfaza_360_Deneme_Raporu_${safeName}_${result.exam_code}.pdf`;
  pm.createPdf(docDef).download(fileName);
}

/**
 * Sequential non-blocking batch PDF generator for Super Admin CRM exports.
 */
export async function downloadBatchDeneme360PdfReports(
  results: ExamResultSummary[],
  onProgress?: (completed: number, total: number) => void
): Promise<void> {
  const total = results.length;
  for (let i = 0; i < total; i += 1) {
    downloadDeneme360PdfReport(results[i]);
    onProgress?.(i + 1, total);
    // Yield cleanly between downloads so the browser UI stays responsive
    await new Promise((resolve) => setTimeout(resolve, 320));
  }
}
