import { getVerifiedActiveSession, supabase } from '../lib/supabase';
import {
  deleteStorageObjectsWithRetry,
  enqueuePendingStorageCleanup,
  parseSupabasePublicStorageUrl,
} from './supabaseCapabilities';
import {
  BranchScore,
  BranchTeacherEvaluation,
  CoachMessage,
  CoachProfile,
  DailyQuestion,
  DailyQuestionSubmission,
  ExamResult,
  FrekansComment,
  FrekansCommunity,
  FrekansCustomFeed,
  FrekansNotification,
  FrekansPost,
  FrekansReel,
  FrekansReplyPermission,
  FrekansStory,
  FrekansUser,
  ParentMeeting,
  RewardClaim,
  RewardClaimStatus,
  RewardItem,
  StudentProfile,
  StudentScheduleFeedback,
  StudyLog,
  StudyProof,
  StudyTask,
  TaskPedagogicalStage,
  UserRole,
  XpTransaction,
} from '../types';
import { decodeXpLabelWithMeta, encodeXpLabelWithMeta } from '../config/leagueAndXpConfig';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

/**
 * Generates a deterministic UUIDv4-formatted identifier from arbitrary client IDs
 * (e.g., "ex-1715000000" or "t-1") so Supabase UUID primary keys accept idempotent upserts
 * without throwing 22P02 syntax errors.
 */
