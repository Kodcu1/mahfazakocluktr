import { CoachingBoxField } from '../types';

export type NetCalculatorExam = 'YKS' | 'LGS' | 'KPSS';
export type YksAytField = 'EA' | 'SAY' | 'SOZ' | 'YDT';

export interface NetCalculatorSubject {
  id: string;
  name: string;
  shortName: string;
  maxQuestions: number;
}

export interface NetCalculatorSectionGroup {
  id: string;
  title: string;
  subtitle: string;
  totalQuestions: number;
  subjects: NetCalculatorSubject[];
}

export interface SubjectAnswerCount {
  correct: number;
  wrong: number;
}

export interface SubjectCalculatedMetrics {
  correct: number;
  wrong: number;
  blank: number;
  net: number;
}

export interface SectionCalculatedSummary {
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalBlank: number;
  totalNet: number;
}

export interface WizardExamTrackPrefill {
  examType: 'YKS' | 'LGS' | 'KPSS';
  boxField?: CoachingBoxField;
  trackLabel: string;
  targetUniversity?: string;
  targetDepartment?: string;
  targetSummaryLabel?: string;
}

export const NET_CALCULATOR_EXAM_META: Record<
  NetCalculatorExam,
  {
    id: NetCalculatorExam;
    tabLabel: string;
    shortLabel: string;
    penaltyDivisor: 3 | 4;
    ruleLabel: string;
    formulaText: string;
  }
> = {
  YKS: {
    id: 'YKS',
    tabLabel: 'YKS (TYT + AYT)',
    shortLabel: 'YKS',
    penaltyDivisor: 4,
    ruleLabel: '4 Yanlış 1 Doğruyu Götürür',
    formulaText: 'Net = Doğru − (Yanlış ÷ 4)',
  },
  LGS: {
    id: 'LGS',
    tabLabel: 'LGS',
    shortLabel: 'LGS',
    penaltyDivisor: 3,
    ruleLabel: '3 Yanlış 1 Doğruyu Götürür',
    formulaText: 'Net = Doğru − (Yanlış ÷ 3)',
  },
  KPSS: {
    id: 'KPSS',
    tabLabel: 'KPSS',
    shortLabel: 'KPSS',
    penaltyDivisor: 4,
    ruleLabel: '4 Yanlış 1 Doğruyu Götürür',
    formulaText: 'Net = Doğru − (Yanlış ÷ 4)',
  },
};

export const YKS_AYT_FIELD_OPTIONS: Array<{
  id: YksAytField;
  label: string;
  shortLabel: string;
}> = [
  { id: 'EA', label: 'Eşit Ağırlık', shortLabel: 'EA' },
  { id: 'SAY', label: 'Sayısal', shortLabel: 'SAY' },
  { id: 'SOZ', label: 'Sözel', shortLabel: 'SÖZ' },
  { id: 'YDT', label: 'YDT', shortLabel: 'YDT' },
];

const YKS_TYT_SECTION: NetCalculatorSectionGroup = {
  id: 'yks-tyt',
  title: 'TYT — Temel Yeterlilik Testi',
  subtitle: '120 Soru · Tüm alanlar için ortak oturum',
  totalQuestions: 120,
  subjects: [
    { id: 'tyt-turkce', name: 'Türkçe', shortName: 'Türkçe', maxQuestions: 40 },
    { id: 'tyt-sosyal', name: 'Sosyal Bilimler', shortName: 'Sosyal', maxQuestions: 20 },
    { id: 'tyt-matematik', name: 'Temel Matematik', shortName: 'Matematik', maxQuestions: 40 },
    { id: 'tyt-fen', name: 'Fen Bilimleri', shortName: 'Fen', maxQuestions: 20 },
  ],
};

