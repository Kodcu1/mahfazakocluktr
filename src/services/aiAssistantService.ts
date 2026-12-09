import {
  AcademicAiPolicyConfig,
  AytField,
  CoachAcademicAnalysisReport,
  CoachProfile,
  DeficitRootCauseType,
  ExamResult,
  ExamType,
  PomodoroSession,
  StudentProfile,
  StudyLog,
  StudyTask,
} from '../types';
import {
  EXAM_CONFIGS,
  getBranchTeacherBlueprint,
  getExamProfileSummaryLabel,
  getStudySubjectsForProfile,
  StudySubjectDefinition,
} from '../config/exams';
import {
  FlatCurriculumItem,
  flattenCurriculumNodes,
  getCurriculumSubjectsForProfile,
  KpssLevel,
} from '../config/curriculumCatalog';
import { encodeQuestTagMeta } from '../config/leagueAndXpConfig';
import {
  evaluateCompanionSafety,
  sanitizeCompanionOutput,
  type CompanionSafetyCategory,
} from '../config/companionSafety';

export type AiEngineMode = 'gemini' | 'rule_based';

export const AI_UNCONFIGURED_BANNER =
  'Yapay zekâ bağlantısı henüz yapılandırılmamış. Şu anda mevcut öğrenci verileriyle akıllı yerel analiz ve program motoru kullanılıyor.';

export const AI_FALLBACK_NOTICE =
  'Canlı Gemini bağlantısı şu an yanıt veremediği için Akıllı Yerel Analiz ve Program Motoru ile devam edildi.';

export type CoachStrategyKey =
  | 'eksik_konu'
  | 'deneme_hiz'
  | 'genel_tekrar'
  | 'net_artirma'
  | 'hafif_toparlanma'
  | 'son_30_gun'
  | 'ozel_program';

export interface CoachStrategyPreset {
  key: CoachStrategyKey;
  label: string;
  description: string;
  intensity: 'hafif' | 'dengeli' | 'yogun';
  defaultHours: number;
  defaultQuestions: number;
  subjectDistributionMode: 'dengeli' | 'zayif_agirlikli' | 'branş_odakli';
}

export const COACH_STRATEGY_PRESETS: CoachStrategyPreset[] = [
  {
    key: 'eksik_konu',
    label: 'Eksik Konu Kapatma',
    description: 'Zayıf branş ve eksik kazanımlara konu + soru bloklarıyla yoğunlaşır.',
    intensity: 'dengeli',
    defaultHours: 3.5,
    defaultQuestions: 90,
    subjectDistributionMode: 'zayif_agirlikli',
  },
  {
    key: 'deneme_hiz',
    label: 'Deneme ve Hız Kampı',
    description: 'Süre kontrollü soru çözümü ve sık deneme pratiğiyle hızı artırır.',
    intensity: 'yogun',
    defaultHours: 4.5,
    defaultQuestions: 140,
    subjectDistributionMode: 'dengeli',
  },
  {
    key: 'genel_tekrar',
    label: 'Genel Tekrar Programı',
    description: 'Tüm alan derslerinde kısa özet tekrar + karma test dengesi kurar.',
    intensity: 'dengeli',
    defaultHours: 3,
    defaultQuestions: 90,
    subjectDistributionMode: 'dengeli',
  },
  {
    key: 'net_artirma',
    label: 'Net Artırma Programı',
    description: 'Yanlış ve boş bırakılan derslere nokta atışı pratik yerleştirir.',
    intensity: 'yogun',
    defaultHours: 4,
    defaultQuestions: 120,
    subjectDistributionMode: 'zayif_agirlikli',
  },
  {
    key: 'hafif_toparlanma',
    label: 'Hafifletilmiş Toparlanma',
    description: 'Yorgunluk veya tempo düşüşünde ulaşılabilir bloklarla ritmi korur.',
    intensity: 'hafif',
    defaultHours: 2,
    defaultQuestions: 50,
    subjectDistributionMode: 'dengeli',
  },
  {
    key: 'son_30_gun',
    label: 'Sınava Son 30 Gün',
    description: 'Deneme + yanlış analizi + yüksek getirili tekrar önceliği uygular.',
    intensity: 'yogun',
    defaultHours: 5,
    defaultQuestions: 150,
    subjectDistributionMode: 'zayif_agirlikli',
  },
  {
    key: 'ozel_program',
    label: 'Koçun Özel Programı',
    description: 'Koçun yazılı talimatı, konu öncelikleri ve dağılım tercihini esas alır.',
    intensity: 'dengeli',
    defaultHours: 3.5,
    defaultQuestions: 100,
    subjectDistributionMode: 'branş_odakli',
  },
];

export type PedagogicalTaskType =
  | 'gunluk_rutin'
  | 'konu_ogrenme'
  | 'konu_tekrari'
  | 'cozumlu_ornek'
  | 'soru_cozumu'
  | 'aktif_hatirlama'
  | 'aralikli_tekrar'
  | 'yanlis_analizi'
  | 'brans_denemesi'
  | 'genel_deneme'
  | 'eksik_kapatma'
  | 'hiz_calismasi';

export const PEDAGOGICAL_TYPE_LABELS: Record<PedagogicalTaskType, string> = {
  gunluk_rutin: 'Günlük Rutin',
  konu_ogrenme: 'Konu Öğrenme',
  konu_tekrari: 'Konu Tekrarı',
  cozumlu_ornek: 'Çözümlü Örnek',
  soru_cozumu: 'Soru Çözümü',
  aktif_hatirlama: 'Aktif Hatırlama',
  aralikli_tekrar: 'Aralıklı Tekrar',
  yanlis_analizi: 'Yanlış Analizi',
  brans_denemesi: 'Branş Denemesi',
  genel_deneme: 'Genel Deneme',
  eksik_kapatma: 'Eksik Kapatma',
  hiz_calismasi: 'Hız Çalışması',
};

export const NINE_CORE_PEDAGOGICAL_CATEGORIES: Array<{
  key: PedagogicalTaskType;
  label: string;
}> = [
  { key: 'gunluk_rutin', label: 'Günlük rutin' },
  { key: 'konu_ogrenme', label: 'Konu öğrenme' },
  { key: 'konu_tekrari', label: 'Konu tekrarı' },
  { key: 'soru_cozumu', label: 'Soru çözümü' },
  { key: 'brans_denemesi', label: 'Branş denemesi' },
  { key: 'genel_deneme', label: 'Genel deneme' },
  { key: 'yanlis_analizi', label: 'Yanlış analizi' },
  { key: 'eksik_kapatma', label: 'Eksik kapatma' },
  { key: 'hiz_calismasi', label: 'Hız çalışması' },
];

export const DEFICIT_ROOT_CAUSE_OPTIONS: DeficitRootCauseType[] = [
  'Bilgi eksiği',
  'Kavrama eksiği',
  'Soru tipi eksiği',
  'İşlem eksiği',
  'Hız eksiği',
  'Dikkat hatası',
  'Tekrar ihtiyacı',
];

export function mapPedagogicalTypeToStudyTaskType(
  pedType?: PedagogicalTaskType,
  fallback: StudyTask['type'] = 'soru'
): StudyTask['type'] {
  switch (pedType) {
    case 'konu_ogrenme':
    case 'cozumlu_ornek':
    case 'eksik_kapatma':
      return 'konu';
    case 'konu_tekrari':
    case 'aktif_hatirlama':
    case 'aralikli_tekrar':
    case 'yanlis_analizi':
      return 'tekrar';
    case 'brans_denemesi':
    case 'genel_deneme':
      return 'deneme';
    case 'gunluk_rutin':
    case 'soru_cozumu':
    case 'hiz_calismasi':
      return 'soru';
    default:
      return fallback;
  }
}

export interface UnifiedDeficitItem {
  id: string;
  subject: string;
  unit?: string;
  topic: string;
  subtopic?: string;
  topicId?: string;
  source: 'deneme_ai' | 'mufredat' | 'koc_manuel';
  severity: 1 | 2 | 3 | 4 | 5;
  rootCause?: DeficitRootCauseType;
  reason?: string;
  learningOutcome?: string;
  prerequisiteTopicIds?: string[];
  estimatedMinutes?: number;
  curriculumVersion?: string;
  sourceLabel?: string;
}

export interface SubjectPriorityScore {
  subject: string;
  totalScore: number;
  examWeightScore: number;
  deficitSeverityScore: number;
  netGapScore: number;
  topicPriorityScore: number;
  timePressureScore: number;
  rationale: string;
}

export interface PlanQualityCheckItem {
  id: string;
  code: number;
  title: string;
  passed: boolean;
  severity: 'critical' | 'warning';
  detail: string;
}

export interface PlanQualityReport {
  passedCritical: boolean;
  score: number;
  passedCount: number;
  totalChecks: 12;
  checks: PlanQualityCheckItem[];
  blockingReasons: string[];
}

export interface ParsedPreviousScheduleItem {
  id: string;
  dayIndex: number;
  dayLabel: string;
  startTime?: string;
  subject: string;
  unit?: string;
  topic: string;
  subtopic?: string;
  durationMinutes: number;
  targetQuestions: number;
  pedagogicalType: PedagogicalTaskType;
  completed: boolean;
  sourceReference?: string;
  coachNote?: string;
}

export interface ParsedPreviousSchedule {
  fileName: string;
  summary: string;
  detectedIntensity: 'hafif' | 'dengeli' | 'yogun';
  coachNotes: string;
  items: ParsedPreviousScheduleItem[];
  mode: AiEngineMode;
  notice?: string;
}

export interface ScheduleComparisonSummary {
  previousTotalMinutes: number;
  newTotalMinutes: number;
  previousTotalQuestions: number;
  newTotalQuestions: number;
  unfinishedCarryOverCount: number;
  coveredCarryOverCount: number;
  subjectDeltas: Array<{
    subject: string;
    previousMinutes: number;
    newMinutes: number;
    previousQuestions: number;
    newQuestions: number;
  }>;
}

export interface WeeklyPlanWizardParams {
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD optional
  planDurationDays?: 7 | 14 | 30;
  kpssLevel?: KpssLevel;
  dailyHours: number;
  dailyQuestionTarget: number;
  studyDays: number[]; // 0=Pazartesi .. 6=Pazar
  prioritySubjects: string[];
  difficultSubjects?: string[];
  schoolCourseHoursNote?: string;
  learningPaceNote?: string;
  completionRatePercent?: number;
  uploadedPreviousSchedule?: ParsedPreviousSchedule | null;
  mockExamDay: number | null; // 0..6 or null
  branchMockDays?: number[]; // 0..6
  strategyKey?: CoachStrategyKey;
  intensity?: 'hafif' | 'dengeli' | 'yogun';
  topicPriorities?: string;
  subjectDistributionMode?: 'dengeli' | 'zayif_agirlikli' | 'branş_odakli';
  mockExamFrequency?: 'yok' | 'haftada_1' | 'haftada_2';
  restDays?: number[];
  coachInstruction?: string;
  breakNote?: string;
  singleSubjectException?: boolean;
  selectedDeficits?: UnifiedDeficitItem[];
  priorityWeights?: {
    exam: number;
    deficit: number;
    netGap: number;
    topic: number;
    time: number;
  };
  aiPolicies?: AcademicAiPolicyConfig;
}

export interface DraftWeeklyPlanItem {
  id: string;
  dayIndex: number; // 0..29 relative offset from startDate
  dayLabel: string;
  dueDate: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  repetitionDate?: string; // YYYY-MM-DD adaptive +1/+3/+7/+14
  publishedToStudent?: boolean;
  subject: string;
  topic: string;
  title: string;
  description?: string;
  type: 'soru' | 'konu' | 'deneme' | 'tekrar';
  pedagogicalType?: PedagogicalTaskType;
  unit?: string;
  subtopic?: string;
  learningOutcome?: string;
  methodSummary?: string;
  objective?: string;
  instructions?: string;
  successCriteria?: string;
  sourceReference?: string;
  metacognitionQuestion?: string;
  prerequisiteTopicIds?: string[];
  deficitSource?: 'deneme_ai' | 'mufredat' | 'koc_manuel' | 'otomatik_denge';
  curriculumVersion?: string;
  durationMinutes: number;
  targetQuestions: number;
  priority: 'Düşük' | 'Orta' | 'Yüksek';
  difficulty: 'Kolay' | 'Orta' | 'Zor';
  xpReward: number;
  coachNote: string;
  accentHex: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export interface ExamXrayResult {
  hasExams: boolean;
  analyzedExamCount: number;
  risingStarSubject: string;
  risingStarDetail: string;
  urgentSubject: string;
  urgentDetail: string;
  netLossSubject: string;
  netLossDetail: string;
  statusSummary: string;
  rootCauses: string[];
  actionPlan: string[];
  mode: AiEngineMode;
  notice?: string;
}

export interface ParentBulletinDrafts {
  whatsappWarm: string;
  formalMeeting: string;
  monthlyReport: string;
  metricsSummary: {
    weeklyMinutes: number;
    weeklyQuestions: number;
    taskCompletionRate: number | null;
    completedTasksCount: number;
    totalActiveTasksCount: number;
    latestExamNet: number | null;
    examNetDelta: number | null;
  };
  mode: AiEngineMode;
  notice?: string;
}

export interface SuggestedChatTask {
  dayIndex: number;
  subject: string;
  topic: string;
  title: string;
  type: DraftWeeklyPlanItem['type'];
  durationMinutes: number;
  targetQuestions: number;
  priority: DraftWeeklyPlanItem['priority'];
  coachNote: string;
}

export interface AiChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: AiEngineMode;
  createdAt: string;
  suggestedTasks?: SuggestedChatTask[];
  isError?: boolean;
  retryPrompt?: string;
}

export interface StudentStudioKpiSummary {
  latestNetLabel: string;
  netTrendLabel: string;
  weeklyStudyLabel: string;
  weeklyQuestionsLabel: string;
  taskCompletionLabel: string;
  weakestSubjectLabel: string;
  streakDays: number;
}

export interface WeeklyPlanSummaryMetrics {
  totalTasks: number;
  totalMinutes: number;
  totalQuestions: number;
  activeDayCount: number;
  avgDailyMinutes: number;
  avgDailyQuestions: number;
  subjectBreakdown: Array<{ subject: string; minutes: number; questions: number; count: number }>;
}

export interface ExamSubjectDeltaRow {
  subjectName: string;
  latestNet: number;
  previousNet: number | null;
  delta: number | null;
  accuracyPercent: number;
  wrongCount: number;
  emptyCount: number;
  tag: 'Güçlü' | 'Gelişiyor' | 'Acil Müdahale' | 'Dengeli';
}

export interface CoachStudioPersistedDraft {
  draftPlan: DraftWeeklyPlanItem[];
  planSummary: string;
  wizardParams: WeeklyPlanWizardParams;
  savedAt: string;
  lastApprovedHash?: string;
  lastApprovedAt?: string;
  status: 'Taslak' | 'Onaylandı ve Öğrenciye Atandı';
}

const TURKISH_WEEKDAYS = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
];

function addDaysIso(baseDateIso: string, dayOffset: number): string {
  const parts = baseDateIso.split('-').map((p) => parseInt(p, 10));
  const date =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + dayOffset))
      : new Date(Date.now() + dayOffset * 86400000);
  return date.toISOString().split('T')[0];
}

function getTurkishDayLabel(isoDate: string, fallbackIndex: number): string {
  const parts = isoDate.split('-').map((p) => parseInt(p, 10));
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
    const trIdx = jsDay === 0 ? 6 : jsDay - 1;
    return `${TURKISH_WEEKDAYS[trIdx]} (${isoDate.slice(5).split('-').reverse().join('.')})`;
  }
  return TURKISH_WEEKDAYS[fallbackIndex % 7];
}

const EXTRA_TOPIC_SAMPLES: Record<string, { sampleTopics: string[]; accentHex: string; bgClass: string; textClass: string; borderClass: string }> = {
  geometri: {
    sampleTopics: ['Üçgenlerde Açı & Benzerlik', 'Çokgenler ve Dörtgenler', 'Çember ve Daire', 'Analitik Geometri'],
    accentHex: '#0F766E',
    bgClass: 'bg-[#F0FDFA]',
    textClass: 'text-[#0F766E]',
    borderClass: 'border-[#99F6E4]',
  },
  'türk dili ve edebiyatı': {
    sampleTopics: ['Divan Edebiyatı', 'Tanzimat ve Servetifünun', 'Cumhuriyet Dönemi Şiir', 'Roman İnceleme'],
    accentHex: '#C66B4E',
    bgClass: 'bg-[#FAF0EC]',
    textClass: 'text-[#A65338]',
    borderClass: 'border-[#EBD6CE]',
  },
  edebiyat: {
    sampleTopics: ['Divan Edebiyatı', 'Tanzimat ve Servetifünun', 'Cumhuriyet Dönemi Şiir', 'Roman İnceleme'],
    accentHex: '#C66B4E',
    bgClass: 'bg-[#FAF0EC]',
    textClass: 'text-[#A65338]',
    borderClass: 'border-[#EBD6CE]',
  },
  'felsefe grubu': {
    sampleTopics: ['Bilgi & Varlık Felsefesi', 'Psikoloji Temel Süreçler', 'Sosyoloji & Kültür', 'Klasik Mantık'],
    accentHex: '#475569',
    bgClass: 'bg-[#F1F5F9]',
    textClass: 'text-[#334155]',
    borderClass: 'border-[#CBD5E1]',
  },
  felsefe: {
    sampleTopics: ['Bilgi Felsefesi', 'Varlık & Ahlak Felsefesi', 'Siyaset & Sanat Felsefesi', 'Klasik Mantık'],
    accentHex: '#475569',
    bgClass: 'bg-[#F1F5F9]',
    textClass: 'text-[#334155]',
    borderClass: 'border-[#CBD5E1]',
  },
  't.c. inkılap tarihi ve atatürkçülük': {
    sampleTopics: ['Bir Kahraman Doğuyor', 'Millî Uyanış', 'Ya İstiklal Ya Ölüm', 'Atatürkçülük ve Çağdaşlaşan Türkiye'],
    accentHex: '#C39A50',
    bgClass: 'bg-[#FAF5EB]',
    textClass: 'text-[#926E2A]',
    borderClass: 'border-[#EAE0C8]',
  },
  'din kültürü ve ahlak bilgisi': {
    sampleTopics: ['Kader İnancı', 'Zekât ve Sadaka', 'Din ve Hayat', 'Hz. Muhammed’in Örnekliği'],
    accentHex: '#7A8C6E',
    bgClass: 'bg-[#F3F5F0]',
    textClass: 'text-[#55644B]',
    borderClass: 'border-[#DCE2D7]',
  },
  'yabancı dil (ingilizce)': {
    sampleTopics: ['Friendship', 'Teen Life', 'In the Kitchen', 'Science & Reading'],
    accentHex: '#C66B4E',
    bgClass: 'bg-[#FAF0EC]',
    textClass: 'text-[#A65338]',
    borderClass: 'border-[#EBD6CE]',
  },
};

export function getStrictAiSubjectCatalog(
  examType: ExamType,
  aytField: AytField = 'sayisal'
): StudySubjectDefinition[] {
  const blueprint = getBranchTeacherBlueprint(examType, aytField);
  const fullProfiles = getStudySubjectsForProfile(examType, aytField);

  return blueprint.map((bp) => {
    const bpLower = bp.branchName.trim().toLowerCase();
    const extra = EXTRA_TOPIC_SAMPLES[bpLower];
    const matched =
      fullProfiles.find((s) => s.name.trim().toLowerCase() === bpLower) ||
      fullProfiles.find(
        (s) =>
          bpLower.includes(s.name.trim().toLowerCase()) ||
          s.name.trim().toLowerCase().includes(bpLower)
      );

    return {
      id: bp.branchId,
      name: bp.branchName,
      scopeLabel: bp.examScopeLabel,
      accentHex: extra?.accentHex || matched?.accentHex || '#0F766E',
      bgClass: extra?.bgClass || matched?.bgClass || 'bg-[#F0FDFA]',
      textClass: extra?.textClass || matched?.textClass || 'text-[#0F766E]',
      borderClass: extra?.borderClass || matched?.borderClass || 'border-[#99F6E4]',
      iconKey: matched?.iconKey || 'book',
      sampleTopics:
        extra?.sampleTopics ||
        matched?.sampleTopics || ['Konu Tekrarı', 'Soru Çözümü', 'Hata Analizi'],
    };
  });
}

export function getSubjectVisualsForCatalog(
  subjectName: string,
  catalog: StudySubjectDefinition[]
): Pick<StudySubjectDefinition, 'accentHex' | 'bgClass' | 'textClass' | 'borderClass' | 'sampleTopics'> {
  const normalized = subjectName.trim().toLowerCase();
  const matched =
    catalog.find((s) => s.name.toLowerCase() === normalized) ||
    catalog.find(
      (s) =>
        normalized.includes(s.name.toLowerCase()) ||
        s.name.toLowerCase().includes(normalized)
    ) ||
    catalog[0];

  if (!matched) {
    return {
      accentHex: '#0F766E',
      bgClass: 'bg-[#F0FDFA]',
      textClass: 'text-[#0F766E]',
      borderClass: 'border-[#99F6E4]',
      sampleTopics: ['Genel Tekrar ve Soru Çözümü'],
    };
  }
  return {
    accentHex: matched.accentHex,
    bgClass: matched.bgClass,
    textClass: matched.textClass,
    borderClass: matched.borderClass,
    sampleTopics: matched.sampleTopics,
  };
}