export function ensureUuid(rawId?: string | null): string {
  if (isUuid(rawId)) return rawId;
  const input = rawId || `${Date.now()}-${Math.random()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  let h3 = 0xdeadbeef;
  let h4 = 0xcafebabe;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch + i * 7), 0x27d4eb2f) >>> 0;
  }
  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string; details?: string };
  const msg = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    /could not find the '[^']+' column/i.test(msg) ||
    (msg.includes('column') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function isMissingSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if (isMissingColumnError(error)) return false;
  const err = error as { code?: string; message?: string; status?: number };
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    err.status === 404 ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist')) ||
    (msg.includes('schema cache') && !msg.includes('column'))
  );
}

export function formatUserFacingSupabaseError(
  error: unknown,
  context: string,
  fallback = 'İşlem sırasında beklenmeyen bir sunucu hatası oluştu.'
): string {
  if (error) {
    console.error(`[Mahfaza/${context}]`, error);
  }
  if (!error) return fallback;

  const errObj =
    typeof error === 'object'
      ? (error as { code?: string; message?: string; details?: string; status?: number; statusCode?: string | number })
      : { message: String(error) };

  const code = String(errObj.code || errObj.statusCode || '');
  const raw = `${errObj.message || ''} ${errObj.details || ''}`.toLowerCase();

  if (
    raw.includes('failed to fetch') ||
    raw.includes('networkerror') ||
    raw.includes('network request failed') ||
    raw.includes('load failed') ||
    raw.includes('err_internet_disconnected') ||
    raw.includes('timeout') ||
    raw.includes('aborted')
  ) {
    return 'İnternet bağlantısı veya sunucu erişim sorunu nedeniyle işlem tamamlanamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.';
  }

  if (raw.includes('direct deletion from storage tables')) {
    return 'Depolama tablosundan doğrudan silme yapılamaz (Supabase 42501). Veritabanındaki eski storage/cleanup trigger’ını kaldırmak için Supabase SQL Editor üzerinden supabase_master_pro_max_final_migration.sql dosyasını çalıştırın.';
  }

  if (
    code === '42501' ||
    errObj.status === 403 ||
    raw.includes('row-level security') ||
    raw.includes('permission denied') ||
    raw.includes('not authorized')
  ) {
    return 'Bu işlem için erişim yetkiniz bulunmuyor (Erişim kuralı reddedildi).';
  }

  if (
    errObj.status === 401 ||
    raw.includes('jwt expired') ||
    raw.includes('invalid jwt') ||
    raw.includes('token expired') ||
    raw.includes('unauthorized')
  ) {
    return 'Oturum süreniz doldu. Lütfen tekrar giriş yapın.';
  }

  if (isMissingSchemaError(error)) {
    return 'İlgili veritabanı tablosu henüz oluşturulmamış görünüyor.';
  }

  if (isMissingColumnError(error)) {
    return 'Veritabanı şeması ile uygulama arasında kolon uyuşmazlığı oluştu. Lütfen tekrar deneyin.';
  }

  if (code === '23505' || raw.includes('duplicate key') || raw.includes('unique constraint')) {
    return 'Bu kayıt zaten mevcut.';
  }

  if (code === '23503' || raw.includes('foreign key')) {
    return 'İlişkili hesap veya kayıt bulunamadı.';
  }

  if (code === '23514' || raw.includes('check constraint')) {
    if (raw.includes('reward_claims_status_check')) {
      return 'Veritabanındaki reward_claims_status_check kısıtı ile ödül RPC fonksiyonu (pending/Bekliyor) uyuşmuyor. Lütfen SQL Editor üzerinden güncel request_reward_claim_atomic ve process_reward_claim_atomic fonksiyonlarını çalıştırın.';
    }
    return 'Girilen veya gönderilen durum değeri veritabanı kuralıyla (CHECK constraint) uyuşmuyor.';
  }

  if (
    raw.includes('payload too large') ||
    raw.includes('exceeded the maximum') ||
    raw.includes('file size') ||
    raw.includes('mime') ||
    raw.includes('content type')
  ) {
    return 'Dosya boyutu veya formatı depolama sınırlarıyla uyuşmuyor.';
  }

  return fallback;
}

export type PersistenceErrorStage = 'validation' | 'storage' | 'database' | 'auth';

export function classifySupabaseErrorStage(error: unknown): PersistenceErrorStage {
  if (!error || typeof error !== 'object') return 'database';
  const errObj = error as {
    code?: string;
    message?: string;
    details?: string;
    status?: number;
    statusCode?: string | number;
  };
  const raw = `${errObj.message || ''} ${errObj.details || ''}`.toLowerCase();
  if (
    errObj.status === 401 ||
    raw.includes('jwt expired') ||
    raw.includes('invalid jwt') ||
    raw.includes('token expired')
  ) {
    return 'auth';
  }
  if (
    raw.includes('storage') ||
    raw.includes('bucket') ||
    raw.includes('direct deletion from storage tables')
  ) {
    return 'storage';
  }
  return 'database';
}

export interface PersistResult<T = void> {
  ok: boolean;
  error?: string;
  code?: string;
  stage?: PersistenceErrorStage;
  schemaMissing?: boolean;
  schemaMismatch?: boolean;
  data?: T;
}

export interface SafeDeleteResult {
  ok: boolean;
  error?: string;
  warning?: string;
  pendingCleanupQueued?: boolean;
}

export interface HydratedWorkspaceData {
  schemaReady: boolean;
  resolvedStudentId?: string;
  coachStudents?: Partial<StudentProfile>[];
  studentPatch?: Partial<StudentProfile>;
  coachPatch?: Partial<CoachProfile>;
  exams?: ExamResult[];
  tasks?: StudyTask[];
  studyLogs?: StudyLog[];
  hasMoreStudyLogs?: boolean;
  proofs?: StudyProof[];
  xpTransactions?: XpTransaction[];
  rewards?: RewardItem[];
  rewardsError?: string;
  claims?: RewardClaim[];
  meetings?: ParentMeeting[];
  branchEvaluations?: BranchTeacherEvaluation[];
  dailyQuestions?: DailyQuestion[];
  questionSubmissions?: DailyQuestionSubmission[];
  messages?: CoachMessage[];
  messagesError?: string;
}

export async function loadAuthenticatedWorkspaceData(
  authUserId: string,
  role: UserRole,
  preferredStudentId?: string
): Promise<HydratedWorkspaceData> {
  if (!isUuid(authUserId)) {
    return { schemaReady: false };
  }

  try {
    const { data: myProfile, error: profError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUserId)
      .maybeSingle();

    if (profError) {
      if (isMissingSchemaError(profError)) {
        return { schemaReady: false };
      }
      return { schemaReady: false };
    }

    let targetStudentProfile: Record<string, any> | null =
      role === 'student' ? myProfile : null;
    let coachProfileRow: Record<string, any> | null =
      role === 'coach' ? myProfile : null;

    let coachStudents: Partial<StudentProfile>[] = [];

    if (role === 'coach') {
      const { data: ownedStudents } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .eq('coach_id', authUserId)
        .order('updated_at', { ascending: false })
        .limit(250);

      if (Array.isArray(ownedStudents) && ownedStudents.length > 0) {
        coachStudents = ownedStudents.map((s: any) => ({
          id: s.id,
          role: 'student',
          coach_id: s.coach_id ?? undefined,
          full_name: s.full_name || 'Öğrenci',
          username: s.username || 'ogrenci',
          avatar_url: s.avatar_url ?? undefined,
          grade_level: s.grade_level ?? undefined,
          exam_type: s.exam_type || 'YKS',
          ayt_field: s.ayt_field ?? undefined,
          target_university: s.target_university ?? undefined,
          target_department: s.target_department ?? undefined,
          xp: typeof s.xp === 'number' ? s.xp : 0,
          earned_xp_total: typeof s.earned_xp_total === 'number' ? s.earned_xp_total : 0,
          blocked_xp: typeof s.blocked_xp === 'number' ? s.blocked_xp : 0,
          weekly_xp: typeof s.weekly_xp === 'number' ? s.weekly_xp : 0,
          gold: typeof s.gold === 'number' ? s.gold : 0,
          streak_days: typeof s.streak_days === 'number' ? s.streak_days : 0,
          league: s.league || 'Bronz',
          is_suspended: Boolean(s.is_suspended),
          joined_at: s.updated_at || s.created_at || undefined,
        }));
        targetStudentProfile =
          (preferredStudentId
            ? ownedStudents.find((s) => s.id === preferredStudentId)
            : undefined) || ownedStudents[0];
      }
    } else if (myProfile?.coach_id && isUuid(myProfile.coach_id)) {
      const { data: coachRow } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', myProfile.coach_id)
        .maybeSingle();
      if (coachRow) coachProfileRow = coachRow;
    }

    const targetStudentId =
      role === 'student'
        ? authUserId
        : (targetStudentProfile?.id as string | undefined);

    const studentPatch: Partial<StudentProfile> | undefined = targetStudentProfile
      ? {
          id: targetStudentProfile.id,
          role: 'student',
          full_name: targetStudentProfile.full_name || undefined,
          username: targetStudentProfile.username || undefined,
          bio: targetStudentProfile.bio ?? undefined,
          email: targetStudentProfile.email || undefined,
          avatar_url: targetStudentProfile.avatar_url ?? undefined,
          cover_url: targetStudentProfile.cover_url ?? undefined,
          student_number: targetStudentProfile.student_number ?? undefined,
          grade_level: targetStudentProfile.grade_level ?? undefined,
          exam_type: targetStudentProfile.exam_type || undefined,
          ayt_field: targetStudentProfile.ayt_field ?? undefined,
          target_university: targetStudentProfile.target_university ?? undefined,
          target_department: targetStudentProfile.target_department ?? undefined,
          target_score: targetStudentProfile.target_score ?? undefined,
          xp: typeof targetStudentProfile.xp === 'number' ? targetStudentProfile.xp : undefined,
          earned_xp_total:
            typeof targetStudentProfile.earned_xp_total === 'number'
              ? targetStudentProfile.earned_xp_total
              : undefined,
          blocked_xp:
            typeof targetStudentProfile.blocked_xp === 'number'
              ? targetStudentProfile.blocked_xp
              : undefined,
          weekly_xp:
            typeof targetStudentProfile.weekly_xp === 'number'
              ? targetStudentProfile.weekly_xp
              : undefined,
          gold: typeof targetStudentProfile.gold === 'number' ? targetStudentProfile.gold : undefined,
          streak_days:
            typeof targetStudentProfile.streak_days === 'number'
              ? targetStudentProfile.streak_days
              : undefined,
          league: targetStudentProfile.league || undefined,
          next_league_xp:
            typeof targetStudentProfile.next_league_xp === 'number'
              ? targetStudentProfile.next_league_xp
              : undefined,
          visibility: targetStudentProfile.visibility ?? undefined,
          hero_name: targetStudentProfile.hero_name ?? undefined,
          hero_avatar: targetStudentProfile.hero_avatar ?? undefined,
          leaderboard_visibility: targetStudentProfile.leaderboard_visibility ?? undefined,
          coach_id: targetStudentProfile.coach_id ?? undefined,
        }
      : undefined;

    const coachPatch: Partial<CoachProfile> | undefined = coachProfileRow
      ? {
          id: coachProfileRow.id,
          full_name: coachProfileRow.full_name || undefined,
          username: coachProfileRow.username || undefined,
          title: coachProfileRow.title || undefined,
          email: coachProfileRow.email || undefined,
          avatar_url: coachProfileRow.avatar_url ?? undefined,
          bio: coachProfileRow.bio ?? undefined,
          specialties: Array.isArray(coachProfileRow.specialties)
            ? coachProfileRow.specialties
            : undefined,
          education: coachProfileRow.education ?? undefined,
          working_hours: coachProfileRow.working_hours ?? undefined,
        }
      : undefined;

    if (!targetStudentId || !isUuid(targetStudentId)) {
      const emptyStudentRewards =
        role === 'coach'
          ? await loadRewardsFromSupabase({ userId: authUserId, role: 'coach' })
          : { ok: true, rewards: [] as RewardItem[] };
      return {
        schemaReady: true,
        coachStudents,
        studentPatch,
        coachPatch,
        rewards: emptyStudentRewards.ok ? emptyStudentRewards.rewards : undefined,
        rewardsError:
          !emptyStudentRewards.ok && !emptyStudentRewards.schemaMissing
            ? emptyStudentRewards.error
            : undefined,
      };
    }

    const linkedCoachIdForRewards =
      role === 'coach'
        ? authUserId
        : typeof myProfile?.coach_id === 'string' && isUuid(myProfile.coach_id)
        ? myProfile.coach_id
        : typeof targetStudentProfile?.coach_id === 'string' && isUuid(targetStudentProfile.coach_id)
        ? targetStudentProfile.coach_id
        : null;

    const rewardsQueryPromise = loadRewardsFromSupabase({
      userId: authUserId,
      role,
      linkedCoachId: linkedCoachIdForRewards,
    });

    const [
      examsRes,
      branchesRes,
      tasksRes,
      logsRes,
      proofsRes,
      xpTxRes,
      rewardsRes,
      claimsRes,
      branchEvalRes,
      dqRes,
      dqAnswersRes,
      messagesRes,
      meetingsRes,
    ] = await Promise.all([
      supabase
        .from('exam_results')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('exam_date', { ascending: false })
        .limit(50),
      supabase
        .from('exam_branch_scores')
        .select('*')
        .eq('student_id', targetStudentId),
      supabase
        .from('study_tasks')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('due_date', { ascending: false }),
      supabase
        .from('study_logs')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('created_at', { ascending: false })
        .limit(51),
      supabase
        .from('study_proofs')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('xp_transactions')
        .select('*')
        .eq('user_id', targetStudentId)
        .order('created_at', { ascending: false })
        .limit(100),
      rewardsQueryPromise,
      supabase
        .from('reward_claims')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('requested_at', { ascending: false }),
      supabase
        .from('branch_teacher_evaluations')
        .select('*')
        .eq('student_id', targetStudentId),
      supabase
        .from('daily_questions')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('daily_question_answers')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('submitted_at', { ascending: false }),
      supabase
        .from('messages')
        .select('*')
        .eq('student_id', targetStudentId)
        .order('created_at', { ascending: true }),
      role === 'coach'
        ? supabase
            .from('meetings')
            .select('*')
            .eq('student_id', targetStudentId)
            .order('meeting_date', { ascending: false })
        : Promise.resolve({ data: null, error: null }),
    ]);

    const branchMap = new Map<string, BranchScore[]>();
    if (!branchesRes.error && Array.isArray(branchesRes.data)) {
      branchesRes.data.forEach((b: any) => {
        const list = branchMap.get(b.exam_id) || [];
        list.push({
          subjectId: b.subject_id,
          subjectName: b.subject_name,
          questionCount: Number(b.question_count || 0),
          correct: Number(b.correct_count || 0),
          wrong: Number(b.wrong_count || 0),
          empty: Number(b.empty_count || 0),
          net: Number(b.net || 0),
          accuracyPercent: Number(b.accuracy_percent || 0),
        });
        branchMap.set(b.exam_id, list);
      });
    }

    const exams: ExamResult[] | undefined =
      !examsRes.error && Array.isArray(examsRes.data)
        ? examsRes.data.map((r: any) => ({
            id: r.id,
            student_id: r.student_id,
            exam_name: r.exam_name,
            date: r.exam_date,
            exam_family: r.exam_family,
            session_label: r.session_label || '',
            ayt_field: r.ayt_field || undefined,
            publisher: r.publisher || undefined,
            notes: r.notes || undefined,
            total_questions: Number(r.total_questions || 0),
            total_correct: Number(r.total_correct || 0),
            total_wrong: Number(r.total_wrong || 0),
            total_empty: Number(r.total_empty || 0),
            total_net: Number(r.total_net || 0),
            target_net: Number(r.target_net || 0),
            branches: branchMap.get(r.id) || [],
            subjects_net: (r.subjects_net as Record<string, number>) || {},
            created_by_role: r.entered_by_role === 'coach' ? 'coach' : 'student',
            created_by_name: r.created_by_name || '',
            created_at: r.created_at,
            updated_at: r.updated_at,
            coach_note: r.coach_note || undefined,
            ranking: r.ranking ?? undefined,
          }))
        : undefined;

    const tasks: StudyTask[] | undefined =
      !tasksRes.error && Array.isArray(tasksRes.data)
        ? tasksRes.data.map((t: any) => mapStudyTaskRow(t))
        : undefined;

    const hasMoreStudyLogs =
      !logsRes.error && Array.isArray(logsRes.data) && logsRes.data.length > 50;
    const rawLogsSlice =
      !logsRes.error && Array.isArray(logsRes.data) ? logsRes.data.slice(0, 50) : undefined;

    const studyLogs: StudyLog[] | undefined = rawLogsSlice
      ? rawLogsSlice.map((l: any) => mapStudyLogRow(l))
      : undefined;

    const proofs: StudyProof[] | undefined =
      !proofsRes.error && Array.isArray(proofsRes.data)
        ? proofsRes.data.map((p: any) => ({
            id: p.id,
            student_id: p.student_id,
            title: p.title,
            subject: p.subject,
            topic: p.topic || '',
            date: p.proof_date,
            status: p.status || 'İnceleniyor',
            xp_earned: Number(p.xp_earned || 0),
            image_url: p.image_url,
            coach_note: p.coach_note || undefined,
            storage_persisted: Boolean(p.storage_persisted),
            created_at: p.created_at || undefined,
            updated_at: p.updated_at || undefined,
          }))
        : undefined;

    const xpTransactions: XpTransaction[] | undefined =
      !xpTxRes.error && Array.isArray(xpTxRes.data)
        ? xpTxRes.data.map(mapXpTransactionRow)
        : undefined;

    const rewards: RewardItem[] | undefined = rewardsRes.ok
      ? rewardsRes.rewards
      : undefined;
    const rewardsError =
      !rewardsRes.ok && !rewardsRes.schemaMissing ? rewardsRes.error : undefined;

    const claims: RewardClaim[] | undefined =
      !claimsRes.error && Array.isArray(claimsRes.data)
        ? claimsRes.data.map((c: any) => ({
            id: c.id,
            reward_id: c.reward_id || '',
            reward_title: c.reward_title,
            reward_category: c.reward_category,
            student_id: c.student_id,
            student_name: c.student_name,
            xp_locked: Number(c.xp_locked || 0),
            status: mapStatusFromDb(c.status),
            requested_at: c.requested_at,
            updated_at: c.updated_at,
            coach_note: c.coach_note || undefined,
            delivered_at: c.delivered_at || undefined,
            delivered_by: c.delivered_by || undefined,
          }))
        : undefined;

    const branchEvaluations: BranchTeacherEvaluation[] | undefined =
      !branchEvalRes.error && Array.isArray(branchEvalRes.data)
        ? branchEvalRes.data.map((e: any) => ({
            id: e.id,
            student_id: e.student_id,
            branch_id: e.branch_id,
            branch_name: e.branch_name,
            exam_scope_label: e.exam_scope_label || '',
            teacher_name: e.teacher_name || '',
            teacher_title: e.teacher_title || undefined,
            teacher_email: e.teacher_email || undefined,
            teacher_notes: e.teacher_notes || undefined,
            meeting_date: e.meeting_date || undefined,
            criteria: e.criteria || {},
            strengths: e.strengths || '',
            weaknesses: e.weaknesses || '',
            recommendations: e.recommendations || '',
            next_term_goal: e.next_term_goal || '',
            general_comment: e.general_comment || '',
            evaluator_name: e.evaluator_name || '',
            evaluated_at: e.evaluated_at,
          }))
        : undefined;

    const dailyQuestions: DailyQuestion[] | undefined =
      !dqRes.error && Array.isArray(dqRes.data)
        ? dqRes.data.map((q: any) => ({
            id: q.id,
            coach_id: q.coach_id || '',
            coach_name: q.coach_name || '',
            title: q.title,
            question_text: q.question_text,
            image_url: q.image_url || undefined,
            exam_type: q.exam_type || 'YKS',
            subject: q.subject,
            topic: q.topic || '',
            difficulty: q.difficulty || 'Orta',
            question_type: q.question_type || 'Çoktan Seçmeli',
            options: Array.isArray(q.options) ? q.options : [],
            correct_answer: q.correct_answer || '',
            solution_explanation: q.solution_explanation || '',
            time_limit_minutes: Number(q.time_limit_minutes || 5),
            xp_reward: Number(q.xp_reward || 100),
            start_time: q.start_time || '',
            end_time: q.end_time || '',
            active: Boolean(q.active),
            created_at: q.created_at,
          }))
        : undefined;

    const questionSubmissions: DailyQuestionSubmission[] | undefined =
      !dqAnswersRes.error && Array.isArray(dqAnswersRes.data)
        ? dqAnswersRes.data.map((a: any) => ({
            id: a.id,
            question_id: a.question_id,
            student_id: a.student_id,
            student_name: a.student_name,
            selected_answer: a.selected_answer,
            is_correct: Boolean(a.is_correct),
            time_spent_seconds: Number(a.time_spent_seconds || 0),
            xp_earned: Number(a.xp_earned || 0),
            submitted_at: a.submitted_at,
          }))
        : undefined;

    if (!messagesRes.error && Array.isArray(messagesRes.data) && messagesRes.data.length > 0) {
      inspectMessageRowColumns(messagesRes.data[0]);
      if (role === 'student' && !coachProfileRow) {
        const msgCoachId = messagesRes.data.find((m: any) => isUuid(m?.coach_id))?.coach_id;
        if (isUuid(msgCoachId)) {
          const { data: fallbackCoachRow } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', msgCoachId)
            .maybeSingle();
          if (fallbackCoachRow) coachProfileRow = fallbackCoachRow;
        }
      }
    }

    const messages: CoachMessage[] | undefined =
      !messagesRes.error && Array.isArray(messagesRes.data)
        ? deduplicateAndSortMessages(messagesRes.data.map(mapMessageRow))
        : undefined;
    const messagesError =
      messagesRes.error && !isMissingSchemaError(messagesRes.error)
        ? formatUserFacingSupabaseError(
            messagesRes.error,
            'workspace.messages',
            'Mesaj geçmişi yüklenemedi.'
          )
        : undefined;

    const meetings: ParentMeeting[] | undefined =
      meetingsRes && !meetingsRes.error && Array.isArray(meetingsRes.data)
        ? meetingsRes.data.map((m: any) => ({
            id: m.id,
            student_id: m.student_id,
            parent_name: m.parent_name,
            parent_relation: m.parent_relation,
            parent_phone: m.parent_phone || undefined,
            parent_email: m.parent_email || undefined,
            meeting_date: m.meeting_date,
            meeting_time: m.meeting_time,
            method: m.method,
            purpose: m.purpose,
            pre_note: m.pre_note || undefined,
            agenda_items: m.agenda_items || '',
            status: m.status,
            discussion_summary: m.discussion_summary || undefined,
            parent_evaluation: m.parent_evaluation || undefined,
            coach_evaluation: m.coach_evaluation || undefined,
            agreed_decisions: m.agreed_decisions || undefined,
            parent_requests: m.parent_requests || undefined,
            next_steps: m.next_steps || undefined,
            next_meeting_date: m.next_meeting_date || undefined,
            requires_followup: Boolean(m.requires_followup),
            coach_name: m.coach_name || '',
            created_at: m.created_at,
            updated_at: m.updated_at,
          }))
        : undefined;

    return {
      schemaReady: true,
      resolvedStudentId: targetStudentId,
      coachStudents,
      studentPatch,
      coachPatch,
      exams,
      tasks,
      studyLogs,
      hasMoreStudyLogs,
      proofs,
      xpTransactions,
      rewards,
      rewardsError,
      claims,
      meetings,
      branchEvaluations,
      dailyQuestions,
      questionSubmissions,
      messages,
      messagesError,
    };
  } catch {
    return { schemaReady: false };
  }
}

export async function loadRewardClaimsForStudent(
  studentId: string
): Promise<{ ok: boolean; claims?: RewardClaim[]; error?: string }> {
  if (!isUuid(studentId)) {
    return { ok: false, error: 'Geçersiz öğrenci kimliği.' };
  }
  try {
    const { data, error } = await supabase
      .from('reward_claims')
      .select('*')
      .eq('student_id', studentId)
      .order('requested_at', { ascending: false });

    if (error) {
      return { ok: false, error: error.message };
    }
    const claims: RewardClaim[] = Array.isArray(data)
      ? data.map((c: any) => ({
          id: c.id,
          reward_id: c.reward_id || '',
          reward_title: c.reward_title,
          reward_category: c.reward_category,
          student_id: c.student_id,
          student_name: c.student_name,
          xp_locked: Number(c.xp_locked || 0),
          status: mapStatusFromDb(c.status),
          requested_at: c.requested_at,
          updated_at: c.updated_at,
          coach_note: c.coach_note || undefined,
          delivered_at: c.delivered_at || undefined,
          delivered_by: c.delivered_by || undefined,
        }))
      : [];
    return { ok: true, claims };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Ödül talepleri yüklenemedi.',
    };
  }
}

function mapStudyLogRow(l: any): StudyLog {
  return {
    id: l.id,
    student_id: l.student_id,
    title: l.title || undefined,
    date: l.log_date,
    start_time: l.start_time || undefined,
    end_time: l.end_time || undefined,
    subject: l.subject,
    topic: l.topic || '',
    source_name: l.source_name || undefined,
    solved_questions: Number(l.solved_questions || 0),
    correct_count: l.correct_count ?? undefined,
    wrong_count: l.wrong_count ?? undefined,
    empty_count: l.empty_count ?? undefined,
    duration_minutes: Number(l.duration_minutes || 0),
    efficiency: (l.efficiency || 4) as 1 | 2 | 3 | 4 | 5,
    difficulty: l.difficulty || 'Orta',
    notes: l.notes || '',
    proof_image_url: l.proof_image_url || undefined,
    proof_title: l.proof_title || undefined,
    xp_earned: Number(l.xp_earned || 0),
    review_status: l.review_status || 'İnceleniyor',
    coach_feedback: l.coach_feedback || undefined,
    created_at: l.created_at,
    updated_at: l.updated_at,
  };
}

export async function loadStudentStudyLogsAndProofs(studentId: string): Promise<{
  ok: boolean;
  studyLogs?: StudyLog[];
  proofs?: StudyProof[];
  hasMoreStudyLogs?: boolean;
  error?: string;
}> {
  if (!isUuid(studentId)) return { ok: false, error: 'Geçersiz öğrenci ID.' };
  try {
    const [logsRes, proofsRes] = await Promise.all([
      supabase
        .from('study_logs')
        .select('*')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(51),
      supabase
        .from('study_proofs')
        .select('*')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);
    if (logsRes.error) return { ok: false, error: logsRes.error.message };
    const rawLogs = Array.isArray(logsRes.data) ? logsRes.data : [];
    const hasMoreStudyLogs = rawLogs.length > 50;
    const studyLogs: StudyLog[] = rawLogs.slice(0, 50).map((l: any) => mapStudyLogRow(l));
    const proofs: StudyProof[] | undefined =
      !proofsRes.error && Array.isArray(proofsRes.data)
        ? proofsRes.data.map((p: any) => ({
            id: p.id,
            student_id: p.student_id,
            title: p.title,
            subject: p.subject,
            topic: p.topic || '',
            date: p.proof_date,
            status: p.status || 'İnceleniyor',
            xp_earned: Number(p.xp_earned || 0),
            image_url: p.image_url,
            coach_note: p.coach_note || undefined,
            storage_persisted: Boolean(p.storage_persisted),
            created_at: p.created_at || undefined,
            updated_at: p.updated_at || undefined,
          }))
        : undefined;
    return { ok: true, studyLogs, proofs, hasMoreStudyLogs };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Çalışma kayıtları yenilenemedi.',
    };
  }
}

export async function loadMoreStudentStudyLogs(
  studentId: string,
  beforeCreatedAtIso: string,
  pageSize = 50
): Promise<{
  ok: boolean;
  studyLogs?: StudyLog[];
  hasMore?: boolean;
  error?: string;
}> {
  if (!isUuid(studentId)) return { ok: false, error: 'Geçersiz öğrenci ID.' };
  if (!beforeCreatedAtIso) return { ok: true, studyLogs: [], hasMore: false };
  try {
    const { data, error } = await supabase
      .from('study_logs')
      .select('*')
      .eq('student_id', studentId)
      .lt('created_at', beforeCreatedAtIso)
      .order('created_at', { ascending: false })
      .limit(pageSize + 1);

    if (error) {
      return { ok: false, error: error.message };
    }
    const rows = Array.isArray(data) ? data : [];
    const hasMore = rows.length > pageSize;
    const studyLogs = rows.slice(0, pageSize).map((l: any) => mapStudyLogRow(l));
    return { ok: true, studyLogs, hasMore };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Daha fazla çalışma kaydı yüklenemedi.',
    };
  }
}

async function verifyStudentOrCoachPermission(
  studentId: string,
  actorId?: string
): Promise<{ allowed: boolean; error?: string }> {
  if (!isUuid(studentId)) {
    return { allowed: false, error: 'Geçersiz öğrenci kimliği.' };
  }
  let resolvedActorId = actorId;
  if (!resolvedActorId) {
    const { data } = await supabase.auth.getUser();
    resolvedActorId = data.user?.id;
  }
  if (!isUuid(resolvedActorId)) {
    return { allowed: false, error: 'Silme işlemi için geçerli oturum bulunamadı.' };
  }
  if (resolvedActorId === studentId) {
    return { allowed: true };
  }
  const { data: profilesData, error } = await supabase
    .from('profiles')
    .select('id, role, coach_id')
    .in('id', [resolvedActorId, studentId]);
  if (error || !Array.isArray(profilesData)) {
    return {
      allowed: false,
      error: error?.message || 'Koç-öğrenci yetkisi doğrulanamadı.',
    };
  }
  const actorProfile = profilesData.find((p: any) => p.id === resolvedActorId);
  const studentProfile = profilesData.find((p: any) => p.id === studentId);
  if (actorProfile?.role === 'coach' && studentProfile?.coach_id === resolvedActorId) {
    return { allowed: true };
  }
  return {
    allowed: false,
    error: 'Bu kaydı silme yetkiniz bulunmamaktadır.',
  };
}

function isMissingColumnOrSchemaError(error: unknown): boolean {
  return isMissingSchemaError(error) || isMissingColumnError(error);
}

async function isStorageObjectReferencedElsewhere(
  publicUrl: string,
  exclude: {
    studyLogId?: string;
    studyProofId?: string;
    studyTaskId?: string;
    frekansPostId?: string;
    frekansStoryId?: string;
    frekansReelId?: string;
  }
): Promise<{ referenced: boolean; uncertain?: boolean }> {
  try {
    const [
      logsRes,
      proofsRes,
      tasksRes,
      postsUrlRes,
      postsItemsRes,
      storiesRes,
      reelsVideoRes,
      reelsCoverRes,
      avatarRes,
      coverRes,
    ] = await Promise.all([
      supabase.from('study_logs').select('id').eq('proof_image_url', publicUrl).limit(3),
      supabase.from('study_proofs').select('id').eq('image_url', publicUrl).limit(3),
      supabase.from('study_tasks').select('id').eq('proof_image_url', publicUrl).limit(3),
      supabase.from('frekans_posts').select('id').eq('media_url', publicUrl).limit(3),
      supabase
        .from('frekans_posts')
        .select('id')
        .contains('media_items', [{ url: publicUrl }])
        .limit(3),
      supabase.from('frekans_stories').select('id').eq('media_url', publicUrl).limit(3),
      supabase.from('frekans_reels').select('id').eq('video_url', publicUrl).limit(3),
      supabase.from('frekans_reels').select('id').eq('cover_url', publicUrl).limit(3),
      supabase.from('frekans_public_profiles').select('id').eq('avatar_url', publicUrl).limit(1),
      supabase.from('frekans_public_profiles').select('id').eq('cover_url', publicUrl).limit(1),
    ]);

    const resolvedAvatarRes =
      avatarRes.error && isMissingColumnOrSchemaError(avatarRes.error)
        ? await supabase.from('profiles').select('id').eq('avatar_url', publicUrl).limit(1)
        : avatarRes;
    const resolvedCoverRes =
      coverRes.error && isMissingColumnOrSchemaError(coverRes.error)
        ? await supabase.from('profiles').select('id').eq('cover_url', publicUrl).limit(1)
        : coverRes;

    const checks = [
      logsRes,
      proofsRes,
      tasksRes,
      postsUrlRes,
      postsItemsRes,
      storiesRes,
      reelsVideoRes,
      reelsCoverRes,
      resolvedAvatarRes,
      resolvedCoverRes,
    ];
    for (const res of checks) {
      if (res.error && !isMissingColumnOrSchemaError(res.error)) {
        return { referenced: true, uncertain: true };
      }
    }

    const hasOtherLogs = (logsRes.data || []).some((r: any) => r.id !== exclude.studyLogId);
    const hasOtherProofs = (proofsRes.data || []).some((r: any) => r.id !== exclude.studyProofId);
    const hasOtherTasks = (tasksRes.data || []).some((r: any) => r.id !== exclude.studyTaskId);
    const hasOtherPostUrl = (postsUrlRes.data || []).some(
      (r: any) => r.id !== exclude.frekansPostId
    );
    const hasOtherPostItems = (postsItemsRes.data || []).some(
      (r: any) => r.id !== exclude.frekansPostId
    );
    const hasOtherStories = (storiesRes.data || []).some(
      (r: any) => r.id !== exclude.frekansStoryId
    );
    const hasOtherReels =
      (reelsVideoRes.data || []).some((r: any) => r.id !== exclude.frekansReelId) ||
      (reelsCoverRes.data || []).some((r: any) => r.id !== exclude.frekansReelId);
    const hasProfileRef =
      (avatarRes.data || []).length > 0 || (coverRes.data || []).length > 0;

    return {
      referenced:
        hasOtherLogs ||
        hasOtherProofs ||
        hasOtherTasks ||
        hasOtherPostUrl ||
        hasOtherPostItems ||
        hasOtherStories ||
        hasOtherReels ||
        hasProfileRef,
    };
  } catch {
    return { referenced: true, uncertain: true };
  }
}

export async function cleanupUploadedStorageUrls(
  urls: Array<string | undefined | null>,
  sourceLabel = 'Frekans Medyası'
): Promise<{ ok: boolean; failedCount: number; errors: string[] }> {
  const uniqueUrls = Array.from(
    new Set(
      urls
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
    )
  );
  const targets: Array<{
    bucketId: string;
    objectPath: string;
    publicUrl: string;
    sourceLabel: string;
  }> = [];

  for (const url of uniqueUrls) {
    const parsed = parseSupabasePublicStorageUrl(url);
    if (!parsed) continue;
    targets.push({
      bucketId: parsed.bucketId,
      objectPath: parsed.objectPath,
      publicUrl: url,
      sourceLabel,
    });
  }

  if (targets.length === 0) {
    return { ok: true, failedCount: 0, errors: [] };
  }

  const cleanupRes = await deleteStorageObjectsWithRetry(targets);
  if (!cleanupRes.ok) {
    console.error('[Mahfaza/storage.cleanup]', {
      sourceLabel,
      failedCount: cleanupRes.failedCount,
      errors: cleanupRes.errors,
    });
  }
  return cleanupRes;
}

async function cleanupUnreferencedStorageUrls(
  urls: Array<string | undefined | null>,
  exclude: {
    studyLogId?: string;
    studyProofId?: string;
    studyTaskId?: string;
    frekansPostId?: string;
    frekansStoryId?: string;
    frekansReelId?: string;
  },
  sourceLabel: string
): Promise<{ warning?: string; pendingCleanupQueued: boolean }> {
  const uniqueUrls = Array.from(
    new Set(
      urls
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
    )
  );

  const targets: Array<{
    bucketId: string;
    objectPath: string;
    publicUrl: string;
    sourceLabel: string;
  }> = [];

  for (const url of uniqueUrls) {
    const parsed = parseSupabasePublicStorageUrl(url);
    if (!parsed) continue;
    const refCheck = await isStorageObjectReferencedElsewhere(url, exclude);
    if (refCheck.referenced) continue;
    targets.push({
      bucketId: parsed.bucketId,
      objectPath: parsed.objectPath,
      publicUrl: url,
      sourceLabel,
    });
  }

  if (targets.length === 0) {
    return { pendingCleanupQueued: false };
  }

  const cleanupRes = await deleteStorageObjectsWithRetry(targets);
  if (!cleanupRes.ok) {
    return {
      warning:
        'Veritabanı kaydı silindi ancak depolama dosyası silinemedi. Bekleyen temizleme kuyruğuna eklendi.',
      pendingCleanupQueued: true,
    };
  }
  return { pendingCleanupQueued: false };
}

export async function deleteStudyLogSafely(
  logId: string,
  studentId: string,
  proofImageUrl?: string | null,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const logUuid = ensureUuid(logId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('study_logs')
      .select('id, proof_image_url')
      .eq('id', logUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('study_logs')
        .delete()
        .eq('id', logUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Çalışma kaydı silme yetkisi reddedildi.' };
      }
    }

    const storageRes = await cleanupUnreferencedStorageUrls(
      [existing?.proof_image_url, proofImageUrl],
      { studyLogId: logUuid },
      'Çalışma Kaydı Kanıtı'
    );
    return {
      ok: true,
      warning: storageRes.warning,
      pendingCleanupQueued: storageRes.pendingCleanupQueued,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Çalışma kaydı silinemedi.',
    };
  }
}

export async function deleteStudyProofSafely(
  proofId: string,
  studentId: string,
  imageUrl?: string | null,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const proofUuid = ensureUuid(proofId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('study_proofs')
      .select('id, image_url')
      .eq('id', proofUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('study_proofs')
        .delete()
        .eq('id', proofUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Çalışma kanıtı silme yetkisi reddedildi.' };
      }
    }

    const storageRes = await cleanupUnreferencedStorageUrls(
      [existing?.image_url, imageUrl],
      { studyProofId: proofUuid },
      'Çalışma Kanıtı'
    );
    return {
      ok: true,
      warning: storageRes.warning,
      pendingCleanupQueued: storageRes.pendingCleanupQueued,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Çalışma kanıtı silinemedi.',
    };
  }
}

export interface StorageObjectSizeEstimate {
  totalBytes: number | null;
  knownFilesCount: number;
  totalFilesCount: number;
}

export interface BulkCleanupCandidateItem {
  rowKey: string;
  kind: 'study_log' | 'proof' | 'task_proof';
  rawId: string;
  studentId: string;
  label: string;
  mediaUrl?: string;
}

export interface BulkCleanupExecutionResult {
  ok: boolean;
  mode: 'attachments_only' | 'records_and_attachments';
  dbSucceededCount: number;
  dbFailedCount: number;
  storageDeletedCount: number;
  storagePreservedCount: number;
  storageFailedCount: number;
  updatedLogIds: string[];
  deletedLogIds: string[];
  updatedProofIds: string[];
  deletedProofIds: string[];
  clearedTaskIds: string[];
  failures: Array<{ label: string; reason: string }>;
  warning?: string;
  error?: string;
}

export async function estimateStorageObjectsSizes(
  urls: Array<string | undefined | null>
): Promise<StorageObjectSizeEstimate> {
  const uniqueUrls = Array.from(
    new Set(
      urls
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
    )
  );
  const parsedItems = uniqueUrls
    .map((url) => ({ url, parsed: parseSupabasePublicStorageUrl(url) }))
    .filter(
      (entry): entry is { url: string; parsed: { bucketId: string; objectPath: string } } =>
        Boolean(entry.parsed)
    );

  if (parsedItems.length === 0) {
    return { totalBytes: null, knownFilesCount: 0, totalFilesCount: 0 };
  }

  const folderGroups = new Map<
    string,
    { bucketId: string; folderDir: string; fileNames: Set<string> }
  >();
  for (const { parsed } of parsedItems) {
    const lastSlash = parsed.objectPath.lastIndexOf('/');
    const folderDir = lastSlash > 0 ? parsed.objectPath.slice(0, lastSlash) : '';
    const fileName = lastSlash >= 0 ? parsed.objectPath.slice(lastSlash + 1) : parsed.objectPath;
    const key = `${parsed.bucketId}::${folderDir}`;
    const existing = folderGroups.get(key) || {
      bucketId: parsed.bucketId,
      folderDir,
      fileNames: new Set<string>(),
    };
    existing.fileNames.add(fileName);
    folderGroups.set(key, existing);
  }

  let totalBytes = 0;
  let knownFilesCount = 0;

  try {
    const groups = Array.from(folderGroups.values()).slice(0, 15);
    await Promise.all(
      groups.map(async (grp) => {
        try {
          const { data, error } = await supabase.storage
            .from(grp.bucketId)
            .list(grp.folderDir, { limit: 200 });
          if (error || !Array.isArray(data)) return;
          for (const entry of data) {
            if (!entry?.name || !grp.fileNames.has(entry.name)) continue;
            const rawSize = (entry as { metadata?: { size?: number } }).metadata?.size;
            if (typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize >= 0) {
              totalBytes += rawSize;
              knownFilesCount += 1;
            }
          }
        } catch {
          // Ignore size estimation error for individual folder
        }
      })
    );
  } catch {
    return {
      totalBytes: null,
      knownFilesCount: 0,
      totalFilesCount: parsedItems.length,
    };
  }

  return {
    totalBytes: knownFilesCount > 0 ? totalBytes : null,
    knownFilesCount,
    totalFilesCount: parsedItems.length,
  };
}

async function removeStorageTargetsInBatches(
  targets: Array<{
    bucketId: string;
    objectPath: string;
    publicUrl: string;
    sourceLabel: string;
  }>,
  batchSize = 50
): Promise<{ deletedCount: number; failedCount: number; errors: string[] }> {
  if (targets.length === 0) {
    return { deletedCount: 0, failedCount: 0, errors: [] };
  }

  const byBucket = new Map<
    string,
    Array<{ bucketId: string; objectPath: string; publicUrl: string; sourceLabel: string }>
  >();
  for (const t of targets) {
    const list = byBucket.get(t.bucketId) || [];
    list.push(t);
    byBucket.set(t.bucketId, list);
  }

  let deletedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const [bucketId, bucketTargets] of byBucket.entries()) {
    for (let i = 0; i < bucketTargets.length; i += batchSize) {
      const chunk = bucketTargets.slice(i, i + batchSize);
      const chunkPaths = chunk.map((c) => c.objectPath);
      try {
        const { error } = await supabase.storage.from(bucketId).remove(chunkPaths);
        if (error) {
          const msg = formatUserFacingSupabaseError(
            error,
            'storage.bulk_remove',
            error.message || 'Depolama dosyaları silinemedi.'
          );
          failedCount += chunk.length;
          errors.push(msg);
          chunk.forEach((c) => {
            enqueuePendingStorageCleanup({
              bucketId: c.bucketId,
              objectPath: c.objectPath,
              publicUrl: c.publicUrl,
              sourceLabel: c.sourceLabel,
              lastError: msg,
            });
          });
        } else {
          deletedCount += chunk.length;
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Depolama temizliği sırasında beklenmeyen hata oluştu.';
        failedCount += chunk.length;
        errors.push(msg);
        chunk.forEach((c) => {
          enqueuePendingStorageCleanup({
            bucketId: c.bucketId,
            objectPath: c.objectPath,
            publicUrl: c.publicUrl,
            sourceLabel: c.sourceLabel,
            lastError: msg,
          });
        });
      }
    }
  }

  return { deletedCount, failedCount, errors };
}

export async function bulkClearStudyAttachmentsSafely(
  items: BulkCleanupCandidateItem[],
  actorId?: string
): Promise<BulkCleanupExecutionResult> {
  const result: BulkCleanupExecutionResult = {
    ok: true,
    mode: 'attachments_only',
    dbSucceededCount: 0,
    dbFailedCount: 0,
    storageDeletedCount: 0,
    storagePreservedCount: 0,
    storageFailedCount: 0,
    updatedLogIds: [],
    deletedLogIds: [],
    updatedProofIds: [],
    deletedProofIds: [],
    clearedTaskIds: [],
    failures: [],
  };

  if (items.length === 0) {
    return result;
  }

  const distinctStudentIds = Array.from(new Set(items.map((it) => it.studentId).filter(Boolean)));
  const permByStudent = new Map<string, { allowed: boolean; error?: string }>();
  await Promise.all(
    distinctStudentIds.map(async (sid) => {
      permByStudent.set(sid, await verifyStudentOrCoachPermission(sid, actorId));
    })
  );

  const candidateUrls = new Set<string>();

  for (const item of items) {
    const perm = permByStudent.get(item.studentId);
    if (!perm?.allowed) {
      result.dbFailedCount += 1;
      result.failures.push({
        label: item.label,
        reason: perm?.error || 'Bu öğrencinin kaydı üzerinde yetkiniz bulunmuyor.',
      });
      continue;
    }

    try {
      if (item.kind === 'study_log') {
        const logUuid = ensureUuid(item.rawId);
        const { data: existing } = await supabase
          .from('study_logs')
          .select('id, proof_image_url')
          .eq('id', logUuid)
          .eq('student_id', item.studentId)
          .maybeSingle();

        const resolvedUrl = existing?.proof_image_url || item.mediaUrl || '';
        const { data: updated, error: updErr } = await supabase
          .from('study_logs')
          .update({ proof_image_url: null, proof_title: null })
          .eq('id', logUuid)
          .eq('student_id', item.studentId)
          .select('id');

        if (updErr) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: formatUserFacingSupabaseError(updErr, 'study_logs.clear_attachment'),
          });
          continue;
        }
        if (!updated || updated.length === 0) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: 'Çalışma kaydı bulunamadı veya güncelleme yetkisi reddedildi.',
          });
          continue;
        }

        result.dbSucceededCount += 1;
        result.updatedLogIds.push(item.rawId);
        if (resolvedUrl) candidateUrls.add(resolvedUrl.trim());

        // Sync any linked study_proofs record so no stale file reference remains
        const shadowProofUuid = ensureUuid(`prf-${item.rawId}`);
        const { data: shadowCleared } = await supabase
          .from('study_proofs')
          .update({ image_url: '', storage_persisted: false })
          .eq('id', shadowProofUuid)
          .eq('student_id', item.studentId)
          .select('id');
        if (Array.isArray(shadowCleared) && shadowCleared.length > 0) {
          result.updatedProofIds.push(`prf-${item.rawId}`);
        }
        if (resolvedUrl) {
          const { data: sameUrlProofs } = await supabase
            .from('study_proofs')
            .update({ image_url: '', storage_persisted: false })
            .eq('student_id', item.studentId)
            .eq('image_url', resolvedUrl)
            .select('id');
          if (Array.isArray(sameUrlProofs)) {
            sameUrlProofs.forEach((row: { id?: string }) => {
              if (row.id) result.updatedProofIds.push(row.id);
            });
          }
        }
      } else if (item.kind === 'proof') {
        const proofUuid = ensureUuid(item.rawId);
        const { data: existing } = await supabase
          .from('study_proofs')
          .select('id, image_url')
          .eq('id', proofUuid)
          .eq('student_id', item.studentId)
          .maybeSingle();

        const resolvedUrl = existing?.image_url || item.mediaUrl || '';
        const { data: updated, error: updErr } = await supabase
          .from('study_proofs')
          .update({ image_url: '', storage_persisted: false })
          .eq('id', proofUuid)
          .eq('student_id', item.studentId)
          .select('id');

        if (updErr) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: formatUserFacingSupabaseError(updErr, 'study_proofs.clear_attachment'),
          });
          continue;
        }
        if (!updated || updated.length === 0) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: 'Kanıt kaydı bulunamadı veya güncelleme yetkisi reddedildi.',
          });
          continue;
        }

        result.dbSucceededCount += 1;
        result.updatedProofIds.push(item.rawId);
        if (resolvedUrl) {
          candidateUrls.add(resolvedUrl.trim());
          // Keep study_logs academic fields intact, only clear stale attachment link
          const { data: syncedLogs } = await supabase
            .from('study_logs')
            .update({ proof_image_url: null, proof_title: null })
            .eq('student_id', item.studentId)
            .eq('proof_image_url', resolvedUrl)
            .select('id');
          if (Array.isArray(syncedLogs)) {
            syncedLogs.forEach((row: { id?: string }) => {
              if (row.id) result.updatedLogIds.push(row.id);
            });
          }
        }
      } else if (item.kind === 'task_proof') {
        const taskUuid = ensureUuid(item.rawId);
        const { data: existing } = await supabase
          .from('study_tasks')
          .select('id, proof_image_url')
          .eq('id', taskUuid)
          .eq('student_id', item.studentId)
          .maybeSingle();

        const resolvedUrl = existing?.proof_image_url || item.mediaUrl || '';
        const { data: updated, error: updErr } = await supabase
          .from('study_tasks')
          .update({ proof_image_url: null })
          .eq('id', taskUuid)
          .eq('student_id', item.studentId)
          .select('id');

        if (updErr) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: formatUserFacingSupabaseError(updErr, 'study_tasks.clear_attachment'),
          });
          continue;
        }
        if (!updated || updated.length === 0) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: 'Görev kaydı bulunamadı veya güncelleme yetkisi reddedildi.',
          });
          continue;
        }

        result.dbSucceededCount += 1;
        result.clearedTaskIds.push(item.rawId);
        if (resolvedUrl) candidateUrls.add(resolvedUrl.trim());
      }
    } catch (err: unknown) {
      result.dbFailedCount += 1;
      result.failures.push({
        label: item.label,
        reason: err instanceof Error ? err.message : 'Ek temizlenirken veritabanı hatası oluştu.',
      });
    }
  }

  // Safely delete Storage files only if no remaining record anywhere references them
  const storageTargets: Array<{
    bucketId: string;
    objectPath: string;
    publicUrl: string;
    sourceLabel: string;
  }> = [];

  for (const url of candidateUrls) {
    const parsed = parseSupabasePublicStorageUrl(url);
    if (!parsed) continue;
    const refCheck = await isStorageObjectReferencedElsewhere(url, {});
    if (refCheck.referenced) {
      result.storagePreservedCount += 1;
      continue;
    }
    storageTargets.push({
      bucketId: parsed.bucketId,
      objectPath: parsed.objectPath,
      publicUrl: url,
      sourceLabel: 'Toplu Ek Temizliği',
    });
  }

  if (storageTargets.length > 0) {
    const storageRes = await removeStorageTargetsInBatches(storageTargets, 50);
    result.storageDeletedCount = storageRes.deletedCount;
    result.storageFailedCount = storageRes.failedCount;
    if (storageRes.failedCount > 0) {
      result.warning = storageRes.errors[0] || 'Bazı depolama dosyaları silinemedi.';
    }
  }

  result.ok = result.dbFailedCount === 0 && result.storageFailedCount === 0;
  if (!result.ok && result.dbFailedCount > 0 && result.dbSucceededCount === 0) {
    result.error = result.failures[0]?.reason || 'Seçili ekler temizlenemedi.';
  }
  return result;
}

export async function bulkDeleteStudyRecordsAndAttachmentsSafely(
  items: BulkCleanupCandidateItem[],
  actorId?: string
): Promise<BulkCleanupExecutionResult> {
  const result: BulkCleanupExecutionResult = {
    ok: true,
    mode: 'records_and_attachments',
    dbSucceededCount: 0,
    dbFailedCount: 0,
    storageDeletedCount: 0,
    storagePreservedCount: 0,
    storageFailedCount: 0,
    updatedLogIds: [],
    deletedLogIds: [],
    updatedProofIds: [],
    deletedProofIds: [],
    clearedTaskIds: [],
    failures: [],
  };

  if (items.length === 0) {
    return result;
  }

  const distinctStudentIds = Array.from(new Set(items.map((it) => it.studentId).filter(Boolean)));
  const permByStudent = new Map<string, { allowed: boolean; error?: string }>();
  await Promise.all(
    distinctStudentIds.map(async (sid) => {
      permByStudent.set(sid, await verifyStudentOrCoachPermission(sid, actorId));
    })
  );

  const selectedLogIds = new Set(
    items.filter((i) => i.kind === 'study_log').map((i) => ensureUuid(i.rawId))
  );
  const candidateUrls = new Set<string>();

  for (const item of items) {
    const perm = permByStudent.get(item.studentId);
    if (!perm?.allowed) {
      result.dbFailedCount += 1;
      result.failures.push({
        label: item.label,
        reason: perm?.error || 'Bu öğrencinin kaydını silme yetkiniz bulunmuyor.',
      });
      continue;
    }

    try {
      if (item.kind === 'study_log') {
        const logUuid = ensureUuid(item.rawId);
        const { data: existing } = await supabase
          .from('study_logs')
          .select('id, proof_image_url')
          .eq('id', logUuid)
          .eq('student_id', item.studentId)
          .maybeSingle();

        const resolvedUrl = existing?.proof_image_url || item.mediaUrl || '';
        const { data: deleted, error: delErr } = await supabase
          .from('study_logs')
          .delete()
          .eq('id', logUuid)
          .eq('student_id', item.studentId)
          .select('id');

        if (delErr) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: formatUserFacingSupabaseError(delErr, 'study_logs.bulk_delete'),
          });
          continue;
        }
        if (!deleted || deleted.length === 0) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: 'Çalışma kaydı bulunamadı veya silme yetkisi reddedildi.',
          });
          continue;
        }

        result.dbSucceededCount += 1;
        result.deletedLogIds.push(item.rawId);
        if (resolvedUrl) candidateUrls.add(resolvedUrl.trim());

        // Remove only the auto-paired attachment proof shadow (`prf-${log.id}`) if it exists
        const shadowProofUuid = ensureUuid(`prf-${item.rawId}`);
        const { data: deletedShadow } = await supabase
          .from('study_proofs')
          .delete()
          .eq('id', shadowProofUuid)
          .eq('student_id', item.studentId)
          .select('id');
        if (Array.isArray(deletedShadow) && deletedShadow.length > 0) {
          result.deletedProofIds.push(`prf-${item.rawId}`);
        }
      } else if (item.kind === 'proof') {
        const proofUuid = ensureUuid(item.rawId);
        const { data: existing } = await supabase
          .from('study_proofs')
          .select('id, image_url')
          .eq('id', proofUuid)
          .eq('student_id', item.studentId)
          .maybeSingle();

        const resolvedUrl = existing?.image_url || item.mediaUrl || '';
        const { data: deleted, error: delErr } = await supabase
          .from('study_proofs')
          .delete()
          .eq('id', proofUuid)
          .eq('student_id', item.studentId)
          .select('id');

        if (delErr) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: formatUserFacingSupabaseError(delErr, 'study_proofs.bulk_delete'),
          });
          continue;
        }
        if (!deleted || deleted.length === 0) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: 'Kanıt kaydı bulunamadı veya silme yetkisi reddedildi.',
          });
          continue;
        }

        result.dbSucceededCount += 1;
        result.deletedProofIds.push(item.rawId);
        if (resolvedUrl) {
          candidateUrls.add(resolvedUrl.trim());
          // Clear dead URL on un-deleted study_logs of the same student while preserving those study logs
          const { data: unDeletedLogs } = await supabase
            .from('study_logs')
            .select('id')
            .eq('student_id', item.studentId)
            .eq('proof_image_url', resolvedUrl);
          if (Array.isArray(unDeletedLogs)) {
            for (const row of unDeletedLogs) {
              if (!row?.id || selectedLogIds.has(row.id)) continue;
              const { error: clearErr } = await supabase
                .from('study_logs')
                .update({ proof_image_url: null, proof_title: null })
                .eq('id', row.id)
                .eq('student_id', item.studentId);
              if (!clearErr) {
                result.updatedLogIds.push(row.id);
              }
            }
          }
        }
      } else if (item.kind === 'task_proof') {
        // Strict safeguard: tasks are NEVER deleted from Study Review Desk; only their proof attachment is cleared
        const taskUuid = ensureUuid(item.rawId);
        const { data: existing } = await supabase
          .from('study_tasks')
          .select('id, proof_image_url')
          .eq('id', taskUuid)
          .eq('student_id', item.studentId)
          .maybeSingle();

        const resolvedUrl = existing?.proof_image_url || item.mediaUrl || '';
        const { data: updated, error: updErr } = await supabase
          .from('study_tasks')
          .update({ proof_image_url: null })
          .eq('id', taskUuid)
          .eq('student_id', item.studentId)
          .select('id');

        if (updErr) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: formatUserFacingSupabaseError(updErr, 'study_tasks.clear_attachment'),
          });
          continue;
        }
        if (!updated || updated.length === 0) {
          result.dbFailedCount += 1;
          result.failures.push({
            label: item.label,
            reason: 'Görev kaydı bulunamadı veya güncelleme yetkisi reddedildi.',
          });
          continue;
        }

        result.dbSucceededCount += 1;
        result.clearedTaskIds.push(item.rawId);
        if (resolvedUrl) candidateUrls.add(resolvedUrl.trim());
      }
    } catch (err: unknown) {
      result.dbFailedCount += 1;
      result.failures.push({
        label: item.label,
        reason: err instanceof Error ? err.message : 'Kayıt silinirken veritabanı hatası oluştu.',
      });
    }
  }

  const storageTargets: Array<{
    bucketId: string;
    objectPath: string;
    publicUrl: string;
    sourceLabel: string;
  }> = [];

  for (const url of candidateUrls) {
    const parsed = parseSupabasePublicStorageUrl(url);
    if (!parsed) continue;
    const refCheck = await isStorageObjectReferencedElsewhere(url, {});
    if (refCheck.referenced) {
      result.storagePreservedCount += 1;
      continue;
    }
    storageTargets.push({
      bucketId: parsed.bucketId,
      objectPath: parsed.objectPath,
      publicUrl: url,
      sourceLabel: 'Toplu Kayıt ve Ek Silme',
    });
  }

  if (storageTargets.length > 0) {
    const storageRes = await removeStorageTargetsInBatches(storageTargets, 50);
    result.storageDeletedCount = storageRes.deletedCount;
    result.storageFailedCount = storageRes.failedCount;
    if (storageRes.failedCount > 0) {
      result.warning = storageRes.errors[0] || 'Bazı depolama dosyaları silinemedi.';
    }
  }

  result.ok = result.dbFailedCount === 0 && result.storageFailedCount === 0;
  if (!result.ok && result.dbFailedCount > 0 && result.dbSucceededCount === 0) {
    result.error = result.failures[0]?.reason || 'Seçili kayıtlar silinemedi.';
  }
  return result;
}

export async function deleteExamResultSafely(
  examId: string,
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const examUuid = ensureUuid(examId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('exam_results')
      .select('id')
      .eq('id', examUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      await supabase
        .from('exam_branch_scores')
        .delete()
        .eq('exam_id', examUuid)
        .eq('student_id', studentId);

      const { data: deleted, error: delError } = await supabase
        .from('exam_results')
        .delete()
        .eq('id', examUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Deneme sonucu silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Deneme sonucu silinemedi.',
    };
  }
}

export async function deleteStudyTaskSafely(
  taskId: string,
  studentId: string,
  proofImageUrl?: string | null,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const taskUuid = ensureUuid(taskId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('study_tasks')
      .select('id, proof_image_url')
      .eq('id', taskUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('study_tasks')
        .delete()
        .eq('id', taskUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Görev silme yetkisi reddedildi.' };
      }
    }

    const storageRes = await cleanupUnreferencedStorageUrls(
      [existing?.proof_image_url, proofImageUrl],
      { studyTaskId: taskUuid },
      'Görev Kanıtı'
    );
    return {
      ok: true,
      warning: storageRes.warning,
      pendingCleanupQueued: storageRes.pendingCleanupQueued,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Görev silinemedi.',
    };
  }
}

export async function deleteParentMeetingSafely(
  meetingId: string,
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const meetingUuid = ensureUuid(meetingId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('meetings')
      .select('id')
      .eq('id', meetingUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('meetings')
        .delete()
        .eq('id', meetingUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Veli görüşmesi silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Veli görüşmesi silinemedi.',
    };
  }
}

export async function deleteBranchEvaluationSafely(
  evalId: string,
  branchId: string,
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const evalUuid = ensureUuid(evalId);
  try {
    let existingId: string | null = null;
    const { data: byId, error: byIdErr } = await supabase
      .from('branch_teacher_evaluations')
      .select('id')
      .eq('id', evalUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (byIdErr && !isMissingSchemaError(byIdErr)) {
      return { ok: false, error: byIdErr.message };
    }
    if (byId?.id) {
      existingId = byId.id;
    } else if (branchId) {
      const { data: byBranch, error: byBranchErr } = await supabase
        .from('branch_teacher_evaluations')
        .select('id')
        .eq('branch_id', branchId)
        .eq('student_id', studentId)
        .maybeSingle();

      if (byBranchErr && !isMissingSchemaError(byBranchErr)) {
        return { ok: false, error: byBranchErr.message };
      }
      if (byBranch?.id) {
        existingId = byBranch.id;
      }
    }

    if (existingId) {
      const { data: deleted, error: delError } = await supabase
        .from('branch_teacher_evaluations')
        .delete()
        .eq('id', existingId)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Branş değerlendirmesi silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Branş değerlendirmesi silinemedi.',
    };
  }
}

export async function deleteRewardClaimSafely(
  claimId: string,
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const claimUuid = ensureUuid(claimId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('reward_claims')
      .select('id')
      .eq('id', claimUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('reward_claims')
        .delete()
        .eq('id', claimUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Ödül talebi silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Ödül talebi silinemedi.',
    };
  }
}

export async function deleteXpTransactionSafely(
  txId: string,
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const txUuid = ensureUuid(txId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('xp_transactions')
      .select('id')
      .eq('id', txUuid)
      .eq('user_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return { ok: false, error: fetchError.message };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('xp_transactions')
        .delete()
        .eq('id', txUuid)
        .eq('user_id', studentId)
        .select('id');

      if (delError) {
        return { ok: false, error: delError.message };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'XP işlem kaydı silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'XP işlem kaydı silinemedi.',
    };
  }
}

export async function deleteMessageSafely(
  messageId: string,
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  const msgUuid = ensureUuid(messageId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('messages')
      .select('id')
      .eq('id', msgUuid)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          fetchError,
          'messages.delete_fetch',
          'Mesaj kaydı doğrulanamadı.'
        ),
      };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('messages')
        .delete()
        .eq('id', msgUuid)
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(delError, 'messages.delete', 'Mesaj silinemedi.'),
        };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Mesaj silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(err, 'messages.delete_catch', 'Mesaj silinemedi.'),
    };
  }
}

export async function deleteAllMessagesForStudentSafely(
  studentId: string,
  actorId?: string
): Promise<SafeDeleteResult> {
  const perm = await verifyStudentOrCoachPermission(studentId, actorId);
  if (!perm.allowed) {
    return { ok: false, error: perm.error };
  }

  try {
    const { data: existingRows, error: fetchError } = await supabase
      .from('messages')
      .select('id')
      .eq('student_id', studentId);

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          fetchError,
          'messages.clear_fetch',
          'Mesaj geçmişi doğrulanamadı.'
        ),
      };
    }

    if (existingRows && existingRows.length > 0) {
      const { data: deleted, error: delError } = await supabase
        .from('messages')
        .delete()
        .eq('student_id', studentId)
        .select('id');

      if (delError) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            delError,
            'messages.clear',
            'Sohbet geçmişi temizlenemedi.'
          ),
        };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Sohbet geçmişini silme yetkisi reddedildi.' };
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'messages.clear_catch',
        'Sohbet geçmişi temizlenemedi.'
      ),
    };
  }
}

async function runSilent(op: () => PromiseLike<unknown>): Promise<void> {
  try {
    await op();
  } catch {
    // Table may not exist yet (PGRST205) or demo mode — fail silently without crashing UI
  }
}

export async function persistProfileUpdate(
  userId: string,
  patch: Partial<StudentProfile> | Partial<CoachProfile>,
  role?: UserRole
): Promise<void> {
  if (!isUuid(userId)) return;
  const payload: Record<string, any> = {
    id: userId,
    updated_at: new Date().toISOString(),
  };
  if (role) payload.role = role;
  if ('full_name' in patch && patch.full_name !== undefined) payload.full_name = patch.full_name;
  if ('username' in patch && patch.username !== undefined) payload.username = patch.username;
  if ('bio' in patch && patch.bio !== undefined) payload.bio = patch.bio;
  if ('avatar_url' in patch && patch.avatar_url !== undefined) payload.avatar_url = patch.avatar_url;
  if ('cover_url' in patch && patch.cover_url !== undefined) payload.cover_url = patch.cover_url;
  if ('email' in patch && patch.email !== undefined) payload.email = patch.email;
  if ('exam_type' in patch && patch.exam_type !== undefined) payload.exam_type = patch.exam_type;
  if ('ayt_field' in patch && patch.ayt_field !== undefined) payload.ayt_field = patch.ayt_field;
  if ('target_university' in patch && patch.target_university !== undefined)
    payload.target_university = patch.target_university;
  if ('target_department' in patch && patch.target_department !== undefined)
    payload.target_department = patch.target_department;
  if ('target_score' in patch && patch.target_score !== undefined)
    payload.target_score = patch.target_score;
  if ('visibility' in patch && patch.visibility !== undefined)
    payload.visibility = patch.visibility;
  if ('hero_name' in patch && patch.hero_name !== undefined)
    payload.hero_name = patch.hero_name;
  if ('hero_avatar' in patch && patch.hero_avatar !== undefined)
    payload.hero_avatar = patch.hero_avatar;
  if ('leaderboard_visibility' in patch && patch.leaderboard_visibility !== undefined)
    payload.leaderboard_visibility = patch.leaderboard_visibility;
  if ('title' in patch && patch.title !== undefined) payload.title = patch.title;
  if ('specialties' in patch && patch.specialties !== undefined)
    payload.specialties = patch.specialties;
  if ('education' in patch && patch.education !== undefined) payload.education = patch.education;
  if ('working_hours' in patch && patch.working_hours !== undefined)
    payload.working_hours = patch.working_hours;

  const optionalHeroCols = ['hero_name', 'hero_avatar', 'leaderboard_visibility'];
  const workingPayload = { ...payload };
  await runSilent(async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { error } = await supabase
        .from('profiles')
        .upsert(workingPayload, { onConflict: 'id' });
      if (!error) return;
      if (isMissingColumnError(error)) {
        const missingCol = extractMissingColumnFromError(error);
        const removable =
          missingCol && optionalHeroCols.includes(missingCol)
            ? missingCol
            : optionalHeroCols.find((col) => col in workingPayload);
        if (removable && removable in workingPayload) {
          delete workingPayload[removable];
          continue;
        }
      }
      return;
    }
  });
}

export async function persistProfileXpBalances(
  studentId: string,
  balances: {
    xp?: number;
    earned_xp_total?: number;
    blocked_xp?: number;
    weekly_xp?: number;
    gold?: number;
    streak_days?: number;
    league?: string;
  }
): Promise<PersistResult> {
  if (!isUuid(studentId)) {
    return { ok: false, stage: 'auth', error: 'Geçersiz öğrenci profili kimliği.' };
  }
  try {
    const { error } = await supabase
      .from('profiles')
      .update({
        ...balances,
        updated_at: new Date().toISOString(),
      })
      .eq('id', studentId);
    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(
          error,
          'profiles.xp_update',
          'XP bakiyesi güncellenemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'profiles.xp_update_catch',
        'XP bakiyesi güncellenemedi.'
      ),
    };
  }
}

const ALLOWED_XP_SOURCES: ReadonlySet<XpTransaction['source']> = new Set([
  'odak_oturumu',
  'gunluk_hedef',
  'haftalik_program',
  'koc_gorevi',
  'calisma_kaydi',
  'deneme_girisi',
  'odul_bloke',
  'odul_iade',
  'odul_tamamlandi',
  'koc_xp_ekleme',
  'koc_xp_geri_alma',
  'super_admin_xp_adjust',
  'xp_topup',
  'character_shop',
]);

export function mapXpTransactionRow(row: any): XpTransaction {
  const rawSource = String(row?.source || row?.transaction_type || '').trim();
  const amount = Math.round(Number(row?.amount ?? row?.xp_delta ?? 0)) || 0;
  const normalizedSource: XpTransaction['source'] = ALLOWED_XP_SOURCES.has(
    rawSource as XpTransaction['source']
  )
    ? (rawSource as XpTransaction['source'])
    : amount >= 0
    ? 'koc_xp_ekleme'
    : 'koc_xp_geri_alma';

  const decoded = decodeXpLabelWithMeta(
    String(row?.label || row?.description || row?.reason || 'XP İşlemi'),
    row?.description ? String(row.description) : undefined
  );

  return {
    id: String(row?.id || ensureUuid(`xp-${Date.now()}`)),
    user_id: row?.user_id ? String(row.user_id) : undefined,
    action_key: String(row?.action_key || row?.id || ''),
    source: normalizedSource,
    label: decoded.cleanLabel,
    amount,
    created_at: String(row?.created_at || new Date().toISOString()),
    ...decoded.meta,
  };
}

export function normalizeXpTransactionPayload(
  userId: string,
  tx: Partial<XpTransaction> & { amount: number }
): {
  id: string;
  user_id: string;
  action_key: string;
  source: XpTransaction['source'];
  label: string;
  amount: number;
  created_at: string;
} {
  const safeAmount = Math.round(Number(tx.amount || 0));
  const rawSource = tx.source;
  const source: XpTransaction['source'] =
    rawSource && ALLOWED_XP_SOURCES.has(rawSource)
      ? rawSource
      : safeAmount >= 0
      ? 'koc_xp_ekleme'
      : 'koc_xp_geri_alma';
  const id = ensureUuid(tx.id);
  const action_key = (tx.action_key || id).trim();
  const encodedLabel = encodeXpLabelWithMeta(tx.label || 'XP İşlemi', tx).slice(0, 520);
  const created_at =
    tx.created_at && !Number.isNaN(Date.parse(tx.created_at))
      ? new Date(tx.created_at).toISOString()
      : new Date().toISOString();

  return {
    id,
    user_id: userId,
    action_key,
    source,
    label: encodedLabel,
    amount: safeAmount,
    created_at,
  };
}

function extractMissingColumnFromError(error: any): string | null {
  const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  const pgrstMatch = text.match(/could not find the '([^']+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = text.match(/column "([^"]+)" of relation/i);
  if (pgMatch?.[1]) return pgMatch[1];
  const genericMatch = text.match(/column (?:[a-z0-9_]+\.)?([a-z0-9_]+) does not exist/i);
  if (genericMatch?.[1]) return genericMatch[1];
  return null;
}

const XP_TX_OPTIONAL_COLS = ['source', 'label', 'action_key', 'created_at'] as const;

/**
 * Tek kanonik XP Defteri Adaptörü (Canonical XP Ledger Adapter).
 * Tüm modüller (App.tsx, commercialService.ts vb.) xp_transactions yazımlarını bu fonksiyon üzerinden yapar.
 * Eski veritabanlarında opsiyonel kolon eksikliğinde (42703/PGRST204) yalnızca eksik kolonu uyarlar;
 * zorunlu alanları (user_id, amount) veya auth/RLS hatalarını asla gizlemez.
 */
export async function persistXpTransaction(
  userId: string,
  tx: XpTransaction
): Promise<PersistResult<XpTransaction>> {
  if (!isUuid(userId)) {
    return { ok: false, stage: 'auth', error: 'Geçersiz kullanıcı kimliği.' };
  }
  if (!Number.isFinite(Number(tx.amount))) {
    return { ok: false, stage: 'validation', error: 'Geçersiz XP tutarı.' };
  }

  const canonical = normalizeXpTransactionPayload(userId, tx);
  const workingPayload: Record<string, any> = { ...canonical };
  let useUpsert = true;

  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const tableQuery = supabase.from('xp_transactions') as any;
      const res =
        useUpsert && typeof tableQuery.upsert === 'function' && 'action_key' in workingPayload
          ? await tableQuery.upsert(workingPayload, {
              onConflict: 'user_id,action_key',
              ignoreDuplicates: true,
            })
          : await tableQuery.insert(workingPayload);

      const error = res?.error;
      if (!error) {
        return {
          ok: true,
          data: {
            id: canonical.id,
            action_key: canonical.action_key,
            source: canonical.source,
            label: canonical.label,
            amount: canonical.amount,
            created_at: canonical.created_at,
          },
        };
      }

      const code = String((error as { code?: string }).code || '');
      const msgLower = String(error.message || '').toLowerCase();

      // Legacy DB lacking unique index on (user_id, action_key)
      if (useUpsert && (code === '42P10' || msgLower.includes('no unique or exclusion constraint'))) {
        useUpsert = false;
        continue;
      }

      // Duplicate key when inserting idempotently
      if (code === '23505') {
        return {
          ok: true,
          data: {
            id: canonical.id,
            action_key: canonical.action_key,
            source: canonical.source,
            label: canonical.label,
            amount: canonical.amount,
            created_at: canonical.created_at,
          },
        };
      }

      if (isMissingColumnError(error)) {
        const missingCol = extractMissingColumnFromError(error);
        const removable =
          missingCol && XP_TX_OPTIONAL_COLS.includes(missingCol as any)
            ? missingCol
            : XP_TX_OPTIONAL_COLS.find((c) => c in workingPayload);
        if (removable && removable in workingPayload) {
          console.warn(
            `[Mahfaza/xp_transactions.schema_adapt] Eski şemada "${removable}" kolonu eksik; uyumlu alt kümeyle yeniden deneniyor.`
          );
          delete workingPayload[removable];
          if (removable === 'action_key') {
            useUpsert = false;
          }
          continue;
        }
      }

      return {
        ok: false,
        code: code || undefined,
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'xp_transactions.persist',
          'XP işlem kaydı veritabanına yazılamadı.'
        ),
      };
    }

    return {
      ok: false,
      stage: 'database',
      error: 'XP işlem kaydı veritabanı şema uyumu nedeniyle tamamlanamadı.',
    };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'xp_transactions.persist_catch',
        'XP işlem kaydı veritabanına yazılamadı.'
      ),
    };
  }
}

export interface CoachPortfolioBundle {
  exams: ExamResult[];
  tasks: StudyTask[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  meetings: ParentMeeting[];
  branchEvaluations: BranchTeacherEvaluation[];
  xpTransactions: XpTransaction[];
  claims: RewardClaim[];
}

export async function loadCoachPortfolioBundle(
  studentIds: string[]
): Promise<CoachPortfolioBundle> {
  const validIds = Array.from(new Set(studentIds.filter((id) => isUuid(id))));
  if (validIds.length === 0) {
    return {
      exams: [],
      tasks: [],
      studyLogs: [],
      proofs: [],
      meetings: [],
      branchEvaluations: [],
      xpTransactions: [],
      claims: [],
    };
  }

  try {
    const [
      examsRes,
      branchesRes,
      tasksRes,
      logsRes,
      proofsRes,
      meetingsRes,
      branchEvalRes,
      xpTxRes,
      claimsRes,
    ] = await Promise.all([
      supabase
        .from('exam_results')
        .select('*')
        .in('student_id', validIds)
        .order('exam_date', { ascending: false })
        .limit(400),
      supabase
        .from('exam_branch_scores')
        .select('*')
        .in('student_id', validIds)
        .limit(2000),
      supabase
        .from('study_tasks')
        .select('*')
        .in('student_id', validIds)
        .order('due_date', { ascending: false })
        .limit(1000),
      supabase
        .from('study_logs')
        .select('*')
        .in('student_id', validIds)
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('study_proofs')
        .select('*')
        .in('student_id', validIds)
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('meetings')
        .select('*')
        .in('student_id', validIds)
        .order('meeting_date', { ascending: false })
        .limit(400),
      supabase
        .from('branch_teacher_evaluations')
        .select('*')
        .in('student_id', validIds)
        .limit(400),
      supabase
        .from('xp_transactions')
        .select('*')
        .in('user_id', validIds)
        .order('created_at', { ascending: false })
        .limit(400),
      supabase
        .from('reward_claims')
        .select('*')
        .in('student_id', validIds)
        .order('requested_at', { ascending: false })
        .limit(400),
    ]);

    const branchMap = new Map<string, BranchScore[]>();
    if (!branchesRes.error && Array.isArray(branchesRes.data)) {
      branchesRes.data.forEach((b: any) => {
        const list = branchMap.get(b.exam_id) || [];
        list.push({
          subjectId: b.subject_id,
          subjectName: b.subject_name,
          questionCount: Number(b.question_count || 0),
          correct: Number(b.correct_count || 0),
          wrong: Number(b.wrong_count || 0),
          empty: Number(b.empty_count || 0),
          net: Number(b.net || 0),
          accuracyPercent: Number(b.accuracy_percent || 0),
        });
        branchMap.set(b.exam_id, list);
      });
    }

    const exams: ExamResult[] =
      !examsRes.error && Array.isArray(examsRes.data)
        ? examsRes.data.map((r: any) => ({
            id: r.id,
            student_id: r.student_id,
            exam_name: r.exam_name,
            date: r.exam_date,
            exam_family: r.exam_family,
            session_label: r.session_label || '',
            ayt_field: r.ayt_field || undefined,
            publisher: r.publisher || undefined,
            notes: r.notes || undefined,
            total_questions: Number(r.total_questions || 0),
            total_correct: Number(r.total_correct || 0),
            total_wrong: Number(r.total_wrong || 0),
            total_empty: Number(r.total_empty || 0),
            total_net: Number(r.total_net || 0),
            target_net: Number(r.target_net || 0),
            branches: branchMap.get(r.id) || [],
            subjects_net: (r.subjects_net as Record<string, number>) || {},
            created_by_role: r.entered_by_role === 'coach' ? 'coach' : 'student',
            created_by_name: r.created_by_name || '',
            created_at: r.created_at,
            updated_at: r.updated_at,
            coach_note: r.coach_note || undefined,
            ranking: r.ranking ?? undefined,
          }))
        : [];

    const tasks: StudyTask[] =
      !tasksRes.error && Array.isArray(tasksRes.data)
        ? tasksRes.data.map((t: any) => mapStudyTaskRow(t))
        : [];

    const studyLogs: StudyLog[] =
      !logsRes.error && Array.isArray(logsRes.data)
        ? logsRes.data.map((l: any) => mapStudyLogRow(l))
        : [];

    const proofs: StudyProof[] =
      !proofsRes.error && Array.isArray(proofsRes.data)
        ? proofsRes.data.map((p: any) => ({
            id: p.id,
            student_id: p.student_id,
            title: p.title,
            subject: p.subject,
            topic: p.topic || '',
            date: p.proof_date,
            status: p.status || 'İnceleniyor',
            xp_earned: Number(p.xp_earned || 0),
            image_url: p.image_url,
            coach_note: p.coach_note || undefined,
            storage_persisted: Boolean(p.storage_persisted),
            created_at: p.created_at || undefined,
            updated_at: p.updated_at || undefined,
          }))
        : [];

    const meetings: ParentMeeting[] =
      !meetingsRes.error && Array.isArray(meetingsRes.data)
        ? meetingsRes.data.map((m: any) => ({
            id: m.id,
            student_id: m.student_id,
            parent_name: m.parent_name,
            parent_relation: m.parent_relation,
            parent_phone: m.parent_phone || undefined,
            parent_email: m.parent_email || undefined,
            meeting_date: m.meeting_date,
            meeting_time: m.meeting_time,
            method: m.method,
            purpose: m.purpose,
            pre_note: m.pre_note || undefined,
            agenda_items: m.agenda_items || '',
            status: m.status,
            discussion_summary: m.discussion_summary || undefined,
            parent_evaluation: m.parent_evaluation || undefined,
            coach_evaluation: m.coach_evaluation || undefined,
            agreed_decisions: m.agreed_decisions || undefined,
            parent_requests: m.parent_requests || undefined,
            next_steps: m.next_steps || undefined,
            next_meeting_date: m.next_meeting_date || undefined,
            requires_followup: Boolean(m.requires_followup),
            coach_name: m.coach_name || '',
            created_at: m.created_at,
            updated_at: m.updated_at,
          }))
        : [];

    const branchEvaluations: BranchTeacherEvaluation[] =
      !branchEvalRes.error && Array.isArray(branchEvalRes.data)
        ? branchEvalRes.data.map((e: any) => ({
            id: e.id,
            student_id: e.student_id,
            branch_id: e.branch_id,
            branch_name: e.branch_name,
            exam_scope_label: e.exam_scope_label || '',
            teacher_name: e.teacher_name || '',
            teacher_title: e.teacher_title || undefined,
            teacher_email: e.teacher_email || undefined,
            teacher_notes: e.teacher_notes || undefined,
            meeting_date: e.meeting_date || undefined,
            criteria: e.criteria || {},
            strengths: e.strengths || '',
            weaknesses: e.weaknesses || '',
            recommendations: e.recommendations || '',
            next_term_goal: e.next_term_goal || '',
            general_comment: e.general_comment || '',
            evaluator_name: e.evaluator_name || '',
            evaluated_at: e.evaluated_at,
          }))
        : [];

    const xpTransactions: XpTransaction[] =
      !xpTxRes.error && Array.isArray(xpTxRes.data)
        ? xpTxRes.data.map(mapXpTransactionRow)
        : [];

    const claims: RewardClaim[] =
      !claimsRes.error && Array.isArray(claimsRes.data)
        ? claimsRes.data.map((c: any) => ({
            id: c.id,
            reward_id: c.reward_id || '',
            reward_title: c.reward_title,
            reward_category: c.reward_category,
            student_id: c.student_id,
            student_name: c.student_name,
            xp_locked: Number(c.xp_locked || 0),
            status: mapStatusFromDb(c.status),
            requested_at: c.requested_at,
            updated_at: c.updated_at,
            coach_note: c.coach_note || undefined,
            delivered_at: c.delivered_at || undefined,
            delivered_by: c.delivered_by || undefined,
          }))
        : [];

    return {
      exams,
      tasks,
      studyLogs,
      proofs,
      meetings,
      branchEvaluations,
      xpTransactions,
      claims,
    };
  } catch {
    return {
      exams: [],
      tasks: [],
      studyLogs: [],
      proofs: [],
      meetings: [],
      branchEvaluations: [],
      xpTransactions: [],
      claims: [],
    };
  }
}

export async function loadStudentActivityBundle(studentId: string): Promise<{
  ok: boolean;
  tasks?: StudyTask[];
  studyLogs?: StudyLog[];
  proofs?: StudyProof[];
  claims?: RewardClaim[];
  hasMoreStudyLogs?: boolean;
}> {
  if (!isUuid(studentId)) return { ok: false };
  try {
    const [tasksRes, logsRes, proofsRes, claimsRes] = await Promise.all([
      supabase
        .from('study_tasks')
        .select('*')
        .eq('student_id', studentId)
        .order('due_date', { ascending: false })
        .limit(300),
      supabase
        .from('study_logs')
        .select('*')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(51),
      supabase
        .from('study_proofs')
        .select('*')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('reward_claims')
        .select('*')
        .eq('student_id', studentId)
        .order('requested_at', { ascending: false })
        .limit(100),
    ]);

    const tasks =
      !tasksRes.error && Array.isArray(tasksRes.data)
        ? tasksRes.data.map((t: any) => mapStudyTaskRow(t))
        : undefined;
    const rawLogs = !logsRes.error && Array.isArray(logsRes.data) ? logsRes.data : undefined;
    const hasMoreStudyLogs = rawLogs ? rawLogs.length > 50 : undefined;
    const studyLogs = rawLogs ? rawLogs.slice(0, 50).map((l: any) => mapStudyLogRow(l)) : undefined;
    const proofs =
      !proofsRes.error && Array.isArray(proofsRes.data)
        ? proofsRes.data.map((p: any) => ({
            id: p.id,
            student_id: p.student_id,
            title: p.title,
            subject: p.subject,
            topic: p.topic || '',
            date: p.proof_date,
            status: p.status || 'İnceleniyor',
            xp_earned: Number(p.xp_earned || 0),
            image_url: p.image_url,
            coach_note: p.coach_note || undefined,
            storage_persisted: Boolean(p.storage_persisted),
            created_at: p.created_at || undefined,
            updated_at: p.updated_at || undefined,
          }))
        : undefined;
    const claims =
      !claimsRes.error && Array.isArray(claimsRes.data)
        ? claimsRes.data.map((c: any) => ({
            id: c.id,
            reward_id: c.reward_id || '',
            reward_title: c.reward_title,
            reward_category: c.reward_category,
            student_id: c.student_id,
            student_name: c.student_name,
            xp_locked: Number(c.xp_locked || 0),
            status: mapStatusFromDb(c.status),
            requested_at: c.requested_at,
            updated_at: c.updated_at,
            coach_note: c.coach_note || undefined,
            delivered_at: c.delivered_at || undefined,
            delivered_by: c.delivered_by || undefined,
          }))
        : undefined;

    return { ok: true, tasks, studyLogs, proofs, claims, hasMoreStudyLogs };
  } catch {
    return { ok: false };
  }
}

export async function createXpReversalEntry(params: {
  studentId: string;
  originalTx: XpTransaction;
  currentSpendableXp: number;
  actorId: string;
  actorName: string;
  actorRole: 'coach' | 'admin';
  reason: string;
}): Promise<{
  ok: boolean;
  reversalTx?: XpTransaction;
  nextSpendableXp?: number;
  error?: string;
}> {
  const { studentId, originalTx, currentSpendableXp, actorId, actorName, actorRole, reason } = params;
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return { ok: false, error: 'Ters kayıt işlemi için açıklama yazılması zorunludur.' };
  }
  const delta = -Math.round(originalTx.amount);
  if (delta === 0) {
    return { ok: false, error: 'Tutar 0 olan işlem terslenemez.' };
  }
  const nextSpendableXp = Math.max(0, currentSpendableXp + delta);
  const nowIso = new Date().toISOString();
  const revId = ensureUuid(`xp-rev-${originalTx.id}-${Date.now()}`);
  const actionKey = `reversal_${originalTx.id}`;

  const reversalTx: XpTransaction = {
    id: revId,
    user_id: studentId,
    action_key: actionKey,
    source: delta >= 0 ? 'koc_xp_ekleme' : 'koc_xp_geri_alma',
    label: `Ters Kayıt (${originalTx.label}): ${trimmedReason}`,
    amount: delta,
    created_at: nowIso,
    actor_id: actorId,
    actor_name: actorName,
    actor_role: actorRole,
    event_key: 'xp_reversal',
    rule_id: originalTx.rule_id,
    reason: trimmedReason,
    related_entity_type: 'reversal',
    related_entity_id: originalTx.id,
    reversal_of_id: originalTx.id,
  };

  if (isUuid(studentId)) {
    if (isUuid(originalTx.id)) {
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('reverse_xp_transaction_atomic', {
          p_original_tx_id: originalTx.id,
          p_reason: trimmedReason,
        });
        if (!rpcErr && rpcData?.ok) {
          const appliedNextXp =
            typeof rpcData.post_xp === 'number' ? rpcData.post_xp : nextSpendableXp;
          const appliedDelta =
            typeof rpcData.reversal_delta === 'number' ? rpcData.reversal_delta : delta;
          return {
            ok: true,
            reversalTx: {
              ...reversalTx,
              id: typeof rpcData.reversal_tx_id === 'string' ? rpcData.reversal_tx_id : reversalTx.id,
              amount: appliedDelta,
            },
            nextSpendableXp: appliedNextXp,
          };
        }
        if (rpcErr) {
          const code = String((rpcErr as { code?: string }).code || '');
          const msgLower = String(rpcErr.message || '').toLowerCase();
          const rpcMissing =
            code === 'PGRST202' ||
            code === '42883' ||
            msgLower.includes('could not find the function') ||
            isMissingSchemaError(rpcErr);
          if (!rpcMissing) {
            return { ok: false, error: rpcErr.message || 'Ters kayıt oluşturulamadı.' };
          }
        }
      } catch {
        // RPC henüz kurulmamışsa eski uyumluluk yoluna düş
      }
    }

    const res = await persistXpTransaction(studentId, reversalTx);
    if (!res.ok) {
      return { ok: false, error: res.error || 'Ters kayıt veritabanına yazılamadı.' };
    }
    await persistProfileXpBalances(studentId, { xp: nextSpendableXp });
  }

  return {
    ok: true,
    reversalTx,
    nextSpendableXp,
  };
}

export async function persistExamResultWithBranches(
  studentId: string,
  exam: ExamResult
): Promise<void> {
  if (!isUuid(studentId)) return;
  const examUuid = ensureUuid(exam.id);
  await runSilent(async () => {
    const { error } = await supabase.from('exam_results').upsert(
      {
        id: examUuid,
        student_id: studentId,
        exam_name: exam.exam_name,
        exam_date: exam.date,
        exam_family: exam.exam_family,
        session_label: exam.session_label,
        ayt_field: exam.ayt_field || null,
        publisher: exam.publisher || '',
        notes: exam.notes || '',
        total_questions: exam.total_questions,
        total_correct: exam.total_correct,
        total_wrong: exam.total_wrong,
        total_empty: exam.total_empty,
        total_net: exam.total_net,
        target_net: exam.target_net,
        subjects_net: exam.subjects_net || {},
        entered_by_role: exam.created_by_role,
        created_by_name: exam.created_by_name,
        coach_note: exam.coach_note || '',
        ranking: exam.ranking ?? null,
      },
      { onConflict: 'id' }
    );
    if (error || !exam.branches?.length) return;
    await supabase.from('exam_branch_scores').upsert(
      exam.branches.map((b) => ({
        exam_id: examUuid,
        student_id: studentId,
        subject_id: b.subjectId,
        subject_name: b.subjectName,
        question_count: b.questionCount,
        correct_count: b.correct,
        wrong_count: b.wrong,
        empty_count: b.empty,
        net: b.net,
        accuracy_percent: b.accuracyPercent,
      })),
      { onConflict: 'exam_id,subject_id' }
    );
  });
}

function encodeStudyTaskDescription(task: StudyTask): string {
  const cleanDesc = (task.description || '').replace(/\n?<!--mhfz_meta:[\s\S]*?-->/g, '').trim();
  const meta: Record<string, unknown> = {};
  if (task.unit) meta.u = task.unit;
  if (task.subtopic) meta.st = task.subtopic;
  if (task.learning_outcome) meta.lo = task.learning_outcome;
  if (task.pedagogical_type) meta.pt = task.pedagogical_type;
  if (task.start_time) meta.tm = task.start_time;
  if (task.source_reference) meta.sr = task.source_reference;
  if (task.repetition_date) meta.rd = task.repetition_date;
  if (task.published_to_student === false) meta.pub = false;
  if (task.student_feedback) meta.sf = task.student_feedback;
  if (task.student_feedback_note) meta.sfn = task.student_feedback_note;
  if (task.student_feedback_at) meta.sfa = task.student_feedback_at;
  if (Object.keys(meta).length === 0) return cleanDesc;
  const tag = `<!--mhfz_meta:${JSON.stringify(meta)}-->`;
  return cleanDesc ? `${cleanDesc}\n${tag}` : tag;
}

function mapStudyTaskRow(t: any): StudyTask {
  const rawDesc = typeof t.description === 'string' ? t.description : '';
  const metaMatch = rawDesc.match(/<!--mhfz_meta:([\s\S]*?)-->/);
  let meta: Record<string, any> = {};
  if (metaMatch && metaMatch[1]) {
    try {
      const parsed = JSON.parse(metaMatch[1]);
      if (parsed && typeof parsed === 'object') meta = parsed;
    } catch {
      meta = {};
    }
  }
  const cleanDesc = rawDesc.replace(/\n?<!--mhfz_meta:[\s\S]*?-->/g, '').trim();
  return {
    id: t.id,
    student_id: t.student_id,
    title: t.title,
    description: cleanDesc || undefined,
    subject: t.subject,
    unit: typeof meta.u === 'string' ? meta.u : undefined,
    topic: t.topic || undefined,
    subtopic: typeof meta.st === 'string' ? meta.st : undefined,
    learning_outcome: typeof meta.lo === 'string' ? meta.lo : undefined,
    pedagogical_type:
      typeof meta.pt === 'string' &&
      [
        'konu_ogrenme',
        'cozumlu_ornek',
        'soru_cozumu',
        'aktif_hatirlama',
        'aralikli_tekrar',
        'yanlis_analizi',
        'brans_denemesi',
        'genel_deneme',
      ].includes(meta.pt)
        ? (meta.pt as TaskPedagogicalStage)
        : undefined,
    start_time: typeof meta.tm === 'string' ? meta.tm : undefined,
    source_reference: typeof meta.sr === 'string' ? meta.sr : undefined,
    repetition_date: typeof meta.rd === 'string' ? meta.rd : undefined,
    published_to_student: meta.pub === false ? false : true,
    student_feedback:
      meta.sf === 'Tamamlandı' || meta.sf === 'Ertelendi' || meta.sf === 'Yardım istiyorum'
        ? (meta.sf as StudentScheduleFeedback)
        : undefined,
    student_feedback_note: typeof meta.sfn === 'string' ? meta.sfn : undefined,
    student_feedback_at: typeof meta.sfa === 'string' ? meta.sfa : undefined,
    duration_minutes: Number(t.duration_minutes || 30),
    completed: Boolean(t.completed),
    xpAwarded: Boolean(t.xp_awarded),
    xp_reward: Number(t.xp_reward || 50),
    requires_proof: Boolean(t.requires_proof),
    start_date: t.start_date || undefined,
    due_date: t.due_date,
    type: t.task_type || 'soru',
    priority: t.priority || 'Orta',
    difficulty: t.difficulty || 'Orta',
    assigned_by: t.assigned_by || undefined,
    status: t.status || 'Bekliyor',
    coach_note: t.coach_note || undefined,
    proof_image_url: t.proof_image_url || undefined,
    proof_note: t.proof_note || undefined,
    proof_submitted_at: t.proof_submitted_at || undefined,
    target_questions: t.target_questions ?? undefined,
    solved_questions: t.solved_questions ?? undefined,
    created_at: t.created_at || undefined,
    updated_at: t.updated_at || undefined,
  };
}

export async function persistStudyTask(
  studentId: string,
  task: StudyTask,
  coachId?: string
): Promise<PersistResult<StudyTask>> {
  if (!isUuid(studentId)) {
    return { ok: false, stage: 'auth', error: 'Geçerli bir öğrenci kimliği bulunamadı.' };
  }
  try {
    const taskId = ensureUuid(task.id);
    const { error } = await supabase.from('study_tasks').upsert(
      {
        id: taskId,
        student_id: studentId,
        coach_id: isUuid(coachId) ? coachId : null,
        title: task.title,
        description: encodeStudyTaskDescription(task),
        subject: task.subject,
        topic: task.topic || '',
        duration_minutes: task.duration_minutes,
        completed: task.completed,
        xp_awarded: Boolean(task.xpAwarded),
        xp_reward: task.xp_reward ?? 50,
        requires_proof: Boolean(task.requires_proof),
        start_date: task.start_date || null,
        due_date: task.due_date,
        task_type: task.type,
        priority: task.priority || 'Orta',
        difficulty: task.difficulty || 'Orta',
        assigned_by: task.assigned_by || '',
        status: task.status || 'Bekliyor',
        coach_note: task.coach_note || '',
        proof_image_url: task.proof_image_url || null,
        proof_note: task.proof_note || null,
        proof_submitted_at: task.proof_submitted_at || null,
        target_questions: task.target_questions ?? null,
        solved_questions: task.solved_questions ?? null,
      },
      { onConflict: 'id' }
    );
    if (error) {
      return {
        ok: false,
        code: String((error as { code?: string }).code || ''),
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'study_tasks.upsert',
          'Görev veritabanına kaydedilemedi.'
        ),
      };
    }
    return { ok: true, data: { ...task, id: taskId } };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'study_tasks.upsert_catch',
        'Görev veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function persistStudyLog(
  studentId: string,
  log: StudyLog
): Promise<PersistResult<StudyLog>> {
  if (!isUuid(studentId)) {
    return { ok: false, error: 'Geçerli bir Supabase öğrenci oturumu bulunamadı.' };
  }
  try {
    const { error } = await supabase.from('study_logs').upsert(
      {
        id: ensureUuid(log.id),
        student_id: studentId,
        title: log.title || '',
        log_date: log.date,
        start_time: log.start_time || null,
        end_time: log.end_time || null,
        subject: log.subject,
        topic: log.topic,
        source_name: log.source_name || '',
        solved_questions: log.solved_questions,
        correct_count: log.correct_count ?? null,
        wrong_count: log.wrong_count ?? null,
        empty_count: log.empty_count ?? null,
        duration_minutes: log.duration_minutes,
        efficiency: log.efficiency,
        difficulty: log.difficulty,
        notes: log.notes,
        proof_image_url: log.proof_image_url || null,
        proof_title: log.proof_title || null,
        xp_earned: log.xp_earned ?? 0,
        review_status: log.review_status,
        coach_feedback: log.coach_feedback || '',
      },
      { onConflict: 'id' }
    );
    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'study_logs.upsert',
          'Çalışma kaydı veritabanına yazılamadı.'
        ),
      };
    }
    return { ok: true, data: log };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'study_logs.upsert_catch',
        'Çalışma kaydı veritabanına yazılamadı.'
      ),
    };
  }
}

export async function persistStudyProof(
  studentId: string,
  proof: StudyProof
): Promise<PersistResult<StudyProof>> {
  if (!isUuid(studentId)) {
    return { ok: false, error: 'Geçerli bir Supabase öğrenci oturumu bulunamadı.' };
  }
  try {
    const { error } = await supabase.from('study_proofs').upsert(
      {
        id: ensureUuid(proof.id),
        student_id: studentId,
        title: proof.title,
        subject: proof.subject,
        topic: proof.topic,
        proof_date: proof.date,
        status: proof.status,
        xp_earned: proof.xp_earned,
        image_url: proof.image_url,
        coach_note: proof.coach_note || '',
        storage_persisted: proof.storage_persisted,
      },
      { onConflict: 'id' }
    );
    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'study_proofs.upsert',
          'Çalışma kanıtı veritabanına yazılamadı.'
        ),
      };
    }
    return { ok: true, data: proof };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'study_proofs.upsert_catch',
        'Çalışma kanıtı veritabanına yazılamadı.'
      ),
    };
  }
}

interface RewardsSchemaAdapterCache {
  missingColumns: Set<string>;
  activeColumn: 'active' | 'is_active' | null;
  orderColumn: 'xp_cost' | null;
  hasCoachIdColumn: boolean;
}

const DEFAULT_REWARDS_SCHEMA_CACHE: RewardsSchemaAdapterCache = {
  missingColumns: new Set<string>(),
  activeColumn: 'active',
  orderColumn: 'xp_cost',
  hasCoachIdColumn: true,
};

let rewardsSchemaCache: RewardsSchemaAdapterCache = {
  missingColumns: new Set<string>(),
  activeColumn: 'active',
  orderColumn: 'xp_cost',
  hasCoachIdColumn: true,
};

export function resetRewardsSchemaAdapterCache(): void {
  rewardsSchemaCache = {
    missingColumns: new Set<string>(DEFAULT_REWARDS_SCHEMA_CACHE.missingColumns),
    activeColumn: DEFAULT_REWARDS_SCHEMA_CACHE.activeColumn,
    orderColumn: DEFAULT_REWARDS_SCHEMA_CACHE.orderColumn,
    hasCoachIdColumn: DEFAULT_REWARDS_SCHEMA_CACHE.hasCoachIdColumn,
  };
}

function extractRewardColumnFromError(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const err = error as { message?: string; details?: string };
  const text = `${err.message || ''} ${err.details || ''}`;
  const pgrstMatch = text.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1].toLowerCase();
  const pgDotMatch = text.match(/column\s+rewards\.([a-zA-Z0-9_]+)\s+does not exist/i);
  if (pgDotMatch?.[1]) return pgDotMatch[1].toLowerCase();
  const pgColMatch = text.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+(?:of relation|does not exist)/i);
  if (pgColMatch?.[1]) return pgColMatch[1].toLowerCase();
  return null;
}

export function mapStatusToDb(status?: string): RewardClaimStatus {
  const lower = (status || '').toLowerCase().trim();
  if (lower === 'bekliyor' || lower === 'pending') return 'Bekliyor';
  if (lower === 'onaylandı' || lower === 'onaylandi' || lower === 'approved') return 'Onaylandı';
  if (lower === 'teslim bekliyor' || lower === 'teslim_bekliyor' || lower === 'delivered') return 'Teslim bekliyor';
  if (lower === 'tamamlandı' || lower === 'tamamlandi' || lower === 'completed') return 'Tamamlandı';
  if (lower === 'reddedildi' || lower === 'rejected') return 'Reddedildi';
  if (lower === 'iptal edildi' || lower === 'iptal_edildi' || lower === 'cancelled' || lower === 'canceled') return 'İptal edildi';
  return 'Bekliyor';
}

export function mapStatusFromDb(status?: string): RewardClaimStatus {
  const lower = (status || '').toLowerCase().trim();
  if (lower === 'pending' || lower === 'bekliyor') return 'Bekliyor';
  if (lower === 'approved' || lower === 'onaylandı') return 'Onaylandı';
  if (lower === 'delivered' || lower === 'teslim bekliyor') return 'Teslim bekliyor';
  if (lower === 'completed' || lower === 'tamamlandı') return 'Tamamlandı';
  if (lower === 'rejected' || lower === 'reddedildi') return 'Reddedildi';
  if (lower === 'cancelled' || lower === 'iptal edildi') return 'İptal edildi';
  return 'Bekliyor';
}

export function mapRewardRow(r: any): RewardItem {
  const resolvedActive =
    typeof r.active === 'boolean'
      ? r.active
      : typeof r.is_active === 'boolean'
      ? r.is_active
      : true;
  const resolvedArchived = Boolean(r.archived) || Boolean(r.deleted_at);
  return {
    id: r.id,
    coach_id: r.coach_id || undefined,
    title: r.title,
    description: r.description || '',
    xp_cost: Number(r.xp_cost ?? r.cost_xp ?? 0),
    category: r.category,
    icon: r.icon || undefined,
    image: r.image || undefined,
    stock: r.stock !== undefined && r.stock !== null ? Number(r.stock) : 99,
    per_student_limit: Number(r.per_student_limit || 1),
    active: resolvedArchived ? false : resolvedActive,
    archived: resolvedArchived,
    deleted_at: r.deleted_at || null,
    start_date: r.start_date || undefined,
    end_date: r.end_date || undefined,
    terms: r.terms || '',
    created_by_coach: r.created_by_coach || '',
    visible_to_students: r.visible_to_students || 'all',
    created_at: r.created_at || undefined,
    updated_at: r.updated_at || undefined,
  };
}

export async function loadRewardsFromSupabase(params: {
  userId?: string;
  role?: UserRole;
  linkedCoachId?: string | null;
}): Promise<{
  ok: boolean;
  rewards: RewardItem[];
  error?: string;
  code?: string;
  schemaMissing?: boolean;
}> {
  const { userId, role, linkedCoachId } = params;
  if (role === 'student' && !isUuid(linkedCoachId)) {
    return { ok: true, rewards: [] };
  }
  if (role === 'coach' && !isUuid(userId)) {
    return {
      ok: false,
      rewards: [],
      error: 'Koç oturumu doğrulanamadığı için ödüller yüklenemedi.',
    };
  }

  try {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      let query: any = supabase.from('rewards').select('*');
      if (rewardsSchemaCache.hasCoachIdColumn) {
        if (role === 'coach' && isUuid(userId)) {
          query = query.eq('coach_id', userId);
        } else if (role === 'student' && isUuid(linkedCoachId)) {
          query = query.eq('coach_id', linkedCoachId);
        }
      }
      if (role === 'student' && isUuid(linkedCoachId) && rewardsSchemaCache.activeColumn) {
        query = query.eq(rewardsSchemaCache.activeColumn, true);
      }

      const result =
        rewardsSchemaCache.orderColumn
          ? await query.order(rewardsSchemaCache.orderColumn, { ascending: true })
          : await query;

      const data = result?.data;
      const error = result?.error;

      if (!error) {
        const mapped = Array.isArray(data) ? data.map(mapRewardRow) : [];
        const filtered =
          role === 'student'
            ? mapped.filter((item) => item.active !== false && !item.archived && !item.deleted_at)
            : mapped;
        if (!rewardsSchemaCache.orderColumn) {
          filtered.sort((a, b) => a.xp_cost - b.xp_cost);
        }
        return { ok: true, rewards: filtered };
      }

      lastError = error;
      if (!isMissingColumnError(error)) {
        break;
      }

      const missingCol = extractRewardColumnFromError(error);
      if (missingCol === 'active') {
        rewardsSchemaCache.missingColumns.add('active');
        rewardsSchemaCache.activeColumn = rewardsSchemaCache.missingColumns.has('is_active')
          ? null
          : 'is_active';
        continue;
      }
      if (missingCol === 'is_active') {
        rewardsSchemaCache.missingColumns.add('is_active');
        rewardsSchemaCache.activeColumn = null;
        continue;
      }
      if (missingCol === 'xp_cost') {
        rewardsSchemaCache.missingColumns.add('xp_cost');
        rewardsSchemaCache.orderColumn = null;
        continue;
      }
      if (missingCol === 'coach_id') {
        rewardsSchemaCache.missingColumns.add('coach_id');
        rewardsSchemaCache.hasCoachIdColumn = false;
        continue;
      }
      break;
    }

    return {
      ok: false,
      rewards: [],
      code: String((lastError as { code?: string })?.code || ''),
      schemaMissing: isMissingSchemaError(lastError),
      error: formatUserFacingSupabaseError(
        lastError,
        'rewards.select',
        'Ödül kataloğu veritabanından yüklenemedi.'
      ),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      rewards: [],
      error: formatUserFacingSupabaseError(
        err,
        'rewards.select_catch',
        'Ödül kataloğu veritabanından yüklenemedi.'
      ),
    };
  }
}

export async function persistRewardItem(
  reward: RewardItem,
  coachId?: string
): Promise<PersistResult<RewardItem>> {
  let resolvedCoachId = isUuid(coachId)
    ? coachId
    : isUuid(reward.coach_id)
    ? reward.coach_id
    : undefined;

  if (!resolvedCoachId) {
    try {
      const sessionRes = await getVerifiedActiveSession();
      if (sessionRes.ok && sessionRes.userId && isUuid(sessionRes.userId)) {
        resolvedCoachId = sessionRes.userId;
      }
    } catch {
      // Fallback handled below
    }
  }

  if (!isUuid(resolvedCoachId)) {
    return {
      ok: false,
      stage: 'auth',
      error: 'Koç kimliği doğrulanamadığı için ödül kaydedilemedi. Lütfen tekrar giriş yapın.',
    };
  }

  if (!reward.title || !reward.title.trim()) {
    return {
      ok: false,
      stage: 'validation',
      error: 'Ödül başlığı boş olamaz.',
    };
  }
  if (!Number.isFinite(reward.xp_cost) || reward.xp_cost < 0 || !Number.isFinite(reward.stock) || reward.stock < 0) {
    return {
      ok: false,
      stage: 'validation',
      error: 'XP bedeli ve stok değerleri negatif olamaz.',
    };
  }

  const rewardUuid = ensureUuid(reward.id);
  const currentPayload: Record<string, unknown> = {
    id: rewardUuid,
    coach_id: resolvedCoachId,
    title: reward.title.trim(),
    description: reward.description || '',
    xp_cost: Math.round(reward.xp_cost),
    category: reward.category,
    image: reward.image || null,
    stock: Math.max(0, Math.round(reward.stock)),
    per_student_limit: Math.max(1, Math.round(reward.per_student_limit || 1)),
    start_date: reward.start_date || null,
    end_date: reward.end_date || null,
    terms: reward.terms || '',
    created_by_coach: reward.created_by_coach || '',
    visible_to_students: reward.visible_to_students || 'all',
  };

  if (reward.icon) {
    currentPayload.icon = reward.icon;
  }

  if (typeof reward.archived === 'boolean') {
    currentPayload.archived = reward.archived;
  }
  if (reward.deleted_at !== undefined) {
    currentPayload.deleted_at = reward.deleted_at;
  }

  const effectiveActive = reward.archived || reward.deleted_at ? false : Boolean(reward.active);
  if (rewardsSchemaCache.activeColumn === 'active') {
    currentPayload.active = effectiveActive;
  } else if (rewardsSchemaCache.activeColumn === 'is_active') {
    currentPayload.is_active = effectiveActive;
  }

  for (const col of rewardsSchemaCache.missingColumns) {
    if (col in currentPayload && col !== 'id' && col !== 'title') {
      delete currentPayload[col];
    }
  }

  try {
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 14; attempt += 1) {
      const { error } = await supabase
        .from('rewards')
        .upsert({ ...currentPayload }, { onConflict: 'id' });

      if (!error) {
        return {
          ok: true,
          data: {
            ...reward,
            id: rewardUuid,
            coach_id: resolvedCoachId,
          },
        };
      }

      lastError = error;
      if (!isMissingColumnError(error)) {
        break;
      }

      const missingCol = extractRewardColumnFromError(error);
      if (!missingCol) {
        break;
      }

      rewardsSchemaCache.missingColumns.add(missingCol);

      if (missingCol === 'active') {
        delete currentPayload.active;
        if (!rewardsSchemaCache.missingColumns.has('is_active')) {
          rewardsSchemaCache.activeColumn = 'is_active';
          currentPayload.is_active = Boolean(reward.active);
        } else {
          rewardsSchemaCache.activeColumn = null;
        }
        console.warn('[Mahfaza/rewards.upsert] active column missing; adapting payload');
        continue;
      }

      if (missingCol === 'is_active') {
        delete currentPayload.is_active;
        rewardsSchemaCache.activeColumn = null;
        console.warn('[Mahfaza/rewards.upsert] is_active column missing; adapting payload');
        continue;
      }

      if (missingCol === 'coach_id') {
        rewardsSchemaCache.hasCoachIdColumn = false;
      }

      if (missingCol in currentPayload && missingCol !== 'id' && missingCol !== 'title') {
        delete currentPayload[missingCol];
        console.warn(
          `[Mahfaza/rewards.upsert] optional ${missingCol} column missing; retrying remaining columns`
        );
        continue;
      }

      break;
    }

    return {
      ok: false,
      code: String((lastError as { code?: string })?.code || ''),
      stage: classifySupabaseErrorStage(lastError),
      schemaMissing: isMissingSchemaError(lastError),
      error: formatUserFacingSupabaseError(
        lastError,
        'rewards.upsert',
        'Ödül kataloğa kaydedilemedi.'
      ),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'rewards.upsert_catch',
        'Ödül kataloğa kaydedilemedi.'
      ),
    };
  }
}

export async function checkRewardDependencies(rewardId: string): Promise<{
  ok: boolean;
  claimCount: number;
  error?: string;
}> {
  if (!isUuid(rewardId)) {
    return { ok: true, claimCount: 0 };
  }
  try {
    const { data, error, count } = await supabase
      .from('reward_claims')
      .select('id', { count: 'exact' })
      .eq('reward_id', rewardId)
      .limit(1);

    if (error) {
      return {
        ok: false,
        claimCount: 0,
        error: formatUserFacingSupabaseError(
          error,
          'reward_claims.dependency_check',
          'Ödüle ait geçmiş talepler kontrol edilemedi.'
        ),
      };
    }

    const resolvedCount =
      typeof count === 'number' ? count : Array.isArray(data) ? data.length : 0;
    return { ok: true, claimCount: resolvedCount };
  } catch (err: unknown) {
    return {
      ok: false,
      claimCount: 0,
      error: formatUserFacingSupabaseError(
        err,
        'reward_claims.dependency_check_catch',
        'Ödüle ait geçmiş talepler kontrol edilemedi.'
      ),
    };
  }
}

export interface RewardSafeMutationResult {
  ok: boolean;
  action?: 'deleted' | 'archived' | 'restored';
  claimCount?: number;
  reward?: RewardItem;
  schemaPartial?: boolean;
  error?: string;
}

async function updateRewardArchiveFieldsAdaptive(
  rewardUuid: string,
  coachId: string | undefined,
  fields: { archived: boolean; deleted_at: string | null; active: boolean }
): Promise<{ ok: boolean; schemaPartial?: boolean; error?: string }> {
  const payload: Record<string, unknown> = {
    archived: fields.archived,
    deleted_at: fields.deleted_at,
  };
  if (rewardsSchemaCache.activeColumn === 'active') {
    payload.active = fields.active;
  } else if (rewardsSchemaCache.activeColumn === 'is_active') {
    payload.is_active = fields.active;
  }

  for (const col of rewardsSchemaCache.missingColumns) {
    if (col in payload) {
      delete payload[col];
    }
  }

  let schemaPartial =
    rewardsSchemaCache.missingColumns.has('archived') ||
    rewardsSchemaCache.missingColumns.has('deleted_at');
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (Object.keys(payload).length === 0) {
      return { ok: true, schemaPartial: true };
    }
    let query: any = supabase.from('rewards').update({ ...payload }).eq('id', rewardUuid);
    if (rewardsSchemaCache.hasCoachIdColumn && isUuid(coachId)) {
      query = query.eq('coach_id', coachId);
    }
    const { data, error } = await query.select('id');

    if (!error) {
      if (!data || data.length === 0) {
        return { ok: false, error: 'Ödül güncelleme yetkisi reddedildi veya kayıt bulunamadı.' };
      }
      return { ok: true, schemaPartial };
    }

    lastError = error;
    if (!isMissingColumnError(error)) {
      break;
    }

    const missingCol = extractRewardColumnFromError(error);
    if (!missingCol) break;
    rewardsSchemaCache.missingColumns.add(missingCol);

    if (missingCol === 'archived' || missingCol === 'deleted_at') {
      schemaPartial = true;
      delete payload[missingCol];
      continue;
    }
    if (missingCol === 'active') {
      delete payload.active;
      if (!rewardsSchemaCache.missingColumns.has('is_active')) {
        rewardsSchemaCache.activeColumn = 'is_active';
        payload.is_active = fields.active;
      } else {
        rewardsSchemaCache.activeColumn = null;
      }
      continue;
    }
    if (missingCol === 'is_active') {
      delete payload.is_active;
      rewardsSchemaCache.activeColumn = null;
      continue;
    }
    if (missingCol === 'coach_id') {
      rewardsSchemaCache.hasCoachIdColumn = false;
      continue;
    }
    break;
  }

  return {
    ok: false,
    error: formatUserFacingSupabaseError(
      lastError,
      'rewards.archive_update',
      'Ödül arşiv durumu güncellenemedi.'
    ),
  };
}

export async function deleteOrArchiveRewardSafely(
  reward: RewardItem,
  coachId?: string,
  options?: { archiveOnly?: boolean }
): Promise<RewardSafeMutationResult> {
  const resolvedCoachId = isUuid(coachId)
    ? coachId
    : isUuid(reward.coach_id)
    ? reward.coach_id
    : undefined;
  const rewardUuid = ensureUuid(reward.id);

  if (!options?.archiveOnly) {
    const depRes = await checkRewardDependencies(rewardUuid);
    if (!depRes.ok) {
      return { ok: false, error: depRes.error };
    }

    if (depRes.claimCount === 0) {
      try {
        let delQuery: any = supabase.from('rewards').delete().eq('id', rewardUuid);
        if (rewardsSchemaCache.hasCoachIdColumn && isUuid(resolvedCoachId)) {
          delQuery = delQuery.eq('coach_id', resolvedCoachId);
        }
        const { data: deleted, error: delError } = await delQuery.select('id');

        if (!delError) {
          if (!deleted || deleted.length === 0) {
            return {
              ok: false,
              error: 'Ödül kalıcı silme işlemi yetki veya kayıt bulunamaması nedeniyle tamamlanamadı.',
            };
          }
          return { ok: true, action: 'deleted', claimCount: 0 };
        }

        // Foreign key violation (23503) fallback: safely archive instead of failing
        const pgCode = String((delError as { code?: string })?.code || '');
        if (pgCode !== '23503') {
          return {
            ok: false,
            error: formatUserFacingSupabaseError(
              delError,
              'rewards.delete',
              'Ödül kalıcı olarak silinemedi.'
            ),
          };
        }
      } catch (err: unknown) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            err,
            'rewards.delete_catch',
            'Ödül kalıcı olarak silinemedi.'
          ),
        };
      }
    }

    const nowIso = new Date().toISOString();
    const archRes = await updateRewardArchiveFieldsAdaptive(rewardUuid, resolvedCoachId, {
      archived: true,
      deleted_at: nowIso,
      active: false,
    });
    if (!archRes.ok) {
      return { ok: false, error: archRes.error };
    }
    return {
      ok: true,
      action: 'archived',
      claimCount: Math.max(1, depRes.claimCount),
      schemaPartial: archRes.schemaPartial,
      reward: {
        ...reward,
        id: rewardUuid,
        coach_id: resolvedCoachId || reward.coach_id,
        archived: true,
        deleted_at: nowIso,
        active: false,
      },
    };
  }

  const nowIso = new Date().toISOString();
  const depCheck = await checkRewardDependencies(rewardUuid);
  const archRes = await updateRewardArchiveFieldsAdaptive(rewardUuid, resolvedCoachId, {
    archived: true,
    deleted_at: nowIso,
    active: false,
  });
  if (!archRes.ok) {
    return { ok: false, error: archRes.error };
  }
  return {
    ok: true,
    action: 'archived',
    claimCount: depCheck.ok ? depCheck.claimCount : 0,
    schemaPartial: archRes.schemaPartial,
    reward: {
      ...reward,
      id: rewardUuid,
      coach_id: resolvedCoachId || reward.coach_id,
      archived: true,
      deleted_at: nowIso,
      active: false,
    },
  };
}

export async function restoreArchivedRewardSafely(
  reward: RewardItem,
  coachId?: string,
  activateOnRestore = true
): Promise<RewardSafeMutationResult> {
  const resolvedCoachId = isUuid(coachId)
    ? coachId
    : isUuid(reward.coach_id)
    ? reward.coach_id
    : undefined;
  const rewardUuid = ensureUuid(reward.id);

  const res = await updateRewardArchiveFieldsAdaptive(rewardUuid, resolvedCoachId, {
    archived: false,
    deleted_at: null,
    active: activateOnRestore,
  });
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  return {
    ok: true,
    action: 'restored',
    schemaPartial: res.schemaPartial,
    reward: {
      ...reward,
      id: rewardUuid,
      coach_id: resolvedCoachId || reward.coach_id,
      archived: false,
      deleted_at: null,
      active: activateOnRestore,
    },
  };
}

export async function persistRewardClaim(
  studentId: string,
  claim: RewardClaim
): Promise<PersistResult<RewardClaim>> {
  if (!isUuid(studentId)) {
    return { ok: false, stage: 'auth', error: 'Geçerli bir öğrenci kimliği bulunamadı.' };
  }
  try {
    const claimPayload: Record<string, unknown> = {
      id: ensureUuid(claim.id),
      reward_id: isUuid(claim.reward_id) ? claim.reward_id : ensureUuid(claim.reward_id),
      reward_title: claim.reward_title || '',
      reward_category: claim.reward_category || 'Genel',
      student_id: studentId,
      student_name: claim.student_name || '',
      xp_locked: Number(claim.xp_locked || 0),
      status: mapStatusToDb(claim.status || 'Bekliyor'),
      coach_note: claim.coach_note || null,
      delivered_at: claim.delivered_at || null,
      delivered_by: isUuid(claim.delivered_by) ? claim.delivered_by : null,
      requested_at: claim.requested_at || new Date().toISOString(),
      updated_at: claim.updated_at || new Date().toISOString(),
    };

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const { error } = await supabase
        .from('reward_claims')
        .upsert(claimPayload, { onConflict: 'id' });

      if (!error) {
        return { ok: true, data: claim };
      }

      lastError = error;
      if (!isMissingColumnError(error)) {
        break;
      }

      const missingCol = extractRewardColumnFromError(error);
      if (!missingCol) {
        break;
      }

      if (
        missingCol in claimPayload &&
        missingCol !== 'id' &&
        missingCol !== 'student_id' &&
        missingCol !== 'reward_id'
      ) {
        delete claimPayload[missingCol];
        console.warn(`[Mahfaza/reward_claims.upsert] missing column ${missingCol}; retrying upsert`);
        continue;
      }
      break;
    }

    return {
      ok: false,
      code: String((lastError as { code?: string }).code || ''),
      stage: classifySupabaseErrorStage(lastError),
      error: formatUserFacingSupabaseError(
        lastError,
        'reward_claims.upsert',
        'Ödül talebi veritabanına kaydedilemedi.'
      ),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'reward_claims.upsert_catch',
        'Ödül talebi veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function updateRewardStockSafely(
  rewardId: string,
  nextStock: number
): Promise<PersistResult> {
  const safeStock = Math.max(0, Math.round(nextStock));
  try {
    const { error } = await supabase
      .from('rewards')
      .update({ stock: safeStock, updated_at: new Date().toISOString() })
      .eq('id', ensureUuid(rewardId));

    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('rewards')
        .update({ stock: safeStock })
        .eq('id', ensureUuid(rewardId));
      if (!retry.error) return { ok: true };
      return {
        ok: false,
        code: String((retry.error as { code?: string }).code || ''),
        stage: classifySupabaseErrorStage(retry.error),
        error: formatUserFacingSupabaseError(
          retry.error,
          'rewards.update_stock',
          'Ödül stoğu güncellenemedi.'
        ),
      };
    }

    if (error) {
      return {
        ok: false,
        code: String((error as { code?: string }).code || ''),
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(
          error,
          'rewards.update_stock',
          'Ödül stoğu güncellenemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'rewards.update_stock_catch',
        'Ödül stoğu güncellenemedi.'
      ),
    };
  }
}

export async function requestRewardClaimAtomic(params: {
  studentId: string;
  rewardId: string;
  claimId: string;
  xpCost: number;
  rewardTitle: string;
  rewardCategory: string;
  studentName: string;
}): Promise<{
  ok: boolean;
  rpcMissing?: boolean;
  schemaMismatch?: boolean;
  code?: string;
  newXp?: number;
  newBlocked?: number;
  newStock?: number;
  error?: string;
}> {
  if (!isUuid(params.studentId)) {
    return { ok: false, error: 'Geçerli öğrenci kimliği bulunamadı.' };
  }
  try {
    const { data, error } = await supabase.rpc('request_reward_claim_atomic', {
      p_student_id: params.studentId,
      p_reward_id: ensureUuid(params.rewardId),
      p_claim_id: ensureUuid(params.claimId),
      p_xp_cost: params.xpCost,
      p_reward_title: params.rewardTitle,
      p_reward_category: params.rewardCategory,
      p_student_name: params.studentName,
    });
    if (error) {
      console.error('[Mahfaza/rpc.request_reward_claim_atomic] Supabase RPC Error:', {
        code: (error as { code?: string }).code,
        message: error.message,
        details: (error as { details?: string }).details,
        hint: (error as { hint?: string }).hint,
      });
      const msg = (error.message || '').toLowerCase();
      const code = String((error as { code?: string }).code || '');
      const isFunctionMissing =
        code === '42883' ||
        code === 'PGRST202' ||
        msg.includes('could not find the function') ||
        (msg.includes('function') && msg.includes('does not exist'));
      const isColumnOrTableMismatch =
        !isFunctionMissing &&
        (isMissingColumnError(error) ||
          isMissingSchemaError(error) ||
          code === '42703' ||
          code === 'PGRST204' ||
          code === '42P01');
      const isStatusConstraintMismatch =
        code === '23514' && msg.includes('reward_claims_status_check');

      if (isFunctionMissing) {
        return {
          ok: false,
          rpcMissing: true,
          schemaMismatch: false,
          code: code || 'PGRST202',
          error:
            'Atomik ödül talebi fonksiyonu (request_reward_claim_atomic) veritabanında tanımlı değil. Güvenlik gereği istemci taraflı yedek yazım devre dışı bırakılmıştır; lütfen güncel veritabanı migrasyonunu çalıştırın.',
        };
      }
      if (isStatusConstraintMismatch) {
        return {
          ok: false,
          rpcMissing: false,
          schemaMismatch: true,
          code: '23514',
          error:
            'Veritabanındaki request_reward_claim_atomic fonksiyonu hâlâ eski "pending" değerini yazıyor; reward_claims_status_check ise Türkçe durum bekliyor. Lütfen Adım 3 SQL içindeki güncel request_reward_claim_atomic fonksiyonunu Supabase SQL Editor üzerinden çalıştırın.',
        };
      }
      if (isColumnOrTableMismatch) {
        return {
          ok: false,
          rpcMissing: false,
          schemaMismatch: true,
          code: code || '42703',
          error:
            'Veritabanı şeması ile ödül talebi RPC fonksiyonu arasında kolon/tablo uyuşmazlığı tespit edildi. Lütfen supabase_master_pro_max_final_migration.sql dosyasını uygulayın.',
        };
      }
      return {
        ok: false,
        code: code || undefined,
        error: formatUserFacingSupabaseError(
          error,
          'rpc.request_reward_claim_atomic',
          'Ödül talebi oluşturulamadı.'
        ),
      };
    }
    if (data && typeof data === 'object' && data.ok === false) {
      return { ok: false, error: String(data.error || 'Ödül talebi oluşturulamadı.') };
    }
    return {
      ok: true,
      newXp: typeof data?.new_xp === 'number' ? data.new_xp : undefined,
      newBlocked: typeof data?.new_blocked === 'number' ? data.new_blocked : undefined,
      newStock: typeof data?.new_stock === 'number' ? data.new_stock : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'rpc.request_reward_claim_atomic_catch',
        'Ödül talebi oluşturulamadı.'
      ),
    };
  }
}

export async function processRewardClaimAtomic(params: {
  claimId: string;
  nextStatus: RewardClaimStatus;
  coachNote?: string;
}): Promise<{
  ok: boolean;
  rpcMissing?: boolean;
  schemaMismatch?: boolean;
  code?: string;
  newXp?: number;
  newBlocked?: number;
  newStock?: number;
  status?: string;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('process_reward_claim_atomic', {
      p_claim_id: ensureUuid(params.claimId),
      p_next_status: mapStatusToDb(params.nextStatus),
      p_coach_note: params.coachNote || null,
    });
    if (error) {
      console.error('[Mahfaza/rpc.process_reward_claim_atomic] Supabase RPC Error:', {
        code: (error as { code?: string }).code,
        message: error.message,
        details: (error as { details?: string }).details,
        hint: (error as { hint?: string }).hint,
      });
      const msg = (error.message || '').toLowerCase();
      const code = String((error as { code?: string }).code || '');
      const isFunctionMissing =
        code === '42883' ||
        code === 'PGRST202' ||
        msg.includes('could not find the function') ||
        (msg.includes('function') && msg.includes('does not exist'));
      const isColumnOrTableMismatch =
        !isFunctionMissing &&
        (isMissingColumnError(error) ||
          isMissingSchemaError(error) ||
          code === '42703' ||
          code === 'PGRST204' ||
          code === '42P01');
      const isStatusConstraintMismatch =
        code === '23514' && msg.includes('reward_claims_status_check');

      if (isFunctionMissing) {
        return {
          ok: false,
          rpcMissing: true,
          schemaMismatch: false,
          code: code || 'PGRST202',
          error:
            'Atomik ödül işleme fonksiyonu (process_reward_claim_atomic) veritabanında tanımlı değil. Güvenlik gereği istemci taraflı yedek güncelleme devre dışı bırakılmıştır; lütfen güncel veritabanı migrasyonunu çalıştırın.',
        };
      }
      if (isStatusConstraintMismatch) {
        return {
          ok: false,
          rpcMissing: false,
          schemaMismatch: true,
          code: '23514',
          error:
            'Veritabanındaki process_reward_claim_atomic fonksiyonu ile reward_claims_status_check kısıtı uyuşmuyor. Lütfen Adım 3 SQL içindeki güncel process_reward_claim_atomic fonksiyonunu Supabase SQL Editor üzerinden çalıştırın.',
        };
      }
      if (isColumnOrTableMismatch) {
        return {
          ok: false,
          rpcMissing: false,
          schemaMismatch: true,
          code: code || '42703',
          error:
            'Veritabanı şeması ile ödül işleme RPC fonksiyonu arasında kolon/tablo uyuşmazlığı tespit edildi. Lütfen supabase_master_pro_max_final_migration.sql dosyasını uygulayın.',
        };
      }
      return {
        ok: false,
        code: code || undefined,
        error: formatUserFacingSupabaseError(
          error,
          'rpc.process_reward_claim_atomic',
          'Ödül talebi güncellenemedi.'
        ),
      };
    }
    if (data && typeof data === 'object' && data.ok === false) {
      return { ok: false, error: String(data.error || 'Ödül talebi güncellenemedi.') };
    }
    return {
      ok: true,
      newXp: typeof data?.new_xp === 'number' ? data.new_xp : undefined,
      newBlocked: typeof data?.new_blocked === 'number' ? data.new_blocked : undefined,
      newStock: typeof data?.new_stock === 'number' ? data.new_stock : undefined,
      status: typeof data?.status === 'string' ? data.status : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'rpc.process_reward_claim_atomic_catch',
        'Ödül talebi güncellenemedi.'
      ),
    };
  }
}

export async function persistMeeting(
  studentId: string,
  meeting: ParentMeeting,
  coachId?: string,
  privateNote?: string
): Promise<void> {
  if (!isUuid(studentId)) return;
  await runSilent(() =>
    supabase.from('meetings').upsert(
      {
        id: ensureUuid(meeting.id),
        student_id: studentId,
        coach_id: isUuid(coachId) ? coachId : null,
        parent_name: meeting.parent_name,
        parent_relation: meeting.parent_relation,
        parent_phone: meeting.parent_phone || null,
        parent_email: meeting.parent_email || null,
        meeting_date: meeting.meeting_date,
        meeting_time: meeting.meeting_time,
        method: meeting.method,
        purpose: meeting.purpose,
        pre_note: meeting.pre_note || null,
        agenda_items: meeting.agenda_items,
        status: meeting.status,
        discussion_summary: meeting.discussion_summary || null,
        parent_evaluation: meeting.parent_evaluation || null,
        coach_evaluation: meeting.coach_evaluation || null,
        agreed_decisions: meeting.agreed_decisions || null,
        parent_requests: meeting.parent_requests || null,
        next_steps: meeting.next_steps || null,
        next_meeting_date: meeting.next_meeting_date || null,
        requires_followup: meeting.requires_followup,
        private_note: privateNote ?? '',
        coach_name: meeting.coach_name,
      },
      { onConflict: 'id' }
    )
  );
}

export async function persistBranchEvaluation(
  studentId: string,
  evalItem: BranchTeacherEvaluation,
  coachId?: string
): Promise<void> {
  if (!isUuid(studentId)) return;
  await runSilent(() =>
    supabase.from('branch_teacher_evaluations').upsert(
      {
        id: ensureUuid(evalItem.id),
        student_id: studentId,
        coach_id: isUuid(coachId) ? coachId : null,
        branch_id: evalItem.branch_id,
        branch_name: evalItem.branch_name,
        exam_scope_label: evalItem.exam_scope_label,
        teacher_name: evalItem.teacher_name,
        teacher_title: evalItem.teacher_title || null,
        teacher_email: evalItem.teacher_email || null,
        teacher_notes: evalItem.teacher_notes || null,
        meeting_date: evalItem.meeting_date || null,
        criteria: evalItem.criteria,
        strengths: evalItem.strengths,
        weaknesses: evalItem.weaknesses,
        recommendations: evalItem.recommendations,
        next_term_goal: evalItem.next_term_goal,
        general_comment: evalItem.general_comment,
        evaluator_name: evalItem.evaluator_name,
        evaluated_at: evalItem.evaluated_at,
      },
      { onConflict: 'student_id,branch_id' }
    )
  );
}

export async function persistDailyQuestion(q: DailyQuestion): Promise<void> {
  await runSilent(() =>
    supabase.from('daily_questions').upsert(
      {
        id: ensureUuid(q.id),
        coach_id: isUuid(q.coach_id) ? q.coach_id : null,
        coach_name: q.coach_name,
        title: q.title,
        question_text: q.question_text,
        image_url: q.image_url || null,
        exam_type: q.exam_type,
        subject: q.subject,
        topic: q.topic,
        difficulty: q.difficulty,
        question_type: q.question_type,
        options: q.options,
        correct_answer: q.correct_answer,
        solution_explanation: q.solution_explanation,
        time_limit_minutes: q.time_limit_minutes,
        xp_reward: q.xp_reward,
        start_time: q.start_time,
        end_time: q.end_time,
        active: q.active,
      },
      { onConflict: 'id' }
    )
  );
}

export async function deleteDailyQuestionFromSupabase(id: string): Promise<void> {
  await runSilent(() =>
    supabase.from('daily_questions').delete().eq('id', ensureUuid(id))
  );
}

export async function persistDailyQuestionAnswer(
  studentId: string,
  submission: DailyQuestionSubmission
): Promise<void> {
  if (!isUuid(studentId)) return;
  await runSilent(() =>
    supabase.from('daily_question_answers').upsert(
      {
        id: ensureUuid(submission.id),
        question_id: ensureUuid(submission.question_id),
        student_id: studentId,
        student_name: submission.student_name,
        selected_answer: submission.selected_answer,
        is_correct: submission.is_correct,
        time_spent_seconds: submission.time_spent_seconds,
        xp_earned: submission.xp_earned,
        submitted_at: submission.submitted_at,
      },
      { onConflict: 'question_id,student_id', ignoreDuplicates: true }
    )
  );
}

interface MessageTableSchema {
  inspected: boolean;
  hasReceiverId: boolean;
  hasRecipientId: boolean;
  hasSenderName: boolean;
  textCols: Array<'content' | 'text' | 'message'>;
  readCols: Array<'is_read' | 'read'>;
}

const DEFAULT_MESSAGE_SCHEMA: MessageTableSchema = {
  inspected: false,
  hasReceiverId: true,
  hasRecipientId: false,
  hasSenderName: false,
  textCols: ['content', 'text'],
  readCols: ['is_read'],
};

let resolvedMessageSchema: MessageTableSchema = {
  ...DEFAULT_MESSAGE_SCHEMA,
  textCols: [...DEFAULT_MESSAGE_SCHEMA.textCols],
  readCols: [...DEFAULT_MESSAGE_SCHEMA.readCols],
};

export function resetMessageSchemaAdapterCache(): void {
  resolvedMessageSchema = {
    ...DEFAULT_MESSAGE_SCHEMA,
    textCols: [...DEFAULT_MESSAGE_SCHEMA.textCols],
    readCols: [...DEFAULT_MESSAGE_SCHEMA.readCols],
  };
}

export function inspectMessageRowColumns(sampleRow: Record<string, any> | null | undefined): void {
  if (!sampleRow || typeof sampleRow !== 'object') return;
  const textCols: Array<'content' | 'text' | 'message'> = [];
  if ('content' in sampleRow) textCols.push('content');
  if ('text' in sampleRow) textCols.push('text');
  if ('message' in sampleRow) textCols.push('message');

  const readCols: Array<'is_read' | 'read'> = [];
  if ('is_read' in sampleRow) readCols.push('is_read');
  if ('read' in sampleRow) readCols.push('read');

  resolvedMessageSchema = {
    inspected: true,
    hasReceiverId: 'receiver_id' in sampleRow,
    hasRecipientId: 'recipient_id' in sampleRow,
    hasSenderName: 'sender_name' in sampleRow,
    textCols: textCols.length > 0 ? textCols : ['content'],
    readCols: readCols.length > 0 ? readCols : ['is_read'],
  };
}

async function probeMessageColumnExists(column: string): Promise<boolean | null> {
  try {
    const query = supabase.from('messages') as unknown as {
      select?: (cols: string) => { limit: (n: number) => Promise<{ error: unknown }> };
    };
    if (typeof query?.select !== 'function') return null;
    const res = await query.select(column).limit(0);
    if (!res?.error) return true;
    if (isMissingColumnError(res.error)) return false;
    return null;
  } catch {
    return null;
  }
}

async function resolveMessageSchemaReadOnly(): Promise<MessageTableSchema> {
  if (resolvedMessageSchema.inspected) {
    return resolvedMessageSchema;
  }

  try {
    const query = supabase.from('messages') as unknown as {
      select?: (cols: string) => { limit: (n: number) => Promise<{ data?: any[]; error: unknown }> };
    };
    if (typeof query?.select !== 'function') {
      return resolvedMessageSchema;
    }

    // Fast path: 1 single read-only query checks the verified live schema columns
    const liveProbe = await query
      .select('id,student_id,coach_id,sender_id,receiver_id,sender_role,content,text,is_read,created_at')
      .limit(0);

    if (!liveProbe?.error) {
      resolvedMessageSchema = {
        inspected: true,
        hasReceiverId: true,
        hasRecipientId: false,
        hasSenderName: false,
        textCols: ['content', 'text'],
        readCols: ['is_read'],
      };
      return resolvedMessageSchema;
    }

    if (!isMissingColumnError(liveProbe.error)) {
      return resolvedMessageSchema;
    }

    // Alternate/legacy schema detected via read-only column probes (no trial inserts!)
    const [
      hasReceiverId,
      hasRecipientId,
      hasSenderName,
      hasContent,
      hasText,
      hasMessage,
      hasIsRead,
      hasRead,
    ] = await Promise.all([
      probeMessageColumnExists('receiver_id'),
      probeMessageColumnExists('recipient_id'),
      probeMessageColumnExists('sender_name'),
      probeMessageColumnExists('content'),
      probeMessageColumnExists('text'),
      probeMessageColumnExists('message'),
      probeMessageColumnExists('is_read'),
      probeMessageColumnExists('read'),
    ]);

    const textCols: Array<'content' | 'text' | 'message'> = [];
    if (hasContent === true) textCols.push('content');
    if (hasText === true) textCols.push('text');
    if (hasMessage === true) textCols.push('message');

    const readCols: Array<'is_read' | 'read'> = [];
    if (hasIsRead === true) readCols.push('is_read');
    if (hasRead === true) readCols.push('read');

    if (textCols.length > 0 || readCols.length > 0) {
      resolvedMessageSchema = {
        inspected: true,
        hasReceiverId: hasReceiverId === true,
        hasRecipientId: hasRecipientId === true,
        hasSenderName: hasSenderName === true,
        textCols: textCols.length > 0 ? textCols : ['content'],
        readCols: readCols.length > 0 ? readCols : ['is_read'],
      };
    }
  } catch {
    // Keep safe defaults
  }

  return resolvedMessageSchema;
}

export function extractMessageColumnFromError(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const err = error as { message?: string; details?: string };
  const text = `${err.message || ''} ${err.details || ''}`;
  const pgrstMatch = text.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1].toLowerCase();
  const pgColMatch = text.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+(?:of relation|does not exist)/i);
  if (pgColMatch?.[1]) return pgColMatch[1].toLowerCase();
  const pgDotMatch = text.match(/column\s+messages\.([a-zA-Z0-9_]+)\s+does not exist/i);
  if (pgDotMatch?.[1]) return pgDotMatch[1].toLowerCase();
  const notNullMatch = text.match(/null value in column "([a-zA-Z0-9_]+)"/i);
  if (notNullMatch?.[1]) return notNullMatch[1].toLowerCase();
  return null;
}

function formatMessageTimestamp(iso?: string | null): string {
  if (!iso) return 'Bugün';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Bugün';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (sameDay) return timeStr;
  return `${date.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' })} ${timeStr}`;
}

export function isMessageRowRead(row: Record<string, any> | null | undefined): boolean {
  if (!row || typeof row !== 'object') return false;
  const hasIsRead = 'is_read' in row && row.is_read !== null && row.is_read !== undefined;
  const hasRead = 'read' in row && row.read !== null && row.read !== undefined;
  if (hasIsRead && hasRead) {
    return Boolean(row.is_read || row.read);
  }
  return Boolean(row.is_read ?? row.read ?? false);
}

export function isIncomingUnreadMessage(
  msg: { read?: boolean; sender_id?: string; sender_role?: UserRole } | null | undefined,
  currentRole: UserRole,
  currentUserId?: string
): boolean {
  if (!msg || msg.read) return false;
  if (currentUserId && msg.sender_id) {
    return msg.sender_id !== currentUserId;
  }
  return msg.sender_role !== currentRole;
}

export function computeTotalUnreadMessages(params: {
  activeRole: UserRole;
  currentUserId?: string;
  activeThreadId?: string | null;
  activeMessages: CoachMessage[];
  threadSummaries?: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
}): number {
  const { activeRole, currentUserId, activeThreadId, activeMessages, threadSummaries } = params;
  const activeUnread = activeMessages.filter((m) =>
    isIncomingUnreadMessage(m, activeRole, currentUserId)
  ).length;

  if (activeRole !== 'coach') {
    return activeUnread;
  }

  const summaries = threadSummaries || {};
  let total = 0;
  let countedActiveThread = false;

  for (const [sid, info] of Object.entries(summaries)) {
    if (activeThreadId && sid === activeThreadId) {
      total += activeUnread;
      countedActiveThread = true;
    } else {
      total += Math.max(0, info?.unreadCount || 0);
    }
  }

  if (activeThreadId && !countedActiveThread) {
    total += activeUnread;
  }

  return total;
}

export function sortCoachConversations<
  T extends { unreadCount: number; lastMessageTs: number; name: string },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aHasUnread = a.unreadCount > 0 ? 1 : 0;
    const bHasUnread = b.unreadCount > 0 ? 1 : 0;
    if (bHasUnread !== aHasUnread) return bHasUnread - aHasUnread;
    if (b.lastMessageTs !== a.lastMessageTs) return b.lastMessageTs - a.lastMessageTs;
    return a.name.localeCompare(b.name, 'tr');
  });
}

