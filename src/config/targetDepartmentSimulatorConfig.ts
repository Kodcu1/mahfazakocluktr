import { CoachingBoxField } from '../types';
import { NetCalculatorExam, YksAytField } from './netCalculatorConfig';

export type SimulatorExamTab = 'YKS_EA' | 'YKS_SAY' | 'YKS_SOZ' | 'LGS' | 'KPSS';

export type YokAtlasScoreType = 'EA' | 'SAY' | 'SÖZ' | 'DİL';
export type YokAtlasUniversityType = 'Devlet' | 'Vakıf';

export interface YokAtlasProgram {
  id: string;
  yop_kodu: string;
  university_name: string;
  university_type: YokAtlasUniversityType;
  city: string;
  department_name: string;
  score_type: YokAtlasScoreType;
  data_year: number;
  base_score: number;
  base_rank: number;
  tyt_avg_net: number;
  ayt_avg_net: number;
  total_avg_net: number;
  yokatlas_url: string;
  active: boolean;
}

export interface TargetPresetSection {
  id: string;
  label: string;
  targetNet: number;
  maxQuestions: number;
}

export interface TargetDepartmentPreset {
  id: string;
  tab: SimulatorExamTab;
  title: string;
  subtitle: string;
  rankBandLabel: string;
  primarySectionLabel: string;
  primaryTargetNet: number;
  primaryMaxNet: number;
  secondarySectionLabel: string;
  secondaryTargetNet: number;
  secondaryMaxNet: number;
  totalTargetNet: number;
  totalMinNet: number;
  totalMaxNet: number;
  totalMaxQuestions: number;
  sections: TargetPresetSection[];
  coachStrategyNote: string;
  wizardExamType: 'YKS' | 'LGS' | 'KPSS';
  wizardBoxField?: CoachingBoxField;
  wizardTrackLabel: string;
}

export interface LiveCalculatorSnapshot {
  exam: NetCalculatorExam;
  yksField: YksAytField;
  sectionNets: Record<string, number>;
  totalNet: number;
  hasInput: boolean;
}

export interface SimulatorTabMeta {
  id: SimulatorExamTab;
  label: string;
  shortLabel: string;
  examType: 'YKS' | 'LGS' | 'KPSS';
  scoreType?: YokAtlasScoreType;
  wizardBoxField?: CoachingBoxField;
  primaryLabel: string;
  primaryMax: number;
  secondaryLabel: string;
  secondaryMax: number;
}

export const SIMULATOR_TABS: SimulatorTabMeta[] = [
  {
    id: 'YKS_EA',
    label: 'YKS Eşit Ağırlık',
    shortLabel: 'YKS EA',
    examType: 'YKS',
    scoreType: 'EA',
    wizardBoxField: 'EA',
    primaryLabel: 'TYT Neti',
    primaryMax: 120,
    secondaryLabel: 'AYT EA Neti',
    secondaryMax: 80,
  },
  {
    id: 'YKS_SAY',
    label: 'YKS Sayısal',
    shortLabel: 'YKS SAY',
    examType: 'YKS',
    scoreType: 'SAY',
    wizardBoxField: 'SAY',
    primaryLabel: 'TYT Neti',
    primaryMax: 120,
    secondaryLabel: 'AYT SAY Neti',
    secondaryMax: 80,
  },
  {
    id: 'YKS_SOZ',
    label: 'YKS Sözel',
    shortLabel: 'YKS SÖZ',
    examType: 'YKS',
    scoreType: 'SÖZ',
    wizardBoxField: 'SOZ',
    primaryLabel: 'TYT Neti',
    primaryMax: 120,
    secondaryLabel: 'AYT SÖZ Neti',
    secondaryMax: 80,
  },
  {
    id: 'LGS',
    label: 'LGS',
    shortLabel: 'LGS',
    examType: 'LGS',
    primaryLabel: 'Sözel Bölüm',
    primaryMax: 50,
    secondaryLabel: 'Sayısal Bölüm',
    secondaryMax: 40,
  },
  {
    id: 'KPSS',
    label: 'KPSS',
    shortLabel: 'KPSS',
    examType: 'KPSS',
    wizardBoxField: 'KPSS',
    primaryLabel: 'Genel Yetenek',
    primaryMax: 60,
    secondaryLabel: 'Genel Kültür',
    secondaryMax: 60,
  },
];

type RawPresetSeed = Omit<
  TargetDepartmentPreset,
  'totalMinNet' | 'totalMaxQuestions' | 'sections'
>;

function hydratePreset(raw: RawPresetSeed): TargetDepartmentPreset {
  const totalMaxQuestions = raw.primaryMaxNet + raw.secondaryMaxNet;
  const totalMinNet = Math.max(1, Number((raw.totalTargetNet - 6).toFixed(2)));
  const totalMaxNet = Math.min(totalMaxQuestions, Number((raw.totalTargetNet + 6).toFixed(2)));
  return {
    ...raw,
    totalMinNet,
    totalMaxNet,
    totalMaxQuestions,
    sections: [
      {
        id: `${raw.id}-primary`,
        label: raw.primarySectionLabel,
        targetNet: raw.primaryTargetNet,
        maxQuestions: raw.primaryMaxNet,
      },
      {
        id: `${raw.id}-secondary`,
        label: raw.secondarySectionLabel,
        targetNet: raw.secondaryTargetNet,
        maxQuestions: raw.secondaryMaxNet,
      },
    ],
  };
}

