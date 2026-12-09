import type { TDocumentDefinitions, Content, TableCell } from 'pdfmake/interfaces';
import * as pdfMakeModule from 'pdfmake/build/pdfmake';
import * as pdfFontsModule from 'pdfmake/build/vfs_fonts';
import {
  BranchTeacherEvaluation,
  CoachProfile,
  CoachStudentEvaluation,
  ExamResult,
  ParentMeeting,
  PomodoroSession,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
} from '../types';
import {
  BRANCH_EVALUATION_CRITERIA_META,
  BranchTeacherBlueprintItem,
  EXAM_CONFIGS,
  getBranchTeacherBlueprint,
  getExamProfileSummaryLabel,
  RATING_SCALE_LABELS,
  resolveEffectiveBranchBlueprint,
} from '../config/exams';
import type {
  DraftWeeklyPlanItem,
  ExamXrayResult,
  ParentBulletinDrafts,
} from './aiAssistantService';

export type MahfazaPdfReportType =
  | '360_profile'
  | 'academic_report'
  | 'meetings_bundle'
  | 'parent_report'
  | 'branch_teacher_form'
  | 'exam_analysis'
  | 'study_logs'
  | 'parent_meeting'
  | 'development_tracking'
  | 'ai_weekly_plan'
  | 'ai_exam_xray'
  | 'ai_parent_bulletin'
  | 'portfolio_exam_analysis'
  | 'portfolio_meetings_bundle';

export interface PdfGenerationInput {
  student: StudentProfile;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions?: PomodoroSession[];
  branchEvaluations: BranchTeacherEvaluation[];
  customBranches?: BranchTeacherBlueprintItem[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  parentMeetings: ParentMeeting[];
  includeParentMeetingsInReport?: boolean;
  excludeParentMeetings?: boolean;
  selectedExamId?: string | null;
  selectedMeetingId?: string | null;
  selectedBranchId?: string | null;
  blankBranchForm?: boolean;
  dateRange?: { startDate?: string; endDate?: string };
  aiWeeklyPlan?: {
    startDate: string;
    endDate?: string;
    planDurationDays?: number;
    dailyHours: number;
    dailyQuestionTarget: number;
    goalSummary?: string;
    analysisSummary?: string;
    summary: string;
    selectedDeficits?: Array<{
      subject: string;
      topic: string;
      subtopic?: string;
      source: string;
      severity: number;
    }>;
    repetitionAndMockPlan?: string;
    coachGeneralAssessment?: string;
    qualityScoreLabel?: string;
    breakNote?: string;
    items: DraftWeeklyPlanItem[];
  };
  aiExamXray?: ExamXrayResult & {
    coachNotes?: string;
  };
  aiParentBulletin?: {
    activeToneTitle: string;
    editedContent: string;
    drafts?: ParentBulletinDrafts;
  };
  portfolioFilterSummary?: string;
  portfolioEntries?: Array<{
    student: Partial<StudentProfile> & { id: string; full_name: string };
    exams?: ExamResult[];
    parentMeetings?: ParentMeeting[];
    branchEvaluations?: BranchTeacherEvaluation[];
  }>;
}

type PdfMakeInstance = {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  vfs?: Record<string, string>;
  createPdf: (docDefinition: TDocumentDefinitions) => {
    download: (defaultFileName?: string, cb?: () => void) => void;
    getBuffer: () => Promise<Uint8Array>;
    getBlob: () => Promise<Blob>;
  };
};

let vfsInitialized = false;

function getPdfMake(): PdfMakeInstance {
  const pmAny = ((pdfMakeModule as unknown as { default?: PdfMakeInstance }).default ||
    pdfMakeModule) as unknown as PdfMakeInstance;
  const vfsObj = ((pdfFontsModule as unknown as { default?: Record<string, string> }).default ||
    pdfFontsModule) as unknown as Record<string, string>;

  if (!vfsInitialized && vfsObj && Object.keys(vfsObj).length > 0) {
    if (typeof pmAny.addVirtualFileSystem === 'function') {
      pmAny.addVirtualFileSystem(vfsObj);
    } else {
      pmAny.vfs = vfsObj;
    }
    vfsInitialized = true;
  }
  return pmAny;
}

const COLORS = {
  navy: '#172B3A',
  slate: '#334155',
  blue: '#0F766E',
  blueSoft: '#F0FDFA',
  turquoise: '#0F766E',
  amber: '#D97706',
  bgLight: '#F8FAFC',
  border: '#E2E8F0',
  text: '#172B3A',
  muted: '#64748B',
  success: '#047857',
  danger: '#B91C1C',
};

function sanitizeText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

function getInitials(name: string): string {
  const parts = sanitizeText(name).split(' ').filter(Boolean);
  if (parts.length === 0) return 'Ö';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('tr-TR');
}

function createInitialsAvatarPng(name: string, size = 160): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const half = size / 2;
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#2563EB');
    grad.addColorStop(1, '#0F172A');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half - 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0D9488';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${Math.round(size * 0.36)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(name), half, half + 3);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function createMahfazaBadgeSvg(): string {
  return `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="24" height="24" rx="5" fill="#172B3A"/>
    <path d="M5.5 18V6.5H8.2L12 12.6L15.8 6.5H18.5V18H15.9V10.7L12.7 15.8H11.3L8.1 10.7V18H5.5Z" fill="#FFFFFF"/>
    <rect x="17" y="16" width="3.5" height="3.5" rx="1" fill="#0F766E"/>
  </svg>`;
}

function createInitialsAvatarSvg(name: string, size = 36): string {
  const initials = getInitials(name);
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="#1E40AF"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="none" stroke="#0D9488" stroke-width="2"/>
    <text x="${size / 2}" y="${size / 2 + size * 0.12}" font-family="sans-serif" font-weight="bold" font-size="${Math.round(size * 0.42)}" fill="#FFFFFF" text-anchor="middle" dominant-baseline="middle">${initials}</text>
  </svg>`;
}

function createMahfazaOfficialLogoSvg(width = 110, height = 24): string {
  return `<svg width="${width}" height="${height}" viewBox="0 0 240 56" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="6" width="44" height="44" rx="10" fill="#2563EB"/>
    <text x="22" y="38" font-family="sans-serif" font-weight="bold" font-size="28" fill="#FFFFFF" text-anchor="middle">M</text>
    <text x="56" y="33" font-family="sans-serif" font-weight="bold" font-size="22" fill="#0F172A">MAHFAZA<tspan fill="#0D9488">.CO</tspan></text>
    <text x="56" y="49" font-family="sans-serif" font-weight="bold" font-size="10" fill="#64748B">AKADEMİK KOÇLUK 360°</text>
  </svg>`;
}

function formatMeetingParticipantLabel(pm?: ParentMeeting | null): string {
  if (!pm) return 'Veli / Koç';
  const name = sanitizeText(pm.parent_name);
  const rel = sanitizeText(pm.parent_relation);
  if (name && rel) return `${name} (${rel})`;
  if (name) return name;
  if (rel) return rel;
  return 'Görüşme Kaydı';
}

function createMahfazaLogoPng(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 56;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#2563EB';
    ctx.beginPath();
    ctx.roundRect(0, 6, 44, 44, 10);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', 22, 29);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('MAHFAZA', 56, 26);

    ctx.fillStyle = '#0D9488';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('.CO', 162, 26);

    ctx.fillStyle = '#64748B';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('AKADEMİK KOÇLUK 360°', 56, 44);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function resolveImageDataUrl(src: string | undefined, fallbackName: string): Promise<string | null> {
  if (!src) return createInitialsAvatarPng(fallbackName);
  if (src.startsWith('data:image/png') || src.startsWith('data:image/jpeg')) {
    return src;
  }
  if (typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timeout = setTimeout(() => resolve(createInitialsAvatarPng(fallbackName)), 2200);
      img.onload = () => {
        clearTimeout(timeout);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 160;
          canvas.height = 160;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(createInitialsAvatarPng(fallbackName));
            return;
          }
          ctx.beginPath();
          ctx.arc(80, 80, 77, 0, Math.PI * 2);
          ctx.clip();
          const ratio = Math.max(160 / img.width, 160 / img.height);
          const w = img.width * ratio;
          const h = img.height * ratio;
          ctx.drawImage(img, (160 - w) / 2, (160 - h) / 2, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(createInitialsAvatarPng(fallbackName));
        }
      };
      img.onerror = () => {
        clearTimeout(timeout);
        resolve(createInitialsAvatarPng(fallbackName));
      };
      img.src = src;
    } catch {
      resolve(createInitialsAvatarPng(fallbackName));
    }
  });
}

function renderNetProgressionChartPng(exams: ExamResult[]): string | null {
  if (typeof document === 'undefined' || exams.length === 0) return null;
  try {
    const sorted = [...exams].sort((a, b) => a.date.localeCompare(b.date)).slice(-10);
    const canvas = document.createElement('canvas');
    canvas.width = 880;
    canvas.height = 260;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

    const padX = 64;
    const padY = 38;
    const usableW = canvas.width - padX * 2;
    const usableH = canvas.height - padY * 2;
    const maxVal = Math.max(40, ...sorted.map((e) => Math.max(e.total_net, e.target_net || 0)));

    ctx.font = '12px sans-serif';
    for (let i = 1; i <= 4; i++) {
      const ratio = i / 4;
      const y = padY + usableH * (1 - ratio);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(canvas.width - padX, y);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'right';
      ctx.fillText(String(Math.round(maxVal * ratio)), padX - 10, y + 4);
    }

    const pts = sorted.map((ex, i) => {
      const x = sorted.length === 1 ? canvas.width / 2 : padX + (i / (sorted.length - 1)) * usableW;
      const y = padY + usableH - (ex.total_net / maxVal) * usableH;
      const ty = padY + usableH - ((ex.target_net || 0) / maxVal) * usableH;
      return { ex, x, y, ty };
    });

    if (pts.length > 1) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.ty) : ctx.lineTo(p.x, p.ty)));
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }

    pts.forEach((p) => {
      ctx.fillStyle = '#2563EB';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${p.ex.total_net}`, p.x, p.y - 12);

      ctx.fillStyle = '#64748B';
      ctx.font = '11px sans-serif';
      ctx.fillText(p.ex.date, p.x, canvas.height - 12);
    });

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function buildSectionHeading(title: string, badge?: string, pageBreak?: 'before'): Content {
  return {
    margin: [0, 11, 0, 5],
    ...(pageBreak ? { pageBreak } : {}),
    table: {
      widths: ['*', 'auto'],
      body: [
        [
          {
            text: title,
            fontSize: 10.5,
            bold: true,
            color: COLORS.navy,
            fillColor: COLORS.blueSoft,
            margin: [8, 5, 8, 5],
          },
          {
            text: badge || '',
            fontSize: 8.5,
            bold: true,
            color: COLORS.blue,
            fillColor: COLORS.blueSoft,
            margin: [4, 6, 8, 5],
            alignment: 'right',
          },
        ],
      ],
    },
    layout: {
      hLineWidth: (i) => (i === 0 || i === 1 ? 0.6 : 0),
      vLineWidth: () => 0,
      hLineColor: () => '#BFDBFE',
    },
    unbreakable: true,
  };
}