export function mapMessageRow(m: any): CoachMessage {
  const role: UserRole = m.sender_role === 'coach' ? 'coach' : 'student';
  return {
    id: m.id,
    sender_id: m.sender_id,
    sender_name: m.sender_name || (role === 'coach' ? 'Akademik Koç' : 'Öğrenci'),
    sender_role: role,
    message: String(m.message ?? m.text ?? m.content ?? ''),
    created_at: formatMessageTimestamp(m.created_at),
    created_at_iso: m.created_at || undefined,
    read: isMessageRowRead(m),
  };
}

export function sortMessagesChronologically(list: CoachMessage[]): CoachMessage[] {
  return [...list].sort((a, b) => {
    const aTime = a.created_at_iso ? Date.parse(a.created_at_iso) : 0;
    const bTime = b.created_at_iso ? Date.parse(b.created_at_iso) : 0;
    const aValid = Number.isNaN(aTime) ? 0 : aTime;
    const bValid = Number.isNaN(bTime) ? 0 : bTime;
    if (aValid !== bValid) return aValid - bValid;
    return a.id.localeCompare(b.id);
  });
}

export function deduplicateAndSortMessages(list: CoachMessage[]): CoachMessage[] {
  const map = new Map<string, CoachMessage>();
  for (const item of list) {
    if (!item || !item.id) continue;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      map.set(item.id, {
        ...existing,
        ...item,
        read: Boolean(existing.read || item.read),
        created_at_iso: item.created_at_iso || existing.created_at_iso,
      });
    }
  }
  return sortMessagesChronologically(Array.from(map.values()));
}