const RAW_TARGET_DEPARTMENT_PRESETS: RawPresetSeed[] = [
  // YKS EA
  {
    id: 'yks-ea-hukuk-ankara',
    tab: 'YKS_EA',
    title: 'Hukuk (Ankara / İstanbul)',
    subtitle: 'İlk 8.000 – 15.000 EA hedef bandı',
    rankBandLabel: 'İlk 10.000 EA',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 90,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT EA Neti',
    secondaryTargetNet: 64,
    secondaryMaxNet: 80,
    totalTargetNet: 154,
    totalMaxNet: 200,
    coachStrategyNote:
      'AYT Matematik 28+ ve Edebiyat-Sosyal-1 36+ dengesi ile üst sıra Hukuk fakülteleri güvenli banda girer.',
    wizardExamType: 'YKS',
    wizardBoxField: 'EA',
    wizardTrackLabel: 'YKS Eşit Ağırlık',
  },
  {
    id: 'yks-ea-psikoloji',
    tab: 'YKS_EA',
    title: 'Psikoloji (Önde Gelen Devlet)',
    subtitle: 'İlk 20.000 – 35.000 EA hedef bandı',
    rankBandLabel: 'İlk 25.000 EA',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 84,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT EA Neti',
    secondaryTargetNet: 58,
    secondaryMaxNet: 80,
    totalTargetNet: 142,
    totalMaxNet: 200,
    coachStrategyNote:
      'TYT Türkçe-Sosyal istikrarı ve düzenli AYT Matematik branş denemeleri en hızlı net artışını getirir.',
    wizardExamType: 'YKS',
    wizardBoxField: 'EA',
    wizardTrackLabel: 'YKS Eşit Ağırlık',
  },
  {
    id: 'yks-ea-isletme-iktisat',
    tab: 'YKS_EA',
    title: 'İşletme / İktisat (Boğaziçi · ODTÜ)',
    subtitle: 'İlk 2.500 – 7.500 EA hedef bandı',
    rankBandLabel: 'İlk 5.000 EA',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 96,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT EA Neti',
    secondaryTargetNet: 68,
    secondaryMaxNet: 80,
    totalTargetNet: 164,
    totalMaxNet: 200,
    coachStrategyNote:
      'Yüksek TYT hızının yanında AYT Matematikte 33+ net bandı üst düzey EA sıralamalarının belirleyicisidir.',
    wizardExamType: 'YKS',
    wizardBoxField: 'EA',
    wizardTrackLabel: 'YKS Eşit Ağırlık',
  },
  {
    id: 'yks-ea-pdr-sinif',
    tab: 'YKS_EA',
    title: 'PDR / Sınıf Öğretmenliği',
    subtitle: 'İlk 55.000 – 95.000 EA hedef bandı',
    rankBandLabel: 'İlk 70.000 EA',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 74,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT EA Neti',
    secondaryTargetNet: 49,
    secondaryMaxNet: 80,
    totalTargetNet: 123,
    totalMaxNet: 200,
    coachStrategyNote:
      'Edebiyat-Tarih-Coğrafya tekrar periyotları ve temel AYT Matematik konularıyla hedefe planlı şekilde ulaşılır.',
    wizardExamType: 'YKS',
    wizardBoxField: 'EA',
    wizardTrackLabel: 'YKS Eşit Ağırlık',
  },

  // YKS SAY
  {
    id: 'yks-say-tip-devlet',
    tab: 'YKS_SAY',
    title: 'Tıp Fakültesi (Devlet)',
    subtitle: 'İlk 5.000 – 18.000 SAY hedef bandı',
    rankBandLabel: 'İlk 12.000 SAY',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 102,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SAY Neti',
    secondaryTargetNet: 71,
    secondaryMaxNet: 80,
    totalTargetNet: 173,
    totalMaxNet: 200,
    coachStrategyNote:
      'AYT Fen derslerinde 35+ net istikrarı ve sıfıra yakın dikkat hatası Tıp bandının anahtarıdır.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SAY',
    wizardTrackLabel: 'YKS Sayısal',
  },
  {
    id: 'yks-say-bilgisayar-muh',
    tab: 'YKS_SAY',
    title: 'Bilgisayar Mühendisliği (ODTÜ · İTÜ)',
    subtitle: 'İlk 1.500 – 8.000 SAY hedef bandı',
    rankBandLabel: 'İlk 4.500 SAY',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 106,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SAY Neti',
    secondaryTargetNet: 74,
    secondaryMaxNet: 80,
    totalTargetNet: 180,
    totalMaxNet: 200,
    coachStrategyNote:
      'AYT Matematikte 37+ net ve zaman baskısı altında TYT Fen-Matematik hassasiyeti kritik fark yaratır.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SAY',
    wizardTrackLabel: 'YKS Sayısal',
  },
  {
    id: 'yks-say-dis-eczacilik',
    tab: 'YKS_SAY',
    title: 'Diş Hekimliği / Eczacılık',
    subtitle: 'İlk 22.000 – 45.000 SAY hedef bandı',
    rankBandLabel: 'İlk 32.000 SAY',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 92,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SAY Neti',
    secondaryTargetNet: 62,
    secondaryMaxNet: 80,
    totalTargetNet: 154,
    totalMaxNet: 200,
    coachStrategyNote:
      'Kimya ve Biyoloji kazanım tekrarlarıyla AYT Fen netlerini 30+ bandına sabitlemek en güvenli stratejidir.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SAY',
    wizardTrackLabel: 'YKS Sayısal',
  },
  {
    id: 'yks-say-endustri-mimarlik',
    tab: 'YKS_SAY',
    title: 'Endüstri / Makine / Mimarlık',
    subtitle: 'İlk 40.000 – 85.000 SAY hedef bandı',
    rankBandLabel: 'İlk 60.000 SAY',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 84,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SAY Neti',
    secondaryTargetNet: 54,
    secondaryMaxNet: 80,
    totalTargetNet: 138,
    totalMaxNet: 200,
    coachStrategyNote:
      'Haftalık deneme analizi ile en çok yanlış çıkan 3 Matematik-Fizik konusunu kapatmak hızlı sıçrama sağlar.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SAY',
    wizardTrackLabel: 'YKS Sayısal',
  },

  // YKS SÖZ
  {
    id: 'yks-soz-ozel-egitim',
    tab: 'YKS_SOZ',
    title: 'Özel Eğitim Öğretmenliği',
    subtitle: 'İlk 3.500 – 12.000 SÖZ hedef bandı',
    rankBandLabel: 'İlk 8.000 SÖZ',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 78,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SÖZ Neti',
    secondaryTargetNet: 67,
    secondaryMaxNet: 80,
    totalTargetNet: 145,
    totalMaxNet: 200,
    coachStrategyNote:
      'AYT Edebiyat-Sosyal-1 ve Sosyal-2 testlerinde 65+ net istikrarı üst sıra Sözel bölümlerini güvenceye alır.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SOZ',
    wizardTrackLabel: 'YKS Sözel',
  },
  {
    id: 'yks-soz-okul-oncesi-turkce',
    tab: 'YKS_SOZ',
    title: 'Okul Öncesi / Türkçe Öğretmenliği',
    subtitle: 'İlk 12.000 – 28.000 SÖZ hedef bandı',
    rankBandLabel: 'İlk 20.000 SÖZ',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 72,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SÖZ Neti',
    secondaryTargetNet: 61,
    secondaryMaxNet: 80,
    totalTargetNet: 133,
    totalMaxNet: 200,
    coachStrategyNote:
      'Tarih kronolojisi, Felsefe grubu kavramları ve paragraf hızı ile haftalık net artışı düzenli korunur.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SOZ',
    wizardTrackLabel: 'YKS Sözel',
  },
  {
    id: 'yks-soz-iletisim-tarih',
    tab: 'YKS_SOZ',
    title: 'İletişim / Medya / Tarih (Üst Devlet)',
    subtitle: 'İlk 5.000 – 25.000 SÖZ hedef bandı',
    rankBandLabel: 'İlk 15.000 SÖZ',
    primarySectionLabel: 'TYT Neti',
    primaryTargetNet: 76,
    primaryMaxNet: 120,
    secondarySectionLabel: 'AYT SÖZ Neti',
    secondaryTargetNet: 63,
    secondaryMaxNet: 80,
    totalTargetNet: 139,
    totalMaxNet: 200,
    coachStrategyNote:
      'TYT Türkçe ve Sosyalde yüksek doğruluk oranı, AYT Sosyal-2 puan katkısını ciddi biçimde yukarı taşır.',
    wizardExamType: 'YKS',
    wizardBoxField: 'SOZ',
    wizardTrackLabel: 'YKS Sözel',
  },

  // LGS
  {
    id: 'lgs-fen-lisesi-yuzde-1',
    tab: 'LGS',
    title: 'Fen Lisesi (%1 Dilim)',
    subtitle: '475 – 495 puan bandı · Türkiye geneli üst dilim',
    rankBandLabel: '%1 Yüzdelik Dilim',
    primarySectionLabel: 'Sözel Bölüm',
    primaryTargetNet: 48,
    primaryMaxNet: 50,
    secondarySectionLabel: 'Sayısal Bölüm',
    secondaryTargetNet: 36,
    secondaryMaxNet: 40,
    totalTargetNet: 84,
    totalMaxNet: 90,
    coachStrategyNote:
      'Yeni nesil Matematik ve Fen sorularında süre yönetimi ile Sözelde maksimum 1–2 yanlış bandı hedeflenir.',
    wizardExamType: 'LGS',
    wizardTrackLabel: 'LGS',
  },
  {
    id: 'lgs-anadolu-lisesi-yuzde-5',
    tab: 'LGS',
    title: 'Proje Anadolu Lisesi (%5 Dilim)',
    subtitle: '435 – 465 puan bandı · Güçlü devlet okulları',
    rankBandLabel: '%5 Yüzdelik Dilim',
    primarySectionLabel: 'Sözel Bölüm',
    primaryTargetNet: 45,
    primaryMaxNet: 50,
    secondarySectionLabel: 'Sayısal Bölüm',
    secondaryTargetNet: 30,
    secondaryMaxNet: 40,
    totalTargetNet: 75,
    totalMaxNet: 90,
    coachStrategyNote:
      'Fen Bilimleri 17+ ve Türkçe paragraf 18+ net bandı ile Matematikteki her +2 net büyük yüzdelik sıçrama getirir.',
    wizardExamType: 'LGS',
    wizardTrackLabel: 'LGS',
  },
  {
    id: 'lgs-nitelikli-yuzde-10',
    tab: 'LGS',
    title: 'Nitelikli Anadolu / Sosyal Bilimler (%10)',
    subtitle: '400 – 430 puan bandı',
    rankBandLabel: '%10 Yüzdelik Dilim',
    primarySectionLabel: 'Sözel Bölüm',
    primaryTargetNet: 42,
    primaryMaxNet: 50,
    secondarySectionLabel: 'Sayısal Bölüm',
    secondaryTargetNet: 25,
    secondaryMaxNet: 40,
    totalTargetNet: 67,
    totalMaxNet: 90,
    coachStrategyNote:
      'Düzenli branş denemesi ve MEB örnek soru analizleri ile 8–10 haftada güvenli yüzdelik banda çıkılır.',
    wizardExamType: 'LGS',
    wizardTrackLabel: 'LGS',
  },

  // KPSS
  {
    id: 'kpss-90-plus',
    tab: 'KPSS',
    title: 'KPSS 90+ Puan Hedefi',
    subtitle: 'Merkezi atama ve yüksek rekabetli kadrolar',
    rankBandLabel: '90+ Puan Bandı',
    primarySectionLabel: 'Genel Yetenek',
    primaryTargetNet: 49,
    primaryMaxNet: 60,
    secondarySectionLabel: 'Genel Kültür',
    secondaryTargetNet: 48,
    secondaryMaxNet: 60,
    totalTargetNet: 97,
    totalMaxNet: 120,
    coachStrategyNote:
      'Genel Yetenek hızı ve Tarih-Coğrafya-Vatandaşlık periyodik tekrarları ile 95+ net bandı korunur.',
    wizardExamType: 'KPSS',
    wizardBoxField: 'KPSS',
    wizardTrackLabel: 'KPSS',
  },
  {
    id: 'kpss-85-plus',
    tab: 'KPSS',
    title: 'KPSS 85+ Puan Hedefi',
    subtitle: 'Güçlü lisans / önlisans atama bandı',
    rankBandLabel: '85+ Puan Bandı',
    primarySectionLabel: 'Genel Yetenek',
    primaryTargetNet: 43,
    primaryMaxNet: 60,
    secondarySectionLabel: 'Genel Kültür',
    secondaryTargetNet: 43,
    secondaryMaxNet: 60,
    totalTargetNet: 86,
    totalMaxNet: 120,
    coachStrategyNote:
      'Türkçe sözel mantık ve Matematik problem setleriyle GY netlerini 42+ bandına sabitlemek ana hedeftir.',
    wizardExamType: 'KPSS',
    wizardBoxField: 'KPSS',
    wizardTrackLabel: 'KPSS',
  },
  {
    id: 'kpss-80-plus',
    tab: 'KPSS',
    title: 'KPSS 80+ Puan Hedefi',
    subtitle: 'Dengeli GY + GK puan hedefi',
    rankBandLabel: '80+ Puan Bandı',
    primarySectionLabel: 'Genel Yetenek',
    primaryTargetNet: 38,
    primaryMaxNet: 60,
    secondarySectionLabel: 'Genel Kültür',
    secondaryTargetNet: 38,
    secondaryMaxNet: 60,
    totalTargetNet: 76,
    totalMaxNet: 120,
    coachStrategyNote:
      'Günlük 40 dakika Tarih-Coğrafya tekrar bloğu ve haftalık tam deneme ile istikrarlı yükseliş sağlanır.',
    wizardExamType: 'KPSS',
    wizardBoxField: 'KPSS',
    wizardTrackLabel: 'KPSS',
  },
];