function buildStudentIdentityCard(
  student: StudentProfile,
  coachName: string,
  avatarPng: string | null
): Content {
  const leftMeta = [
    [
      { text: 'Öğrenci Adı Soyadı:', bold: true, color: COLORS.muted, fontSize: 8.5 },
      { text: student.full_name, bold: true, color: COLORS.navy, fontSize: 9.5 },
      { text: 'Öğrenci No / ID:', bold: true, color: COLORS.muted, fontSize: 8.5 },
      { text: student.student_number || student.id, color: COLORS.text, fontSize: 8.5 },
    ],
    [
      { text: 'Sınav Türü / Alan:', bold: true, color: COLORS.muted, fontSize: 8.5 },
      {
        text: `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}${
          student.grade_level ? ` (${student.grade_level})` : ''
        }`,
        color: COLORS.text,
        fontSize: 8.5,
      },
      { text: 'E-posta / Kullanıcı:', bold: true, color: COLORS.muted, fontSize: 8.5 },
      { text: `${student.email} (@${student.username})`, color: COLORS.text, fontSize: 8.5 },
    ],
    [
      { text: 'Hedef Kurum / Bölüm:', bold: true, color: COLORS.muted, fontSize: 8.5 },
      {
        text: student.target_university
          ? `${student.target_university}${
              student.target_department ? ` — ${student.target_department}` : ''
            }`
          : 'Henüz belirtilmedi',
        color: COLORS.text,
        fontSize: 8.5,
      },
      { text: 'Sorumlu Koç / Lig:', bold: true, color: COLORS.muted, fontSize: 8.5 },
      { text: `${coachName} · ${student.league} Lig (${student.xp} XP)`, color: COLORS.text, fontSize: 8.5 },
    ],
  ];

  const cols: import('pdfmake/interfaces').Column[] = [];
  if (avatarPng) {
    cols.push({
      image: avatarPng,
      width: 56,
      height: 56,
      margin: [0, 2, 10, 0],
    });
  }
  cols.push({
    width: '*',
    table: {
      widths: [95, '*', 88, '*'],
      body: leftMeta,
    },
    layout: {
      hLineWidth: () => 0.4,
      vLineWidth: () => 0,
      hLineColor: () => '#E2E8F0',
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
  });

  return {
    margin: [0, 0, 0, 8],
    table: {
      widths: ['*'],
      body: [
        [
          {
            columns: cols,
            fillColor: COLORS.bgLight,
            margin: [10, 8, 10, 8],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.8,
      vLineWidth: () => 0.8,
      hLineColor: () => COLORS.border,
      vLineColor: () => COLORS.border,
    },
    unbreakable: true,
  };
}

function buildMasterCoverContent(
  student: StudentProfile,
  coachProfile: CoachProfile,
  logoPng: string | null,
  avatarPng: string | null,
  generatedDate: string,
  periodLabel: string
): Content[] {
  const coverStack: Content[] = [
    {
      margin: [0, 20, 0, 14],
      columns: [
        logoPng
          ? { image: logoPng, width: 145 }
          : { text: 'MAHFAZA.CO', bold: true, fontSize: 16, color: COLORS.navy },
        {
          text: 'RESMİ 360° ÖĞRENCİ GELİŞİM DOSYASI',
          fontSize: 9,
          bold: true,
          color: COLORS.blue,
          alignment: 'right',
          margin: [0, 10, 0, 0],
        },
      ],
    },
    {
      canvas: [
        {
          type: 'line',
          x1: 0,
          y1: 0,
          x2: 531,
          y2: 0,
          lineWidth: 1.5,
          lineColor: COLORS.blue,
        },
      ],
      margin: [0, 0, 0, 28],
    },
    {
      table: {
        widths: ['*'],
        body: [
          [
            {
              fillColor: COLORS.bgLight,
              margin: [20, 22, 20, 22],
              stack: [
                ...(avatarPng
                  ? [
                      {
                        image: avatarPng,
                        width: 92,
                        height: 92,
                        alignment: 'center' as const,
                        margin: [0, 0, 0, 14] as [number, number, number, number],
                      },
                    ]
                  : []),
                {
                  text: student.full_name,
                  fontSize: 20,
                  bold: true,
                  color: COLORS.navy,
                  alignment: 'center',
                },
                {
                  text: getExamProfileSummaryLabel(student.exam_type, student.ayt_field),
                  fontSize: 11,
                  bold: true,
                  color: COLORS.blue,
                  alignment: 'center',
                  margin: [0, 4, 0, 14],
                },
                {
                  table: {
                    widths: [145, '*'],
                    dontBreakRows: true,
                    body: [
                      [
                        { text: 'Öğrenci No / Kullanıcı', bold: true, color: COLORS.muted, fontSize: 9 },
                        { text: `${student.student_number || student.id} · @${student.username}`, fontSize: 9, color: COLORS.navy },
                      ],
                      [
                        { text: 'Hedef Üniversite / Kurum', bold: true, color: COLORS.muted, fontSize: 9 },
                        { text: student.target_university || 'Henüz belirtilmedi', fontSize: 9, color: COLORS.navy },
                      ],
                      [
                        { text: 'Hedef Bölüm / Puan', bold: true, color: COLORS.muted, fontSize: 9 },
                        {
                          text: `${student.target_department || 'Belirtilmedi'}${
                            student.target_score ? ` (Hedef: ${student.target_score})` : ''
                          }`,
                          fontSize: 9,
                          color: COLORS.navy,
                        },
                      ],
                      [
                        { text: 'Sorumlu Akademik Koç', bold: true, color: COLORS.muted, fontSize: 9 },
                        { text: `${coachProfile.full_name} — ${coachProfile.title}`, fontSize: 9, color: COLORS.navy },
                      ],
                      [
                        { text: 'Rapor Dönemi', bold: true, color: COLORS.muted, fontSize: 9 },
                        { text: periodLabel, fontSize: 9, color: COLORS.navy },
                      ],
                      [
                        { text: 'Oluşturulma Tarihi', bold: true, color: COLORS.muted, fontSize: 9 },
                        { text: generatedDate, fontSize: 9, color: COLORS.navy },
                      ],
                    ],
                  },
                  layout: {
                    hLineWidth: () => 0.5,
                    vLineWidth: () => 0,
                    hLineColor: () => '#E2E8F0',
                    paddingTop: () => 5,
                    paddingBottom: () => 5,
                  },
                },
              ],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 1,
        vLineWidth: () => 1,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
      },
    },
    {
      margin: [0, 24, 0, 0],
      text: 'Bu birleşik rapor; öğrencinin akademik performansı, deneme sınavı analizleri, branş gelişimi, çalışma kayıtları, soru çözüm istatistikleri, görev disiplini, kanıt özetleri, veli ve branş öğretmeni görüşmeleri ile koç değerlendirmelerini tek resmi belgede toplar. Koçun gizli özel notları rapora dahil edilmez.',
      fontSize: 8.5,
      color: COLORS.muted,
      lineHeight: 1.45,
      alignment: 'center',
      pageBreak: 'after',
    },
  ];

  return coverStack;
}

function buildSignatureBlock(leftLabel: string, rightLabel: string, thirdLabel?: string): Content {
  const widths = thirdLabel ? ['*', '*', '*'] : ['*', '*'];
  const row: TableCell[] = [
    {
      stack: [
        { text: leftLabel, bold: true, fontSize: 8.5, color: COLORS.navy },
        { text: 'Ad Soyad / Tarih / İmza', fontSize: 7.5, color: COLORS.muted, margin: [0, 2, 0, 22] },
        { text: '..................................................', fontSize: 8, color: COLORS.muted },
      ],
      margin: [8, 8, 8, 8],
    },
    {
      stack: [
        { text: rightLabel, bold: true, fontSize: 8.5, color: COLORS.navy },
        { text: 'Ad Soyad / Tarih / İmza', fontSize: 7.5, color: COLORS.muted, margin: [0, 2, 0, 22] },
        { text: '..................................................', fontSize: 8, color: COLORS.muted },
      ],
      margin: [8, 8, 8, 8],
    },
  ];

  if (thirdLabel) {
    row.push({
      stack: [
        { text: thirdLabel, bold: true, fontSize: 8.5, color: COLORS.navy },
        { text: 'Ad Soyad / Tarih / İmza', fontSize: 7.5, color: COLORS.muted, margin: [0, 2, 0, 22] },
        { text: '..................................................', fontSize: 8, color: COLORS.muted },
      ],
      margin: [8, 8, 8, 8],
    });
  }

  return {
    margin: [0, 12, 0, 0],
    table: {
      widths,
      dontBreakRows: true,
      body: [row],
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => COLORS.border,
      vLineColor: () => COLORS.border,
    },
    unbreakable: true,
  };
}

function buildMasterSignatureAndApprovalBlock(
  coachName: string,
  _studentName: string
): Content {
  return {
    margin: [0, 12, 0, 0],
    unbreakable: true,
    stack: [
      {
        table: {
          widths: ['*'],
          dontBreakRows: true,
          body: [
            [
              {
                stack: [
                  {
                    text: 'Genel Değerlendirme ve Ortak Onay Notu Alanı',
                    bold: true,
                    fontSize: 8.5,
                    color: COLORS.navy,
                  },
                  {
                    text: '........................................................................................................................................................................\n........................................................................................................................................................................',
                    fontSize: 8,
                    color: COLORS.muted,
                    margin: [0, 8, 0, 2],
                  },
                ],
                fillColor: COLORS.bgLight,
                margin: [8, 8, 8, 8],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      },
      buildSignatureBlock(
        `Koç İmza Alanı (${coachName})`,
        'Veli İmza Alanı',
        'Branş Öğretmeni İmza Alanı'
      ),
    ],
  };
}

function filterByDate<T extends { date: string }>(
  items: T[],
  range?: { startDate?: string; endDate?: string }
): T[] {
  if (!range?.startDate && !range?.endDate) return items;
  return items.filter((item) => {
    if (range.startDate && item.date < range.startDate) return false;
    if (range.endDate && item.date > range.endDate) return false;
    return true;
  });
}

function getExamSourceLabel(ex: ExamResult): string {
  if (ex.created_by_role === 'coach') {
    return ex.created_by_name
      ? `Koç (${ex.created_by_name})`
      : 'Koç girişi';
  }
  if (ex.created_by_role === 'student') {
    return 'Öğrenci girişi';
  }
  return 'Kaynak doğrulanamadı';
}

const PDF_REPORT_FILENAME_LABELS: Record<MahfazaPdfReportType, string> = {
  '360_profile': '360_Gelisim_Raporu',
  academic_report: 'Akademik_Gelisim_Raporu',
  meetings_bundle: 'Gorusme_Raporu',
  parent_report: 'Veli_Bilgilendirme_Raporu',
  branch_teacher_form: 'Brans_Degerlendirme_Formu',
  exam_analysis: 'Deneme_Analiz_Raporu',
  study_logs: 'Calisma_Kayitlari_Raporu',
  parent_meeting: 'Veli_Brans_Gorusme_Formu',
  development_tracking: 'Gelisim_Takip_Formu',
  ai_weekly_plan: 'Haftalik_Calisma_Programi',
  ai_exam_xray: 'Deneme_Rontgeni_Analizi',
  ai_parent_bulletin: 'Veli_Bulteni',
  portfolio_exam_analysis: 'Portfoy_Deneme_Analizi',
  portfolio_meetings_bundle: 'Portfoy_Veli_Brans_Gorusmeleri',
};

function sanitizeFileToken(raw: string): string {
  return raw
    .replace(/[ç]/g, 'c')
    .replace(/[Ç]/g, 'C')
    .replace(/[ğ]/g, 'g')
    .replace(/[Ğ]/g, 'G')
    .replace(/[ı]/g, 'i')
    .replace(/[İ]/g, 'I')
    .replace(/[ö]/g, 'o')
    .replace(/[Ö]/g, 'O')
    .replace(/[ş]/g, 's')
    .replace(/[Ş]/g, 'S')
    .replace(/[ü]/g, 'u')
    .replace(/[Ü]/g, 'U')
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('_');
}

export function buildCleanPdfFileName(
  studentFullName: string,
  reportType: MahfazaPdfReportType,
  dateIso?: string
): string {
  const cleanName = sanitizeFileToken(studentFullName || '') || 'Ogrenci';
  const typeLabel = PDF_REPORT_FILENAME_LABELS[reportType] || 'Akademik_Rapor';
  const cleanDate =
    dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
      ? dateIso
      : new Date().toISOString().split('T')[0];
  return `${cleanName}_${typeLabel}_${cleanDate}.pdf`;
}

export async function buildPdfDocumentDefinition(
  reportType: MahfazaPdfReportType,
  input: PdfGenerationInput
): Promise<{ docDefinition: TDocumentDefinitions; fileName: string; title: string }> {
  const { student, coachProfile } = input;
  const generatedDate = new Date().toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const logoPng = createMahfazaLogoPng();
  const avatarPng = await resolveImageDataUrl(student.avatar_url, student.full_name);

  const exams = filterByDate(input.exams, input.dateRange).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const studyLogs = filterByDate(input.studyLogs, input.dateRange).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const tasks = input.tasks.filter((t) => t.status !== 'İptal edildi');
  const completedTasks = tasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  );
  const pomodoroSessions = input.pomodoroSessions || [];
  const completedPomodoros = pomodoroSessions.filter((p) => p.completed);
  const chartPng = renderNetProgressionChartPng(exams);
  const periodLabel =
    input.dateRange?.startDate || input.dateRange?.endDate
      ? `${input.dateRange?.startDate || 'Başlangıç'} – ${input.dateRange?.endDate || 'Bugün'}`
      : 'Tüm Güncel Dönem';

  const reportTitles: Record<MahfazaPdfReportType, string> = {
    '360_profile': 'TÜM ÖĞRENCİ 360° GELİŞİM RAPORU (BİRLEŞİK DOSYA)',
    academic_report: 'AKADEMİK GELİŞİM RAPORU',
    meetings_bundle: 'VELİ VE BRANŞ ÖĞRETMENİ GÖRÜŞME RAPORU',
    parent_report: 'VELİ BİLGİLENDİRME RAPORU',
    branch_teacher_form: input.blankBranchForm
      ? 'BRANŞ ÖĞRETMENİ DEĞERLENDİRME FORMU (BOŞ / EL İLE DOLDURULABİLİR)'
      : 'BRANŞ ÖĞRETMENİ DEĞERLENDİRME FORMU',
    exam_analysis: 'DENEME ANALİZ RAPORU',
    study_logs: 'ÇALIŞMA KAYITLARI RAPORU',
    parent_meeting: 'VELİ VE BRANŞ ÖĞRETMENLERİ GÖRÜŞME FORMU',
    development_tracking: 'ÖĞRENCİ GELİŞİM TAKİP FORMU',
    ai_weekly_plan: 'KİŞİSELLEŞTİRİLMİŞ HAFTALIK ÇALIŞMA PROGRAMI',
    ai_exam_xray: 'NET AVCISI & DENEME RÖNTGENİ ANALİZ RAPORU',
    ai_parent_bulletin: 'VELİ BİLGİLENDİRME VE GELİŞİM BÜLTENİ',
    portfolio_exam_analysis: 'PORTFÖY GENELİ DENEME ANALİZİ RAPORU',
    portfolio_meetings_bundle: 'PORTFÖY GENELİ VELİ VE BRANŞ GÖRÜŞME RAPORU',
  };

  const fileNames: Record<MahfazaPdfReportType, string> = {
    '360_profile': buildCleanPdfFileName(student.full_name, '360_profile'),
    academic_report: buildCleanPdfFileName(student.full_name, 'academic_report'),
    meetings_bundle: buildCleanPdfFileName(student.full_name, 'meetings_bundle'),
    parent_report: buildCleanPdfFileName(student.full_name, 'parent_report'),
    branch_teacher_form: input.blankBranchForm
      ? `${student.exam_type}_Brans_Degerlendirme_Bos_Form_${new Date().toISOString().split('T')[0]}.pdf`
      : buildCleanPdfFileName(student.full_name, 'branch_teacher_form'),
    exam_analysis: buildCleanPdfFileName(student.full_name, 'exam_analysis'),
    study_logs: buildCleanPdfFileName(student.full_name, 'study_logs'),
    parent_meeting: buildCleanPdfFileName(student.full_name, 'parent_meeting'),
    development_tracking: buildCleanPdfFileName(student.full_name, 'development_tracking'),
    ai_weekly_plan: buildCleanPdfFileName(
      student.full_name,
      'ai_weekly_plan',
      input.aiWeeklyPlan?.startDate
    ),
    ai_exam_xray: buildCleanPdfFileName(student.full_name, 'ai_exam_xray'),
    ai_parent_bulletin: buildCleanPdfFileName(student.full_name, 'ai_parent_bulletin'),
    portfolio_exam_analysis: `Tum_Portfoy_Deneme_Analizi_${new Date().toISOString().split('T')[0]}.pdf`,
    portfolio_meetings_bundle: `Tum_Portfoy_Gorusme_Raporu_${new Date().toISOString().split('T')[0]}.pdf`,
  };

  const title = reportTitles[reportType];
  const content: Content[] = [];

  const totalStudyMins = studyLogs.reduce((a, b) => a + b.duration_minutes, 0);
  const totalQuestions = studyLogs.reduce((a, b) => a + b.solved_questions, 0);
  const totalCorrect = studyLogs.reduce((a, b) => a + (b.correct_count || 0), 0);
  const totalWrong = studyLogs.reduce((a, b) => a + (b.wrong_count || 0), 0);
  const totalEmpty = studyLogs.reduce((a, b) => a + (b.empty_count || 0), 0);
  const hasDyb = studyLogs.some(
    (l) => typeof l.correct_count === 'number' || typeof l.wrong_count === 'number'
  );
  const activeStudyDays = new Set(studyLogs.map((l) => l.date)).size;
  const approvedStudyLogs = studyLogs.filter((l) => l.review_status === 'Onaylandı').length;
  const taskCompletionPct =
    tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : null;
  const latestExam = exams[exams.length - 1] || null;
  const avgNet =
    exams.length > 0
      ? (exams.reduce((a, e) => a + e.total_net, 0) / exams.length).toFixed(2)
      : null;
  const approvedProofs = input.proofs.filter((p) => p.status === 'Onaylandı').length;
  const pendingProofs = input.proofs.filter((p) => p.status === 'İnceleniyor').length;
  const revisionProofs = input.proofs.filter((p) => p.status === 'Revizyon').length;

  // Cover for Unified Master Report ('360_profile')
  if (reportType === '360_profile') {
    content.push(
      ...buildMasterCoverContent(
        student,
        coachProfile,
        logoPng,
        avatarPng,
        generatedDate,
        periodLabel
      )
    );
  }

  // Identity Card on first/main body page (ai_weekly_plan, parent_meeting & portfolio reports use tailored strips)
  if (
    reportType !== 'ai_weekly_plan' &&
    reportType !== 'parent_meeting' &&
    reportType !== 'portfolio_exam_analysis' &&
    reportType !== 'portfolio_meetings_bundle'
  ) {
    content.push(buildStudentIdentityCard(student, coachProfile.full_name, avatarPng));
  }

  // REPORT BUILDERS
  if (
    reportType === '360_profile' ||
    reportType === 'academic_report' ||
    reportType === 'parent_report'
  ) {
    const isMasterBundle = reportType === '360_profile';
    const isParentReport = reportType === 'parent_report';
    const includeParentMeetingsSection =
      !input.excludeParentMeetings &&
      (isMasterBundle || (isParentReport && Boolean(input.includeParentMeetingsInReport)));

    // 3. Akademik Genel Değerlendirme
    content.push(
      buildSectionHeading(
        isMasterBundle ? '3. Akademik Genel Değerlendirme Özeti' : '1. Akademik Genel Değerlendirme Özeti',
        getExamProfileSummaryLabel(student.exam_type, student.ayt_field)
      )
    );

    const summaryRows: TableCell[][] = [
      [
        { text: 'Gelişim Boyutu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8.5 },
        { text: 'Gerçek Veri / Güncel Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8.5 },
      ],
      [
        'Akademik Başarı & Son Deneme',
        latestExam
          ? `${latestExam.total_net} Net (${latestExam.exam_name} · ${latestExam.date})`
          : 'Henüz değerlendirilmedi (deneme kaydı yok)',
      ],
      [
        'Deneme Ortalaması',
        avgNet ? `${exams.length} deneme · Ortalama ${avgNet} Net` : 'Henüz değerlendirilmedi',
      ],
      [
        'Çalışma Disiplini ve Seri Bilgisi',
        `${student.streak_days} gün kesintisiz seri · ${activeStudyDays} aktif çalışma günü · ${approvedStudyLogs}/${studyLogs.length} onaylı kayıt`,
      ],
      [
        'Soru Çözüm İstatistikleri',
        totalQuestions > 0
          ? `${totalQuestions} soru${hasDyb ? ` (${totalCorrect}D / ${totalWrong}Y / ${totalEmpty}B)` : ''}`
          : 'Henüz değerlendirilmedi',
      ],
      [
        'Görev Tamamlama Durumu',
        taskCompletionPct !== null
          ? `%${taskCompletionPct} (${completedTasks.length} / ${tasks.length} aktif görev)`
          : 'Henüz görev atanmadı',
      ],
      [
        'Çalışma Kanıtları Özeti',
        input.proofs.length > 0
          ? `${input.proofs.length} kanıt (${approvedProofs} onaylı · ${pendingProofs} incelemede · ${revisionProofs} revizyon)`
          : 'Henüz kanıt yüklenmedi',
      ],
      [
        'Odak Odası / Zaman Yönetimi',
        completedPomodoros.length > 0
          ? `${completedPomodoros.length} oturum · ${completedPomodoros.reduce((a, p) => a + p.actual_minutes, 0)} dk`
          : 'Henüz odak oturumu kaydedilmedi',
      ],
      [
        'Hedef ve Gelişim Takibi',
        `${student.target_university || 'Hedef belirtilmedi'}${
          student.target_department ? ` (${student.target_department})` : ''
        } · Hedef Puan: ${student.target_score || '—'}`,
      ],
      [
        'Koç Akademik Değerlendirmesi',
        input.coachEvaluation?.visible_summary || 'Henüz değerlendirilmedi',
      ],
      [
        'Branş Öğretmeni Görüşmeleri',
        input.branchEvaluations.length > 0
          ? `${input.branchEvaluations.length} branş değerlendirmesi kayıtlı`
          : 'Henüz değerlendirilmedi',
      ],
    ];

    if (includeParentMeetingsSection) {
      summaryRows.push([
        'Veli Görüşme Geçmişi',
        input.parentMeetings.length > 0
          ? `${input.parentMeetings.length} görüşme kaydı (Son: ${input.parentMeetings[0].meeting_date} · ${input.parentMeetings[0].status})`
          : 'Henüz veli görüşme kaydı bulunmuyor',
      ]);
    }

    content.push({
      table: {
        widths: [175, '*'],
        headerRows: 1,
        dontBreakRows: true,
        body: summaryRows.map((r, idx) =>
          idx === 0
            ? r
            : r.map((cell) => ({
                text: String(cell),
                fontSize: 8.5,
                margin: [6, 4, 6, 4],
              }))
        ),
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
      },
    });

    // 4. Branş Bazlı Performans
    content.push(
      buildSectionHeading(
        isMasterBundle ? '4. Branş Bazlı Çalışma ve Soru Performansı' : '2. Branş Bazlı Performans'
      )
    );
    if (studyLogs.length === 0) {
      content.push({
        text: 'Henüz değerlendirilmedi — çalışma kaydı bulunmuyor.',
        fontSize: 8.5,
        color: COLORS.muted,
        italics: true,
      });
    } else {
      const subMap = new Map<string, { mins: number; qs: number; count: number; effSum: number }>();
      studyLogs.forEach((l) => {
        const cur = subMap.get(l.subject) || { mins: 0, qs: 0, count: 0, effSum: 0 };
        subMap.set(l.subject, {
          mins: cur.mins + l.duration_minutes,
          qs: cur.qs + l.solved_questions,
          count: cur.count + 1,
          effSum: cur.effSum + l.efficiency,
        });
      });

      const subRows: TableCell[][] = [
        [
          { text: 'Ders / Branş', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Kayıt', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
          { text: 'Toplam Süre', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
          { text: 'Çözülen Soru', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
          { text: 'Ort. Verim', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
        ],
        ...Array.from(subMap.entries()).map(([subj, v]) => [
          { text: subj, bold: true, fontSize: 8 },
          { text: String(v.count), fontSize: 8, alignment: 'right' as const },
          { text: `${v.mins} dk`, fontSize: 8, alignment: 'right' as const },
          { text: `${v.qs} soru`, fontSize: 8, alignment: 'right' as const },
          { text: `${(v.effSum / v.count).toFixed(1)} / 5`, fontSize: 8, alignment: 'right' as const },
        ]),
      ];

      content.push({
        table: {
          widths: ['*', 48, 82, 82, 68],
          headerRows: 1,
          dontBreakRows: true,
          body: subRows,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    }

    // 5. Deneme Sonuçları ve Gelişim Grafiği
    content.push(
      buildSectionHeading(
        isMasterBundle ? '5. Deneme Sonuçları ve Net Gelişim Grafiği' : '3. Deneme Sonuçları ve Net Grafiği',
        `${exams.length} Deneme`
      )
    );
    if (exams.length === 0) {
      content.push({
        text: 'Henüz kaydedilmiş deneme sınavı sonucu bulunmuyor.',
        fontSize: 8.5,
        color: COLORS.muted,
        italics: true,
      });
    } else {
      const examBody: TableCell[][] = [
        [
          { text: 'Deneme Adı', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Tarih', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Tür', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'D / Y / B', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Net', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
          { text: 'Kaynak', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...exams.map((ex) => [
          { text: ex.exam_name, fontSize: 8 },
          { text: ex.date, fontSize: 8 },
          { text: EXAM_CONFIGS[ex.exam_family]?.shortLabel || ex.exam_family, fontSize: 8 },
          { text: `${ex.total_correct}D / ${ex.total_wrong}Y / ${ex.total_empty}B`, fontSize: 8, alignment: 'center' as const },
          { text: `${ex.total_net}`, bold: true, color: COLORS.blue, fontSize: 8.5, alignment: 'right' as const },
          { text: getExamSourceLabel(ex), fontSize: 7.5, color: COLORS.muted },
        ]),
      ];

      content.push({
        table: {
          widths: ['*', 58, 56, 72, 38, 100],
          headerRows: 1,
          dontBreakRows: true,
          body: examBody,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });

      if (chartPng) {
        content.push({
          margin: [0, 8, 0, 4],
          image: chartPng,
          width: 515,
        });
      }
    }

    // 6. Çalışma Kayıtları (included in full bundle and academic report)
    if (isMasterBundle || reportType === 'academic_report') {
      content.push(
        buildSectionHeading(
          isMasterBundle ? '6. Çalışma Kayıtları ve Soru İstatistikleri (Son Kayıtlar)' : '4. Çalışma Kayıtları',
          `${studyLogs.length} Kayıt · ${totalStudyMins} dk`
        )
      );
      if (studyLogs.length === 0) {
        content.push({
          text: 'Henüz çalışma kaydı bulunmuyor.',
          fontSize: 8.5,
          color: COLORS.muted,
          italics: true,
        });
      } else {
        const logsBody: TableCell[][] = [
          [
            { text: 'Tarih', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
            { text: 'Ders / Konu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
            { text: 'Soru', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
            { text: 'Süre / Verim', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
            { text: 'Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          ],
          ...studyLogs.slice(0, 18).map((l) => [
            { text: l.date, fontSize: 8 },
            { text: `${l.subject} — ${l.title || l.topic}`, fontSize: 8 },
            { text: `${l.solved_questions} soru`, fontSize: 8, alignment: 'center' as const },
            { text: `${l.duration_minutes} dk · ${l.efficiency}/5`, fontSize: 8, alignment: 'right' as const },
            { text: l.review_status, fontSize: 8 },
          ]),
        ];

        content.push({
          table: {
            widths: [60, '*', 56, 74, 72],
            headerRows: 1,
            dontBreakRows: true,
            body: logsBody,
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => COLORS.border,
            vLineColor: () => COLORS.border,
          },
        });
      }
    }

    // 8–11. Görev Tamamlama, Disiplin, Kanıtlar ve Hedef Takibi (Master Bundle)
    if (isMasterBundle) {
      content.push(
        buildSectionHeading(
          '7–11. Görev Tamamlama, Çalışma Disiplini, Kanıtlar ve Öğrenci Öz Değerlendirmesi',
          taskCompletionPct !== null ? `%${taskCompletionPct} Tamamlama` : undefined
        )
      );

      const taskSummaryRows: TableCell[][] = [
        [
          { text: 'Görev Başlığı', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Branş', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Teslim', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...(tasks.length > 0
          ? tasks.slice(0, 12).map((t) => [
              { text: t.title, fontSize: 8 },
              { text: t.subject, fontSize: 8 },
              { text: t.due_date, fontSize: 8 },
              { text: t.status || (t.completed ? 'Tamamlandı' : 'Bekliyor'), fontSize: 8, bold: true },
            ])
          : [
              [
                {
                  text: 'Henüz görev atanmadı.',
                  colSpan: 4,
                  fontSize: 8.5,
                  color: COLORS.muted,
                  alignment: 'center' as const,
                },
                '',
                '',
                '',
              ],
            ]),
      ];

      content.push({
        table: {
          widths: ['*', 80, 62, 76],
          headerRows: 1,
          dontBreakRows: true,
          body: taskSummaryRows,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });

      const selfEval = input.studentSelfEvaluation;
      content.push({
        margin: [0, 6, 0, 0],
        table: {
          widths: [155, '*'],
          dontBreakRows: true,
          body: [
            [
              { text: 'Çalışma Kanıtları Durumu', bold: true, fontSize: 8.5 },
              {
                text:
                  input.proofs.length > 0
                    ? `${input.proofs.length} kanıt (${approvedProofs} onaylı, ${pendingProofs} incelemede, ${revisionProofs} revizyon)`
                    : 'Henüz çalışma kanıtı yüklenmedi.',
                fontSize: 8.5,
              },
            ],
            [
              { text: 'Öğrenci Öz Değerlendirmesi', bold: true, fontSize: 8.5 },
              {
                text: selfEval?.study_satisfaction
                  ? `Verim Memnuniyeti: ${selfEval.study_satisfaction}/5 · Haftalık Hedef: ${
                      selfEval.weekly_goal || 'Belirtilmedi'
                    } · Güçlü: ${selfEval.strong_feelings || '—'} · Zorlanılan: ${
                      selfEval.struggle_areas || '—'
                    }`
                  : 'Henüz değerlendirilmedi',
                fontSize: 8.5,
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    }

    // 12. Veli Görüşmeleri (Coach master bundle or coach-approved parent report)
    if (includeParentMeetingsSection) {
      content.push(
        buildSectionHeading(
          isMasterBundle ? '12. Veli Görüşmeleri' : 'Veli Görüşme Özeti (Koç Onayı ile Eklendi)',
          `${input.parentMeetings.length} Kayıt`
        )
      );
      if (input.parentMeetings.length === 0) {
        content.push({
          text: 'Henüz kayıtlı veli görüşmesi bulunmuyor.',
          fontSize: 8.5,
          color: COLORS.muted,
          italics: true,
        });
      } else {
        const pmRows: TableCell[][] = [
          [
            { text: 'Tarih / Yöntem', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
            { text: 'Veli & Amaç', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
            { text: 'Değerlendirmeler & Kararlar', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
            { text: 'Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          ],
          ...input.parentMeetings.map((pm) => [
            { text: `${pm.meeting_date} ${pm.meeting_time}\n${pm.method}`, fontSize: 8 },
            { text: `${formatMeetingParticipantLabel(pm)}\n${pm.purpose}`, fontSize: 8 },
            {
              text: [
                pm.discussion_summary ? `Sonuç: ${pm.discussion_summary}` : '',
                pm.parent_evaluation ? `Veli Değ.: ${pm.parent_evaluation}` : '',
                pm.coach_evaluation ? `Koç Değ.: ${pm.coach_evaluation}` : '',
                pm.agreed_decisions ? `Kararlar: ${pm.agreed_decisions}` : '',
                pm.next_steps ? `Takip: ${pm.next_steps}` : '',
              ]
                .filter(Boolean)
                .join('\n') || 'Detay girilmedi',
              fontSize: 7.5,
            },
            { text: pm.status, fontSize: 8, bold: true },
          ]),
        ];

        content.push({
          table: {
            widths: [76, 118, '*', 64],
            headerRows: 1,
            dontBreakRows: true,
            body: pmRows,
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => COLORS.border,
            vLineColor: () => COLORS.border,
          },
        });
      }
    }

    // 13. Branş Öğretmeni Görüşmeleri ve Değerlendirmeleri
    const allowedBlueprint = resolveEffectiveBranchBlueprint(
      student.exam_type,
      student.ayt_field,
      input.customBranches,
      input.branchEvaluations
    );
    const allowedBranchIds = new Set(allowedBlueprint.map((b) => b.branchId.toLowerCase()));
    const allowedBranchNames = new Set(
      allowedBlueprint.map((b) => b.branchName.trim().toLowerCase())
    );

    const relevantBranchEvals = input.branchEvaluations.filter(
      (ev) =>
        allowedBranchIds.has(ev.branch_id.toLowerCase()) ||
        allowedBranchNames.has(ev.branch_name.trim().toLowerCase()) ||
        Boolean(ev.is_custom || ev.branch_id.startsWith('custom-'))
    );

    content.push(
      buildSectionHeading(
        isMasterBundle ? '13. Branş Öğretmeni Görüşmeleri ve Değerlendirmeleri' : 'Branş Öğretmeni Değerlendirmeleri',
        `${relevantBranchEvals.length} Branş`
      )
    );
    if (relevantBranchEvals.length === 0) {
      content.push({
        text: 'Henüz branş öğretmeni görüşmesi veya değerlendirmesi girilmedi.',
        fontSize: 8.5,
        color: COLORS.muted,
        italics: true,
      });
    } else {
      const btBody: TableCell[][] = [
        [
          { text: 'Branş & Öğretmen', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Güçlü / Eksik Alanlar', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Öneriler & Sonraki Hedef', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...relevantBranchEvals.map((ev) => [
          {
            text: `${ev.branch_name} (${ev.exam_scope_label})\nÖğretmen: ${ev.teacher_name || 'Belirtilmedi'}\nGörüşme: ${ev.meeting_date || ev.evaluated_at}`,
            fontSize: 8,
          },
          {
            text: `Güçlü: ${ev.strengths || 'Henüz değerlendirilmedi'}\nEksikler: ${ev.weaknesses || 'Henüz değerlendirilmedi'}`,
            fontSize: 8,
          },
          {
            text: `Öneri: ${ev.recommendations || '—'}\nHedef: ${ev.next_term_goal || '—'}`,
            fontSize: 8,
          },
        ]),
      ];

      content.push({
        table: {
          widths: [140, '*', '*'],
          headerRows: 1,
          dontBreakRows: true,
          body: btBody,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    }

    // 14, 15, 16. Koç Değerlendirmesi, Sonraki Dönem Hedefleri, Öneriler (Never leaks private_note!)
    content.push(
      buildSectionHeading(
        isMasterBundle
          ? '14–16. Koç Değerlendirmesi, Sonraki Dönem Hedefleri ve Öneriler'
          : 'Koç Değerlendirmesi, Hedefler ve Öneriler'
      )
    );
    const ce = input.coachEvaluation;
    content.push({
      table: {
        widths: [148, '*'],
        dontBreakRows: true,
        body: [
          [{ text: 'Koç Genel Değerlendirmesi', bold: true, fontSize: 8.5 }, { text: ce?.visible_summary || 'Henüz değerlendirilmedi', fontSize: 8.5 }],
          [{ text: 'Güçlü Yönler', bold: true, fontSize: 8.5 }, { text: ce?.strengths || 'Henüz değerlendirilmedi', fontSize: 8.5 }],
          [{ text: 'Geliştirilmesi Gereken Alanlar', bold: true, fontSize: 8.5 }, { text: ce?.improvement_areas || 'Henüz değerlendirilmedi', fontSize: 8.5 }],
          [{ text: 'Sonraki Dönem Hedefleri', bold: true, fontSize: 8.5 }, { text: ce?.next_term_targets || 'Henüz belirlenmedi', fontSize: 8.5 }],
          [{ text: 'Öneriler', bold: true, fontSize: 8.5 }, { text: ce?.coach_recommendations || 'Henüz girilmedi', fontSize: 8.5 }],
        ],
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
      },
    });

    // 17. Signatures & Approval Blocks
    if (isMasterBundle) {
      content.push(buildSectionHeading('17. İmza, Genel Değerlendirme ve Onay Alanları'));
      content.push(buildMasterSignatureAndApprovalBlock(coachProfile.full_name, student.full_name));
    } else {
      content.push(
        buildSignatureBlock(
          `Sorumlu Koç (${coachProfile.full_name})`,
          isParentReport ? 'Veli Onay İmzası' : `Öğrenci (${student.full_name})`
        )
      );
    }
  } else if (reportType === 'meetings_bundle') {
    // Yalnızca Veli ve Branş Görüşmeleri (Birleşik)
    content.push(
      buildSectionHeading(
        '1. Veli Görüşmeleri Kayıtları',
        `${input.parentMeetings.length} Kayıt`
      )
    );

    if (input.parentMeetings.length === 0) {
      content.push({
        text: 'Kayıtlı veli görüşmesi henüz oluşturulmadı. Aşağıdaki veli görüşme tutanağı alanı el ile doldurulabilir.',
        fontSize: 8.5,
        color: COLORS.muted,
        italics: true,
        margin: [0, 0, 0, 6],
      });
      content.push({
        table: {
          widths: [148, '*'],
          dontBreakRows: true,
          body: [
            [{ text: 'Veli Adı Soyadı & Yakınlık', bold: true, fontSize: 8.5 }, { text: '....................................................................', fontSize: 8.5 }],
            [{ text: 'Görüşme Tarihi / Saati / Yöntemi', bold: true, fontSize: 8.5 }, { text: '.... / .... / ........   Saat: ......   Yöntem: ...................', fontSize: 8.5 }],
            [{ text: 'Görüşme Amacı & Gündem', bold: true, fontSize: 8.5 }, { text: '....................................................................', fontSize: 8.5 }],
            [{ text: 'Görüşme Sonucu & Alınan Kararlar', bold: true, fontSize: 8.5 }, { text: '....................................................................\n....................................................................', fontSize: 8.5 }],
            [{ text: 'Takip Edilecek Konular & Sonraki Tarih', bold: true, fontSize: 8.5 }, { text: '....................................................................', fontSize: 8.5 }],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    } else {
      const pmBody: TableCell[][] = [
        [
          { text: 'Tarih / Yöntem', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Veli & Amaç', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Sonuç & Değerlendirmeler', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Kararlar & Takip', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...input.parentMeetings.map((pm) => [
          { text: `${pm.meeting_date} ${pm.meeting_time}\n${pm.method}`, fontSize: 8 },
          { text: `${formatMeetingParticipantLabel(pm)}\n${pm.purpose}`, fontSize: 8 },
          {
            text: [
              pm.discussion_summary ? `Sonuç: ${pm.discussion_summary}` : '',
              pm.parent_evaluation ? `Veli Değ.: ${pm.parent_evaluation}` : '',
              pm.coach_evaluation ? `Koç Değ.: ${pm.coach_evaluation}` : '',
            ]
              .filter(Boolean)
              .join('\n') || 'Henüz özet girilmedi',
            fontSize: 7.5,
          },
          {
            text: `Karar: ${pm.agreed_decisions || '—'}\nTakip: ${pm.next_steps || '—'}${
              pm.next_meeting_date ? `\nSonraki: ${pm.next_meeting_date}` : ''
            }`,
            fontSize: 7.5,
          },
          { text: pm.status, fontSize: 8, bold: true },
        ]),
      ];

      content.push({
        table: {
          widths: [70, 100, '*', 118, 58],
          headerRows: 1,
          dontBreakRows: true,
          body: pmBody,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    }

    content.push(
      buildSignatureBlock(`Sorumlu Koç (${coachProfile.full_name})`, 'Veli Adı Soyadı & İmza')
    );

    const bundleBlueprint = resolveEffectiveBranchBlueprint(
      student.exam_type,
      student.ayt_field,
      input.customBranches,
      input.branchEvaluations
    );
    content.push(
      buildSectionHeading(
        '2. Branş Öğretmeni Görüşmeleri ve Değerlendirme Formları',
        `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} · ${bundleBlueprint.length} Branş`,
        'before'
      )
    );
    content.push({
      text: 'Puan Ölçeği:  [ 1 ] Geliştirilmeli   ·   [ 2 ] Orta   ·   [ 3 ] İyi   ·   [ 4 ] Çok İyi   ·   [ 5 ] Mükemmel',
      fontSize: 8.5,
      bold: true,
      color: COLORS.navy,
      margin: [0, 0, 0, 8],
    });

    bundleBlueprint.forEach((bp, idx) => {
      const existing = input.branchEvaluations.find(
        (ev) => ev.branch_id === bp.branchId || ev.branch_name === bp.branchName
      );
      const criteriaBody: TableCell[][] = [
        [
          { text: 'Değerlendirme Kriteri', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Puan (1–5)', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Gözlem / Görüşme Notu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...BRANCH_EVALUATION_CRITERIA_META.map((crit) => {
          const entry = existing?.criteria?.[crit.key];
          const ratingTxt =
            entry && entry.rating
              ? `${entry.rating} / 5 (${RATING_SCALE_LABELS[entry.rating]})`
              : '[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]';
          return [
            { text: crit.label, fontSize: 8, bold: true },
            { text: ratingTxt, fontSize: 7.5, alignment: 'center' as const, color: entry?.rating ? COLORS.blue : COLORS.muted },
            { text: entry?.comment || '..................................................................................', fontSize: 8, color: entry?.comment ? COLORS.text : COLORS.muted },
          ];
        }),
      ];

      content.push({
        margin: [0, idx === 0 ? 0 : 10, 0, 4],
        stack: [
          {
            text: `${bp.branchName} (${bp.examScopeLabel}) — Öğretmen: ${existing?.teacher_name ? `${existing.teacher_name}${existing.teacher_title ? ` (${existing.teacher_title})` : ''}` : '......................................'}  |  Görüşme Tarihi: ${existing?.meeting_date || existing?.evaluated_at || '.... / .... / ........'}`,
            bold: true,
            fontSize: 9,
            color: COLORS.navy,
            margin: [0, 0, 0, 4],
          },
          {
            table: {
              widths: [145, 95, '*'],
              headerRows: 1,
              dontBreakRows: true,
              body: criteriaBody,
            },
            layout: {
              hLineWidth: () => 0.5,
              vLineWidth: () => 0.5,
              hLineColor: () => COLORS.border,
              vLineColor: () => COLORS.border,
            },
          },
          {
            margin: [0, 4, 0, 0],
            table: {
              widths: ['*', '*'],
              dontBreakRows: true,
              body: [
                [
                  { text: `Güçlü Yönler:\n${existing?.strengths || '................................................................................'}`, fontSize: 8 },
                  { text: `Eksik Konular / Zayıf Yönler:\n${existing?.weaknesses || '................................................................................'}`, fontSize: 8 },
                ],
                [
                  { text: `Görüşme Notu ve Öğretmen Önerileri:\n${[existing?.recommendations, existing?.general_comment].filter(Boolean).join(' · ') || '................................................................................'}`, fontSize: 8 },
                  { text: `Bir Sonraki Görüşme Hedefi & Öğretmen İmza:\n${existing?.next_term_goal || '...................................................'}   İmza: ..............`, fontSize: 8 },
                ],
              ],
            },
            layout: {
              hLineWidth: () => 0.5,
              vLineWidth: () => 0.5,
              hLineColor: () => COLORS.border,
              vLineColor: () => COLORS.border,
            },
          },
        ],
        unbreakable: true,
      });
    });

    content.push(buildMasterSignatureAndApprovalBlock(coachProfile.full_name, student.full_name));
  } else if (reportType === 'branch_teacher_form') {
    const blueprint = resolveEffectiveBranchBlueprint(
      student.exam_type,
      student.ayt_field,
      input.customBranches,
      input.branchEvaluations
    );
    const targetBlueprint = input.selectedBranchId
      ? blueprint.filter((b) => b.branchId === input.selectedBranchId)
      : blueprint;

    content.push(
      buildSectionHeading(
        input.blankBranchForm
          ? 'Branş Öğretmeni Değerlendirme Formu (Boş / El ile Doldurulabilir)'
          : 'Branş Öğretmeni Değerlendirme Raporu',
        `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} · ${targetBlueprint.length} Branş`
      )
    );

    content.push({
      text: 'Puan Ölçeği:  [ 1 ] Geliştirilmeli   ·   [ 2 ] Orta   ·   [ 3 ] İyi   ·   [ 4 ] Çok İyi   ·   [ 5 ] Mükemmel',
      fontSize: 8.5,
      bold: true,
      color: COLORS.navy,
      margin: [0, 0, 0, 8],
    });

    targetBlueprint.forEach((bp, idx) => {
      const existing = !input.blankBranchForm
        ? input.branchEvaluations.find(
            (ev) => ev.branch_id === bp.branchId || ev.branch_name === bp.branchName
          )
        : undefined;

      const criteriaBody: TableCell[][] = [
        [
          { text: 'Değerlendirme Kriteri', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Puan (1–5)', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Kısa Açıklama / Gözlem Notu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...BRANCH_EVALUATION_CRITERIA_META.map((crit) => {
          const entry = existing?.criteria?.[crit.key];
          const ratingTxt =
            entry && entry.rating
              ? `${entry.rating} / 5 (${RATING_SCALE_LABELS[entry.rating]})`
              : '[ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]';
          return [
            { text: crit.label, fontSize: 8, bold: true },
            { text: ratingTxt, fontSize: 7.5, alignment: 'center' as const, color: entry?.rating ? COLORS.blue : COLORS.muted },
            { text: entry?.comment || '..................................................................................', fontSize: 8, color: entry?.comment ? COLORS.text : COLORS.muted },
          ];
        }),
      ];

      content.push({
        margin: [0, idx === 0 ? 0 : 10, 0, 4],
        stack: [
          {
            text: `${bp.branchName} (${bp.examScopeLabel}) — Öğretmen: ${existing?.teacher_name || '......................................'}  |  Görüşme Tarihi: ${existing?.meeting_date || existing?.evaluated_at || '.... / .... / ........'}`,
            bold: true,
            fontSize: 9,
            color: COLORS.navy,
            margin: [0, 0, 0, 4],
          },
          {
            table: {
              widths: [145, 95, '*'],
              headerRows: 1,
              dontBreakRows: true,
              body: criteriaBody,
            },
            layout: {
              hLineWidth: () => 0.5,
              vLineWidth: () => 0.5,
              hLineColor: () => COLORS.border,
              vLineColor: () => COLORS.border,
            },
          },
          {
            margin: [0, 4, 0, 0],
            table: {
              widths: ['*', '*'],
              dontBreakRows: true,
              body: [
                [
                  { text: `Güçlü Yönler:\n${existing?.strengths || '................................................................................'}`, fontSize: 8 },
                  { text: `Eksik Konular / Zayıf Yönler:\n${existing?.weaknesses || '................................................................................'}`, fontSize: 8 },
                ],
                [
                  { text: `Öğretmen Önerileri:\n${existing?.recommendations || '................................................................................'}`, fontSize: 8 },
                  { text: `Bir Sonraki Görüşme Hedefi & Öğretmen İmza:\n${existing?.next_term_goal || '...................................................'}   İmza: ..............`, fontSize: 8 },
                ],
              ],
            },
            layout: {
              hLineWidth: () => 0.5,
              vLineWidth: () => 0.5,
              hLineColor: () => COLORS.border,
              vLineColor: () => COLORS.border,
            },
          },
        ],
        unbreakable: true,
      });
    });

    content.push(
      buildSignatureBlock('Branş Öğretmeni İmza', `Akademik Koç (${coachProfile.full_name})`)
    );
  } else if (reportType === 'exam_analysis') {
    const selectedExam = input.selectedExamId
      ? exams.find((e) => e.id === input.selectedExamId) || latestExam
      : latestExam;

    content.push(buildSectionHeading('1. Deneme Gelişim Özeti', `${exams.length} Kayıtlı Deneme`));
    if (chartPng) {
      content.push({ margin: [0, 0, 0, 8], image: chartPng, width: 515 });
    }

    if (selectedExam) {
      content.push(
        buildSectionHeading(
          `2. Seçili Deneme Branş Analizi: ${selectedExam.exam_name}`,
          `${selectedExam.date} · ${selectedExam.total_net} Net`
        )
      );
      content.push({
        text: `Kaynak: ${getExamSourceLabel(selectedExam)}  |  Yayın: ${selectedExam.publisher || 'Belirtilmedi'}  |  Hedef Net: ${selectedExam.target_net}`,
        fontSize: 8.5,
        color: COLORS.muted,
        margin: [0, 0, 0, 6],
      });

      const branchTable: TableCell[][] = [
        [
          { text: 'Branş', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Soru', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Doğru', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Yanlış', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Boş', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Net', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
          { text: 'Başarı', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
        ],
        ...selectedExam.branches.map((b) => [
          { text: b.subjectName, bold: true, fontSize: 8.5 },
          { text: String(b.questionCount), fontSize: 8.5, alignment: 'center' as const },
          { text: String(b.correct), fontSize: 8.5, color: COLORS.success, alignment: 'center' as const },
          { text: String(b.wrong), fontSize: 8.5, color: COLORS.danger, alignment: 'center' as const },
          { text: String(b.empty), fontSize: 8.5, alignment: 'center' as const },
          { text: b.net.toFixed(2), bold: true, fontSize: 8.5, color: COLORS.blue, alignment: 'right' as const },
          { text: `%${b.accuracyPercent}`, fontSize: 8.5, alignment: 'right' as const },
        ]),
      ];

      content.push({
        table: {
          widths: ['*', 40, 44, 44, 40, 50, 50],
          headerRows: 1,
          dontBreakRows: true,
          body: branchTable,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    } else {
      content.push({
        text: 'Henüz deneme kaydı bulunmuyor.',
        fontSize: 9,
        color: COLORS.muted,
        italics: true,
      });
    }

    content.push(
      buildSignatureBlock(`Akademik Koç (${coachProfile.full_name})`, `Öğrenci (${student.full_name})`)
    );
  } else if (reportType === 'study_logs') {
    content.push(
      buildSectionHeading(
        'Çalışma Kayıtları Detay Listesi',
        `${studyLogs.length} Kayıt · ${totalQuestions} Soru · ${totalStudyMins} dk`
      )
    );

    if (studyLogs.length === 0) {
      content.push({
        text: 'Seçili tarih aralığında çalışma kaydı bulunmuyor.',
        fontSize: 9,
        color: COLORS.muted,
        italics: true,
      });
    } else {
      const logBody: TableCell[][] = [
        [
          { text: 'Tarih / Saat', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Ders & Konu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
          { text: 'Soru (D/Y/B)', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
          { text: 'Süre / Verim', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
          { text: 'Durum & Koç Notu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        ],
        ...studyLogs.map((l) => [
          {
            text: `${l.date}${l.start_time && l.end_time ? `\n${l.start_time}–${l.end_time}` : ''}`,
            fontSize: 8,
          },
          { text: `${l.subject}\n${l.title || l.topic}`, fontSize: 8 },
          {
            text:
              typeof l.correct_count === 'number' || typeof l.wrong_count === 'number'
                ? `${l.solved_questions} soru\n(${l.correct_count ?? 0}D / ${l.wrong_count ?? 0}Y / ${l.empty_count ?? 0}B)`
                : `${l.solved_questions} soru`,
            fontSize: 8,
            alignment: 'center' as const,
          },
          { text: `${l.duration_minutes} dk\n${l.efficiency}/5 Verim`, fontSize: 8, alignment: 'right' as const },
          {
            text: `${l.review_status}${l.coach_feedback ? `\nNot: ${l.coach_feedback}` : ''}`,
            fontSize: 8,
          },
        ]),
      ];

      content.push({
        table: {
          widths: [68, '*', 76, 62, 130],
          headerRows: 1,
          dontBreakRows: true,
          body: logBody,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    }

    content.push(
      buildSignatureBlock(`Akademik Koç (${coachProfile.full_name})`, `Öğrenci (${student.full_name})`)
    );
  } else if (reportType === 'parent_meeting') {
    const meeting = input.selectedMeetingId
      ? input.parentMeetings.find((m) => m.id === input.selectedMeetingId) || input.parentMeetings[0]
      : input.parentMeetings[0];

    const studentAvatarDataUrl =
      avatarPng ||
      (student.avatar_url &&
      (student.avatar_url.startsWith('data:image/png') ||
        student.avatar_url.startsWith('data:image/jpeg'))
        ? student.avatar_url
        : null);

    const avatarCellContent: TableCell = studentAvatarDataUrl
      ? {
          rowSpan: 2,
          image: studentAvatarDataUrl,
          width: 34,
          height: 34,
          alignment: 'center',
          fillColor: COLORS.bgLight,
          margin: [1, 2, 1, 2],
        }
      : {
          rowSpan: 2,
          svg: createInitialsAvatarSvg(student.full_name, 34),
          width: 34,
          height: 34,
          alignment: 'center',
          fillColor: COLORS.bgLight,
          margin: [1, 2, 1, 2],
        };

    const buildCompactSectionHeading = (
      sectionTitle: string,
      badge?: string,
      pageBreak?: 'before'
    ): Content => ({
      margin: [0, pageBreak ? 0 : 4, 0, 3],
      ...(pageBreak ? { pageBreak } : {}),
      table: {
        widths: ['*', 'auto'],
        body: [
          [
            {
              text: sectionTitle,
              fontSize: 9,
              bold: true,
              color: COLORS.navy,
              fillColor: COLORS.blueSoft,
              margin: [6, 3, 6, 3],
            },
            {
              text: badge || '',
              fontSize: 7.5,
              bold: true,
              color: COLORS.blue,
              fillColor: COLORS.blueSoft,
              margin: [4, 3.5, 6, 3],
              alignment: 'right',
            },
          ],
        ],
      },
      layout: {
        hLineWidth: (i) => (i === 0 || i === 1 ? 0.5 : 0),
        vLineWidth: () => 0,
        hLineColor: () => '#BFDBFE',
      },
      unbreakable: true,
    });

    // 1. Öğrenci Kimlik Kartı & Profil Fotoğrafı
    content.push({
      margin: [0, 0, 0, 4],
      unbreakable: true,
      table: {
        widths: [40, 62, '*', 60, '*', 62, '*'],
        dontBreakRows: true,
        body: [
          [
            avatarCellContent,
            { text: 'Öğrenci Adı:', bold: true, fontSize: 6.8, color: COLORS.muted, fillColor: COLORS.bgLight },
            { text: student.full_name, bold: true, fontSize: 7.3, color: COLORS.navy, fillColor: COLORS.bgLight },
            { text: 'Öğrenci No:', bold: true, fontSize: 6.8, color: COLORS.muted, fillColor: COLORS.bgLight },
            { text: student.student_number || student.id.slice(0, 10), fontSize: 6.8, color: COLORS.text, fillColor: COLORS.bgLight },
            { text: 'Sınav / Alan:', bold: true, fontSize: 6.8, color: COLORS.muted, fillColor: COLORS.bgLight },
            {
              text: `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}${student.grade_level ? ` (${student.grade_level})` : ''}`,
              bold: true,
              fontSize: 6.8,
              color: COLORS.navy,
              fillColor: COLORS.bgLight,
            },
          ],
          [
            {},
            { text: 'Sorumlu Koç:', bold: true, fontSize: 6.8, color: COLORS.muted, fillColor: COLORS.bgLight },
            { text: coachProfile.full_name, fontSize: 6.8, color: COLORS.text, fillColor: COLORS.bgLight },
            { text: 'Hedef Kurum:', bold: true, fontSize: 6.8, color: COLORS.muted, fillColor: COLORS.bgLight },
            {
              text: student.target_university
                ? `${student.target_university}${student.target_department ? ` · ${student.target_department}` : ''}`
                : 'Belirtilmedi',
              fontSize: 6.8,
              color: COLORS.text,
              fillColor: COLORS.bgLight,
            },
            { text: 'Lig / Puan:', bold: true, fontSize: 6.8, color: COLORS.muted, fillColor: COLORS.bgLight },
            { text: `${student.league} (${student.xp} XP)`, fontSize: 6.8, color: COLORS.text, fillColor: COLORS.bgLight },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.4,
        vLineWidth: () => 0.4,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
        paddingTop: () => 2,
        paddingBottom: () => 2,
        paddingLeft: () => 3,
        paddingRight: () => 3,
      },
    });

    const truncateStr = (val: unknown, maxLen = 78): string => {
      const s = sanitizeText(val);
      if (!s) return '';
      return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
    };

    // 2. Veli Görüşme Kaydı Tablosu
    content.push(
      buildCompactSectionHeading(
        '1. Veli Görüşmesi Kaydı',
        meeting ? `${meeting.meeting_date} · ${meeting.method}` : 'Kayıtlı Görüşme'
      )
    );

    const pmSummaryText = [
      meeting?.discussion_summary ? `Özet: ${truncateStr(meeting.discussion_summary, 95)}` : '',
      meeting?.parent_evaluation ? `Veli Görüşü: ${truncateStr(meeting.parent_evaluation, 75)}` : '',
      meeting?.coach_evaluation ? `Koç Değerlendirmesi: ${truncateStr(meeting.coach_evaluation, 75)}` : '',
    ]
      .filter(Boolean)
      .join('\n') || 'Görüşme özeti ve değerlendirmeler henüz girilmedi.';

    const pmDecisionsText = [
      meeting?.agreed_decisions ? `Karar: ${truncateStr(meeting.agreed_decisions, 85)}` : '',
      meeting?.next_steps ? `Takip: ${truncateStr(meeting.next_steps, 70)}` : '',
      meeting?.next_meeting_date ? `Sonraki: ${meeting.next_meeting_date}` : '',
    ]
      .filter(Boolean)
      .join('\n') || 'Alınan kararlar ve takip planı henüz girilmedi.';

    content.push({
      margin: [0, 0, 0, 4],
      unbreakable: true,
      table: {
        widths: [74, 96, 108, '*', 54],
        headerRows: 1,
        dontBreakRows: true,
        body: [
          [
            { text: 'Tarih / Yöntem', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 7 },
            { text: 'Veli & Katılımcı', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 7 },
            { text: 'Görüşme Amacı & Gündem', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 7 },
            { text: 'Sonuç, Kararlar & Takip', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 7 },
            { text: 'Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 7, alignment: 'center' },
          ],
          [
            {
              text: meeting
                ? `${meeting.meeting_date}\n${meeting.meeting_time ? `${meeting.meeting_time}\n` : ''}${meeting.method}`
                : '.... / .... / 2026\n......\nYüz Yüze',
              fontSize: 6.5,
            },
            {
              text: meeting ? formatMeetingParticipantLabel(meeting) : 'Veli Adı Soyadı\n(Yakınlık)',
              fontSize: 6.5,
            },
            {
              text: truncateStr(meeting?.purpose || meeting?.agenda_items, 110) || 'Görüşme amacı ve gündem maddeleri...',
              fontSize: 6.5,
            },
            {
              text: `${pmSummaryText}\n${pmDecisionsText}`,
              fontSize: 6.4,
            },
            {
              text: meeting?.status || 'Planlandı',
              bold: true,
              fontSize: 6.6,
              color: meeting?.status === 'Gerçekleştirildi' ? COLORS.blue : COLORS.text,
              alignment: 'center',
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.4,
        vLineWidth: () => 0.4,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
        paddingTop: () => 2,
        paddingBottom: () => 2,
        paddingLeft: () => 3,
        paddingRight: () => 3,
      },
    });

    // 3. Branş Öğretmenleri Değerlendirmeleri (Sayfa 1: İlk 3 Branş, Sayfa 2: Kalan Branşlar 4–N incl. Felsefe)
    const pmBlueprint = resolveEffectiveBranchBlueprint(
      student.exam_type,
      student.ayt_field,
      input.customBranches,
      input.branchEvaluations
    );
    const page1Subjects = pmBlueprint.slice(0, 3);
    const page2Subjects = pmBlueprint.slice(3);
    const isDensePage2 = page2Subjects.length >= 4;

    const findMatchingEvaluation = (bp: BranchTeacherBlueprintItem) =>
      input.branchEvaluations.find(
        (ev) =>
          ev.branch_id === bp.branchId ||
          ev.branch_name.trim().toLowerCase() === bp.branchName.trim().toLowerCase() ||
          (bp.branchId === 'bt-yks-matematik' &&
            (ev.branch_id === 'bt-tyt-matematik' ||
              ev.branch_id === 'bt-ayt-matematik' ||
              ev.branch_name.toLowerCase().includes('matematik'))) ||
          (bp.branchId === 'bt-tyt-matematik' &&
            (ev.branch_id === 'bt-yks-matematik' || ev.branch_name.toLowerCase().includes('tyt mat'))) ||
          (bp.branchId === 'bt-ayt-matematik' && ev.branch_name.toLowerCase().includes('ayt mat')) ||
          (bp.branchId === 'bt-yks-felsefe' && ev.branch_name.toLowerCase().includes('felsefe')) ||
          (bp.branchId === 'bt-ayt-edebiyat' && ev.branch_name.toLowerCase().includes('edebiyat'))
      );

    const buildFullWidthSubjectBlock = (
      bp: BranchTeacherBlueprintItem,
      bIdx: number,
      dense = false
    ): Content => {
      const existing = findMatchingEvaluation(bp);
      const teacherName = existing?.teacher_name ? existing.teacher_name : '.............................';
      const evalDate = existing?.meeting_date || existing?.evaluated_at || '.... / .... / 2026';

      const ratedValues: number[] = [];
      const critList = BRANCH_EVALUATION_CRITERIA_META.map((crit, cIdx) => {
        const entry = existing?.criteria?.[crit.key];
        const rNum = entry?.rating ? Number(entry.rating) : null;
        if (rNum && rNum >= 1 && rNum <= 5) ratedValues.push(rNum);
        const scoreText = rNum
          ? `${rNum}/5 (${RATING_SCALE_LABELS[rNum as 1 | 2 | 3 | 4 | 5] || ''})`
          : '[1] [2] [3] [4] [5]';
        return {
          index: cIdx + 1,
          label: crit.label,
          scoreText,
          hasScore: Boolean(rNum),
        };
      });

      const avgRatingStr =
        ratedValues.length > 0
          ? `${(ratedValues.reduce((s, v) => s + v, 0) / ratedValues.length).toFixed(1)}/5 (${ratedValues.length}/7)`
          : 'Puanlanmadı';

      const fsCrit = dense ? 6.0 : 6.4;
      const fsNote = dense ? 6.0 : 6.4;
      const vPadCrit = dense ? 1.05 : 1.55;
      const vPadNote = dense ? 1.15 : 1.75;
      const noteMaxLen = dense ? 64 : 84;

      const critRows: TableCell[][] = [
        [
          { text: `${critList[0].index}. ${critList[0].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[0].scoreText, bold: critList[0].hasScore, fontSize: fsCrit, color: critList[0].hasScore ? COLORS.blue : COLORS.muted },
          { text: `${critList[4].index}. ${critList[4].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[4].scoreText, bold: critList[4].hasScore, fontSize: fsCrit, color: critList[4].hasScore ? COLORS.blue : COLORS.muted },
        ],
        [
          { text: `${critList[1].index}. ${critList[1].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[1].scoreText, bold: critList[1].hasScore, fontSize: fsCrit, color: critList[1].hasScore ? COLORS.blue : COLORS.muted },
          { text: `${critList[5].index}. ${critList[5].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[5].scoreText, bold: critList[5].hasScore, fontSize: fsCrit, color: critList[5].hasScore ? COLORS.blue : COLORS.muted },
        ],
        [
          { text: `${critList[2].index}. ${critList[2].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[2].scoreText, bold: critList[2].hasScore, fontSize: fsCrit, color: critList[2].hasScore ? COLORS.blue : COLORS.muted },
          { text: `${critList[6].index}. ${critList[6].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[6].scoreText, bold: critList[6].hasScore, fontSize: fsCrit, color: critList[6].hasScore ? COLORS.blue : COLORS.muted },
        ],
        [
          { text: `${critList[3].index}. ${critList[3].label}:`, bold: true, fontSize: fsCrit, color: COLORS.navy },
          { text: critList[3].scoreText, bold: critList[3].hasScore, fontSize: fsCrit, color: critList[3].hasScore ? COLORS.blue : COLORS.muted },
          { text: 'Ortalama Değerlendirme:', bold: true, fontSize: fsCrit, color: COLORS.navy, fillColor: COLORS.blueSoft },
          { text: avgRatingStr, bold: true, fontSize: fsCrit, color: ratedValues.length > 0 ? COLORS.blue : COLORS.muted, fillColor: COLORS.blueSoft },
        ],
      ];

      const branchNoteCombined = truncateStr(
        [existing?.recommendations, existing?.general_comment].filter(Boolean).join(' · '),
        noteMaxLen
      );
      const strengthsVal = truncateStr(existing?.strengths, noteMaxLen);
      const weaknessesVal = truncateStr(existing?.weaknesses, noteMaxLen);
      const nextGoalVal = truncateStr(existing?.next_term_goal, Math.max(46, noteMaxLen - 16));

      return {
        margin: [0, 0, 0, dense ? 3 : 4.5],
        unbreakable: true,
        stack: [
          {
            table: {
              widths: ['*', 'auto'],
              body: [
                [
                  {
                    text: `${bIdx + 1}. ${bp.branchName} (${bp.examScopeLabel})`,
                    bold: true,
                    fontSize: dense ? 7.0 : 7.4,
                    color: '#FFFFFF',
                    fillColor: COLORS.navy,
                    margin: [4, dense ? 1.2 : 1.8, 4, dense ? 1.2 : 1.8],
                  },
                  {
                    text: `Öğretmen: ${teacherName}  |  Görüşme: ${evalDate}`,
                    fontSize: dense ? 6.3 : 6.7,
                    color: '#CCFBF1',
                    fillColor: COLORS.navy,
                    alignment: 'right',
                    margin: [4, dense ? 1.2 : 1.8, 4, dense ? 1.2 : 1.8],
                  },
                ],
              ],
            },
            layout: 'noBorders',
          },
          {
            table: {
              widths: [118, 152, 118, '*'],
              body: critRows,
            },
            layout: {
              hLineWidth: () => 0.35,
              vLineWidth: () => 0.35,
              hLineColor: () => COLORS.border,
              vLineColor: () => COLORS.border,
              paddingTop: () => vPadCrit,
              paddingBottom: () => vPadCrit,
              paddingLeft: () => 3,
              paddingRight: () => 3,
            },
          },
          {
            table: {
              widths: ['*', '*'],
              body: [
                [
                  {
                    text: [
                      { text: 'Güçlü Yönler: ', bold: true, color: COLORS.navy },
                      { text: strengthsVal || '..................................................................', color: strengthsVal ? COLORS.text : COLORS.muted },
                    ],
                    fontSize: fsNote,
                  },
                  {
                    text: [
                      { text: 'Eksik Konular / Zayıf Yönler: ', bold: true, color: COLORS.navy },
                      { text: weaknessesVal || '..................................................................', color: weaknessesVal ? COLORS.text : COLORS.muted },
                    ],
                    fontSize: fsNote,
                  },
                ],
                [
                  {
                    text: [
                      { text: 'Öğretmen Notu ve Öneriler: ', bold: true, color: COLORS.navy },
                      { text: branchNoteCombined || '..................................................................', color: branchNoteCombined ? COLORS.text : COLORS.muted },
                    ],
                    fontSize: fsNote,
                  },
                  {
                    text: [
                      { text: 'Bir Sonraki Görüşme Hedefi: ', bold: true, color: COLORS.navy },
                      { text: nextGoalVal || '...............................................', color: nextGoalVal ? COLORS.text : COLORS.muted },
                      { text: '  · İmza: [Onay]', color: COLORS.blue, bold: true },
                    ],
                    fontSize: fsNote,
                  },
                ],
              ],
            },
            layout: {
              hLineWidth: (i) => (i === 0 ? 0 : 0.35),
              vLineWidth: () => 0.35,
              hLineColor: () => COLORS.border,
              vLineColor: () => COLORS.border,
              paddingTop: () => vPadNote,
              paddingBottom: () => vPadNote,
              paddingLeft: () => 3,
              paddingRight: () => 3,
            },
          },
        ],
      };
    };

    content.push(
      buildCompactSectionHeading(
        '2. Branş Öğretmenleri Değerlendirmeleri',
        `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} · İlk ${page1Subjects.length} Branş`
      )
    );

    content.push({
      text: 'Puan Ölçeği (1–5):  [1] Geliştirilmeli   ·   [2] Orta   ·   [3] İyi   ·   [4] Çok İyi   ·   [5] Mükemmel',
      fontSize: 6.3,
      bold: true,
      color: COLORS.muted,
      margin: [0, 0, 0, 3],
    });

    page1Subjects.forEach((bp, idx) => {
      content.push(buildFullWidthSubjectBlock(bp, idx, false));
    });

    // =========================================================================
    // SAYFA 2: KALAN BRANŞLAR (4–N), GENEL DEĞERLENDİRME VE İMZALAR (TAM 2 SAYFA)
    // =========================================================================
    const page2RangeLabel =
      page2Subjects.length > 0
        ? `Branş 4–${pmBlueprint.length}`
        : 'Tamamlandı';

    content.push(
      buildCompactSectionHeading(
        '2. Branş Öğretmenleri Değerlendirmeleri (Devam)',
        `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} · ${page2RangeLabel}`,
        'before'
      )
    );

    page2Subjects.forEach((bp, idx) => {
      content.push(buildFullWidthSubjectBlock(bp, idx + 3, isDensePage2));
    });

    // 4. Genel Akademik Değerlendirme ve Ortak Kararlar
    content.push(buildCompactSectionHeading('3. Genel Akademik Değerlendirme ve Ortak Kararlar'));
    content.push({
      margin: [0, 0, 0, isDensePage2 ? 3 : 5],
      unbreakable: true,
      table: {
        widths: ['*'],
        body: [
          [
            {
              text:
                truncateStr(meeting?.agreed_decisions || meeting?.coach_evaluation, isDensePage2 ? 220 : 320) ||
                'Öğrencinin branş bazlı akademik kazanımları ve çalışma hedefleri doğrultusunda haftalık takip planı oluşturulmuş, eksik konuların soru pratikleriyle desteklenmesine karar verilmiştir.',
              fontSize: isDensePage2 ? 6.4 : 6.9,
              lineHeight: 1.15,
              color: COLORS.text,
              fillColor: '#FFFFFF',
              margin: [5, isDensePage2 ? 2.5 : 4, 5, isDensePage2 ? 2.5 : 4],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.4,
        vLineWidth: () => 0.4,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
      },
    });

    // 5. İmza ve Onay Alanları (3 Sütun)
    content.push({
      margin: [0, isDensePage2 ? 2 : 4, 0, 0],
      unbreakable: true,
      stack: [
        {
          table: {
            widths: ['*', '*', '*'],
            dontBreakRows: true,
            body: [
              [
                {
                  margin: [5, isDensePage2 ? 2.5 : 4, 5, isDensePage2 ? 2.5 : 4],
                  stack: [
                    { text: 'Sorumlu Akademik Koç', bold: true, fontSize: isDensePage2 ? 6.8 : 7.2, color: COLORS.navy },
                    { text: coachProfile.full_name, fontSize: isDensePage2 ? 6.4 : 6.8, color: COLORS.text, margin: [0, 1, 0, 0] },
                    { text: 'Tarih / İmza:  .... / .... / 2026', fontSize: 6.2, color: COLORS.muted, margin: [0, isDensePage2 ? 6 : 9, 0, 0] },
                  ],
                },
                {
                  margin: [5, isDensePage2 ? 2.5 : 4, 5, isDensePage2 ? 2.5 : 4],
                  stack: [
                    { text: 'Veli / Vasi', bold: true, fontSize: isDensePage2 ? 6.8 : 7.2, color: COLORS.navy },
                    {
                      text: meeting?.parent_name
                        ? `${meeting.parent_name}${meeting.parent_relation ? ` (${meeting.parent_relation})` : ''}`
                        : '.......................................',
                      fontSize: isDensePage2 ? 6.4 : 6.8,
                      color: COLORS.text,
                      margin: [0, 1, 0, 0],
                    },
                    { text: 'Tarih / İmza:  .... / .... / 2026', fontSize: 6.2, color: COLORS.muted, margin: [0, isDensePage2 ? 6 : 9, 0, 0] },
                  ],
                },
                {
                  margin: [5, isDensePage2 ? 2.5 : 4, 5, isDensePage2 ? 2.5 : 4],
                  stack: [
                    { text: 'Branş Öğretmenleri Zümresi', bold: true, fontSize: isDensePage2 ? 6.8 : 7.2, color: COLORS.navy },
                    { text: 'Unvan / Ad Soyad / Onay', fontSize: isDensePage2 ? 6.4 : 6.8, color: COLORS.muted, margin: [0, 1, 0, 0] },
                    { text: 'Tarih / İmza:  .... / .... / 2026', fontSize: 6.2, color: COLORS.muted, margin: [0, isDensePage2 ? 6 : 9, 0, 0] },
                  ],
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.4,
            vLineWidth: () => 0.4,
            hLineColor: () => COLORS.border,
            vLineColor: () => COLORS.border,
          },
        },
      ],
    });
  } else if (reportType === 'ai_weekly_plan') {
    const planPayload = input.aiWeeklyPlan || {
      startDate: new Date().toISOString().split('T')[0],
      dailyHours: 3.5,
      dailyQuestionTarget: 90,
      summary: 'Koç tarafından düzenlenen haftalık çalışma programı.',
      items: [],
    };
    const totalMinutes = planPayload.items.reduce((s, i) => s + (i.durationMinutes || 0), 0);
    const totalQuestions = planPayload.items.reduce((s, i) => s + (i.targetQuestions || 0), 0);
    const activeDaysCount = new Set(planPayload.items.map((i) => i.dueDate)).size;
    const rangeLabel = planPayload.endDate
      ? `${planPayload.startDate} — ${planPayload.endDate}`
      : `Başlangıç: ${planPayload.startDate}`;

    // SAYFA 1: Kompakt Yazıcı Dostu Özet, Ders Dağılımı ve Öncelikli Konular
    content.push({
      margin: [0, 0, 0, 8],
      table: {
        widths: ['*', '*'],
        dontBreakRows: true,
        body: [
          [
            {
              fillColor: '#F8FAFC',
              margin: [8, 6, 8, 6],
              stack: [
                {
                  text: `${student.full_name} — ${planPayload.planDurationDays || 7} Günlük Çalışma Programı`,
                  bold: true,
                  fontSize: 10.5,
                  color: '#111827',
                },
                {
                  text: `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} · Hedef: ${
                    student.target_university
                      ? `${student.target_university}${student.target_department ? ` (${student.target_department})` : ''}`
                      : 'Belirtilmedi'
                  }`,
                  fontSize: 8,
                  color: '#374151',
                  margin: [0, 2, 0, 0],
                },
              ],
            },
            {
              fillColor: '#F8FAFC',
              margin: [8, 6, 8, 6],
              stack: [
                {
                  text: `Dönem: ${rangeLabel}`,
                  bold: true,
                  fontSize: 8.5,
                  color: '#111827',
                  alignment: 'right',
                },
                {
                  text: `Koç: ${coachProfile.full_name} · Günlük Bütçe: ${planPayload.dailyHours} sa / ${planPayload.dailyQuestionTarget} soru`,
                  fontSize: 8,
                  color: '#374151',
                  alignment: 'right',
                  margin: [0, 2, 0, 0],
                },
              ],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.75,
        vLineWidth: () => 0.75,
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
    });

    // B&W-safe 4-column totals strip
    content.push({
      margin: [0, 0, 0, 8],
      table: {
        widths: ['*', '*', '*', '*'],
        dontBreakRows: true,
        body: [
          [
            { text: 'Toplam Blok', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
            { text: 'Toplam Net Süre', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
            { text: 'Toplam Soru Hedefi', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
            { text: 'Günlük Ortalama', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
          ],
          [
            { text: `${planPayload.items.length} görev`, fontSize: 8.5, bold: true, color: '#111827', alignment: 'center' },
            { text: `${(totalMinutes / 60).toFixed(1)} sa (${totalMinutes} dk)`, fontSize: 8.5, bold: true, color: '#111827', alignment: 'center' },
            { text: `${totalQuestions} soru`, fontSize: 8.5, bold: true, color: '#111827', alignment: 'center' },
            {
              text:
                activeDaysCount > 0
                  ? `${Math.round(totalMinutes / activeDaysCount)} dk · ${Math.round(totalQuestions / activeDaysCount)} soru`
                  : '—',
              fontSize: 8.5,
              bold: true,
              color: '#111827',
              alignment: 'center',
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
    });

    // Concise Goal & Plan Summary
    content.push({
      margin: [0, 0, 0, 8],
      table: {
        widths: ['*'],
        dontBreakRows: true,
        body: [
          [
            {
              margin: [8, 5, 8, 5],
              stack: [
                {
                  text: `Program Özeti${planPayload.qualityScoreLabel ? ` · Kalite: ${planPayload.qualityScoreLabel}` : ''}`,
                  bold: true,
                  fontSize: 8,
                  color: '#111827',
                },
                {
                  text: planPayload.analysisSummary || planPayload.summary || 'Koç onaylı çalışma planı.',
                  fontSize: 8,
                  color: '#1F2937',
                  lineHeight: 1.3,
                  margin: [0, 2, 0, 0],
                },
                ...(planPayload.goalSummary || planPayload.breakNote
                  ? [
                      {
                        text: [
                          planPayload.goalSummary ? `Hedef: ${planPayload.goalSummary}` : '',
                          planPayload.breakNote ? `Mola/Rutin: ${planPayload.breakNote}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        fontSize: 7.5,
                        color: '#4B5563',
                        margin: [0, 2, 0, 0] as [number, number, number, number],
                      },
                    ]
                  : []),
              ],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
    });

    // Subject Breakdown Table
    const subjMap = new Map<string, { count: number; mins: number; qs: number }>();
    for (const item of planPayload.items) {
      const cur = subjMap.get(item.subject) || { count: 0, mins: 0, qs: 0 };
      cur.count += 1;
      cur.mins += item.durationMinutes || 0;
      cur.qs += item.targetQuestions || 0;
      subjMap.set(item.subject, cur);
    }
    const subjRows = Array.from(subjMap.entries()).sort((a, b) => b[1].mins - a[1].mins);

    if (subjRows.length > 0) {
      content.push({
        text: 'Ders Bazlı Süre ve Soru Dağılımı',
        bold: true,
        fontSize: 8.5,
        color: '#111827',
        margin: [0, 2, 0, 3],
      });
      content.push({
        margin: [0, 0, 0, 8],
        table: {
          widths: ['*', 44, 72, 64, 44],
          headerRows: 1,
          dontBreakRows: true,
          body: [
            [
              { text: 'Ders', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5 },
              { text: 'Blok', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
              { text: 'Toplam Süre', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
              { text: 'Toplam Soru', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
              { text: 'Pay %', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
            ],
            ...subjRows.map(([subName, st]) => [
              { text: subName, fontSize: 7.5, bold: true, color: '#111827' },
              { text: String(st.count), fontSize: 7.5, alignment: 'center' as const },
              { text: `${st.mins} dk`, fontSize: 7.5, alignment: 'center' as const },
              { text: `${st.qs} soru`, fontSize: 7.5, alignment: 'center' as const },
              {
                text: totalMinutes > 0 ? `%${Math.round((st.mins / totalMinutes) * 100)}` : '%0',
                fontSize: 7.5,
                bold: true,
                alignment: 'center' as const,
              },
            ]),
            [
              { text: 'TOPLAM', fontSize: 7.5, bold: true, fillColor: '#F8FAFC' },
              { text: String(planPayload.items.length), fontSize: 7.5, bold: true, fillColor: '#F8FAFC', alignment: 'center' as const },
              { text: `${totalMinutes} dk`, fontSize: 7.5, bold: true, fillColor: '#F8FAFC', alignment: 'center' as const },
              { text: `${totalQuestions} soru`, fontSize: 7.5, bold: true, fillColor: '#F8FAFC', alignment: 'center' as const },
              { text: '%100', fontSize: 7.5, bold: true, fillColor: '#F8FAFC', alignment: 'center' as const },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => '#CBD5E1',
          vLineColor: () => '#CBD5E1',
          paddingTop: () => 3,
          paddingBottom: () => 3,
        },
      });
    }

    // Priority Gap Topics (compact max 8 rows so Page 1 stays crisp)
    if (planPayload.selectedDeficits && planPayload.selectedDeficits.length > 0) {
      content.push({
        text: 'Öncelikli Eksik Konular',
        bold: true,
        fontSize: 8.5,
        color: '#111827',
        margin: [0, 0, 0, 3],
      });
      content.push({
        margin: [0, 0, 0, 8],
        table: {
          widths: [78, '*', 64, 38],
          headerRows: 1,
          dontBreakRows: true,
          body: [
            [
              { text: 'Ders', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5 },
              { text: 'Öncelikli Konu / Alt Konu', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5 },
              { text: 'Kaynak', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5 },
              { text: 'Önem', bold: true, fillColor: '#F1F5F9', color: '#111827', fontSize: 7.5, alignment: 'center' },
            ],
            ...planPayload.selectedDeficits.slice(0, 8).map((d) => [
              { text: d.subject, fontSize: 7.5, bold: true, color: '#111827' },
              { text: `${d.topic}${d.subtopic ? ` · ${d.subtopic}` : ''}`, fontSize: 7.5, color: '#1F2937' },
              {
                text: d.source === 'deneme_ai' ? 'Deneme' : d.source === 'mufredat' ? 'Müfredat' : 'Koç',
                fontSize: 7.5,
                color: '#4B5563',
              },
              { text: `${d.severity}/5`, fontSize: 7.5, bold: true, color: '#111827', alignment: 'center' as const },
            ]),
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => '#CBD5E1',
          vLineColor: () => '#CBD5E1',
          paddingTop: () => 3,
          paddingBottom: () => 3,
        },
      });
    }

    if (planPayload.repetitionAndMockPlan || planPayload.coachGeneralAssessment) {
      content.push({
        margin: [0, 0, 0, 6],
        table: {
          widths: ['*'],
          dontBreakRows: true,
          body: [
            [
              {
                fillColor: '#F8FAFC',
                margin: [8, 5, 8, 5],
                stack: [
                  ...(planPayload.repetitionAndMockPlan
                    ? [
                        { text: 'Aralıklı Tekrar ve Deneme Stratejisi', bold: true, fontSize: 7.5, color: '#111827' },
                        { text: planPayload.repetitionAndMockPlan, fontSize: 7.5, color: '#374151', margin: [0, 1, 0, 3] as [number, number, number, number] },
                      ]
                    : []),
                  ...(planPayload.coachGeneralAssessment
                    ? [
                        { text: 'Koç Değerlendirmesi', bold: true, fontSize: 7.5, color: '#111827' },
                        { text: planPayload.coachGeneralAssessment, fontSize: 7.5, color: '#374151', margin: [0, 1, 0, 0] as [number, number, number, number] },
                      ]
                    : []),
                ],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => '#CBD5E1',
          vLineColor: () => '#CBD5E1',
        },
      });
    }

    // SAYFA 2: Temiz ve Yazıcı Dostu Gün Bazlı Çalışma Programı Tablosu
    content.push({
      text: 'Haftalık / Dönemlik Çalışma Çizelgesi',
      bold: true,
      fontSize: 9.5,
      color: '#111827',
      margin: [0, 4, 0, 4],
      pageBreak: planPayload.items.length > 0 ? 'before' : undefined,
    });

    const pedMethodLabels: Record<string, string> = {
      konu_ogrenme: 'Konu Öğrenme',
      cozumlu_ornek: 'Rehberli Örnek',
      soru_cozumu: 'Bağımsız Soru',
      aktif_hatirlama: 'Aktif Hatırlama',
      aralikli_tekrar: 'Aralıklı Tekrar',
      yanlis_analizi: 'Yanlış Analizi',
      brans_denemesi: 'Karma / Branş',
      genel_deneme: 'Genel Deneme',
    };

    const planRows: TableCell[][] = [
      [
        { text: 'Gün / Saat', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5 },
        { text: 'Ders', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5 },
        { text: 'Konu / Alt Konu', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5 },
        { text: 'Çalışma Yöntemi', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5 },
        { text: 'Süre', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5, alignment: 'center' },
        { text: 'Soru', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5, alignment: 'center' },
        { text: 'Koç Notu', bold: true, fillColor: '#E2E8F0', color: '#111827', fontSize: 7.5 },
      ],
      ...(planPayload.items.length > 0
        ? planPayload.items.map((item, idx) => {
            const methodLabel =
              pedMethodLabels[item.pedagogicalType || ''] ||
              item.methodSummary ||
              (item.type === 'konu' ? 'Konu Öğrenme' : item.type === 'tekrar' ? 'Tekrar' : item.type === 'deneme' ? 'Deneme' : 'Soru Çözümü');
            const topicText = item.subtopic ? `${item.topic}\n(${item.subtopic})` : item.topic || item.title;
            const compactNote = (item.coachNote || '').trim().slice(0, 78) || '—';
            const dayCellText = item.startTime
              ? `${item.dayLabel.split(' ')[0]}\n${item.dueDate.slice(5).split('-').reverse().join('.')} · ${item.startTime}`
              : `${item.dayLabel.split(' ')[0]}\n${item.dueDate.slice(5).split('-').reverse().join('.')}`;
            const rowBg = idx % 2 === 1 ? '#F9FAFB' : '#FFFFFF';
            return [
              { text: dayCellText, fontSize: 7, bold: true, color: '#111827', fillColor: rowBg },
              { text: item.subject, fontSize: 7.5, bold: true, color: '#111827', fillColor: rowBg },
              { text: topicText, fontSize: 7.2, color: '#1F2937', lineHeight: 1.15, fillColor: rowBg },
              { text: methodLabel, fontSize: 7, color: '#374151', fillColor: rowBg },
              { text: `${item.durationMinutes} dk`, fontSize: 7.2, alignment: 'center' as const, color: '#111827', fillColor: rowBg },
              {
                text: item.targetQuestions > 0 ? String(item.targetQuestions) : '—',
                fontSize: 7.2,
                alignment: 'center' as const,
                color: '#111827',
                fillColor: rowBg,
              },
              { text: compactNote, fontSize: 6.8, color: '#4B5563', lineHeight: 1.15, fillColor: rowBg },
            ];
          })
        : [
            [
              {
                text: 'Program tablosunda henüz görev bloğu bulunmuyor.',
                colSpan: 7,
                fontSize: 8,
                color: '#6B7280',
                alignment: 'center' as const,
              },
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ]),
      ...(planPayload.items.length > 0
        ? [
            [
              { text: 'GENEL TOPLAM', colSpan: 4, bold: true, fontSize: 7.5, fillColor: '#F1F5F9', color: '#111827' },
              '',
              '',
              '',
              { text: `${totalMinutes} dk`, bold: true, fontSize: 7.5, fillColor: '#F1F5F9', color: '#111827', alignment: 'center' as const },
              { text: `${totalQuestions}`, bold: true, fontSize: 7.5, fillColor: '#F1F5F9', color: '#111827', alignment: 'center' as const },
              { text: `${planPayload.items.length} görev bloğu`, bold: true, fontSize: 7, fillColor: '#F1F5F9', color: '#374151' },
            ],
          ]
        : []),
    ];

    content.push({
      table: {
        widths: [58, 56, '*', 64, 34, 28, 84],
        headerRows: 1,
        dontBreakRows: true,
        body: planRows,
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
        paddingTop: () => 2.5,
        paddingBottom: () => 2.5,
        paddingLeft: () => 4,
        paddingRight: () => 4,
      },
    });

    // Compact signature row
    content.push({
      margin: [0, 8, 0, 0],
      table: {
        widths: ['*', '*'],
        dontBreakRows: true,
        body: [
          [
            {
              text: `Akademik Koç: ${coachProfile.full_name}   ·   İmza: .............................`,
              fontSize: 7.5,
              color: '#374151',
              margin: [6, 5, 6, 5],
            },
            {
              text: `Öğrenci: ${student.full_name}   ·   Kontrol / İmza: .............................`,
              fontSize: 7.5,
              color: '#374151',
              margin: [6, 5, 6, 5],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
      },
    });
  } else if (reportType === 'ai_exam_xray') {
    const xray = input.aiExamXray;
    content.push(
      buildSectionHeading(
        'Net Avcısı & Deneme Röntgeni Analiz Raporu',
        xray ? `Son ${xray.analyzedExamCount} Deneme Analizi` : `${exams.length} Kayıtlı Deneme`
      )
    );

    if (!xray || !xray.hasExams) {
      content.push({
        text: 'Öğrencinin henüz kayıtlı deneme sınavı bulunmadığı için Net Avcısı analizi oluşturulmadı.',
        fontSize: 9,
        color: COLORS.muted,
        italics: true,
        margin: [0, 8, 0, 12],
      });
    } else {
      content.push({
        margin: [0, 0, 0, 10],
        table: {
          widths: ['*', '*', '*'],
          dontBreakRows: true,
          body: [
            [
              {
                fillColor: '#F0FDFA',
                margin: [8, 8, 8, 8],
                stack: [
                  { text: 'Yükselen Yıldız Ders', fontSize: 7.5, bold: true, color: COLORS.turquoise },
                  { text: xray.risingStarSubject || '—', fontSize: 10, bold: true, color: COLORS.navy, margin: [0, 2, 0, 2] },
                  { text: xray.risingStarDetail || '', fontSize: 8, color: COLORS.muted },
                ],
              },
              {
                fillColor: '#FEF2F2',
                margin: [8, 8, 8, 8],
                stack: [
                  { text: 'Acil Müdahale Dersi', fontSize: 7.5, bold: true, color: COLORS.danger },
                  { text: xray.urgentSubject || '—', fontSize: 10, bold: true, color: COLORS.navy, margin: [0, 2, 0, 2] },
                  { text: xray.urgentDetail || '', fontSize: 8, color: COLORS.muted },
                ],
              },
              {
                fillColor: '#FFFBEB',
                margin: [8, 8, 8, 8],
                stack: [
                  { text: 'Net Kaybı Odağı', fontSize: 7.5, bold: true, color: COLORS.amber },
                  { text: xray.netLossSubject || '—', fontSize: 10, bold: true, color: COLORS.navy, margin: [0, 2, 0, 2] },
                  { text: xray.netLossDetail || '', fontSize: 8, color: COLORS.muted },
                ],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });

      content.push({
        margin: [0, 0, 0, 8],
        table: {
          widths: ['*'],
          body: [
            [
              {
                fillColor: COLORS.bgLight,
                margin: [10, 8, 10, 8],
                stack: [
                  { text: 'Koç & AI Durum Özeti', bold: true, fontSize: 9, color: COLORS.navy, margin: [0, 0, 0, 4] },
                  { text: xray.statusSummary || '—', fontSize: 8.5, color: COLORS.text, lineHeight: 1.4 },
                ],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });

      if (xray.rootCauses.length > 0) {
        content.push({
          text: 'Kök Neden Adayları',
          bold: true,
          fontSize: 9,
          color: COLORS.navy,
          margin: [0, 4, 0, 4],
        });
        content.push({
          ul: xray.rootCauses.map((rc) => ({ text: rc, fontSize: 8.5, color: COLORS.text, margin: [0, 1, 0, 2] })),
          margin: [8, 0, 0, 8],
        });
      }

      if (xray.actionPlan.length > 0) {
        content.push({
          text: 'Öncelikli Aksiyon Planı',
          bold: true,
          fontSize: 9,
          color: COLORS.navy,
          margin: [0, 4, 0, 4],
        });
        content.push({
          ol: xray.actionPlan.map((step) => ({ text: step, fontSize: 8.5, color: COLORS.navy, bold: true, margin: [0, 1, 0, 3] })),
          margin: [8, 0, 0, 8],
        });
      }

      if (xray.coachNotes && xray.coachNotes.trim()) {
        content.push({
          margin: [0, 4, 0, 8],
          table: {
            widths: ['*'],
            body: [
              [
                {
                  fillColor: COLORS.blueSoft,
                  margin: [10, 8, 10, 8],
                  stack: [
                    { text: 'Koç Ek Değerlendirme Notu', bold: true, fontSize: 8.5, color: COLORS.navy, margin: [0, 0, 0, 3] },
                    { text: xray.coachNotes.trim(), fontSize: 8.5, color: COLORS.text, lineHeight: 1.4 },
                  ],
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#BFDBFE',
            vLineColor: () => '#BFDBFE',
          },
        });
      }
    }

    content.push(
      buildSignatureBlock(`Akademik Koç (${coachProfile.full_name})`, `Öğrenci (${student.full_name})`)
    );
  } else if (reportType === 'ai_parent_bulletin') {
    const pb = input.aiParentBulletin;
    content.push(
      buildSectionHeading(
        'Veli Bilgilendirme ve Gelişim Bülteni',
        pb?.activeToneTitle || 'Haftalık Veli Özeti'
      )
    );

    const ms = pb?.drafts?.metricsSummary;
    if (ms) {
      content.push({
        margin: [0, 0, 0, 10],
        table: {
          widths: ['*', '*', '*', '*'],
          dontBreakRows: true,
          body: [
            [
              { text: '7 Gün Çalışma', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
              { text: '7 Gün Soru', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
              { text: 'Görev Disiplini', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
              { text: 'Son Deneme', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
            ],
            [
              { text: `${(ms.weeklyMinutes / 60).toFixed(1)} sa (${ms.weeklyMinutes} dk)`, fontSize: 8.5, bold: true },
              { text: `${ms.weeklyQuestions} soru`, fontSize: 8.5, bold: true },
              {
                text:
                  ms.taskCompletionRate !== null
                    ? `%${ms.taskCompletionRate} (${ms.completedTasksCount}/${ms.totalActiveTasksCount})`
                    : 'Açık görev yok',
                fontSize: 8.5,
                bold: true,
                color: COLORS.turquoise,
              },
              {
                text: ms.latestExamNet !== null ? `${ms.latestExamNet} Net` : 'Deneme yok',
                fontSize: 8.5,
                bold: true,
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    }

    const sections: Array<{ heading: string; body: string }> = [];
    if (pb?.editedContent && pb.editedContent.trim()) {
      sections.push({
        heading: pb.activeToneTitle || 'Veli Bilgilendirme Metni',
        body: pb.editedContent.trim(),
      });
    }
    if (pb?.drafts) {
      const candidateSections = [
        { heading: 'Sıcak & Motive Edici WhatsApp Özeti', body: pb.drafts.whatsappWarm },
        { heading: 'Resmi Veli Görüşme Tutanağı', body: pb.drafts.formalMeeting },
        { heading: 'Aylık Gelişim Karnesi Notu', body: pb.drafts.monthlyReport },
      ];
      for (const sec of candidateSections) {
        if (
          sec.body &&
          sec.body.trim() &&
          !sections.some((s) => s.heading === sec.heading || s.body === sec.body.trim())
        ) {
          sections.push({ heading: sec.heading, body: sec.body.trim() });
        }
      }
    }

    sections.forEach((sec) => {
      content.push({
        margin: [0, 0, 0, 10],
        table: {
          widths: ['*'],
          dontBreakRows: true,
          body: [
            [
              {
                fillColor: COLORS.bgLight,
                margin: [10, 8, 10, 8],
                stack: [
                  { text: sec.heading, bold: true, fontSize: 9, color: COLORS.turquoise, margin: [0, 0, 0, 4] },
                  { text: sec.body, fontSize: 8.5, color: COLORS.text, lineHeight: 1.45 },
                ],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
    });

    content.push(
      buildSignatureBlock(`Sorumlu Koç (${coachProfile.full_name})`, 'Veli Adı Soyadı & İmza')
    );
  } else if (reportType === 'portfolio_exam_analysis') {
    const entries = input.portfolioEntries || [];
    const totalPortfolioExams = entries.reduce((acc, e) => acc + (e.exams?.length || 0), 0);
    const studentsWithExams = entries.filter((e) => (e.exams?.length || 0) > 0);
    const allNets = entries.flatMap((e) => (e.exams || []).map((ex) => ex.total_net));
    const overallAvgNet =
      allNets.length > 0 ? (allNets.reduce((a, b) => a + b, 0) / allNets.length).toFixed(2) : '—';

    content.push(
      buildSectionHeading(
        'Portföy Geneli Deneme Analizi Özeti',
        `${entries.length} Öğrenci · ${totalPortfolioExams} Deneme · Ortalama ${overallAvgNet} Net`
      )
    );
    if (input.portfolioFilterSummary) {
      content.push({
        text: `Aktif Filtre Kapsamı: ${input.portfolioFilterSummary}`,
        fontSize: 8,
        color: COLORS.muted,
        margin: [0, 0, 0, 8],
      });
    }

    const overviewRows: TableCell[][] = [
      [
        { text: 'Öğrenci', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Sınav / Alan', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Son Deneme', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Son Net', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
        { text: 'Önceki Net', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
        { text: 'Değişim', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'right' },
        { text: 'Deneme', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8, alignment: 'center' },
      ],
      ...entries.map((entry) => {
        const sorted = [...(entry.exams || [])].sort((a, b) => b.date.localeCompare(a.date));
        const latest = sorted[0];
        const prev = sorted[1];
        const delta = latest && prev ? latest.total_net - prev.total_net : null;
        return [
          { text: entry.student.full_name, bold: true, fontSize: 8 },
          {
            text: getExamProfileSummaryLabel(entry.student.exam_type || 'YKS', entry.student.ayt_field),
            fontSize: 7.5,
            color: COLORS.muted,
          },
          { text: latest ? `${latest.exam_name}\n(${latest.date})` : 'Deneme yok', fontSize: 7.5 },
          { text: latest ? latest.total_net.toFixed(2) : '—', bold: true, fontSize: 8, alignment: 'right' as const, color: COLORS.blue },
          { text: prev ? prev.total_net.toFixed(2) : '—', fontSize: 8, alignment: 'right' as const },
          {
            text: delta !== null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}` : '—',
            bold: true,
            fontSize: 8,
            alignment: 'right' as const,
            color: delta === null ? COLORS.muted : delta >= 0 ? COLORS.turquoise : COLORS.danger,
          },
          { text: String(sorted.length), fontSize: 8, alignment: 'center' as const },
        ];
      }),
    ];

    content.push({
      margin: [0, 0, 0, 12],
      table: {
        widths: ['*', 82, '*', 46, 48, 46, 40],
        headerRows: 1,
        dontBreakRows: true,
        body: overviewRows,
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
      },
    });

    studentsWithExams.forEach((entry, idx) => {
      const sorted = [...(entry.exams || [])].sort((a, b) => b.date.localeCompare(a.date));
      const latest = sorted[0];
      content.push(
        buildSectionHeading(
          `${idx + 1}. ${entry.student.full_name} — Deneme Geçmişi`,
          `${getExamProfileSummaryLabel(entry.student.exam_type || 'YKS', entry.student.ayt_field)} · ${sorted.length} Deneme`
        )
      );
      const stExamBody: TableCell[][] = [
        [
          { text: 'Tarih', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
          { text: 'Deneme Adı / Oturum', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
          { text: 'D / Y / B', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5, alignment: 'center' },
          { text: 'Net', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5, alignment: 'right' },
          { text: 'Hedef', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5, alignment: 'right' },
        ],
        ...sorted.slice(0, 8).map((ex) => [
          { text: ex.date, fontSize: 7.5 },
          { text: `${ex.exam_name} (${ex.session_label || ex.exam_family})`, fontSize: 7.5 },
          { text: `${ex.total_correct}D / ${ex.total_wrong}Y / ${ex.total_empty}B`, fontSize: 7.5, alignment: 'center' as const },
          { text: ex.total_net.toFixed(2), bold: true, fontSize: 7.5, color: COLORS.blue, alignment: 'right' as const },
          { text: ex.target_net ? ex.target_net.toFixed(2) : '—', fontSize: 7.5, alignment: 'right' as const },
        ]),
      ];
      content.push({
        margin: [0, 0, 0, latest?.branches?.length ? 4 : 10],
        table: {
          widths: [62, '*', 80, 48, 48],
          headerRows: 1,
          dontBreakRows: true,
          body: stExamBody,
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.border,
        },
      });
      if (latest?.branches?.length) {
        content.push({
          text: `Son Deneme Branş Dağılımı (${latest.exam_name}): ${latest.branches.map((b) => `${b.subjectName}: ${b.net.toFixed(2)}`).join(' · ')}`,
          fontSize: 7.5,
          color: COLORS.muted,
          margin: [0, 0, 0, 10],
        });
      }
    });

    content.push(
      buildSignatureBlock(`Sorumlu Akademik Koç (${coachProfile.full_name})`, 'Kurum / Portföy Onayı')
    );
  } else if (reportType === 'portfolio_meetings_bundle') {
    const entries = input.portfolioEntries || [];
    const totalMeetings = entries.reduce((acc, e) => acc + (e.parentMeetings?.length || 0), 0);
    const totalBranchEvals = entries.reduce((acc, e) => acc + (e.branchEvaluations?.length || 0), 0);

    content.push(
      buildSectionHeading(
        'Portföy Geneli Veli ve Branş Görüşmeleri Raporu',
        `${entries.length} Öğrenci · ${totalMeetings} Veli Görüşmesi · ${totalBranchEvals} Branş Değerlendirmesi`
      )
    );
    if (input.portfolioFilterSummary) {
      content.push({
        text: `Aktif Filtre Kapsamı: ${input.portfolioFilterSummary}`,
        fontSize: 8,
        color: COLORS.muted,
        margin: [0, 0, 0, 8],
      });
    }

    entries.forEach((entry, idx) => {
      const mList = [...(entry.parentMeetings || [])].sort((a, b) =>
        b.meeting_date.localeCompare(a.meeting_date)
      );
      const bList = entry.branchEvaluations || [];

      content.push(
        buildSectionHeading(
          `${idx + 1}. ${entry.student.full_name}`,
          `${getExamProfileSummaryLabel(entry.student.exam_type || 'YKS', entry.student.ayt_field)} · ${mList.length} Veli Görüşmesi · ${bList.length} Branş Değerlendirmesi`
        )
      );

      if (mList.length > 0) {
        const mBody: TableCell[][] = [
          [
            { text: 'Tarih', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
            { text: 'Veli / Yöntem', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
            { text: 'Durum', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
            { text: 'Amaç & Alınan Kararlar', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
          ],
          ...mList.map((m) => [
            { text: `${m.meeting_date}\n${m.meeting_time}`, fontSize: 7.5 },
            { text: `${formatMeetingParticipantLabel(m)}\n${m.method}`, fontSize: 7.5 },
            { text: m.status, bold: true, fontSize: 7.5 },
            {
              text: [m.purpose, m.agreed_decisions ? `Karar: ${m.agreed_decisions}` : '', m.next_steps ? `Takip: ${m.next_steps}` : '']
                .filter(Boolean)
                .join(' · '),
              fontSize: 7.5,
            },
          ]),
        ];
        content.push({
          margin: [0, 0, 0, 6],
          table: {
            widths: [60, 115, 72, '*'],
            headerRows: 1,
            dontBreakRows: true,
            body: mBody,
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => COLORS.border,
            vLineColor: () => COLORS.border,
          },
        });
      } else {
        content.push({
          text: 'Seçili kapsamda veli görüşmesi kaydı bulunmuyor.',
          fontSize: 7.5,
          color: COLORS.muted,
          margin: [0, 0, 0, 6],
        });
      }

      if (bList.length > 0) {
        const bBody: TableCell[][] = [
          [
            { text: 'Branş', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
            { text: 'Branş Öğretmeni', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
            { text: 'Tarih', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
            { text: 'Öne Çıkan Değerlendirme', bold: true, fillColor: '#F1F5F9', color: COLORS.navy, fontSize: 7.5 },
          ],
          ...bList.map((ev) => [
            { text: ev.branch_name, bold: true, fontSize: 7.5 },
            { text: ev.teacher_name || 'Belirtilmedi', fontSize: 7.5 },
            { text: ev.meeting_date || ev.evaluated_at || '—', fontSize: 7.5 },
            {
              text: [ev.strengths ? `Güçlü: ${ev.strengths}` : '', ev.recommendations ? `Öneri: ${ev.recommendations}` : '', ev.general_comment]
                .filter(Boolean)
                .join(' · ') || '—',
              fontSize: 7.5,
            },
          ]),
        ];
        content.push({
          margin: [0, 0, 0, 10],
          table: {
            widths: [85, 95, 60, '*'],
            headerRows: 1,
            dontBreakRows: true,
            body: bBody,
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => COLORS.border,
            vLineColor: () => COLORS.border,
          },
        });
      }
    });

    content.push(
      buildSignatureBlock(`Sorumlu Akademik Koç (${coachProfile.full_name})`, 'Kurum / Portföy Onayı')
    );
  } else {
    // development_tracking (Öğrenci Gelişim Takip Formu)
    content.push(buildSectionHeading('Haftalık / Dönemlik Öğrenci Gelişim Takip Formu'));
    const taskRows: TableCell[][] = [
      [
        { text: 'Görev / Çalışma Başlığı', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Branş', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Teslim Tarihi', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Durum', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
        { text: 'Koç Notu', bold: true, fillColor: COLORS.navy, color: '#FFFFFF', fontSize: 8 },
      ],
      ...(tasks.length > 0
        ? tasks.slice(0, 15).map((t) => [
            { text: t.title, fontSize: 8 },
            { text: t.subject, fontSize: 8 },
            { text: t.due_date, fontSize: 8 },
            { text: t.status || (t.completed ? 'Tamamlandı' : 'Bekliyor'), fontSize: 8, bold: true },
            { text: t.coach_note || '—', fontSize: 8, color: COLORS.muted },
          ])
        : [
            [
              { text: 'Henüz atanmış görev bulunmuyor.', colSpan: 5, fontSize: 8.5, color: COLORS.muted, alignment: 'center' as const },
              '',
              '',
              '',
              '',
            ],
          ]),
    ];

    content.push({
      table: {
        widths: ['*', 68, 62, 68, 120],
        headerRows: 1,
        dontBreakRows: true,
        body: taskRows,
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
      },
    });

    content.push(
      buildSignatureBlock(`Akademik Koç (${coachProfile.full_name})`, `Öğrenci (${student.full_name})`, 'Veli Bilgisi')
    );
  }

  const isCompactParentMeeting = reportType === 'parent_meeting';
  const badgeSvg = createMahfazaBadgeSvg();

  const docDefinition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: isCompactParentMeeting ? [20, 34, 20, 20] : [32, 68, 32, 42],
    info: {
      title: `${title} — ${student.full_name}`,
      author: coachProfile.full_name,
      subject: 'Mahfaza.co Akademik Koçluk Ekosistemi',
    },
    header: (currentPage) => {
      if (reportType === '360_profile' && currentPage === 1) {
        return { text: '' };
      }
      if (isCompactParentMeeting) {
        return {
          margin: [20, 7, 20, 3],
          columns: [
            logoPng
              ? { image: logoPng, width: 110, margin: [0, 0, 0, 0] }
              : { svg: createMahfazaOfficialLogoSvg(110, 22), width: 110, height: 22 },
            {
              stack: [
                { text: title, bold: true, fontSize: 8.5, color: COLORS.navy, alignment: 'right' },
                { text: `Düzenleme Tarihi: ${generatedDate}`, fontSize: 6.8, color: COLORS.muted, alignment: 'right' },
              ],
            },
          ],
        };
      }
      return {
        margin: [32, 18, 32, 8],
        columns: [
          logoPng
            ? { image: logoPng, width: 120 }
            : { text: 'MAHFAZA.CO', bold: true, fontSize: 13, color: COLORS.navy },
          {
            stack: [
              { text: title, bold: true, fontSize: 9.5, color: COLORS.navy, alignment: 'right' },
              { text: `Düzenleme Tarihi: ${generatedDate}`, fontSize: 8, color: COLORS.muted, alignment: 'right' },
            ],
          },
        ],
      };
    },
    footer: (currentPage, pageCount) => ({
      margin: isCompactParentMeeting ? [20, 4, 20, 6] : [32, 8, 32, 12],
      columns: [
        {
          text:
            reportType === 'portfolio_exam_analysis' || reportType === 'portfolio_meetings_bundle'
              ? `Mahfaza.co 2.0 · Portföy Raporu · Koç: ${coachProfile.full_name}`
              : `Mahfaza.co · Akademik Gelişim Belgesi · Öğrenci: ${student.full_name}`,
          fontSize: isCompactParentMeeting ? 6.5 : 7.5,
          color: COLORS.muted,
        },
        {
          text: `Sayfa ${currentPage} / ${pageCount}`,
          fontSize: isCompactParentMeeting ? 6.5 : 7.5,
          bold: true,
          color: COLORS.navy,
          alignment: 'right',
        },
      ],
    }),
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9,
      color: COLORS.text,
    },
    content,
  };

  return {
    docDefinition,
    fileName: fileNames[reportType],
    title,
  };
}

export async function generateVerifiedPdfBlob(
  reportType: MahfazaPdfReportType,
  input: PdfGenerationInput
): Promise<{ blob: Blob; fileName: string; title: string; byteLength: number }> {
  const { docDefinition, fileName, title } = await buildPdfDocumentDefinition(reportType, input);
  const pm = getPdfMake();
  const rawBuffer = await pm.createPdf(docDefinition).getBuffer();
  const bytes = rawBuffer instanceof Uint8Array ? rawBuffer : new Uint8Array(rawBuffer);

  if (!bytes || bytes.byteLength < 5) {
    throw new Error('Oluşturulan PDF ikili verisi boş.');
  }
  const headerSig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
  if (headerSig !== '%PDF-') {
    throw new Error(`Geçersiz PDF başlık imzası: ${headerSig}`);
  }

  const normalizedBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(normalizedBuffer).set(bytes);
  const blob = new Blob([normalizedBuffer], { type: 'application/pdf' });
  if (blob.size === 0 || blob.type !== 'application/pdf') {
    throw new Error('PDF Blob doğrulanamadı.');
  }

  return { blob, fileName, title, byteLength: bytes.byteLength };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

export function printPdfBlobSafely(blob: Blob, fallbackFileName: string): { printed: boolean } {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { printed: false };
  }
  const objectUrl = URL.createObjectURL(blob);
  const isMobileUa =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  if (isMobileUa) {
    // Mobil tarayıcıların çoğu iframe içi PDF yazdırmayı boş açar; doğrudan indirme veya sistem paylaşımı daha güvenlidir.
    triggerBlobDownload(blob, fallbackFileName);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2500);
    return { printed: false };
  }

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.src = objectUrl;
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        triggerBlobDownload(blob, fallbackFileName);
      }
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(objectUrl);
      }, 45_000);
    };
    document.body.appendChild(iframe);
    return { printed: true };
  } catch {
    triggerBlobDownload(blob, fallbackFileName);
    URL.revokeObjectURL(objectUrl);
    return { printed: false };
  }
}

export async function downloadCoachPdfReport(
  reportType: MahfazaPdfReportType,
  input: PdfGenerationInput
): Promise<{ ok: boolean; fileName: string; byteLength?: number }> {
  const { blob, fileName, byteLength } = await generateVerifiedPdfBlob(reportType, input);
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    triggerBlobDownload(blob, fileName);
    return { ok: true, fileName, byteLength };
  }
  const { docDefinition } = await buildPdfDocumentDefinition(reportType, input);
  const pm = getPdfMake();
  pm.createPdf(docDefinition).download(fileName);
  return { ok: true, fileName, byteLength };
}

export async function generatePdfBinaryForVerification(
  reportType: MahfazaPdfReportType,
  input: PdfGenerationInput
): Promise<{ bytes: Uint8Array; fileName: string; title: string }> {
  const { docDefinition, fileName, title } = await buildPdfDocumentDefinition(reportType, input);
  const pm = getPdfMake();
  const bytes = await pm.createPdf(docDefinition).getBuffer();
  return { bytes, fileName, title };
}