export async function persistMessage(
  studentId: string,
  msg: CoachMessage,
  coachId?: string
): Promise<PersistResult> {
  if (!isUuid(studentId) || !isUuid(msg.sender_id)) {
    return {
      ok: false,
      stage: 'validation',
      error: 'Geçersiz mesaj gönderen veya öğrenci kimliği.',
    };
  }
  if (!msg.message || !msg.message.trim()) {
    return { ok: false, stage: 'validation', error: 'Mesaj metni boş olamaz.' };
  }
  try {
    let resolvedCoachId = isUuid(coachId) ? coachId : null;
    if (!resolvedCoachId) {
      const { data: stRow, error: coachLookupError } = await supabase
        .from('profiles')
        .select('coach_id')
        .eq('id', studentId)
        .maybeSingle();
      if (coachLookupError) {
        return {
          ok: false,
          stage: classifySupabaseErrorStage(coachLookupError),
          error: formatUserFacingSupabaseError(
            coachLookupError,
            'messages.lookup_coach',
            'Koç eşleşmesi doğrulanamadı.'
          ),
        };
      }
      if (stRow?.coach_id && isUuid(stRow.coach_id)) {
        resolvedCoachId = stRow.coach_id;
      }
    }
    if (!resolvedCoachId && msg.sender_role === 'coach') {
      resolvedCoachId = msg.sender_id;
    }
    if (!resolvedCoachId) {
      return {
        ok: false,
        stage: 'validation',
        error: 'Mesaj gönderebilmek için eşleşmiş bir koç hesabı bulunamadı.',
      };
    }

    const receiverId = msg.sender_role === 'coach' ? studentId : resolvedCoachId;
    if (!isUuid(receiverId) || msg.sender_id === receiverId) {
      return {
        ok: false,
        stage: 'validation',
        error: 'Kendinize mesaj gönderemezsiniz; geçerli bir alıcı gereklidir.',
      };
    }

    const schema = await resolveMessageSchemaReadOnly();
    const messageUuid = ensureUuid(msg.id);
    const createdAtIso = msg.created_at_iso || new Date().toISOString();
    const cleanText = msg.message.trim();

    const payload: Record<string, any> = {
      id: messageUuid,
      student_id: studentId,
      coach_id: resolvedCoachId,
      sender_id: msg.sender_id,
      sender_role: msg.sender_role,
      created_at: createdAtIso,
    };

    if (schema.hasReceiverId) {
      payload.receiver_id = receiverId;
    }
    if (schema.hasRecipientId) {
      payload.recipient_id = receiverId;
    }
    if (schema.hasSenderName) {
      payload.sender_name = msg.sender_name;
    }

    for (const col of schema.textCols) {
      payload[col] = cleanText;
    }
    for (const col of schema.readCols) {
      payload[col] = Boolean(msg.read);
    }

    const { error } = await supabase.from('messages').insert(payload);
    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(error, 'messages.insert', 'Mesaj kaydedilemedi.'),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(err, 'messages.insert_catch', 'Mesaj kaydedilemedi.'),
    };
  }
}

