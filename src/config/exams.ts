import {
  AytField,
  BranchScore,
  BranchTeacherEvaluation,
  ExamFamily,
  ExamResult,
  ExamType,
} from '../types';

export interface BranchDefinition {
  id: string;
  name: string;
  questionCount: number;
}

export interface ExamConfig {
  family: ExamFamily;
  label: string;
  shortLabel: string;
  sessionLabel: string;
  penaltyDivisor: number; // Resmi kural: LGS = 3 (3 yanlış 1 doğruyu götürür), YKS & KPSS = 4
  ruleNote: string;
  branches: BranchDefinition[];
  aytFieldOptions?: {
    id: AytField;
    label: string;
    branches: BranchDefinition[];
  }[];
}

export const EXAM_CONFIGS: Record<ExamFamily, ExamConfig> = {
  LGS: {
    family: 'LGS',
    label: 'LGS (Liselere Geçiş Sistemi)',
    shortLabel: 'LGS',
    sessionLabel: 'Sözel + Sayısal (Tek Gün)',
    penaltyDivisor: 3,
    ruleNote: 'MEB Resmî Kuralı: 3 yanlış 1 doğruyu götürür (Net = D - Y / 3).',
    branches: [
      { id: 'lgs-turkce', name: 'Türkçe', questionCount: 20 },
      { id: 'lgs-inkilap', name: 'T.C. İnkılap Tarihi ve Atatürkçülük', questionCount: 10 },
      { id: 'lgs-din', name: 'Din Kültürü ve Ahlak Bilgisi', questionCount: 10 },
      { id: 'lgs-ingilizce', name: 'Yabancı Dil (İngilizce)', questionCount: 10 },
      { id: 'lgs-matematik', name: 'Matematik', questionCount: 20 },
      { id: 'lgs-fen', name: 'Fen Bilimleri', questionCount: 20 },
    ],
  },
  YKS_TYT: {
    family: 'YKS_TYT',
    label: 'YKS — TYT (Temel Yeterlilik Testi)',
    shortLabel: 'YKS TYT',
    sessionLabel: '1. Oturum (TYT)',
    penaltyDivisor: 4,
    ruleNote: 'ÖSYM Resmî Kuralı: 4 yanlış 1 doğruyu götürür (Net = D - Y / 4).',
    branches: [
      { id: 'tyt-turkce', name: 'Türkçe', questionCount: 40 },
      { id: 'tyt-sosyal', name: 'Sosyal Bilimler', questionCount: 20 },
      { id: 'tyt-matematik', name: 'Temel Matematik', questionCount: 40 },
      { id: 'tyt-fen', name: 'Fen Bilimleri', questionCount: 20 },
    ],
  },
  YKS_AYT: {
    family: 'YKS_AYT',
    label: 'YKS — AYT / YDT (Alan Yeterlilik)',
    shortLabel: 'YKS AYT',
    sessionLabel: '2. Oturum (AYT / YDT)',
    penaltyDivisor: 4,
    ruleNote: 'ÖSYM Resmî Kuralı: 4 yanlış 1 doğruyu götürür (Net = D - Y / 4).',
    branches: [
      { id: 'ayt-matematik', name: 'Matematik', questionCount: 40 },
      { id: 'ayt-fizik', name: 'Fizik', questionCount: 14 },
      { id: 'ayt-kimya', name: 'Kimya', questionCount: 13 },
      { id: 'ayt-biyoloji', name: 'Biyoloji', questionCount: 13 },
    ],
    aytFieldOptions: [
      {
        id: 'sayisal',
        label: 'Sayısal (MF)',
        branches: [
          { id: 'ayt-matematik', name: 'Matematik', questionCount: 40 },
          { id: 'ayt-fizik', name: 'Fizik', questionCount: 14 },
          { id: 'ayt-kimya', name: 'Kimya', questionCount: 13 },
          { id: 'ayt-biyoloji', name: 'Biyoloji', questionCount: 13 },
        ],
      },
      {
        id: 'esit_agirlik',
        label: 'Eşit Ağırlık (TM)',
        branches: [
          { id: 'ayt-matematik', name: 'Matematik', questionCount: 40 },
          { id: 'ayt-edebiyat', name: 'Türk Dili ve Edebiyatı', questionCount: 24 },
          { id: 'ayt-tarih1', name: 'Tarih-1', questionCount: 10 },
          { id: 'ayt-cografya1', name: 'Coğrafya-1', questionCount: 6 },
        ],
      },
      {
        id: 'sozel',
        label: 'Sözel (TS)',
        branches: [
          { id: 'ayt-edebiyat', name: 'Türk Dili ve Edebiyatı', questionCount: 24 },
          { id: 'ayt-tarih1', name: 'Tarih-1', questionCount: 10 },
          { id: 'ayt-cografya1', name: 'Coğrafya-1', questionCount: 6 },
          { id: 'ayt-tarih2', name: 'Tarih-2', questionCount: 11 },
          { id: 'ayt-cografya2', name: 'Coğrafya-2', questionCount: 11 },
          { id: 'ayt-felsefe', name: 'Felsefe Grubu', questionCount: 12 },
          { id: 'ayt-din', name: 'Din Kültürü ve Ahlak Bilgisi', questionCount: 6 },
        ],
      },
      {
        id: 'dil',
        label: 'Yabancı Dil (YDT)',
        branches: [{ id: 'ydt-dil', name: 'Yabancı Dil Testi (YDT)', questionCount: 80 }],
      },
    ],
  },
  KPSS_GYGK: {
    family: 'KPSS_GYGK',
    label: 'KPSS — Genel Yetenek & Genel Kültür',
    shortLabel: 'KPSS GY-GK',
    sessionLabel: 'Sabah Oturumu (GY-GK)',
    penaltyDivisor: 4,
    ruleNote: 'ÖSYM Resmî Kuralı: 4 yanlış 1 doğruyu götürür (Net = D - Y / 4).',
    branches: [
      { id: 'kpss-turkce', name: 'Türkçe (GY)', questionCount: 30 },
      { id: 'kpss-matematik', name: 'Matematik (GY)', questionCount: 30 },
      { id: 'kpss-tarih', name: 'Tarih (GK)', questionCount: 27 },
      { id: 'kpss-cografya', name: 'Coğrafya (GK)', questionCount: 18 },
      { id: 'kpss-vatandaslik', name: 'Vatandaşlık & Güncel (GK)', questionCount: 15 },
    ],
  },
  KPSS_EGITIM: {
    family: 'KPSS_EGITIM',
    label: 'KPSS — Eğitim Bilimleri',
    shortLabel: 'KPSS Eğitim',
    sessionLabel: 'Öğleden Sonra Oturumu (Eğitim Bilimleri)',
    penaltyDivisor: 4,
    ruleNote: 'ÖSYM Resmî Kuralı: 4 yanlış 1 doğruyu götürür (Net = D - Y / 4).',
    branches: [
      { id: 'kpss-egitim-gelisim', name: 'Gelişim ve Öğrenme Psikolojisi', questionCount: 22 },
      { id: 'kpss-egitim-rehberlik', name: 'Rehberlik ve Özel Eğitim', questionCount: 12 },
      { id: 'kpss-egitim-olcme', name: 'Ölçme ve Değerlendirme', questionCount: 12 },
      { id: 'kpss-egitim-program', name: 'Program Geliştirme & Öğretim Yöntemleri', questionCount: 34 },
    ],
  },
};