function clampDifficultyByPolicy(
  difficulty: 'Kolay' | 'Orta' | 'Zor',
  maxDifficulty?: 'Kolay' | 'Orta' | 'Zor'
): 'Kolay' | 'Orta' | 'Zor' {
  if (!maxDifficulty || maxDifficulty === 'Zor') return difficulty;
  if (maxDifficulty === 'Orta') return difficulty === 'Zor' ? 'Orta' : difficulty;
  return 'Kolay';
}

export function computeAdaptiveSpacedRepetitionOffsets(params: {
  difficulty?: 'Kolay' | 'Orta' | 'Zor';
  completionRatePercent?: number;
  durationDays?: number;
  customOffsets?: number[];
}): number[] {
  const { difficulty = 'Orta', completionRatePercent = 75, durationDays = 7, customOffsets } = params;
  // Adaptive intervals inspired by +1 / +3 / +7 / +14 retention curves or admin AI policy overrides
  const policyOffsets = Array.isArray(customOffsets)
    ? [...new Set(customOffsets.filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b)
    : [];
  const base =
    policyOffsets.length > 0
      ? policyOffsets
      : difficulty === 'Zor' || completionRatePercent < 65
      ? [1, 3, 7, 14]
      : difficulty === 'Kolay'
      ? [3, 7, 14]
      : [1, 4, 7, 14];
  return base.filter((offset) => offset < Math.max(7, durationDays));
}

function formatClockFromMinutes(totalMinutesFromMidnight: number): string {
  const clamped = Math.max(6 * 60, Math.min(23 * 60 + 30, totalMinutesFromMidnight));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function inferFirstStudySlotMinutes(
  weekdayIdx: number,
  schoolCourseHoursNote?: string
): number {
  const isWeekend = weekdayIdx >= 5;
  const note = (schoolCourseHoursNote || '').toLocaleLowerCase('tr-TR');
  if (isWeekend) {
    if (note.includes('cumartesi') && note.includes('kurs')) return 14 * 60;
    return 10 * 60;
  }
  const match = note.match(/(\d{1,2})[:.](\d{2})\s*-\s*(\d{1,2})[:.](\d{2})/);
  if (match) {
    const endHour = Number(match[3]) || 16;
    const endMin = Number(match[4]) || 0;
    const candidate = endHour * 60 + endMin + 30;
    if (candidate >= 12 * 60 && candidate <= 20 * 60) {
      return candidate;
    }
  }
  if (note.includes('akşam') || note.includes('etüt')) return 18 * 60;
  return 16 * 60 + 30;
}

export function createManualDraftPlanItem(params: {
  student: StudentProfile;
  startDate: string;
  dayIndex: number;
  subjectName?: string;
  pedagogicalType?: PedagogicalTaskType;
  topic?: string;
  unit?: string;
  subtopic?: string;
  learningOutcome?: string;
  startTime?: string;
  sourceReference?: string;
  repetitionDate?: string;
  priority?: DraftWeeklyPlanItem['priority'];
  difficulty?: DraftWeeklyPlanItem['difficulty'];
  durationMinutes?: number;
  targetQuestions?: number;
  coachNote?: string;
  deficitSource?: DraftWeeklyPlanItem['deficitSource'];
}): DraftWeeklyPlanItem {
  const catalog = getStrictAiSubjectCatalog(params.student.exam_type, params.student.ayt_field);
  const sub =
    catalog.find((c) => c.name === params.subjectName) ||
    catalog[0];
  const dayIndex = Math.max(0, Math.min(29, params.dayIndex));
  const dueDate = addDaysIso(params.startDate, dayIndex);
  const subject = sub?.name || params.subjectName || 'Matematik';
  const topic = params.topic?.trim() || sub?.sampleTopics[0] || 'Konu Pekiştirme & Soru Çözümü';
  const visuals = getSubjectVisualsForCatalog(subject, catalog);
  const pedType: PedagogicalTaskType = params.pedagogicalType || 'soru_cozumu';
  const mappedType = mapPedagogicalTypeToStudyTaskType(pedType, 'soru');
  const durationMinutes = Math.max(15, Math.min(240, params.durationMinutes ?? 45));
  const targetQuestions =
    pedType === 'konu_ogrenme'
      ? 0
      : Math.max(0, Math.min(250, params.targetQuestions ?? (mappedType === 'soru' ? 30 : 15)));
  const defaultRepDate =
    params.repetitionDate ||
    (pedType === 'konu_ogrenme' || pedType === 'cozumlu_ornek'
      ? addDaysIso(dueDate, 3)
      : undefined);

  return {
    id: `manual-${dayIndex}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    dayIndex,
    dayLabel: getTurkishDayLabel(dueDate, dayIndex),
    dueDate,
    startTime: params.startTime || '16:30',
    repetitionDate: defaultRepDate,
    publishedToStudent: false,
    subject,
    topic,
    subtopic: params.subtopic,
    unit: params.unit,
    learningOutcome: params.learningOutcome,
    title: `${subject}: ${topic}${params.subtopic ? ` (${params.subtopic})` : ''}`,
    description: `${subject} (${topic}) için ${PEDAGOGICAL_TYPE_LABELS[pedType]} oturumu.`,
    type: mappedType,
    pedagogicalType: pedType,
    methodSummary: PEDAGOGICAL_TYPE_LABELS[pedType],
    objective: params.learningOutcome || `${topic} kazanımını hatasız pekiştirmek.`,
    instructions: 'Konu özetini gözden geçirip süreli blok halinde ilerleyin; zorlandığınız maddeleri işaretleyin.',
    successCriteria:
      pedType === 'konu_ogrenme'
        ? 'Kavram haritası ve kısa özet notu çıkarma.'
        : 'En az %75 doğruluk ve yanlış analizi tamamlama.',
    sourceReference: params.sourceReference || `${subject} Müfredat Kaynağı`,
    metacognitionQuestion: 'Bu oturumda en sık takıldığım adım veya kavram hangisiydi?',
    deficitSource: params.deficitSource || 'koc_manuel',
    durationMinutes,
    targetQuestions,
    priority: params.priority || 'Orta',
    difficulty: params.difficulty || 'Orta',
    xpReward: 60,
    coachNote: params.coachNote || 'Koç tarafından manuel eklendi.',
    accentHex: visuals.accentHex,
    bgClass: visuals.bgClass,
    textClass: visuals.textClass,
    borderClass: visuals.borderClass,
  };
}

export function validateWeeklyPlanConflicts(params: WeeklyPlanWizardParams): string[] {
  const warnings: string[] = [];
  const restSet = new Set(params.restDays || []);
  const effectiveStudyDays = (params.studyDays || []).filter((d) => !restSet.has(d));

  if (effectiveStudyDays.length === 0) {
    warnings.push('Tüm seçili günler dinlenme günü olarak işaretlendi; en az 1 aktif çalışma günü bırakın.');
  }
  if (params.mockExamDay !== null && restSet.has(params.mockExamDay)) {
    warnings.push('Genel deneme günü ile dinlenme günü çakışıyor; deneme günü farklı bir güne alınmalıdır.');
  }
  if (params.endDate && params.startDate && params.endDate < params.startDate) {
    warnings.push('Bitiş tarihi başlangıç tarihinden önce olamaz.');
  }
  if (params.dailyHours > 10) {
    warnings.push(`Günlük ${params.dailyHours} saat çalışma yükü tükenmişlik riski oluşturabilir; 6-8 saat arası önerilir.`);
  }
  const questionsPerHour = params.dailyHours > 0 ? params.dailyQuestionTarget / params.dailyHours : 0;
  if (questionsPerHour > 75) {
    warnings.push(
      `Günlük ${params.dailyQuestionTarget} soru / ${params.dailyHours} saat (${Math.round(questionsPerHour)} soru/saat) gerçekçi çözüm hızını aşıyor olabilir.`
    );
  }
  if (params.intensity === 'hafif' && (params.dailyHours >= 5 || params.dailyQuestionTarget >= 150)) {
    warnings.push('Hafifletilmiş Toparlanma temposu seçiliyken yüksek saat/soru hedefi girildi.');
  }
  if (params.aiPolicies) {
    if (params.aiPolicies.maxDailyMinutes > 0 && params.dailyHours * 60 > params.aiPolicies.maxDailyMinutes) {
      warnings.push(
        `Yönetici AI politikası günlük çalışma süresini en fazla ${params.aiPolicies.maxDailyMinutes} dk ile sınırlar; program üretiminde otomatik dengelenir.`
      );
    }
    if (
      params.aiPolicies.maxDailyQuestions > 0 &&
      params.dailyQuestionTarget > params.aiPolicies.maxDailyQuestions
    ) {
      warnings.push(
        `Yönetici AI politikası günlük soru hedefini en fazla ${params.aiPolicies.maxDailyQuestions} soru ile sınırlar; program üretiminde otomatik dengelenir.`
      );
    }
    if ((params.restDays || []).length < params.aiPolicies.minRestDaysPerWeek) {
      warnings.push(
        `Yönetici AI politikası haftada en az ${params.aiPolicies.minRestDaysPerWeek} dinlenme günü gerektirir; eksik dinlenme günü otomatik korunur.`
      );
    }
  }
  return warnings;
}

export function computeStudentStudioKpis(params: {
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  pomodoroSessions?: PomodoroSession[];
}): StudentStudioKpiSummary {
  const { student, tasks, exams, studyLogs, pomodoroSessions = [] } = params;
  const sortedExams = [...exams].sort((a, b) => a.date.localeCompare(b.date));
  const latestExam = sortedExams[sortedExams.length - 1] || null;
  const prevExam = sortedExams.length >= 2 ? sortedExams[sortedExams.length - 2] : null;

  const latestNetLabel = latestExam ? `${latestExam.total_net.toFixed(1)} Net` : 'Veri bulunamadı';
  let netTrendLabel = 'Veri bulunamadı';
  if (latestExam && prevExam) {
    const diff = Math.round((latestExam.total_net - prevExam.total_net) * 10) / 10;
    netTrendLabel = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} Net`;
  }

  const sevenDaysAgoIso = addDaysIso(new Date().toISOString().split('T')[0], -6);
  const recentLogs = studyLogs.filter((l) => l.date >= sevenDaysAgoIso);
  const logMins = recentLogs.reduce((s, l) => s + (l.duration_minutes || 0), 0);
  const pomoMins = pomodoroSessions
    .filter((p) => (p.ended_at || '').slice(0, 10) >= sevenDaysAgoIso)
    .reduce((s, p) => s + (p.actual_minutes || 0), 0);
  const weeklyMins = logMins + pomoMins;
  const weeklyQs = recentLogs.reduce((s, l) => s + (l.solved_questions || 0), 0);

  const activeTasks = tasks.filter((t) => t.status !== 'İptal edildi');
  const doneTasks = activeTasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  );
  const taskCompletionLabel =
    activeTasks.length > 0
      ? `%${Math.round((doneTasks.length / activeTasks.length) * 100)} (${doneTasks.length}/${activeTasks.length})`
      : 'Veri bulunamadı';

  const xray = analyzeExamsRuleBased(student, exams);
  const weakestSubjectLabel =
    xray.hasExams && xray.urgentSubject !== 'Veri Yok' && xray.urgentSubject !== 'Branş Detayı Eksik'
      ? xray.urgentSubject
      : 'Veri bulunamadı';

  return {
    latestNetLabel,
    netTrendLabel,
    weeklyStudyLabel:
      weeklyMins > 0 ? `${(weeklyMins / 60).toFixed(1)} sa (${weeklyMins} dk)` : 'Veri bulunamadı',
    weeklyQuestionsLabel: weeklyQs > 0 ? `${weeklyQs} soru` : 'Veri bulunamadı',
    taskCompletionLabel,
    weakestSubjectLabel,
    streakDays: student.streak_days || 0,
  };
}

export function computeWeeklyPlanSummaryMetrics(
  items: DraftWeeklyPlanItem[]
): WeeklyPlanSummaryMetrics {
  const totalTasks = items.length;
  const totalMinutes = items.reduce((s, i) => s + (i.durationMinutes || 0), 0);
  const totalQuestions = items.reduce((s, i) => s + (i.targetQuestions || 0), 0);
  const uniqueDays = new Set(items.map((i) => i.dueDate || String(i.dayIndex)));
  const activeDayCount = uniqueDays.size;

  const subjectMap = new Map<string, { minutes: number; questions: number; count: number }>();
  for (const item of items) {
    const cur = subjectMap.get(item.subject) || { minutes: 0, questions: 0, count: 0 };
    cur.minutes += item.durationMinutes || 0;
    cur.questions += item.targetQuestions || 0;
    cur.count += 1;
    subjectMap.set(item.subject, cur);
  }

  return {
    totalTasks,
    totalMinutes,
    totalQuestions,
    activeDayCount,
    avgDailyMinutes: activeDayCount > 0 ? Math.round(totalMinutes / activeDayCount) : 0,
    avgDailyQuestions: activeDayCount > 0 ? Math.round(totalQuestions / activeDayCount) : 0,
    subjectBreakdown: Array.from(subjectMap.entries())
      .map(([subject, stat]) => ({ subject, ...stat }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

export function computeExamSubjectDeltaBreakdown(exams: ExamResult[]): ExamSubjectDeltaRow[] {
  if (!exams || exams.length === 0) return [];
  const sorted = [...exams].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  if (!latest || !latest.branches || latest.branches.length === 0) return [];

  return latest.branches
    .map((b) => {
      const prevBranch = prev?.branches?.find(
        (pb) => pb.subjectName.toLowerCase() === b.subjectName.toLowerCase()
      );
      const delta =
        prevBranch !== undefined
          ? Math.round((b.net - prevBranch.net) * 100) / 100
          : null;
      let tag: ExamSubjectDeltaRow['tag'] = 'Dengeli';
      if (b.accuracyPercent < 55 || (delta !== null && delta <= -1.5)) {
        tag = 'Acil Müdahale';
      } else if (delta !== null && delta >= 1.5) {
        tag = 'Gelişiyor';
      } else if (b.accuracyPercent >= 75) {
        tag = 'Güçlü';
      }
      return {
        subjectName: b.subjectName,
        latestNet: b.net,
        previousNet: prevBranch ? prevBranch.net : null,
        delta,
        accuracyPercent: b.accuracyPercent,
        wrongCount: b.wrong,
        emptyCount: b.empty,
        tag,
      };
    })
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent);
}

export function computeDraftPlanHash(items: DraftWeeklyPlanItem[]): string {
  return items
    .map(
      (i) =>
        `${i.dueDate}|${i.subject}|${i.title.trim()}|${i.topic.trim()}|${i.type}|${i.durationMinutes}|${i.targetQuestions}`
    )
    .join(';;');
}

function getDraftStorageKey(coachId: string, studentId: string): string {
  return `mahfaza_ai_studio_draft_${coachId || 'coach'}_${studentId || 'student'}`;
}

export function saveCoachStudioDraft(
  coachId: string,
  studentId: string,
  draft: CoachStudioPersistedDraft
): boolean {
  try {
    if (typeof localStorage === 'undefined' || !studentId) return false;
    localStorage.setItem(getDraftStorageKey(coachId, studentId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadCoachStudioDraft(
  coachId: string,
  studentId: string
): CoachStudioPersistedDraft | null {
  try {
    if (typeof localStorage === 'undefined' || !studentId) return null;
    const raw = localStorage.getItem(getDraftStorageKey(coachId, studentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CoachStudioPersistedDraft;
    if (!parsed || !Array.isArray(parsed.draftPlan)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function computeWeakSubjectsFromStudentData(
  exams: ExamResult[],
  studyLogs: StudyLog[],
  catalog: StudySubjectDefinition[]
): string[] {
  const scoreMap = new Map<string, { score: number }>();

  for (const cat of catalog) {
    scoreMap.set(cat.name, { score: 0 });
  }

  if (exams && exams.length > 0) {
    const recent = [...exams]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4);

    for (const ex of recent) {
      for (const br of ex.branches || []) {
        const matchedSubject = catalog.find(
          (c) =>
            c.name.toLowerCase() === br.subjectName.toLowerCase() ||
            br.subjectName.toLowerCase().includes(c.name.toLowerCase()) ||
            c.name.toLowerCase().includes(br.subjectName.toLowerCase())
        );
        if (!matchedSubject) continue;
        const cur = scoreMap.get(matchedSubject.name) || { score: 0 };
        const weaknessDelta = (100 - (br.accuracyPercent || 50)) + (br.wrong || 0) * 3;
        scoreMap.set(matchedSubject.name, { score: cur.score + weaknessDelta });
      }
    }
  }

  // Boost priority for blueprint subjects with low efficiency or zero recent study logs
  if (studyLogs && studyLogs.length > 0) {
    const logCounts = new Map<string, { count: number; avgEff: number }>();
    for (const l of studyLogs.slice(0, 20)) {
      const matched = catalog.find(
        (c) =>
          c.name.toLowerCase() === l.subject.toLowerCase() ||
          l.subject.toLowerCase().includes(c.name.toLowerCase())
      );
      if (!matched) continue;
      const cur = logCounts.get(matched.name) || { count: 0, avgEff: 0 };
      const nextCount = cur.count + 1;
      logCounts.set(matched.name, {
        count: nextCount,
        avgEff: (cur.avgEff * cur.count + (l.efficiency || 3)) / nextCount,
      });
    }
    for (const cat of catalog) {
      const logInfo = logCounts.get(cat.name);
      const cur = scoreMap.get(cat.name) || { score: 0 };
      if (!logInfo) {
        scoreMap.set(cat.name, { score: cur.score + 12 });
      } else if (logInfo.avgEff <= 3) {
        scoreMap.set(cat.name, { score: cur.score + 20 });
      }
    }
  }

  return Array.from(scoreMap.entries())
    .filter(([, v]) => v.score > 0)
    .sort((a, b) => b[1].score - a[1].score)
    .map(([name]) => name);
}

function findCatalogSubjectForName(
  subjectName: string,
  catalog: StudySubjectDefinition[]
): StudySubjectDefinition | undefined {
  const normalized = subjectName.trim().toLocaleLowerCase('tr-TR');
  return (
    catalog.find((c) => c.name.toLocaleLowerCase('tr-TR') === normalized) ||
    catalog.find(
      (c) =>
        normalized.includes(c.name.toLocaleLowerCase('tr-TR')) ||
        c.name.toLocaleLowerCase('tr-TR').includes(normalized)
    )
  );
}

export function buildAutoDeficitsFromStudentData(
  student: StudentProfile,
  exams: ExamResult[],
  studyLogs: StudyLog[],
  kpssLevel: KpssLevel = 'lisans'
): UnifiedDeficitItem[] {
  const catalogSubjects = getCurriculumSubjectsForProfile(
    student.exam_type,
    student.ayt_field || 'sayisal',
    kpssLevel
  );
  const flatNodes = flattenCurriculumNodes(catalogSubjects);
  const strictCatalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
  const deficits: UnifiedDeficitItem[] = [];
  const addedKeys = new Set<string>();

  const latestExams = [...exams].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (latestExams.length > 0) {
    const branchStats = new Map<
      string,
      { accSum: number; count: number; wrongSum: number; emptySum: number }
    >();
    for (const ex of latestExams) {
      for (const b of ex.branches || []) {
        const matched = findCatalogSubjectForName(b.subjectName, strictCatalog);
        const canonicalName = matched?.name || b.subjectName;
        const cur = branchStats.get(canonicalName) || {
          accSum: 0,
          count: 0,
          wrongSum: 0,
          emptySum: 0,
        };
        cur.accSum += b.accuracyPercent || 0;
        cur.count += 1;
        cur.wrongSum += b.wrong || 0;
        cur.emptySum += b.empty || 0;
        branchStats.set(canonicalName, cur);
      }
    }

    for (const [subjectName, stat] of branchStats.entries()) {
      const avgAcc = stat.accSum / Math.max(1, stat.count);
      if (avgAcc < 70 || stat.wrongSum >= 6) {
        const severity: UnifiedDeficitItem['severity'] =
          avgAcc < 45 ? 5 : avgAcc < 58 ? 4 : avgAcc < 70 ? 3 : 2;
        const matchingNodes = flatNodes
          .filter((n) => n.subjectName === subjectName)
          .sort((a, b) => b.examWeight - a.examWeight)
          .slice(0, 2);
        for (const node of matchingNodes) {
          const key = `${subjectName}::${node.topicId}::${node.subtopicId || ''}`;
          if (addedKeys.has(key)) continue;
          addedKeys.add(key);
          deficits.push({
            id: `auto-ex-${node.id}`,
            subject: subjectName,
            unit: node.unitName,
            topic: node.topicName,
            subtopic: node.subtopicName,
            topicId: node.topicId,
            source: 'deneme_ai',
            severity,
            reason: `Son denemede ort. %${Math.round(avgAcc)} doğruluk, ${stat.wrongSum} yanlış · ${stat.emptySum} boş`,
            learningOutcome: node.learningOutcome,
            prerequisiteTopicIds: node.prerequisiteTopicIds,
            estimatedMinutes: node.estimatedMinutes,
            curriculumVersion: node.curriculumVersion,
            sourceLabel: node.sourceType,
          });
        }
      }
    }
  }

  // Also flag subjects with zero recent study logs
  const loggedSubjects = new Set(
    studyLogs.slice(0, 20).map((l) => l.subject.trim().toLocaleLowerCase('tr-TR'))
  );
  for (const cat of strictCatalog) {
    if (!loggedSubjects.has(cat.name.toLocaleLowerCase('tr-TR')) && deficits.length < 8) {
      const node = flatNodes.find((n) => n.subjectName === cat.name);
      if (node) {
        const key = `${cat.name}::${node.topicId}::${node.subtopicId || ''}`;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          deficits.push({
            id: `auto-log-${node.id}`,
            subject: cat.name,
            unit: node.unitName,
            topic: node.topicName,
            subtopic: node.subtopicName,
            topicId: node.topicId,
            source: 'deneme_ai',
            severity: 3,
            reason: 'Son çalışma kayıtlarında bu ders için aktif oturum bulunamadı',
            learningOutcome: node.learningOutcome,
            prerequisiteTopicIds: node.prerequisiteTopicIds,
            estimatedMinutes: node.estimatedMinutes,
            curriculumVersion: node.curriculumVersion,
            sourceLabel: node.sourceType,
          });
        }
      }
    }
  }

  return deficits.sort((a, b) => b.severity - a.severity);
}

export function computeSubjectPriorityScores(params: {
  student: StudentProfile;
  exams: ExamResult[];
  studyLogs: StudyLog[];
  wizardParams?: Partial<WeeklyPlanWizardParams>;
}): SubjectPriorityScore[] {
  const { student, exams, studyLogs, wizardParams } = params;
  const strictCatalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
  const curriculumNodes = getCurriculumSubjectsForProfile(
    student.exam_type,
    student.ayt_field || 'sayisal',
    wizardParams?.kpssLevel || 'lisans'
  );
  const w = wizardParams?.priorityWeights || {
    exam: 1,
    deficit: 1.4,
    netGap: 1.2,
    topic: 1.3,
    time: 0.9,
  };

  const selectedDeficits = wizardParams?.selectedDeficits || [];
  const prioritySet = new Set(
    (wizardParams?.prioritySubjects || []).map((s) => s.toLocaleLowerCase('tr-TR'))
  );
  const difficultSet = new Set(
    (wizardParams?.difficultSubjects || []).map((s) => s.toLocaleLowerCase('tr-TR'))
  );
  const sortedExams = [...exams].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const latestExam = sortedExams[0];
  const globalTargetGap = latestExam
    ? Math.max(0, latestExam.target_net - latestExam.total_net)
    : 12;

  const recentLoggedSubjects = new Map<string, { mins: number; avgEff: number; count: number }>();
  for (const l of studyLogs.slice(0, 25)) {
    const matched = findCatalogSubjectForName(l.subject, strictCatalog);
    const name = matched?.name || l.subject;
    const cur = recentLoggedSubjects.get(name) || { mins: 0, avgEff: 0, count: 0 };
    const nextCount = cur.count + 1;
    recentLoggedSubjects.set(name, {
      mins: cur.mins + (l.duration_minutes || 0),
      avgEff: (cur.avgEff * cur.count + (l.efficiency || 3)) / nextCount,
      count: nextCount,
    });
  }

  return strictCatalog
    .map((cat) => {
      const currNode = curriculumNodes.find((n) => n.subject_name === cat.name);
      const examWeightPercent = currNode?.exam_weight_percent ?? 15;
      const examWeightScore = Math.round(examWeightPercent * 0.8 * w.exam);

      const subjDeficits = selectedDeficits.filter(
        (d) =>
          d.subject.toLocaleLowerCase('tr-TR') === cat.name.toLocaleLowerCase('tr-TR')
      );
      const maxSeverity = subjDeficits.reduce((m, d) => Math.max(m, d.severity), 0);
      const deficitSeverityScore = Math.round(
        (maxSeverity * 7 + Math.min(15, subjDeficits.length * 4)) * w.deficit
      );

      let branchAccuracy = 65;
      let branchWrongs = 0;
      if (latestExam?.branches) {
        const br = latestExam.branches.find((b) => {
          const matched = findCatalogSubjectForName(b.subjectName, strictCatalog);
          return (matched?.name || b.subjectName) === cat.name;
        });
        if (br) {
          branchAccuracy = br.accuracyPercent;
          branchWrongs = br.wrong;
        }
      }
      const netGapScore = Math.round(
        ((100 - branchAccuracy) * 0.35 + branchWrongs * 1.5 + globalTargetGap * 0.25) * w.netGap
      );

      const isCoachPriority = prioritySet.has(cat.name.toLocaleLowerCase('tr-TR'));
      const isDifficultSubject = difficultSet.has(cat.name.toLocaleLowerCase('tr-TR'));
      const topicHintMatch = Boolean(
        wizardParams?.topicPriorities &&
          wizardParams.topicPriorities
            .toLocaleLowerCase('tr-TR')
            .includes(cat.name.toLocaleLowerCase('tr-TR'))
      );
      const topicPriorityScore = Math.round(
        ((isCoachPriority ? 22 : 0) + (isDifficultSubject ? 18 : 0) + (topicHintMatch ? 8 : 0)) * w.topic
      );

      const logInfo = recentLoggedSubjects.get(cat.name);
      const timePressureBase = !logInfo
        ? 14
        : logInfo.mins < 90
        ? 10
        : logInfo.avgEff <= 3
        ? 12
        : 4;
      const timePressureScore = Math.round(
        (timePressureBase + (wizardParams?.strategyKey === 'son_30_gun' ? 8 : 0)) * w.time
      );

      const totalScore =
        examWeightScore +
        deficitSeverityScore +
        netGapScore +
        topicPriorityScore +
        timePressureScore;

      const reasons: string[] = [];
      if (subjDeficits.length > 0) reasons.push(`${subjDeficits.length} seçili eksik`);
      if (isCoachPriority) reasons.push('koç önceliği');
      if (isDifficultSubject) reasons.push('zorlanılan ders');
      if (branchAccuracy < 60) reasons.push(`%${Math.round(branchAccuracy)} doğruluk`);
      if (!logInfo) reasons.push('yakın kayıt yok');

      return {
        subject: cat.name,
        totalScore,
        examWeightScore,
        deficitSeverityScore,
        netGapScore,
        topicPriorityScore,
        timePressureScore,
        rationale:
          reasons.length > 0
            ? reasons.join(' · ')
            : `Sınav ağırlığı (%${examWeightPercent}) & genel denge`,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}

export function computeDailySubjectCountRange(
  dailyMinutes: number,
  catalogCount: number,
  singleSubjectException = false
): { min: number; max: number; target: number } {
  const safeCatalog = Math.max(1, catalogCount);
  if (singleSubjectException) {
    return { min: 1, max: Math.min(2, safeCatalog), target: 1 };
  }
  if (dailyMinutes < 60) {
    return {
      min: 1,
      max: Math.min(2, safeCatalog),
      target: Math.min(2, safeCatalog),
    };
  }
  if (dailyMinutes < 120) {
    return {
      min: Math.min(2, safeCatalog),
      max: Math.min(2, safeCatalog),
      target: Math.min(2, safeCatalog),
    };
  }
  if (dailyMinutes < 180) {
    return {
      min: Math.min(2, safeCatalog),
      max: Math.min(3, safeCatalog),
      target: Math.min(3, Math.max(Math.min(2, safeCatalog), safeCatalog >= 3 ? 3 : 2)),
    };
  }
  if (dailyMinutes <= 240) {
    return {
      min: Math.min(3, safeCatalog),
      max: Math.min(4, safeCatalog),
      target: Math.min(4, safeCatalog >= 4 ? 4 : safeCatalog),
    };
  }
  return {
    min: Math.min(3, safeCatalog),
    max: Math.min(5, safeCatalog),
    target: Math.min(5, safeCatalog >= 4 ? 4 : safeCatalog),
  };
}

function orderDeficitsWithPrerequisites(deficits: UnifiedDeficitItem[]): UnifiedDeficitItem[] {
  if (deficits.length <= 1) return [...deficits];
  const remaining = [...deficits];
  const ordered: UnifiedDeficitItem[] = [];
  const resolvedTopicIds = new Set<string>();

  let guard = 0;
  while (remaining.length > 0 && guard < deficits.length * 3) {
    guard += 1;
    const readyIdx = remaining.findIndex((item) => {
      const prereqs = item.prerequisiteTopicIds || [];
      if (prereqs.length === 0) return true;
      return prereqs.every(
        (pid) =>
          resolvedTopicIds.has(pid) ||
          !remaining.some((other) => other.topicId === pid)
      );
    });
    const pickedIdx = readyIdx >= 0 ? readyIdx : 0;
    const [picked] = remaining.splice(pickedIdx, 1);
    ordered.push(picked);
    if (picked.topicId) {
      resolvedTopicIds.add(picked.topicId);
    }
  }
  return ordered;
}

function distributeMinutesAcrossBlocks(
  dailyBudgetMinutes: number,
  blockCount: number,
  weights: number[]
): number[] {
  const safeCount = Math.max(1, blockCount);
  const minPerBlock = dailyBudgetMinutes >= safeCount * 30 ? 30 : Math.max(15, Math.floor(dailyBudgetMinutes / safeCount));
  const rawSum = weights.slice(0, safeCount).reduce((s, w) => s + Math.max(0.5, w), 0);
  const mins = Array.from({ length: safeCount }, (_, i) => {
    const share = (Math.max(0.5, weights[i] ?? 1) / Math.max(0.5, rawSum)) * dailyBudgetMinutes;
    return Math.max(minPerBlock, Math.round(share / 5) * 5);
  });

  // Strict enforcement: sum MUST NEVER exceed dailyBudgetMinutes
  let total = mins.reduce((s, n) => s + n, 0);
  let idx = safeCount - 1;
  while (total > dailyBudgetMinutes && idx >= 0) {
    const excess = total - dailyBudgetMinutes;
    const reducible = Math.max(0, mins[idx] - 20);
    const cut = Math.min(excess, reducible);
    if (cut > 0) {
      mins[idx] -= cut;
      total -= cut;
    }
    idx -= 1;
  }
  // Second pass down to 15 dk if still slightly over due to rounding
  idx = safeCount - 1;
  while (total > dailyBudgetMinutes && idx >= 0) {
    const cut = Math.min(total - dailyBudgetMinutes, Math.max(0, mins[idx] - 15));
    mins[idx] -= cut;
    total -= cut;
    idx -= 1;
  }
  // If well under budget (e.g., rounding down), top up largest weighted block
  if (total < dailyBudgetMinutes && dailyBudgetMinutes - total >= 5) {
    const diff = dailyBudgetMinutes - total;
    mins[0] += diff;
  }
  return mins;
}

function resolvePlanDurationDays(params: WeeklyPlanWizardParams): 7 | 14 | 30 {
  if (params.planDurationDays === 14 || params.planDurationDays === 30 || params.planDurationDays === 7) {
    return params.planDurationDays;
  }
  if (params.startDate && params.endDate) {
    const s = Date.parse(params.startDate);
    const e = Date.parse(params.endDate);
    if (!Number.isNaN(s) && !Number.isNaN(e) && e >= s) {
      const diffDays = Math.round((e - s) / 86400000) + 1;
      if (diffDays >= 25) return 30;
      if (diffDays >= 12) return 14;
    }
  }
  return 7;
}

export function generateRuleBasedWeeklyPlan(
  student: StudentProfile,
  exams: ExamResult[],
  studyLogs: StudyLog[],
  params: WeeklyPlanWizardParams
): { items: DraftWeeklyPlanItem[]; summary: string } {
  const catalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
  const curriculumNodes = getCurriculumSubjectsForProfile(
    student.exam_type,
    student.ayt_field || 'sayisal',
    params.kpssLevel || 'lisans'
  );
  const flatCatalog = flattenCurriculumNodes(curriculumNodes);

  const priorityScores = computeSubjectPriorityScores({
    student,
    exams,
    studyLogs,
    wizardParams: params,
  });

  const orderedPool: StudySubjectDefinition[] = [];
  const seenSubjects = new Set<string>();
  const pushSubject = (name: string) => {
    const matched = findCatalogSubjectForName(name, catalog);
    if (matched && !seenSubjects.has(matched.name)) {
      seenSubjects.add(matched.name);
      orderedPool.push(matched);
    }
  };

  if (params.subjectDistributionMode === 'branş_odakli' && params.prioritySubjects.length > 0) {
    params.prioritySubjects.forEach(pushSubject);
    if (!params.singleSubjectException) {
      priorityScores.forEach((s) => pushSubject(s.subject));
    }
  } else if (params.subjectDistributionMode === 'zayif_agirlikli') {
    priorityScores.forEach((s) => pushSubject(s.subject));
    params.prioritySubjects.forEach(pushSubject);
  } else {
    params.prioritySubjects.forEach(pushSubject);
    priorityScores.forEach((s) => pushSubject(s.subject));
  }
  catalog.forEach((c) => pushSubject(c.name));

  const restWeekdaySet = new Set(params.restDays || []);
  const minRestDays = Math.max(0, Math.min(6, params.aiPolicies?.minRestDaysPerWeek ?? 0));
  const rawStudyWeekdays =
    params.studyDays.length > 0
      ? [...new Set(params.studyDays)]
          .filter((d) => d >= 0 && d <= 6 && !restWeekdaySet.has(d))
          .sort((a, b) => a - b)
      : [0, 1, 2, 3, 4, 5].filter((d) => !restWeekdaySet.has(d));
  while (restWeekdaySet.size < minRestDays && rawStudyWeekdays.length > 1) {
    const trimmedDay = rawStudyWeekdays.pop();
    if (trimmedDay !== undefined) {
      restWeekdaySet.add(trimmedDay);
    }
  }
  const safeStudyWeekdays = rawStudyWeekdays.length > 0 ? rawStudyWeekdays : [0];
  const studyWeekdaySet = new Set(safeStudyWeekdays);

  const durationDays = resolvePlanDurationDays(params);
  const activeDayOffsets: number[] = [];
  for (let offset = 0; offset < durationDays; offset += 1) {
    const wd = offset % 7;
    if (!restWeekdaySet.has(wd) && studyWeekdaySet.has(wd)) {
      activeDayOffsets.push(offset);
    }
  }
  if (activeDayOffsets.length === 0) activeDayOffsets.push(0);

  const paceSlowdown =
    (params.completionRatePercent !== undefined && params.completionRatePercent < 65) ||
    /yavaş|zorlan|yetişm/i.test(params.learningPaceNote || '');
  const intensityMultiplier =
    (params.intensity === 'hafif' ? 0.85 : params.intensity === 'yogun' ? 1.15 : 1) *
    (paceSlowdown ? 0.92 : 1);
  const rawDailyMinutes = Math.max(40, Math.round((params.dailyHours || 3.5) * 60 * intensityMultiplier));
  const dailyNetMinutes =
    params.aiPolicies?.maxDailyMinutes && params.aiPolicies.maxDailyMinutes > 0
      ? Math.min(rawDailyMinutes, Math.max(40, params.aiPolicies.maxDailyMinutes))
      : rawDailyMinutes;
  const rawDailyQuestions = Math.max(
    15,
    Math.round((params.dailyQuestionTarget || 90) * intensityMultiplier)
  );
  const dailyQuestionsTarget =
    params.aiPolicies?.maxDailyQuestions && params.aiPolicies.maxDailyQuestions > 0
      ? Math.min(rawDailyQuestions, Math.max(15, params.aiPolicies.maxDailyQuestions))
      : rawDailyQuestions;

  // Merge unfinished blocks from uploaded previous schedule as high-priority carryover deficits
  const carriedOverDeficits: UnifiedDeficitItem[] = (params.uploadedPreviousSchedule?.items || [])
    .filter((it) => !it.completed)
    .slice(0, 8)
    .map((it, idx) => ({
      id: `prev-carry-${idx}-${it.id}`,
      subject: it.subject,
      unit: it.unit,
      topic: it.topic,
      subtopic: it.subtopic,
      source: 'koc_manuel' as const,
      severity: 5,
      reason: 'Önceki haftadan tamamlanmadan devreden konu',
      sourceLabel: it.sourceReference || 'Önceki Program Devri',
    }));

  const baseDeficits =
    params.selectedDeficits && params.selectedDeficits.length > 0
      ? params.selectedDeficits
      : buildAutoDeficitsFromStudentData(student, exams, studyLogs, params.kpssLevel || 'lisans');

  const rawDeficits: UnifiedDeficitItem[] = [...carriedOverDeficits];
  for (const def of baseDeficits) {
    const exists = rawDeficits.some(
      (c) =>
        c.subject.toLocaleLowerCase('tr-TR') === def.subject.toLocaleLowerCase('tr-TR') &&
        c.topic.toLocaleLowerCase('tr-TR') === def.topic.toLocaleLowerCase('tr-TR')
    );
    if (!exists) rawDeficits.push(def);
  }
  const orderedDeficits =
    params.aiPolicies?.enforcePrerequisites === false
      ? rawDeficits
      : orderDeficitsWithPrerequisites(rawDeficits);

  const customTopicHints = (params.topicPriorities || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const branchMockSet = new Set(params.branchMockDays || []);
  const deficitCursorBySubject = new Map<string, number>();
  const flatCursorBySubject = new Map<string, number>();
  const learnedRepetitionQueue: Array<{
    targetOffset: number;
    subject: string;
    unit?: string;
    topic: string;
    subtopic?: string;
    learningOutcome?: string;
    sourceRef: string;
    curriculumVersion?: string;
    prereqs?: string[];
  }> = [];

  const getSubjectTopicPayload = (subjectName: string, stepOffset: number) => {
    const subjDeficits = orderedDeficits.filter(
      (d) => d.subject.toLocaleLowerCase('tr-TR') === subjectName.toLocaleLowerCase('tr-TR')
    );
    if (subjDeficits.length > 0) {
      const cIdx = deficitCursorBySubject.get(subjectName) || 0;
      const def = subjDeficits[cIdx % subjDeficits.length];
      deficitCursorBySubject.set(subjectName, cIdx + 1);
      return {
        unit: def.unit,
        topic: def.topic,
        subtopic: def.subtopic,
        learningOutcome: def.learningOutcome,
        prerequisiteTopicIds: def.prerequisiteTopicIds,
        deficitSource: def.source as DraftWeeklyPlanItem['deficitSource'],
        sourceReference: def.sourceLabel || `${subjectName} Eksik Listesi`,
        curriculumVersion: def.curriculumVersion,
        severity: def.severity,
      };
    }

    const normalizedSubj = subjectName.trim().toLocaleLowerCase('tr-TR');
    const subjNodes = flatCatalog.filter((n) => {
      const nodeSubj = n.subjectName.trim().toLocaleLowerCase('tr-TR');
      return (
        nodeSubj === normalizedSubj ||
        nodeSubj.includes(normalizedSubj) ||
        normalizedSubj.includes(nodeSubj)
      );
    });
    if (subjNodes.length > 0) {
      const fIdx = flatCursorBySubject.get(subjectName) || stepOffset;
      const node = subjNodes[fIdx % subjNodes.length];
      flatCursorBySubject.set(subjectName, fIdx + 1);
      return {
        unit: node.unitName,
        topic: node.topicName,
        subtopic: node.subtopicName,
        learningOutcome: node.learningOutcome,
        prerequisiteTopicIds: node.prerequisiteTopicIds,
        deficitSource: 'otomatik_denge' as const,
        sourceReference: `${node.sourceType} (${node.curriculumVersion})`,
        curriculumVersion: node.curriculumVersion,
        severity: 3,
      };
    }

    const cat = findCatalogSubjectForName(subjectName, catalog) || catalog[0];
    const fallbackTopic =
      cat?.sampleTopics[stepOffset % Math.max(1, cat.sampleTopics.length)] || 'Konu Pekiştirme';
    return {
      unit: `${subjectName} Temel Ünite Çerçevesi`,
      topic: fallbackTopic,
      subtopic: undefined,
      learningOutcome: `${subjectName} dersinde ${fallbackTopic} kazanımlarını pekiştirir.`,
      prerequisiteTopicIds: [],
      deficitSource: 'otomatik_denge' as const,
      sourceReference: `${subjectName} Programı`,
      curriculumVersion: undefined,
      severity: 3,
    };
  };

  const items: DraftWeeklyPlanItem[] = [];
  let globalBlockSeq = 0;

  // Determine second mock weekday per week if haftada_2
  const secondMockWeekday =
    params.mockExamFrequency === 'haftada_2' && safeStudyWeekdays.length >= 4
      ? safeStudyWeekdays[Math.floor(safeStudyWeekdays.length / 2)]
      : null;

  for (const dayOffset of activeDayOffsets) {
    const weekdayIdx = dayOffset % 7;
    const weekNumber = Math.floor(dayOffset / 7); // 0, 1, 2, 3... prevents robotic identical weeks
    const dueDate = addDaysIso(params.startDate, dayOffset);
    const dayLabel = getTurkishDayLabel(dueDate, dayOffset);
    let slotCursorMinutes = inferFirstStudySlotMinutes(weekdayIdx, params.schoolCourseHoursNote);

    const isMockDay =
      params.mockExamFrequency !== 'yok' &&
      ((params.mockExamDay !== null && weekdayIdx === params.mockExamDay) ||
        (secondMockWeekday !== null && weekdayIdx === secondMockWeekday));

    if (isMockDay) {
      const examSub = orderedPool[0] || catalog[0];
      const examShort = getExamProfileSummaryLabel(student.exam_type, student.ayt_field).split(' ')[0];
      const examTotalQ = student.exam_type === 'LGS' ? 90 : student.exam_type === 'KPSS' ? 120 : 120;
      const mockDuration = Math.min(Math.max(90, dailyNetMinutes), 180);
      items.push({
        id: `plan-${dayOffset}-deneme-${globalBlockSeq}`,
        dayIndex: dayOffset,
        dayLabel,
        dueDate,
        startTime: formatClockFromMinutes(weekdayIdx >= 5 ? 10 * 60 : slotCursorMinutes),
        publishedToStudent: false,
        subject: examSub?.name || 'Matematik',
        topic:
          weekNumber > 0
            ? `${weekNumber + 1}. Hafta Süre Kontrollü Tam Deneme + Yanlış Analizi`
            : 'Süre Kontrollü Tam Deneme + Yanlış Analizi',
        subtopic: 'Sınav Provası ve Yanlış Defteri Çıkarımı',
        title: `${examShort} Genel Deneme & Yanlış Analizi`,
        description: `Gerçek sınav süresinde ${examTotalQ} soruluk tam prova uygulayıp tüm yanlış ve boşların kök nedenini işaretleyin.`,
        type: 'deneme',
        pedagogicalType: 'genel_deneme',
        methodSummary: 'Genel Deneme + İlk 30 dk Kök Neden Analizi',
        objective: 'Süre yönetimini, turlama stratejisini ve net istikrarını ölçmek.',
        instructions: 'Kesintisiz sınav süresini başlatın; bitiminde doğru-yanlış-boş sayısını sisteme işleyin.',
        successCriteria: 'Tüm yanlış ve boşların konu etiketiyle analiz edilmesi.',
        sourceReference: `${examShort} Resmî Sınav Formatı`,
        metacognitionQuestion: 'Hangi oturumda veya soru tipinde en fazla zaman kaybettim?',
        deficitSource: 'otomatik_denge',
        durationMinutes: mockDuration,
        targetQuestions: examTotalQ,
        priority: 'Yüksek',
        difficulty: clampDifficultyByPolicy('Zor', params.aiPolicies?.maxDifficulty),
        xpReward: 100,
        coachNote:
          params.coachInstruction?.trim() ||
          'Deneme bitiminde yanlış ve boş bıraktığın soruları konu bazlı analiz defterine aktar.',
        accentHex: '#0F766E',
        bgClass: 'bg-[#F0FDFA]',
        textClass: 'text-[#0F766E]',
        borderClass: 'border-[#99F6E4]',
      });
      globalBlockSeq += 1;
      continue;
    }

    // Regular study day: decide distinct subject count & blocks
    const diversityRange = computeDailySubjectCountRange(
      dailyNetMinutes,
      orderedPool.length,
      Boolean(params.singleSubjectException)
    );
    const hasBranchMock = branchMockSet.has(weekdayIdx) && dailyNetMinutes >= 90;
    const desiredBlockCount = params.singleSubjectException
      ? Math.min(2, Math.max(1, Math.round(dailyNetMinutes / 60)))
      : Math.max(
          diversityRange.min,
          Math.min(diversityRange.max, diversityRange.target)
        );

    // Pick distinct subjects for today (top priority + rotating pool, avoiding yesterday's identical first subject)
    const todaySubjects: StudySubjectDefinition[] = [];
    const usedToday = new Set<string>();
    const daySeed = Math.floor(dayOffset / 7) * 2 + activeDayOffsets.indexOf(dayOffset);

    // First inject any due spaced repetition items for today (max 1 per day unless surplus)
    const dueReps = learnedRepetitionQueue.filter(
      (r) => r.targetOffset <= dayOffset && !usedToday.has(r.subject)
    );
    const pickedRep = dueReps[0] || null;
    if (pickedRep) {
      const repIdx = learnedRepetitionQueue.indexOf(pickedRep);
      if (repIdx >= 0) learnedRepetitionQueue.splice(repIdx, 1);
      const repSub = findCatalogSubjectForName(pickedRep.subject, catalog);
      if (repSub) {
        todaySubjects.push(repSub);
        usedToday.add(repSub.name);
      }
    }

    // Ensure high-priority / deficit subjects appear frequently, plus full pool rotation
    const weightedPool = params.singleSubjectException
      ? [orderedPool[daySeed % Math.max(1, Math.min(2, orderedPool.length))]]
      : [
          ...orderedPool.slice(0, Math.min(3, orderedPool.length)),
          ...orderedPool.slice(daySeed % orderedPool.length),
          ...orderedPool,
        ];

    for (const candidate of weightedPool) {
      if (todaySubjects.length >= desiredBlockCount) break;
      if (!usedToday.has(candidate.name)) {
        todaySubjects.push(candidate);
        usedToday.add(candidate.name);
      }
    }

    // If catalog itself is smaller than desiredBlockCount (e.g. YKS Dil has 2 subjects), fill remaining blocks cleanly alternating
    let safetyFill = 0;
    while (todaySubjects.length < desiredBlockCount && orderedPool.length > 0 && safetyFill < 6) {
      todaySubjects.push(orderedPool[(todaySubjects.length + daySeed) % orderedPool.length]);
      safetyFill += 1;
    }

    const blockCount = todaySubjects.length;
    const blockWeights = todaySubjects.map((sub, bIdx) => {
      const sc = priorityScores.find((p) => p.subject === sub.name)?.totalScore || 40;
      const repDiscount = pickedRep && bIdx === 0 ? 0.85 : 1;
      return Math.max(0.8, (sc / 50) * repDiscount);
    });
    const blockMinutes = distributeMinutesAcrossBlocks(dailyNetMinutes, blockCount, blockWeights);

    // Choose pedagogical type per block cleanly across all 8 pedagogical stages & vary across weeks
    const blockPedTypes: PedagogicalTaskType[] = todaySubjects.map((sub, bIdx) => {
      if (pickedRep && bIdx === 0 && sub.name === pickedRep.subject) {
        return 'aralikli_tekrar';
      }
      if (hasBranchMock && bIdx === blockCount - 1) {
        return 'brans_denemesi';
      }
      if (params.strategyKey === 'deneme_hiz') {
        return bIdx === blockCount - 1 ? 'yanlis_analizi' : bIdx === 0 && weekNumber >= 1 ? 'brans_denemesi' : 'soru_cozumu';
      }
      if (params.strategyKey === 'genel_tekrar') {
        return bIdx % 2 === 0 ? 'aktif_hatirlama' : 'soru_cozumu';
      }
      if (params.strategyKey === 'hafif_toparlanma') {
        return bIdx === 0 ? 'cozumlu_ornek' : 'soru_cozumu';
      }
      // Progressive weeks: Week 0 builds foundations (konu_ogrenme/cozumlu_ornek), Week 1+ shifts toward aktif_hatirlama/karma soru/yanlis_analizi
      if (bIdx === 0) {
        const hasDeficit = orderedDeficits.some(
          (d) => d.subject.toLocaleLowerCase('tr-TR') === sub.name.toLocaleLowerCase('tr-TR')
        );
        if (weekNumber === 0 && (hasDeficit || params.strategyKey === 'eksik_konu')) {
          return 'konu_ogrenme';
        }
        return dayOffset % 2 === 0 ? 'cozumlu_ornek' : 'aktif_hatirlama';
      }
      if (bIdx === 1 && blockCount >= 3 && dayOffset % 3 === 1) {
        return 'aktif_hatirlama';
      }
      if (bIdx === blockCount - 1 && blockCount >= 3) {
        return dayOffset % 2 === 0 ? 'aralikli_tekrar' : 'yanlis_analizi';
      }
      return 'soru_cozumu';
    });

    // Distribute dailyQuestionsTarget cleanly across question-bearing blocks (0 for konu_ogrenme!)
    const blockQuestions = new Array<number>(blockCount).fill(0);
    let remainingQ = dailyQuestionsTarget;
    const questionBearers: number[] = [];
    for (let i = 0; i < blockCount; i += 1) {
      const pt = blockPedTypes[i];
      if (pt === 'konu_ogrenme') {
        blockQuestions[i] = 0;
      } else if (pt === 'cozumlu_ornek') {
        const q = Math.min(15, Math.max(10, Math.round(dailyQuestionsTarget * 0.15)));
        blockQuestions[i] = q;
        remainingQ = Math.max(0, remainingQ - q);
      } else if (pt === 'brans_denemesi') {
        const subName = todaySubjects[i].name.toLowerCase();
        const bq = subName.includes('türkçe') || subName.includes('matematik') ? 40 : 20;
        blockQuestions[i] = Math.min(bq, Math.max(15, remainingQ));
        remainingQ = Math.max(0, remainingQ - blockQuestions[i]);
      } else {
        questionBearers.push(i);
      }
    }

    if (questionBearers.length === 0 && remainingQ > 0) {
      // Ensure at least one non-konu block gets questions or convert last block if all were konu_ogrenme
      const lastIdx = blockCount - 1;
      if (blockPedTypes[lastIdx] === 'konu_ogrenme' && blockCount > 1) {
        blockPedTypes[lastIdx] = 'soru_cozumu';
      }
      if (blockPedTypes[lastIdx] !== 'konu_ogrenme') {
        questionBearers.push(lastIdx);
      }
    }

    if (questionBearers.length > 0 && remainingQ > 0) {
      let leftover = remainingQ;
      questionBearers.forEach((bIdx, pos) => {
        const isLast = pos === questionBearers.length - 1;
        const share = isLast ? leftover : Math.round(remainingQ / questionBearers.length / 5) * 5;
        const clamped = Math.max(10, Math.min(Math.round((blockMinutes[bIdx] / 60) * 60), isLast ? leftover : share));
        blockQuestions[bIdx] = clamped;
        leftover = Math.max(0, leftover - clamped);
      });
      if (leftover > 0) {
        const mainSoruIdx =
          questionBearers.find((idx) => blockPedTypes[idx] === 'soru_cozumu') ?? questionBearers[0];
        blockQuestions[mainSoruIdx] += leftover;
      }
    }

    // Build block items
    for (let bIdx = 0; bIdx < blockCount; bIdx += 1) {
      const sub = todaySubjects[bIdx];
      const pedType = blockPedTypes[bIdx];
      const mins = blockMinutes[bIdx];
      const qs = blockQuestions[bIdx];
      const isRepSlot = pickedRep && bIdx === 0 && sub.name === pickedRep.subject;

      const hintTopic =
        !isRepSlot && customTopicHints.length > 0 && bIdx === 0
          ? customTopicHints[globalBlockSeq % customTopicHints.length]
          : null;
      const payload = isRepSlot
        ? {
            unit: pickedRep.unit,
            topic: pickedRep.topic,
            subtopic: pickedRep.subtopic,
            learningOutcome: pickedRep.learningOutcome,
            prerequisiteTopicIds: pickedRep.prereqs,
            deficitSource: 'otomatik_denge' as const,
            sourceReference: pickedRep.sourceRef,
            curriculumVersion: pickedRep.curriculumVersion,
            severity: 4,
          }
        : getSubjectTopicPayload(sub.name, dayOffset + bIdx);

      const resolvedTopic = hintTopic || payload.topic;
      const taskType = mapPedagogicalTypeToStudyTaskType(pedType, 'soru');
      const isHighPriority =
        params.prioritySubjects.includes(sub.name) ||
        priorityScores.slice(0, 2).some((p) => p.subject === sub.name);

      const title =
        pedType === 'konu_ogrenme'
          ? `${sub.name}: ${resolvedTopic} — Konu Öğrenme`
          : pedType === 'cozumlu_ornek'
          ? `${sub.name}: ${resolvedTopic} — Çözümlü Örnek (${qs} Soru)`
          : pedType === 'aralikli_tekrar'
          ? `${sub.name}: ${resolvedTopic} — Aralıklı Tekrar (${qs} Soru)`
          : pedType === 'aktif_hatirlama'
          ? `${sub.name}: ${resolvedTopic} — Aktif Hatırlama (${qs} Soru)`
          : pedType === 'yanlis_analizi'
          ? `${sub.name}: ${resolvedTopic} — Yanlış Analizi (${qs} Soru)`
          : pedType === 'brans_denemesi'
          ? `${sub.name}: Süreli Branş Denemesi (${qs} Soru)`
          : `${sub.name}: ${resolvedTopic} (${qs} Soru)`;

      const methodSummary =
        pedType === 'konu_ogrenme'
          ? 'Odaklı konu çalışması + kavram notu çıkarma'
          : pedType === 'cozumlu_ornek'
          ? 'Model örnek çözümleri inceleyerek kalıp kavrama'
          : pedType === 'aralikli_tekrar'
          ? 'Unutma eğrisine karşı aralıklı aktif pekiştirme'
          : pedType === 'yanlis_analizi'
          ? 'Yanlış/boş soru defteri + benzer tekrar sorusu'
          : pedType === 'aktif_hatirlama'
          ? 'Kitapsız özet çıkarma + kısa doğrulama testi'
          : pedType === 'brans_denemesi'
          ? 'Süre tutarak gerçek sınav temposunda branş testi'
          : 'Süre kontrollü soru çözümü + optik kontrol';

      const instructions =
        pedType === 'konu_ogrenme'
          ? `${mins} dk kesintisiz konu videosu/özeti çalış, kendi cümlelerinle 1 sayfa özet çıkar.`
          : pedType === 'yanlis_analizi'
          ? `Önce önceki yanlışlarını tekrar çöz, ardından ${qs} yeni doğrulama sorusuyla kontrol et.`
          : `${mins} dk boyunca dikkat dağıtmadan ${qs} soruluk seti tamamla ve doğruluğunu işaretle.`;

      const successCriteria =
        pedType === 'konu_ogrenme'
          ? 'Kazanım özet notunun tamamlanması.'
          : `%75+ doğruluk ve yanlış soruların sebebinin not edilmesi.`;

      const blockStartTime = formatClockFromMinutes(slotCursorMinutes);
      slotCursorMinutes += mins + 15; // 15 dk mola aralığı (görev süresine eklenmez)
      const rawDifficultyVal: DraftWeeklyPlanItem['difficulty'] =
        params.intensity === 'hafif' ? 'Kolay' : isHighPriority || weekNumber >= 1 ? 'Zor' : 'Orta';
      const difficultyVal = clampDifficultyByPolicy(rawDifficultyVal, params.aiPolicies?.maxDifficulty);
      const adaptiveRepOffsets = computeAdaptiveSpacedRepetitionOffsets({
        difficulty: difficultyVal,
        completionRatePercent: params.completionRatePercent,
        durationDays,
        customOffsets: params.aiPolicies?.spacedRepetitionDays,
      });
      const firstRepDelta = adaptiveRepOffsets[0] || 3;
      const repetitionDateVal =
        pedType === 'konu_ogrenme' || pedType === 'cozumlu_ornek'
          ? addDaysIso(dueDate, firstRepDelta)
          : undefined;

      items.push({
        id: `plan-${dayOffset}-${bIdx}-${globalBlockSeq}`,
        dayIndex: dayOffset,
        dayLabel,
        dueDate,
        startTime: blockStartTime,
        repetitionDate: repetitionDateVal,
        publishedToStudent: false,
        subject: sub.name,
        unit: payload.unit,
        topic: resolvedTopic,
        subtopic: payload.subtopic,
        learningOutcome: payload.learningOutcome,
        title,
        description: `${resolvedTopic}${payload.subtopic ? ` · ${payload.subtopic}` : ''} (${PEDAGOGICAL_TYPE_LABELS[pedType]})`,
        type: taskType,
        pedagogicalType: pedType,
        methodSummary,
        objective: payload.learningOutcome || `${resolvedTopic} konusunu sınav standardında oturtmak.`,
        instructions,
        successCriteria,
        sourceReference: payload.sourceReference,
        metacognitionQuestion:
          pedType === 'konu_ogrenme'
            ? 'Bu konunun sınavda çıkabilecek en kritik 2 püf noktası nedir?'
            : 'Çözemediğim veya yanlış yaptığım sorular bilgi eksiğinden mi dikkat hatasından mı kaynaklandı?',
        prerequisiteTopicIds: payload.prerequisiteTopicIds,
        deficitSource: payload.deficitSource,
        curriculumVersion: payload.curriculumVersion,
        durationMinutes: mins,
        targetQuestions: qs,
        priority: isHighPriority ? 'Yüksek' : 'Orta',
        difficulty: difficultyVal,
        xpReward: isHighPriority ? 75 : 55,
        coachNote:
          params.coachInstruction?.trim() ||
          (pedType === 'konu_ogrenme'
            ? `Önce kavram temelini oturt; ilk aralıklı tekrar ${firstRepDelta}. günde (${repetitionDateVal}) planlandı.`
            : isHighPriority
            ? 'Öncelikli net artış dersi: yanlış tiplerini tek tek işaretle.'
            : 'Zaman tutarak istikrarlı tempoyu koru.'),
        accentHex: sub.accentHex,
        bgClass: sub.bgClass,
        textClass: sub.textClass,
        borderClass: sub.borderClass,
      });

      // Queue adaptive spaced repetition (+1/+3/+7/+14) when teaching new konu_ogrenme
      if (pedType === 'konu_ogrenme') {
        for (const repDelta of adaptiveRepOffsets) {
          const repTarget = dayOffset + repDelta;
          if (repTarget < durationDays) {
            learnedRepetitionQueue.push({
              targetOffset: repTarget,
              subject: sub.name,
              unit: payload.unit,
              topic: resolvedTopic,
              subtopic: payload.subtopic,
              learningOutcome: payload.learningOutcome,
              sourceRef: payload.sourceReference,
              curriculumVersion: payload.curriculumVersion,
              prereqs: payload.prerequisiteTopicIds,
            });
          }
        }
      }

      globalBlockSeq += 1;
    }
  }

  const weakNames = priorityScores.slice(0, 2).map((s) => s.subject);
  const strategyPreset = COACH_STRATEGY_PRESETS.find((p) => p.key === params.strategyKey);
  const strategyTag = strategyPreset ? `${strategyPreset.label} stratejisiyle ` : '';
  const distinctSubjectsCount = new Set(items.map((i) => i.subject)).size;

  return {
    items,
    summary: `${strategyTag}${durationDays} günlük dönem (${activeDayOffsets.length} çalışma günü · ${distinctSubjectsCount} farklı ders) için günlük net ${dailyNetMinutes} dk bütçesine uygun ${items.length} görev bloğu oluşturuldu. Öncelik sıralaması: ${weakNames.join(', ')}.`,
  };
}

export function normalizeAndEnforcePedagogicalPlan(params: {
  rawItems: any[];
  student: StudentProfile;
  wizardParams: WeeklyPlanWizardParams;
}): DraftWeeklyPlanItem[] {
  const { rawItems, student, wizardParams } = params;
  const catalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
  const durationDays = resolvePlanDurationDays(wizardParams);
  const restSet = new Set(wizardParams.restDays || []);
  const studyWeekdays =
    wizardParams.studyDays.length > 0
      ? [...new Set(wizardParams.studyDays)].filter((d) => d >= 0 && d <= 6 && !restSet.has(d))
      : [0, 1, 2, 3, 4, 5].filter((d) => !restSet.has(d));
  const safeStudyWeekdays = studyWeekdays.length > 0 ? studyWeekdays : [0];
  const intensityMultiplier =
    wizardParams.intensity === 'hafif' ? 0.85 : wizardParams.intensity === 'yogun' ? 1.15 : 1;
  const rawBudget = Math.max(
    40,
    Math.round((wizardParams.dailyHours || 3.5) * 60 * intensityMultiplier)
  );
  const dailyBudget =
    wizardParams.aiPolicies?.maxDailyMinutes && wizardParams.aiPolicies.maxDailyMinutes > 0
      ? Math.min(rawBudget, Math.max(40, wizardParams.aiPolicies.maxDailyMinutes))
      : rawBudget;

  // Map raw items into valid days (never on restDays)
  const normalized: DraftWeeklyPlanItem[] = rawItems.map((raw, idx) => {
    let dayIndex = Math.max(0, Math.min(durationDays - 1, Number(raw.dayIndex) || 0));
    if (restSet.has(dayIndex % 7)) {
      const weekStart = Math.floor(dayIndex / 7) * 7;
      dayIndex = weekStart + (safeStudyWeekdays[idx % safeStudyWeekdays.length] ?? 0);
      dayIndex = Math.min(durationDays - 1, dayIndex);
    }

    const dueDate = addDaysIso(wizardParams.startDate, dayIndex);
    const rawSubject = String(raw.subject || '');
    const strictMatch =
      findCatalogSubjectForName(rawSubject, catalog) ||
      catalog[idx % Math.max(1, catalog.length)];
    const resolvedSubject = strictMatch?.name || catalog[0]?.name || 'Matematik';
    const visuals = getSubjectVisualsForCatalog(resolvedSubject, catalog);

    const pedTypeRaw = String(raw.pedagogicalType || '') as PedagogicalTaskType;
    const validPedTypes: PedagogicalTaskType[] = [
      'gunluk_rutin',
      'konu_ogrenme',
      'konu_tekrari',
      'cozumlu_ornek',
      'soru_cozumu',
      'aktif_hatirlama',
      'aralikli_tekrar',
      'yanlis_analizi',
      'brans_denemesi',
      'genel_deneme',
      'eksik_kapatma',
      'hiz_calismasi',
    ];
    const typeVal: DraftWeeklyPlanItem['type'] =
      raw.type === 'konu' || raw.type === 'deneme' || raw.type === 'tekrar' ? raw.type : 'soru';
    const pedType: PedagogicalTaskType = validPedTypes.includes(pedTypeRaw)
      ? pedTypeRaw
      : typeVal === 'deneme'
      ? 'genel_deneme'
      : typeVal === 'tekrar'
      ? 'aralikli_tekrar'
      : typeVal === 'konu'
      ? 'konu_ogrenme'
      : 'soru_cozumu';

    const targetQuestions =
      pedType === 'konu_ogrenme'
        ? 0
        : Math.max(0, Math.min(250, Number(raw.targetQuestions) || (typeVal === 'soru' ? 25 : 15)));

    const defaultStartTime = formatClockFromMinutes(
      inferFirstStudySlotMinutes(dayIndex % 7, wizardParams.schoolCourseHoursNote) + (idx % 3) * 60
    );
    const defaultRepDelta = wizardParams.aiPolicies?.spacedRepetitionDays?.[0] || 3;
    const repDate =
      typeof raw.repetitionDate === 'string' && raw.repetitionDate.trim()
        ? raw.repetitionDate.trim()
        : pedType === 'konu_ogrenme' || pedType === 'cozumlu_ornek'
        ? addDaysIso(dueDate, defaultRepDelta)
        : undefined;

    return {
      id: `ai-plan-${dayIndex}-${idx}-${Date.now().toString(36)}`,
      dayIndex,
      dayLabel: getTurkishDayLabel(dueDate, dayIndex),
      dueDate,
      startTime: typeof raw.startTime === 'string' && raw.startTime.trim() ? raw.startTime.trim() : defaultStartTime,
      repetitionDate: repDate,
      publishedToStudent: false,
      subject: resolvedSubject,
      unit: raw.unit ? String(raw.unit) : undefined,
      topic: String(raw.topic || visuals.sampleTopics[0] || 'Konu Pekiştirme'),
      subtopic: raw.subtopic ? String(raw.subtopic) : undefined,
      learningOutcome: raw.learningOutcome ? String(raw.learningOutcome) : undefined,
      title: String(raw.title || `${resolvedSubject} Çalışma Görevi`),
      description: raw.description
        ? String(raw.description)
        : `${String(raw.topic || visuals.sampleTopics[0])} (${PEDAGOGICAL_TYPE_LABELS[pedType]})`,
      type: mapPedagogicalTypeToStudyTaskType(pedType, typeVal),
      pedagogicalType: pedType,
      methodSummary: raw.methodSummary
        ? String(raw.methodSummary)
        : PEDAGOGICAL_TYPE_LABELS[pedType],
      objective: raw.objective ? String(raw.objective) : undefined,
      instructions: raw.instructions ? String(raw.instructions) : undefined,
      successCriteria: raw.successCriteria ? String(raw.successCriteria) : undefined,
      sourceReference: raw.sourceReference
        ? String(raw.sourceReference)
        : `${resolvedSubject} Müfredatı`,
      metacognitionQuestion: raw.metacognitionQuestion
        ? String(raw.metacognitionQuestion)
        : undefined,
      deficitSource: 'otomatik_denge',
      durationMinutes: Math.max(15, Math.min(180, Number(raw.durationMinutes) || 45)),
      targetQuestions,
      priority: raw.priority === 'Yüksek' || raw.priority === 'Düşük' ? raw.priority : 'Orta',
      difficulty: clampDifficultyByPolicy(
        raw.difficulty === 'Kolay' || raw.difficulty === 'Zor' ? raw.difficulty : 'Orta',
        wizardParams.aiPolicies?.maxDifficulty
      ),
      xpReward: Math.max(25, Math.min(150, Number(raw.xpReward) || 55)),
      coachNote: String(raw.coachNote || ''),
      accentHex: visuals.accentHex,
      bgClass: visuals.bgClass,
      textClass: visuals.textClass,
      borderClass: visuals.borderClass,
    };
  });

  // Group by dayIndex to enforce daily net budget & multi-subject diversity
  const byDay = new Map<number, DraftWeeklyPlanItem[]>();
  for (const item of normalized) {
    const arr = byDay.get(item.dayIndex) || [];
    arr.push(item);
    byDay.set(item.dayIndex, arr);
  }

  for (const [dIdx, dayItems] of byDay.entries()) {
    const isMock = dayItems.some((i) => i.type === 'deneme');
    if (!isMock) {
      // Scale down durationMinutes proportionally if day sum exceeds dailyBudget
      const totalMins = dayItems.reduce((s, i) => s + i.durationMinutes, 0);
      if (totalMins > dailyBudget) {
        const scaled = distributeMinutesAcrossBlocks(
          dailyBudget,
          dayItems.length,
          dayItems.map((i) => i.durationMinutes)
        );
        dayItems.forEach((item, i) => {
          item.durationMinutes = scaled[i];
        });
      }

      const maxQsPolicy = wizardParams.aiPolicies?.maxDailyQuestions;
      if (maxQsPolicy && maxQsPolicy > 0) {
        const totalDayQs = dayItems.reduce((s, i) => s + (i.targetQuestions || 0), 0);
        if (totalDayQs > maxQsPolicy) {
          const factor = maxQsPolicy / totalDayQs;
          dayItems.forEach((item) => {
            if (item.targetQuestions > 0) {
              item.targetQuestions = Math.max(5, Math.floor(item.targetQuestions * factor));
            }
          });
        }
      }

      // Break single-subject overload when budget >= 60 and no exception
      if (
        !wizardParams.singleSubjectException &&
        dailyBudget >= 60 &&
        catalog.length >= 2 &&
        dayItems.length >= 2
      ) {
        const distinct = new Set(dayItems.map((i) => i.subject));
        if (distinct.size === 1) {
          const altSub = catalog.find((c) => c.name !== dayItems[0].subject) || catalog[1];
          const altVis = getSubjectVisualsForCatalog(altSub.name, catalog);
          const targetItem = dayItems[dayItems.length - 1];
          targetItem.subject = altSub.name;
          targetItem.topic = altVis.sampleTopics[dIdx % altVis.sampleTopics.length] || targetItem.topic;
          targetItem.title = `${altSub.name}: ${targetItem.topic}`;
          targetItem.accentHex = altVis.accentHex;
          targetItem.bgClass = altVis.bgClass;
          targetItem.textClass = altVis.textClass;
          targetItem.borderClass = altVis.borderClass;
        }
      }
    }
  }

  return normalized.sort((a, b) => a.dayIndex - b.dayIndex);
}

export function validateDraftPlanQuality(params: {
  draftItems: DraftWeeklyPlanItem[];
  student: StudentProfile;
  wizardParams: WeeklyPlanWizardParams;
  existingTasks?: StudyTask[];
}): PlanQualityReport {
  const { draftItems, student, wizardParams } = params;
  const catalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
  const allowedSubjectSet = new Set(catalog.map((c) => c.name.toLocaleLowerCase('tr-TR')));
  const restSet = new Set(wizardParams.restDays || []);
  const intensityMultiplier =
    wizardParams.intensity === 'hafif' ? 0.85 : wizardParams.intensity === 'yogun' ? 1.15 : 1;
  const rawQcBudget = Math.max(
    40,
    Math.round((wizardParams.dailyHours || 3.5) * 60 * intensityMultiplier)
  );
  const dailyBudget =
    wizardParams.aiPolicies?.maxDailyMinutes && wizardParams.aiPolicies.maxDailyMinutes > 0
      ? Math.min(rawQcBudget, Math.max(40, wizardParams.aiPolicies.maxDailyMinutes))
      : rawQcBudget;

  const checks: PlanQualityCheckItem[] = [];

  // 1. Out-of-track subjects
  const outOfTrack = draftItems.filter(
    (i) => !allowedSubjectSet.has(i.subject.trim().toLocaleLowerCase('tr-TR'))
  );
  checks.push({
    id: 'out_of_track',
    code: 1,
    title: 'Alan Dışı Ders Kontrolü',
    passed: outOfTrack.length === 0,
    severity: 'critical',
    detail:
      outOfTrack.length === 0
        ? `Tüm görevler ${student.exam_type} alan dersleriyle uyumlu.`
        : `Alan dışı ders bulundu: ${outOfTrack.map((i) => i.subject).join(', ')}`,
  });

  // Group by dayIndex
  const byDay = new Map<number, DraftWeeklyPlanItem[]>();
  for (const item of draftItems) {
    const arr = byDay.get(item.dayIndex) || [];
    arr.push(item);
    byDay.set(item.dayIndex, arr);
  }

  // 2. Daily net duration cap
  const overBudgetDays: string[] = [];
  for (const [, list] of byDay.entries()) {
    const hasGeneralMock = list.some((i) => i.pedagogicalType === 'genel_deneme' || i.type === 'deneme');
    const sumMins = list.reduce((s, i) => s + (i.durationMinutes || 0), 0);
    if (!hasGeneralMock && sumMins > dailyBudget + 5) {
      overBudgetDays.push(`${list[0].dayLabel}: ${sumMins} dk / ${dailyBudget} dk`);
    }
  }
  checks.push({
    id: 'daily_budget',
    code: 2,
    title: 'Günlük Net Süre Bütçesi Kontrolü',
    passed: overBudgetDays.length === 0,
    severity: 'critical',
    detail:
      overBudgetDays.length === 0
        ? `Tüm çalışma günleri net ${dailyBudget} dk sınırı içinde.`
        : `Bütçeyi aşan günler: ${overBudgetDays.join('; ')}`,
  });

  // 3. Question density & konu_ogrenme realism
  const unrealisticQs = draftItems.filter((i) => {
    if (i.type === 'deneme') return false;
    const perHour = i.durationMinutes > 0 ? (i.targetQuestions / i.durationMinutes) * 60 : 0;
    if (perHour > 85) return true;
    if (i.pedagogicalType === 'konu_ogrenme' && i.targetQuestions > 0) return true;
    return false;
  });
  checks.push({
    id: 'question_density',
    code: 3,
    title: 'Soru Hedefi & Yoğunluk Gerçekçiliği',
    passed: unrealisticQs.length === 0,
    severity: 'warning',
    detail:
      unrealisticQs.length === 0
        ? 'Soru adetleri süre ve pedagojik türe göre gerçekçi dağılmış.'
        : `${unrealisticQs.length} görevde süre-soru oranı veya konu-soru eşleşmesi gözden geçirilmeli.`,
  });

  // 4. Rest day violation
  const restViolations = draftItems.filter((i) => restSet.has(i.dayIndex % 7));
  checks.push({
    id: 'rest_day_violation',
    code: 4,
    title: 'Dinlenme Günü İhlali Kontrolü',
    passed: restViolations.length === 0,
    severity: 'critical',
    detail:
      restViolations.length === 0
        ? 'Seçili dinlenme günlerine görev yerleştirilmedi.'
        : `${restViolations.length} görev dinlenme gününe denk geliyor.`,
  });

  // 5. Single-subject overload
  const singleSubjectDays: string[] = [];
  if (!wizardParams.singleSubjectException && catalog.length >= 2) {
    const reqRange = computeDailySubjectCountRange(dailyBudget, catalog.length, false);
    for (const [, list] of byDay.entries()) {
      const hasMock = list.some((i) => i.type === 'deneme');
      if (hasMock) continue;
      const totalDayMins = list.reduce((s, i) => s + i.durationMinutes, 0);
      const distinctSubs = new Set(list.map((i) => i.subject)).size;
      if (totalDayMins >= 60 && distinctSubs < Math.min(reqRange.min, catalog.length)) {
        singleSubjectDays.push(`${list[0].dayLabel} (${distinctSubs} ders)`);
      }
    }
  }
  checks.push({
    id: 'subject_diversity',
    code: 5,
    title: 'Tek Derse Aşırı Yüklenme & Çeşitlilik',
    passed: singleSubjectDays.length === 0,
    severity: 'critical',
    detail:
      wizardParams.singleSubjectException
        ? 'Koç tek ders istisna izni aktif.'
        : singleSubjectDays.length === 0
        ? 'Her çalışma gününde bütçeye uygun çoklu ders dengesi sağlandı.'
        : `Çeşitlilik eksik günler: ${singleSubjectDays.join(', ')}`,
  });

  // 6. Spaced repetition / error analysis
  const hasRepetitionOrError = draftItems.some(
    (i) =>
      i.type === 'tekrar' ||
      i.pedagogicalType === 'aralikli_tekrar' ||
      i.pedagogicalType === 'yanlis_analizi' ||
      i.pedagogicalType === 'aktif_hatirlama'
  );
  checks.push({
    id: 'spaced_repetition',
    code: 6,
    title: 'Aralıklı Tekrar / Yanlış Analizi Varlığı',
    passed: draftItems.length < 3 || hasRepetitionOrError,
    severity: 'warning',
    detail: hasRepetitionOrError
      ? 'Programda aralıklı tekrar / yanlış analizi blokları yer alıyor.'
      : 'Öğrenilen konuların kalıcılığı için tekrar veya yanlış analizi eklenmesi önerilir.',
  });

  // 7. Selected deficits coverage
  const selectedDeficits = wizardParams.selectedDeficits || [];
  const uncoveredDeficits = selectedDeficits.filter((def) => {
    return !draftItems.some(
      (item) =>
        item.subject.toLocaleLowerCase('tr-TR') === def.subject.toLocaleLowerCase('tr-TR') &&
        (item.topic.toLocaleLowerCase('tr-TR').includes(def.topic.toLocaleLowerCase('tr-TR').slice(0, 12)) ||
          def.topic.toLocaleLowerCase('tr-TR').includes(item.topic.toLocaleLowerCase('tr-TR').slice(0, 12)) ||
          item.pedagogicalType === 'konu_ogrenme')
    );
  });
  checks.push({
    id: 'deficit_coverage',
    code: 7,
    title: 'Seçili Eksik Kazanımların Kapsanması',
    passed: selectedDeficits.length === 0 || uncoveredDeficits.length === 0,
    severity: 'critical',
    detail:
      selectedDeficits.length === 0
        ? 'Özel seçili eksik listesi olmadan genel denge uygulandı.'
        : uncoveredDeficits.length === 0
        ? `Seçili ${selectedDeficits.length} eksik kazanımın tamamı programa yerleştirildi.`
        : `Programda karşılığı eksik kalan konular: ${uncoveredDeficits.map((u) => `${u.subject} (${u.topic})`).slice(0, 3).join(', ')}`,
  });

  // 8. Mock day placement
  const needsMock =
    wizardParams.mockExamFrequency !== 'yok' && wizardParams.mockExamDay !== null;
  const hasMockPlaced = draftItems.some((i) => i.type === 'deneme');
  checks.push({
    id: 'mock_exam_placement',
    code: 8,
    title: 'Deneme / Branş Denemesi Yerleşimi',
    passed: !needsMock || hasMockPlaced,
    severity: 'critical',
    detail: !needsMock
      ? 'Deneme yerleşimi isteğe bağlı kapalı.'
      : hasMockPlaced
      ? 'Deneme oturumu seçili güne doğru şekilde yerleştirildi.'
      : 'Deneme sıklığı seçili ancak taslakta deneme bloğu bulunmuyor.',
  });

  // 9. Subtopic, method & coach note completeness
  const incompleteMeta = draftItems.filter(
    (i) => !i.topic.trim() || !i.title.trim() || !(i.methodSummary || i.coachNote || '').trim()
  );
  checks.push({
    id: 'metadata_completeness',
    code: 9,
    title: 'Konu, Yöntem ve Koç Notu Tamlığı',
    passed: incompleteMeta.length === 0,
    severity: 'warning',
    detail:
      incompleteMeta.length === 0
        ? 'Tüm görevlerde konu, başlık ve çalışma yöntemi eksiksiz.'
        : `${incompleteMeta.length} görevde konu veya çalışma yöntemi eksik.`,
  });

  // 10. Prerequisite ordering
  const topicFirstDay = new Map<string, number>();
  for (const item of draftItems) {
    const key = item.topic.trim().toLocaleLowerCase('tr-TR');
    const prev = topicFirstDay.get(key);
    if (prev === undefined || item.dayIndex < prev) {
      topicFirstDay.set(key, item.dayIndex);
    }
  }
  const prereqViolation = draftItems.some((item) => {
    if (!item.prerequisiteTopicIds || item.prerequisiteTopicIds.length === 0) return false;
    // Check selectedDeficits matching prerequisiteTopicIds
    return item.prerequisiteTopicIds.some((pid) => {
      const prereqDef = selectedDeficits.find((d) => d.topicId === pid);
      if (!prereqDef) return false;
      const prereqDay = topicFirstDay.get(prereqDef.topic.trim().toLocaleLowerCase('tr-TR'));
      return prereqDay !== undefined && prereqDay > item.dayIndex;
    });
  });
  checks.push({
    id: 'prerequisite_order',
    code: 10,
    title: 'Ön Koşul Konu Sırası Uygunluğu',
    passed: !prereqViolation,
    severity: wizardParams.aiPolicies?.enforcePrerequisites ? 'critical' : 'warning',
    detail: !prereqViolation
      ? 'Ön koşul ilişkisi bulunan konular pedagojik sırayla planlandı.'
      : 'Bazı ileri konular ön koşul konusundan önceki güne yerleştirilmiş.',
  });

  // 11. Duplicate items inside draft
  const seenKeys = new Set<string>();
  let dupCount = 0;
  for (const item of draftItems) {
    const k = `${item.dueDate}::${item.subject.toLocaleLowerCase('tr-TR')}::${item.title.trim().toLocaleLowerCase('tr-TR')}`;
    if (seenKeys.has(k)) dupCount += 1;
    seenKeys.add(k);
  }
  checks.push({
    id: 'no_duplicates',
    code: 11,
    title: 'Mükerrer / Çakışan Görev Kontrolü',
    passed: dupCount === 0,
    severity: 'critical',
    detail:
      dupCount === 0
        ? 'Taslak içinde aynı gün ve aynı başlıkla çakışan görev yok.'
        : `${dupCount} adet birebir tekrar eden görev satırı tespit edildi.`,
  });

  // 12. Empty draft guard
  checks.push({
    id: 'non_empty_plan',
    code: 12,
    title: 'Program Bütünlüğü & Aktif Gün Kapsamı',
    passed: draftItems.length > 0 && byDay.size > 0,
    severity: 'critical',
    detail:
      draftItems.length > 0
        ? `${byDay.size} gün ve ${draftItems.length} görev bloğu hazır.`
        : 'Taslakta henüz atanacak görev bulunmuyor.',
  });

  const passedCount = checks.filter((c) => c.passed).length;
  const criticalFails = checks.filter((c) => c.severity === 'critical' && !c.passed);

  return {
    passedCritical: criticalFails.length === 0,
    score: Math.round((passedCount / 12) * 100),
    passedCount,
    totalChecks: 12,
    checks,
    blockingReasons: criticalFails.map((c) => `${c.title}: ${c.detail}`),
  };
}

export function buildDeduplicatedTasksFromPlan(params: {
  draftItems: DraftWeeklyPlanItem[];
  existingTasks: StudyTask[];
  studentId: string;
  coachName: string;
  startDate: string;
  publishedToStudent?: boolean;
}): { tasksToAdd: StudyTask[]; skippedDuplicatesCount: number } {
  const {
    draftItems,
    existingTasks,
    studentId,
    coachName,
    startDate,
    publishedToStudent = true,
  } = params;

  const normalizeKey = (dueDate: string, subject: string, titleOrTopic: string) =>
    `${dueDate.trim()}::${subject.trim().toLocaleLowerCase('tr-TR')}::${titleOrTopic.trim().toLocaleLowerCase('tr-TR')}`;

  const existingKeys = new Set<string>();
  for (const t of existingTasks) {
    if (t.status === 'İptal edildi') continue;
    existingKeys.add(normalizeKey(t.due_date, t.subject, t.title));
    if (t.topic) {
      existingKeys.add(normalizeKey(t.due_date, t.subject, t.topic));
    }
  }

  const tasksToAdd: StudyTask[] = [];
  let skippedDuplicatesCount = 0;

  draftItems.forEach((item, index) => {
    const titleKey = normalizeKey(item.dueDate, item.subject, item.title);
    const topicKey = normalizeKey(item.dueDate, item.subject, item.topic);
    if (existingKeys.has(titleKey) || existingKeys.has(topicKey)) {
      skippedDuplicatesCount += 1;
      return;
    }

    existingKeys.add(titleKey);
    existingKeys.add(topicKey);

    const pedLabel = item.pedagogicalType
      ? PEDAGOGICAL_TYPE_LABELS[item.pedagogicalType]
      : undefined;
    const richParts = [
      item.description?.trim() || '',
      item.unit ? `Ünite: ${item.unit}` : '',
      item.subtopic ? `Alt Konu: ${item.subtopic}` : '',
      pedLabel ? `Yöntem: ${pedLabel}` : '',
      item.objective ? `Hedef: ${item.objective}` : '',
      item.instructions ? `Uygulama: ${item.instructions}` : '',
      item.successCriteria ? `Başarı Ölçütü: ${item.successCriteria}` : '',
    ].filter(Boolean);

    const baseDesc = richParts.join(' · ') || item.coachNote || '';
    const encodedMeta = item.successCriteria?.trim()
      ? encodeQuestTagMeta({
          description: baseDesc,
          coachNote: item.coachNote,
          completionCriteria: item.successCriteria.trim(),
        })
      : {
          description: baseDesc,
          coach_note: item.coachNote || '',
        };

    tasksToAdd.push({
      id: `ai-task-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      student_id: studentId,
      title: item.title,
      description: encodedMeta.description || undefined,
      subject: item.subject,
      topic: item.topic,
      unit: item.unit,
      subtopic: item.subtopic,
      learning_outcome: item.learningOutcome || item.objective,
      pedagogical_type: item.pedagogicalType,
      start_time: item.startTime,
      source_reference: item.sourceReference,
      repetition_date: item.repetitionDate,
      published_to_student: publishedToStudent,
      target_questions: item.targetQuestions > 0 ? item.targetQuestions : undefined,
      duration_minutes: Math.max(15, item.durationMinutes),
      start_date: startDate,
      due_date: item.dueDate,
      priority: item.priority,
      difficulty: item.difficulty,
      xp_reward: item.xpReward,
      requires_proof: true,
      type: mapPedagogicalTypeToStudyTaskType(item.pedagogicalType, item.type),
      completed: false,
      xpAwarded: false,
      assigned_by: coachName,
      status: 'Atandı',
      coach_note: encodedMeta.coach_note || item.coachNote,
    });
  });

  return { tasksToAdd, skippedDuplicatesCount };
}

export function analyzeExamsRuleBased(
  student: StudentProfile,
  exams: ExamResult[],
  notice?: string
): ExamXrayResult {
  if (!exams || exams.length === 0) {
    return {
      hasExams: false,
      analyzedExamCount: 0,
      risingStarSubject: 'Veri Yok',
      risingStarDetail: 'Henüz deneme sonucu girilmedi.',
      urgentSubject: 'Veri Yok',
      urgentDetail: 'Analiz için önce deneme sonucu eklenmelidir.',
      netLossSubject: 'Veri Yok',
      netLossDetail: 'Deneme verisi olmadan net kaybı hesaplanamaz.',
      statusSummary:
        'Bu öğrenci için kayıtlı deneme sınavı bulunmuyor. Net Avcısı röntgenini çalıştırmak için önce en az 1 gerçek deneme sonucu ekleyin.',
      rootCauses: [],
      actionPlan: [],
      mode: 'rule_based',
      notice,
    };
  }

  const chronological = [...exams]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-5);
  const latestExam = chronological[chronological.length - 1];
  const penaltyDivisor = EXAM_CONFIGS[latestExam.exam_family]?.penaltyDivisor || 4;

  const branchAgg = new Map<
    string,
    {
      nets: number[];
      accs: number[];
      wrongs: number;
      empties: number;
      questions: number;
    }
  >();

  for (const ex of chronological) {
    for (const b of ex.branches || []) {
      const cur = branchAgg.get(b.subjectName) || {
        nets: [],
        accs: [],
        wrongs: 0,
        empties: 0,
        questions: 0,
      };
      cur.nets.push(b.net);
      cur.accs.push(b.accuracyPercent);
      cur.wrongs += b.wrong;
      cur.empties += b.empty;
      cur.questions += b.questionCount;
      branchAgg.set(b.subjectName, cur);
    }
  }

  const rows = Array.from(branchAgg.entries()).map(([subject, data]) => {
    const avgAcc = data.accs.reduce((s, n) => s + n, 0) / Math.max(1, data.accs.length);
    const latestNet = data.nets[data.nets.length - 1] ?? 0;
    const firstNet = data.nets[0] ?? latestNet;
    const delta = Math.round((latestNet - firstNet) * 100) / 100;
    const wrongPenaltyLoss = Math.round((data.wrongs / penaltyDivisor) * 100) / 100;
    const totalMissedPotential =
      Math.round((data.wrongs * (1 + 1 / penaltyDivisor) + data.empties) * 100) / 100;
    return {
      subject,
      avgAcc: Math.round(avgAcc),
      latestNet,
      delta,
      wrongs: data.wrongs,
      empties: data.empties,
      wrongPenaltyLoss,
      totalMissedPotential,
    };
  });

  if (rows.length === 0) {
    return {
      hasExams: true,
      analyzedExamCount: chronological.length,
      risingStarSubject: latestExam.exam_name,
      risingStarDetail: `Son denemede toplam ${latestExam.total_net} net kaydedildi.`,
      urgentSubject: 'Branş Detayı Eksik',
      urgentDetail: 'Son denemede branş kırılımı girilmemiş.',
      netLossSubject: 'Genel Net Takibi',
      netLossDetail: `Hedef ${latestExam.target_net} net · Mevcut ${latestExam.total_net} net`,
      statusSummary: `${student.full_name} için son ${chronological.length} deneme incelendi; son net ${latestExam.total_net}.`,
      rootCauses: ['Branş bazlı doğru/yanlış dağılımı girildiğinde kök neden ayrışır.'],
      actionPlan: [
        'Sonraki denemede tüm branşların doğru/yanlış sayılarını eksiksiz girin.',
        'Yanlış defterinde en çok tekrarlanan 2 konuyu haftalık plana ekleyin.',
      ],
      mode: 'rule_based',
      notice,
    };
  }

  const rising = [...rows].sort((a, b) => b.delta - a.delta || b.avgAcc - a.avgAcc)[0];
  const urgent = [...rows].sort((a, b) => a.avgAcc - b.avgAcc || a.delta - b.delta)[0];
  const netLoss = [...rows].sort(
    (a, b) => b.wrongPenaltyLoss - a.wrongPenaltyLoss || b.totalMissedPotential - a.totalMissedPotential
  )[0];

  const avgTotalNet =
    Math.round(
      (chronological.reduce((s, e) => s + e.total_net, 0) / chronological.length) * 100
    ) / 100;
  const firstTotal = chronological[0].total_net;
  const latestTotal = latestExam.total_net;
  const overallDelta = Math.round((latestTotal - firstTotal) * 100) / 100;
  const targetGap = Math.round((latestExam.target_net - latestTotal) * 100) / 100;

  const rootCauses: string[] = [];
  if (urgent.wrongs >= urgent.empties) {
    rootCauses.push(
      `${urgent.subject} branşında yüksek yanlış oranı (${urgent.wrongs} yanlış): kavram yanılgısı veya dikkatsiz çeldirici tuzağı öne çıkıyor.`
    );
  } else {
    rootCauses.push(
      `${urgent.subject} branşında yüksek boş sayısı (${urgent.empties} boş): süre yönetimi veya henüz tamamlanmamış konu eksiği görülüyor.`
    );
  }
  if (netLoss.wrongPenaltyLoss >= 1) {
    rootCauses.push(
      `${netLoss.subject} dersinde yanlışlardan dolayı toplam ${netLoss.wrongPenaltyLoss} net götürüsü oluştu.`
    );
  }
  if (targetGap > 0) {
    rootCauses.push(
      `Son denemede hedef (${latestExam.target_net} net) ile gerçekleşen (${latestTotal} net) arasında ${targetGap} netlik kapanması gereken fark var.`
    );
  }

  const actionPlan: string[] = [
    `${urgent.subject} için bu hafta en az 2 blok kavram tekrar + çözümlü soru analizi planla.`,
    `${netLoss.subject} branşında emin olunmayan soruları boş bırakma / turlama tekniğini uygula.`,
    `${rising.subject} (%${rising.avgAcc} doğruluk) ivmesini korumak için haftalık 1 karma tarama testi ekle.`,
    `Son denemedeki yanlışların konu başlıklarını çıkarıp 7 gün içinde tekrar testine dönüştür.`,
  ];

  return {
    hasExams: true,
    analyzedExamCount: chronological.length,
    risingStarSubject: rising.subject,
    risingStarDetail:
      chronological.length > 1
        ? `Ort. %${rising.avgAcc} doğruluk · ${rising.delta >= 0 ? '+' : ''}${rising.delta} net trendi`
        : `%${rising.avgAcc} doğruluk · ${rising.latestNet} net`,
    urgentSubject: urgent.subject,
    urgentDetail: `Ort. %${urgent.avgAcc} doğruluk · Son deneme ${urgent.latestNet} net`,
    netLossSubject: netLoss.subject,
    netLossDetail: `${netLoss.wrongs} yanlış (-${netLoss.wrongPenaltyLoss} net ceza) · ${netLoss.empties} boş`,
    statusSummary:
      chronological.length > 1
        ? `${student.full_name} son ${chronological.length} denemede ortalama ${avgTotalNet} net yaptı (${overallDelta >= 0 ? '+' : ''}${overallDelta} net değişim). Son deneme neti ${latestTotal}.`
        : `${student.full_name} için kayıtlı ilk denemede (${latestExam.exam_name}) ${latestTotal} net elde edildi; hedef ${latestExam.target_net} net.`,
    rootCauses,
    actionPlan,
    mode: 'rule_based',
    notice,
  };
}

export function generateRuleBasedParentBulletins(
  student: StudentProfile,
  coachProfile: CoachProfile,
  tasks: StudyTask[],
  exams: ExamResult[],
  studyLogs: StudyLog[],
  pomodoroSessions: PomodoroSession[] = [],
  notice?: string
): ParentBulletinDrafts {
  const sevenDaysAgoIso = addDaysIso(new Date().toISOString().split('T')[0], -6);

  const weeklyLogMins = studyLogs
    .filter((l) => l.date >= sevenDaysAgoIso)
    .reduce((sum, l) => sum + (l.duration_minutes || 0), 0);
  const weeklyPomoMins = pomodoroSessions
    .filter((s) => (s.ended_at || '').slice(0, 10) >= sevenDaysAgoIso)
    .reduce((sum, s) => sum + (s.actual_minutes || 0), 0);
  const weeklyMinutes = weeklyLogMins + weeklyPomoMins;
  const weeklyHoursText = (weeklyMinutes / 60).toFixed(1);

  const weeklyQuestions = studyLogs
    .filter((l) => l.date >= sevenDaysAgoIso)
    .reduce((sum, l) => sum + (l.solved_questions || 0), 0);

  const activeTasks = tasks.filter((t) => t.status !== 'İptal edildi');
  const completedTasks = activeTasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  );
  const taskCompletionRate =
    activeTasks.length > 0
      ? Math.round((completedTasks.length / activeTasks.length) * 100)
      : null;

  const sortedExams = [...exams].sort((a, b) => a.date.localeCompare(b.date));
  const latestExam = sortedExams[sortedExams.length - 1] || null;
  const prevExam = sortedExams.length >= 2 ? sortedExams[sortedExams.length - 2] : null;
  const examNetDelta =
    latestExam && prevExam
      ? Math.round((latestExam.total_net - prevExam.total_net) * 100) / 100
      : null;

  const examLine = latestExam
    ? examNetDelta !== null
      ? `Son denemesi (${latestExam.exam_name}) ${latestExam.total_net} net ile sonuçlandı (önceki denemeye göre ${examNetDelta >= 0 ? '+' : ''}${examNetDelta} net).`
      : `Son denemesi (${latestExam.exam_name}) ${latestExam.total_net} net olarak kaydedildi (Hedef: ${latestExam.target_net} net).`
    : 'Bu dönem için henüz sisteme işlenmiş bir deneme sonucu bulunmuyor.';

  const taskLine =
    taskCompletionRate !== null
      ? `Atanan ${activeTasks.length} görevden ${completedTasks.length} tanesi (%${taskCompletionRate}) tamamlandı.`
      : 'Bu hafta için atanmış açık görev bulunmuyor.';

  const studyLine =
    weeklyMinutes > 0 || weeklyQuestions > 0
      ? `Son 7 günde toplam ${weeklyHoursText} saat (${weeklyMinutes} dk) çalışma ve ${weeklyQuestions} soru çözümü kaydedildi.`
      : 'Son 7 gün içinde henüz çalışma kaydı girilmedi.';

  const whatsappWarm =
    `Merhaba Değerli Velimiz, ${student.full_name} öğrencimizin bu haftaki akademik takip özetini paylaşmak istedim:\n\n` +
    `• ${studyLine}\n` +
    `• ${taskLine}\n` +
    `• ${examLine}\n` +
    `• Kesintisiz çalışma serisi: ${student.streak_days} gün.\n\n` +
    `Düzenli takibi ve emeği için birlikte destek olmaya devam ediyoruz. Sorularınız olursa her zaman ulaşabilirsiniz.\n` +
    `— ${coachProfile.full_name} (${coachProfile.title})`;

  const formalMeeting =
    `VELİ GÖRÜŞMESİ AKADEMİK DURUM TUTANAĞI\n` +
    `Öğrenci: ${student.full_name} (${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)})\n` +
    `Sorumlu Koç: ${coachProfile.full_name}\n\n` +
    `1. Haftalık Çalışma Verisi: ${studyLine}\n` +
    `2. Görev Disiplini: ${taskLine}\n` +
    `3. Deneme Performansı: ${examLine}\n` +
    `4. Değerlendirme ve Önerilen Adımlar: Önümüzdeki hafta çalışma rutinindeki devamlılığın korunması, yanlış soru analizlerinin zamanında kanıt olarak yüklenmesi ve belirlenen öncelikli ders bloklarına odaklanılması kararlaştırılmıştır.`;

  const monthlyReport =
    `AYLIK AKADEMİK GELİŞİM KARNESİ NOTU — ${student.full_name}\n\n` +
    `${student.full_name}, ${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} hazırlık sürecinde mevcut ${student.streak_days} günlük serisi ve ${student.xp} XP gelişim puanı ile takibini sürdürmektedir. ` +
    `${studyLine} ${taskLine} ${examLine}\n\n` +
    `Genel Tavsiye: Düzenli konu tekrarının yanı sıra deneme sonrası yanlış analiz disiplininin korunması hedeflenmektedir.\n` +
    `Koç: ${coachProfile.full_name}`;

  return {
    whatsappWarm,
    formalMeeting,
    monthlyReport,
    metricsSummary: {
      weeklyMinutes,
      weeklyQuestions,
      taskCompletionRate,
      completedTasksCount: completedTasks.length,
      totalActiveTasksCount: activeTasks.length,
      latestExamNet: latestExam ? latestExam.total_net : null,
      examNetDelta,
    },
    mode: 'rule_based',
    notice,
  };
}

const SAFETY_SENSITIVE_PATTERNS = [
  /intihar/i,
  /kendime zarar/i,
  /ölmek istiyorum/i,
  /yaşamak istemiyorum/i,
  /depresyon/i,
  /panik atak/i,
  /anksiyete bozuk/i,
  /ilaç kullan/i,
  /psikiyatr/i,
  /dayanamıyorum/i,
  /çaresizim/i,
];

export function containsSafetySensitiveTopic(text: string): boolean {
  return SAFETY_SENSITIVE_PATTERNS.some((rx) => rx.test(text));
}

export function generateRuleBasedCoachChatReply(params: {
  prompt: string;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
}): string {
  const { prompt, student, tasks, exams, studyLogs } = params;
  if (containsSafetySensitiveTopic(prompt)) {
    return (
      `Bu konuda yapay zekâ bir psikolojik veya tıbbi değerlendirme yapamaz. Öğrencide yoğun kaygı, çökkünlük veya sağlıkla ilgili ciddi bir belirti gözlemliyorsanız ` +
      `aileyle iletişim kurarak okul rehberlik servisi veya uzman bir sağlık profesyoneline yönlendirme yapmanız en güvenli adımdır.`
    );
  }

  const lower = prompt.toLowerCase();
  const pendingTasks = tasks.filter(
    (t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi'
  );
  const xray = analyzeExamsRuleBased(student, exams);
  const latestExam = [...exams].sort((a, b) => b.date.localeCompare(a.date))[0] || null;
  const weeklyLogs = studyLogs.slice(0, 7);
  const recentMins = weeklyLogs.reduce((s, l) => s + l.duration_minutes, 0);

  if (lower.includes('ödev') || lower.includes('görev')) {
    if (xray.hasExams) {
      return (
        `${student.full_name} için son deneme verilerine göre acil müdahale dersi **${xray.urgentSubject}** (${xray.urgentDetail}) görünüyor. ` +
        `Bugün için **${xray.urgentSubject}** branşından 35–45 dakikalık bir konu pekiştirme + 30 soruluk hedefli test atayabilirsin. ` +
        `Şu anda öğrencide ${pendingTasks.length} açık görev bulunuyor.`
      );
    }
    return (
      `${student.full_name} için henüz kayıtlı deneme sonucu yok; şu an ${pendingTasks.length} açık görev mevcut. ` +
      `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} alanındaki temel derslerden 40 dakikalık düzenli bir soru çözüm göreviyle tempo başlatabilirsin.`
    );
  }

  if (lower.includes('motivasyon') || lower.includes('düştü')) {
    return (
      `Motivasyon düşüşünde büyük hedefler yerine küçük kazanımlar çok işe yarar. ${student.full_name} şu an ${student.streak_days} günlük seri ve ${student.xp} XP seviyesinde. ` +
      `1) Bugünkü yükü tek bir 25 dakikalık kolay-orta göreve bölüp hızlı tamamlama hissi yarat. ` +
      `2) Son başarılı olduğu dersi (${xray.hasExams ? xray.risingStarSubject : 'sevdiği bir ana dersi'}) öne alarak özgüvenini tazele.`
    );
  }

  if (lower.includes('hedef') || lower.includes('net')) {
    if (!latestExam) {
      return (
        `${student.full_name} için henüz sistemde deneme sonucu bulunmadığından gerçekçi haftalık net artışı hedefi hesaplanamadı. ` +
        `Önce bir başlangıç denemesi girip hedef net belirlemeni öneririm.`
      );
    }
    const gap = Math.round((latestExam.target_net - latestExam.total_net) * 100) / 100;
    return (
      `Son denemesi (${latestExam.exam_name}) **${latestExam.total_net} net**, hedefi **${latestExam.target_net} net**. ` +
      (gap > 0
        ? `Aradaki ${gap} netlik farkı kapatmak için bu hafta +2 ila +3.5 net artışı gerçekçi bir ara hedef olur; özellikle ${xray.netLossSubject} yanlışlarını azaltmak doğrudan net kazandırır.`
        : `Mevcut hedef net yakalanmış durumda! Yeni denemede istikrarı koruyup üst bant için +2 net hedefi koyabilirsin.`)
    );
  }

  if (lower.includes('veli')) {
    return (
      `Veli görüşmesinde söze öğrencinin güçlü emeğiyle başlamak iletişimi çok rahatlatır:\n` +
      `1. Güncel tempo: ${student.streak_days} günlük seri ve son kayıtlarda toplam ${recentMins} dk çalışma verisi.\n` +
      `2. Akademik durum: ${latestExam ? `Son deneme ${latestExam.total_net} net (Hedef: ${latestExam.target_net})` : 'İlk deneme verisi bekleniyor'}.\n` +
      `3. Somut ev desteği: Aileden puan baskısı yerine günlük çalışma saatine saygı ve düzenli uyku desteği istemek en etkili mesaj olur.`
    );
  }

  return (
    `${student.full_name} (${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}) özeti: ` +
    `Açık görev sayısı ${pendingTasks.length}, seri ${student.streak_days} gün, ` +
    `${latestExam ? `son deneme ${latestExam.total_net} net` : 'henüz deneme kaydı yok'}. ` +
    `İstersen "Program Sihirbazı" sekmesinden haftalık taslak üretip görevlere aktarabilir veya spesifik bir soruna göre strateji sorabilirsin.`
  );
}

export function generateRuleBasedStudentChatReply(params: {
  prompt: string;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
}): string {
  const { prompt, student, tasks, exams } = params;
  if (containsSafetySensitiveTopic(prompt)) {
    return (
      `Şu an çok ağır veya zorlayıcı hissediyor olman önemli ve bunu tek başına taşımak zorunda değilsin. ` +
      `Ben bir sağlık uzmanı veya psikolojik danışman değilim; güvendiğin bir aile büyüğünle, koçunla, okul rehber öğretmeninle ya da bir uzmanla konuşmanı çok isterim. ` +
      `Acil bir durumda 112 Acil Yardım hattından da hemen destek alabilirsin.`
    );
  }

  const lower = prompt.toLowerCase();
  const todayIso = new Date().toISOString().split('T')[0];
  const openTasks = tasks.filter(
    (t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi'
  );
  const dueToday = openTasks.filter((t) => t.due_date === todayIso);
  const focusTask = dueToday[0] || openTasks[0] || null;
  const sortedExams = [...exams].sort((a, b) => b.date.localeCompare(a.date));
  const latestExam = sortedExams[0] || null;

  if (lower.includes('odak') || lower.includes('bugün')) {
    if (!focusTask) {
      return (
        `Harika görünüyorsun ${student.full_name}! Şu an bekleyen açık görevin görünmüyor. ` +
        `${student.streak_days} günlük serini korumak için Odak Odası'nda 25 dakikalık bir tekrar seansı başlatıp Çalışma Kaydı ekleyebilirsin. (Not: Görev tamamlama ve XP işlemlerini yalnızca sen panelinden yapabilirsin.)`
      );
    }
    return (
      `Bugün en net ilk adım olarak **"${focusTask.title}"** (${focusTask.subject} · ${focusTask.duration_minutes} dk) görevine odaklanmanı öneririm! ` +
      `Tamamlandığında +${focusTask.xp_reward ?? 50} XP bekliyor. ` +
      `Toplam ${openTasks.length} açık görevin var — hepsini aynı anda düşünmek yerine sadece bu görevle başla!`
    );
  }

  if (lower.includes('deneme') || lower.includes('yorumla')) {
    if (!latestExam) {
      return (
        `Henüz sistemde kayıtlı deneme sonucun yok. Denemeler & Gelişim sekmesinden ilk denemeni girdiğinde hangi branşta parladığını ve nereden hızlı net kazanabileceğini birlikte yorumlayabiliriz!`
      );
    }
    const xray = analyzeExamsRuleBased(student, exams);
    return (
      `Son denemen **${latestExam.exam_name}**'de **${latestExam.total_net} net** yaptın (Hedef: ${latestExam.target_net} net). ` +
      `En güçlü ivmen **${xray.risingStarSubject}** dersinde, en hızlı net kazancı ise **${xray.urgentSubject}** ve **${xray.netLossSubject}** tekrarlarıyla gelecektir. ` +
      `Hatalarını suçlamak yerine birer ipucu olarak gör — küçük bir analiz bile bir sonraki denemede fark yaratır!`
    );
  }

  if (lower.includes('pomodoro') || lower.includes('25')) {
    return (
      `⚡ **25 Dk Pomodoro Meydan Okuması Başlasın!**\n` +
      `1. Telefonunu sessize alıp masa dışına koy.\n` +
      `2. Hedefini seç: ${focusTask ? `"${focusTask.title}"` : 'Zorlandığın bir konudan 15 soru'}.\n` +
      `3. Sol menüdeki **Çalışma & Odak → Odak Sayacı** ekranından 25 dakikayı başlat.\n` +
      `Bitirdiğinde sadece o 25 dakikayı tamamlamış olmanın bile serini (${student.streak_days} gün) nasıl güçlendirdiğini göreceksin!`
    );
  }

  if (lower.includes('enerji') || lower.includes('taktik')) {
    return (
      `🔋 Enerjin düştüğünde kendini zorlamak yerine ritmi küçültmek çok daha etkilidir:\n` +
      `• 5 dakika ekrandan uzaklaşıp su iç ve esne.\n` +
      `• "1 saat çalışmalıyım" demek yerine "Sadece 10 dakika veya 10 soru çözeceğim" kuralını uygula.\n` +
      `• Sevdiğin bir dersle ısın — şu an ${student.xp} XP ve ${student.streak_days} günlük serin zaten burada duruyor!`
    );
  }

  return (
    `Buradayım ${student.full_name}! Şu an ${openTasks.length} açık görevin ve ${student.streak_days} günlük bir serin var` +
    (latestExam ? `, son deneme netin ${latestExam.total_net}. ` : '. ') +
    `Bugün neye odaklanacağımızı seçmek veya 25 dakikalık bir odak planı kurmak için hemen sorabilirsin. (Hatırlatma: Ben yalnızca rehberlik ederim; görevlerini ve XP'ni doğrudan değiştiremem.)`
  );
}

// ============================================================================
// SERVER API CLIENT CALLS (NEVER ACCESSES GEMINI KEY DIRECTLY)
// ============================================================================

export interface AiServerStatus {
  configured: boolean;
  coachModel: string;
  studentModel: string;
}

async function fetchJsonSafeWithTimeout<T = Record<string, any>>(
  url: string,
  init?: RequestInit,
  timeoutMs = 48_000
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller?.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return { ok: false, status: res.status, data: null };
    }
    const parsed = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, data: parsed };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchAiServerStatus(): Promise<AiServerStatus> {
  const res = await fetchJsonSafeWithTimeout<AiServerStatus>('/api/ai/status', undefined, 5_000);
  if (res.ok && res.data && typeof res.data.configured === 'boolean') {
    return res.data;
  }
  return { configured: false, coachModel: 'gemini-4-hydrogen', studentModel: 'gemini-4-hydrogen' };
}

export function computeScheduleComparison(
  previous: ParsedPreviousSchedule | null | undefined,
  nextItems: DraftWeeklyPlanItem[]
): ScheduleComparisonSummary | null {
  if (!previous || !previous.items || previous.items.length === 0) return null;
  const prevMins = previous.items.reduce((s, i) => s + (i.durationMinutes || 0), 0);
  const nextMins = nextItems.reduce((s, i) => s + (i.durationMinutes || 0), 0);
  const prevQs = previous.items.reduce((s, i) => s + (i.targetQuestions || 0), 0);
  const nextQs = nextItems.reduce((s, i) => s + (i.targetQuestions || 0), 0);
  const unfinished = previous.items.filter((i) => !i.completed);
  const covered = unfinished.filter((u) =>
    nextItems.some(
      (n) =>
        n.subject.toLocaleLowerCase('tr-TR') === u.subject.toLocaleLowerCase('tr-TR') &&
        (n.topic.toLocaleLowerCase('tr-TR').includes(u.topic.toLocaleLowerCase('tr-TR').slice(0, 10)) ||
          u.topic.toLocaleLowerCase('tr-TR').includes(n.topic.toLocaleLowerCase('tr-TR').slice(0, 10)))
    )
  );

  const subMap = new Map<
    string,
    { previousMinutes: number; newMinutes: number; previousQuestions: number; newQuestions: number }
  >();
  for (const p of previous.items) {
    const cur = subMap.get(p.subject) || {
      previousMinutes: 0,
      newMinutes: 0,
      previousQuestions: 0,
      newQuestions: 0,
    };
    cur.previousMinutes += p.durationMinutes || 0;
    cur.previousQuestions += p.targetQuestions || 0;
    subMap.set(p.subject, cur);
  }
  for (const n of nextItems) {
    const cur = subMap.get(n.subject) || {
      previousMinutes: 0,
      newMinutes: 0,
      previousQuestions: 0,
      newQuestions: 0,
    };
    cur.newMinutes += n.durationMinutes || 0;
    cur.newQuestions += n.targetQuestions || 0;
    subMap.set(n.subject, cur);
  }

  return {
    previousTotalMinutes: prevMins,
    newTotalMinutes: nextMins,
    previousTotalQuestions: prevQs,
    newTotalQuestions: nextQs,
    unfinishedCarryOverCount: unfinished.length,
    coveredCarryOverCount: covered.length,
    subjectDeltas: Array.from(subMap.entries())
      .map(([subject, stat]) => ({ subject, ...stat }))
      .sort((a, b) => b.newMinutes - a.newMinutes),
  };
}

export async function parsePreviousScheduleWithAi(params: {
  userId: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
  student: StudentProfile;
}): Promise<{ ok: true; schedule: ParsedPreviousSchedule } | { ok: false; error: string }> {
  const catalog = getStrictAiSubjectCatalog(params.student.exam_type, params.student.ayt_field);
  const res = await fetchJsonSafeWithTimeout<any>(
    '/api/ai/coach/parse-schedule',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId,
        fileName: params.fileName,
        mimeType: params.mimeType,
        base64Data: params.base64Data,
        allowedSubjects: catalog.map((s) => s.name),
        studentContext: {
          full_name: params.student.full_name,
          exam_type: params.student.exam_type,
          ayt_field: params.student.ayt_field || null,
        },
      }),
    },
    48_000
  );

  if (!res.ok || !res.data?.ok || !res.data?.parsedSchedule) {
    return {
      ok: false,
      error: res.data?.error || 'Dosya analiz edilemedi. Lütfen PDF, JPG, PNG, DOCX, XLSX veya CSV formatında geçerli bir dosya seçin.',
    };
  }

  const ps = res.data.parsedSchedule;
  const validPedTypes: PedagogicalTaskType[] = [
    'gunluk_rutin',
    'konu_ogrenme',
    'konu_tekrari',
    'cozumlu_ornek',
    'soru_cozumu',
    'aktif_hatirlama',
    'aralikli_tekrar',
    'yanlis_analizi',
    'brans_denemesi',
    'genel_deneme',
    'eksik_kapatma',
    'hiz_calismasi',
  ];
  const rawItems = Array.isArray(ps.items) ? ps.items : [];
  const items: ParsedPreviousScheduleItem[] = rawItems.map((it: any, idx: number) => {
    const dIdx = Math.max(0, Math.min(6, Number(it.dayIndex) || 0));
    const pedType: PedagogicalTaskType = validPedTypes.includes(it.pedagogicalType)
      ? it.pedagogicalType
      : 'soru_cozumu';
    return {
      id: `prev-${dIdx}-${idx}-${Date.now().toString(36)}`,
      dayIndex: dIdx,
      dayLabel: String(it.dayLabel || TURKISH_WEEKDAYS[dIdx] || 'Pazartesi'),
      startTime: it.startTime ? String(it.startTime) : undefined,
      subject: String(it.subject || catalog[0]?.name || 'Matematik'),
      unit: it.unit ? String(it.unit) : undefined,
      topic: String(it.topic || 'Konu Çalışması'),
      subtopic: it.subtopic ? String(it.subtopic) : undefined,
      durationMinutes: Math.max(15, Math.min(240, Number(it.durationMinutes) || 45)),
      targetQuestions: Math.max(0, Math.min(350, Number(it.targetQuestions) || 0)),
      pedagogicalType: pedType,
      completed: Boolean(it.completed),
      sourceReference: it.sourceReference ? String(it.sourceReference) : undefined,
      coachNote: it.coachNote ? String(it.coachNote) : undefined,
    };
  });

  return {
    ok: true,
    schedule: {
      fileName: params.fileName,
      summary: String(ps.summary || `${items.length} çalışma bloğu ayrıştırıldı.`),
      detectedIntensity:
        ps.detectedIntensity === 'hafif' || ps.detectedIntensity === 'yogun'
          ? ps.detectedIntensity
          : 'dengeli',
      coachNotes: String(ps.coachNotes || ''),
      items,
      mode: res.data.mode === 'gemini' ? 'gemini' : 'rule_based',
      notice: res.data.fallbackReason ? String(res.data.fallbackReason) : undefined,
    },
  };
}

function buildStudentContextPayload(
  student: StudentProfile,
  tasks: StudyTask[],
  exams: ExamResult[],
  studyLogs: StudyLog[]
) {
  const activeTasks = tasks.filter((t) => t.status !== 'İptal edildi');
  const completedTasks = activeTasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  );
  const completionRatePercent =
    activeTasks.length > 0 ? Math.round((completedTasks.length / activeTasks.length) * 100) : null;

  return {
    id: student.id,
    full_name: student.full_name,
    exam_type: student.exam_type,
    ayt_field: student.ayt_field || null,
    exam_summary_label: getExamProfileSummaryLabel(student.exam_type, student.ayt_field),
    target_university: student.target_university || null,
    target_department: student.target_department || null,
    target_score: student.target_score || null,
    xp: student.xp,
    streak_days: student.streak_days,
    league: student.league,
    completion_rate_percent: completionRatePercent,
    open_tasks: tasks
      .filter((t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi')
      .slice(0, 10)
      .map((t) => ({
        title: t.title,
        subject: t.subject,
        topic: t.topic,
        due_date: t.due_date,
        duration_minutes: t.duration_minutes,
        xp_reward: t.xp_reward ?? 50,
      })),
    recent_exams: [...exams]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5)
      .map((e) => ({
        exam_name: e.exam_name,
        date: e.date,
        exam_family: e.exam_family,
        total_net: e.total_net,
        target_net: e.target_net,
        branches: (e.branches || []).map((b) => ({
          subjectName: b.subjectName,
          correct: b.correct,
          wrong: b.wrong,
          empty: b.empty,
          net: b.net,
          accuracyPercent: b.accuracyPercent,
        })),
      })),
    recent_study_logs: studyLogs.slice(0, 8).map((l) => ({
      date: l.date,
      subject: l.subject,
      topic: l.topic,
      duration_minutes: l.duration_minutes,
      solved_questions: l.solved_questions,
      efficiency: l.efficiency,
    })),
  };
}

function resolveNoticeFromResponse(
  data: { configured?: boolean; fallbackReason?: string; error?: string } | null
): string {
  if (!data) return AI_FALLBACK_NOTICE;
  if (data.configured === false) return AI_UNCONFIGURED_BANNER;
  if (data.fallbackReason) return data.fallbackReason;
  return AI_FALLBACK_NOTICE;
}

export async function generateCoachWeeklyPlanWithAi(params: {
  userId: string;
  planDailyLimit: number | null;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  wizardParams: WeeklyPlanWizardParams;
}): Promise<{
  ok: boolean;
  items: DraftWeeklyPlanItem[];
  summary: string;
  mode: AiEngineMode;
  notice?: string;
  quotaExceeded?: boolean;
}> {
  const catalog = getStrictAiSubjectCatalog(params.student.exam_type, params.student.ayt_field);
  const { uploadedPreviousSchedule, ...restWizard } = params.wizardParams;
  const compactPrevSummary = uploadedPreviousSchedule
    ? {
        fileName: uploadedPreviousSchedule.fileName,
        detectedIntensity: uploadedPreviousSchedule.detectedIntensity,
        summary: uploadedPreviousSchedule.summary,
        unfinishedTopics: uploadedPreviousSchedule.items
          .filter((i) => !i.completed)
          .slice(0, 12)
          .map((i) => ({
            dayLabel: i.dayLabel,
            subject: i.subject,
            topic: i.topic,
            durationMinutes: i.durationMinutes,
            targetQuestions: i.targetQuestions,
          })),
      }
    : undefined;

  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/coach/weekly-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: params.userId,
      planDailyLimit: params.planDailyLimit ?? 300,
      studentContext: buildStudentContextPayload(
        params.student,
        params.tasks,
        params.exams,
        params.studyLogs
      ),
      params: {
        ...restWizard,
        uploadedPreviousSchedule: compactPrevSummary,
        allowedSubjects: catalog.map((s) => s.name),
      },
    }),
  });

  if (res.status === 429 || res.data?.code === 'QUOTA_EXCEEDED') {
    return {
      ok: false,
      items: [],
      summary: '',
      mode: 'rule_based',
      quotaExceeded: true,
      notice: res.data?.error,
    };
  }

  if (
    res.ok &&
    res.data?.ok &&
    res.data.mode === 'gemini' &&
    Array.isArray(res.data.items) &&
    res.data.items.length > 0
  ) {
    const mapped = normalizeAndEnforcePedagogicalPlan({
      rawItems: res.data.items,
      student: params.student,
      wizardParams: params.wizardParams,
    });

    return {
      ok: true,
      items: mapped,
      summary: String(
        res.data.summary || `${mapped.length} görev bloğu Canlı Gemini AI + pedagojik normalizasyonla hazırlandı.`
      ),
      mode: 'gemini',
    };
  }

  const fallback = generateRuleBasedWeeklyPlan(
    params.student,
    params.exams,
    params.studyLogs,
    params.wizardParams
  );
  return {
    ok: true,
    items: fallback.items,
    summary: fallback.summary,
    mode: 'rule_based',
    notice: resolveNoticeFromResponse(res.data),
  };
}

export async function generateExamXrayWithAi(params: {
  userId: string;
  planDailyLimit: number | null;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
}): Promise<ExamXrayResult & { quotaExceeded?: boolean }> {
  if (params.exams.length === 0) {
    return analyzeExamsRuleBased(params.student, params.exams);
  }

  const recentExams = [...params.exams]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/coach/exam-xray', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: params.userId,
      planDailyLimit: params.planDailyLimit ?? 300,
      studentContext: buildStudentContextPayload(
        params.student,
        params.tasks,
        params.exams,
        params.studyLogs
      ),
      exams: recentExams,
    }),
  });

  if (res.status === 429 || res.data?.code === 'QUOTA_EXCEEDED') {
    return {
      ...analyzeExamsRuleBased(params.student, params.exams, res.data?.error),
      quotaExceeded: true,
    };
  }
  if (res.ok && res.data?.ok && res.data.mode === 'gemini' && res.data.analysis) {
    const a = res.data.analysis;
    return {
      hasExams: true,
      analyzedExamCount: recentExams.length,
      risingStarSubject: String(a.risingStarSubject || ''),
      risingStarDetail: String(a.risingStarDetail || ''),
      urgentSubject: String(a.urgentSubject || ''),
      urgentDetail: String(a.urgentDetail || ''),
      netLossSubject: String(a.netLossSubject || ''),
      netLossDetail: String(a.netLossDetail || ''),
      statusSummary: String(a.statusSummary || ''),
      rootCauses: Array.isArray(a.rootCauses) ? a.rootCauses.map(String) : [],
      actionPlan: Array.isArray(a.actionPlan) ? a.actionPlan.map(String) : [],
      mode: 'gemini',
    };
  }
  return analyzeExamsRuleBased(
    params.student,
    params.exams,
    resolveNoticeFromResponse(res.data)
  );
}