export async function loadMessagesForStudent(
  studentId: string
): Promise<{ ok: boolean; messages?: CoachMessage[]; error?: string }> {
  if (!isUuid(studentId)) return { ok: false, error: 'Geçersiz öğrenci kimliği.' };
  try {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: true });
    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(error, 'messages.select', 'Mesajlar yüklenemedi.'),
      };
    }
    if (Array.isArray(data) && data.length > 0) {
      inspectMessageRowColumns(data[0]);
    }
    const messages = Array.isArray(data) ? deduplicateAndSortMessages(data.map(mapMessageRow)) : [];
    return { ok: true, messages };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(err, 'messages.select_catch', 'Mesajlar yüklenemedi.'),
    };
  }
}

export async function loadCoachMessageThreads(
  studentIds: string[],
  coachId?: string,
  currentUserId?: string
): Promise<{
  ok: boolean;
  threads: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
  error?: string;
}> {
  const validIds = studentIds.filter((id) => isUuid(id));
  const hasCoachId = Boolean(coachId && isUuid(coachId));
  if (validIds.length === 0 && !hasCoachId) return { ok: true, threads: {} };
  try {
    let primaryRows: any[] = [];
    if (validIds.length > 0) {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .in('student_id', validIds)
        .order('created_at', { ascending: false });
      if (error) {
        return {
          ok: false,
          threads: {},
          error: formatUserFacingSupabaseError(
            error,
            'messages.threads',
            'Mesaj özetleri yüklenemedi.'
          ),
        };
      }
      if (Array.isArray(data)) primaryRows = data;
    }

    let coachRows: any[] = [];
    if (hasCoachId) {
      try {
        const coachQuery = supabase.from('messages').select('*') as any;
        if (typeof coachQuery?.eq === 'function') {
          const { data: cData, error: cError } = await coachQuery
            .eq('coach_id', coachId)
            .order('created_at', { ascending: false });
          if (!cError && Array.isArray(cData)) {
            coachRows = cData;
          } else if (cError && validIds.length === 0) {
            return {
              ok: false,
              threads: {},
              error: formatUserFacingSupabaseError(
                cError,
                'messages.threads_coach',
                'Mesaj özetleri yüklenemedi.'
              ),
            };
          }
        }
      } catch {
        // Non-fatal if fallback query isn't supported in minimal test mocks
      }
    }

    const dedupedRowsMap = new Map<string, any>();
    for (const row of [...primaryRows, ...coachRows]) {
      if (row && row.id) {
        dedupedRowsMap.set(String(row.id), row);
      }
    }
    const allRows = Array.from(dedupedRowsMap.values()).sort((a, b) => {
      const ta = a?.created_at ? Date.parse(a.created_at) : 0;
      const tb = b?.created_at ? Date.parse(b.created_at) : 0;
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });

    if (allRows.length > 0) {
      inspectMessageRowColumns(allRows[0]);
    }

    const effectiveCoachUserId = currentUserId || (hasCoachId ? coachId : undefined);
    const summary: Record<string, { unreadCount: number; lastMessage?: CoachMessage }> = {};
    for (const row of allRows) {
      const sid = row.student_id as string;
      if (!sid) continue;
      const mapped = mapMessageRow(row);
      if (!summary[sid]) {
        summary[sid] = {
          unreadCount: 0,
          lastMessage: mapped,
        };
      }
      if (isIncomingUnreadMessage(mapped, 'coach', effectiveCoachUserId)) {
        summary[sid].unreadCount += 1;
      }
    }
    return { ok: true, threads: summary };
  } catch (err: unknown) {
    return {
      ok: false,
      threads: {},
      error: formatUserFacingSupabaseError(
        err,
        'messages.threads_catch',
        'Mesaj özetleri yüklenemedi.'
      ),
    };
  }
}