export function getDefaultExamFamilyFromProfile(examType: ExamType): ExamFamily {
  if (examType === 'LGS') return 'LGS';
  if (examType === 'KPSS') return 'KPSS_GYGK';
  return 'YKS_TYT';
}

export function getAllowedExamFamiliesForType(examType: ExamType): ExamFamily[] {
  if (examType === 'LGS') return ['LGS', 'YKS_TYT', 'YKS_AYT', 'KPSS_GYGK', 'KPSS_EGITIM'];
  if (examType === 'KPSS') return ['KPSS_GYGK', 'KPSS_EGITIM', 'YKS_TYT', 'YKS_AYT', 'LGS'];
  return ['YKS_TYT', 'YKS_AYT', 'LGS', 'KPSS_GYGK', 'KPSS_EGITIM'];
}

export function getBranchesForExam(family: ExamFamily, aytField: AytField = 'sayisal'): BranchDefinition[] {
  const config = EXAM_CONFIGS[family];
  if (family === 'YKS_AYT' && config.aytFieldOptions) {
    const found = config.aytFieldOptions.find((f) => f.id === aytField);
    if (found) return found.branches;
  }
  return config.branches;
}

export function roundNet(val: number): number {
  return Math.round(val * 100) / 100;
}

export function calculateBranchStats(
  questionCount: number,
  correct: number,
  wrong: number,
  penaltyDivisor: number
): { empty: number; net: number; accuracyPercent: number } {
  const empty = Math.max(0, questionCount - correct - wrong);
  const net = roundNet(correct - wrong / penaltyDivisor);
  const accuracyPercent = questionCount > 0 ? Math.max(0, Math.round((net / questionCount) * 100)) : 0;
  return { empty, net, accuracyPercent };
}

export interface BranchInputDraft {
  subjectId: string;
  subjectName: string;
  questionCount: number;
  correctRaw: string;
  wrongRaw: string;
}