export async function generateParentBulletinsWithAi(params: {
  userId: string;
  planDailyLimit: number | null;
  student: StudentProfile;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  pomodoroSessions: PomodoroSession[];
}): Promise<ParentBulletinDrafts & { quotaExceeded?: boolean }> {
  const baseDrafts = generateRuleBasedParentBulletins(
    params.student,
    params.coachProfile,
    params.tasks,
    params.exams,
    params.studyLogs,
    params.pomodoroSessions
  );

  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/coach/parent-bulletin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: params.userId,
      planDailyLimit: params.planDailyLimit ?? 300,
      studentContext: {
        ...buildStudentContextPayload(
          params.student,
          params.tasks,
          params.exams,
          params.studyLogs
        ),
        coach_name: params.coachProfile.full_name,
        coach_title: params.coachProfile.title,
      },
      metrics: baseDrafts.metricsSummary,
    }),
  });

  if (res.status === 429 || res.data?.code === 'QUOTA_EXCEEDED') {
    return {
      ...baseDrafts,
      notice: res.data?.error,
      quotaExceeded: true,
    };
  }
  if (res.ok && res.data?.ok && res.data.mode === 'gemini' && res.data.bulletins) {
    return {
      ...baseDrafts,
      whatsappWarm: String(res.data.bulletins.whatsappWarm || baseDrafts.whatsappWarm),
      formalMeeting: String(res.data.bulletins.formalMeeting || baseDrafts.formalMeeting),
      monthlyReport: String(res.data.bulletins.monthlyReport || baseDrafts.monthlyReport),
      mode: 'gemini',
    };
  }
  return {
    ...baseDrafts,
    notice: resolveNoticeFromResponse(res.data),
  };
}

