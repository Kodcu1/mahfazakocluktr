export type DenemeExamTrack = 'LGS' | 'YKS_TYT' | 'KPSS';

export type ExamPublicationStatus =
  | 'DRAFT'
  | 'READY'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'PAUSED'
  | 'CLOSED'
  | 'ARCHIVED';

export type ExamDeliveryMode = 'ONLINE' | 'OMR' | 'MIXED';

export type AdministrativeScholarshipStatus =
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'WAITLISTED'
  | 'DECLINED'
  | 'CONTACTED';

export type OmrSheetStatus =
  | 'UPLOADED'
  | 'QUEUED'
  | 'PROCESSING'
  | 'NEEDS_REVIEW'
  | 'VERIFIED'
  | 'SCORED'
  | 'FAILED';

export type OmrMarkStatus = 'FILLED' | 'BLANK' | 'MULTI_MARK' | 'LOW_CONFIDENCE';

export interface ExamTrackSubjectSpec {
  name: string;
  count: number;
  subtopics?: Array<{ name: string; count: number }>;
}

export interface ExamTrackConfig {
  track: DenemeExamTrack;
  label: string;
  shortLabel: string;
  questionCount: number;
  durationMinutes: number;
  optionCount: 4 | 5;
  wrongPenaltyDivisor: 3 | 4;
  subjects: ExamTrackSubjectSpec[];
}

export interface ScholarshipTierRule {
  track: DenemeExamTrack | '';
  min_net: number;
  label: string;
}

export interface ScholarshipExamSession {
  id: string;
  exam_id: string;
  session_date: string;
  session_time: string;
  total_capacity: number;
  reserved_count: number;
  confirmed_count: number;
  remaining_seats: number;
  available_tracks: DenemeExamTrack[];
  track_quotas?: Partial<Record<DenemeExamTrack, number>>;
  active: boolean;
  registration_open: boolean;
}

export interface ScholarshipExamRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  active: boolean;
  publication_status: ExamPublicationStatus;
  scheduled_publish_at?: string | null;
  allow_early_test_mode: boolean;
  delivery_mode: ExamDeliveryMode;
  exam_tracks: Record<DenemeExamTrack, ExamTrackConfig>;
  scoring_rules: Record<DenemeExamTrack, { wrongPenaltyDivisor: 3 | 4 }>;
  scholarship_tiers: ScholarshipTierRule[];
  whatsapp_number: string;
  sessions: ScholarshipExamSession[];
  created_at?: string;
}

export interface QuestionOptionItem {
  option_label: 'A' | 'B' | 'C' | 'D' | 'E';
  option_text: string;
  option_asset_path?: string | null;
  option_signed_url?: string | null;
  display_order: number;
}

export interface QuestionAssetMetadata {
  image_path?: string | null;
  image_signed_url?: string | null;
  image_alt?: string | null;
  diagram_caption?: string | null;
  table_markdown?: string | null;
}

/**
 * Candidate-facing question payload — strictly omits correct_option and explanation.
 */
export interface CandidateQuestionItem {
  id: string;
  question_order: number;
  exam_track: DenemeExamTrack;
  subject: string;
  topic: string;
  question_text: string;
  asset_metadata?: QuestionAssetMetadata;
  options: QuestionOptionItem[];
}

/**
 * Super-Admin-only question editor payload including private answer key.
 */
export interface AdminQuestionItem extends CandidateQuestionItem {
  exam_id: string;
  question_version_id: string;
  learning_outcome: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  active: boolean;
  correct_option: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation: string;
}

export interface ExamEntryTicket {
  registration_id: string;
  exam_id: string;
  exam_title: string;
  session_id: string;
  session_date: string;
  session_time: string;
  exam_code: string;
  access_pin: string;
  full_name: string;
  parent_phone?: string;
  exam_track: DenemeExamTrack;
  grade_level: string;
  city: string;
  delivery_mode: 'ONLINE' | 'OMR';
  remaining_seats: number;
  whatsapp_number: string;
}

export interface CandidateAttemptMeta {
  attempt_id: string;
  registration_id: string;
  exam_id: string;
  exam_title: string;
  exam_code: string;
  full_name: string;
  exam_track: DenemeExamTrack;
  started_at: string;
  deadline_at: string;
  server_now: string;
  tab_switch_count: number;
  is_test: boolean;
  whatsapp_number: string;
}

export interface SavedAnswerEntry {
  question_id: string;
  selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  is_flagged: boolean;
}