export const TARGET_DEPARTMENT_PRESETS: TargetDepartmentPreset[] =
  RAW_TARGET_DEPARTMENT_PRESETS.map(hydratePreset);

// ============================================================================
// YÖK ATLAS STRUCTURED STARTER DATASET (67 HIGH-DEMAND TURKISH PROGRAMS)
// ============================================================================

type RawYokSeed = [
  yop_kodu: string,
  university_name: string,
  university_type: YokAtlasUniversityType,
  city: string,
  department_name: string,
  score_type: YokAtlasScoreType,
  data_year: number,
  base_score: number,
  base_rank: number,
  tyt_avg_net: number,
  ayt_avg_net: number
];

export function buildYokAtlasOfficialUrl(yopKodu: string): string {
  const cleanCode = String(yopKodu || '').replace(/[^0-9]/g, '');
  if (!cleanCode) return 'https://yokatlas.yok.gov.tr/';
  return `https://yokatlas.yok.gov.tr/lisans.php?y=${cleanCode}`;
}

export function sanitizeYokAtlasUrl(rawUrl: unknown, yopKodu?: string): string {
  const fallback = buildYokAtlasOfficialUrl(yopKodu || '');
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return fallback;
    if (parsed.hostname.toLowerCase() !== 'yokatlas.yok.gov.tr') return fallback;
    return parsed.toString();
  } catch {
    return fallback;
  }
}