export interface ExamValidationResult {
  valid: boolean;
  errors: string[];
  branchErrors: Record<string, string>;
  computedBranches: BranchScore[];
  totals: {
    questions: number;
    correct: number;
    wrong: number;
    empty: number;
    net: number;
  };
}

/**
 * Boş bırakılan doğru/yanlış giriş alanı "0" olarak yorumlanır.
 * Ondalıklı, negatif veya soru sayısını aşan değerler kesinlikle reddedilir.
 */
export function validateExamEntry(params: {
  examName: string;
  date: string;
  family: ExamFamily;
  sessionLabel: string;
  branchDrafts: BranchInputDraft[];
  existingExams: ExamResult[];
  editingExamId?: string | null;
}): ExamValidationResult {
  const errors: string[] = [];
  const branchErrors: Record<string, string> = {};
  const config = EXAM_CONFIGS[params.family];

  const cleanName = params.examName.trim();
  if (cleanName.length < 3) {
    errors.push('Deneme adı en az 3 karakter olmalıdır.');
  }
  if (!params.date) {
    errors.push('Deneme tarihi seçilmelidir.');
  }

  // Duplicate check (same name + date + family)
  const duplicate = params.existingExams.find(
    (ex) =>
      ex.id !== params.editingExamId &&
      ex.exam_name.trim().toLowerCase() === cleanName.toLowerCase() &&
      ex.date === params.date &&
      ex.exam_family === params.family
  );
  if (duplicate) {
    errors.push('Aynı ad, tarih ve sınav türünde mükerrer bir deneme kaydı zaten mevcut.');
  }

  let totalQuestions = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalEmpty = 0;
  let totalNet = 0;
  const computedBranches: BranchScore[] = [];

  for (const b of params.branchDrafts) {
    const cStr = b.correctRaw.trim();
    const wStr = b.wrongRaw.trim();

    if ((cStr !== '' && !/^\d+$/.test(cStr)) || (wStr !== '' && !/^\d+$/.test(wStr))) {
      branchErrors[b.subjectId] = `${b.subjectName}: Doğru ve yanlış değerleri yalnızca tam sayı olabilir (ondalıklı veya negatif girilemez).`;
      continue;
    }

    const correct = cStr === '' ? 0 : parseInt(cStr, 10);
    const wrong = wStr === '' ? 0 : parseInt(wStr, 10);

    if (correct < 0 || wrong < 0) {
      branchErrors[b.subjectId] = `${b.subjectName}: Negatif değer girilemez.`;
      continue;
    }
    if (correct + wrong > b.questionCount) {
      branchErrors[b.subjectId] = `${b.subjectName}: Doğru + Yanlış (${correct + wrong}), toplam soru sayısını (${b.questionCount}) aşamaz.`;
      continue;
    }

    const stats = calculateBranchStats(b.questionCount, correct, wrong, config.penaltyDivisor);
    if (stats.empty < 0) {
      branchErrors[b.subjectId] = `${b.subjectName}: Boş sayısı negatif olamaz.`;
      continue;
    }

    totalQuestions += b.questionCount;
    totalCorrect += correct;
    totalWrong += wrong;
    totalEmpty += stats.empty;
    totalNet = roundNet(totalNet + stats.net);

    computedBranches.push({
      subjectId: b.subjectId,
      subjectName: b.subjectName,
      questionCount: b.questionCount,
      correct,
      wrong,
      empty: stats.empty,
      net: stats.net,
      accuracyPercent: stats.accuracyPercent,
    });
  }

  Object.values(branchErrors).forEach((msg) => errors.push(msg));

  if (errors.length === 0 && totalCorrect + totalWrong === 0) {
    errors.push('En az bir branşta doğru veya yanlış sayısı girmelisiniz.');
  }

  return {
    valid: errors.length === 0,
    errors,
    branchErrors,
    computedBranches,
    totals: {
      questions: totalQuestions,
      correct: totalCorrect,
      wrong: totalWrong,
      empty: totalEmpty,
      net: totalNet,
    },
  };
}

export type StudySubjectIconKey =
  | 'book'
  | 'calculator'
  | 'atom'
  | 'flask'
  | 'leaf'
  | 'landmark'
  | 'globe'
  | 'brain'
  | 'compass'
  | 'languages'
  | 'sparkles';

export interface StudySubjectDefinition {
  id: string;
  name: string;
  scopeLabel: string;
  accentHex: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  iconKey: StudySubjectIconKey;
  sampleTopics: string[];
}

const YKS_FIELD_LABEL: Record<AytField, string> = {
  sayisal: 'Sayısal (MF)',
  esit_agirlik: 'Eşit Ağırlık (TM)',
  sozel: 'Sözel (TS)',
  dil: 'Yabancı Dil (YDT)',
};