const YKS_AYT_SECTIONS_BY_FIELD: Record<YksAytField, NetCalculatorSectionGroup> = {
  EA: {
    id: 'yks-ayt-ea',
    title: 'AYT — Eşit Ağırlık',
    subtitle: '80 Soru · Edebiyat-Sosyal-1 ve Matematik',
    totalQuestions: 80,
    subjects: [
      {
        id: 'ayt-ea-edebiyat-sos1',
        name: 'Türk Dili ve Edebiyatı - Sosyal Bilimler-1',
        shortName: 'Edebiyat-Sosyal-1',
        maxQuestions: 40,
      },
      { id: 'ayt-ea-matematik', name: 'Matematik', shortName: 'Matematik', maxQuestions: 40 },
    ],
  },
  SAY: {
    id: 'yks-ayt-say',
    title: 'AYT — Sayısal',
    subtitle: '80 Soru · Matematik ve Fen Bilimleri',
    totalQuestions: 80,
    subjects: [
      { id: 'ayt-say-matematik', name: 'Matematik', shortName: 'Matematik', maxQuestions: 40 },
      { id: 'ayt-say-fen', name: 'Fen Bilimleri', shortName: 'Fen Bilimleri', maxQuestions: 40 },
    ],
  },
  SOZ: {
    id: 'yks-ayt-soz',
    title: 'AYT — Sözel',
    subtitle: '80 Soru · Edebiyat-Sosyal-1 ve Sosyal Bilimler-2',
    totalQuestions: 80,
    subjects: [
      {
        id: 'ayt-soz-edebiyat-sos1',
        name: 'Edebiyat - Sosyal-1',
        shortName: 'Edebiyat-Sosyal-1',
        maxQuestions: 40,
      },
      {
        id: 'ayt-soz-sos2',
        name: 'Sosyal Bilimler-2',
        shortName: 'Sosyal Bilimler-2',
        maxQuestions: 40,
      },
    ],
  },
  YDT: {
    id: 'yks-ayt-ydt',
    title: 'YDT — Yabancı Dil Testi',
    subtitle: '80 Soru · Yabancı Dil oturumu',
    totalQuestions: 80,
    subjects: [
      {
        id: 'ayt-ydt-dil',
        name: 'Yabancı Dil Testi',
        shortName: 'Yabancı Dil',
        maxQuestions: 80,
      },
    ],
  },
};

const LGS_SECTIONS: NetCalculatorSectionGroup[] = [
  {
    id: 'lgs-sozel',
    title: 'Sözel Bölüm',
    subtitle: '50 Soru · 1. Oturum',
    totalQuestions: 50,
    subjects: [
      { id: 'lgs-turkce', name: 'Türkçe', shortName: 'Türkçe', maxQuestions: 20 },
      {
        id: 'lgs-inkilap',
        name: 'T.C. İnkılap Tarihi ve Atatürkçülük',
        shortName: 'İnkılap Tarihi',
        maxQuestions: 10,
      },
      {
        id: 'lgs-din',
        name: 'Din Kültürü ve Ahlak Bilgisi',
        shortName: 'Din Kültürü',
        maxQuestions: 10,
      },
      { id: 'lgs-dil', name: 'Yabancı Dil', shortName: 'Yabancı Dil', maxQuestions: 10 },
    ],
  },
  {
    id: 'lgs-sayisal',
    title: 'Sayısal Bölüm',
    subtitle: '40 Soru · 2. Oturum',
    totalQuestions: 40,
    subjects: [
      { id: 'lgs-matematik', name: 'Matematik', shortName: 'Matematik', maxQuestions: 20 },
      { id: 'lgs-fen', name: 'Fen Bilimleri', shortName: 'Fen Bilimleri', maxQuestions: 20 },
    ],
  },
];

const KPSS_SECTIONS: NetCalculatorSectionGroup[] = [
  {
    id: 'kpss-gy',
    title: 'Genel Yetenek',
    subtitle: '60 Soru · Türkçe ve Matematik',
    totalQuestions: 60,
    subjects: [
      { id: 'kpss-turkce', name: 'Türkçe', shortName: 'Türkçe', maxQuestions: 30 },
      { id: 'kpss-matematik', name: 'Matematik', shortName: 'Matematik', maxQuestions: 30 },
    ],
  },
  {
    id: 'kpss-gk',
    title: 'Genel Kültür',
    subtitle: '60 Soru · Tarih, Coğrafya ve Vatandaşlık',
    totalQuestions: 60,
    subjects: [
      { id: 'kpss-tarih', name: 'Tarih', shortName: 'Tarih', maxQuestions: 27 },
      { id: 'kpss-cografya', name: 'Coğrafya', shortName: 'Coğrafya', maxQuestions: 18 },
      {
        id: 'kpss-vatandaslik',
        name: 'Vatandaşlık & Güncel Bilgiler',
        shortName: 'Vatandaşlık',
        maxQuestions: 15,
      },
    ],
  },
];

export function getSectionsForExam(
  exam: NetCalculatorExam,
  yksField: YksAytField
): NetCalculatorSectionGroup[] {
  if (exam === 'YKS') {
    return [YKS_TYT_SECTION, YKS_AYT_SECTIONS_BY_FIELD[yksField]];
  }
  if (exam === 'LGS') {
    return LGS_SECTIONS;
  }
  return KPSS_SECTIONS;
}