export async function sendCoachChatWithAi(params: {
  userId: string;
  planDailyLimit: number | null;
  prompt: string;
  history: AiChatTurn[];
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
}): Promise<{
  ok: boolean;
  reply: string;
  suggestedTasks?: SuggestedChatTask[];
  mode?: AiEngineMode;
  error?: string;
  notice?: string;
  quotaExceeded?: boolean;
  retryable?: boolean;
}> {
  const catalog = getStrictAiSubjectCatalog(params.student.exam_type, params.student.ayt_field);
  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/coach/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: params.userId,
      planDailyLimit: params.planDailyLimit ?? 300,
      prompt: params.prompt,
      history: params.history
        .filter((h) => !h.isError)
        .map((h) => ({ role: h.role, text: h.text })),
      allowedSubjects: catalog.map((c) => c.name),
      studentContext: buildStudentContextPayload(
        params.student,
        params.tasks,
        params.exams,
        params.studyLogs
      ),
    }),
  });

  if (res.status === 429 || res.data?.code === 'QUOTA_EXCEEDED') {
    return {
      ok: false,
      reply: '',
      quotaExceeded: true,
      error: res.data?.error || 'Günlük AI kullanım hakkınız doldu.',
      notice: res.data?.error,
      retryable: false,
    };
  }
  if (res.ok && res.data?.ok && res.data.mode === 'gemini' && res.data.reply) {
    const rawSuggestions = Array.isArray(res.data.suggestedTasks) ? res.data.suggestedTasks : [];
    const mappedSuggestions: SuggestedChatTask[] = rawSuggestions
      .filter((s: any) => s && typeof s === 'object' && s.title)
      .map((s: any) => {
        const rawSub = String(s.subject || '');
        const strictSub =
          catalog.find((c) => c.name.toLowerCase() === rawSub.trim().toLowerCase()) ||
          catalog.find(
            (c) =>
              rawSub.toLowerCase().includes(c.name.toLowerCase()) ||
              c.name.toLowerCase().includes(rawSub.toLowerCase())
          ) ||
          catalog[0];
        const taskType: SuggestedChatTask['type'] =
          s.type === 'konu' || s.type === 'deneme' || s.type === 'tekrar' ? s.type : 'soru';
        const prio: SuggestedChatTask['priority'] =
          s.priority === 'Yüksek' || s.priority === 'Düşük' ? s.priority : 'Orta';
        return {
          dayIndex: Math.max(0, Math.min(6, Number(s.dayIndex) || 0)),
          subject: strictSub?.name || 'Matematik',
          topic: String(s.topic || strictSub?.sampleTopics[0] || 'Konu Pekiştirme'),
          title: String(s.title),
          type: taskType,
          durationMinutes: Math.max(15, Math.min(240, Number(s.durationMinutes) || 40)),
          targetQuestions: Math.max(0, Math.min(300, Number(s.targetQuestions) || 30)),
          priority: prio,
          coachNote: String(s.coachNote || 'Strateji Ortağı önerisinden eklendi.'),
        };
      });

    return {
      ok: true,
      reply: String(res.data.reply),
      suggestedTasks: mappedSuggestions,
      mode: 'gemini',
    };
  }

  const errorMessage =
    res.data?.error ||
    (res.status === 0
      ? 'Sunucu veya internet bağlantısı kurulamadığı için AI strateji yanıtı alınamadı.'
      : 'Canlı AI strateji servisi yanıt veremedi. Lütfen tekrar deneyin.');

  return {
    ok: false,
    reply: '',
    error: errorMessage,
    retryable: true,
  };
}