export interface BranchResultItem {
  subject: string;
  total_questions: number;
  correct_count: number;
  incorrect_count: number;
  blank_count: number;
  net: number;
}

export interface TopicResultItem {
  subject: string;
  topic: string;
  total_questions: number;
  correct_count: number;
  incorrect_count: number;
  blank_count: number;
  accuracy_pct: number;
}

export interface QuestionReviewItem {
  question_id: string;
  question_order: number;
  subject: string;
  topic: string;
  selected_option: string | null;
  correct_option: string;
  outcome: 'CORRECT' | 'INCORRECT' | 'BLANK';
  explanation: string;
}

export interface ExamResultSummary {
  result_id: string;
  exam_title: string;
  exam_code: string;
  full_name: string;
  exam_track: DenemeExamTrack;
  grade_level: string;
  city: string;
  source: 'ONLINE' | 'OMR';
  correct_count: number;
  incorrect_count: number;
  blank_count: number;
  total_net: number;
  branch_results: BranchResultItem[];
  topic_results: TopicResultItem[];
  question_review: QuestionReviewItem[];
  scholarship_candidate_tier: string;
  administrative_status: AdministrativeScholarshipStatus;
  finalized_at: string;
  whatsapp_number: string;
}

export interface AdminCandidateRow {
  registration_id: string;
  exam_id: string;
  session_id: string;
  session_date: string;
  session_time: string;
  exam_code: string;
  full_name: string;
  phone_normalized: string;
  parent_phone: string | null;
  exam_track: DenemeExamTrack;
  grade_level: string;
  school_name: string | null;
  city: string;
  registration_status: string;
  exam_delivery_mode: 'ONLINE' | 'OMR';
  is_test: boolean;
  created_at: string;
  attempt_status: string | null;
  attempt_source: 'ONLINE' | 'OMR' | null;
  tab_switch_count: number;
  result_id: string | null;
  total_net: number | null;
  correct_count: number | null;
  incorrect_count: number | null;
  blank_count: number | null;
  scholarship_candidate_tier: string | null;
  administrative_status: AdministrativeScholarshipStatus | null;
  result_payload?: ExamResultSummary | null;
}

export interface OmrRecognizedRow {
  question_order: number;
  detected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  final_option: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  confidence: number;
  mark_status: OmrMarkStatus;
  bubble_intensities: Record<string, number>;
  reviewed: boolean;
}

export interface OmrScannedSheetRecord {
  id: string;
  batch_id?: string | null;
  exam_id: string;
  registration_id?: string | null;
  exam_track: DenemeExamTrack;
  sheet_uid: string;
  file_hash: string;
  file_name: string;
  storage_path?: string | null;
  preview_data_url?: string | null;
  qr_payload?: Record<string, unknown>;
  status: OmrSheetStatus;
  confidence_score: number;
  flagged_questions: number[];
  error_message?: string | null;
  answers: OmrRecognizedRow[];
  created_at?: string;
}

export const DEFAULT_EXAM_TRACK_CONFIGS: Record<DenemeExamTrack, ExamTrackConfig> = {
  LGS: {
    track: 'LGS',
    label: 'LGS (8. Sınıf)',
    shortLabel: 'LGS',
    questionCount: 90,
    durationMinutes: 155,
    optionCount: 4,
    wrongPenaltyDivisor: 3,
    subjects: [
      { name: 'Türkçe', count: 20 },
      { name: 'T.C. İnkılap Tarihi ve Atatürkçülük', count: 10 },
      { name: 'Din Kültürü ve Ahlak Bilgisi', count: 10 },
      { name: 'İngilizce', count: 10 },
      { name: 'Matematik', count: 20 },
      { name: 'Fen Bilimleri', count: 20 },
    ],
  },
  YKS_TYT: {
    track: 'YKS_TYT',
    label: 'YKS-TYT',
    shortLabel: 'YKS-TYT',
    questionCount: 120,
    durationMinutes: 165,
    optionCount: 5,
    wrongPenaltyDivisor: 4,
    subjects: [
      { name: 'Türkçe', count: 40 },
      { name: 'Sosyal Bilimler', count: 20 },
      { name: 'Temel Matematik', count: 40 },
      { name: 'Fen Bilimleri', count: 20 },
    ],
  },
  KPSS: {
    track: 'KPSS',
    label: 'KPSS Genel Yetenek & Kültür',
    shortLabel: 'KPSS',
    questionCount: 120,
    durationMinutes: 130,
    optionCount: 5,
    wrongPenaltyDivisor: 4,
    subjects: [
      { name: 'Türkçe', count: 30 },
      { name: 'Matematik', count: 30 },
      { name: 'Tarih', count: 27 },
      { name: 'Coğrafya', count: 18 },
      { name: 'Vatandaşlık', count: 9 },
      { name: 'Güncel Bilgiler', count: 6 },
    ],
  },
};