export function getExamProfileSummaryLabel(examType: ExamType, aytField?: AytField): string {
  if (examType === 'YKS') {
    return `YKS · ${YKS_FIELD_LABEL[aytField || 'sayisal']}`;
  }
  if (examType === 'LGS') {
    return 'LGS (8. Sınıf Hazırlık)';
  }
  return 'KPSS (GY-GK & Alan)';
}

export function getDailyTargetMinutesForProfile(examType: ExamType): number {
  if (examType === 'LGS') return 180;
  if (examType === 'KPSS') return 210;
  return 240;
}

export function getStudySubjectsForProfile(
  examType: ExamType,
  aytField: AytField = 'sayisal'
): StudySubjectDefinition[] {
  if (examType === 'LGS') {
    return [
      {
        id: 'lgs-turkce',
        name: 'Türkçe',
        scopeLabel: 'LGS Sözel',
        accentHex: '#245B43',
        bgClass: 'bg-[#ECF3EF]',
        textClass: 'text-[#245B43]',
        borderClass: 'border-[#D4E2DA]',
        iconKey: 'book',
        sampleTopics: ['Paragraf Anlamı', 'Fiilimsiler', 'Cümlenin Ögeleri', 'Sözel Mantık'],
      },
      {
        id: 'lgs-matematik',
        name: 'Matematik',
        scopeLabel: 'LGS Sayısal',
        accentHex: '#4F8D82',
        bgClass: 'bg-[#EEF5F4]',
        textClass: 'text-[#3B7369]',
        borderClass: 'border-[#D3E3E0]',
        iconKey: 'calculator',
        sampleTopics: ['Çarpanlar ve Katlar', 'Üslü İfadeler', 'Kareköklü Sayılar', 'Doğrusal Denklemler'],
      },
      {
        id: 'lgs-fen',
        name: 'Fen Bilimleri',
        scopeLabel: 'LGS Sayısal',
        accentHex: '#54836B',
        bgClass: 'bg-[#EEF4F0]',
        textClass: 'text-[#3F6B54]',
        borderClass: 'border-[#D4E2D9]',
        iconKey: 'flask',
        sampleTopics: ['Mevsimler ve İklim', 'DNA ve Genetik Kod', 'Basınç', 'Madde ve Endüstri'],
      },
      {
        id: 'lgs-inkilap',
        name: 'T.C. İnkılap Tarihi ve Atatürkçülük',
        scopeLabel: 'LGS Sözel',
        accentHex: '#C39A50',
        bgClass: 'bg-[#FAF5EB]',
        textClass: 'text-[#926E2A]',
        borderClass: 'border-[#EAE0C8]',
        iconKey: 'landmark',
        sampleTopics: ['Bir Kahraman Doğuyor', 'Milli Uyanış', 'Ya İstiklal Ya Ölüm'],
      },
      {
        id: 'lgs-din',
        name: 'Din Kültürü ve Ahlak Bilgisi',
        scopeLabel: 'LGS Sözel',
        accentHex: '#7A8C6E',
        bgClass: 'bg-[#F3F5F0]',
        textClass: 'text-[#55644B]',
        borderClass: 'border-[#DCE2D7]',
        iconKey: 'compass',
        sampleTopics: ['Kader İnancı', 'Zekât ve Sadaka', 'Din ve Hayat'],
      },
      {
        id: 'lgs-ingilizce',
        name: 'İngilizce',
        scopeLabel: 'LGS Sözel',
        accentHex: '#C66B4E',
        bgClass: 'bg-[#FAF0EC]',
        textClass: 'text-[#A65338]',
        borderClass: 'border-[#EBD6CE]',
        iconKey: 'languages',
        sampleTopics: ['Friendship', 'Teen Life', 'In the Kitchen', 'Science'],
      },
    ];
  }

  if (examType === 'KPSS') {
    return [
      {
        id: 'kpss-turkce',
        name: 'Türkçe',
        scopeLabel: 'Genel Yetenek',
        accentHex: '#245B43',
        bgClass: 'bg-[#ECF3EF]',
        textClass: 'text-[#245B43]',
        borderClass: 'border-[#D4E2DA]',
        iconKey: 'book',
        sampleTopics: ['Paragraf', 'Sözel Mantık', 'Dil Bilgisi', 'Anlatım Bozuklukları'],
      },
      {
        id: 'kpss-matematik',
        name: 'Matematik',
        scopeLabel: 'Genel Yetenek',
        accentHex: '#4F8D82',
        bgClass: 'bg-[#EEF5F4]',
        textClass: 'text-[#3B7369]',
        borderClass: 'border-[#D3E3E0]',
        iconKey: 'calculator',
        sampleTopics: ['Sayı Problemleri', 'Yüzde & Kâr-Zarar', 'Sayısal Mantık', 'Geometri'],
      },
      {
        id: 'kpss-tarih',
        name: 'Tarih',
        scopeLabel: 'Genel Kültür',
        accentHex: '#C39A50',
        bgClass: 'bg-[#FAF5EB]',
        textClass: 'text-[#926E2A]',
        borderClass: 'border-[#EAE0C8]',
        iconKey: 'landmark',
        sampleTopics: ['Osmanlı Kültür ve Medeniyeti', 'Kurtuluş Savaşı', 'Atatürk İlkeleri'],
      },
      {
        id: 'kpss-cografya',
        name: 'Coğrafya',
        scopeLabel: 'Genel Kültür',
        accentHex: '#54836B',
        bgClass: 'bg-[#EEF4F0]',
        textClass: 'text-[#3F6B54]',
        borderClass: 'border-[#D4E2D9]',
        iconKey: 'globe',
        sampleTopics: ['Türkiye Fiziki Coğrafyası', 'İklim ve Bitki Örtüsü', 'Ekonomik Coğrafya'],
      },
      {
        id: 'kpss-vatandaslik',
        name: 'Vatandaşlık',
        scopeLabel: 'Genel Kültür',
        accentHex: '#7A8C6E',
        bgClass: 'bg-[#F3F5F0]',
        textClass: 'text-[#55644B]',
        borderClass: 'border-[#DCE2D7]',
        iconKey: 'compass',
        sampleTopics: ['Temel Hukuk Kavramları', 'Anayasa Hukuku', 'Yasama-Yürütme-Yargı', 'İdare Hukuku'],
      },
      {
        id: 'kpss-guncel',
        name: 'Güncel Bilgiler',
        scopeLabel: 'Genel Kültür',
        accentHex: '#C66B4E',
        bgClass: 'bg-[#FAF0EC]',
        textClass: 'text-[#A65338]',
        borderClass: 'border-[#EBD6CE]',
        iconKey: 'sparkles',
        sampleTopics: ['Türkiye & Dünya Gündemi', 'Bilim ve Kültür Gelişmeleri', 'Uluslararası Kuruluşlar'],
      },
    ];
  }

  // YKS: Strictly adapt to student's TYT + chosen AYT field (avoid irrelevant AYT branches)
  const field = aytField || 'sayisal';
  const commonTytTurkce: StudySubjectDefinition = {
    id: 'yks-turkce',
    name: 'Türkçe',
    scopeLabel: 'TYT',
    accentHex: '#245B43',
    bgClass: 'bg-[#ECF3EF]',
    textClass: 'text-[#245B43]',
    borderClass: 'border-[#D4E2DA]',
    iconKey: 'book',
    sampleTopics: ['Paragraf', 'Sözcükte Anlam', 'Cümlede Anlam', 'Yazım Kuralları'],
  };
  const edebiyatAyt: StudySubjectDefinition = {
    id: 'yks-edebiyat',
    name: 'Edebiyat',
    scopeLabel: 'AYT',
    accentHex: '#C66B4E',
    bgClass: 'bg-[#FAF0EC]',
    textClass: 'text-[#A65338]',
    borderClass: 'border-[#EBD6CE]',
    iconKey: 'book',
    sampleTopics: ['Divan Edebiyatı', 'Tanzimat Dönemi', 'Cumhuriyet Şiiri', 'Roman İnceleme'],
  };
  const matematik: StudySubjectDefinition = {
    id: 'yks-matematik',
    name: 'Matematik',
    scopeLabel: field === 'sayisal' || field === 'esit_agirlik' ? 'TYT · AYT' : 'TYT',
    accentHex: '#4F8D82',
    bgClass: 'bg-[#EEF5F4]',
    textClass: 'text-[#3B7369]',
    borderClass: 'border-[#D3E3E0]',
    iconKey: 'calculator',
    sampleTopics:
      field === 'sayisal' || field === 'esit_agirlik'
        ? ['Limit ve Süreklilik', 'Türev Uygulamaları', 'İntegral', 'Problemler']
        : ['Temel Kavramlar', 'Problemler', 'Fonksiyonlar', 'Geometri'],
  };
  const fizik: StudySubjectDefinition = {
    id: 'yks-fizik',
    name: 'Fizik',
    scopeLabel: field === 'sayisal' ? 'TYT · AYT' : 'TYT',
    accentHex: '#242622',
    bgClass: 'bg-[#F1EFE9]',
    textClass: 'text-[#242622]',
    borderClass: 'border-[#E7E4DC]',
    iconKey: 'atom',
    sampleTopics:
      field === 'sayisal'
        ? ['Elektromanyetizma', 'Çembersel Hareket', 'Optik', 'Modern Fizik']
        : ['Madde ve Özellikleri', 'Hareket ve Kuvvet', 'Optik', 'Elektrik'],
  };
  const kimya: StudySubjectDefinition = {
    id: 'yks-kimya',
    name: 'Kimya',
    scopeLabel: field === 'sayisal' ? 'TYT · AYT' : 'TYT',
    accentHex: '#54836B',
    bgClass: 'bg-[#EEF4F0]',
    textClass: 'text-[#3F6B54]',
    borderClass: 'border-[#D4E2D9]',
    iconKey: 'flask',
    sampleTopics:
      field === 'sayisal'
        ? ['Organik Kimya', 'Kimyasal Denge', 'Asit-Baz Dengesi', 'Elektrokimya']
        : ['Atom ve Periyodik Sistem', 'Kimyasal Türler', 'Mol Kavramı', 'Asitler-Bazlar'],
  };
  const biyoloji: StudySubjectDefinition = {
    id: 'yks-biyoloji',
    name: 'Biyoloji',
    scopeLabel: field === 'sayisal' ? 'TYT · AYT' : 'TYT',
    accentHex: '#7A8C6E',
    bgClass: 'bg-[#F3F5F0]',
    textClass: 'text-[#55644B]',
    borderClass: 'border-[#DCE2D7]',
    iconKey: 'leaf',
    sampleTopics:
      field === 'sayisal'
        ? ['İnsan Fizyolojisi', 'Genden Proteine', 'Bitki Biyolojisi', 'Ekoloji']
        : ['Hücre ve Organeller', 'Mitoz-Mayoz', 'Kalıtım', 'Ekoloji'],
  };
  const tarih: StudySubjectDefinition = {
    id: 'yks-tarih',
    name: 'Tarih',
    scopeLabel: field === 'esit_agirlik' || field === 'sozel' ? 'TYT · AYT' : 'TYT',
    accentHex: '#C39A50',
    bgClass: 'bg-[#FAF5EB]',
    textClass: 'text-[#926E2A]',
    borderClass: 'border-[#EAE0C8]',
    iconKey: 'landmark',
    sampleTopics: ['İlk Türk Devletleri', 'Osmanlı Siyasi Tarihi', 'Millî Mücadele', 'Atatürk İlkeleri'],
  };
  const cografya: StudySubjectDefinition = {
    id: 'yks-cografya',
    name: 'Coğrafya',
    scopeLabel: field === 'esit_agirlik' || field === 'sozel' ? 'TYT · AYT' : 'TYT',
    accentHex: '#4F8D82',
    bgClass: 'bg-[#EEF5F4]',
    textClass: 'text-[#3B7369]',
    borderClass: 'border-[#D3E3E0]',
    iconKey: 'globe',
    sampleTopics: ['Harita Bilgisi', 'İklim Tipleri', 'Türkiye Nüfus ve Yerleşme', 'Doğal Afetler'],
  };
  const felsefe: StudySubjectDefinition = {
    id: 'yks-felsefe',
    name: 'Felsefe',
    scopeLabel: field === 'sozel' ? 'TYT · AYT' : 'TYT',
    accentHex: '#77786F',
    bgClass: 'bg-[#F1EFE9]',
    textClass: 'text-[#4A4B44]',
    borderClass: 'border-[#E7E4DC]',
    iconKey: 'brain',
    sampleTopics: ['Bilgi Felsefesi', 'Ahlak Felsefesi', 'Siyaset Felsefesi', 'Mantık & Sosyoloji'],
  };
  const din: StudySubjectDefinition = {
    id: 'yks-din',
    name: 'Din Kültürü',
    scopeLabel: field === 'sozel' ? 'TYT · AYT' : 'TYT',
    accentHex: '#C39A50',
    bgClass: 'bg-[#FAF5EB]',
    textClass: 'text-[#926E2A]',
    borderClass: 'border-[#EAE0C8]',
    iconKey: 'compass',
    sampleTopics: ['İnanç ve İbadet', 'Kur’an ve Yorumu', 'İslam Düşüncesi', 'Dünya Dinleri'],
  };
  const ydt: StudySubjectDefinition = {
    id: 'yks-ydt',
    name: 'Yabancı Dil (YDT)',
    scopeLabel: 'YDT',
    accentHex: '#C66B4E',
    bgClass: 'bg-[#FAF0EC]',
    textClass: 'text-[#A65338]',
    borderClass: 'border-[#EBD6CE]',
    iconKey: 'languages',
    sampleTopics: ['Cloze Test', 'Reading Comprehension', 'Grammar & Tenses', 'Sentence Completion'],
  };

  if (field === 'sayisal') {
    return [commonTytTurkce, matematik, fizik, kimya, biyoloji, tarih, cografya, felsefe, din];
  }
  if (field === 'esit_agirlik') {
    return [commonTytTurkce, edebiyatAyt, matematik, tarih, cografya, felsefe, din, fizik, kimya, biyoloji];
  }
  if (field === 'sozel') {
    return [commonTytTurkce, edebiyatAyt, tarih, cografya, felsefe, din, matematik, fizik, kimya, biyoloji];
  }
  return [ydt, commonTytTurkce, matematik, tarih, cografya, felsefe, din, fizik, kimya, biyoloji];
}

