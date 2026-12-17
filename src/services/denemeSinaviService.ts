import { supabase } from '../lib/supabase';
import {
  AdminCandidateRow,
  AdministrativeScholarshipStatus,
  AdminQuestionItem,
  CandidateAttemptMeta,
  CandidateQuestionItem,
  DEFAULT_ALLOW_EARLY_TEST_MODE,
  DEFAULT_EXAM_TRACK_CONFIGS,
  DEFAULT_SCHOLARSHIP_TIERS,
  DenemeExamTrack,
  ExamDeliveryMode,
  ExamEntryTicket,
  ExamJsonQuestionInput,
  ExamPublicationStatus,
  ExamResultSummary,
  normalizeTurkishPhone,
  validateMandatoryParentPhone,
  OmrRecognizedRow,
  OmrScannedSheetRecord,
  SavedAnswerEntry,
  ScholarshipExamRecord,
  ScholarshipExamSession,
  ScholarshipTierRule,
} from '../config/denemeSinaviConfig';
import { analyzeOmrImageData, OmrAnalysisResult } from './omrGeometry';
import type { OmrWorkerRequest, OmrWorkerResponse } from './omrWorker';

const EXAM_ASSETS_BUCKET = 'exam-assets';
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_ASSET_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export function isSchemaMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code || '');
  const msg = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    code === '42883' ||
    code === '42P01' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    msg.includes('could not find the function') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