export function pickMostRecentMessageStudentId(
  threads: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>,
  validStudentIds?: string[]
): string | null {
  const allowedSet = validStudentIds ? new Set(validStudentIds) : null;
  let bestId: string | null = null;
  let bestTime = -1;

  for (const [studentId, summary] of Object.entries(threads || {})) {
    if (allowedSet && !allowedSet.has(studentId)) continue;
    const msg = summary?.lastMessage;
    if (!msg) continue;
    const parsed = msg.created_at_iso ? Date.parse(msg.created_at_iso) : 0;
    const ts = Number.isNaN(parsed) ? 0 : parsed;
    if (ts > bestTime || bestId === null) {
      bestTime = ts;
      bestId = studentId;
    }
  }

  return bestId;
}

export async function loadStudentProfilesByIds(
  studentIds: string[]
): Promise<Partial<StudentProfile>[]> {
  const validIds = studentIds.filter((id) => isUuid(id));
  if (validIds.length === 0) return [];
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, role, full_name, username, avatar_url, grade_level, exam_type, ayt_field, target_university, target_department, xp, earned_xp_total, weekly_xp, gold, streak_days, league'
      )
      .in('id', validIds);

    const resolvedRows = !error && Array.isArray(data) ? [...data] : [];
    const foundIds = new Set(resolvedRows.map((r: any) => r.id));
    const missingIds = validIds.filter((id) => !foundIds.has(id));

    if (missingIds.length > 0) {
      const { data: pubData, error: pubErr } = await supabase
        .from('frekans_public_profiles')
        .select('id, role, full_name, username, avatar_url, exam_type, ayt_field')
        .in('id', missingIds);
      if (!pubErr && Array.isArray(pubData)) {
        resolvedRows.push(
          ...pubData.map((p: any) => ({
            ...p,
            grade_level: undefined,
            target_university: undefined,
            target_department: undefined,
            xp: 0,
            earned_xp_total: 0,
            weekly_xp: 0,
            gold: 0,
            streak_days: 0,
            league: 'Bronz',
          }))
        );
      }
    }

    if (resolvedRows.length === 0) return [];
    return resolvedRows.map((s: any) => ({
      id: s.id,
      role: 'student',
      full_name: s.full_name || 'Öğrenci',
      username: s.username || 'ogrenci',
      avatar_url: s.avatar_url ?? undefined,
      grade_level: s.grade_level ?? undefined,
      exam_type: s.exam_type || 'YKS',
      ayt_field: s.ayt_field ?? undefined,
      target_university: s.target_university ?? undefined,
      target_department: s.target_department ?? undefined,
      xp: typeof s.xp === 'number' ? s.xp : 0,
      earned_xp_total: typeof s.earned_xp_total === 'number' ? s.earned_xp_total : 0,
      weekly_xp: typeof s.weekly_xp === 'number' ? s.weekly_xp : 0,
      gold: typeof s.gold === 'number' ? s.gold : 0,
      streak_days: typeof s.streak_days === 'number' ? s.streak_days : 0,
      league: s.league || 'Bronz',
    }));
  } catch {
    return [];
  }
}

export async function markMessagesReadInSupabase(
  studentId: string,
  senderRoleToMark: UserRole
): Promise<PersistResult> {
  if (!isUuid(studentId)) return { ok: false, error: 'Geçersiz öğrenci kimliği.' };
  try {
    const schema = await resolveMessageSchemaReadOnly();
    const readCols = schema.readCols.length > 0 ? schema.readCols : (['is_read'] as Array<'is_read' | 'read'>);
    const updatePayload: Record<string, boolean> = {};
    for (const col of readCols) {
      updatePayload[col] = true;
    }

    let query = supabase
      .from('messages')
      .update(updatePayload)
      .eq('student_id', studentId)
      .eq('sender_role', senderRoleToMark) as any;

    if (readCols.length === 1) {
      query = query.eq(readCols[0], false);
    } else if (typeof query.or === 'function') {
      query = query.or(readCols.map((c) => `${c}.eq.false`).join(','));
    } else {
      query = query.eq(readCols[0], false);
    }

    const { error } = await query;

    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(
          error,
          'messages.mark_read',
          'Okundu bilgisi güncellenemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'messages.mark_read_catch',
        'Okundu bilgisi güncellenemedi.'
      ),
    };
  }
}

// ----------------------------------------------------------------------------
// Frekans Kullanıcı Adı ve Profil Güncellemesi + Sosyal Ağ Kalıcılığı
// ----------------------------------------------------------------------------
const FREKANS_USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export async function updateUserFrekansProfile(
  userId: string,
  patch: {
    full_name?: string;
    username: string;
    bio?: string;
    avatar_url?: string;
    cover_url?: string;
  }
): Promise<PersistResult<{ username: string }>> {
  if (!isUuid(userId)) {
    return { ok: false, error: 'Geçerli bir kullanıcı oturumu bulunamadı.' };
  }

  const normalizedUsername = patch.username.trim().toLowerCase().replace(/^@+/, '');
  if (!FREKANS_USERNAME_REGEX.test(normalizedUsername)) {
    return {
      ok: false,
      error:
        'Kullanıcı adı 3–24 karakter olmalı ve yalnızca küçük harf (a-z), rakam (0-9) veya alt çizgi (_) içermelidir.',
    };
  }

  try {
    let checkRes = await supabase
      .from('frekans_public_profiles')
      .select('id')
      .ilike('username', normalizedUsername)
      .neq('id', userId)
      .limit(1);

    if (checkRes.error && isMissingColumnOrSchemaError(checkRes.error)) {
      checkRes = await supabase
        .from('profiles')
        .select('id')
        .ilike('username', normalizedUsername)
        .neq('id', userId)
        .limit(1);
    }

    const { data: conflictRows, error: checkErr } = checkRes;

    if (checkErr && !isMissingColumnOrSchemaError(checkErr)) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          checkErr,
          'profiles.username_check',
          'Kullanıcı adı kontrol edilemedi.'
        ),
      };
    }
    if (Array.isArray(conflictRows) && conflictRows.length > 0) {
      return { ok: false, error: 'Bu kullanıcı adı zaten alınmış.' };
    }

    const updatePayload: Record<string, any> = {
      username: normalizedUsername,
      updated_at: new Date().toISOString(),
    };
    if (patch.full_name !== undefined) updatePayload.full_name = patch.full_name;
    if (patch.bio !== undefined) updatePayload.bio = patch.bio;
    if (patch.avatar_url !== undefined) updatePayload.avatar_url = patch.avatar_url;
    if (patch.cover_url !== undefined) updatePayload.cover_url = patch.cover_url;

    const { error: updateErr } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId);

    if (updateErr) {
      const msgLower = (updateErr.message || '').toLowerCase();
      if (
        updateErr.code === '23505' ||
        msgLower.includes('duplicate key') ||
        msgLower.includes('unique')
      ) {
        return { ok: false, error: 'Bu kullanıcı adı zaten alınmış.' };
      }
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          updateErr,
          'profiles.frekans_update',
          'Profil bilgileri kaydedilemedi.'
        ),
      };
    }

    // Yazar kullanıcı adını mevcut gönderi, yorum, hikâye ve reels kayıtlarında senkronize et (en iyi çaba)
    const authorPatch: Record<string, any> = { author_username: normalizedUsername };
    if (patch.full_name) authorPatch.author_name = patch.full_name;
    await Promise.all([
      runSilent(() => supabase.from('frekans_posts').update(authorPatch).eq('author_id', userId)),
      runSilent(() => supabase.from('frekans_comments').update(authorPatch).eq('author_id', userId)),
      runSilent(() => supabase.from('frekans_stories').update(authorPatch).eq('author_id', userId)),
      runSilent(() => supabase.from('frekans_reels').update(authorPatch).eq('author_id', userId)),
    ]);

    return { ok: true, data: { username: normalizedUsername } };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'profiles.frekans_update_catch',
        'Profil bilgileri kaydedilemedi.'
      ),
    };
  }
}

function mapFrekansCommentRow(c: any): FrekansComment {
  return {
    id: c.id,
    target_id: c.post_id,
    parent_id: c.parent_comment_id || undefined,
    author_id: c.author_id,
    author_name: c.author_name || 'Kullanıcı',
    author_username: c.author_username || 'uye',
    author_avatar: c.author_avatar || undefined,
    text: c.text,
    created_at: c.created_at
      ? new Date(c.created_at).toLocaleDateString('tr-TR', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Bugün',
    created_at_iso: c.created_at || undefined,
    likes_count: 0,
    liked_by_me: false,
    hidden_by_owner: Boolean(c.is_hidden),
  };
}

export async function loadFrekansCommentsForPost(postId: string): Promise<{
  ok: boolean;
  comments: FrekansComment[];
  error?: string;
}> {
  if (!postId) return { ok: true, comments: [] };
  try {
    const { data, error } = await supabase
      .from('frekans_comments')
      .select(
        'id, post_id, author_id, author_name, author_username, author_avatar, text, parent_comment_id, is_hidden, created_at'
      )
      .eq('post_id', ensureUuid(postId))
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: true, comments: [] };
      }
      return {
        ok: false,
        comments: [],
        error: formatUserFacingSupabaseError(
          error,
          'frekans_comments.load',
          'Yorumlar yüklenemedi.'
        ),
      };
    }

    const comments = Array.isArray(data) ? data.map(mapFrekansCommentRow) : [];
    return { ok: true, comments };
  } catch (err: unknown) {
    return {
      ok: false,
      comments: [],
      error: formatUserFacingSupabaseError(
        err,
        'frekans_comments.load_catch',
        'Yorumlar yüklenemedi.'
      ),
    };
  }
}

export async function persistFrekansComment(
  comment: FrekansComment
): Promise<PersistResult<FrekansComment>> {
  if (!isUuid(comment.author_id)) {
    return { ok: false, error: 'Yorum yapabilmek için geçerli oturum bulunamadı.' };
  }
  const trimmedText = comment.text.trim();
  if (!trimmedText) {
    return { ok: false, error: 'Yorum metni boş olamaz.' };
  }

  try {
    const rowPayload = {
      id: ensureUuid(comment.id),
      post_id: ensureUuid(comment.target_id),
      author_id: comment.author_id,
      author_name: comment.author_name,
      author_username: comment.author_username,
      author_avatar: comment.author_avatar || null,
      text: trimmedText,
      parent_comment_id: comment.parent_id ? ensureUuid(comment.parent_id) : null,
      is_hidden: Boolean(comment.hidden_by_owner),
      created_at: comment.created_at_iso || new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('frekans_comments')
      .upsert(rowPayload, { onConflict: 'id' })
      .select(
        'id, post_id, author_id, author_name, author_username, author_avatar, text, parent_comment_id, is_hidden, created_at'
      )
      .single();

    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'frekans_comments.upsert',
          'Yorum veritabanına kaydedilemedi.'
        ),
      };
    }
    return { ok: true, data: data ? mapFrekansCommentRow(data) : comment };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_comments.upsert_catch',
        'Yorum veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function updateFrekansComment(
  commentId: string,
  authorId: string,
  newText: string
): Promise<PersistResult> {
  if (!isUuid(authorId)) {
    return { ok: false, error: 'Geçersiz oturum.' };
  }
  const trimmed = newText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Yorum metni boş olamaz.' };
  }

  try {
    const { data, error } = await supabase
      .from('frekans_comments')
      .update({ text: trimmed })
      .eq('id', ensureUuid(commentId))
      .eq('author_id', authorId)
      .select('id');

    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'frekans_comments.update',
          'Yorum güncellenemedi.'
        ),
      };
    }
    if (!data || data.length === 0) {
      return { ok: false, error: 'Yorum güncellenemedi veya düzenleme yetkiniz yok.' };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_comments.update_catch',
        'Yorum güncellenemedi.'
      ),
    };
  }
}

export async function updateFrekansCommentHidden(
  commentId: string,
  isHidden: boolean
): Promise<PersistResult> {
  try {
    const { data, error } = await supabase
      .from('frekans_comments')
      .update({ is_hidden: isHidden })
      .eq('id', ensureUuid(commentId))
      .select('id');

    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'frekans_comments.hide',
          'Yorum görünürlüğü güncellenemedi.'
        ),
      };
    }
    if (!data || data.length === 0) {
      return { ok: false, error: 'Yorum gizleme yetkisi reddedildi.' };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_comments.hide_catch',
        'Yorum görünürlüğü güncellenemedi.'
      ),
    };
  }
}

export async function deleteFrekansComment(
  commentId: string,
  authorId: string
): Promise<PersistResult> {
  if (!isUuid(authorId)) {
    return { ok: false, error: 'Geçersiz oturum.' };
  }
  const commentUuid = ensureUuid(commentId);
  try {
    await runSilent(() =>
      supabase.from('frekans_comments').delete().eq('parent_comment_id', commentUuid)
    );
    const { data, error } = await supabase
      .from('frekans_comments')
      .delete()
      .eq('id', commentUuid)
      .eq('author_id', authorId)
      .select('id');

    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'frekans_comments.delete',
          'Yorum silinemedi.'
        ),
      };
    }
    if (!data || data.length === 0) {
      return { ok: false, error: 'Yorum silinemedi veya silme yetkiniz yok.' };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_comments.delete_catch',
        'Yorum silinemedi.'
      ),
    };
  }
}

let frekansReactionEmojiColMissing = false;
let frekansReelCommentsColChecked: boolean | null = null;
let frekansReelReactionsColChecked: boolean | null = null;

export function resetFrekansSchemaAdapterCache(): void {
  frekansReactionEmojiColMissing = false;
  frekansReelCommentsColChecked = null;
  frekansReelReactionsColChecked = null;
}

export function isNonPersistentMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('blob:') || trimmed.startsWith('data:');
}

export function isStoryStillActive(
  story: { expires_at?: string | null; media_url?: string | null; story_type?: string | null },
  nowMs = Date.now(),
  rejectBlobMedia = false
): boolean {
  if (!story.expires_at) return false;
  const expMs = Date.parse(story.expires_at);
  if (Number.isNaN(expMs) || expMs <= nowMs) return false;
  if (rejectBlobMedia && isNonPersistentMediaUrl(story.media_url)) return false;
  return true;
}

function mapFrekansPostRow(
  p: any,
  reactionsList: any[],
  commentsList: FrekansComment[],
  currentUserId: string,
  myFollowingSet: Set<string>
): FrekansPost {
  const postReactions = reactionsList.filter((r: any) => r.post_id === p.id);
  const likeRows = postReactions.filter((r: any) => r.reaction_type === 'like');
  const saveRows = postReactions.filter((r: any) => r.reaction_type === 'save');
  const repostRows = postReactions.filter((r: any) => r.reaction_type === 'repost');
  const reactionCounts: Record<string, number> = {};
  let myEmoji: string | undefined;

  for (const r of postReactions) {
    let emojiVal: string | undefined;
    if (r.reaction_type === 'emoji' && r.emoji) {
      emojiVal = String(r.emoji);
    } else if (typeof r.reaction_type === 'string' && r.reaction_type.startsWith('emoji:')) {
      emojiVal = r.reaction_type.slice(6);
    }
    if (emojiVal) {
      reactionCounts[emojiVal] = (reactionCounts[emojiVal] || 0) + 1;
      if (r.user_id === currentUserId) {
        myEmoji = emojiVal;
      }
    }
  }

  const postComments = commentsList.filter((c) => c.target_id === p.id);
  const visibleCommentCount = postComments.filter((c) => !c.hidden_by_owner).length;
  const replyPerm = p.reply_permission;
  const normalizedReplyPerm: FrekansReplyPermission =
    replyPerm === 'followers' || replyPerm === 'mentioned' ? replyPerm : 'public';

  return {
    id: p.id,
    author_id: p.author_id,
    author_name: p.author_name,
    author_username: p.author_username,
    author_avatar: p.author_avatar || undefined,
    created_at: p.created_at
      ? new Date(p.created_at).toLocaleDateString('tr-TR')
      : 'Bugün',
    created_at_iso: p.created_at || undefined,
    text: p.text,
    media_url: p.media_url || undefined,
    media_type: p.media_type || undefined,
    media_items: Array.isArray(p.media_items) ? p.media_items : [],
    subject_tag: p.subject_tag || 'Genel',
    category: p.category || undefined,
    hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
    tagged_usernames: Array.isArray(p.tagged_usernames) ? p.tagged_usernames : [],
    location: p.location || undefined,
    allow_comments: p.allow_comments !== false,
    visibility: p.visibility || 'public',
    archived: Boolean(p.archived),
    pinned: Boolean(p.pinned),
    reply_permission: normalizedReplyPerm,
    allow_quote: p.allow_quote !== false,
    quoted_post_id: p.quoted_post_id || undefined,
    repost_of_id: p.repost_of_id || undefined,
    community_id: p.community_id || undefined,
    community_name: p.community_name || undefined,
    academic_share: p.academic_share || undefined,
    likes_count: Math.max(Number(p.likes_count || 0), likeRows.length),
    liked_by_me: likeRows.some((r: any) => r.user_id === currentUserId),
    saved_by_me: saveRows.some((r: any) => r.user_id === currentUserId),
    reposts_count: Math.max(Number(p.reposts_count || 0), repostRows.length),
    reposted_by_me: repostRows.some((r: any) => r.user_id === currentUserId),
    comments: postComments,
    comments_count: visibleCommentCount,
    shares_count: Number(p.shares_count || 0),
    my_reaction: myEmoji,
    reaction_counts: reactionCounts,
    is_following_author: myFollowingSet.has(p.author_id),
  };
}