export const DEFAULT_SCHOLARSHIP_TIERS: ScholarshipTierRule[] = [
  { track: 'LGS', min_net: 72, label: '%50 Başarı Bursu Adayı' },
  { track: 'LGS', min_net: 58, label: '%30 Başarı Bursu Adayı' },
  { track: 'LGS', min_net: 45, label: '%15 Teşvik Bursu Adayı' },
  { track: 'YKS_TYT', min_net: 90, label: '%50 Başarı Bursu Adayı' },
  { track: 'YKS_TYT', min_net: 72, label: '%30 Başarı Bursu Adayı' },
  { track: 'YKS_TYT', min_net: 54, label: '%15 Teşvik Bursu Adayı' },
  { track: 'KPSS', min_net: 90, label: '%50 Başarı Bursu Adayı' },
  { track: 'KPSS', min_net: 72, label: '%30 Başarı Bursu Adayı' },
  { track: 'KPSS', min_net: 54, label: '%15 Teşvik Bursu Adayı' },
];

export const EXAM_PUBLICATION_STATUS_LABELS: Record<ExamPublicationStatus, string> = {
  DRAFT: 'Taslak',
  READY: 'Hazır',
  SCHEDULED: 'Planlandı',
  PUBLISHED: 'Yayında',
  PAUSED: 'Duraklatıldı',
  CLOSED: 'Kapatıldı',
  ARCHIVED: 'Arşivlendi',
};

export const ADMIN_SCHOLARSHIP_STATUS_LABELS: Record<AdministrativeScholarshipStatus, string> = {
  PENDING_REVIEW: 'İnceleme Bekliyor',
  APPROVED: 'Burs Onaylandı',
  WAITLISTED: 'Yedek Liste',
  DECLINED: 'Onaylanmadı',
  CONTACTED: 'Adayla Görüşüldü',
};

export const DENEME_SINAVI_PUBLIC_PATHS = [
  '/deneme-sinavi',
  '/deneme-sinavi-giris',
  '/deneme-sinavi-sonuc',
  '/bursluluk',
] as const;

export type DenemePortalTab = 'basvuru' | 'sinava-gir' | 'sonuc';

export function isDenemeSinaviRoutePath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return (DENEME_SINAVI_PUBLIC_PATHS as readonly string[]).includes(clean);
}

export function resolveInitialDenemePortalTab(pathname: string): DenemePortalTab {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/deneme-sinavi-giris') return 'sinava-gir';
  if (clean === '/deneme-sinavi-sonuc') return 'sonuc';
  return 'basvuru';
}

export const DEFAULT_ALLOW_EARLY_TEST_MODE = false;
export const SESSION_EARLY_ENTRY_MINUTES = 15;

export function normalizeTurkishPhone(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('90') && digits.length === 12) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return digits.slice(1);
  return digits;
}

export function validateMandatoryParentPhone(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeTurkishPhone(raw);
  if (normalized.length < 10) {
    return {
      valid: false,
      normalized,
      error:
        'Veli Cep Telefonu (Anne / Baba) zorunludur. Lütfen en az 10 haneli geçerli bir cep telefonu numarası giriniz.',
    };
  }
  return { valid: true, normalized };
}

export interface SessionEntryWindowStatus {
  isLocked: boolean;
  sessionStartMs: number;
  opensAtMs: number;
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  opensAtTimeLabel: string;
  formattedCountdown: string;
}

/**
 * Computes whether a candidate is locked out prior to (session_date + session_time - 15 minutes)
 * in Turkey time (Europe/Istanbul, UTC+03:00).
 * Always enforces strict lock when allowEarlyTestMode is false (the default).
 */
