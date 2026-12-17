import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import * as pdfMakeModule from 'pdfmake/build/pdfmake';
import * as pdfFontsModule from 'pdfmake/build/vfs_fonts';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  ExamTrackConfig,
  formatExamTrackLabel,
} from '../config/denemeSinaviConfig';

export interface BrandedBookletQuestionInput {
  question_order: number;
  subject: string;
  topic?: string;
  question_text: string;
  options: Array<{
    option_label: 'A' | 'B' | 'C' | 'D' | 'E';
    option_text: string;
  }>;
  correct_option?: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  explanation?: string;
  /** Resolved PNG/JPEG data URL for diagram/figure if attached */
  image_data_url?: string | null;
}

export interface BrandedBookletPdfParams {
  examTitle: string;
  examTrack: DenemeExamTrack;
  trackConfig?: ExamTrackConfig;
  questions: BrandedBookletQuestionInput[];
  layoutColumns?: 1 | 2;
  bookletLabel?: string;
  examDateLabel?: string;
}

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
    default?: Record<string, string> & {
      pdfMake?: { vfs?: Record<string, string> };
      vfs?: Record<string, string>;
    };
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

// Official Mahfaza.co Koçluk emerald squircle M vector emblem (zero third-party branding)
export const MAHFAZA_BOOKLET_EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="44" height="44">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0B6E75"/>
  <rect x="2" y="2" width="60" height="30" rx="14" fill="#14B881" fill-opacity="0.45"/>
  <path d="M16 47V17H23.5L32 31.2L40.5 17H48V47H41.2V28.4L34.1 39.8H29.9L22.8 28.4V47H16Z" fill="#FFFFFF"/>