function hydrateSeedRow(row: RawYokSeed): YokAtlasProgram {
  const [
    yop_kodu,
    university_name,
    university_type,
    city,
    department_name,
    score_type,
    data_year,
    base_score,
    base_rank,
    tyt_avg_net,
    ayt_avg_net,
  ] = row;
  const total_avg_net = Number((tyt_avg_net + ayt_avg_net).toFixed(2));
  return {
    id: `yop-${yop_kodu}`,
    yop_kodu,
    university_name,
    university_type,
    city,
    department_name,
    score_type,
    data_year,
    base_score,
    base_rank,
    tyt_avg_net,
    ayt_avg_net,
    total_avg_net,
    yokatlas_url: buildYokAtlasOfficialUrl(yop_kodu),
    active: true,
  };
}

const RAW_YOKATLAS_STARTER_SEEDS: RawYokSeed[] = [
  // ---- YKS EA (24 program) ----
  ['104010079', 'Galatasaray Üniversitesi', 'Devlet', 'İstanbul', 'Hukuk', 'EA', 2024, 514.6, 480, 101.5, 72.5],
  ['203910421', 'Koç Üniversitesi', 'Vakıf', 'İstanbul', 'Hukuk (Burslu)', 'EA', 2024, 518.4, 340, 103.0, 73.0],
  ['202110283', 'İhsan Doğramacı Bilkent Üniversitesi', 'Vakıf', 'Ankara', 'Hukuk (Burslu)', 'EA', 2024, 505.2, 820, 99.5, 70.5],
  ['101110356', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Hukuk', 'EA', 2024, 468.5, 3650, 92.5, 65.5],
  ['105610621', 'İstanbul Üniversitesi', 'Devlet', 'İstanbul', 'Hukuk', 'EA', 2024, 462.8, 4650, 91.0, 64.5],
  ['104810636', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Hukuk', 'EA', 2024, 456.4, 6100, 89.5, 63.5],
  ['107210489', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'Hukuk', 'EA', 2024, 449.2, 8200, 88.0, 62.0],
  ['103110315', 'Dokuz Eylül Üniversitesi', 'Devlet', 'İzmir', 'Hukuk', 'EA', 2024, 441.5, 11200, 86.0, 60.5],
  ['111710224', 'Ankara Hacı Bayram Veli Üniversitesi', 'Devlet', 'Ankara', 'Hukuk', 'EA', 2024, 439.8, 12100, 85.5, 60.0],
  ['101010142', 'Anadolu Üniversitesi', 'Devlet', 'Eskişehir', 'Hukuk', 'EA', 2024, 436.2, 13800, 84.5, 59.5],
  ['102210117', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'İşletme', 'EA', 2024, 510.8, 590, 101.0, 71.5],
  ['102210108', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'İktisat', 'EA', 2024, 506.9, 760, 100.0, 71.0],
  ['108410162', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'İktisat', 'EA', 2024, 482.3, 2150, 95.5, 67.5],
  ['108410171', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'İşletme', 'EA', 2024, 486.7, 1780, 96.5, 68.0],
  ['105510424', 'İstanbul Teknik Üniversitesi (İTÜ)', 'Devlet', 'İstanbul', 'İşletme Mühendisliği', 'EA', 2024, 474.1, 2950, 94.0, 66.0],
  ['102210065', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'Psikoloji', 'EA', 2024, 496.5, 1180, 98.0, 69.5],
  ['203910157', 'Koç Üniversitesi', 'Vakıf', 'İstanbul', 'Psikoloji (Burslu)', 'EA', 2024, 504.2, 860, 99.5, 70.5],
  ['108410126', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'Psikoloji', 'EA', 2024, 473.8, 3020, 94.0, 66.0],
  ['104810212', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Psikoloji', 'EA', 2024, 452.4, 7150, 89.0, 62.5],
  ['103410191', 'Ege Üniversitesi', 'Devlet', 'İzmir', 'Psikoloji', 'EA', 2024, 434.1, 15200, 84.5, 59.0],
  ['105610312', 'İstanbul Üniversitesi', 'Devlet', 'İstanbul', 'Psikoloji', 'EA', 2024, 440.6, 11800, 86.0, 60.0],
  ['107210559', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'İşletme', 'EA', 2024, 412.4, 34500, 79.5, 55.0],
  ['104110217', 'Gazi Üniversitesi', 'Devlet', 'Ankara', 'Sınıf Öğretmenliği', 'EA', 2024, 419.6, 26800, 80.5, 56.5],
  ['107210771', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'Yönetim Bilişim Sistemleri', 'EA', 2024, 432.5, 16200, 84.0, 58.5],

  // ---- YKS SAY (25 program) ----
  ['203910651', 'Koç Üniversitesi', 'Vakıf', 'İstanbul', 'Tıp (Burslu)', 'SAY', 2024, 556.8, 75, 113.5, 78.5],
  ['104810618', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Tıp (İngilizce)', 'SAY', 2024, 544.2, 650, 110.5, 77.0],
  ['104810627', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Tıp', 'SAY', 2024, 536.5, 1450, 108.5, 76.0],
  ['105610709', 'İstanbul Üniversitesi (Çapa)', 'Devlet', 'İstanbul', 'Tıp', 'SAY', 2024, 534.8, 1720, 108.0, 75.5],
  ['111610299', 'İstanbul Üniversitesi-Cerrahpaşa', 'Devlet', 'İstanbul', 'Tıp', 'SAY', 2024, 538.9, 1180, 109.0, 76.5],
  ['101110541', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Tıp', 'SAY', 2024, 531.6, 2280, 107.0, 75.0],
  ['103410516', 'Ege Üniversitesi', 'Devlet', 'İzmir', 'Tıp', 'SAY', 2024, 526.4, 3450, 106.0, 74.0],
  ['104110668', 'Gazi Üniversitesi', 'Devlet', 'Ankara', 'Tıp', 'SAY', 2024, 524.1, 4150, 105.0, 73.5],
  ['107210726', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'Tıp (İngilizce)', 'SAY', 2024, 525.8, 3680, 105.5, 74.0],
  ['103110554', 'Dokuz Eylül Üniversitesi', 'Devlet', 'İzmir', 'Tıp', 'SAY', 2024, 520.2, 5400, 104.0, 73.0],
  ['100710388', 'Akdeniz Üniversitesi', 'Devlet', 'Antalya', 'Tıp', 'SAY', 2024, 514.6, 7850, 102.5, 71.5],
  ['108410338', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'Bilgisayar Mühendisliği', 'SAY', 2024, 541.5, 920, 110.0, 76.5],
  ['102210277', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'Bilgisayar Mühendisliği', 'SAY', 2024, 546.8, 480, 111.0, 77.5],
  ['105510106', 'İstanbul Teknik Üniversitesi (İTÜ)', 'Devlet', 'İstanbul', 'Bilgisayar Mühendisliği', 'SAY', 2024, 534.2, 1820, 108.0, 75.5],
  ['202110441', 'İhsan Doğramacı Bilkent Üniversitesi', 'Vakıf', 'Ankara', 'Bilgisayar Mühendisliği (Burslu)', 'SAY', 2024, 545.1, 590, 110.5, 77.0],
  ['104810548', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Bilgisayar Mühendisliği', 'SAY', 2024, 518.9, 5950, 104.0, 72.5],
  ['110110051', 'Yıldız Teknik Üniversitesi (YTÜ)', 'Devlet', 'İstanbul', 'Bilgisayar Mühendisliği', 'SAY', 2024, 512.4, 8850, 102.0, 71.5],
  ['108410356', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'Elektrik-Elektronik Mühendisliği', 'SAY', 2024, 535.4, 1620, 108.5, 76.0],
  ['105510187', 'İstanbul Teknik Üniversitesi (İTÜ)', 'Devlet', 'İstanbul', 'Endüstri Mühendisliği', 'SAY', 2024, 524.8, 3920, 105.5, 74.0],
  ['108410408', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'Makine Mühendisliği', 'SAY', 2024, 520.9, 5180, 104.5, 73.0],
  ['205110035', 'Sabancı Üniversitesi', 'Vakıf', 'İstanbul', 'Mühendislik ve Doğa Bilimleri (Burslu)', 'SAY', 2024, 540.4, 1040, 109.5, 76.5],
  ['103410101', 'Ege Üniversitesi', 'Devlet', 'İzmir', 'Diş Hekimliği', 'SAY', 2024, 488.6, 22400, 96.0, 66.0],
  ['101110153', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Diş Hekimliği', 'SAY', 2024, 491.8, 20100, 97.0, 66.5],
  ['104810099', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Eczacılık', 'SAY', 2024, 476.5, 31500, 93.0, 63.0],
  ['105510345', 'İstanbul Teknik Üniversitesi (İTÜ)', 'Devlet', 'İstanbul', 'Mimarlık', 'SAY', 2024, 490.2, 21200, 96.5, 66.0],

  // ---- YKS SÖZ (18 program) ----
  ['102210083', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'Tarih', 'SÖZ', 2024, 469.5, 420, 90.0, 72.5],
  ['104010088', 'Galatasaray Üniversitesi', 'Devlet', 'İstanbul', 'İletişim', 'SÖZ', 2024, 474.2, 290, 91.5, 73.0],
  ['108410144', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'Tarih', 'SÖZ', 2024, 444.8, 1750, 84.5, 69.0],
  ['104810821', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Özel Eğitim Öğretmenliği', 'SÖZ', 2024, 446.2, 1620, 85.0, 69.5],
  ['104110923', 'Gazi Üniversitesi', 'Devlet', 'Ankara', 'Özel Eğitim Öğretmenliği', 'SÖZ', 2024, 439.5, 2480, 83.0, 68.5],
  ['107210895', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'Özel Eğitim Öğretmenliği', 'SÖZ', 2024, 437.8, 2760, 82.5, 68.0],
  ['101110232', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Okul Öncesi Öğretmenliği', 'SÖZ', 2024, 428.4, 4850, 80.0, 66.5],
  ['104810187', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Okul Öncesi Öğretmenliği', 'SÖZ', 2024, 431.2, 4120, 81.0, 67.0],
  ['104110192', 'Gazi Üniversitesi', 'Devlet', 'Ankara', 'Okul Öncesi Öğretmenliği', 'SÖZ', 2024, 425.1, 5780, 79.0, 66.0],
  ['103410164', 'Ege Üniversitesi', 'Devlet', 'İzmir', 'Okul Öncesi Öğretmenliği', 'SÖZ', 2024, 422.6, 6650, 78.5, 65.5],
  ['104110244', 'Gazi Üniversitesi', 'Devlet', 'Ankara', 'Türkçe Öğretmenliği', 'SÖZ', 2024, 418.4, 8450, 77.0, 64.5],
  ['107210302', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'Türkçe Öğretmenliği', 'SÖZ', 2024, 416.2, 9550, 76.5, 64.0],
  ['101110408', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Gazetecilik', 'SÖZ', 2024, 405.8, 16200, 74.0, 62.0],
  ['105610515', 'İstanbul Üniversitesi', 'Devlet', 'İstanbul', 'Halkla İlişkiler ve Tanıtım', 'SÖZ', 2024, 414.5, 10450, 76.0, 63.5],
  ['104810248', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Türk Dili ve Edebiyatı', 'SÖZ', 2024, 404.2, 17600, 73.5, 61.5],
  ['105610366', 'İstanbul Üniversitesi', 'Devlet', 'İstanbul', 'Tarih', 'SÖZ', 2024, 408.9, 14100, 74.5, 62.5],
  ['206110851', 'Yeditepe Üniversitesi', 'Vakıf', 'İstanbul', 'Gastronomi ve Mutfak Sanatları (Burslu)', 'SÖZ', 2024, 442.1, 2080, 84.0, 68.5],
  ['204810412', 'Özyeğin Üniversitesi', 'Vakıf', 'İstanbul', 'Gastronomi ve Mutfak Sanatları (Burslu)', 'SÖZ', 2024, 449.5, 1340, 86.0, 70.0],
];

export const STARTER_YOKATLAS_PROGRAMS: YokAtlasProgram[] =
  RAW_YOKATLAS_STARTER_SEEDS.map(hydrateSeedRow);

export function normalizeTrSearch(value: string): string {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getScoreTypeForSimulatorTab(tab: SimulatorExamTab): YokAtlasScoreType | null {
  if (tab === 'YKS_EA') return 'EA';
  if (tab === 'YKS_SAY') return 'SAY';
  if (tab === 'YKS_SOZ') return 'SÖZ';
  return null;
}

export function filterYokAtlasPrograms(params: {
  programs: YokAtlasProgram[];
  scoreType?: YokAtlasScoreType | 'ALL';
  query?: string;
  universityType?: 'ALL' | YokAtlasUniversityType;
}): YokAtlasProgram[] {
  const normalizedQuery = normalizeTrSearch(params.query || '');
  const tokens = normalizedQuery ? normalizedQuery.split(' ').filter(Boolean) : [];

  return params.programs
    .filter((program) => {
      if (!program.active) return false;
      if (params.scoreType && params.scoreType !== 'ALL' && program.score_type !== params.scoreType) {
        return false;
      }
      if (
        params.universityType &&
        params.universityType !== 'ALL' &&
        program.university_type !== params.universityType
      ) {
        return false;
      }
      if (tokens.length > 0) {
        const haystack = normalizeTrSearch(
          `${program.university_name} ${program.department_name} ${program.city} ${program.yop_kodu}`
        );
        return tokens.every((tok) => haystack.includes(tok));
      }
      return true;
    })
    .sort((a, b) => a.base_rank - b.base_rank);
}

export function validateYokAtlasProgramInput(
  raw: Record<string, unknown>
): { ok: true; program: YokAtlasProgram } | { ok: false; error: string } {
  const yopKodu = String(raw.yop_kodu ?? raw.yopKodu ?? '').replace(/[^0-9]/g, '').slice(0, 16);
  if (!yopKodu || yopKodu.length < 5) {
    return { ok: false, error: 'Geçerli bir yop_kodu (en az 5 rakam) gerekli.' };
  }

  const universityName = String(raw.university_name ?? raw.universityName ?? '').trim().slice(0, 160);
  const departmentName = String(raw.department_name ?? raw.departmentName ?? '').trim().slice(0, 160);
  const city = String(raw.city ?? '').trim().slice(0, 80) || 'Türkiye';

  if (!universityName || !departmentName) {
    return { ok: false, error: 'Üniversite adı ve bölüm adı zorunludur.' };
  }

  const rawUniType = String(raw.university_type ?? raw.universityType ?? 'Devlet').trim();
  const universityType: YokAtlasUniversityType =
    normalizeTrSearch(rawUniType) === 'vakif' ? 'Vakıf' : 'Devlet';

  const rawScoreType = String(raw.score_type ?? raw.scoreType ?? 'EA')
    .trim()
    .toUpperCase();
  let scoreType: YokAtlasScoreType = 'EA';
  if (rawScoreType === 'SAY') scoreType = 'SAY';
  else if (rawScoreType === 'SÖZ' || rawScoreType === 'SOZ') scoreType = 'SÖZ';
  else if (rawScoreType === 'DİL' || rawScoreType === 'DIL' || rawScoreType === 'YDT') scoreType = 'DİL';
  else if (rawScoreType === 'EA') scoreType = 'EA';
  else {
    return { ok: false, error: `Geçersiz puan türü: ${rawScoreType} (EA, SAY, SÖZ, DİL olmalı).` };
  }

  const dataYear = Math.min(
    2035,
    Math.max(2018, Math.round(Number(raw.data_year ?? raw.dataYear ?? 2024) || 2024))
  );
  const baseScore = Number(Number(raw.base_score ?? raw.baseScore ?? 0).toFixed(2));
  const baseRank = Math.max(1, Math.round(Number(raw.base_rank ?? raw.baseRank ?? 0)));
  const tytAvgNet = Math.min(120, Math.max(0, Number(Number(raw.tyt_avg_net ?? raw.tytAvgNet ?? 0).toFixed(2))));
  const aytAvgNet = Math.min(80, Math.max(0, Number(Number(raw.ayt_avg_net ?? raw.aytAvgNet ?? 0).toFixed(2))));
  const totalProvided = Number(raw.total_avg_net ?? raw.totalAvgNet);
  const totalAvgNet =
    Number.isFinite(totalProvided) && totalProvided > 0
      ? Number(Math.min(200, totalProvided).toFixed(2))
      : Number((tytAvgNet + aytAvgNet).toFixed(2));

  if (!Number.isFinite(baseScore) || baseScore < 100 || baseScore > 600) {
    return { ok: false, error: `${yopKodu}: Geçersiz taban puanı (${baseScore}).` };
  }
  if (!Number.isFinite(baseRank) || baseRank < 1 || baseRank > 5000000) {
    return { ok: false, error: `${yopKodu}: Geçersiz başarı sırası (${baseRank}).` };
  }

  const active = raw.active === false || String(raw.active).toLowerCase() === 'false' ? false : true;
  const yokatlasUrl = sanitizeYokAtlasUrl(raw.yokatlas_url ?? raw.yokatlasUrl, yopKodu);

  return {
    ok: true,
    program: {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `yop-${yopKodu}`,
      yop_kodu: yopKodu,
      university_name: universityName,
      university_type: universityType,
      city,
      department_name: departmentName,
      score_type: scoreType,
      data_year: dataYear,
      base_score: baseScore,
      base_rank: baseRank,
      tyt_avg_net: tytAvgNet,
      ayt_avg_net: aytAvgNet,
      total_avg_net: totalAvgNet,
      yokatlas_url: yokatlasUrl,
      active,
    },
  };
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseBulkYokAtlasText(rawText: string): {
  validPrograms: YokAtlasProgram[];
  errors: string[];
} {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { validPrograms: [], errors: ['Boş veri gönderildi. JSON veya CSV formatında veri girin.'] };
  }

  const validPrograms: YokAtlasProgram[] = [];
  const errors: string[] = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const rows = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { programs?: unknown[] })?.programs)
        ? (parsed as { programs: unknown[] }).programs
        : [parsed];

      rows.forEach((item, idx) => {
        if (!item || typeof item !== 'object') {
          errors.push(`Satır ${idx + 1}: Geçersiz nesne formatı.`);
          return;
        }
        const check = validateYokAtlasProgramInput(item as Record<string, unknown>);
        if (check.ok) {
          validPrograms.push(check.program);
        } else {
          errors.push(`Satır ${idx + 1}: ${check.error}`);
        }
      });
      return { validPrograms, errors };
    } catch {
      return { validPrograms: [], errors: ['JSON ayrıştırılamadı. Sözdizimini kontrol edin.'] };
    }
  }

  // CSV / semicolon-delimited parsing
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      validPrograms: [],
      errors: ['CSV formatında en az bir başlık satırı ve bir veri satırı bulunmalıdır.'],
    };
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = parseCsvLine(lines[0], delimiter).map((h) => h.trim());

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i], delimiter);
    const obj: Record<string, unknown> = {};
    headers.forEach((header, colIdx) => {
      obj[header] = cols[colIdx] ?? '';
    });
    const check = validateYokAtlasProgramInput(obj);
    if (check.ok) {
      validPrograms.push(check.program);
    } else {
      errors.push(`Satır ${i + 1}: ${check.error}`);
    }
  }

  return { validPrograms, errors };
}

export interface CustomGoalSummary {
  tab: SimulatorExamTab;
  targetSchool: string;
  targetDepartment: string;
  displayTitle: string;
  primarySectionLabel: string;
  primaryTargetNet: number;
  primaryMaxNet: number;
  secondarySectionLabel: string;
  secondaryTargetNet: number;
  secondaryMaxNet: number;
  totalTargetNet: number;
  totalMaxNet: number;
  wizardExamType: 'YKS' | 'LGS' | 'KPSS';
  wizardBoxField?: CoachingBoxField;
  wizardTrackLabel: string;
}

export function buildCustomGoalSummary(params: {
  tab: SimulatorExamTab;
  targetSchool: string;
  targetDepartment: string;
  primaryNet: number;
  secondaryNet: number;
}): CustomGoalSummary {
  const tabMeta = SIMULATOR_TABS.find((t) => t.id === params.tab) || SIMULATOR_TABS[0];
  const clampedPrimary = Number(
    Math.min(tabMeta.primaryMax, Math.max(0, Number.isFinite(params.primaryNet) ? params.primaryNet : 0)).toFixed(2)
  );
  const clampedSecondary = Number(
    Math.min(tabMeta.secondaryMax, Math.max(0, Number.isFinite(params.secondaryNet) ? params.secondaryNet : 0)).toFixed(2)
  );
  const totalTargetNet = Number((clampedPrimary + clampedSecondary).toFixed(2));
  const cleanSchool = params.targetSchool.trim().slice(0, 120);
  const cleanDepartment = params.targetDepartment.trim().slice(0, 120);

  const displayTitle = cleanSchool && cleanDepartment
    ? `${cleanSchool} — ${cleanDepartment}`
    : cleanDepartment || cleanSchool || `Özel ${tabMeta.label} Hedefi`;

  return {
    tab: tabMeta.id,
    targetSchool: cleanSchool,
    targetDepartment: cleanDepartment,
    displayTitle,
    primarySectionLabel: tabMeta.primaryLabel,
    primaryTargetNet: clampedPrimary,
    primaryMaxNet: tabMeta.primaryMax,
    secondarySectionLabel: tabMeta.secondaryLabel,
    secondaryTargetNet: clampedSecondary,
    secondaryMaxNet: tabMeta.secondaryMax,
    totalTargetNet,
    totalMaxNet: tabMeta.primaryMax + tabMeta.secondaryMax,
    wizardExamType: tabMeta.examType,
    wizardBoxField: tabMeta.wizardBoxField,
    wizardTrackLabel: tabMeta.label,
  };
}

export function getPresetsForSimulatorTab(tab: SimulatorExamTab): TargetDepartmentPreset[] {
  return TARGET_DEPARTMENT_PRESETS.filter((p) => p.tab === tab);
}

export function isLiveSnapshotCompatibleWithTab(
  snapshot: LiveCalculatorSnapshot | null,
  tab: SimulatorExamTab
): boolean {
  if (!snapshot || !snapshot.hasInput) return false;
  if (tab === 'LGS') return snapshot.exam === 'LGS';
  if (tab === 'KPSS') return snapshot.exam === 'KPSS';
  if (snapshot.exam !== 'YKS') return false;
  if (tab === 'YKS_EA') return snapshot.yksField === 'EA';
  if (tab === 'YKS_SAY') return snapshot.yksField === 'SAY';
  if (tab === 'YKS_SOZ') return snapshot.yksField === 'SOZ';
  return false;
}

export function extractLiveSectionNets(
  snapshot: LiveCalculatorSnapshot | null,
  tab: SimulatorExamTab
): { primaryNet: number; secondaryNet: number; totalNet: number } {
  if (!snapshot || !isLiveSnapshotCompatibleWithTab(snapshot, tab)) {
    return { primaryNet: 0, secondaryNet: 0, totalNet: 0 };
  }
  const nets = snapshot.sectionNets || {};
  if (tab === 'LGS') {
    return {
      primaryNet: Number(nets['lgs-sozel'] || 0),
      secondaryNet: Number(nets['lgs-sayisal'] || 0),
      totalNet: Number(snapshot.totalNet || 0),
    };
  }
  if (tab === 'KPSS') {
    return {
      primaryNet: Number(nets['kpss-gy'] || 0),
      secondaryNet: Number(nets['kpss-gk'] || 0),
      totalNet: Number(snapshot.totalNet || 0),
    };
  }
  const aytKey =
    tab === 'YKS_EA'
      ? 'yks-ayt-ea'
      : tab === 'YKS_SAY'
      ? 'yks-ayt-say'
      : 'yks-ayt-soz';
  return {
    primaryNet: Number(nets['yks-tyt'] || 0),
    secondaryNet: Number(nets[aytKey] || 0),
    totalNet: Number(snapshot.totalNet || 0),
  };
}

export function computeRemainingNetToTarget(
  currentNet: number,
  targetNet: number
): { remainingNet: number; reached: boolean } {
  const safeCurrent = Number.isFinite(currentNet) ? Math.max(0, currentNet) : 0;
  const safeTarget = Number.isFinite(targetNet) && targetNet > 0 ? targetNet : 1;
  const remainingNet = Math.max(0, Number((safeTarget - safeCurrent).toFixed(2)));
  return {
    remainingNet,
    reached: safeCurrent >= safeTarget,
  };
}

export function computeTargetProgressPercent(currentNet: number, targetNet: number): number {
  const safeCurrent = Number.isFinite(currentNet) ? Math.max(0, currentNet) : 0;
  const safeTarget = Number.isFinite(targetNet) && targetNet > 0 ? targetNet : 1;
  return Math.min(100, Math.round((safeCurrent / safeTarget) * 100));
}