export function computeSessionEntryWindow(params: {
  sessionDate: string;
  sessionTime: string;
  allowEarlyTestMode?: boolean;
  nowMs?: number;
}): SessionEntryWindowStatus {
  const allowEarly = params.allowEarlyTestMode ?? DEFAULT_ALLOW_EARLY_TEST_MODE;
  const cleanTime = String(params.sessionTime || '00:00').trim().slice(0, 5);
  const isoStart = `${params.sessionDate}T${cleanTime}:00+03:00`;
  const sessionStartMs = Date.parse(isoStart);
  const nowMs = typeof params.nowMs === 'number' ? params.nowMs : Date.now();

  if (Number.isNaN(sessionStartMs)) {
    return {
      isLocked: false,
      sessionStartMs: nowMs,
      opensAtMs: nowMs,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      opensAtTimeLabel: cleanTime,
      formattedCountdown: '0 dk',
    };
  }

  const opensAtMs = sessionStartMs - SESSION_EARLY_ENTRY_MINUTES * 60 * 1000;
  const remainingMs = Math.max(0, opensAtMs - nowMs);
  const isLocked = !allowEarly && remainingMs > 0;

  const totalSec = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  // Format opens-at clock in Turkey time (UTC+3)
  const trDate = new Date(opensAtMs + 3 * 60 * 60 * 1000);
  const opensAtTimeLabel = `${String(trDate.getUTCHours()).padStart(2, '0')}:${String(
    trDate.getUTCMinutes()
  ).padStart(2, '0')}`;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} gün`);
  if (hours > 0 || days > 0) parts.push(`${hours} saat`);
  parts.push(`${minutes} dakika`);
  if (days === 0 && hours === 0) parts.push(`${seconds} saniye`);

  return {
    isLocked,
    sessionStartMs,
    opensAtMs,
    remainingMs,
    days,
    hours,
    minutes,
    seconds,
    opensAtTimeLabel,
    formattedCountdown: parts.join(' '),
  };
}

export function maskPhoneNumber(phone: string): string {
  const clean = normalizeTurkishPhone(phone);
  if (clean.length < 7) return clean;
  return `${clean.slice(0, 3)} *** ${clean.slice(-4)}`;
}

export function formatExamTrackLabel(track: DenemeExamTrack): string {
  return DEFAULT_EXAM_TRACK_CONFIGS[track]?.label || track;
}

export function buildExamWhatsAppEvaluationHref(params: {
  whatsappNumber?: string;
  fullName: string;
  examTrack: DenemeExamTrack;
  totalNet: number;
  scholarshipTier: string;
  examCode?: string;
}): string {
  const phone = String(params.whatsappNumber || '905539879931').replace(/[^0-9]/g, '') || '905539879931';
  const text = `Merhaba Mahfaza Koçluk, deneme sınavımı tamamladım ve 15 dk ücretsiz değerlendirme randevusu almak istiyorum.\nAd Soyad: ${params.fullName}\nSınav Türü: ${formatExamTrackLabel(params.examTrack)}\nToplam Net: ${params.totalNet.toFixed(2)}\nÖn Değerlendirme: ${params.scholarshipTier}${params.examCode ? `\nSınav Kodu: ${params.examCode}` : ''}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function buildCandidateWhatsAppHref(params: {
  targetPhone: string;
  recipientRole: 'student' | 'parent';
  fullName: string;
  examTrack: DenemeExamTrack;
  examCode: string;
  sessionDate?: string;
  sessionTime?: string;
  totalNet?: number | null;
  scholarshipTier?: string | null;
}): string {
  const clean = normalizeTurkishPhone(params.targetPhone);
  const international = clean.startsWith('90') ? clean : `90${clean}`;
  const greeting =
    params.recipientRole === 'parent'
      ? `Merhaba, Mahfaza.co Akademik Koçluk ekibinden öğrenciniz ${params.fullName} için ulaşıyoruz.`
      : `Merhaba ${params.fullName}, Mahfaza.co Akademik Koçluk ekibinden ulaşıyoruz.`;
  const body =
    params.totalNet !== null && params.totalNet !== undefined
      ? `${formatExamTrackLabel(params.examTrack)} Deneme Sınavı (Kod: ${params.examCode}) 360° sonuç raporu hazırlandı. Toplam Net: ${Number(params.totalNet).toFixed(2)}${params.scholarshipTier ? ` · Ön Değerlendirme: ${params.scholarshipTier}` : ''}. Ücretsiz 15 dk değerlendirme görüşmesi için size uygun saati paylaşabilirsiniz.`
      : `${formatExamTrackLabel(params.examTrack)} Deneme Sınavı kaydınız onaylandı (Sınav Kodu: ${params.examCode}${params.sessionDate ? ` · Seans: ${params.sessionDate} ${params.sessionTime || ''}` : ''}). Sınav girişiniz seans başlangıcından 15 dakika önce açılacaktır.`;
  return `https://wa.me/${international}?text=${encodeURIComponent(`${greeting}\n${body}`)}`;
}

export interface ScoringQuestionInput {
  question_id: string;
  question_order: number;
  subject: string;
  topic: string;
  correct_option: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation?: string;
}