export async function sendStudentChatWithAi(params: {
  userId: string;
  planDailyLimit: number | null;
  prompt: string;
  history: AiChatTurn[];
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
}): Promise<{ reply: string; mode: AiEngineMode; notice?: string; quotaExceeded?: boolean }> {
  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/student/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: params.userId,
      planDailyLimit: params.planDailyLimit ?? 150,
      prompt: params.prompt,
      history: params.history.map((h) => ({ role: h.role, text: h.text })),
      studentContext: buildStudentContextPayload(
        params.student,
        params.tasks,
        params.exams,
        params.studyLogs
      ),
    }),
  });

  if (res.status === 429 || res.data?.code === 'QUOTA_EXCEEDED') {
    return { reply: '', mode: 'rule_based', quotaExceeded: true, notice: res.data?.error };
  }
  if (res.ok && res.data?.ok && res.data.mode === 'gemini' && res.data.reply) {
    return { reply: String(res.data.reply), mode: 'gemini' };
  }
  const fallbackReply = generateRuleBasedStudentChatReply({
    prompt: params.prompt,
    student: params.student,
    tasks: params.tasks,
    exams: params.exams,
  });
  return {
    reply: fallbackReply,
    mode: 'rule_based',
    notice: resolveNoticeFromResponse(res.data),
  };
}