export function getPenaltyDivisorForExam(exam: NetCalculatorExam): 3 | 4 {
  return NET_CALCULATOR_EXAM_META[exam].penaltyDivisor;
}

export function sanitizeNonNegativeInt(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.floor(raw);
  }
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  // Strip any minus sign or non-digit characters so negative values are never accepted
  const digitsOnly = trimmed.replace(/[^0-9]/g, '');
  if (!digitsOnly) return 0;
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/**
 * Clamps the updated count (correct or wrong) so:
 * - Neither value is negative
 * - correct + wrong <= maxQuestions
 * Preserves the untouched field and bounds the edited field to remaining question capacity.
 */
export function clampSubjectCounts(
  changedField: 'correct' | 'wrong',
  rawValue: string | number,
  current: SubjectAnswerCount,
  maxQuestions: number
): SubjectAnswerCount {
  const safeMax = Math.max(0, Math.floor(maxQuestions));
  const safeCurrentCorrect = Math.min(safeMax, Math.max(0, Math.floor(current.correct || 0)));
  const safeCurrentWrong = Math.min(
    Math.max(0, safeMax - safeCurrentCorrect),
    Math.max(0, Math.floor(current.wrong || 0))
  );

  const incoming = sanitizeNonNegativeInt(rawValue);

  if (changedField === 'correct') {
    const allowedCorrect = Math.max(0, safeMax - safeCurrentWrong);
    return {
      correct: Math.min(incoming, allowedCorrect),
      wrong: safeCurrentWrong,
    };
  }

  const allowedWrong = Math.max(0, safeMax - safeCurrentCorrect);
  return {
    correct: safeCurrentCorrect,
    wrong: Math.min(incoming, allowedWrong),
  };
}

export function calculateSubjectMetrics(
  count: SubjectAnswerCount | undefined,
  maxQuestions: number,
  penaltyDivisor: 3 | 4
): SubjectCalculatedMetrics {
  const safeMax = Math.max(0, Math.floor(maxQuestions));
  const correct = Math.min(safeMax, Math.max(0, Math.floor(count?.correct || 0)));
  const wrong = Math.min(
    Math.max(0, safeMax - correct),
    Math.max(0, Math.floor(count?.wrong || 0))
  );
  const blank = Math.max(0, safeMax - correct - wrong);
  const rawNet = correct - wrong / penaltyDivisor;
  // Avoid IEEE-754 negative zero (-0)
  const net = Object.is(rawNet, -0) ? 0 : rawNet;
  return { correct, wrong, blank, net };
}

export function calculateSectionSummary(
  section: NetCalculatorSectionGroup,
  countsById: Record<string, SubjectAnswerCount>,
  penaltyDivisor: 3 | 4
): SectionCalculatedSummary {
  let totalQuestions = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalBlank = 0;
  let totalNet = 0;

  for (const subject of section.subjects) {
    const metrics = calculateSubjectMetrics(
      countsById[subject.id],
      subject.maxQuestions,
      penaltyDivisor
    );
    totalQuestions += subject.maxQuestions;
    totalCorrect += metrics.correct;
    totalWrong += metrics.wrong;
    totalBlank += metrics.blank;
    totalNet += metrics.net;
  }

  return {
    totalQuestions,
    totalCorrect,
    totalWrong,
    totalBlank,
    totalNet: Object.is(totalNet, -0) ? 0 : totalNet,
  };
}

export function formatNetTr(net: number): string {
  const safe = Number.isFinite(net) ? (Object.is(net, -0) ? 0 : net) : 0;
  return safe.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function resolveWizardExamTrack(
  exam: NetCalculatorExam,
  yksField: YksAytField
): WizardExamTrackPrefill {
  if (exam === 'LGS') {
    return {
      examType: 'LGS',
      trackLabel: 'LGS',
    };
  }
  if (exam === 'KPSS') {
    return {
      examType: 'KPSS',
      boxField: 'KPSS',
      trackLabel: 'KPSS',
    };
  }
  if (yksField === 'EA') {
    return {
      examType: 'YKS',
      boxField: 'EA',
      trackLabel: 'YKS Eşit Ağırlık',
    };
  }
  if (yksField === 'SAY') {
    return {
      examType: 'YKS',
      boxField: 'SAY',
      trackLabel: 'YKS Sayısal',
    };
  }
  if (yksField === 'SOZ') {
    return {
      examType: 'YKS',
      boxField: 'SOZ',
      trackLabel: 'YKS Sözel',
    };
  }
  return {
    examType: 'YKS',
    boxField: 'SOZ',
    trackLabel: 'YKS YDT',
  };
}