export interface BranchTeacherBlueprintItem {
  branchId: string;
  branchName: string;
  examScopeLabel: string;
  questionCount?: number;
  isCustom?: boolean;
}

export const BRANCH_EVALUATION_CRITERIA_META: Array<{
  key:
    | 'participation'
    | 'topic_mastery'
    | 'problem_solving'
    | 'attention_error_analysis'
    | 'homework_responsibility'
    | 'study_discipline'
    | 'exam_performance';
  label: string;
}> = [
  { key: 'participation', label: 'Ders İçi Katılım' },
  { key: 'topic_mastery', label: 'Konu Hâkimiyeti' },
  { key: 'problem_solving', label: 'Soru Çözüm Hızı ve Kalitesi' },
  { key: 'attention_error_analysis', label: 'Dikkat ve Hata Analizi' },
  { key: 'homework_responsibility', label: 'Ödev Sorumluluğu' },
  { key: 'study_discipline', label: 'Çalışma Disiplini' },
  { key: 'exam_performance', label: 'Deneme Performansı' },
];

export const RATING_SCALE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Geliştirilmeli',
  2: 'Orta',
  3: 'İyi',
  4: 'Çok iyi',
  5: 'Mükemmel',
};

/**
 * Öğrencinin exam_type ve ayt_field bilgisine göre katı alan bazlı branş öğretmeni blueprint'ini üretir.
 * YKS'de ortak TYT Sosyal/Fen yığını kaldırılmıştır:
 *  - Sayısal (MF): Türkçe, Matematik, Geometri, Fizik, Kimya, Biyoloji (6 ders)
 *  - Eşit Ağırlık (TM): Türkçe, Matematik, Geometri, Türk Dili ve Edebiyatı, Tarih, Coğrafya, Felsefe (7 ders)
 *  - Sözel (TS): Türkçe, Türk Dili ve Edebiyatı, Tarih, Coğrafya, Felsefe (5 ders)
 *  - Dil (YDT): Türkçe, Matematik, Yabancı Dil (YDT), Türk Dili ve Edebiyatı, Tarih, Coğrafya (6 ders)
 *  - LGS & KPSS: Kendi sınav türlerinin güncel ana dersleri (6'şar ders)
 */