export interface HeroCompanionChatResult {
  ok?: boolean;
  reply: string;
  mode: AiEngineMode | 'safety_guardrail' | 'error';
  model?: string;
  error?: string;
  retryable?: boolean;
  safetyTriggered?: boolean;
  safetyCategory?: CompanionSafetyCategory;
  quotaExceeded?: boolean;
  usedQuota?: number;
  dailyLimit?: number;
  notice?: string;
}

export function generateRuleBasedHeroCompanionReply(params: {
  prompt: string;
  heroName: string;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
}): string {
  const { prompt, heroName, student, tasks, exams } = params;
  const safety = evaluateCompanionSafety(prompt);
  if (!safety.safe && safety.safeReply) {
    return safety.safeReply;
  }

  const lower = prompt.toLocaleLowerCase('tr-TR');
  const openTasks = tasks.filter(
    (t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi'
  );
  const nextTask = openTasks[0] || null;
  const latestExam = [...exams].sort((a, b) => b.date.localeCompare(a.date))[0] || null;

  if (lower.includes('nasılsın')) {
    return (
      `Selam ${student.full_name}! Ben ${heroName}, senin yapay zekâ çalışma ve sohbet arkadaşın. ` +
      `Bugün senin tarafında her şey nasıl gidiyor? Okulda, arkadaşlarınla ya da gün içinde neler yaşadığını anlatmak istersen dinliyorum; istersen derslerden de konuşabiliriz.`
    );
  }

  if (
    lower.includes('içimi dökmek') ||
    lower.includes('üzgün') ||
    lower.includes('kötü hissed') ||
    lower.includes('mutsuz') ||
    lower.includes('kırgın') ||
    lower.includes('yalnız') ||
    lower.includes('moralim bozuk')
  ) {
    if (
      lower.includes('arkadaş') ||
      lower.includes('tartış') ||
      lower.includes('küs') ||
      lower.includes('kavga') ||
      lower.includes('aile') ||
      lower.includes('annem') ||
      lower.includes('babam')
    ) {
      return (
        `İlişkilerdeki gerginlikler insanın zihnini gerçekten yorabiliyor. Yaşanan şeyi biraz daha anlatmak ister misin — seni en çok hangi an üzdü ya da şaşırttı? ` +
        `Senin tarafını dinleyip olayı sakinçe birlikte düşünebiliriz; istersen güvendiğin bir yakınından veya rehber öğretmeninden fikir almak da iyi gelebilir.`
      );
    }
    return (
      `Bunu benimle paylaşmak istemen çok kıymetli ${student.full_name}. Bazen insanın içi dolar ve sadece dinlenmek ister; şu an acele etmeden ne hissettiğini veya canını neyin sıktığını anlatabilirsin. ` +
      `Gerçek hayatta güvendiğin bir arkadaşınla, ailenle ya da okul rehber öğretmeninle konuşmak da yükünü hafifletebilir.`
    );
  }

  if (
    lower.includes('tartış') ||
    lower.includes('küstüm') ||
    lower.includes('kavga') ||
    lower.includes('arkadaşımla') ||
    lower.includes('arkadaşım') ||
    lower.includes('ailemle') ||
    lower.includes('annemle') ||
    lower.includes('babamla') ||
    lower.includes('dışlan') ||
    lower.includes('okulda sorun')
  ) {
    return (
      `İlişkilerdeki gerginlikler insanın zihnini gerçekten yorabiliyor. Yaşanan şeyi biraz daha anlatmak ister misin — seni en çok hangi an üzdü ya da şaşırttı? ` +
      `Senin tarafını dinleyip olayı sakinçe birlikte düşünebiliriz; istersen güvendiğin bir yakınından veya rehber öğretmeninden fikir almak da iyi gelebilir.`
    );
  }

  if (
    lower.includes('mutluyum') ||
    lower.includes('harika') ||
    lower.includes('başardım') ||
    lower.includes('sevindim') ||
    lower.includes('heyecanlıyım') ||
    lower.includes('çok eğlendim') ||
    lower.includes('güzel geçti') ||
    lower.includes('keyfim yerinde') ||
    lower.includes('kazandık') ||
    lower.includes('kazandım')
  ) {
    return (
      `Bunu duymak çok güzel ${student.full_name}! Seni bu kadar mutlu eden ve keyiflendiren anı detaylarıyla duymak isterim. ` +
      `Küçük ya da büyük her güzel anın tadını çıkarmak gerçekten çok önemli.`
    );
  }

  if (
    lower.includes('canım sıkıl') ||
    lower.includes('sıkıldım') ||
    lower.includes('biraz eğlenelim')
  ) {
    return (
      `Canın sıkıldığında kafa dağıtmak en doğal hakkın! İstersen kısa bir kelime oyunu veya bilmece oynayabiliriz, sevdiğin bir film/oyun/müzikten konuşabiliriz ya da sana küçük bir akademi hikâyesi anlatabilirim. Hangisini seçersin?`
    );
  }

  if (lower.includes('hikâye') || lower.includes('hikaye')) {
    return (
      `Kuzgun Kütüphanesi'nin en üst katında, rüzgâr estiğinde kendi kendine sayfa çeviren eski bir defter varmış; ama defter yalnızca acele etmeden sabırla düşünen öğrencilerin çizimlerini hatırlarmış. ` +
      `İstersen bu hikâyenin devamını senin seçtiğin bir karakter ya da mekânla birlikte uyduralım — sence defterin bir sonraki sayfasında ne çıksın?`
    );
  }

  if (
    lower.includes('hayal') ||
    lower.includes('gelecek') ||
    lower.includes('büyüyünce') ||
    lower.includes('hedefim')
  ) {
    return (
      `Hayallerden konuşmayı çok severim! Gelecekte kendini nasıl bir ortamda, ne üretirken ya da neleri keşfederken hayal ediyorsun? ` +
      `Henüz netleşmemiş olsa bile aklına gelen ilk merakını paylaşman harika bir başlangıç olur.`
    );
  }

  if (
    lower.includes('müzik') ||
    lower.includes('şarkı') ||
    lower.includes('film') ||
    lower.includes('dizi') ||
    lower.includes('oyun') ||
    lower.includes('kitap') ||
    lower.includes('hobi') ||
    lower.includes('spor') ||
    lower.includes('basketbol') ||
    lower.includes('futbol') ||
    lower.includes('resim')
  ) {
    return (
      `Harika bir konu! Şu sıralar en çok hangi şarkıyı, filmi, kitabı ya da aktiviteyi seviyorsun ve seni içinde en çok ne çekiyor? ` +
      `İnsanların sevdiği şeyler, onları nasıl dinlendirdiğini de çok güzel anlatır.`
    );
  }

  if (
    lower.includes('ders konuş') ||
    lower.includes('planla') ||
    lower.includes('hedef') ||
    lower.includes('ders çalış') ||
    lower.includes('matematik') ||
    lower.includes('türkçe') ||
    lower.includes('fizik') ||
    lower.includes('kimya') ||
    lower.includes('biyoloji') ||
    lower.includes('tarih') ||
    lower.includes('coğrafya') ||
    lower.includes('felsefe') ||
    lower.includes('edebiyat') ||
    lower.includes('deneme') ||
    lower.includes('sınav') ||
    lower.includes('netler') ||
    lower.includes('netim') ||
    lower.includes('soru çöz') ||
    lower.includes('konu eksi') ||
    lower.includes('ödev')
  ) {
    if (nextTask) {
      return (
        `Ders tarafına geçelim! Şu an önünde "${nextTask.title}" (${nextTask.subject} · ${nextTask.duration_minutes} dk) görevi görünüyor${latestExam ? ` ve son denemen ${latestExam.total_net} net` : ''}. ` +
        `Önce eksik konularını kısa bir 25 dakikalık Odak Odası oturumuyla parçalara bölüp üzerine yanlış analizi eklemek en hızlı toparlanma yoludur.`
      );
    }
    return (
      `Ders konuşmaya hazırım${latestExam ? ` (son denemen ${latestExam.total_net} net görünüyor)` : ''}. ` +
      `Bugün hangi konuyu netleştirmek istersin? Odak Odası'ndan 25 dakikalık bir blok açıp adım adım ilerleyebiliriz.`
    );
  }

  if (lower.includes('çalışmak istemiyorum') || lower.includes('isteksiz') || lower.includes('üşen')) {
    return (
      `Ders çalışmak istemediğin günlerin olması çok insani; kendini hemen suçlama. Belki önce biraz nefes almak ya da gününün nasıl geçtiğini konuşmak daha iyi gelir. ` +
      `Hazır olduğunda ${nextTask ? `"${nextTask.title}" görevine sadece 10 dakika göz atmak` : 'sevdiğin kısa bir konudan başlamak'} bile yeterli olur.`
    );
  }

  if (lower.includes('stres') || lower.includes('kaygı') || lower.includes('heyecan')) {
    return (
      `Stresli hissetmen çok anlaşılır; bunu tek başına taşımak zorunda değilsin. ` +
      `Önce omuzlarını gevşetip 4 saniye nefes al, 6 saniye yavaşça ver. Seni şu an en çok ne geriyor — sınav mı yoksa gün içindeki başka bir konu mu? İstersen güvendiğin bir aile büyüğünle veya okul rehber öğretmeninle de paylaş.`
    );
  }

  if (lower.includes('anlamadım') || lower.includes('zorlan') || lower.includes('yapamıyorum')) {
    return (
      `Bir şeyi ilk seferde anlamamak ya da zorlanmak tamamen normal. Takıldığın yer bir ders konusuysa tek cümleyle yaz, adım adım sadeleştirelim; günlük hayattan bir durumsa da birlikte sakinçe bakalım.`
    );
  }

  return (
    `Buradayım ${student.full_name}, dinliyorum! Ben yapay zekâ karakter arkadaşın ${heroName}. ` +
    `İster bugün yaşadığın bir olayı, hobilerini, arkadaşlarını ve hayallerini anlat; ister derslerden konuşalım — seçtiğin yerden sohbete devam edebiliriz.`
  );
}

export function buildCleanCompanionHistory(
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  currentPrompt: string
): Array<{ role: 'user' | 'assistant'; text: string }> {
  const cleanPrompt = currentPrompt.trim();
  const normalized: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  for (const item of history.slice(-18)) {
    const text = String(item?.text || '').trim();
    if (!text) continue;
    const role: 'user' | 'assistant' = item.role === 'assistant' ? 'assistant' : 'user';
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      if (prev.text !== text) {
        prev.text = `${prev.text}\n${text}`;
      }
    } else {
      normalized.push({ role, text });
    }
  }
  while (normalized.length > 0 && normalized[0].role !== 'user') {
    normalized.shift();
  }
  if (
    normalized.length > 0 &&
    normalized[normalized.length - 1].role === 'user' &&
    normalized[normalized.length - 1].text === cleanPrompt
  ) {
    normalized.pop();
  }
  while (normalized.length > 0 && normalized[normalized.length - 1].role === 'user') {
    normalized.pop();
  }
  return normalized.slice(-14);
}