export async function loadFrekansDataFromSupabase(
  currentUserId: string,
  pageSize = 15
): Promise<{
  available: boolean;
  users?: FrekansUser[];
  posts?: FrekansPost[];
  comments?: FrekansComment[];
  stories?: FrekansStory[];
  reels?: FrekansReel[];
  reelsAvailable?: boolean;
  reelsError?: string;
  reelInteractionsAvailable?: { comments: boolean; reactions: boolean };
  storiesError?: string;
  feedError?: string;
  followNotifications?: FrekansNotification[];
  hasMorePosts?: boolean;
}> {
  if (!isUuid(currentUserId)) return { available: false };
  try {
    const nowIso = new Date().toISOString();
    const [publicProfilesRes, postsRes, storiesRes, followsRes, readsRes, reelsRes] = await Promise.all([
      supabase
        .from('frekans_public_profiles')
        .select('id, role, full_name, username, bio, avatar_url, cover_url, exam_type, ayt_field')
        .limit(200),
      supabase
        .from('frekans_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(pageSize + 1),
      supabase
        .from('frekans_stories')
        .select('*')
        .or(`expires_at.gt.${nowIso},author_id.eq.${currentUserId}`)
        .order('created_at', { ascending: false }),
      supabase.from('frekans_follows').select('*'),
      supabase
        .from('user_notification_reads')
        .select('notification_id')
        .eq('user_id', currentUserId)
        .eq('is_read', true),
      loadFrekansReelsFromSupabase(currentUserId),
    ]);

    let resolvedProfilesRes: any = publicProfilesRes;
    if (
      (publicProfilesRes.error && isMissingColumnOrSchemaError(publicProfilesRes.error)) ||
      (!publicProfilesRes.error &&
        (!Array.isArray(publicProfilesRes.data) || publicProfilesRes.data.length === 0))
    ) {
      resolvedProfilesRes = await supabase
        .from('profiles')
        .select('id, role, full_name, username, bio, avatar_url, cover_url, exam_type, ayt_field')
        .limit(200);
    }

    if (postsRes.error && isMissingSchemaError(postsRes.error)) {
      return { available: false };
    }

    const feedError = postsRes.error
      ? formatUserFacingSupabaseError(postsRes.error, 'frekans_posts.load', 'Frekans akışı yüklenemedi.')
      : undefined;

    const storiesError =
      storiesRes.error && !isMissingSchemaError(storiesRes.error)
        ? formatUserFacingSupabaseError(
            storiesRes.error,
            'frekans_stories.load',
            'Hikâyeler yüklenemedi.'
          )
        : undefined;

    const rawPosts = !postsRes.error && Array.isArray(postsRes.data) ? postsRes.data : [];
    const hasMorePosts = rawPosts.length > pageSize;
    const slicedPosts = rawPosts.slice(0, pageSize);
    const postIds = slicedPosts.map((p: any) => p.id).filter(Boolean);

    let reactionsList: any[] = [];
    let commentsList: FrekansComment[] = [];
    if (postIds.length > 0) {
      const [reactionsRes, commentsRes] = await Promise.all([
        supabase.from('frekans_reactions').select('*').in('post_id', postIds),
        supabase
          .from('frekans_comments')
          .select(
            'id, post_id, author_id, author_name, author_username, author_avatar, text, parent_comment_id, is_hidden, created_at'
          )
          .in('post_id', postIds)
          .order('created_at', { ascending: true }),
      ]);
      if (!reactionsRes.error && Array.isArray(reactionsRes.data)) {
        reactionsList = reactionsRes.data;
      }
      if (!commentsRes.error && Array.isArray(commentsRes.data)) {
        commentsList = commentsRes.data.map(mapFrekansCommentRow);
      }
    }

    const followsList = !followsRes.error && Array.isArray(followsRes.data) ? followsRes.data : [];
    const readNotificationSet = new Set<string>(
      !readsRes.error && Array.isArray(readsRes.data)
        ? readsRes.data.map((r: any) => String(r.notification_id))
        : []
    );

    const rawProfiles =
      !resolvedProfilesRes.error && Array.isArray(resolvedProfilesRes.data)
        ? [...resolvedProfilesRes.data]
        : [];
    if (!rawProfiles.some((p: any) => p.id === currentUserId)) {
      const { data: selfRow } = await supabase
        .from('profiles')
        .select('id, role, full_name, username, bio, avatar_url, cover_url, exam_type, ayt_field')
        .eq('id', currentUserId)
        .maybeSingle();
      if (selfRow) rawProfiles.unshift(selfRow);
    }

    const users: FrekansUser[] | undefined =
      rawProfiles.length > 0
        ? rawProfiles.map((p: any) => ({
            id: p.id,
            full_name: p.full_name || 'Mahfaza Öğrencisi',
            username: p.username || 'mahfaza_uye',
            bio: p.bio || '',
            avatar_url: p.avatar_url || undefined,
            cover_url: p.cover_url || undefined,
            joined_at: '2026',
            exam_type: p.exam_type || 'YKS',
            verified: p.role === 'coach',
            is_private: false,
            allow_tagging: true,
            allow_comments: true,
            followers_ids: Array.from(
              new Set(
                followsList
                  .filter((f: any) => f.following_id === p.id && f.status === 'accepted')
                  .map((f: any) => f.follower_id)
              )
            ),
            following_ids: Array.from(
              new Set(
                followsList
                  .filter((f: any) => f.follower_id === p.id && f.status === 'accepted')
                  .map((f: any) => f.following_id)
              )
            ),
            pending_request_ids: Array.from(
              new Set(
                followsList
                  .filter((f: any) => f.following_id === p.id && f.status === 'pending')
                  .map((f: any) => f.follower_id)
              )
            ),
          }))
        : undefined;

    const myFollowingSet = new Set(
      followsList
        .filter((f: any) => f.follower_id === currentUserId && f.status === 'accepted')
        .map((f: any) => f.following_id)
    );

    const rawPostsWithQuotes: FrekansPost[] = slicedPosts.map((p: any) =>
      mapFrekansPostRow(p, reactionsList, commentsList, currentUserId, myFollowingSet)
    );
    const postsByIdMap = new Map(rawPostsWithQuotes.map((item) => [item.id, item]));
    const posts: FrekansPost[] = rawPostsWithQuotes.map((item) =>
      item.quoted_post_id && postsByIdMap.has(item.quoted_post_id)
        ? { ...item, quoted_post: postsByIdMap.get(item.quoted_post_id) }
        : item
    );

    const nowMs = Date.now();
    const stories: FrekansStory[] | undefined =
      !storiesRes.error && Array.isArray(storiesRes.data)
        ? storiesRes.data
            .filter((s: any) => {
              const isText = s.story_type === 'text';
              if (!isText && isNonPersistentMediaUrl(s.media_url)) return false;
              if (s.author_id === currentUserId) return true;
              return isStoryStillActive(s, nowMs, !isText);
            })
            .map((s: any) => ({
              id: s.id,
              author_id: s.author_id,
              author_name: s.author_name,
              author_username: s.author_username || undefined,
              author_avatar: s.author_avatar || undefined,
              story_type: s.story_type === 'text' ? 'text' : s.story_type || 'image',
              media_url: s.story_type === 'text' ? '' : s.media_url || '',
              media_type: s.media_type || 'image',
              bg_gradient: s.bg_gradient || s.background_color || undefined,
              emoji_overlay: s.emoji_overlay || undefined,
              caption: s.caption || s.text_content || '',
              privacy: s.privacy || 'public',
              hidden_from_ids: Array.isArray(s.hidden_from_ids) ? s.hidden_from_ids : [],
              viewers: [],
              created_at: s.created_at
                ? new Date(s.created_at).toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Bugün',
              expires_at: s.expires_at,
              viewed: false,
            }))
        : undefined;

    const usersById = new Map((users || []).map((u) => [u.id, u]));
    const seenFollowPairs = new Set<string>();
    const followNotifications: FrekansNotification[] = [];
    for (const f of followsList) {
      if (f.following_id !== currentUserId || f.follower_id === currentUserId) continue;
      const pairKey = `${f.follower_id}->${f.following_id}`;
      if (seenFollowPairs.has(pairKey)) continue;
      seenFollowPairs.add(pairKey);

      const follower = usersById.get(f.follower_id);
      if (!follower) continue;
      const isPending = f.status === 'pending';
      const notifId = isPending
        ? `follow-req-${f.follower_id}-${f.following_id}`
        : `follow-${f.follower_id}-${f.following_id}`;

      followNotifications.push({
        id: notifId,
        type: isPending ? 'follow_request' : 'follow',
        actor_id: follower.id,
        actor_name: follower.full_name,
        actor_username: follower.username,
        actor_avatar: follower.avatar_url,
        text: isPending ? 'sana takip isteği gönderdi.' : 'seni takip etmeye başladı.',
        created_at: f.created_at
          ? new Date(f.created_at).toLocaleDateString('tr-TR')
          : 'Bugün',
        read: readNotificationSet.has(notifId),
        target_username: follower.username,
      });
    }

    const combinedComments =
      reelsRes.comments && reelsRes.comments.length > 0
        ? [...commentsList, ...reelsRes.comments]
        : commentsList;

    return {
      available: true,
      users,
      posts,
      comments: combinedComments,
      stories,
      reels: reelsRes.reels,
      reelsAvailable: reelsRes.available,
      reelsError: reelsRes.error,
      reelInteractionsAvailable: reelsRes.interactionsAvailable,
      storiesError,
      feedError,
      followNotifications,
      hasMorePosts,
    };
  } catch (err: unknown) {
    return {
      available: false,
      feedError: formatUserFacingSupabaseError(
        err,
        'frekans_data.load',
        'Frekans verileri yüklenemedi.'
      ),
    };
  }
}

export async function loadMoreFrekansPosts(
  currentUserId: string,
  beforeCreatedAtIso: string,
  pageSize = 15
): Promise<{
  ok: boolean;
  posts?: FrekansPost[];
  comments?: FrekansComment[];
  hasMorePosts?: boolean;
  error?: string;
}> {
  if (!isUuid(currentUserId)) return { ok: false, error: 'Geçersiz kullanıcı oturumu.' };
  if (!beforeCreatedAtIso) return { ok: true, posts: [], comments: [], hasMorePosts: false };

  try {
    const { data: postsData, error: postsError } = await supabase
      .from('frekans_posts')
      .select('*')
      .lt('created_at', beforeCreatedAtIso)
      .order('created_at', { ascending: false })
      .limit(pageSize + 1);

    if (postsError) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          postsError,
          'frekans_posts.load_more',
          'Daha fazla gönderi yüklenemedi.'
        ),
      };
    }

    const rawPosts = Array.isArray(postsData) ? postsData : [];
    const hasMorePosts = rawPosts.length > pageSize;
    const slicedPosts = rawPosts.slice(0, pageSize);
    const postIds = slicedPosts.map((p: any) => p.id).filter(Boolean);

    const [reactionsRes, commentsRes, followsRes] = await Promise.all([
      postIds.length > 0
        ? supabase.from('frekans_reactions').select('*').in('post_id', postIds)
        : Promise.resolve({ data: [], error: null }),
      postIds.length > 0
        ? supabase
            .from('frekans_comments')
            .select(
              'id, post_id, author_id, author_name, author_username, author_avatar, text, parent_comment_id, is_hidden, created_at'
            )
            .in('post_id', postIds)
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('frekans_follows')
        .select('following_id')
        .eq('follower_id', currentUserId)
        .eq('status', 'accepted'),
    ]);

    const reactionsList =
      !reactionsRes.error && Array.isArray(reactionsRes.data) ? reactionsRes.data : [];
    const commentsList: FrekansComment[] =
      !commentsRes.error && Array.isArray(commentsRes.data)
        ? commentsRes.data.map(mapFrekansCommentRow)
        : [];
    const myFollowingSet = new Set<string>(
      !followsRes.error && Array.isArray(followsRes.data)
        ? followsRes.data.map((f: any) => f.following_id)
        : []
    );

    const posts = slicedPosts.map((p: any) =>
      mapFrekansPostRow(p, reactionsList, commentsList, currentUserId, myFollowingSet)
    );
    return { ok: true, posts, comments: commentsList, hasMorePosts };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_posts.load_more_catch',
        'Daha fazla gönderi yüklenemedi.'
      ),
    };
  }
}

const FREKANS_POST_OPTIONAL_COLS = [
  'reply_permission',
  'allow_quote',
  'quoted_post_id',
  'repost_of_id',
  'community_id',
  'community_name',
  'reposts_count',
] as const;

export async function persistFrekansPost(post: FrekansPost): Promise<PersistResult> {
  if (!isUuid(post.author_id)) {
    return { ok: false, error: 'Geçersiz yazar kimliği.' };
  }
  const hasInvalidMedia =
    isNonPersistentMediaUrl(post.media_url) ||
    (post.media_items || []).some((m) => isNonPersistentMediaUrl(m.url));
  if (hasInvalidMedia) {
    return {
      ok: false,
      error: 'Gönderi medyası kalıcı depolamaya yüklenemedi. Lütfen medyayı yeniden seçin.',
    };
  }
  const workingPayload: Record<string, any> = {
    id: ensureUuid(post.id),
    author_id: post.author_id,
    author_name: post.author_name,
    author_username: post.author_username,
    author_avatar: post.author_avatar || null,
    text: post.text,
    media_url: post.media_url || null,
    media_type: post.media_type || null,
    media_items: post.media_items || [],
    subject_tag: post.subject_tag,
    category: post.category || null,
    hashtags: post.hashtags || [],
    tagged_usernames: post.tagged_usernames || [],
    location: post.location || null,
    visibility: post.visibility || 'public',
    archived: Boolean(post.archived),
    pinned: Boolean(post.pinned),
    reply_permission: post.reply_permission || 'public',
    allow_quote: post.allow_quote !== false,
    quoted_post_id: post.quoted_post_id ? ensureUuid(post.quoted_post_id) : null,
    repost_of_id: post.repost_of_id ? ensureUuid(post.repost_of_id) : null,
    community_id: post.community_id && isUuid(post.community_id) ? post.community_id : null,
    community_name: post.community_name || null,
    academic_share: post.academic_share || null,
    likes_count: post.likes_count,
    shares_count: post.shares_count ?? 0,
    reposts_count: post.reposts_count ?? 0,
  };

  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { error } = await supabase
        .from('frekans_posts')
        .upsert(workingPayload, { onConflict: 'id' });
      if (!error) {
        return { ok: true };
      }
      if (isMissingColumnError(error)) {
        const missingCol = extractMissingColumnFromError(error);
        const removable =
          missingCol && FREKANS_POST_OPTIONAL_COLS.includes(missingCol as any)
            ? missingCol
            : FREKANS_POST_OPTIONAL_COLS.find((c) => c in workingPayload);
        if (removable && removable in workingPayload) {
          delete workingPayload[removable];
          continue;
        }
      }
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_posts.upsert',
          'Gönderi kaydedilemedi.'
        ),
      };
    }
    return { ok: false, error: 'Gönderi şema uyumu nedeniyle kaydedilemedi.' };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_posts.upsert_catch',
        'Gönderi kaydedilemedi.'
      ),
    };
  }
}

export async function updateFrekansPost(post: FrekansPost): Promise<PersistResult> {
  if (!isUuid(post.author_id)) {
    return { ok: false, error: 'Geçersiz yazar kimliği.' };
  }
  const hasInvalidMedia =
    isNonPersistentMediaUrl(post.media_url) ||
    (post.media_items || []).some((m) => isNonPersistentMediaUrl(m.url));
  if (hasInvalidMedia) {
    return {
      ok: false,
      error: 'Gönderi medyası kalıcı depolamaya yüklenemedi. Lütfen medyayı yeniden seçin.',
    };
  }
  const { data: userData } = await supabase.auth.getUser();
  if (userData.user?.id && userData.user.id !== post.author_id) {
    return { ok: false, error: 'Yalnızca kendi gönderinizi düzenleyebilirsiniz.' };
  }

  const workingUpdate: Record<string, any> = {
    text: post.text,
    media_url: post.media_url || null,
    media_type: post.media_type || null,
    media_items: post.media_items || [],
    subject_tag: post.subject_tag,
    category: post.category || null,
    hashtags: post.hashtags || [],
    tagged_usernames: post.tagged_usernames || [],
    location: post.location || null,
    visibility: post.visibility || 'public',
    archived: Boolean(post.archived),
    pinned: Boolean(post.pinned),
    reply_permission: post.reply_permission || 'public',
    allow_quote: post.allow_quote !== false,
    community_id: post.community_id && isUuid(post.community_id) ? post.community_id : null,
    community_name: post.community_name || null,
    academic_share: post.academic_share || null,
  };

  try {
    for (let attempt = 0; attempt < 7; attempt++) {
      const { data, error } = await supabase
        .from('frekans_posts')
        .update(workingUpdate)
        .eq('id', ensureUuid(post.id))
        .eq('author_id', post.author_id)
        .select('id');

      if (error) {
        if (isMissingColumnError(error)) {
          const missingCol = extractMissingColumnFromError(error);
          const removable =
            missingCol && FREKANS_POST_OPTIONAL_COLS.includes(missingCol as any)
              ? missingCol
              : FREKANS_POST_OPTIONAL_COLS.find((c) => c in workingUpdate);
          if (removable && removable in workingUpdate) {
            delete workingUpdate[removable];
            continue;
          }
        }
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            error,
            'frekans_posts.update',
            'Gönderi güncellenemedi.'
          ),
        };
      }
      if (!data || data.length === 0) {
        return { ok: false, error: 'Gönderi güncellenemedi veya yetkiniz yok.' };
      }
      return { ok: true };
    }
    return { ok: false, error: 'Gönderi güncellenemedi.' };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_posts.update_catch',
        'Gönderi güncellenemedi.'
      ),
    };
  }
}

export async function deleteFrekansPostSafely(
  postId: string,
  authorId: string,
  mediaUrls?: Array<string | undefined | null>
): Promise<SafeDeleteResult> {
  if (!isUuid(authorId)) {
    return { ok: false, error: 'Geçersiz gönderi sahibi kimliği.' };
  }
  const { data: userData } = await supabase.auth.getUser();
  if (userData.user?.id && userData.user.id !== authorId) {
    return { ok: false, error: 'Yalnızca kendi gönderinizi silebilirsiniz.' };
  }

  const postUuid = ensureUuid(postId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('frekans_posts')
      .select('id, author_id, media_url, media_items')
      .eq('id', postUuid)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          fetchError,
          'frekans_posts.delete_fetch',
          'Gönderi doğrulanamadı.'
        ),
      };
    }
    if (existing && existing.author_id !== authorId) {
      return { ok: false, error: 'Yalnızca kendi gönderinizi silebilirsiniz.' };
    }

    if (existing) {
      await runSilent(() => supabase.from('frekans_comments').delete().eq('post_id', postUuid));
      await runSilent(() => supabase.from('frekans_reactions').delete().eq('post_id', postUuid));
      const { data: deleted, error: delError } = await supabase
        .from('frekans_posts')
        .delete()
        .eq('id', postUuid)
        .eq('author_id', authorId)
        .select('id');

      if (delError) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            delError,
            'frekans_posts.delete',
            'Gönderi silinemedi.'
          ),
        };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Gönderi silme yetkisi reddedildi.' };
      }
    }

    const itemUrls = Array.isArray(existing?.media_items)
      ? existing.media_items.flatMap((m: any) => [m?.url, m?.thumbnail_url])
      : [];

    const storageRes = await cleanupUnreferencedStorageUrls(
      [existing?.media_url, ...itemUrls, ...(mediaUrls || [])],
      { frekansPostId: postUuid },
      'Frekans Gönderi Medyası'
    );
    return {
      ok: true,
      warning: storageRes.warning,
      pendingCleanupQueued: storageRes.pendingCleanupQueued,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_posts.delete_catch',
        'Gönderi silinemedi.'
      ),
    };
  }
}

export async function deleteFrekansPost(postId: string): Promise<void> {
  await runSilent(() =>
    supabase.from('frekans_posts').delete().eq('id', ensureUuid(postId))
  );
}

const FREKANS_STORY_OPTIONAL_COLS = [
  'hidden_from_ids',
  'text_content',
  'background_color',
  'font_style',
  'duration_seconds',
  'bg_gradient',
  'emoji_overlay',
  'privacy',
  'story_type',
  'author_username',
  'author_avatar',
] as const;

export async function persistFrekansStory(story: FrekansStory): Promise<PersistResult> {
  const verified = await getVerifiedActiveSession();
  const authorId = verified.ok && verified.userId ? verified.userId : story.author_id;

  if (!isUuid(authorId)) {
    return { ok: false, stage: 'auth', error: 'Geçersiz hikâye yazarı kimliği veya aktif oturum bulunamadı.' };
  }

  const isTextStory = story.story_type === 'text';

  if (!isTextStory) {
    if (isNonPersistentMediaUrl(story.media_url)) {
      return {
        ok: false,
        stage: 'storage',
        error: 'Hikâye medyası kalıcı depolamaya yüklenemedi. Lütfen dosyayı yeniden seçin.',
      };
    }
    if (!story.media_url || !story.media_url.trim()) {
      return { ok: false, stage: 'validation', error: 'Medya hikâyesi için bir görsel veya video seçin (medya adresi eksik).' };
    }
  } else {
    if (!story.caption?.trim()) {
      return { ok: false, stage: 'validation', error: 'Hikâye metni boş olamaz. Lütfen bir içerik yazın.' };
    }
  }

  const expiresAtIso =
    story.expires_at && !Number.isNaN(Date.parse(story.expires_at))
      ? new Date(story.expires_at).toISOString()
      : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  if (Date.parse(expiresAtIso) <= Date.now()) {
    return { ok: false, stage: 'validation', error: 'Geçersiz hikâye bitiş süresi.' };
  }

  const storyUuid = ensureUuid(story.id);
  const trimmedText = story.caption?.trim() || '';

  // Metin hikâyesi Storage katmanından tamamen izoledir: media_url varsayılan null gönderilir
  // (eski NOT NULL kısıtı varsa 23502 yakalanarak '' ile uyumlu tekrar denenir).
  const workingPayload: Record<string, any> = {
    id: storyUuid,
    author_id: authorId,
    author_name: story.author_name,
    author_username: story.author_username || '',
    author_avatar: story.author_avatar || null,
    story_type: isTextStory ? 'text' : (story.story_type || 'image'),
    media_url: isTextStory ? null : (story.media_url || ''),
    media_type: isTextStory ? 'image' : (story.media_type || 'image'),
    bg_gradient: story.bg_gradient || null,
    background_color: story.bg_gradient || null,
    emoji_overlay: story.emoji_overlay || null,
    caption: trimmedText,
    text_content: isTextStory ? trimmedText : null,
    privacy: isTextStory ? 'public' : (story.privacy || 'public'),
    hidden_from_ids: isTextStory ? [] : (Array.isArray(story.hidden_from_ids) ? story.hidden_from_ids : []),
    expires_at: expiresAtIso,
  };

  try {
    const query = supabase.from('frekans_stories') as any;
    let opError: any = null;

    for (let attempt = 0; attempt < 10; attempt++) {
      opError = null;
      if (typeof query.insert === 'function') {
        const { error: insErr } = await query.insert(workingPayload);
        if (!insErr) {
          return { ok: true };
        }
        if (insErr.code === '23505' && typeof query.update === 'function') {
          const { error: upErr } = await query
            .update(workingPayload)
            .eq('id', storyUuid)
            .eq('author_id', authorId);
          if (!upErr) {
            return { ok: true };
          }
          opError = upErr;
        } else {
          opError = insErr;
        }
      } else if (typeof query.upsert === 'function') {
        const { error: upErr } = await query.upsert(workingPayload, { onConflict: 'id' });
        if (!upErr) {
          return { ok: true };
        }
        opError = upErr;
      }

      if (!opError) return { ok: true };

      // If legacy DB has NOT NULL constraint on media_url and story is text, retry with ''
      if (
        isTextStory &&
        opError.code === '23502' &&
        String(opError.message || '').toLowerCase().includes('media_url') &&
        workingPayload.media_url === null
      ) {
        workingPayload.media_url = '';
        continue;
      }

      if (isMissingColumnError(opError)) {
        const missingCol = extractMissingColumnFromError(opError);
        const removable =
          missingCol && FREKANS_STORY_OPTIONAL_COLS.includes(missingCol as any)
            ? missingCol
            : FREKANS_STORY_OPTIONAL_COLS.find((c) => c in workingPayload);
        if (removable && removable in workingPayload) {
          delete workingPayload[removable];
          continue;
        }
      }
      break;
    }

    if (opError) {
      return {
        ok: false,
        code: (opError as { code?: string }).code,
        stage: classifySupabaseErrorStage(opError),
        error: formatUserFacingSupabaseError(
          opError,
          'frekans_stories.insert',
          'Hikâye veritabanına kaydedilemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_stories.insert_catch',
        'Hikâye veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function deleteFrekansStorySafely(
  storyId: string,
  authorId: string,
  mediaUrl?: string | null
): Promise<SafeDeleteResult> {
  if (!isUuid(authorId)) {
    return { ok: false, error: 'Geçersiz hikâye sahibi kimliği.' };
  }
  const { data: userData } = await supabase.auth.getUser();
  if (userData.user?.id && userData.user.id !== authorId) {
    return { ok: false, error: 'Yalnızca kendi hikâyenizi silebilirsiniz.' };
  }

  const storyUuid = ensureUuid(storyId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('frekans_stories')
      .select('id, author_id, media_url')
      .eq('id', storyUuid)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          fetchError,
          'frekans_stories.delete_fetch',
          'Hikâye doğrulanamadı.'
        ),
      };
    }
    if (existing && existing.author_id !== authorId) {
      return { ok: false, error: 'Yalnızca kendi hikâyenizi silebilirsiniz.' };
    }

    if (existing) {
      const { data: deleted, error: delError } = await supabase
        .from('frekans_stories')
        .delete()
        .eq('id', storyUuid)
        .eq('author_id', authorId)
        .select('id');

      if (delError) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            delError,
            'frekans_stories.delete',
            'Hikâye silinemedi.'
          ),
        };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Hikâye silme yetkisi reddedildi.' };
      }
    }

    const storageRes = await cleanupUnreferencedStorageUrls(
      [existing?.media_url, mediaUrl],
      { frekansStoryId: storyUuid },
      'Frekans Hikâye Medyası'
    );
    return {
      ok: true,
      warning: storageRes.warning,
      pendingCleanupQueued: storageRes.pendingCleanupQueued,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_stories.delete_catch',
        'Hikâye silinemedi.'
      ),
    };
  }
}

async function checkTableColumnSupported(
  table: string,
  column: string,
  cached: boolean | null
): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    const { error } = await supabase.from(table).select(column).limit(0);
    if (!error) return true;
    if (isMissingColumnError(error) || isMissingSchemaError(error)) return false;
    return false;
  } catch {
    return false;
  }
}

export async function loadFrekansReelsFromSupabase(currentUserId: string): Promise<{
  available: boolean;
  reels: FrekansReel[];
  comments: FrekansComment[];
  interactionsAvailable: { comments: boolean; reactions: boolean };
  error?: string;
}> {
  if (!isUuid(currentUserId)) {
    return {
      available: false,
      reels: [],
      comments: [],
      interactionsAvailable: { comments: false, reactions: false },
    };
  }

  try {
    const { data, error } = await supabase
      .from('frekans_reels')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingSchemaError(error)) {
        return {
          available: false,
          reels: [],
          comments: [],
          interactionsAvailable: { comments: false, reactions: false },
        };
      }
      return {
        available: true,
        reels: [],
        comments: [],
        interactionsAvailable: { comments: false, reactions: false },
        error: formatUserFacingSupabaseError(
          error,
          'frekans_reels.load',
          'Reels videoları yüklenemedi.'
        ),
      };
    }

    const rawReels = Array.isArray(data)
      ? data.filter(
          (r: any) =>
            !isNonPersistentMediaUrl(r.video_url) && !isNonPersistentMediaUrl(r.cover_url)
        )
      : [];

    const reelIds = rawReels.map((r: any) => r.id).filter(Boolean);
    const [commentsSupported, reactionsSupported] = await Promise.all([
      checkTableColumnSupported('frekans_comments', 'reel_id', frekansReelCommentsColChecked),
      checkTableColumnSupported('frekans_reactions', 'reel_id', frekansReelReactionsColChecked),
    ]);
    frekansReelCommentsColChecked = commentsSupported;
    frekansReelReactionsColChecked = reactionsSupported;

    let reelComments: FrekansComment[] = [];
    let reelReactions: any[] = [];
    if (reelIds.length > 0 && (commentsSupported || reactionsSupported)) {
      const [cRes, rRes] = await Promise.all([
        commentsSupported
          ? supabase
              .from('frekans_comments')
              .select(
                'id, post_id, reel_id, author_id, author_name, author_username, author_avatar, text, parent_comment_id, is_hidden, created_at'
              )
              .in('reel_id', reelIds)
              .order('created_at', { ascending: true })
          : Promise.resolve({ data: null, error: null }),
        reactionsSupported
          ? supabase.from('frekans_reactions').select('*').in('reel_id', reelIds)
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (!cRes.error && Array.isArray(cRes.data)) {
        reelComments = cRes.data.map((c: any) => ({
          ...mapFrekansCommentRow(c),
          target_id: c.reel_id || c.post_id,
        }));
      }
      if (!rRes.error && Array.isArray(rRes.data)) {
        reelReactions = rRes.data;
      }
    }

    const reels: FrekansReel[] = rawReels.map((r: any) => {
      const myReacts = reelReactions.filter((rx: any) => rx.reel_id === r.id);
      const likesFromRx = myReacts.filter((rx: any) => rx.reaction_type === 'like');
      const savesFromRx = myReacts.filter((rx: any) => rx.reaction_type === 'save');
      const commentsForReel = reelComments.filter(
        (c) => c.target_id === r.id && !c.hidden_by_owner
      );

      return {
        id: r.id,
        author_id: r.author_id,
        author_name: r.author_name || 'Mahfaza Öğrencisi',
        author_username: r.author_username || 'mahfaza_uye',
        author_avatar: r.author_avatar || undefined,
        author_verified: Boolean(r.author_verified),
        video_url: r.video_url || undefined,
        cover_url: r.cover_url || undefined,
        poster_gradient: r.poster_gradient || 'from-[#111827] via-[#115E59] to-[#0F766E]',
        caption: r.caption || '',
        subject_tag: r.subject_tag || 'Genel',
        category: r.category || undefined,
        hashtags: Array.isArray(r.hashtags) ? r.hashtags : [],
        tagged_usernames: Array.isArray(r.tagged_usernames) ? r.tagged_usernames : [],
        duration_label: r.duration_label || '0:30',
        likes_count: Math.max(Number(r.likes_count || 0), likesFromRx.length),
        liked_by_me: likesFromRx.some((rx: any) => rx.user_id === currentUserId),
        saved_by_me: savesFromRx.some((rx: any) => rx.user_id === currentUserId),
        comments_count: Math.max(Number(r.comments_count || 0), commentsForReel.length),
        shares_count: Number(r.shares_count || 0),
      };
    });

    return {
      available: true,
      reels,
      comments: reelComments,
      interactionsAvailable: {
        comments: commentsSupported,
        reactions: reactionsSupported,
      },
    };
  } catch (err: unknown) {
    return {
      available: true,
      reels: [],
      comments: [],
      interactionsAvailable: { comments: false, reactions: false },
      error: formatUserFacingSupabaseError(
        err,
        'frekans_reels.load_catch',
        'Reels videoları yüklenemedi.'
      ),
    };
  }
}