export function getBranchTeacherBlueprint(
  examType: ExamType,
  aytField: AytField = 'sayisal'
): BranchTeacherBlueprintItem[] {
  if (examType === 'LGS') {
    return EXAM_CONFIGS.LGS.branches.map((b) => ({
      branchId: b.id,
      branchName: b.name,
      examScopeLabel: 'LGS',
      questionCount: b.questionCount,
    }));
  }

  if (examType === 'KPSS') {
    return [
      { branchId: 'kpss-bt-turkce', branchName: 'Türkçe', examScopeLabel: 'KPSS GY', questionCount: 30 },
      { branchId: 'kpss-bt-matematik', branchName: 'Matematik', examScopeLabel: 'KPSS GY', questionCount: 30 },
      { branchId: 'kpss-bt-tarih', branchName: 'Tarih', examScopeLabel: 'KPSS GK', questionCount: 27 },
      { branchId: 'kpss-bt-cografya', branchName: 'Coğrafya', examScopeLabel: 'KPSS GK', questionCount: 18 },
      { branchId: 'kpss-bt-vatandaslik', branchName: 'Vatandaşlık', examScopeLabel: 'KPSS GK', questionCount: 9 },
      { branchId: 'kpss-bt-guncel', branchName: 'Güncel Bilgiler', examScopeLabel: 'KPSS GK', questionCount: 6 },
    ];
  }

  const field = aytField || 'sayisal';

  const turkce: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-turkce',
    branchName: 'Türkçe',
    examScopeLabel: 'YKS TYT · Türkçe',
    questionCount: 40,
  };
  const edebiyat: BranchTeacherBlueprintItem = {
    branchId: 'bt-ayt-edebiyat',
    branchName: 'Türk Dili ve Edebiyatı',
    examScopeLabel: 'YKS AYT · Türk Dili ve Edebiyatı',
    questionCount: 24,
  };
  const matematik: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-matematik',
    branchName: 'Matematik',
    examScopeLabel:
      field === 'sayisal' || field === 'esit_agirlik'
        ? 'YKS TYT · AYT Matematik'
        : 'YKS TYT Matematik',
    questionCount: field === 'sayisal' || field === 'esit_agirlik' ? 80 : 40,
  };
  const geometri: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-geometri',
    branchName: 'Geometri',
    examScopeLabel: 'YKS TYT / AYT Geometri',
    questionCount: 10,
  };
  const tarih: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-tarih',
    branchName: 'Tarih',
    examScopeLabel: 'YKS TYT / AYT Tarih',
    questionCount: 15,
  };
  const cografya: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-cografya',
    branchName: 'Coğrafya',
    examScopeLabel: 'YKS TYT / AYT Coğrafya',
    questionCount: 12,
  };
  const felsefe: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-felsefe',
    branchName: 'Felsefe',
    examScopeLabel:
      field === 'sozel'
        ? 'YKS TYT Sosyal Bilimler / AYT Felsefe Grubu'
        : 'YKS TYT Sosyal Bilimler',
    questionCount: field === 'sozel' ? 17 : 5,
  };
  const fizik: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-fizik',
    branchName: 'Fizik',
    examScopeLabel: 'YKS TYT · AYT Sayısal',
    questionCount: 21,
  };
  const kimya: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-kimya',
    branchName: 'Kimya',
    examScopeLabel: 'YKS TYT · AYT Sayısal',
    questionCount: 20,
  };
  const biyoloji: BranchTeacherBlueprintItem = {
    branchId: 'bt-yks-biyoloji',
    branchName: 'Biyoloji',
    examScopeLabel: 'YKS TYT · AYT Sayısal',
    questionCount: 19,
  };
  const ydt: BranchTeacherBlueprintItem = {
    branchId: 'bt-ydt-dil',
    branchName: 'Yabancı Dil (YDT)',
    examScopeLabel: 'YKS YDT · Yabancı Dil',
    questionCount: 80,
  };

  if (field === 'sayisal') {
    return [turkce, matematik, geometri, fizik, kimya, biyoloji];
  }
  if (field === 'sozel') {
    return [turkce, edebiyat, tarih, cografya, felsefe];
  }
  if (field === 'dil') {
    return [turkce, matematik, ydt, edebiyat, tarih, cografya];
  }
  // Eşit Ağırlık (TM): Türkçe, Matematik, Geometri, Türk Dili ve Edebiyatı, Tarih, Coğrafya, Felsefe (7 Branş)
  return [turkce, matematik, geometri, edebiyat, tarih, cografya, felsefe];
}