export async function sendHeroCompanionChat(params: {
  userId: string;
  planKey: string;
  planDailyLimit: number | null;
  heroName: string;
  privacyPrivate: boolean;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
}): Promise<HeroCompanionChatResult> {
  const safetyPre = evaluateCompanionSafety(params.prompt);
  if (!safetyPre.safe && safetyPre.safeReply) {
    return {
      ok: true,
      reply: safetyPre.safeReply,
      mode: 'safety_guardrail',
      safetyTriggered: true,
      safetyCategory: safetyPre.category,
    };
  }

  const cleanHistory = buildCleanCompanionHistory(params.history, params.prompt);

  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/student/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      companionMode: true,
      userId: params.userId,
      planKey: params.planKey,
      planDailyLimit: params.planDailyLimit ?? 25,
      heroName: params.heroName,
      privacyPrivate: params.privacyPrivate,
      prompt: params.prompt,
      history: cleanHistory,
      studentContext: buildStudentContextPayload(
        params.student,
        params.tasks,
        params.exams,
        params.studyLogs
      ),
    }),
  });

  if (res.status === 429 || res.data?.code === 'QUOTA_EXCEEDED') {
    return {
      ok: false,
      reply: '',
      mode: 'error',
      quotaExceeded: true,
      usedQuota: typeof res.data?.usedQuota === 'number' ? res.data.usedQuota : undefined,
      dailyLimit: typeof res.data?.dailyLimit === 'number' ? res.data.dailyLimit : undefined,
      error: res.data?.error || 'Günlük AI sohbet kullanım hakkın doldu. Paketleri inceleyebilirsin.',
      notice: res.data?.error || 'Günlük AI sohbet kullanım hakkın doldu. Paketleri inceleyebilirsin.',
    };
  }

  if (res.ok && res.data?.mode === 'safety_guardrail' && res.data?.reply) {
    return {
      ok: true,
      reply: String(res.data.reply),
      mode: 'safety_guardrail',
      safetyTriggered: true,
      safetyCategory: res.data.safetyCategory,
    };
  }

  if (res.ok && res.data?.ok && res.data.mode === 'gemini' && res.data.reply) {
    const checked = sanitizeCompanionOutput(String(res.data.reply));
    return {
      ok: true,
      reply: checked.reply,
      model: typeof res.data?.model === 'string' ? res.data.model : undefined,
      mode: checked.overridden ? 'safety_guardrail' : 'gemini',
      safetyTriggered: checked.overridden,
      usedQuota: typeof res.data?.usedQuota === 'number' ? res.data.usedQuota : undefined,
      dailyLimit: typeof res.data?.dailyLimit === 'number' ? res.data.dailyLimit : undefined,
    };
  }

  const errorMessage =
    res.data?.error ||
    (res.status === 0
      ? 'Sunucu veya internet bağlantısı kurulamadığı için yanıt alınamadı.'
      : 'Canlı yapay zekâ sohbet servisi şu anda yanıt veremedi. Lütfen tekrar dene.');

  return {
    ok: false,
    reply: '',
    mode: 'error',
    error: errorMessage,
    retryable: true,
    usedQuota: typeof res.data?.usedQuota === 'number' ? res.data.usedQuota : undefined,
    dailyLimit: typeof res.data?.dailyLimit === 'number' ? res.data.dailyLimit : undefined,
  };
}