// ============================================================================
// 1. PRIVATE EXAM-ASSETS SIGNED URL RESOLVER
// ============================================================================
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function resolveExamAssetSignedUrl(
  storagePath: string | null | undefined,
  expiresInSeconds = 3600
): Promise<string | null> {
  if (!storagePath || !storagePath.trim()) return null;
  const clean = storagePath.trim();
  if (/^https?:\/\//i.test(clean) || /^data:image\//i.test(clean)) {
    return clean;
  }

  const cached = signedUrlCache.get(clean);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  try {
    const { data, error } = await supabase.storage
      .from(EXAM_ASSETS_BUCKET)
      .createSignedUrl(clean, expiresInSeconds);
    if (error || !data?.signedUrl) return null;
    signedUrlCache.set(clean, {
      url: data.signedUrl,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    });
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function hydrateCandidateQuestionAssets(
  questions: CandidateQuestionItem[]
): Promise<CandidateQuestionItem[]> {
  return Promise.all(
    questions.map(async (q) => {
      const nextMeta = q.asset_metadata ? { ...q.asset_metadata } : undefined;
      if (nextMeta?.image_path && !nextMeta.image_signed_url) {
        nextMeta.image_signed_url = await resolveExamAssetSignedUrl(nextMeta.image_path);
      }
      const nextOptions = await Promise.all(
        (q.options || []).map(async (opt) => {
          if (opt.option_asset_path && !opt.option_signed_url) {
            return {
              ...opt,
              option_signed_url: await resolveExamAssetSignedUrl(opt.option_asset_path),
            };
          }
          return opt;
        })
      );
      return {
        ...q,
        asset_metadata: nextMeta,
        options: nextOptions,
      };
    })
  );
}

// ============================================================================
// 2. OFFLINE-FIRST SYNC QUEUE (IndexedDB + localStorage fallback)
// ============================================================================
export interface LocalExamDraft {
  attemptId: string;
  examCode: string;
  answers: Record<string, { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }>;
  tabSwitchCount: number;
  dirtyQuestionIds: string[];
  updatedAt: string;
}

const IDB_NAME = 'mahfaza_deneme_sync_db';
const IDB_STORE = 'exam_drafts';
const LS_PREFIX = 'mahfaza_deneme_draft_v1_';

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'attemptId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalExamDraft(draft: LocalExamDraft): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${LS_PREFIX}${draft.attemptId}`, JSON.stringify(draft));
    }
  } catch {
    // Ignore storage quota errors
  }

  const db = await openDraftDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadLocalExamDraft(attemptId: string): Promise<LocalExamDraft | null> {
  const db = await openDraftDb();
  if (db) {
    const idbResult = await new Promise<LocalExamDraft | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(attemptId);
        req.onsuccess = () => resolve((req.result as LocalExamDraft) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbResult) return idbResult;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${LS_PREFIX}${attemptId}`);
      if (raw) return JSON.parse(raw) as LocalExamDraft;
    }
  } catch {
    // Ignore malformed draft
  }
  return null;
}

export async function clearLocalExamDraft(attemptId: string): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`${LS_PREFIX}${attemptId}`);
    }
  } catch {
    // Ignore
  }
  const db = await openDraftDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(attemptId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ============================================================================
// 3. PUBLIC CANDIDATE RPC WRAPPERS (NETLIFY + SUPABASE DIRECT)
// ============================================================================
export async function fetchPublicExamConfiguration(): Promise<{
  ok: boolean;
  schemaReady: boolean;
  exams: ScholarshipExamRecord[];
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('get_public_exam_configuration');
    if (error) {
      if (isSchemaMissingError(error)) {
        return {
          ok: false,
          schemaReady: false,
          exams: [],
          error:
            'Deneme Sınavı veritabanı tabloları henüz kurulmadı. Yönetici panelinden SQL kurulum dosyasının çalıştırılması gerekir.',
        };
      }
      return { ok: false, schemaReady: true, exams: [], error: error.message };
    }
    const payload = data as { ok?: boolean; exams?: ScholarshipExamRecord[]; error?: string };
    return {
      ok: Boolean(payload?.ok),
      schemaReady: true,
      exams: Array.isArray(payload?.exams) ? payload.exams : [],
      error: payload?.error,
    };
  } catch (err) {
    return {
      ok: false,
      schemaReady: true,
      exams: [],
      error: err instanceof Error ? err.message : 'Sınav bilgileri yüklenemedi.',
    };
  }
}

export async function reserveExamSessionSeat(params: {
  examId: string;
  sessionId: string;
  fullName: string;
  phone: string;
  parentPhone: string;
  examTrack: DenemeExamTrack;
  gradeLevel: string;
  schoolName?: string;
  city: string;
  deliveryMode?: 'ONLINE' | 'OMR';
}): Promise<{ ok: boolean; ticket?: ExamEntryTicket; error?: string }> {
  const parentValidation = validateMandatoryParentPhone(params.parentPhone);
  if (!parentValidation.valid) {
    return { ok: false, error: parentValidation.error };
  }

  try {
    const { data, error } = await supabase.rpc('reserve_exam_session_seat', {
      p_exam_id: params.examId,
      p_session_id: params.sessionId,
      p_full_name: params.fullName.trim(),
      p_phone: normalizeTurkishPhone(params.phone),
      p_parent_phone: parentValidation.normalized,
      p_exam_track: params.examTrack,
      p_grade_level: params.gradeLevel.trim(),
      p_school_name: (params.schoolName || '').trim(),
      p_city: params.city.trim(),
      p_delivery_mode: params.deliveryMode || 'ONLINE',
    });

    if (error) {
      return {
        ok: false,
        error: isSchemaMissingError(error)
          ? 'Deneme Sınavı veritabanı henüz aktif değil.'
          : error.message,
      };
    }

    const payload = data as { ok?: boolean; ticket?: ExamEntryTicket; error?: string };
    if (!payload?.ok || !payload.ticket) {
      return { ok: false, error: payload?.error || 'Kayıt oluşturulamadı.' };
    }
    return {
      ok: true,
      ticket: {
        ...payload.ticket,
        parent_phone: payload.ticket.parent_phone || parentValidation.normalized,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Başvuru sırasında bağlantı hatası oluştu.',
    };
  }
}

export async function lookupScholarshipExamStatus(
  identifier: string,
  accessPin: string
): Promise<{
  ok: boolean;
  registration?: Record<string, unknown>;
  attempt?: Record<string, unknown> | null;
  has_result?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('lookup_scholarship_exam_status', {
      p_identifier: identifier.trim(),
      p_access_pin: accessPin.trim(),
    });
    if (error) return { ok: false, error: error.message };
    const payload = data as {
      ok?: boolean;
      registration?: Record<string, unknown>;
      attempt?: Record<string, unknown> | null;
      has_result?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(payload?.ok),
      registration: payload?.registration,
      attempt: payload?.attempt,
      has_result: payload?.has_result,
      error: payload?.error,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Kayıt sorgulanamadı.',
    };
  }
}

export async function startScholarshipExamAttempt(
  identifier: string,
  accessPin: string
): Promise<{
  ok: boolean;
  already_submitted?: boolean;
  session_locked?: boolean;
  session_date?: string;
  session_time?: string;
  entry_opens_at?: string;
  server_now?: string;
  exam_title?: string;
  full_name?: string;
  exam_code?: string;
  attempt?: CandidateAttemptMeta;
  questions?: CandidateQuestionItem[];
  saved_answers?: Record<
    string,
    { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }
  >;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('start_scholarship_exam_attempt', {
      p_identifier: identifier.trim(),
      p_access_pin: accessPin.trim(),
    });
    if (error) {
      return {
        ok: false,
        error: isSchemaMissingError(error)
          ? 'Sınav veritabanı henüz kurulmamış.'
          : error.message,
      };
    }

    const payload = data as {
      ok?: boolean;
      already_submitted?: boolean;
      session_locked?: boolean;
      session_date?: string;
      session_time?: string;
      entry_opens_at?: string;
      server_now?: string;
      exam_title?: string;
      full_name?: string;
      exam_code?: string;
      attempt?: CandidateAttemptMeta;
      questions?: CandidateQuestionItem[];
      saved_answers?: Record<
        string,
        { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }
      >;
      error?: string;
    };

    if (!payload?.ok || !payload.attempt) {
      return {
        ok: false,
        already_submitted: payload?.already_submitted,
        session_locked: payload?.session_locked,
        session_date: payload?.session_date,
        session_time: payload?.session_time,
        entry_opens_at: payload?.entry_opens_at,
        server_now: payload?.server_now,
        exam_title: payload?.exam_title,
        full_name: payload?.full_name,
        exam_code: payload?.exam_code,
        error: payload?.error || 'Sınav başlatılamadı.',
      };
    }

    const hydratedQuestions = await hydrateCandidateQuestionAssets(payload.questions || []);
    return {
      ok: true,
      attempt: payload.attempt,
      questions: hydratedQuestions,
      saved_answers: payload.saved_answers || {},
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sınav başlatılırken bağlantı hatası oluştu.',
    };
  }
}

export async function saveScholarshipExamProgress(
  examCode: string,
  accessPin: string,
  answers: SavedAnswerEntry[],
  tabSwitchCount: number
): Promise<{ ok: boolean; saved_at?: string; already_submitted?: boolean; expired?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('save_scholarship_exam_progress', {
      p_exam_code: examCode.trim(),
      p_access_pin: accessPin.trim(),
      p_answers: answers,
      p_tab_switch_count: tabSwitchCount,
    });
    if (error) return { ok: false, error: error.message };
    const payload = data as {
      ok?: boolean;
      saved_at?: string;
      already_submitted?: boolean;
      expired?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(payload?.ok),
      saved_at: payload?.saved_at,
      already_submitted: payload?.already_submitted,
      expired: payload?.expired,
      error: payload?.error,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Bağlantı hatası.',
    };
  }
}

export async function saveProgressWithRetry(
  examCode: string,
  accessPin: string,
  answers: SavedAnswerEntry[],
  tabSwitchCount: number,
  maxAttempts = 3
): Promise<{ ok: boolean; saved_at?: string; already_submitted?: boolean; expired?: boolean; error?: string }> {
  let lastResult: { ok: boolean; saved_at?: string; already_submitted?: boolean; expired?: boolean; error?: string } =
    { ok: false, error: 'Kaydedilemedi.' };

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    lastResult = await saveScholarshipExamProgress(examCode, accessPin, answers, tabSwitchCount);
    if (lastResult.ok || lastResult.already_submitted || lastResult.expired) {
      return lastResult;
    }
    const backoffMs = Math.min(8000, 1000 * Math.pow(2, attempt));
    await new Promise((r) => setTimeout(r, backoffMs));
  }
  return lastResult;
}

export async function submitScholarshipExamAttempt(
  examCode: string,
  accessPin: string,
  answers: SavedAnswerEntry[],
  tabSwitchCount: number
): Promise<{ ok: boolean; result?: ExamResultSummary; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('submit_scholarship_exam_attempt', {
      p_exam_code: examCode.trim(),
      p_access_pin: accessPin.trim(),
      p_answers: answers,
      p_tab_switch_count: tabSwitchCount,
    });
    if (error) return { ok: false, error: error.message };
    const payload = data as { ok?: boolean; result?: ExamResultSummary; error?: string };
    if (!payload?.ok || !payload.result) {
      return { ok: false, error: payload?.error || 'Sınav teslim edilemedi.' };
    }
    return { ok: true, result: payload.result };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sınav teslimi sırasında bağlantı hatası oluştu.',
    };
  }
}

export async function getPrivateExamResult(
  examCodeOrPhone: string,
  accessPin: string
): Promise<{ ok: boolean; result?: ExamResultSummary; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('get_private_exam_result', {
      p_exam_code: examCodeOrPhone.trim(),
      p_access_pin: accessPin.trim(),
    });
    if (error) return { ok: false, error: error.message };
    const payload = data as { ok?: boolean; result?: ExamResultSummary; error?: string };
    if (!payload?.ok || !payload.result) {
      return { ok: false, error: payload?.error || 'Sonuç bulunamadı.' };
    }
    return { ok: true, result: payload.result };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sonuç sorgulanırken hata oluştu.',
    };
  }
}

// ============================================================================
// 4. SUPER ADMIN DASHBOARD LOADER & CRUD
// ============================================================================
export interface QuestionVersionRecord {
  id: string;
  exam_id: string;
  version_number: number;
  version_status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  notes: string;
  published_at?: string | null;
  created_at: string;
}

export interface ExamAuditLogRecord {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  reason: string;
  created_at: string;
}

export interface AdminExamDashboardBundle {
  ok: boolean;
  schemaReady: boolean;
  exams: ScholarshipExamRecord[];
  versions: QuestionVersionRecord[];
  questions: AdminQuestionItem[];
  candidates: AdminCandidateRow[];
  omrSheets: OmrScannedSheetRecord[];
  auditLogs: ExamAuditLogRecord[];
  error?: string;
}

export async function loadAdminExamDashboardData(): Promise<AdminExamDashboardBundle> {
  try {
    const [
      examsRes,
      sessionsRes,
      versionsRes,
      questionsRes,
      optionsRes,
      keysRes,
      regsRes,
      attemptsRes,
      resultsRes,
      sheetsRes,
      sheetAnswersRes,
      auditRes,
    ] = await Promise.all([
      supabase.from('scholarship_exams').select('*').order('created_at', { ascending: false }),
      supabase
        .from('scholarship_exam_sessions')
        .select('*')
        .order('session_date', { ascending: true })
        .order('session_time', { ascending: true }),
      supabase
        .from('scholarship_exam_question_versions')
        .select('*')
        .order('version_number', { ascending: false }),
      supabase
        .from('scholarship_exam_questions')
        .select('*')
        .order('exam_track', { ascending: true })
        .order('question_order', { ascending: true }),
      supabase
        .from('scholarship_exam_question_options')
        .select('*')
        .order('display_order', { ascending: true }),
      supabase.from('scholarship_exam_answer_keys').select('*'),
      supabase
        .from('scholarship_exam_registrations')
        .select(
          'id, exam_id, session_id, exam_code, full_name, phone_normalized, parent_phone, exam_track, grade_level, school_name, city, registration_status, exam_delivery_mode, is_test, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase.from('scholarship_exam_attempts').select('*'),
      supabase.from('scholarship_exam_results').select('*'),
      supabase
        .from('omr_scanned_sheets')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(120),
      supabase
        .from('omr_recognized_answers')
        .select('*')
        .order('question_order', { ascending: true }),
      supabase
        .from('scholarship_exam_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

    if (examsRes.error && isSchemaMissingError(examsRes.error)) {
      return {
        ok: false,
        schemaReady: false,
        exams: [],
        versions: [],
        questions: [],
        candidates: [],
        omrSheets: [],
        auditLogs: [],
        error: 'Deneme Sınavı veritabanı migration dosyası henüz uygulanmamış.',
      };
    }

    if (examsRes.error) {
      return {
        ok: false,
        schemaReady: true,
        exams: [],
        versions: [],
        questions: [],
        candidates: [],
        omrSheets: [],
        auditLogs: [],
        error: examsRes.error.message,
      };
    }

    const sessionsByExam = new Map<string, ScholarshipExamSession[]>();
    const sessionById = new Map<string, ScholarshipExamSession>();
    for (const s of sessionsRes.data || []) {
      const normalized: ScholarshipExamSession = {
        id: s.id,
        exam_id: s.exam_id,
        session_date: s.session_date,
        session_time: String(s.session_time || '').slice(0, 5),
        total_capacity: Number(s.total_capacity || 100),
        reserved_count: Number(s.reserved_count || 0),
        confirmed_count: Number(s.confirmed_count || 0),
        remaining_seats: Math.max(0, Number(s.total_capacity || 100) - Number(s.reserved_count || 0)),
        available_tracks: Array.isArray(s.available_tracks)
          ? s.available_tracks
          : ['LGS', 'YKS_TYT', 'KPSS'],
        track_quotas: s.track_quotas || {},
        active: Boolean(s.active),
        registration_open: Boolean(s.registration_open),
      };
      sessionById.set(normalized.id, normalized);
      const list = sessionsByExam.get(normalized.exam_id) || [];
      list.push(normalized);
      sessionsByExam.set(normalized.exam_id, list);
    }

    const examById = new Map<string, ScholarshipExamRecord>();
    const exams: ScholarshipExamRecord[] = (examsRes.data || []).map((e) => {
      const rec: ScholarshipExamRecord = {
        id: e.id,
        slug: e.slug,
        title: e.title,
        description: e.description || '',
        active: Boolean(e.active),
        publication_status: (e.publication_status || 'DRAFT') as ExamPublicationStatus,
        scheduled_publish_at: e.scheduled_publish_at || null,
        allow_early_test_mode: Boolean(e.allow_early_test_mode),
        delivery_mode: (e.delivery_mode || 'MIXED') as ExamDeliveryMode,
        exam_tracks: e.exam_tracks || DEFAULT_EXAM_TRACK_CONFIGS,
        scoring_rules: e.scoring_rules || {
          LGS: { wrongPenaltyDivisor: 3 },
          YKS_TYT: { wrongPenaltyDivisor: 4 },
          KPSS: { wrongPenaltyDivisor: 4 },
        },
        scholarship_tiers: Array.isArray(e.scholarship_tiers)
          ? e.scholarship_tiers
          : DEFAULT_SCHOLARSHIP_TIERS,
        whatsapp_number: e.whatsapp_number || '905539879931',
        sessions: sessionsByExam.get(e.id) || [],
        created_at: e.created_at,
      };
      examById.set(rec.id, rec);
      return rec;
    });

    const optionsByQ = new Map<string, AdminQuestionItem['options']>();
    for (const o of optionsRes.data || []) {
      const list = optionsByQ.get(o.question_id) || [];
      list.push({
        option_label: o.option_label,
        option_text: o.option_text || '',
        option_asset_path: o.option_asset_path || null,
        display_order: Number(o.display_order || 1),
      });
      optionsByQ.set(o.question_id, list);
    }

    const keyByQ = new Map<string, { correct_option: 'A' | 'B' | 'C' | 'D' | 'E'; explanation: string }>();
    for (const k of keysRes.data || []) {
      keyByQ.set(k.question_id, {
        correct_option: k.correct_option,
        explanation: k.explanation || '',
      });
    }

    const questions: AdminQuestionItem[] = (questionsRes.data || []).map((q) => {
      const key = keyByQ.get(q.id);
      return {
        id: q.id,
        exam_id: q.exam_id,
        question_version_id: q.question_version_id,
        exam_track: q.exam_track as DenemeExamTrack,
        subject: q.subject,
        topic: q.topic || '',
        learning_outcome: q.learning_outcome || '',
        question_order: Number(q.question_order),
        question_text: q.question_text || '',
        difficulty: (q.difficulty || 'MEDIUM') as 'EASY' | 'MEDIUM' | 'HARD',
        active: Boolean(q.active),
        asset_metadata: q.asset_metadata || {},
        options: optionsByQ.get(q.id) || [],
        correct_option: key?.correct_option || 'A',
        explanation: key?.explanation || '',
      };
    });

    const attemptByReg = new Map<string, Record<string, unknown>>();
    for (const a of attemptsRes.data || []) {
      attemptByReg.set(a.registration_id, a);
    }
    const resultByReg = new Map<string, Record<string, unknown>>();
    for (const r of resultsRes.data || []) {
      resultByReg.set(r.registration_id, r);
    }

    const candidates: AdminCandidateRow[] = (regsRes.data || []).map((r) => {
      const sess = sessionById.get(r.session_id);
      const exam = examById.get(r.exam_id);
      const att = attemptByReg.get(r.id);
      const res = resultByReg.get(r.id);
      const resultPayload: ExamResultSummary | null = res
        ? {
            result_id: String(res.id),
            exam_title: exam?.title || 'Mahfaza Deneme Sınavı',
            exam_code: r.exam_code,
            full_name: r.full_name,
            exam_track: r.exam_track as DenemeExamTrack,
            grade_level: r.grade_level || '',
            city: r.city || '',
            source: (res.source || 'ONLINE') as 'ONLINE' | 'OMR',
            correct_count: Number(res.correct_count || 0),
            incorrect_count: Number(res.incorrect_count || 0),
            blank_count: Number(res.blank_count || 0),
            total_net: Number(res.total_net || 0),
            branch_results: Array.isArray(res.branch_results) ? res.branch_results : [],
            topic_results: Array.isArray(res.topic_results) ? res.topic_results : [],
            question_review: Array.isArray(res.question_review) ? res.question_review : [],
            scholarship_candidate_tier: String(res.scholarship_candidate_tier || 'Değerlendirme Adayı'),
            administrative_status: (res.administrative_status ||
              'PENDING_REVIEW') as AdministrativeScholarshipStatus,
            finalized_at: String(res.finalized_at || new Date().toISOString()),
            whatsapp_number: exam?.whatsapp_number || '905539879931',
          }
        : null;

      return {
        registration_id: r.id,
        exam_id: r.exam_id,
        session_id: r.session_id,
        session_date: sess?.session_date || '',
        session_time: sess?.session_time || '',
        exam_code: r.exam_code,
        full_name: r.full_name,
        phone_normalized: r.phone_normalized,
        parent_phone: r.parent_phone || null,
        exam_track: r.exam_track as DenemeExamTrack,
        grade_level: r.grade_level || '',
        school_name: r.school_name || null,
        city: r.city || '',
        registration_status: r.registration_status,
        exam_delivery_mode: (r.exam_delivery_mode || 'ONLINE') as 'ONLINE' | 'OMR',
        is_test: Boolean(r.is_test),
        created_at: r.created_at,
        attempt_status: att ? String(att.attempt_status) : null,
        attempt_source: att ? ((att.source as 'ONLINE' | 'OMR') || 'ONLINE') : null,
        tab_switch_count: att ? Number(att.tab_switch_count || 0) : 0,
        result_id: res ? String(res.id) : null,
        total_net: res ? Number(res.total_net) : null,
        correct_count: res ? Number(res.correct_count) : null,
        incorrect_count: res ? Number(res.incorrect_count) : null,
        blank_count: res ? Number(res.blank_count) : null,
        scholarship_candidate_tier: res ? String(res.scholarship_candidate_tier) : null,
        administrative_status: res
          ? ((res.administrative_status || 'PENDING_REVIEW') as AdministrativeScholarshipStatus)
          : null,
        result_payload: resultPayload,
      };
    });

    const answersBySheet = new Map<string, OmrRecognizedRow[]>();
    for (const a of sheetAnswersRes.data || []) {
      const list = answersBySheet.get(a.sheet_id) || [];
      list.push({
        question_order: Number(a.question_order),
        detected_option: a.detected_option || null,
        final_option: a.final_option || null,
        confidence: Number(a.confidence || 0),
        mark_status: a.mark_status,
        bubble_intensities: a.bubble_intensities || {},
        reviewed: Boolean(a.reviewed),
      });
      answersBySheet.set(a.sheet_id, list);
    }

    const omrSheets: OmrScannedSheetRecord[] = (sheetsRes.data || []).map((sh) => ({
      id: sh.id,
      batch_id: sh.batch_id || null,
      exam_id: sh.exam_id,
      registration_id: sh.registration_id || null,
      exam_track: sh.exam_track as DenemeExamTrack,
      sheet_uid: sh.sheet_uid,
      file_hash: sh.file_hash,
      file_name: sh.file_name,
      storage_path: sh.storage_path || null,
      qr_payload: sh.qr_payload || {},
      status: sh.status,
      confidence_score: Number(sh.confidence_score || 0),
      flagged_questions: Array.isArray(sh.flagged_questions) ? sh.flagged_questions : [],
      error_message: sh.error_message || null,
      answers: answersBySheet.get(sh.id) || [],
      created_at: sh.created_at,
    }));

    return {
      ok: true,
      schemaReady: true,
      exams,
      versions: (versionsRes.data || []) as QuestionVersionRecord[],
      questions,
      candidates,
      omrSheets,
      auditLogs: (auditRes.data || []) as ExamAuditLogRecord[],
    };
  } catch (err) {
    return {
      ok: false,
      schemaReady: true,
      exams: [],
      versions: [],
      questions: [],
      candidates: [],
      omrSheets: [],
      auditLogs: [],
      error: err instanceof Error ? err.message : 'Yönetici verileri yüklenemedi.',
    };
  }
}

export async function saveAdminExamConfig(input: {
  id?: string;
  slug: string;
  title: string;
  description: string;
  delivery_mode: ExamDeliveryMode;
  allow_early_test_mode: boolean;
  whatsapp_number: string;
  scholarship_tiers: ScholarshipTierRule[];
  exam_tracks?: ScholarshipExamRecord['exam_tracks'];
  scoring_rules?: ScholarshipExamRecord['scoring_rules'];
}): Promise<{ ok: boolean; examId?: string; error?: string }> {
  try {
    const cleanSlug = input.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');

    if (input.id) {
      const { error } = await supabase
        .from('scholarship_exams')
        .update({
          slug: cleanSlug || `mahfaza-deneme-${Date.now()}`,
          title: input.title.trim(),
          description: input.description.trim(),
          delivery_mode: input.delivery_mode,
          allow_early_test_mode: input.allow_early_test_mode,
          whatsapp_number: input.whatsapp_number.replace(/[^0-9]/g, '') || '905539879931',
          scholarship_tiers: input.scholarship_tiers,
          ...(input.exam_tracks ? { exam_tracks: input.exam_tracks } : {}),
          ...(input.scoring_rules ? { scoring_rules: input.scoring_rules } : {}),
        })
        .eq('id', input.id);
      if (error) return { ok: false, error: error.message };
      return { ok: true, examId: input.id };
    }

    const { data, error } = await supabase
      .from('scholarship_exams')
      .insert({
        slug: cleanSlug || `mahfaza-deneme-${Date.now()}`,
        title: input.title.trim(),
        description: input.description.trim(),
        active: true,
        publication_status: 'DRAFT',
        delivery_mode: input.delivery_mode,
        allow_early_test_mode: input.allow_early_test_mode,
        whatsapp_number: input.whatsapp_number.replace(/[^0-9]/g, '') || '905539879931',
        scholarship_tiers: input.scholarship_tiers,
        exam_tracks: input.exam_tracks || DEFAULT_EXAM_TRACK_CONFIGS,
        scoring_rules: input.scoring_rules || {
          LGS: { wrongPenaltyDivisor: 3 },
          YKS_TYT: { wrongPenaltyDivisor: 4 },
          KPSS: { wrongPenaltyDivisor: 4 },
        },
      })
      .select('id')
      .single();

    if (error || !data) return { ok: false, error: error?.message || 'Sınav oluşturulamadı.' };

    // Bootstrap v1 draft question version
    await supabase.from('scholarship_exam_question_versions').insert({
      exam_id: data.id,
      version_number: 1,
      version_status: 'DRAFT',
      notes: 'İlk soru seti taslağı',
    });

    return { ok: true, examId: data.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sınav kaydedilemedi.' };
  }
}

export async function cloneAdminExam(
  sourceExam: ScholarshipExamRecord
): Promise<{ ok: boolean; examId?: string; error?: string }> {
  return saveAdminExamConfig({
    slug: `${sourceExam.slug}-kopya-${String(Date.now()).slice(-4)}`,
    title: `${sourceExam.title} (Kopya)`,
    description: sourceExam.description,
    delivery_mode: sourceExam.delivery_mode,
    allow_early_test_mode: DEFAULT_ALLOW_EARLY_TEST_MODE,
    whatsapp_number: sourceExam.whatsapp_number,
    scholarship_tiers: sourceExam.scholarship_tiers,
    exam_tracks: sourceExam.exam_tracks,
    scoring_rules: sourceExam.scoring_rules,
  });
}

export async function toggleAdminExamEarlyTestMode(
  examId: string,
  allowEarlyTestMode: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('scholarship_exams')
      .update({ allow_early_test_mode: allowEarlyTestMode })
      .eq('id', examId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erken Test Modu güncellenemedi.',
    };
  }
}

export async function saveAdminExamSession(input: {
  id?: string;
  exam_id: string;
  session_date: string;
  session_time: string;
  total_capacity: number;
  registration_open: boolean;
  available_tracks: DenemeExamTrack[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    if (input.id) {
      const { error } = await supabase
        .from('scholarship_exam_sessions')
        .update({
          session_date: input.session_date,
          session_time: input.session_time,
          total_capacity: Math.max(1, input.total_capacity),
          registration_open: input.registration_open,
          available_tracks: input.available_tracks,
        })
        .eq('id', input.id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }
    const { error } = await supabase.from('scholarship_exam_sessions').insert({
      exam_id: input.exam_id,
      session_date: input.session_date,
      session_time: input.session_time,
      total_capacity: Math.max(1, input.total_capacity),
      registration_open: input.registration_open,
      available_tracks: input.available_tracks,
      active: true,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Seans kaydedilemedi.' };
  }
}

export async function deleteAdminExamSession(sessionId: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('scholarship_exam_sessions')
    .update({ active: false, registration_open: false })
    .eq('id', sessionId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateExamPublicationStatus(
  examId: string,
  status: ExamPublicationStatus,
  reason: string
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_pause_exam', {
    p_exam_id: examId,
    p_status: status,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  const payload = data as { ok?: boolean; error?: string };
  return { ok: Boolean(payload?.ok), error: payload?.error };
}

export async function adminPublishQuestionVersion(
  examId: string,
  versionId: string,
  reason = 'Soru seti yayına alındı'
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_publish_exam_version', {
    p_exam_id: examId,
    p_version_id: versionId,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  const payload = data as { ok?: boolean; error?: string };
  return { ok: Boolean(payload?.ok), error: payload?.error };
}

export async function adminResetCandidateAttempt(
  registrationId: string,
  reason: string
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_reset_exam_attempt', {
    p_registration_id: registrationId,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  const payload = data as { ok?: boolean; error?: string };
  return { ok: Boolean(payload?.ok), error: payload?.error };
}

export async function adminRegenerateCandidatePin(
  registrationId: string,
  reason = 'Aday PIN yenileme'
): Promise<{ ok: boolean; exam_code?: string; new_pin?: string; error?: string }> {
  const { data, error } = await supabase.rpc('admin_regenerate_candidate_pin', {
    p_registration_id: registrationId,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  const payload = data as { ok?: boolean; exam_code?: string; new_pin?: string; error?: string };
  return {
    ok: Boolean(payload?.ok),
    exam_code: payload?.exam_code,
    new_pin: payload?.new_pin,
    error: payload?.error,
  };
}

export async function adminUpdateScholarshipStatus(
  resultId: string,
  status: AdministrativeScholarshipStatus,
  reason = 'Yönetici değerlendirmesi'
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_update_scholarship_status', {
    p_result_id: resultId,
    p_administrative_status: status,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  const payload = data as { ok?: boolean; error?: string };
  return { ok: Boolean(payload?.ok), error: payload?.error };
}

// ============================================================================
// 5. PRIVATE STORAGE UPLOAD & QUESTION STUDIO / ATOMIC JSON BULK IMPORTER
// ============================================================================
export async function uploadExamAssetFile(
  file: File,
  folder: 'questions' | 'options' | 'omr-scans' = 'questions'
): Promise<{ ok: boolean; storagePath?: string; signedUrl?: string | null; error?: string }> {
  if (!ALLOWED_ASSET_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Desteklenmeyen dosya türü. Yalnızca JPG, PNG, WebP veya PDF yükleyebilirsiniz.',
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Dosya boyutu 15 MB sınırını aşamaz.' };
  }

  const ext = (file.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const safeBase = file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeBase}.${ext}`;

  const { error } = await supabase.storage.from(EXAM_ASSETS_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    return { ok: false, error: error.message };
  }

  const signedUrl = await resolveExamAssetSignedUrl(path);
  return { ok: true, storagePath: path, signedUrl };
}

export async function saveSingleAdminQuestion(
  input: Omit<AdminQuestionItem, 'id'> & { id?: string }
): Promise<{ ok: boolean; questionId?: string; error?: string }> {
  try {
    let questionId = input.id;
    if (questionId) {
      const { error } = await supabase
        .from('scholarship_exam_questions')
        .update({
          exam_track: input.exam_track,
          subject: input.subject.trim(),
          topic: input.topic.trim(),
          learning_outcome: input.learning_outcome.trim(),
          question_order: input.question_order,
          question_text: input.question_text.trim(),
          difficulty: input.difficulty,
          active: input.active,
          asset_metadata: {
            image_path: input.asset_metadata?.image_path || null,
            image_alt: input.asset_metadata?.image_alt || null,
            diagram_caption: input.asset_metadata?.diagram_caption || null,
            table_markdown: input.asset_metadata?.table_markdown || null,
          },
        })
        .eq('id', questionId);
      if (error) return { ok: false, error: error.message };
    } else {
      const { data, error } = await supabase
        .from('scholarship_exam_questions')
        .insert({
          exam_id: input.exam_id,
          question_version_id: input.question_version_id,
          exam_track: input.exam_track,
          subject: input.subject.trim(),
          topic: input.topic.trim(),
          learning_outcome: input.learning_outcome.trim(),
          question_order: input.question_order,
          question_text: input.question_text.trim(),
          difficulty: input.difficulty,
          active: input.active,
          asset_metadata: {
            image_path: input.asset_metadata?.image_path || null,
            image_alt: input.asset_metadata?.image_alt || null,
            diagram_caption: input.asset_metadata?.diagram_caption || null,
            table_markdown: input.asset_metadata?.table_markdown || null,
          },
        })
        .select('id')
        .single();
      if (error || !data) return { ok: false, error: error?.message || 'Soru kaydedilemedi.' };
      questionId = data.id;
    }

    // Replace options cleanly
    await supabase.from('scholarship_exam_question_options').delete().eq('question_id', questionId);
    const optionRows = input.options.map((o, idx) => ({
      question_id: questionId,
      option_label: o.option_label,
      option_text: o.option_text.trim(),
      option_asset_path: o.option_asset_path || null,
      display_order: o.display_order || idx + 1,
    }));
    const { error: optErr } = await supabase
      .from('scholarship_exam_question_options')
      .insert(optionRows);
    if (optErr) return { ok: false, error: optErr.message };

    // Upsert private answer key
    const { error: keyErr } = await supabase
      .from('scholarship_exam_answer_keys')
      .upsert(
        {
          question_id: questionId,
          correct_option: input.correct_option,
          explanation: input.explanation.trim(),
        },
        { onConflict: 'question_id' }
      );
    if (keyErr) return { ok: false, error: keyErr.message };

    return { ok: true, questionId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Soru kaydedilemedi.' };
  }
}

function chunkArray<T>(items: T[], size = 100): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Computes minimal sequential 1..N question_order updates for remaining rows
 * sorted ascending by question_order (guaranteed collision-free under UNIQUE(version, track, order)).
 */
export function computeResequencedQuestionOrders(
  rows: Array<{ id: string; question_order: number }>
): Array<{ id: string; fromOrder: number; toOrder: number }> {
  const sorted = [...rows].sort((a, b) => a.question_order - b.question_order);
  const updates: Array<{ id: string; fromOrder: number; toOrder: number }> = [];
  sorted.forEach((row, idx) => {
    const targetOrder = idx + 1;
    if (row.question_order !== targetOrder) {
      updates.push({ id: row.id, fromOrder: row.question_order, toOrder: targetOrder });
    }
  });
  return updates;
}

export async function resequenceAdminTrackQuestions(
  versionId: string,
  examTrack: DenemeExamTrack
): Promise<{ ok: boolean; remainingCount?: number; error?: string }> {
  try {
    const { data: remaining, error: fetchErr } = await supabase
      .from('scholarship_exam_questions')
      .select('id, question_order')
      .eq('question_version_id', versionId)
      .eq('exam_track', examTrack)
      .order('question_order', { ascending: true });

    if (fetchErr) return { ok: false, error: fetchErr.message };
    const rows = (remaining || []).map((r) => ({
      id: String(r.id),
      question_order: Number(r.question_order),
    }));

    const updates = computeResequencedQuestionOrders(rows);
    for (const upd of updates) {
      const { error: updErr } = await supabase
        .from('scholarship_exam_questions')
        .update({ question_order: upd.toOrder })
        .eq('id', upd.id);
      if (updErr) return { ok: false, error: updErr.message };
    }

    return { ok: true, remainingCount: rows.length };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Soru sıralaması güncellenemedi.',
    };
  }
}

export async function deleteAdminQuestion(
  questionId: string,
  resequenceContext?: { versionId: string; examTrack: DenemeExamTrack }
): Promise<{ ok: boolean; error?: string }> {
  try {
    await supabase.from('scholarship_exam_attempt_answers').delete().eq('question_id', questionId);
    await supabase.from('scholarship_exam_answer_keys').delete().eq('question_id', questionId);
    await supabase.from('scholarship_exam_question_options').delete().eq('question_id', questionId);
    const { error } = await supabase.from('scholarship_exam_questions').delete().eq('id', questionId);
    if (error) return { ok: false, error: error.message };

    if (resequenceContext) {
      const reseq = await resequenceAdminTrackQuestions(
        resequenceContext.versionId,
        resequenceContext.examTrack
      );
      if (!reseq.ok) return { ok: false, error: reseq.error };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Soru silinemedi.' };
  }
}

export async function deleteAdminQuestionsBulk(params: {
  questionIds: string[];
  versionId: string;
  examTrack: DenemeExamTrack;
}): Promise<{ ok: boolean; deletedCount?: number; remainingCount?: number; error?: string }> {
  try {
    const uniqueIds = Array.from(new Set(params.questionIds.filter(Boolean)));
    if (uniqueIds.length === 0) return { ok: true, deletedCount: 0 };

    // 1. Clean up child records first (attempt answers, answer keys, options) safely in batches
    for (const batch of chunkArray(uniqueIds, 100)) {
      await supabase.from('scholarship_exam_attempt_answers').delete().in('question_id', batch);
      await supabase.from('scholarship_exam_answer_keys').delete().in('question_id', batch);
      await supabase.from('scholarship_exam_question_options').delete().in('question_id', batch);
    }

    // 2. Bulk delete selected questions scoped strictly to active version & exam track
    for (const batch of chunkArray(uniqueIds, 100)) {
      const { error: delErr } = await supabase
        .from('scholarship_exam_questions')
        .delete()
        .eq('question_version_id', params.versionId)
        .eq('exam_track', params.examTrack)
        .in('id', batch);
      if (delErr) return { ok: false, error: delErr.message };
    }

    // 3. Automatically re-sequence remaining questions 1..K
    const reseq = await resequenceAdminTrackQuestions(params.versionId, params.examTrack);
    if (!reseq.ok) return { ok: false, error: reseq.error };

    return {
      ok: true,
      deletedCount: uniqueIds.length,
      remainingCount: reseq.remainingCount ?? 0,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Seçili sorular silinemedi.' };
  }
}

export async function clearAdminTrackQuestions(
  versionId: string,
  examTrack: DenemeExamTrack
): Promise<{ ok: boolean; deletedCount?: number; error?: string }> {
  try {
    const { data: qRows, error: fetchErr } = await supabase
      .from('scholarship_exam_questions')
      .select('id')
      .eq('question_version_id', versionId)
      .eq('exam_track', examTrack);

    if (fetchErr) return { ok: false, error: fetchErr.message };
    const ids = (qRows || []).map((r) => String(r.id));
    if (ids.length === 0) return { ok: true, deletedCount: 0 };

    for (const batch of chunkArray(ids, 100)) {
      await supabase.from('scholarship_exam_attempt_answers').delete().in('question_id', batch);
      await supabase.from('scholarship_exam_answer_keys').delete().in('question_id', batch);
      await supabase.from('scholarship_exam_question_options').delete().in('question_id', batch);
    }

    const { error: delErr } = await supabase
      .from('scholarship_exam_questions')
      .delete()
      .eq('question_version_id', versionId)
      .eq('exam_track', examTrack);

    if (delErr) return { ok: false, error: delErr.message };
    return { ok: true, deletedCount: ids.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Alan soruları temizlenemedi.' };
  }
}

export async function deleteAdminExam(examId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    // 1. OMR sheets, recognized answers, review events, scan batches
    const { data: sheetRows } = await supabase
      .from('omr_scanned_sheets')
      .select('id')
      .eq('exam_id', examId);
    const sheetIds = (sheetRows || []).map((s) => String(s.id));
    for (const batch of chunkArray(sheetIds, 100)) {
      await supabase.from('omr_review_events').delete().in('sheet_id', batch);
      await supabase.from('omr_recognized_answers').delete().in('sheet_id', batch);
    }
    await supabase.from('omr_scanned_sheets').delete().eq('exam_id', examId);
    await supabase.from('omr_scan_batches').delete().eq('exam_id', examId);

    // 2. Results, attempt answers, attempts, registrations, sessions
    await supabase.from('scholarship_exam_results').delete().eq('exam_id', examId);

    const { data: attemptRows } = await supabase
      .from('scholarship_exam_attempts')
      .select('id')
      .eq('exam_id', examId);
    const attemptIds = (attemptRows || []).map((a) => String(a.id));
    for (const batch of chunkArray(attemptIds, 100)) {
      await supabase.from('scholarship_exam_attempt_answers').delete().in('attempt_id', batch);
    }
    await supabase.from('scholarship_exam_attempts').delete().eq('exam_id', examId);
    await supabase.from('scholarship_exam_registrations').delete().eq('exam_id', examId);
    await supabase.from('scholarship_exam_sessions').delete().eq('exam_id', examId);

    // 3. Answer keys, options, questions, versions, audit logs
    const { data: qRows } = await supabase
      .from('scholarship_exam_questions')
      .select('id')
      .eq('exam_id', examId);
    const questionIds = (qRows || []).map((q) => String(q.id));
    for (const batch of chunkArray(questionIds, 100)) {
      await supabase.from('scholarship_exam_answer_keys').delete().in('question_id', batch);
      await supabase.from('scholarship_exam_question_options').delete().in('question_id', batch);
    }
    await supabase.from('scholarship_exam_questions').delete().eq('exam_id', examId);
    await supabase.from('scholarship_exam_question_versions').delete().eq('exam_id', examId);
    await supabase.from('scholarship_exam_audit_logs').delete().eq('exam_id', examId);

    // 4. Finally delete the exam itself
    const { error: examDelErr } = await supabase
      .from('scholarship_exams')
      .delete()
      .eq('id', examId);
    if (examDelErr) return { ok: false, error: examDelErr.message };

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Deneme sınavı silinemedi.' };
  }
}

/**
 * Creates a brand-new question version and inserts all validated questions,
 * options, and private answer keys atomically per version (zero mutation of prior published versions).
 * - Preserves existing questions from OTHER tracks (e.g. uploading LGS preserves YKS_TYT & KPSS).
 * - When `overwriteExistingTrack` is true (default), cleanly replaces existing questions in the imported track(s).
 * - When `overwriteExistingTrack` is false, keeps prior questions in the imported track(s) and appends new ones with continuous numbering.
 */
export async function importExamQuestionsBulkAtomic(params: {
  examId: string;
  questions: ExamJsonQuestionInput[];
  versionNote: string;
  publishImmediately: boolean;
  preserveOtherTracks?: boolean;
  overwriteExistingTrack?: boolean;
}): Promise<{ ok: boolean; versionId?: string; versionNumber?: number; importedCount?: number; error?: string }> {
  try {
    const { data: existingVersions } = await supabase
      .from('scholarship_exam_question_versions')
      .select('id, version_number, version_status')
      .eq('exam_id', params.examId)
      .order('version_number', { ascending: false });

    const nextVersionNumber =
      existingVersions && existingVersions.length > 0
        ? Number(existingVersions[0].version_number) + 1
        : 1;

    const preserveOtherTracks = params.preserveOtherTracks !== false;
    const overwriteExistingTrack = params.overwriteExistingTrack !== false;
    const incomingTracks = new Set<DenemeExamTrack>(params.questions.map((q) => q.exam_track));
    const preservedOtherTrackQuestions: ExamJsonQuestionInput[] = [];
    const existingSameTrackQuestions: ExamJsonQuestionInput[] = [];

    const needsPreviousVersionRead =
      existingVersions &&
      existingVersions.length > 0 &&
      ((preserveOtherTracks && incomingTracks.size < 3) || !overwriteExistingTrack);

    if (needsPreviousVersionRead && existingVersions && existingVersions.length > 0) {
      const sourceVersion =
        existingVersions.find((v) => v.version_status === 'PUBLISHED') || existingVersions[0];

      const { data: prevQRows } = await supabase
        .from('scholarship_exam_questions')
        .select('*')
        .eq('question_version_id', sourceVersion.id)
        .order('question_order', { ascending: true });

      const toCopy = (prevQRows || []).filter((r) => {
        const tr = String(r.exam_track) as DenemeExamTrack;
        if (!incomingTracks.has(tr)) return preserveOtherTracks;
        return !overwriteExistingTrack;
      });

      if (toCopy.length > 0) {
        const copyIds = toCopy.map((r) => String(r.id));
        const optRowsAll: Array<Record<string, unknown>> = [];
        const keyRowsAll: Array<Record<string, unknown>> = [];

        for (const batch of chunkArray(copyIds, 100)) {
          const [oRes, kRes] = await Promise.all([
            supabase
              .from('scholarship_exam_question_options')
              .select('*')
              .in('question_id', batch)
              .order('display_order', { ascending: true }),
            supabase.from('scholarship_exam_answer_keys').select('*').in('question_id', batch),
          ]);
          if (oRes.data) optRowsAll.push(...oRes.data);
          if (kRes.data) keyRowsAll.push(...kRes.data);
        }

        const optByQ = new Map<string, Array<Record<string, unknown>>>();
        for (const o of optRowsAll) {
          const qid = String(o.question_id);
          const list = optByQ.get(qid) || [];
          list.push(o);
          optByQ.set(qid, list);
        }
        const keyByQ = new Map<string, Record<string, unknown>>();
        for (const k of keyRowsAll) {
          keyByQ.set(String(k.question_id), k);
        }

        for (const pq of toCopy) {
          const qid = String(pq.id);
          const tr = String(pq.exam_track) as DenemeExamTrack;
          const k = keyByQ.get(qid);
          const opts = optByQ.get(qid) || [];
          const mapped: ExamJsonQuestionInput = {
            exam_track: tr,
            subject: String(pq.subject || ''),
            topic: String(pq.topic || ''),
            learning_outcome: String(pq.learning_outcome || ''),
            question_order: Number(pq.question_order || 1),
            question_text: String(pq.question_text || ''),
            difficulty: (String(pq.difficulty || 'MEDIUM') as 'EASY' | 'MEDIUM' | 'HARD'),
            asset_metadata: (pq.asset_metadata || {}) as ExamJsonQuestionInput['asset_metadata'],
            options: opts.map((o) => ({
              option_label: String(o.option_label) as 'A' | 'B' | 'C' | 'D' | 'E',
              option_text: String(o.option_text || ''),
              option_asset_path: o.option_asset_path ? String(o.option_asset_path) : null,
            })),
            correct_option: (String(k?.correct_option || 'A') as 'A' | 'B' | 'C' | 'D' | 'E'),
            explanation: String(k?.explanation || ''),
          };
          if (!incomingTracks.has(tr)) {
            preservedOtherTrackQuestions.push(mapped);
          } else {
            existingSameTrackQuestions.push(mapped);
          }
        }
      }
    }

    // If appending to existing track(s), re-offset incoming question_order continuously after existing track count
    const incomingPrepared: ExamJsonQuestionInput[] = overwriteExistingTrack
      ? params.questions
      : (() => {
          const nextOrderByTrack = new Map<DenemeExamTrack, number>();
          for (const eq of existingSameTrackQuestions) {
            const cur = nextOrderByTrack.get(eq.exam_track) || 0;
            nextOrderByTrack.set(eq.exam_track, Math.max(cur, eq.question_order));
          }
          return params.questions.map((q) => {
            const nextOrder = (nextOrderByTrack.get(q.exam_track) || 0) + 1;
            nextOrderByTrack.set(q.exam_track, nextOrder);
            return { ...q, question_order: nextOrder };
          });
        })();

    const mergedQuestions = [
      ...preservedOtherTrackQuestions,
      ...existingSameTrackQuestions,
      ...incomingPrepared,
    ];

    const { data: versionRow, error: verErr } = await supabase
      .from('scholarship_exam_question_versions')
      .insert({
        exam_id: params.examId,
        version_number: nextVersionNumber,
        version_status: 'DRAFT',
        notes: params.versionNote || `Toplu Yükleme (${params.questions.length} yeni soru)`,
      })
      .select('id')
      .single();

    if (verErr || !versionRow) {
      return { ok: false, error: verErr?.message || 'Yeni soru sürümü oluşturulamadı.' };
    }

    const versionId = versionRow.id;
    const questionRows = mergedQuestions.map((q) => ({
      exam_id: params.examId,
      question_version_id: versionId,
      exam_track: q.exam_track,
      subject: q.subject,
      topic: q.topic || '',
      learning_outcome: q.learning_outcome || '',
      question_order: q.question_order,
      question_text: q.question_text,
      difficulty: q.difficulty || 'MEDIUM',
      active: true,
      asset_metadata: q.asset_metadata || {},
    }));

    const insertedQuestions: Array<{ id: string; exam_track: string; question_order: number }> = [];
    for (const batch of chunkArray(questionRows, 150)) {
      const { data, error: qErr } = await supabase
        .from('scholarship_exam_questions')
        .insert(batch)
        .select('id, exam_track, question_order');

      if (qErr || !data) {
        await supabase.from('scholarship_exam_question_versions').delete().eq('id', versionId);
        return { ok: false, error: qErr?.message || 'Sorular eklenemedi.' };
      }
      insertedQuestions.push(...data);
    }

    const idLookup = new Map<string, string>();
    for (const iq of insertedQuestions) {
      idLookup.set(`${iq.exam_track}:${iq.question_order}`, iq.id);
    }

    const allOptionRows: Array<Record<string, unknown>> = [];
    const allKeyRows: Array<Record<string, unknown>> = [];

    for (const q of mergedQuestions) {
      const qid = idLookup.get(`${q.exam_track}:${q.question_order}`);
      if (!qid) continue;
      q.options.forEach((opt, idx) => {
        allOptionRows.push({
          question_id: qid,
          option_label: opt.option_label,
          option_text: opt.option_text,
          option_asset_path: opt.option_asset_path || null,
          display_order: idx + 1,
        });
      });
      allKeyRows.push({
        question_id: qid,
        correct_option: q.correct_option,
        explanation: q.explanation || '',
      });
    }

    for (const batch of chunkArray(allOptionRows, 300)) {
      const { error: optErr } = await supabase
        .from('scholarship_exam_question_options')
        .insert(batch);
      if (optErr) {
        await supabase.from('scholarship_exam_question_versions').delete().eq('id', versionId);
        return { ok: false, error: `Şıklar eklenemedi: ${optErr.message}` };
      }
    }

    for (const batch of chunkArray(allKeyRows, 200)) {
      const { error: keyErr } = await supabase
        .from('scholarship_exam_answer_keys')
        .insert(batch);
      if (keyErr) {
        await supabase.from('scholarship_exam_question_versions').delete().eq('id', versionId);
        return { ok: false, error: `Cevap anahtarı eklenemedi: ${keyErr.message}` };
      }
    }

    if (params.publishImmediately) {
      const pubRes = await adminPublishQuestionVersion(
        params.examId,
        versionId,
        params.versionNote || `v${nextVersionNumber} toplu yüklemesi yayımlandı`
      );
      if (!pubRes.ok) {
        return { ok: false, error: pubRes.error || 'Sürüm yayımlanamadı.' };
      }
    }

    return {
      ok: true,
      versionId,
      versionNumber: nextVersionNumber,
      importedCount: params.questions.length,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Toplu yükleme sırasında hata oluştu.',
    };
  }
}

// ============================================================================
// 6. OMR SCANNER PIPELINE (SHA-256 + PDF/IMAGE DECODER + WEB WORKER + AUDIT)
// ============================================================================
export async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `fallback_${file.name}_${file.size}_${file.lastModified}`;
}

export async function decodeUploadedScanToImageData(file: File): Promise<{
  imageData: ImageData;
  previewDataUrl: string;
}> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const pdfjsLib = await import('pdfjs-dist');
    const arrayBuf = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuf) });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas bağlamı oluşturulamadı.');
    await page.render({ canvasContext: ctx, viewport, canvas } as never).promise;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.78);
    return { imageData, previewDataUrl };
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Görsel dosyası okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Görsel çözümlenemedi.'));
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas bağlamı oluşturulamadı.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const previewDataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve({ imageData, previewDataUrl });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function runOmrWorkerAnalysis(
  imageData: ImageData,
  trackOverride?: DenemeExamTrack
): Promise<OmrAnalysisResult> {
  if (typeof Worker === 'undefined') {
    return analyzeOmrImageData(
      { data: imageData.data, width: imageData.width, height: imageData.height },
      trackOverride
    );
  }

  return new Promise((resolve) => {
    let settled = false;
    try {
      const worker = new Worker(new URL('./omrWorker.ts', import.meta.url), { type: 'module' });
      const reqId = `omr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const cloned = new Uint8ClampedArray(imageData.data);

      const fallbackTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.terminate();
          resolve(
            analyzeOmrImageData(
              { data: imageData.data, width: imageData.width, height: imageData.height },
              trackOverride
            )
          );
        }
      }, 15_000);

      worker.onmessage = (ev: MessageEvent<OmrWorkerResponse>) => {
        if (settled || ev.data?.id !== reqId) return;
        settled = true;
        clearTimeout(fallbackTimer);
        worker.terminate();
        if (ev.data.ok && ev.data.result) {
          resolve(ev.data.result);
        } else {
          resolve(
            analyzeOmrImageData(
              { data: imageData.data, width: imageData.width, height: imageData.height },
              trackOverride
            )
          );
        }
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        worker.terminate();
        resolve(
          analyzeOmrImageData(
            { data: imageData.data, width: imageData.width, height: imageData.height },
            trackOverride
          )
        );
      };

      const msg: OmrWorkerRequest = {
        id: reqId,
        width: imageData.width,
        height: imageData.height,
        buffer: cloned.buffer,
        trackOverride,
      };
      worker.postMessage(msg, [cloned.buffer]);
    } catch {
      resolve(
        analyzeOmrImageData(
          { data: imageData.data, width: imageData.width, height: imageData.height },
          trackOverride
        )
      );
    }
  });
}

export async function persistOmrScannedSheet(params: {
  examId: string;
  registrationId: string | null;
  examTrack: DenemeExamTrack;
  sheetUid: string;
  fileHash: string;
  fileName: string;
  storagePath: string | null;
  analysis: OmrAnalysisResult;
}): Promise<{ ok: boolean; sheetId?: string; duplicate?: boolean; error?: string }> {
  try {
    const { data: existingDup } = await supabase
      .from('omr_scanned_sheets')
      .select('id, sheet_uid, file_hash')
      .eq('exam_id', params.examId)
      .or(`sheet_uid.eq.${params.sheetUid},file_hash.eq.${params.fileHash}`)
      .limit(1);

    if (existingDup && existingDup.length > 0) {
      return {
        ok: false,
        duplicate: true,
        error: `Mükerrer optik form tespit edildi (${params.fileName} daha önce taranmış).`,
      };
    }

    const { data: sheetRow, error: sheetErr } = await supabase
      .from('omr_scanned_sheets')
      .insert({
        exam_id: params.examId,
        registration_id: params.registrationId,
        exam_track: params.examTrack,
        sheet_uid: params.sheetUid,
        file_hash: params.fileHash,
        file_name: params.fileName,
        storage_path: params.storagePath,
        qr_payload: params.analysis.qrPayload || {},
        status: params.analysis.status,
        confidence_score: params.analysis.overallConfidence,
        flagged_questions: params.analysis.flaggedQuestions,
      })
      .select('id')
      .single();

    if (sheetErr || !sheetRow) {
      return { ok: false, error: sheetErr?.message || 'Optik form kaydı oluşturulamadı.' };
    }

    const answerRows = params.analysis.answers.map((a) => ({
      sheet_id: sheetRow.id,
      question_order: a.question_order,
      detected_option: a.detected_option,
      final_option: a.final_option,
      confidence: a.confidence,
      mark_status: a.mark_status,
      bubble_intensities: a.bubble_intensities,
      reviewed: false,
    }));

    const { error: ansErr } = await supabase.from('omr_recognized_answers').insert(answerRows);
    if (ansErr) {
      return { ok: false, error: ansErr.message };
    }

    return { ok: true, sheetId: sheetRow.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Optik tarama kaydedilemedi.',
    };
  }
}

export async function recordOmrManualCorrection(params: {
  sheetId: string;
  questionOrder: number;
  previousOption: string | null;
  newOption: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { error: updErr } = await supabase
    .from('omr_recognized_answers')
    .update({
      final_option: params.newOption,
      reviewed: true,
    })
    .eq('sheet_id', params.sheetId)
    .eq('question_order', params.questionOrder);

  if (updErr) return { ok: false, error: updErr.message };

  const { error: revErr } = await supabase.from('omr_review_events').insert({
    sheet_id: params.sheetId,
    question_order: params.questionOrder,
    previous_option: params.previousOption,
    corrected_option: params.newOption,
    reason: params.reason || 'Manuel optik inceleme düzeltmesi',
    actor_email: 'mahfaza.co@gmail.com',
  });
  if (revErr) return { ok: false, error: revErr.message };

  return { ok: true };
}

export async function adminScoreOmrSheet(params: {
  sheetId: string;
  registrationId: string;
  answers: Array<{ question_order: number; selected_option: string | null }>;
  reason?: string;
}): Promise<{
  ok: boolean;
  result_id?: string;
  total_net?: number;
  correct_count?: number;
  incorrect_count?: number;
  blank_count?: number;
  error?: string;
}> {
  const { data, error } = await supabase.rpc('admin_score_omr_sheet', {
    p_sheet_id: params.sheetId,
    p_registration_id: params.registrationId,
    p_answers: params.answers,
    p_reason: params.reason || 'Optik form doğrulandı ve puanlandı',
  });
  if (error) return { ok: false, error: error.message };
  const payload = data as {
    ok?: boolean;
    result_id?: string;
    total_net?: number;
    correct_count?: number;
    incorrect_count?: number;
    blank_count?: number;
    error?: string;
  };
  return {
    ok: Boolean(payload?.ok),
    result_id: payload?.result_id,
    total_net: payload?.total_net,
    correct_count: payload?.correct_count,
    incorrect_count: payload?.incorrect_count,
    blank_count: payload?.blank_count,
    error: payload?.error,
  };
}

// ============================================================================
// 7. KVKK-SAFE CSV EXPORT (NEVER EXPORTS RAW PINS, HASHES, OR T.C. KIMLIK)
// ============================================================================
function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function buildCandidatesCsvContent(rows: AdminCandidateRow[]): string {
  const headers = [
    'Sinav Kodu',
    'Ad Soyad',
    'Sinav Turu',
    'Sinif',
    'Sehir',
    'Okul',
    'Ogrenci Telefon',
    'Veli Telefon (Anne/Baba)',
    'Seans Tarihi',
    'Seans Saati',
    'Kanal',
    'Kayit Durumu',
    'Oturum Durumu',
    'Dogru',
    'Yanlis',
    'Bos',
    'Toplam Net',
    'Burs Aday Kademesi',
    'Idari Onay Durumu',
    'Test Kaydi',
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.exam_code,
        r.full_name,
        r.exam_track,
        r.grade_level,
        r.city,
        r.school_name || '',
        r.phone_normalized,
        r.parent_phone || '',
        r.session_date,
        r.session_time,
        r.attempt_source || r.exam_delivery_mode,
        r.registration_status,
        r.attempt_status || 'BASLAMADI',
        r.correct_count ?? '',
        r.incorrect_count ?? '',
        r.blank_count ?? '',
        r.total_net !== null ? r.total_net.toFixed(2) : '',
        r.scholarship_candidate_tier || '',
        r.administrative_status || '',
        r.is_test ? 'EVET' : 'HAYIR',
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCandidatesCsv(rows: AdminCandidateRow[], filePrefix = 'mahfaza_deneme_adaylar'): void {
  const csv = buildCandidatesCsvContent(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