</svg>`;

function groupQuestionsBySubject(
  questions: BrandedBookletQuestionInput[]
): Array<{ subject: string; items: BrandedBookletQuestionInput[] }> {
  const ordered = [...questions].sort((a, b) => a.question_order - b.question_order);
  const groups: Array<{ subject: string; items: BrandedBookletQuestionInput[] }> = [];
  for (const q of ordered) {
    const subj = (q.subject || 'Genel').trim();
    const last = groups[groups.length - 1];
    if (last && last.subject === subj) {
      last.items.push(q);
    } else {
      groups.push({ subject: subj, items: [q] });
    }
  }
  return groups;
}

function buildQuestionCardBlock(
  q: BrandedBookletQuestionInput,
  columnWidthPts: number
): Content {
  const stack: Content[] = [
    {
      text: [
        { text: `${q.question_order}. `, bold: true, fontSize: 9.5, color: '#0B6E75' },
        { text: q.question_text || '(Görsel tabanlı soru)', fontSize: 9, color: '#0F172A' },
      ],
      lineHeight: 1.32,
      margin: [0, 0, 0, q.image_data_url ? 5 : 4],
    },
  ];

  if (q.image_data_url && q.image_data_url.startsWith('data:image/')) {
    stack.push({
      image: q.image_data_url,
      fit: [Math.max(150, columnWidthPts - 14), 175],
      alignment: 'center',
      margin: [0, 2, 0, 6],
    });
  }

  const sortedOptions = [...(q.options || [])].sort((a, b) =>
    String(a.option_label || '').localeCompare(String(b.option_label || ''))
  );
  for (const opt of sortedOptions) {
    stack.push({
      text: [
        { text: `${opt.option_label}) `, bold: true, fontSize: 8.6, color: '#0F172A' },
        { text: opt.option_text || '—', fontSize: 8.6, color: '#1E293B' },
      ],
      lineHeight: 1.25,
      margin: [6, 0, 0, 2.5],
    });
  }

  return {
    stack,
    unbreakable: true,
    margin: [0, 0, 0, 10],
  };
}

/**
 * Generates DocumentDefinition for the Official Mahfaza.co Student Exam Booklet (A4 PDF).
 * Includes: Branded Cover Page + 2-Column (or 1-Column) Question Pages + Running Institutional Header/Footer.
 * Strictly NEVER includes correct_option or explanations!
 */
export function buildStudentExamBookletDocDefinition(
  params: BrandedBookletPdfParams
): TDocumentDefinitions {
  const defaultCfg = DEFAULT_EXAM_TRACK_CONFIGS[params.examTrack];
  const cfg: ExamTrackConfig = {
    ...defaultCfg,
    ...(params.trackConfig || {}),
    questionCount: params.trackConfig?.questionCount ?? defaultCfg.questionCount,
    durationMinutes: params.trackConfig?.durationMinutes ?? defaultCfg.durationMinutes,
    optionCount: params.trackConfig?.optionCount ?? defaultCfg.optionCount,
    wrongPenaltyDivisor:
      params.trackConfig?.wrongPenaltyDivisor ?? defaultCfg.wrongPenaltyDivisor,
  };
  const trackLabel = formatExamTrackLabel(params.examTrack);
  const groups = groupQuestionsBySubject(params.questions);
  const totalQuestions = params.questions.length || cfg.questionCount;
  const durationMinutes = cfg.durationMinutes;
  const penaltyText = `${cfg.wrongPenaltyDivisor} Yanlış = 1 Doğru`;
  const bookletLabel = params.bookletLabel || 'A KİTAPÇIĞI';
  const layoutColumns = params.layoutColumns ?? 2;

  const subjectTableBody: TableCell[][] = [
    [
      { text: 'Ders / Test Bölümü', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0B6E75' },
      { text: 'Soru Aralığı', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0B6E75', alignment: 'center' },
      { text: 'Soru Sayısı', bold: true, fontSize: 9, color: '#FFFFFF', fillColor: '#0B6E75', alignment: 'center' },
    ],
    ...groups.map((g, idx): TableCell[] => {
      const fill = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      const firstNo = g.items[0]?.question_order ?? 1;
      const lastNo = g.items[g.items.length - 1]?.question_order ?? g.items.length;
      return [
        { text: g.subject, fontSize: 9, bold: true, color: '#0F172A', fillColor: fill },
        { text: `${firstNo} – ${lastNo}`, fontSize: 9, alignment: 'center', color: '#475569', fillColor: fill },
        { text: `${g.items.length} Soru`, fontSize: 9, bold: true, alignment: 'center', color: '#0B6E75', fillColor: fill },
      ];
    }),
    [
      { text: 'TOPLAM', bold: true, fontSize: 9.5, color: '#0F172A', fillColor: '#ECFDF5' },
      { text: `1 – ${totalQuestions}`, bold: true, fontSize: 9, alignment: 'center', color: '#047857', fillColor: '#ECFDF5' },
      { text: `${totalQuestions} Soru`, bold: true, fontSize: 9.5, alignment: 'center', color: '#047857', fillColor: '#ECFDF5' },
    ],
  ];

  // PAGE 1: Official Mahfaza.co Branded Cover Page
  const content: Content[] = [
    {
      table: {
        widths: ['*'],
        body: [
          [
            {
              fillColor: '#0F172A',
              margin: [18, 18, 18, 18],
              columns: [
                { svg: MAHFAZA_BOOKLET_EMBLEM_SVG, width: 48 },
                {
                  width: '*',
                  margin: [12, 0, 0, 0],
                  stack: [
                    {
                      text: [
                        { text: 'MAHFAZA', bold: true, fontSize: 18, color: '#FFFFFF' },
                        { text: '.CO', bold: true, fontSize: 18, color: '#14B881' },
                        { text: '  AKADEMİK KOÇLUK', bold: true, fontSize: 10, color: '#94A3B8' },
                      ],
                    },
                    {
                      text: 'TÜRKİYE GENELİ DENEME SINAVI SORU KİTAPÇIĞI',
                      fontSize: 9.5,
                      bold: true,
                      color: '#A7F3D0',
                      margin: [0, 3, 0, 0],
                    },
                  ],
                },
                {
                  width: 'auto',
                  alignment: 'right',
                  stack: [
                    { text: bookletLabel, bold: true, fontSize: 12, color: '#FFFFFF' },
                    { text: trackLabel, fontSize: 9, bold: true, color: '#14B881', margin: [0, 2, 0, 0] },
                  ],
                },
              ],
            },
          ],
        ],
      },
      layout: 'noBorders',
      margin: [0, 0, 0, 18],
    },

    {
      text: params.examTitle,
      fontSize: 17,
      bold: true,
      color: '#0F172A',
      alignment: 'center',
      margin: [0, 4, 0, 6],
    },
    {
      text: `${trackLabel} · ${totalQuestions} Soru · ${durationMinutes} Dakika · ${penaltyText}`,
      fontSize: 10.5,
      bold: true,
      color: '#0B6E75',
      alignment: 'center',
      margin: [0, 0, 0, 18],
    },

    // Student Identity Box
    {
      table: {
        widths: ['*', '*'],
        body: [
          [
            {
              text: 'ADAYIN ADI SOYADI:',
              fontSize: 8.5,
              bold: true,
              color: '#475569',
              margin: [8, 8, 8, 12],
            },
            {
              text: 'SINAV KODU / ÖĞRENCİ NO:',
              fontSize: 8.5,
              bold: true,
              color: '#475569',
              margin: [8, 8, 8, 12],
            },
          ],
          [
            {
              text: 'OKUL / SINIF:',
              fontSize: 8.5,
              bold: true,
              color: '#475569',
              margin: [8, 8, 8, 12],
            },
            {
              text: `OTURUM TARİHİ: ${params.examDateLabel || '____ / ____ / 202__'}`,
              fontSize: 8.5,
              bold: true,
              color: '#475569',
              margin: [8, 8, 8, 12],
            },
          ],
        ],
      },
      layout: {
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
      margin: [0, 0, 0, 16],
    },

    // Subject Breakdown Table
    {
      text: 'TEST DAĞILIMI VE SORU SAYILARI',
      fontSize: 10,
      bold: true,
      color: '#0F172A',
      margin: [0, 0, 0, 6],
    },
    {
      table: {
        headerRows: 1,
        widths: ['*', 90, 90],
        body: subjectTableBody,
      },
      layout: {
        hLineColor: () => '#E2E8F0',
        vLineColor: () => '#E2E8F0',
      },
      margin: [0, 0, 0, 18],
    },

    // Candidate Rules Box
    {
      table: {
        widths: ['*'],
        body: [
          [
            {
              fillColor: '#F8FAFC',
              margin: [12, 10, 12, 10],
              stack: [
                { text: 'ADAYLARIN DİKKATİNE — SINAV KURALLARI', bold: true, fontSize: 9.5, color: '#0B6E75', margin: [0, 0, 0, 6] },
                {
                  ul: [
                    `Bu kitapçıkta toplam ${totalQuestions} adet çoktan seçmeli soru bulunmaktadır. Toplam sınav süresi ${durationMinutes} dakikadır.`,
                    `Değerlendirmede ${penaltyText} kuralı uygulanır. Emin olmadığınız soruları boş bırakmanız önerilir.`,
                    'Optik cevap formuna işaretleme yaparken yalnızca yumuşak uçlu kurşun kalem kullanınız ve kutucuğu taşmadan karalayınız.',
                    'Sınav sonunda 360° branş ve kazanım analiz raporunuz mahfazaegitim.com/deneme-sinavi-sonuc adresinde Sınav Kodunuz ve PIN bilginizle görüntülenir.',
                  ],
                  fontSize: 8.5,
                  color: '#334155',
                  lineHeight: 1.38,
                },
              ],
            },
          ],
        ],
      },
      layout: {
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
    },
    {
      text: 'BAŞARILAR DİLERİZ — MAHFAZA.CO AKADEMİK KOÇLUK',
      fontSize: 9,
      bold: true,
      color: '#047857',
      alignment: 'center',
      margin: [0, 20, 0, 0],
    },
  ];

  // QUESTION PAGES
  for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
    const group = groups[gIdx];
    content.push({
      pageBreak: 'before',
      table: {
        widths: ['*'],
        body: [
          [
            {
              fillColor: '#0B6E75',
              margin: [10, 6, 10, 6],
              columns: [
                {
                  text: `${group.subject.toLocaleUpperCase('tr-TR')} TESTİ`,
                  bold: true,
                  fontSize: 10.5,
                  color: '#FFFFFF',
                },
                {
                  text: `${group.items.length} Soru`,
                  bold: true,
                  fontSize: 9.5,
                  color: '#A7F3D0',
                  alignment: 'right',
                },
              ],
            },
          ],
        ],
      },
      layout: 'noBorders',
      margin: [0, 0, 0, 12],
    });

    if (layoutColumns === 1) {
      for (const q of group.items) {
        content.push(buildQuestionCardBlock(q, 515));
      }
    } else {
      // Crisp 2-column paired row blocks (prevents pdfmake column overflow bugs while keeping authentic exam look)
      for (let i = 0; i < group.items.length; i += 2) {
        const leftQ = group.items[i];
        const rightQ = group.items[i + 1];
        content.push({
          columns: [
            { width: '*', stack: [buildQuestionCardBlock(leftQ, 245)] },
            {
              width: '*',
              stack: rightQ ? [buildQuestionCardBlock(rightQ, 245)] : [{ text: '' }],
            },
          ],
          columnGap: 18,
          margin: [0, 0, 0, 4],
        });
      }
    }
  }

  return {
    pageSize: 'A4',
    pageMargins: [34, 48, 34, 42],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9,
      color: '#0F172A',
    },
    header: (currentPage) => {
      if (currentPage === 1) return { text: '' };
      return {
        margin: [34, 16, 34, 0],
        columns: [
          {
            text: [
              { text: 'MAHFAZA.CO', bold: true, fontSize: 8.5, color: '#0B6E75' },
              { text: `  ·  ${params.examTitle}`, fontSize: 8, color: '#475569' },
            ],
          },
          {
            text: `${trackLabel} · ${bookletLabel}`,
            fontSize: 8,
            bold: true,
            color: '#0F172A',
            alignment: 'right',
          },
        ],
      };
    },
    footer: (currentPage, pageCount) => ({
      margin: [34, 10, 34, 0],
      columns: [
        {
          text: 'Mahfaza.co Akademik Koçluk · mahfazaegitim.com',
          fontSize: 7.5,
          color: '#64748B',
        },
        {
          text: `Sayfa ${currentPage} / ${pageCount}`,
          fontSize: 7.5,
          bold: true,
          color: '#475569',
          alignment: 'right',
        },
      ],
    }),
    content,
  };
}

/**
 * Generates DocumentDefinition for the Super Admin Confidential Answer Key & Solution Sheet (A4 PDF).
 */
export function buildAdminAnswerKeyBookletDocDefinition(
  params: BrandedBookletPdfParams
): TDocumentDefinitions {
  const trackLabel = formatExamTrackLabel(params.examTrack);
  const groups = groupQuestionsBySubject(params.questions);
  const bookletLabel = params.bookletLabel || 'A KİTAPÇIĞI';

  const content: Content[] = [
    {
      columns: [
        { svg: MAHFAZA_BOOKLET_EMBLEM_SVG, width: 42 },
        {
          width: '*',
          margin: [10, 0, 0, 0],
          stack: [
            {
              text: [
                { text: 'MAHFAZA', bold: true, fontSize: 15, color: '#0F172A' },
                { text: '.CO', bold: true, fontSize: 15, color: '#10B981' },
                { text: '  ·  YÖNETİCİ CEVAP ANAHTARI & ÇÖZÜM FÖYÜ', bold: true, fontSize: 9.5, color: '#DC2626' },
              ],
            },
            { text: params.examTitle, bold: true, fontSize: 11, color: '#0F172A', margin: [0, 2, 0, 0] },
            {
              text: `${trackLabel} · ${bookletLabel} · Toplam ${params.questions.length} Soru · GİZLİ YÖNETİCİ NÜSHASI`,
              fontSize: 8,
              color: '#64748B',
              margin: [0, 2, 0, 0],
            },
          ],
        },
      ],
      margin: [0, 0, 0, 14],
    },
  ];

  // Compact Subject-Grouped Answer Key Grid (10 columns per row)
  for (const g of groups) {
    content.push({
      text: `${g.subject.toLocaleUpperCase('tr-TR')} CEVAP ANAHTARI (${g.items.length} Soru)`,
      fontSize: 9.5,
      bold: true,
      color: '#0B6E75',
      margin: [0, 8, 0, 4],
    });

    const gridRows: TableCell[][] = [];
    for (let i = 0; i < g.items.length; i += 10) {
      const slice = g.items.slice(i, i + 10);
      const row: TableCell[] = [];
      for (let c = 0; c < 10; c += 1) {
        const q = slice[c];
        if (q) {
          row.push({
            text: [
              { text: `${q.question_order}-`, fontSize: 8, color: '#64748B' },
              { text: q.correct_option || '?', fontSize: 9, bold: true, color: '#047857' },
            ],
            alignment: 'center',
            fillColor: i % 20 === 0 ? '#F8FAFC' : '#FFFFFF',
            margin: [2, 4, 2, 4],
          });
        } else {
          row.push({ text: '', fillColor: '#FFFFFF' });
        }
      }
      gridRows.push(row);
    }

    content.push({
      table: {
        widths: Array(10).fill('*'),
        body: gridRows,
      },
      layout: {
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
      margin: [0, 0, 0, 8],
    });
  }

  // Detailed Solution & Topic Table
  const solutionBody: TableCell[][] = [
    [
      { text: 'No', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'center' },
      { text: 'Branş / Konu', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0F172A' },
      { text: 'Cevap', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0F172A', alignment: 'center' },
      { text: 'Çözüm / Açıklama Notu', bold: true, fontSize: 8, color: '#FFFFFF', fillColor: '#0F172A' },
    ],
    ...[...params.questions]
      .sort((a, b) => a.question_order - b.question_order)
      .map((q, idx): TableCell[] => {
        const fill = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
        return [
          { text: String(q.question_order), fontSize: 8, alignment: 'center', bold: true, fillColor: fill },
          {
            text: `${q.subject}${q.topic && q.topic !== q.subject ? ` · ${q.topic}` : ''}`,
            fontSize: 8,
            color: '#334155',
            fillColor: fill,
          },
          {
            text: q.correct_option || '—',
            fontSize: 8.5,
            alignment: 'center',
            bold: true,
            color: '#047857',
            fillColor: fill,
          },
          {
            text: q.explanation || 'Açıklama notu girilmedi.',
            fontSize: 7.8,
            color: '#475569',
            fillColor: fill,
          },
        ];
      }),
  ];

  content.push({
    text: 'SORU BAZLI KONU VE ÇÖZÜM TABLOSU',
    fontSize: 10,
    bold: true,
    color: '#0F172A',
    margin: [0, 12, 0, 6],
  });
  content.push({
    table: {
      headerRows: 1,
      widths: [28, 120, 38, '*'],
      body: solutionBody,
    },
    layout: {
      hLineColor: () => '#E2E8F0',
      vLineColor: () => '#E2E8F0',
    },
  });

  return {
    pageSize: 'A4',
    pageMargins: [34, 34, 34, 40],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 8.5,
      color: '#0F172A',
    },
    footer: (currentPage, pageCount) => ({
      margin: [34, 10, 34, 0],
      columns: [
        {
          text: 'MAHFAZA.CO YÖNETİCİ NÜSHASI · Adaylarla sınav öncesi paylaşılmaz.',
          fontSize: 7.5,
          color: '#DC2626',
        },
        {
          text: `Sayfa ${currentPage} / ${pageCount}`,
          fontSize: 7.5,
          bold: true,
          color: '#475569',
          alignment: 'right',
        },
      ],
    }),
    content,
  };
}

/**
 * Fetches an external/signed image URL and converts it to a PNG/JPEG data URL
 * so pdfmake can embed diagrams reliably offline without CORS taint issues.
 */
export async function fetchImageUrlAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve(null);
      reader.onload = () => {
        const res = String(reader.result || '');
        resolve(res.startsWith('data:image/') ? res : null);
      };
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function buildSafeFileSlug(title: string): string {
  return String(title || 'mahfaza_kitapcik')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function downloadMahfazaStudentBookletPdf(params: BrandedBookletPdfParams): void {
  const pm = getPdfMake();
  const docDef = buildStudentExamBookletDocDefinition(params);
  const slug = buildSafeFileSlug(params.examTitle);
  pm.createPdf(docDef).download(`Mahfaza_${slug}_${params.examTrack}_Ogrenci_Kitapcigi.pdf`);
}

export function downloadMahfazaAdminAnswerKeyPdf(params: BrandedBookletPdfParams): void {
  const pm = getPdfMake();
  const docDef = buildAdminAnswerKeyBookletDocDefinition(params);
  const slug = buildSafeFileSlug(params.examTitle);
  pm.createPdf(docDef).download(`Mahfaza_${slug}_${params.examTrack}_Yonetici_Cevap_Anahtari.pdf`);
}