export function generateRuleBasedAcademicAnalysis(params: {
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  deficits: UnifiedDeficitItem[];
}): CoachAcademicAnalysisReport {
  const { student, tasks, exams, studyLogs, deficits } = params;
  const sortedExams = [...exams].sort((a, b) => b.date.localeCompare(a.date));
  const latestExam = sortedExams[0] || null;
  const prevExam = sortedExams[1] || null;
  const netDelta =
    latestExam && prevExam ? Number((latestExam.total_net - prevExam.total_net).toFixed(2)) : null;

  const activeTasks = tasks.filter((t) => t.status !== 'İptal edildi');
  const completedTasks = activeTasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  );
  const taskCompletionPct =
    activeTasks.length > 0 ? Math.round((completedTasks.length / activeTasks.length) * 100) : null;

  const approvedLogsCount = studyLogs.filter((l) => l.review_status === 'Onaylandı').length;
  const topDeficits = [...deficits].sort((a, b) => b.severity - a.severity).slice(0, 3);

  const situationSummary = [
    `${student.full_name} (${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)})`,
    latestExam
      ? `son denemede ${latestExam.total_net} net (${netDelta !== null ? `${netDelta >= 0 ? '+' : ''}${netDelta} fark` : 'ilk kayıt'})`
      : 'henüz deneme kaydı bulunmuyor',
    taskCompletionPct !== null
      ? `görev tamamlama oranı %${taskCompletionPct} (${completedTasks.length}/${activeTasks.length})`
      : 'aktif görev geçmişi sınırlı',
    `onaylı çalışma kaydı: ${approvedLogsCount}.`,
  ].join(' · ');

  const kuzgunInsight =
    topDeficits.length > 0
      ? `Kuzgun Analizi önceliği ${topDeficits.map((d) => `${d.subject} (${d.topic})`).join(', ')} alanlarına veriyor. Önce kök nedeni (${topDeficits[0]?.rootCause || 'Kavrama eksiği'}) kapatıp ardından süre baskılı soru pratiğine geçmek net ivmesini korur.`
      : studyLogs.length === 0 && exams.length === 0
      ? 'Henüz yeterli çalışma ve deneme verisi birikmediği için ilk hafta dengeli tanılama ve günlük rutin bloklarıyla başlatılmalıdır.'
      : 'Mevcut veriler düzenli tempo gösteriyor; aralıklı tekrar ve branş denemesi dengesini koruyarak istikrarlı artış hedeflenebilir.';

  const catalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
  const growthAreas =
    topDeficits.length > 0
      ? topDeficits.map((d) => ({
          area: `${d.subject} — ${d.topic}`,
          rootCause: d.rootCause || 'Kavrama eksiği',
          actionHint:
            d.rootCause === 'Hız eksiği'
              ? 'Süre tutarak 20–25 soruluk hız seti uygula.'
              : d.rootCause === 'Dikkat hatası'
              ? 'Çözüm sonrası yanlış analizi ve kontrol listesi oluştur.'
              : 'Kısa konu özeti sonrası kademeli soru çözümüne geç.',
        }))
      : catalog.slice(0, 3).map((c) => ({
          area: `${c.name} — Temel Kazanım Pekiştirme`,
          rootCause: 'Tekrar ihtiyacı',
          actionHint: 'Haftalık programda düzenli soru + tekrar bloğu planla.',
        }));

  const missingSignals: string[] = [];
  if (exams.length < 2) missingSignals.push('trend analizi için en az 2 deneme kaydı henüz yok');
  if (studyLogs.length < 3) missingSignals.push('çalışma süre/verim örneklemi az');
  if (deficits.length === 0) missingSignals.push('manuel eksik girişi henüz eklenmemiş');

  const assumptionsAndUncertainty =
    missingSignals.length > 0
      ? `Belirsizlik notu: ${missingSignals.join('; ')}. Değerlendirme yalnızca sistemde kayıtlı mevcut verilere dayanır.`
      : 'Değerlendirme sistemde kayıtlı deneme, çalışma kaydı, görev geçmişi ve tanımlı eksik kalemlerinden türetilmiştir.';

  const riskLevel: CoachAcademicAnalysisReport['riskLevel'] =
    (taskCompletionPct !== null && taskCompletionPct < 45) ||
    (netDelta !== null && netDelta < -3) ||
    topDeficits.filter((d) => d.severity >= 4).length >= 2
      ? 'yüksek'
      : taskCompletionPct !== null && taskCompletionPct >= 75 && (netDelta === null || netDelta >= 0)
      ? 'düşük'
      : 'orta';

  return {
    situationSummary,
    kuzgunInsight,
    top3GrowthAreas: growthAreas.slice(0, 3),
    assumptionsAndUncertainty,
    riskLevel,
    generatedByAi: false,
    generatedAt: new Date().toISOString(),
  };
}

export async function analyzeCoachStudentWithAi(params: {
  userId: string;
  planDailyLimit: number | null;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  deficits: UnifiedDeficitItem[];
}): Promise<{ report: CoachAcademicAnalysisReport; mode: AiEngineMode; notice?: string }> {
  const localReport = generateRuleBasedAcademicAnalysis(params);

  const res = await fetchJsonSafeWithTimeout<any>('/api/ai/coach/academic-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: params.userId,
      planDailyLimit: params.planDailyLimit ?? 300,
      studentContext: buildStudentContextPayload(
        params.student,
        params.tasks,
        params.exams,
        params.studyLogs
      ),
      deficits: params.deficits.slice(0, 20),
    }),
  });

  if (res.ok && res.data?.ok && res.data.mode === 'gemini' && res.data.analysis) {
    const a = res.data.analysis;
    const rawAreas = Array.isArray(a.top3GrowthAreas) ? a.top3GrowthAreas : [];
    const safeRisk: CoachAcademicAnalysisReport['riskLevel'] =
      a.riskLevel === 'yüksek' || a.riskLevel === 'düşük' ? a.riskLevel : 'orta';
    return {
      mode: 'gemini',
      report: {
        situationSummary: String(a.situationSummary || localReport.situationSummary),
        kuzgunInsight: String(a.kuzgunInsight || localReport.kuzgunInsight),
        top3GrowthAreas:
          rawAreas.length > 0
            ? rawAreas.slice(0, 3).map((g: any) => ({
                area: String(g?.area || 'Genel Gelişim Alanı'),
                rootCause: String(g?.rootCause || 'Kavrama eksiği'),
                actionHint: String(g?.actionHint || 'Odaklı pratik planla'),
              }))
            : localReport.top3GrowthAreas,
        assumptionsAndUncertainty: String(
          a.assumptionsAndUncertainty || localReport.assumptionsAndUncertainty
        ),
        riskLevel: safeRisk,
        generatedByAi: true,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  return {
    mode: 'rule_based',
    report: localReport,
    notice: resolveNoticeFromResponse(res.data),
  };
}

export async function replanSingleDaySchedule(params: {
  userId: string;
  planDailyLimit: number | null;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  wizardParams: WeeklyPlanWizardParams;
  currentDraftItems: DraftWeeklyPlanItem[];
  targetDayIndex: number;
}): Promise<{
  ok: boolean;
  items: DraftWeeklyPlanItem[];
  mode: AiEngineMode;
  notice?: string;
}> {
  const { currentDraftItems, targetDayIndex } = params;
  const fullResult = await generateCoachWeeklyPlanWithAi({
    ...params,
    wizardParams: {
      ...params.wizardParams,
      restDays: (params.wizardParams.restDays || []).filter((d) => d !== targetDayIndex % 7),
    },
  });

  if (!fullResult.ok) {
    return {
      ok: false,
      items: currentDraftItems,
      mode: fullResult.mode,
      notice: fullResult.notice,
    };
  }

  const replacementForDay = fullResult.items.filter((i) => i.dayIndex === targetDayIndex);
  const fallbackDayBlocks =
    replacementForDay.length > 0
      ? replacementForDay
      : fullResult.items.slice(0, 2).map((i, idx) => ({
          ...i,
          id: `replan-${targetDayIndex}-${idx}-${Date.now().toString(36)}`,
          dayIndex: targetDayIndex,
          dueDate: addDaysIso(params.wizardParams.startDate, targetDayIndex),
          dayLabel: getTurkishDayLabel(
            addDaysIso(params.wizardParams.startDate, targetDayIndex),
            targetDayIndex
          ),
        }));

  const merged = [
    ...currentDraftItems.filter((i) => i.dayIndex !== targetDayIndex),
    ...fallbackDayBlocks,
  ].sort((a, b) => a.dayIndex - b.dayIndex);

  return {
    ok: true,
    items: merged,
    mode: fullResult.mode,
    notice: fullResult.notice,
  };
}