export interface AuthoritativeScoreOutput {
  correct_count: number;
  incorrect_count: number;
  blank_count: number;
  total_net: number;
  branch_results: BranchResultItem[];
  topic_results: TopicResultItem[];
  question_review: QuestionReviewItem[];
  scholarship_candidate_tier: string;
}

/**
 * Pure authoritative scoring engine with exact 1:1 parity to PostgreSQL `_finalize_scholarship_exam_scoring`.
 * LGS: Net = Correct - (Wrong / 3)
 * YKS-TYT & KPSS: Net = Correct - (Wrong / 4)
 */
export function scoreExamAnswers(params: {
  examTrack: DenemeExamTrack;
  questions: ScoringQuestionInput[];
  answersByQuestionId: Record<string, string | null | undefined>;
  wrongPenaltyDivisor?: number;
  scholarshipTiers?: ScholarshipTierRule[];
}): AuthoritativeScoreOutput {
  const divisor =
    params.wrongPenaltyDivisor ||
    DEFAULT_EXAM_TRACK_CONFIGS[params.examTrack]?.wrongPenaltyDivisor ||
    4;
  const tiers = params.scholarshipTiers || DEFAULT_SCHOLARSHIP_TIERS;

  let correctCount = 0;
  let incorrectCount = 0;
  let blankCount = 0;

  const branchMap = new Map<
    string,
    { total: number; correct: number; incorrect: number; blank: number }
  >();
  const topicMap = new Map<
    string,
    { subject: string; topic: string; total: number; correct: number; incorrect: number; blank: number }
  >();
  const questionReview: QuestionReviewItem[] = [];

  const sortedQuestions = [...params.questions].sort((a, b) => a.question_order - b.question_order);

  for (const q of sortedQuestions) {
    const rawAns = params.answersByQuestionId[q.question_id];
    const selected =
      typeof rawAns === 'string' && ['A', 'B', 'C', 'D', 'E'].includes(rawAns.trim().toUpperCase())
        ? rawAns.trim().toUpperCase()
        : null;
    const correctOpt = q.correct_option.toUpperCase();

    let outcome: 'CORRECT' | 'INCORRECT' | 'BLANK';
    if (!selected) {
      outcome = 'BLANK';
      blankCount += 1;
    } else if (selected === correctOpt) {
      outcome = 'CORRECT';
      correctCount += 1;
    } else {
      outcome = 'INCORRECT';
      incorrectCount += 1;
    }

    const bPrev = branchMap.get(q.subject) || { total: 0, correct: 0, incorrect: 0, blank: 0 };
    bPrev.total += 1;
    if (outcome === 'CORRECT') bPrev.correct += 1;
    else if (outcome === 'INCORRECT') bPrev.incorrect += 1;
    else bPrev.blank += 1;
    branchMap.set(q.subject, bPrev);

    const topicName = (q.topic || '').trim() || 'Genel';
    const tKey = `${q.subject}::${topicName}`;
    const tPrev = topicMap.get(tKey) || {
      subject: q.subject,
      topic: topicName,
      total: 0,
      correct: 0,
      incorrect: 0,
      blank: 0,
    };
    tPrev.total += 1;
    if (outcome === 'CORRECT') tPrev.correct += 1;
    else if (outcome === 'INCORRECT') tPrev.incorrect += 1;
    else tPrev.blank += 1;
    topicMap.set(tKey, tPrev);

    questionReview.push({
      question_id: q.question_id,
      question_order: q.question_order,
      subject: q.subject,
      topic: topicName,
      selected_option: selected,
      correct_option: correctOpt,
      outcome,
      explanation: q.explanation || '',
    });
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const totalNet = round2(correctCount - incorrectCount / divisor);

  const branchResults: BranchResultItem[] = Array.from(branchMap.entries()).map(([subject, b]) => ({
    subject,
    total_questions: b.total,
    correct_count: b.correct,
    incorrect_count: b.incorrect,
    blank_count: b.blank,
    net: round2(b.correct - b.incorrect / divisor),
  }));

  const topicResults: TopicResultItem[] = Array.from(topicMap.values()).map((t) => ({
    subject: t.subject,
    topic: t.topic,
    total_questions: t.total,
    correct_count: t.correct,
    incorrect_count: t.incorrect,
    blank_count: t.blank,
    accuracy_pct: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
  }));

  const matchingTiers = tiers
    .filter((t) => !t.track || t.track === params.examTrack)
    .sort((a, b) => b.min_net - a.min_net);

  let tierLabel = 'Değerlendirme Adayı';
  for (const rule of matchingTiers) {
    if (totalNet >= rule.min_net) {
      tierLabel = rule.label;
      break;
    }
  }

  return {
    correct_count: correctCount,
    incorrect_count: incorrectCount,
    blank_count: blankCount,
    total_net: totalNet,
    branch_results: branchResults,
    topic_results: topicResults,
    question_review: questionReview,
    scholarship_candidate_tier: tierLabel,
  };
}

// ============================================================================
// ATOMIC JSON BULK IMPORTER VALIDATOR (110-QUESTION BUNDLE READY)
// ============================================================================
export interface ExamJsonQuestionInput {
  exam_track: DenemeExamTrack;
  subject: string;
  topic?: string;
  learning_outcome?: string;
  question_order: number;
  question_text: string;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
  asset_metadata?: QuestionAssetMetadata;
  options: Array<{
    option_label: 'A' | 'B' | 'C' | 'D' | 'E';
    option_text: string;
    option_asset_path?: string | null;
  }>;
  correct_option: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation?: string;
}

export interface ExamJsonImportPayload {
  bundle_name?: string;
  version_note?: string;
  questions: ExamJsonQuestionInput[];
}

export interface ExamJsonImportValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  totalQuestions: number;
  countsByTrack: Record<DenemeExamTrack, number>;
  subjectsByTrack: Record<DenemeExamTrack, Record<string, number>>;
  referencedAssetPaths: string[];
  normalizedQuestions: ExamJsonQuestionInput[];
}