export async function persistFrekansReel(reel: FrekansReel): Promise<PersistResult<FrekansReel>> {
  if (!isUuid(reel.author_id)) {
    return { ok: false, stage: 'auth', error: 'Reels paylaşımı için geçerli oturum bulunamadı.' };
  }
  if (!reel.caption || !reel.caption.trim()) {
    return { ok: false, stage: 'validation', error: 'Reels açıklaması boş olamaz.' };
  }
  if (
    isNonPersistentMediaUrl(reel.video_url) ||
    isNonPersistentMediaUrl(reel.cover_url) ||
    !reel.video_url
  ) {
    return {
      ok: false,
      stage: 'storage',
      error: 'Reels videosu kalıcı depolamaya yüklenemedi. Lütfen MP4 dosyasını yeniden seçin.',
    };
  }

  try {
    const reelUuid = ensureUuid(reel.id);
    const payload = {
      id: reelUuid,
      author_id: reel.author_id,
      author_name: reel.author_name,
      author_username: reel.author_username || '',
      author_avatar: reel.author_avatar || null,
      video_url: reel.video_url,
      cover_url: reel.cover_url || null,
      poster_gradient: reel.poster_gradient || 'from-[#111827] via-[#115E59] to-[#0F766E]',
      caption: reel.caption.trim(),
      subject_tag: reel.subject_tag || 'Genel',
      category: reel.category || null,
      hashtags: Array.isArray(reel.hashtags) ? reel.hashtags : [],
      tagged_usernames: Array.isArray(reel.tagged_usernames) ? reel.tagged_usernames : [],
      duration_label: reel.duration_label || '0:30',
      shares_count: reel.shares_count ?? 0,
    };

    const { error } = await supabase
      .from('frekans_reels')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_reels.upsert',
          'Reels videosu veritabanına kaydedilemedi.'
        ),
      };
    }

    return { ok: true, data: { ...reel, id: reelUuid } };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_reels.upsert_catch',
        'Reels videosu veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function deleteFrekansReelSafely(
  reelId: string,
  authorId: string,
  mediaUrls?: Array<string | undefined | null>
): Promise<SafeDeleteResult> {
  if (!isUuid(authorId)) {
    return { ok: false, error: 'Geçersiz Reels sahibi kimliği.' };
  }
  const { data: userData } = await supabase.auth.getUser();
  if (userData.user?.id && userData.user.id !== authorId) {
    return { ok: false, error: 'Yalnızca kendi Reels videonuzu silebilirsiniz.' };
  }

  const reelUuid = ensureUuid(reelId);
  try {
    const { data: existing, error: fetchError } = await supabase
      .from('frekans_reels')
      .select('id, author_id, video_url, cover_url')
      .eq('id', reelUuid)
      .maybeSingle();

    if (fetchError && !isMissingSchemaError(fetchError)) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          fetchError,
          'frekans_reels.delete_fetch',
          'Reels kaydı doğrulanamadı.'
        ),
      };
    }
    if (existing && existing.author_id !== authorId) {
      return { ok: false, error: 'Yalnızca kendi Reels videonuzu silebilirsiniz.' };
    }

    if (existing) {
      await runSilent(() => supabase.from('frekans_comments').delete().eq('reel_id', reelUuid));
      await runSilent(() => supabase.from('frekans_reactions').delete().eq('reel_id', reelUuid));

      const { data: deleted, error: delError } = await supabase
        .from('frekans_reels')
        .delete()
        .eq('id', reelUuid)
        .eq('author_id', authorId)
        .select('id');

      if (delError) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            delError,
            'frekans_reels.delete',
            'Reels videosu silinemedi.'
          ),
        };
      }
      if (!deleted || deleted.length === 0) {
        return { ok: false, error: 'Reels silme yetkisi reddedildi.' };
      }
    }

    const storageRes = await cleanupUnreferencedStorageUrls(
      [existing?.video_url, existing?.cover_url, ...(mediaUrls || [])],
      { frekansReelId: reelUuid },
      'Frekans Reels Medyası'
    );
    return {
      ok: true,
      warning: storageRes.warning,
      pendingCleanupQueued: storageRes.pendingCleanupQueued,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_reels.delete_catch',
        'Reels videosu silinemedi.'
      ),
    };
  }
}

export async function persistFrekansReelReaction(
  reelId: string,
  userId: string,
  reactionType: 'like' | 'save',
  active: boolean
): Promise<PersistResult> {
  if (!isUuid(userId)) {
    return { ok: false, stage: 'auth', error: 'Tepki için geçerli oturum bulunamadı.' };
  }
  const reactionsSupported = await checkTableColumnSupported(
    'frekans_reactions',
    'reel_id',
    frekansReelReactionsColChecked
  );
  frekansReelReactionsColChecked = reactionsSupported;
  if (!reactionsSupported) {
    return {
      ok: false,
      stage: 'database',
      schemaMissing: true,
      error:
        'Reels beğeni ve kaydetme kalıcılığı için veritabanında frekans_reactions.reel_id kolonu gereklidir.',
    };
  }

  const reelUuid = ensureUuid(reelId);
  try {
    if (!active) {
      const { error } = await supabase
        .from('frekans_reactions')
        .delete()
        .eq('reel_id', reelUuid)
        .eq('user_id', userId)
        .eq('reaction_type', reactionType);
      if (error) {
        return {
          ok: false,
          stage: classifySupabaseErrorStage(error),
          error: formatUserFacingSupabaseError(
            error,
            'frekans_reels.reaction_delete',
            'Reels tepkisi kaldırılamadı.'
          ),
        };
      }
      return { ok: true };
    }

    const { error } = await supabase.from('frekans_reactions').insert({
      reel_id: reelUuid,
      user_id: userId,
      reaction_type: reactionType,
    });
    if (error && error.code !== '23505') {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_reels.reaction_insert',
          'Reels tepkisi kaydedilemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_reels.reaction_catch',
        'Reels tepkisi kaydedilemedi.'
      ),
    };
  }
}

export async function persistFrekansReelComment(
  comment: FrekansComment
): Promise<PersistResult<FrekansComment>> {
  if (!isUuid(comment.author_id)) {
    return { ok: false, stage: 'auth', error: 'Yorum yapabilmek için geçerli oturum bulunamadı.' };
  }
  const trimmedText = comment.text.trim();
  if (!trimmedText) {
    return { ok: false, stage: 'validation', error: 'Yorum metni boş olamaz.' };
  }
  const commentsSupported = await checkTableColumnSupported(
    'frekans_comments',
    'reel_id',
    frekansReelCommentsColChecked
  );
  frekansReelCommentsColChecked = commentsSupported;
  if (!commentsSupported) {
    return {
      ok: false,
      stage: 'database',
      schemaMissing: true,
      error:
        'Reels yorumlarının kalıcı kaydı için veritabanında frekans_comments.reel_id kolonu gereklidir.',
    };
  }

  try {
    const rowPayload = {
      id: ensureUuid(comment.id),
      reel_id: ensureUuid(comment.target_id),
      author_id: comment.author_id,
      author_name: comment.author_name,
      author_username: comment.author_username,
      author_avatar: comment.author_avatar || null,
      text: trimmedText,
      parent_comment_id: comment.parent_id ? ensureUuid(comment.parent_id) : null,
      is_hidden: Boolean(comment.hidden_by_owner),
      created_at: comment.created_at_iso || new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('frekans_comments')
      .upsert(rowPayload, { onConflict: 'id' })
      .select(
        'id, post_id, reel_id, author_id, author_name, author_username, author_avatar, text, parent_comment_id, is_hidden, created_at'
      )
      .single();

    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_reels.comment_upsert',
          'Reels yorumu veritabanına kaydedilemedi.'
        ),
      };
    }
    return {
      ok: true,
      data: data ? { ...mapFrekansCommentRow(data), target_id: data.reel_id || data.post_id } : comment,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_reels.comment_catch',
        'Reels yorumu veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function persistFrekansReelShare(reelId: string, nextCount: number): Promise<void> {
  await runSilent(() =>
    supabase
      .from('frekans_reels')
      .update({ shares_count: Math.max(0, nextCount) })
      .eq('id', ensureUuid(reelId))
  );
}

export async function persistFrekansReaction(
  postId: string,
  userId: string,
  reactionType: 'like' | 'emoji' | 'save' | 'repost',
  active: boolean,
  emoji?: string
): Promise<PersistResult> {
  if (!isUuid(userId)) {
    return { ok: false, error: 'Tepki için geçerli oturum bulunamadı.' };
  }
  const postUuid = ensureUuid(postId);
  try {
    if (reactionType === 'like' || reactionType === 'save' || reactionType === 'repost') {
      if (!active) {
        const { error } = await supabase
          .from('frekans_reactions')
          .delete()
          .eq('post_id', postUuid)
          .eq('user_id', userId)
          .eq('reaction_type', reactionType);
        if (error) {
          return {
            ok: false,
            error: formatUserFacingSupabaseError(
              error,
              'frekans_reactions.delete',
              'Tepki kaldırılamadı.'
            ),
          };
        }
        return { ok: true };
      }
      const { error } = await supabase.from('frekans_reactions').upsert(
        {
          post_id: postUuid,
          user_id: userId,
          reaction_type: reactionType,
        },
        { onConflict: 'post_id,user_id,reaction_type' }
      );
      if (error) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            error,
            'frekans_reactions.upsert',
            'Tepki kaydedilemedi.'
          ),
        };
      }
      return { ok: true };
    }

    // Emoji reaction: gracefully adapts when frekans_reactions has no `emoji` column
    if (!frekansReactionEmojiColMissing) {
      if (!active) {
        const { error } = await supabase
          .from('frekans_reactions')
          .delete()
          .eq('post_id', postUuid)
          .eq('user_id', userId)
          .eq('reaction_type', 'emoji');
        if (!error) return { ok: true };
        if (!isMissingColumnError(error)) {
          return {
            ok: false,
            error: formatUserFacingSupabaseError(
              error,
              'frekans_reactions.emoji_delete',
              'Tepki kaldırılamadı.'
            ),
          };
        }
        frekansReactionEmojiColMissing = true;
      } else {
        const { error } = await supabase.from('frekans_reactions').upsert(
          {
            post_id: postUuid,
            user_id: userId,
            reaction_type: 'emoji',
            emoji: emoji || null,
          },
          { onConflict: 'post_id,user_id,reaction_type' }
        );
        if (!error) return { ok: true };
        if (!isMissingColumnError(error)) {
          return {
            ok: false,
            error: formatUserFacingSupabaseError(
              error,
              'frekans_reactions.emoji_upsert',
              'Tepki kaydedilemedi.'
            ),
          };
        }
        frekansReactionEmojiColMissing = true;
      }
    }

    // Fallback when `emoji` column is absent: encode in `reaction_type = 'emoji:<char>'`
    const { error: clearErr } = await supabase
      .from('frekans_reactions')
      .delete()
      .eq('post_id', postUuid)
      .eq('user_id', userId)
      .like('reaction_type', 'emoji%');
    if (clearErr) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          clearErr,
          'frekans_reactions.emoji_clear',
          'Tepki güncellenemedi.'
        ),
      };
    }

    if (active && emoji) {
      const { error: insertErr } = await supabase.from('frekans_reactions').upsert(
        {
          post_id: postUuid,
          user_id: userId,
          reaction_type: `emoji:${emoji}`,
        },
        { onConflict: 'post_id,user_id,reaction_type' }
      );
      if (insertErr) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            insertErr,
            'frekans_reactions.emoji_insert',
            'Tepki kaydedilemedi.'
          ),
        };
      }
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_reactions.catch',
        'Tepki kaydedilemedi.'
      ),
    };
  }
}

export async function persistFrekansFollow(
  followerId: string,
  followingId: string,
  status: 'accepted' | 'pending' | 'remove'
): Promise<PersistResult> {
  if (!isUuid(followerId) || !isUuid(followingId)) {
    return { ok: false, error: 'Geçersiz kullanıcı kimliği.' };
  }
  try {
    if (status === 'remove') {
      const { error } = await supabase
        .from('frekans_follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', followingId);
      if (error) {
        return {
          ok: false,
          error: formatUserFacingSupabaseError(
            error,
            'frekans_follows.delete',
            'Takip durumu güncellenemedi.'
          ),
        };
      }
      return { ok: true };
    }
    const { error } = await supabase.from('frekans_follows').upsert(
      {
        follower_id: followerId,
        following_id: followingId,
        status,
      },
      { onConflict: 'follower_id,following_id' }
    );
    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'frekans_follows.upsert',
          'Takip durumu kaydedilemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_follows.catch',
        'Takip durumu kaydedilemedi.'
      ),
    };
  }
}

export async function markNotificationReadInDb(
  userId: string,
  notificationId: string
): Promise<boolean> {
  if (!isUuid(userId) || !notificationId) return false;
  try {
    const { error } = await supabase.rpc('mark_notification_read_in_db', {
      p_user_id: userId,
      p_notification_id: notificationId,
    });
    if (!error) return true;
    const { error: upsertErr } = await supabase.from('user_notification_reads').upsert(
      {
        user_id: userId,
        notification_id: notificationId,
        is_read: true,
        read_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,notification_id' }
    );
    return !upsertErr;
  } catch {
    return false;
  }
}

export async function markAllNotificationsReadInDb(
  userId: string,
  notificationIds: string[]
): Promise<boolean> {
  if (!isUuid(userId) || notificationIds.length === 0) return false;
  const uniqueIds = Array.from(new Set(notificationIds.filter(Boolean)));
  if (uniqueIds.length === 0) return false;
  try {
    const { error } = await supabase.rpc('mark_all_notifications_read_in_db', {
      p_user_id: userId,
      p_notification_ids: uniqueIds,
    });
    if (!error) return true;
    const nowIso = new Date().toISOString();
    const { error: upsertErr } = await supabase.from('user_notification_reads').upsert(
      uniqueIds.map((nid) => ({
        user_id: userId,
        notification_id: nid,
        is_read: true,
        read_at: nowIso,
      })),
      { onConflict: 'user_id,notification_id' }
    );
    return !upsertErr;
  } catch {
    return false;
  }
}

export async function emitAdminRewardClaimNotification(params: {
  studentId: string;
  studentName: string;
  rewardTitle: string;
  xpCost: number;
}): Promise<void> {
  if (!isUuid(params.studentId)) return;
  try {
    await supabase.from('admin_notifications').insert({
      type: 'reward_claim',
      title: 'Yeni Ödül Talebi',
      message: `${params.studentName || 'Öğrenci'} "${params.rewardTitle}" ödülü için ${params.xpCost} XP tutarında talep oluşturdu.`,
      related_user_id: params.studentId,
      read: false,
    });
  } catch {
    // non-blocking best-effort admin notification
  }
}

export async function loadUserNotificationReads(userId: string): Promise<string[]> {
  if (!isUuid(userId)) return [];
  try {
    const { data, error } = await supabase
      .from('user_notification_reads')
      .select('notification_id')
      .eq('user_id', userId)
      .eq('is_read', true);
    if (error || !Array.isArray(data)) return [];
    return data.map((r: any) => r.notification_id);
  } catch {
    return [];
  }
}

export async function loadCoachInviteCode(coachId: string): Promise<string | null> {
  if (!isUuid(coachId)) return null;
  try {
    const { data, error } = await supabase
      .from('coach_invitations')
      .select('invite_code')
      .eq('coach_id', coachId)
      .maybeSingle();
    if (error || !data) return null;
    return data.invite_code;
  } catch {
    return null;
  }
}

export async function renewCoachInvitationCode(
  coachId: string
): Promise<{ ok: boolean; code?: string; error?: string }> {
  if (!isUuid(coachId)) return { ok: false, error: 'Geçersiz koç oturumu.' };
  try {
    const { data, error } = await supabase.rpc('renew_coach_invitation_code', {
      p_coach_id: coachId,
    });
    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'coach_invitations.renew',
          'Davet kodu üretilemedi.'
        ),
      };
    }
    return { ok: true, code: String(data) };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'coach_invitations.renew_catch',
        'Davet kodu üretilemedi.'
      ),
    };
  }
}

export async function confirmStudentCoachMatch(
  studentId: string,
  inviteCode: string
): Promise<{ ok: boolean; coach_name?: string; error?: string }> {
  if (!isUuid(studentId)) return { ok: false, error: 'Geçersiz öğrenci oturumu.' };
  if (!inviteCode.trim()) return { ok: false, error: 'Lütfen davet kodu giriniz.' };
  try {
    const { data, error } = await supabase.rpc('confirm_student_coach_match', {
      p_student_id: studentId,
      p_invite_code: inviteCode.trim(),
    });
    if (error) {
      return {
        ok: false,
        error: formatUserFacingSupabaseError(
          error,
          'coach_invitations.match',
          'Eşleşme gerçekleştirilemedi.'
        ),
      };
    }
    const res = data as any;
    return { ok: true, coach_name: res?.coach_name };
  } catch (err: unknown) {
    return {
      ok: false,
      error: formatUserFacingSupabaseError(
        err,
        'coach_invitations.match_catch',
        'Eşleşme gerçekleştirilemedi.'
      ),
    };
  }
}

export async function verifyCoachInviteCode(
  code: string
): Promise<{ valid: boolean; coach_id?: string; coach_name?: string; message?: string }> {
  const trimmed = code.trim();
  if (!trimmed) {
    return { valid: false, message: 'Davet kodu boş olamaz.' };
  }
  try {
    const { data, error: rpcErr } = await supabase.rpc('verify_coach_invite_code', {
      p_code: trimmed,
    });
    if (!rpcErr && data) {
      const res = data as any;
      return {
        valid: Boolean(res.valid),
        coach_id: res.coach_id,
        coach_name: res.coach_name,
        message: res.message,
      };
    }
    // Fallback query in case RPC is not yet created
    const { data: tableData, error: tableErr } = await supabase
      .from('coach_invitations')
      .select('coach_id, profiles(full_name)')
      .eq('invite_code', trimmed.toUpperCase())
      .maybeSingle();

    if (!tableErr && tableData) {
      return {
        valid: true,
        coach_id: tableData.coach_id,
        coach_name: (tableData as any)?.profiles?.full_name || 'Akademik Koç',
      };
    }
    return { valid: false, message: 'Geçersiz veya bulunamadı.' };
  } catch {
    return { valid: false, message: 'Geçersiz veya bulunamadı.' };
  }
}

export const OFFICIAL_FREKANS_COMMUNITIES: FrekansCommunity[] = [
  {
    id: 'comm-yks-sayisal',
    slug: 'yks-sayisal',
    name: 'YKS Sayısal',
    description: 'AYT Matematik, Fizik, Kimya ve Biyoloji soru çözümleri, net analizleri ve strateji paylaşımları.',
    category: 'Sınav hazırlığı',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-yks-ea',
    slug: 'yks-esit-agirlik',
    name: 'YKS Eşit Ağırlık',
    description: 'Edebiyat, Tarih-1, Coğrafya-1 ve AYT Matematik çalışma planları ve kaynak önerileri.',
    category: 'Sınav hazırlığı',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-yks-sozel',
    slug: 'yks-sozel',
    name: 'YKS Sözel',
    description: 'Türk Dili ve Edebiyatı, Tarih, Coğrafya, Felsefe ve Din Kültürü özetleri.',
    category: 'Sınav hazırlığı',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-lgs-hazirlik',
    slug: 'lgs-hazirlik',
    name: 'LGS Hazırlık',
    description: 'Yeni nesil soru çözüm teknikleri, günlük paragraf takibi ve lise hedefleri.',
    category: 'Sınav hazırlığı',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-kpss',
    slug: 'kpss-hazirlik',
    name: 'KPSS',
    description: 'Genel Yetenek, Genel Kültür, Vatandaşlık ve Eğitim Bilimleri ortak çalışma odası.',
    category: 'Eğitim',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-tarih-ogretmenleri',
    slug: 'tarih-ogretmenleri',
    name: 'Tarih Öğretmenleri',
    description: 'Kronoloji notları, kaynak tartışmaları ve koçluk materyal paylaşımı.',
    category: 'Tarih',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-egitim-ogretim',
    slug: 'egitim-ve-ogretim',
    name: 'Eğitim ve Öğretim',
    description: 'Aktif hatırlama, aralıklı tekrar, Pomodoro ve bilimsel öğrenme yöntemleri.',
    category: 'Eğitim',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
  {
    id: 'comm-kitap-kaynak',
    slug: 'kitap-ve-kaynak',
    name: 'Kitap ve Kaynak',
    description: 'Soru bankası incelemeleri, deneme seti karşılaştırmaları ve okuma listeleri.',
    category: 'Kitaplar',
    is_official: true,
    members_count: 0,
    is_member: false,
  },
];

export async function loadFrekansCommunities(userId?: string): Promise<{
  ok: boolean;
  schemaMissing?: boolean;
  communities: FrekansCommunity[];
  error?: string;
}> {
  if (!isUuid(userId)) {
    return { ok: true, communities: OFFICIAL_FREKANS_COMMUNITIES };
  }
  try {
    const { data: rows, error } = await supabase
      .from('frekans_communities')
      .select('id, slug, name, description, category, is_official, members_count')
      .order('is_official', { ascending: false })
      .order('name', { ascending: true });

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, schemaMissing: true, communities: OFFICIAL_FREKANS_COMMUNITIES };
      }
      return {
        ok: false,
        communities: OFFICIAL_FREKANS_COMMUNITIES,
        error: formatUserFacingSupabaseError(
          error,
          'frekans_communities.select',
          'Topluluk odaları yüklenemedi.'
        ),
      };
    }

    const { data: memberRows } = await supabase
      .from('frekans_community_members')
      .select('community_id')
      .eq('user_id', userId);

    const joinedSet = new Set(
      Array.isArray(memberRows) ? memberRows.map((m: any) => String(m.community_id)) : []
    );

    const mapped: FrekansCommunity[] = Array.isArray(rows)
      ? rows.map((r: any) => ({
          id: String(r.id),
          slug: String(r.slug || r.id),
          name: String(r.name || ''),
          description: String(r.description || ''),
          category: (r.category || 'Eğitim') as FrekansCommunity['category'],
          is_official: Boolean(r.is_official ?? true),
          members_count: Number(r.members_count || 0),
          is_member: joinedSet.has(String(r.id)),
        }))
      : [];

    return {
      ok: true,
      communities: mapped.length > 0 ? mapped : OFFICIAL_FREKANS_COMMUNITIES,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      communities: OFFICIAL_FREKANS_COMMUNITIES,
      error: formatUserFacingSupabaseError(
        err,
        'frekans_communities.catch',
        'Topluluk odaları yüklenemedi.'
      ),
    };
  }
}

export async function toggleFrekansCommunityMembership(
  communityId: string,
  userId: string,
  join: boolean
): Promise<PersistResult> {
  if (!isUuid(userId)) {
    return { ok: false, stage: 'auth', error: 'Topluluğa katılmak için geçerli oturum gereklidir.' };
  }
  const communityUuid = ensureUuid(communityId);
  try {
    if (!join) {
      const { error } = await supabase
        .from('frekans_community_members')
        .delete()
        .eq('community_id', communityUuid)
        .eq('user_id', userId);
      if (error) {
        return {
          ok: false,
          stage: classifySupabaseErrorStage(error),
          schemaMissing: isMissingSchemaError(error),
          error: formatUserFacingSupabaseError(
            error,
            'frekans_community_members.delete',
            'Topluluktan ayrılma işlemi tamamlanamadı.'
          ),
        };
      }
      return { ok: true };
    }

    const { error } = await supabase.from('frekans_community_members').upsert(
      {
        community_id: communityUuid,
        user_id: userId,
        role: 'member',
      },
      { onConflict: 'community_id,user_id' }
    );
    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_community_members.upsert',
          'Topluluğa katılım kaydedilemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_community_members.catch',
        'Topluluk üyeliği güncellenemedi.'
      ),
    };
  }
}

export async function loadFrekansCustomFeeds(userId: string): Promise<{
  ok: boolean;
  schemaMissing?: boolean;
  feeds: FrekansCustomFeed[];
  error?: string;
}> {
  if (!isUuid(userId)) {
    return { ok: true, feeds: [] };
  }
  try {
    const { data, error } = await supabase
      .from('frekans_custom_feeds')
      .select('id, owner_id, name, subjects, hashtags, community_ids, pinned, created_at')
      .eq('owner_id', userId)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, schemaMissing: true, feeds: [] };
      }
      return {
        ok: false,
        feeds: [],
        error: formatUserFacingSupabaseError(
          error,
          'frekans_custom_feeds.select',
          'Özel akışlar yüklenemedi.'
        ),
      };
    }

    const feeds: FrekansCustomFeed[] = Array.isArray(data)
      ? data.map((r: any) => ({
          id: String(r.id),
          owner_id: String(r.owner_id),
          name: String(r.name || ''),
          subjects: Array.isArray(r.subjects) ? r.subjects : [],
          hashtags: Array.isArray(r.hashtags) ? r.hashtags : [],
          community_ids: Array.isArray(r.community_ids) ? r.community_ids : [],
          pinned: Boolean(r.pinned),
          created_at: r.created_at || undefined,
        }))
      : [];
    return { ok: true, feeds };
  } catch (err: unknown) {
    return {
      ok: false,
      feeds: [],
      error: formatUserFacingSupabaseError(
        err,
        'frekans_custom_feeds.catch',
        'Özel akışlar yüklenemedi.'
      ),
    };
  }
}

export async function persistFrekansCustomFeed(
  feed: FrekansCustomFeed
): Promise<PersistResult<FrekansCustomFeed>> {
  if (!isUuid(feed.owner_id)) {
    return { ok: false, stage: 'auth', error: 'Özel akış kaydetmek için geçerli oturum gereklidir.' };
  }
  if (!feed.name.trim()) {
    return { ok: false, stage: 'validation', error: 'Özel akış adı boş olamaz.' };
  }
  try {
    const feedUuid = ensureUuid(feed.id);
    const payload = {
      id: feedUuid,
      owner_id: feed.owner_id,
      name: feed.name.trim(),
      subjects: feed.subjects || [],
      hashtags: feed.hashtags || [],
      community_ids: feed.community_ids || [],
      pinned: Boolean(feed.pinned),
    };
    const { error } = await supabase
      .from('frekans_custom_feeds')
      .upsert(payload, { onConflict: 'id' });
    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_custom_feeds.upsert',
          'Özel akış veritabanına kaydedilemedi.'
        ),
      };
    }
    return { ok: true, data: { ...feed, id: feedUuid } };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_custom_feeds.catch',
        'Özel akış veritabanına kaydedilemedi.'
      ),
    };
  }
}

export async function deleteFrekansCustomFeed(
  feedId: string,
  ownerId: string
): Promise<PersistResult> {
  if (!isUuid(ownerId)) {
    return { ok: false, stage: 'auth', error: 'Geçersiz kullanıcı kimliği.' };
  }
  try {
    const { error } = await supabase
      .from('frekans_custom_feeds')
      .delete()
      .eq('id', ensureUuid(feedId))
      .eq('owner_id', ownerId);
    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_custom_feeds.delete',
          'Özel akış silinemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_custom_feeds.delete_catch',
        'Özel akış silinemedi.'
      ),
    };
  }
}

export async function persistFrekansNotification(
  recipientId: string,
  notification: FrekansNotification
): Promise<PersistResult> {
  if (!isUuid(recipientId) || !isUuid(notification.actor_id)) {
    return { ok: false, stage: 'auth', error: 'Geçersiz bildirim alıcı veya gönderen kimliği.' };
  }
  if (recipientId === notification.actor_id) {
    return { ok: true };
  }
  try {
    const { error } = await supabase.from('frekans_notifications').upsert(
      {
        id: ensureUuid(notification.id),
        recipient_id: recipientId,
        actor_id: notification.actor_id,
        actor_name: notification.actor_name,
        actor_username: notification.actor_username,
        actor_avatar: notification.actor_avatar || null,
        type: notification.type,
        text: notification.text,
        target_post_id: notification.target_post_id ? ensureUuid(notification.target_post_id) : null,
        target_reel_id: notification.target_reel_id ? ensureUuid(notification.target_reel_id) : null,
        target_username: notification.target_username || null,
        read: Boolean(notification.read),
      },
      { onConflict: 'id' }
    );
    if (error) {
      return {
        ok: false,
        stage: classifySupabaseErrorStage(error),
        schemaMissing: isMissingSchemaError(error),
        error: formatUserFacingSupabaseError(
          error,
          'frekans_notifications.upsert',
          'Bildirim kaydedilemedi.'
        ),
      };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      stage: classifySupabaseErrorStage(err),
      error: formatUserFacingSupabaseError(
        err,
        'frekans_notifications.catch',
        'Bildirim kaydedilemedi.'
      ),
    };
  }
}

export async function loadFrekansNotificationsFromDb(userId: string): Promise<{
  ok: boolean;
  schemaMissing?: boolean;
  notifications: FrekansNotification[];
}> {
  if (!isUuid(userId)) {
    return { ok: true, notifications: [] };
  }
  try {
    const { data, error } = await supabase
      .from('frekans_notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, schemaMissing: true, notifications: [] };
      }
      return { ok: false, notifications: [] };
    }

    const notifications: FrekansNotification[] = Array.isArray(data)
      ? data.map((r: any) => ({
          id: String(r.id),
          type: (r.type || 'like') as FrekansNotification['type'],
          actor_id: String(r.actor_id),
          actor_name: String(r.actor_name || 'Mahfaza Kullanıcısı'),
          actor_username: String(r.actor_username || 'kullanici'),
          actor_avatar: r.actor_avatar || undefined,
          text: String(r.text || ''),
          created_at: r.created_at
            ? new Date(r.created_at).toLocaleDateString('tr-TR', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Az önce',
          read: Boolean(r.read),
          target_post_id: r.target_post_id || undefined,
          target_reel_id: r.target_reel_id || undefined,
          target_username: r.target_username || undefined,
        }))
      : [];

    return { ok: true, notifications };
  } catch {
    return { ok: false, notifications: [] };
  }
}