/**
 * Standart alan filtresini korur; koç tarafından manuel eklenen dersleri
 * ve özel olarak değerlendirilmiş branşları listeye ekler.
 */
export function resolveEffectiveBranchBlueprint(
  examType: ExamType,
  aytField: AytField = 'sayisal',
  customBranches?: BranchTeacherBlueprintItem[],
  branchEvaluations?: BranchTeacherEvaluation[]
): BranchTeacherBlueprintItem[] {
  const blueprint = [...getBranchTeacherBlueprint(examType, aytField)];
  const existingKeys = new Set(blueprint.map((b) => b.branchId.toLowerCase()));
  const existingNames = new Set(blueprint.map((b) => b.branchName.trim().toLowerCase()));

  // 1. Koç tarafından form üzerinden eklenen manuel branşlar
  if (customBranches && customBranches.length > 0) {
    for (const cb of customBranches) {
      const idKey = cb.branchId.toLowerCase();
      const nameKey = cb.branchName.trim().toLowerCase();
      if (!existingKeys.has(idKey) && !existingNames.has(nameKey)) {
        blueprint.push(cb);
        existingKeys.add(idKey);
        existingNames.add(nameKey);
      }
    }
  }

  // 2. Veritabanında kayıtlı özel (is_custom) branş değerlendirmeleri
  if (branchEvaluations && branchEvaluations.length > 0) {
    for (const ev of branchEvaluations) {
      const idKey = ev.branch_id.toLowerCase();
      const nameKey = ev.branch_name.trim().toLowerCase();
      const isCustomEvaluation =
        Boolean((ev as any).is_custom) ||
        ev.branch_id.startsWith('custom-') ||
        ev.branch_id.startsWith('manual-');

      if (isCustomEvaluation && !existingKeys.has(idKey) && !existingNames.has(nameKey)) {
        blueprint.push({
          branchId: ev.branch_id,
          branchName: ev.branch_name,
          examScopeLabel: ev.exam_scope_label || 'Özel Branş / Takviye',
          isCustom: true,
        });
        existingKeys.add(idKey);
        existingNames.add(nameKey);
      }
    }
  }

  return blueprint;
}