export function validateExamJsonImport(
  rawText: string,
  options: { requireFull330Bundle?: boolean } = {}
): ExamJsonImportValidationReport {
  const countsByTrack: Record<DenemeExamTrack, number> = { LGS: 0, YKS_TYT: 0, KPSS: 0 };
  const subjectsByTrack: Record<DenemeExamTrack, Record<string, number>> = {
    LGS: {},
    YKS_TYT: {},
    KPSS: {},
  };
  const errors: string[] = [];
  const warnings: string[] = [];
  const referencedAssetPaths: string[] = [];
  const normalizedQuestions: ExamJsonQuestionInput[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      valid: false,
      errors: [
        `Geçersiz JSON formatı: ${err instanceof Error ? err.message : 'Ayrıştırılamadı.'}`,
      ],
      warnings,
      totalQuestions: 0,
      countsByTrack,
      subjectsByTrack,
      referencedAssetPaths,
      normalizedQuestions,
    };
  }

  const rawQuestions: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as ExamJsonImportPayload).questions)
    ? (parsed as ExamJsonImportPayload).questions
    : [];

  if (rawQuestions.length === 0) {
    errors.push('JSON dosyasında "questions" dizisi boş veya eksik.');
    return {
      valid: false,
      errors,
      warnings,
      totalQuestions: 0,
      countsByTrack,
      subjectsByTrack,
      referencedAssetPaths,
      normalizedQuestions,
    };
  }

  const seenTrackOrders = new Set<string>();

  rawQuestions.forEach((item, idx) => {
    const label = `Soru #${idx + 1}`;
    if (!item || typeof item !== 'object') {
      errors.push(`${label}: geçersiz soru nesnesi.`);
      return;
    }
    const q = item as Record<string, unknown>;
    const track = String(q.exam_track || '').trim().toUpperCase() as DenemeExamTrack;
    if (!['LGS', 'YKS_TYT', 'KPSS'].includes(track)) {
      errors.push(
        `${label}: geçersiz exam_track ("${String(q.exam_track || '')}"). LGS, YKS_TYT veya KPSS olmalı.`
      );
      return;
    }

    const order = Number(q.question_order);
    if (!Number.isInteger(order) || order <= 0) {
      errors.push(`${label} (${track}): geçersiz question_order.`);
      return;
    }

    const dupKey = `${track}:${order}`;
    if (seenTrackOrders.has(dupKey)) {
      errors.push(`${label} (${track} #${order}): mükerrer soru sırası tespit edildi.`);
    }
    seenTrackOrders.add(dupKey);

    const subject = String(q.subject || '').trim();
    if (!subject) {
      errors.push(`${label} (${track} #${order}): subject (branş) alanı boş olamaz.`);
    }

    const text = String(q.question_text || '').trim();
    const assetMeta = (q.asset_metadata && typeof q.asset_metadata === 'object'
      ? q.asset_metadata
      : {}) as QuestionAssetMetadata;

    if (!text && !assetMeta.image_path) {
      errors.push(
        `${label} (${track} #${order}): soru metni veya soru görseli (asset_metadata.image_path) zorunludur.`
      );
    }

    if (assetMeta.image_path) {
      const pathStr = String(assetMeta.image_path).trim();
      if (/^(javascript:|data:text\/html)/i.test(pathStr) || pathStr.includes('..')) {
        errors.push(`${label} (${track} #${order}): güvensiz görsel yolu reddedildi.`);
      } else {
        referencedAssetPaths.push(pathStr);
      }
    }

    const expectedOptions = DEFAULT_EXAM_TRACK_CONFIGS[track].optionCount;
    const allowedLabels: Array<'A' | 'B' | 'C' | 'D' | 'E'> =
      expectedOptions === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

    const opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length !== expectedOptions) {
      errors.push(
        `${label} (${track} #${order}): ${expectedOptions} şık beklenirken ${opts.length} şık bulundu.`
      );
    }

    const seenOptLabels = new Set<string>();
    const normalizedOpts: ExamJsonQuestionInput['options'] = [];
    for (let optIdx = 0; optIdx < opts.length; optIdx += 1) {
      const rawOpt = opts[optIdx];

      // Support plain string array format: ["A metni", "B metni", ...]
      if (typeof rawOpt === 'string') {
        const optLabel = allowedLabels[optIdx];
        if (!optLabel) {
          errors.push(`${label} (${track} #${order}): fazla şık tespit edildi.`);
          continue;
        }
        const cleanedText = rawOpt
          .trim()
          .replace(new RegExp(`^${optLabel}\\s*[).:\\-]\\s*`, 'i'), '')
          .trim();
        if (!cleanedText) {
          errors.push(`${label} (${track} #${order} ${optLabel}): şık metni boş olamaz.`);
        }
        seenOptLabels.add(optLabel);
        normalizedOpts.push({
          option_label: optLabel,
          option_text: cleanedText,
          option_asset_path: null,
        });
        continue;
      }

      if (!rawOpt || typeof rawOpt !== 'object') {
        errors.push(`${label} (${track} #${order}): geçersiz şık formatı.`);
        continue;
      }

      const o = rawOpt as Record<string, unknown>;
      const rawLabel = o.option_label ?? o.label ?? allowedLabels[optIdx] ?? '';
      const optLabel = String(rawLabel).trim().toUpperCase() as 'A' | 'B' | 'C' | 'D' | 'E';
      if (!allowedLabels.includes(optLabel)) {
        errors.push(`${label} (${track} #${order}): geçersiz şık etiketi "${optLabel}".`);
        continue;
      }
      if (seenOptLabels.has(optLabel)) {
        errors.push(`${label} (${track} #${order}): mükerrer şık etiketi "${optLabel}".`);
      }
      seenOptLabels.add(optLabel);
      const optText = String(o.option_text ?? o.text ?? '').trim();
      const optAsset = o.option_asset_path ? String(o.option_asset_path).trim() : null;
      if (!optText && !optAsset) {
        errors.push(
          `${label} (${track} #${order} ${optLabel}): şık metni veya görseli zorunludur.`
        );
      }
      if (optAsset) {
        if (optAsset.includes('..') || /^(javascript:)/i.test(optAsset)) {
          errors.push(`${label} (${track} #${order} ${optLabel}): güvensiz şık görsel yolu.`);
        } else {
          referencedAssetPaths.push(optAsset);
        }
      }
      normalizedOpts.push({
        option_label: optLabel,
        option_text: optText,
        option_asset_path: optAsset,
      });
    }

    const correctOpt = String(q.correct_option || '').trim().toUpperCase() as
      | 'A'
      | 'B'
      | 'C'
      | 'D'
      | 'E';
    if (!allowedLabels.includes(correctOpt)) {
      errors.push(
        `${label} (${track} #${order}): correct_option ("${correctOpt}") ${allowedLabels.join('/')} aralığında olmalı.`
      );
    }

    const diffRaw = String(q.difficulty || 'MEDIUM').trim().toUpperCase();
    const difficulty: 'EASY' | 'MEDIUM' | 'HARD' =
      diffRaw === 'EASY' || diffRaw === 'HARD' ? diffRaw : 'MEDIUM';

    countsByTrack[track] += 1;
    subjectsByTrack[track][subject] = (subjectsByTrack[track][subject] || 0) + 1;

    normalizedQuestions.push({
      exam_track: track,
      subject,
      topic: String(q.topic || '').trim(),
      learning_outcome: String(q.learning_outcome || '').trim(),
      question_order: order,
      question_text: text,
      difficulty,
      asset_metadata: assetMeta,
      options: normalizedOpts,
      correct_option: correctOpt,
      explanation: String(q.explanation || '').trim(),
    });
  });

  if (options.requireFull330Bundle) {
    (['LGS', 'YKS_TYT', 'KPSS'] as DenemeExamTrack[]).forEach((track) => {
      const spec = DEFAULT_EXAM_TRACK_CONFIGS[track];
      if (countsByTrack[track] !== spec.questionCount) {
        errors.push(
          `${track} için tam ${spec.questionCount} soru bekleniyor, dosyada ${countsByTrack[track]} soru var.`
        );
      }
      for (const subj of spec.subjects) {
        const found = subjectsByTrack[track][subj.name] || 0;
        if (found !== subj.count) {
          warnings.push(
            `${track} / ${subj.name}: önerilen ${subj.count} soru yerine ${found} soru içeriyor.`
          );
        }
      }
    });
  } else {
    (['LGS', 'YKS_TYT', 'KPSS'] as DenemeExamTrack[]).forEach((track) => {
      const spec = DEFAULT_EXAM_TRACK_CONFIGS[track];
      if (countsByTrack[track] > 0 && countsByTrack[track] !== spec.questionCount) {
        warnings.push(
          `${track} alanında ${countsByTrack[track]} soru bulundu (MEB/ÖSYM tam sınav standardı: ${spec.questionCount} soru).`
        );
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    totalQuestions: normalizedQuestions.length,
    countsByTrack,
    subjectsByTrack,
    referencedAssetPaths: Array.from(new Set(referencedAssetPaths)),
    normalizedQuestions,
  };
}

export function buildExamJsonImportTemplate(): ExamJsonImportPayload {
  return {
    bundle_name: 'mahfaza_bursluluk_2027_meb_osym_330_soru',
    version_note: 'LGS 90 + YKS-TYT 120 + KPSS 120 MEB/ÖSYM Müfredat Şablonu',
    questions: [
      {
        exam_track: 'LGS',
        subject: 'Türkçe',
        topic: 'Paragrafta Ana Düşünce',
        learning_outcome: 'Metnin ana fikrini belirler.',
        question_order: 1,
        question_text: 'Örnek LGS Türkçe soru metni...',
        difficulty: 'MEDIUM',
        asset_metadata: { image_path: null, image_alt: null },
        options: [
          { option_label: 'A', option_text: 'A seçeneği' },
          { option_label: 'B', option_text: 'B seçeneği' },
          { option_label: 'C', option_text: 'C seçeneği' },
          { option_label: 'D', option_text: 'D seçeneği' },
        ],
        correct_option: 'B',
        explanation: 'Doğru yanıt açıklaması.',
      },
      {
        exam_track: 'YKS_TYT',
        subject: 'Temel Matematik',
        topic: 'Fonksiyonlar',
        learning_outcome: 'Doğrusal fonksiyon değerini hesaplar.',
        question_order: 1,
        question_text: 'Örnek YKS-TYT Temel Matematik soru metni...',
        difficulty: 'MEDIUM',
        asset_metadata: { image_path: null, image_alt: null },
        options: [
          { option_label: 'A', option_text: 'A seçeneği' },
          { option_label: 'B', option_text: 'B seçeneği' },
          { option_label: 'C', option_text: 'C seçeneği' },
          { option_label: 'D', option_text: 'D seçeneği' },
          { option_label: 'E', option_text: 'E seçeneği' },
        ],
        correct_option: 'C',
        explanation: 'Doğru yanıt açıklaması.',
      },
      {
        exam_track: 'KPSS',
        subject: 'Tarih',
        topic: 'Millî Mücadele Dönemi',
        learning_outcome: 'Millî Mücadele dönemini kavrar.',
        question_order: 1,
        question_text: 'Örnek KPSS Tarih soru metni...',
        difficulty: 'EASY',
        asset_metadata: { image_path: null, image_alt: null },
        options: [
          { option_label: 'A', option_text: 'A seçeneği' },
          { option_label: 'B', option_text: 'B seçeneği' },
          { option_label: 'C', option_text: 'C seçeneği' },
          { option_label: 'D', option_text: 'D seçeneği' },
          { option_label: 'E', option_text: 'E seçeneği' },
        ],
        correct_option: 'A',
        explanation: 'Doğru yanıt açıklaması.',
      },
    ],
  };
}
