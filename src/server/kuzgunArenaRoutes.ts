import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  DEFAULT_KUZGUN_ARENA_SETTINGS,
  KUZGUN_SUBJECT_MAP,
  KUZGUN_SUBJECTS,
  KuzgunArenaQuestion,
  KuzgunArenaSettings,
  KuzgunDifficulty,
  KuzgunDuelRecord,
  KuzgunExamTrack,
  KuzgunPeerSummary,
  KuzgunPlayableQuestion,
  KuzgunQuestionCount,
  KuzgunRepetitionPolicy,
  KuzgunSecondsPerQuestion,
  KuzgunSelectionMode,
  KuzgunSubjectId,
  normalizeKuzgunArenaSettings,
  parseBulkQuestionsText,
  resolveDuelOutcome,
  validateKuzgunQuestionInput,
} from '../config/kuzgunArenaConfig.ts';
import { DEFAULT_KUZGUN_QUESTION_BANK } from '../config/kuzgunArenaQuestionBank.ts';
import { computeAcademicLevel } from '../config/leagueAndXpConfig.ts';
import {
  selectFairDuelQuestions,
  validateAndCheckAiGeneratedQuestions,
  validateCustomStakeXp,
} from '../services/kuzgunQuestionSelectionService.ts';

export type VerifiedAuthUser =
  | { ok: true; userId: string; email: string; confirmed: boolean; token: string }
  | { ok: false; error: string };

export interface KuzgunArenaRouteDeps {
  verifySupabaseBearerUser: (req: Request) => Promise<VerifiedAuthUser>;
  getSupabasePublicConfig: () => { url: string; anonKey: string };
  persistSystemAnnouncementJson: (
    title: string,
    payload: unknown,
    auth: { userId: string; email: string; token: string }
  ) => Promise<boolean>;
  /** Optional test hook overriding live Gemini call while exercising full route validation */
  generateAiQuestionsRaw?: (params: {
    examTrack: KuzgunExamTrack;
    subject: KuzgunSubjectId;
    topic: string;
    difficulty: KuzgunDifficulty;
    count: number;
  }) => Promise<string>;
}

interface ChallengerDraftSession {
  draftId: string;
  coachId: string;
  challengerId: string;
  challengerName: string;
  opponentId: string;
  opponentName: string;
  subject: KuzgunSubjectId;
  selectionMode: KuzgunSelectionMode;
  questionCount: KuzgunQuestionCount;
  secondsPerQuestion: KuzgunSecondsPerQuestion;
  stakeXp: number;
  questionIds: string[];
  createdAtMs: number;
  expiresAtMs: number;
}

interface ProfileRow {
  id: string;
  full_name?: string | null;
  role?: string | null;
  coach_id?: string | null;
  exam_type?: string | null;
  avatar_url?: string | null;
  /** Authoritative spendable XP column in public.profiles (same as Sidebar / TopNavbar) */
  xp?: number | null;
  /** Lifetime / league XP column in public.profiles */
  earned_xp_total?: number | null;
  blocked_xp?: number | null;
  league?: string | null;
  is_suspended?: boolean | null;
}

export interface SafePeerRecord {
  id: string;
  displayName: string;
  examType: 'YKS' | 'LGS' | 'KPSS';
  avatarUrl?: string;
  level: number;
  league: string;
  available: boolean;
}

/**
 * Authoritative spendable XP helper: public.profiles stores spendable XP in `xp`
 * (NOT `spendable_xp`). Mirrors Sidebar, TopNavbar, and supabasePersistence.ts.
 */
export function resolveAuthoritativeSpendableXp(
  profile?: { xp?: number | null } | null
): number {
  const raw = Number(profile?.xp ?? 0);
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

/**
 * Pure helper enforcing strict same-coach isolation on peer rows (excluding self & suspended).
 */
export function filterSameCoachEligiblePeers(
  rows: Array<{
    id: string;
    role?: string | null;
    coach_id?: string | null;
    is_suspended?: boolean | null;
  }>,
  callerCoachId: string,
  callerUserId: string
): typeof rows {
  const normCoach = String(callerCoachId || '').trim();
  const normSelf = String(callerUserId || '').trim();
  if (!normCoach) return [];
  return rows.filter(
    (r) =>
      r.id !== normSelf &&
      String(r.role || 'student').toLowerCase() === 'student' &&
      String(r.coach_id || '').trim() === normCoach &&
      !r.is_suspended
  );
}

const KUZGUN_SETTINGS_CFG_TITLE = '__MAHFAZA_CFG__:kuzgun_arena_settings';
const KUZGUN_QUESTIONS_CFG_TITLE = '__MAHFAZA_CFG__:kuzgun_arena_questions';
const KUZGUN_DUELS_CFG_TITLE = '__MAHFAZA_CFG__:kuzgun_arena_duels';
const SUPER_ADMIN_EMAIL = 'mahfaza.co@gmail.com';

function toPlayableQuestion(q: KuzgunArenaQuestion): KuzgunPlayableQuestion {
  return {
    id: q.id,
    source_type: q.source_type,
    exam_track: q.exam_track,
    subject: q.subject,
    kazanim_tag: q.kazanim_tag,
    difficulty: q.difficulty,
    question_text: q.question_text,
    options: q.options,
  };
}

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function getLeagueLabelForXp(xp: number): string {
  if (xp >= 25000) return 'Zümrüt Efsane';
  if (xp >= 12000) return 'Elmas Akademi';
  if (xp >= 5000) return 'Altın Bilgin';
  if (xp >= 2000) return 'Gümüş Kaşif';
  return 'Bronz Çırak';
}

function isSameUtcDay(isoA: string, nowMs: number): boolean {
  const a = new Date(isoA);
  const b = new Date(nowMs);
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/**
 * Pure helper exported for unit testing anti-farming daily caps.
 */
export function evaluateAntiFarmingCaps(params: {
  duels: KuzgunDuelRecord[];
  challengerId: string;
  opponentId: string;
  stakeXp: number;
  dailyStakedDuelLimit: number;
  dailySameOpponentStakedLimit: number;
  nowMs?: number;
}): { allowed: true } | { allowed: false; reason: string } {
  if (params.stakeXp <= 0) {
    return { allowed: true };
  }
  const nowMs = params.nowMs ?? Date.now();
  const relevantToday = params.duels.filter((d) => {
    if (d.stake_xp <= 0) return false;
    if (d.status !== 'completed' && d.status !== 'pending_opponent') return false;
    return isSameUtcDay(d.created_at, nowMs);
  });

  const challengerCountToday = relevantToday.filter(
    (d) => d.challenger_id === params.challengerId || d.opponent_id === params.challengerId
  ).length;
  if (challengerCountToday >= params.dailyStakedDuelLimit) {
    return {
      allowed: false,
      reason: `Günlük XP ödüllü düello limitine (${params.dailyStakedDuelLimit}/gün) ulaştın. Dostluk (0 XP) düellosu başlatabilirsin.`,
    };
  }

  const samePairCountToday = relevantToday.filter(
    (d) =>
      (d.challenger_id === params.challengerId && d.opponent_id === params.opponentId) ||
      (d.challenger_id === params.opponentId && d.opponent_id === params.challengerId)
  ).length;
  if (samePairCountToday >= params.dailySameOpponentStakedLimit) {
    return {
      allowed: false,
      reason: `Aynı rakiple günlük XP ödüllü düello limitine (${params.dailySameOpponentStakedLimit}/gün) ulaşıldı. Dostluk (0 XP) modunu seçebilirsin.`,
    };
  }

  return { allowed: true };
}

/**
 * Pure helper exported for unit testing server-side scoring against answer keys.
 */
export function scoreSubmittedAnswers(
  questions: KuzgunArenaQuestion[],
  answers: unknown
): {
  score: number;
  sanitizedAnswers: number[];
  breakdown: Array<{
    questionId: string;
    selectedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    shortExplanation: string;
  }>;
} {
  const rawList = Array.isArray(answers) ? answers : [];
  let score = 0;
  const sanitizedAnswers: number[] = [];
  const breakdown: Array<{
    questionId: string;
    selectedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    shortExplanation: string;
  }> = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const rawAns = Number(rawList[i]);
    const selectedIndex =
      Number.isInteger(rawAns) && rawAns >= 0 && rawAns < q.options.length ? rawAns : -1;
    sanitizedAnswers.push(selectedIndex);
    const isCorrect = selectedIndex === q.correct_index;
    if (isCorrect) score++;
    breakdown.push({
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correct_index,
      isCorrect,
      shortExplanation: q.short_explanation || '',
    });
  }

  return { score, sanitizedAnswers, breakdown };
}

export function registerKuzgunArenaRoutes(app: Express, deps: KuzgunArenaRouteDeps): void {
  let settingsCache: KuzgunArenaSettings = normalizeKuzgunArenaSettings(
    DEFAULT_KUZGUN_ARENA_SETTINGS
  );
  const questionMap = new Map<string, KuzgunArenaQuestion>(
    DEFAULT_KUZGUN_QUESTION_BANK.map((q) => [q.id, { ...q }])
  );
  const duelMap = new Map<string, KuzgunDuelRecord>();
  const draftMap = new Map<string, ChallengerDraftSession>();
  const settlingDuelLock = new Set<string>();
  /** In-memory per-student exposure cache: studentId -> Map<questionId, lastExposedAtMs> */
  const exposureMap = new Map<string, Map<string, number>>();
  let hydratedOnce = false;

  const getDbAuthHeaders = (bearerToken?: string): Record<string, string> => {
    const { anonKey } = deps.getSupabasePublicConfig();
    const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const apiKey = serviceKey || anonKey;
    const authToken = serviceKey || bearerToken || anonKey;
    return {
      apikey: apiKey,
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    };
  };

  const fetchAnnouncementJson = async <T>(
    title: string,
    bearerToken?: string
  ): Promise<T | null> => {
    const { url, anonKey } = deps.getSupabasePublicConfig();
    if (!url || !anonKey) return null;
    try {
      const resp = await fetch(
        `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
          title
        )}&order=created_at.desc&limit=1&select=body`,
        { headers: getDbAuthHeaders(bearerToken) }
      );
      if (!resp.ok) return null;
      const rows = (await resp.json()) as Array<{ body?: string }>;
      if (!Array.isArray(rows) || !rows[0]?.body) return null;
      return JSON.parse(rows[0].body) as T;
    } catch {
      return null;
    }
  };

  const hydrateFromSupabase = async (bearerToken?: string): Promise<void> => {
    const { url, anonKey } = deps.getSupabasePublicConfig();
    if (!url || !anonKey) return;
    const headers = getDbAuthHeaders(bearerToken);

    // 1) Try dedicated tables first (when SQL migration is applied)
    try {
      const [settingsResp, questionsResp, duelsResp] = await Promise.all([
        fetch(`${url}/rest/v1/kuzgun_arena_settings?id=eq.1&select=*`, { headers }),
        fetch(`${url}/rest/v1/kuzgun_arena_questions?select=*&limit=2000`, { headers }),
        fetch(`${url}/rest/v1/student_duels?select=*&order=created_at.desc&limit=300`, { headers }),
      ]);

      if (settingsResp.ok) {
        const rows = (await settingsResp.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows) && rows[0]) {
          const r = rows[0];
          settingsCache = normalizeKuzgunArenaSettings({
            enabled: typeof r.enabled === 'boolean' ? r.enabled : undefined,
            allowManualSelection:
              typeof r.allow_manual_selection === 'boolean'
                ? r.allow_manual_selection
                : undefined,
            allowWheelSelection:
              typeof r.allow_wheel_selection === 'boolean' ? r.allow_wheel_selection : undefined,
            allowedQuestionCounts: Array.isArray(r.allowed_question_counts)
              ? (r.allowed_question_counts as KuzgunQuestionCount[])
              : undefined,
            allowedSecondsPerQuestion: Array.isArray(r.allowed_seconds_per_question)
              ? (r.allowed_seconds_per_question as KuzgunSecondsPerQuestion[])
              : undefined,
            allowedStakeOptions: Array.isArray(r.allowed_stake_options)
              ? (r.allowed_stake_options as number[])
              : undefined,
            allowCustomStake:
              typeof r.allow_custom_stake === 'boolean' ? r.allow_custom_stake : undefined,
            maxStakeXp:
              r.max_stake_xp === null
                ? null
                : typeof r.max_stake_xp === 'number'
                ? r.max_stake_xp
                : undefined,
            repetitionPolicy:
              r.repetition_policy === 'STRICT_NO_REPEAT' ||
              r.repetition_policy === 'ALLOW_REPEAT_AFTER_DAYS'
                ? (r.repetition_policy as KuzgunRepetitionPolicy)
                : undefined,
            repetitionCooldownDays:
              typeof r.repetition_cooldown_days === 'number'
                ? r.repetition_cooldown_days
                : undefined,
            dailyStakedDuelLimit:
              typeof r.daily_staked_duel_limit === 'number'
                ? r.daily_staked_duel_limit
                : undefined,
            dailySameOpponentStakedLimit:
              typeof r.daily_same_opponent_staked_limit === 'number'
                ? r.daily_same_opponent_staked_limit
                : undefined,
            inviteExpiryHours:
              typeof r.invite_expiry_hours === 'number' ? r.invite_expiry_hours : undefined,
            activeSubjects: Array.isArray(r.active_subjects)
              ? (r.active_subjects as KuzgunSubjectId[])
              : undefined,
            restrictedUserIds: Array.isArray(r.restricted_user_ids)
              ? (r.restricted_user_ids as string[])
              : undefined,
            updatedAt: typeof r.updated_at === 'string' ? r.updated_at : undefined,
            updatedBy: typeof r.updated_by === 'string' ? r.updated_by : undefined,
          });
        }
      }

      if (questionsResp.ok) {
        const rows = (await questionsResp.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const v = validateKuzgunQuestionInput(row, String(row.id || ''));
            if (v.ok) {
              questionMap.set(v.question.id, v.question);
            }
          }
        }
      }

      if (duelsResp.ok) {
        const rows = (await duelsResp.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (row.id && row.challenger_id && row.opponent_id) {
              duelMap.set(String(row.id), row as unknown as KuzgunDuelRecord);
            }
          }
        }
      }
    } catch {
      // Dedicated tables may not exist yet; graceful fallback below
    }

    // 2) Graceful fallback via system_announcements snapshots
    if (!hydratedOnce) {
      const [cfgSettings, cfgQuestions, cfgDuels] = await Promise.all([
        fetchAnnouncementJson<Partial<KuzgunArenaSettings>>(
          KUZGUN_SETTINGS_CFG_TITLE,
          bearerToken
        ),
        fetchAnnouncementJson<KuzgunArenaQuestion[]>(KUZGUN_QUESTIONS_CFG_TITLE, bearerToken),
        fetchAnnouncementJson<KuzgunDuelRecord[]>(KUZGUN_DUELS_CFG_TITLE, bearerToken),
      ]);
      if (cfgSettings) {
        settingsCache = normalizeKuzgunArenaSettings({ ...settingsCache, ...cfgSettings });
      }
      if (Array.isArray(cfgQuestions)) {
        for (const q of cfgQuestions) {
          const v = validateKuzgunQuestionInput(q as unknown as Record<string, unknown>, q.id);
          if (v.ok) questionMap.set(v.question.id, v.question);
        }
      }
      if (Array.isArray(cfgDuels)) {
        for (const d of cfgDuels) {
          if (d?.id && !duelMap.has(d.id)) {
            duelMap.set(d.id, d);
          }
        }
      }
      hydratedOnce = true;
    }
  };

  const persistSettingsBestEffort = async (
    auth: { userId: string; email: string; token: string }
  ): Promise<void> => {
    const { url } = deps.getSupabasePublicConfig();
    if (url) {
      try {
        await fetch(`${url}/rest/v1/kuzgun_arena_settings?on_conflict=id`, {
          method: 'POST',
          headers: {
            ...getDbAuthHeaders(auth.token),
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            id: 1,
            enabled: settingsCache.enabled,
            allow_manual_selection: settingsCache.allowManualSelection,
            allow_wheel_selection: settingsCache.allowWheelSelection,
            allowed_question_counts: settingsCache.allowedQuestionCounts,
            allowed_seconds_per_question: settingsCache.allowedSecondsPerQuestion,
            allowed_stake_options: settingsCache.allowedStakeOptions,
            allow_custom_stake: settingsCache.allowCustomStake,
            max_stake_xp: settingsCache.maxStakeXp,
            repetition_policy: settingsCache.repetitionPolicy,
            repetition_cooldown_days: settingsCache.repetitionCooldownDays,
            daily_staked_duel_limit: settingsCache.dailyStakedDuelLimit,
            daily_same_opponent_staked_limit: settingsCache.dailySameOpponentStakedLimit,
            invite_expiry_hours: settingsCache.inviteExpiryHours,
            active_subjects: settingsCache.activeSubjects,
            restricted_user_ids: settingsCache.restrictedUserIds,
            updated_at: settingsCache.updatedAt || new Date().toISOString(),
            updated_by: settingsCache.updatedBy || auth.email,
          }),
        });
      } catch {
        // Fallback snapshot below
      }
    }
    await deps.persistSystemAnnouncementJson(KUZGUN_SETTINGS_CFG_TITLE, settingsCache, auth);
  };

  const persistQuestionsBestEffort = async (
    changedQuestions: KuzgunArenaQuestion[],
    auth: { userId: string; email: string; token: string }
  ): Promise<void> => {
    const { url } = deps.getSupabasePublicConfig();
    if (url && changedQuestions.length > 0) {
      try {
        await fetch(`${url}/rest/v1/kuzgun_arena_questions?on_conflict=id`, {
          method: 'POST',
          headers: {
            ...getDbAuthHeaders(auth.token),
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify(
            changedQuestions.map((q) => ({
              id: q.id,
              source_type: q.source_type,
              exam_track: q.exam_track,
              subject: q.subject,
              kazanim_tag: q.kazanim_tag,
              difficulty: q.difficulty,
              question_text: q.question_text,
              options: q.options,
              correct_index: q.correct_index,
              short_explanation: q.short_explanation,
              active: q.active,
              updated_at: new Date().toISOString(),
              created_by: q.created_by || auth.email,
            }))
          ),
        });
      } catch {
        // Graceful fallback
      }
    }
    // Persist custom / modified questions in announcement fallback
    const defaultIds = new Set(DEFAULT_KUZGUN_QUESTION_BANK.map((q) => q.id));
    const customOrModified = Array.from(questionMap.values()).filter((q) => {
      if (!defaultIds.has(q.id)) return true;
      const def = DEFAULT_KUZGUN_QUESTION_BANK.find((d) => d.id === q.id);
      return (
        !def ||
        def.active !== q.active ||
        def.question_text !== q.question_text ||
        def.correct_index !== q.correct_index ||
        def.source_type !== q.source_type
      );
    });
    await deps.persistSystemAnnouncementJson(KUZGUN_QUESTIONS_CFG_TITLE, customOrModified, auth);
  };

  const isMissingTableOrRpcError = (status: number, errText: string): boolean =>
    status === 404 ||
    /PGRST202|PGRST205|Could not find the (table|function)|relation ".*student_duels" does not exist/i.test(
      errText
    );

  const syncDuelsFallbackAnnouncement = async (
    auth: { userId: string; email: string; token: string }
  ): Promise<void> => {
    const recent = Array.from(duelMap.values())
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 120);
    await deps.persistSystemAnnouncementJson(KUZGUN_DUELS_CFG_TITLE, recent, auth);
  };

  /**
   * Insert a brand-new duel row (called ONLY by challenger via POST /rest/v1/student_duels).
   * Never used for opponent updates so FOR INSERT RLS (challenger_id = auth.uid()) is respected.
   */
  const insertDuelRecord = async (
    duel: KuzgunDuelRecord,
    auth: { userId: string; email: string; token: string }
  ): Promise<{ ok: true; viaTable: boolean } | { ok: false; error: string }> => {
    const { url } = deps.getSupabasePublicConfig();
    if (!url) {
      await syncDuelsFallbackAnnouncement(auth);
      return { ok: true, viaTable: false };
    }
    try {
      const resp = await fetch(`${url}/rest/v1/student_duels`, {
        method: 'POST',
        headers: {
          ...getDbAuthHeaders(auth.token),
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          id: duel.id,
          coach_id: duel.coach_id,
          challenger_id: duel.challenger_id,
          challenger_name: duel.challenger_name,
          opponent_id: duel.opponent_id,
          opponent_name: duel.opponent_name,
          subject: duel.subject,
          selection_mode: duel.selection_mode,
          question_count: duel.question_count,
          seconds_per_question: duel.seconds_per_question,
          stake_xp: duel.stake_xp,
          question_ids: duel.question_ids,
          status: duel.status,
          challenger_score: duel.challenger_score,
          challenger_time_ms: duel.challenger_time_ms,
          challenger_answers: duel.challenger_answers || [],
          opponent_score: duel.opponent_score,
          opponent_time_ms: duel.opponent_time_ms,
          opponent_answers: duel.opponent_answers || [],
          winner_id: duel.winner_id,
          is_tie: duel.is_tie,
          xp_settled: duel.xp_settled,
          xp_delta_winner: duel.xp_delta_winner,
          xp_delta_loser: duel.xp_delta_loser,
          expires_at: duel.expires_at,
          created_at: duel.created_at,
          completed_at: duel.completed_at,
          cancelled_by: duel.cancelled_by || null,
        }),
      });
      if (resp.ok) {
        await syncDuelsFallbackAnnouncement(auth).catch(() => {});
        return { ok: true, viaTable: true };
      }
      const errText = await resp.text().catch(() => '');
      if (isMissingTableOrRpcError(resp.status, errText)) {
        await syncDuelsFallbackAnnouncement(auth);
        return { ok: true, viaTable: false };
      }
      return {
        ok: false,
        error: `Düello veritabanına kaydedilemedi (HTTP ${resp.status}). Lütfen tekrar deneyin.`,
      };
    } catch {
      return { ok: false, error: 'Düello kaydedilirken veritabanı bağlantısı kurulamadı.' };
    }
  };

  /**
   * Update an existing duel row via HTTP PATCH (SQL UPDATE) so FOR UPDATE RLS
   * (`student_duels_same_coach_participant_update`) applies cleanly to BOTH
   * challenger and opponent, and never triggers FOR INSERT RLS violations.
   * Requires `Prefer: return=representation` and verifies at least 1 row updated.
   */
  const updateDuelRecord = async (
    duelId: string,
    patch: Record<string, unknown>,
    auth: { userId: string; email: string; token: string }
  ): Promise<{ ok: true; viaTable: boolean } | { ok: false; error: string }> => {
    const { url } = deps.getSupabasePublicConfig();
    if (!url) {
      await syncDuelsFallbackAnnouncement(auth);
      return { ok: true, viaTable: false };
    }
    try {
      const resp = await fetch(
        `${url}/rest/v1/student_duels?id=eq.${encodeURIComponent(duelId)}`,
        {
          method: 'PATCH',
          headers: {
            ...getDbAuthHeaders(auth.token),
            Prefer: 'return=representation',
          },
          body: JSON.stringify(patch),
        }
      );
      if (resp.ok) {
        const updatedRows = (await resp.json().catch(() => [])) as Array<Record<string, unknown>>;
        if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
          return {
            ok: false,
            error: 'Düello kaydı güncellenemedi (yetki veya kayıt bulunamadı). Lütfen tekrar deneyin.',
          };
        }
        await syncDuelsFallbackAnnouncement(auth).catch(() => {});
        return { ok: true, viaTable: true };
      }
      const errText = await resp.text().catch(() => '');
      if (isMissingTableOrRpcError(resp.status, errText)) {
        await syncDuelsFallbackAnnouncement(auth);
        return { ok: true, viaTable: false };
      }
      return {
        ok: false,
        error: `Düello kaydı güncellenemedi (HTTP ${resp.status}). Lütfen tekrar deneyin.`,
      };
    } catch {
      return { ok: false, error: 'Düello güncellenirken veritabanı bağlantısı kurulamadı.' };
    }
  };

  const expireStalePendingDuels = (): void => {
    const nowMs = Date.now();
    for (const duel of duelMap.values()) {
      if (duel.status === 'pending_opponent' && Date.parse(duel.expires_at) <= nowMs) {
        duel.status = 'expired';
        duel.xp_settled = false;
        duel.xp_delta_winner = 0;
        duel.xp_delta_loser = 0;
        duel.completed_at = new Date(nowMs).toISOString();
      }
    }
    // Clean expired challenger drafts (> 45 min)
    for (const [key, draft] of draftMap.entries()) {
      if (draft.expiresAtMs <= nowMs) {
        draftMap.delete(key);
      }
    }
  };

  const fetchProfileById = async (
    userId: string,
    bearerToken: string
  ): Promise<{ ok: true; profile: ProfileRow | null } | { ok: false; error: string }> => {
    const { url } = deps.getSupabasePublicConfig();
    if (!url) {
      return { ok: false, error: 'Veritabanı yapılandırması bulunamadı.' };
    }
    const headers = getDbAuthHeaders(bearerToken);
    const selectPrimary =
      'id,full_name,role,coach_id,exam_type,avatar_url,xp,earned_xp_total,blocked_xp,league,is_suspended';
    const selectLegacy =
      'id,full_name,role,coach_id,exam_type,avatar_url,xp,earned_xp_total,blocked_xp,league';

    try {
      let resp = await fetch(
        `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=${selectPrimary}&limit=1`,
        { headers }
      );
      if (!resp.ok && resp.status === 400) {
        const errText = await resp.text().catch(() => '');
        if (/is_suspended|42703/i.test(errText)) {
          resp = await fetch(
            `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=${selectLegacy}&limit=1`,
            { headers }
          );
        } else {
          return {
            ok: false,
            error: `Profil verisi okunamadı (HTTP ${resp.status}).`,
          };
        }
      }
      if (!resp.ok) {
        return {
          ok: false,
          error: `Profil verisi okunamadı (HTTP ${resp.status}).`,
        };
      }
      const rows = (await resp.json()) as ProfileRow[];
      return { ok: true, profile: Array.isArray(rows) && rows[0] ? rows[0] : null };
    } catch {
      return { ok: false, error: 'Profil sunucusuna bağlanılamadı.' };
    }
  };

  const normalizeExamTrack = (raw?: string | null): 'YKS' | 'LGS' | 'KPSS' => {
    const up = String(raw || '').trim().toUpperCase();
    return up === 'LGS' || up === 'KPSS' ? up : 'YKS';
  };

  const mapProfileRowToSafePeer = (p: ProfileRow): SafePeerRecord => {
    const lifetimeXp = Math.max(0, Number(p.earned_xp_total ?? p.xp ?? 0));
    const level = computeAcademicLevel(lifetimeXp).level;
    const league =
      typeof p.league === 'string' && p.league.trim().length > 0
        ? p.league.trim()
        : getLeagueLabelForXp(lifetimeXp);
    return {
      id: p.id,
      displayName: String(p.full_name || 'Öğrenci').trim() || 'Öğrenci',
      examType: normalizeExamTrack(p.exam_type),
      avatarUrl: p.avatar_url || undefined,
      level,
      league,
      available: !p.is_suspended,
    };
  };

  const fetchSameCoachPeers = async (
    coachId: string,
    excludeUserId: string,
    bearerToken: string
  ): Promise<{ ok: true; peers: SafePeerRecord[] } | { ok: false; error: string }> => {
    const { url } = deps.getSupabasePublicConfig();
    if (!url) {
      return { ok: false, error: 'Veritabanı yapılandırması bulunamadı.' };
    }
    if (!coachId) {
      return { ok: true, peers: [] };
    }

    const headers = getDbAuthHeaders(bearerToken);
    const hasServiceKey = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());

    // 1) Preferred path: Zero-PII SECURITY DEFINER RPC `get_same_coach_duel_peers`
    //    (derives coach_id strictly from auth.uid() inside PostgreSQL, preserves strict profiles RLS)
    if (!hasServiceKey) {
      try {
        const rpcResp = await fetch(`${url}/rest/v1/rpc/get_same_coach_duel_peers`, {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        });
        if (rpcResp.ok) {
          const rows = (await rpcResp.json()) as Array<Record<string, unknown>>;
          const peers: SafePeerRecord[] = (Array.isArray(rows) ? rows : [])
            .filter((r) => String(r.id || '') && String(r.id) !== excludeUserId)
            .map((r) => ({
              id: String(r.id),
              displayName: String(r.display_name || r.full_name || 'Öğrenci').trim() || 'Öğrenci',
              examType: normalizeExamTrack(String(r.exam_type || '')),
              avatarUrl: typeof r.avatar_url === 'string' && r.avatar_url ? r.avatar_url : undefined,
              level: Math.max(1, Math.floor(Number(r.level || 1))),
              league: String(r.league || 'Bronz').trim() || 'Bronz',
              available: r.available !== false,
            }));
          return { ok: true, peers };
        }
        const rpcErrText = await rpcResp.text().catch(() => '');
        const rpcMissing =
          rpcResp.status === 404 || /PGRST202|Could not find the function/i.test(rpcErrText);
        if (!rpcMissing) {
          return {
            ok: false,
            error: 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
          };
        }
      } catch {
        return {
          ok: false,
          error: 'Sınıf arkadaşları yüklenirken sunucu bağlantısı kurulamadı.',
        };
      }
    }

    // 2) Server-side query against public.profiles (service_role or pre-hardening RLS)
    const selectPrimary =
      'id,full_name,role,coach_id,exam_type,avatar_url,xp,earned_xp_total,league,is_suspended';
    const selectLegacy = 'id,full_name,role,coach_id,exam_type,avatar_url,xp,earned_xp_total,league';

    try {
      let resp = await fetch(
        `${url}/rest/v1/profiles?role=eq.student&coach_id=eq.${encodeURIComponent(
          coachId
        )}&id=neq.${encodeURIComponent(excludeUserId)}&select=${selectPrimary}&order=earned_xp_total.desc`,
        { headers }
      );
      if (!resp.ok && resp.status === 400) {
        const errText = await resp.text().catch(() => '');
        if (/is_suspended|42703/i.test(errText)) {
          resp = await fetch(
            `${url}/rest/v1/profiles?role=eq.student&coach_id=eq.${encodeURIComponent(
              coachId
            )}&id=neq.${encodeURIComponent(excludeUserId)}&select=${selectLegacy}&order=earned_xp_total.desc`,
            { headers }
          );
        } else {
          return {
            ok: false,
            error: 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
          };
        }
      }

      if (!resp.ok) {
        return {
          ok: false,
          error: 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
        };
      }

      const rawRows = (await resp.json()) as ProfileRow[];
      const eligible = filterSameCoachEligiblePeers(
        Array.isArray(rawRows) ? rawRows : [],
        coachId,
        excludeUserId
      );

      if (eligible.length > 0 || hasServiceKey) {
        return { ok: true, peers: eligible.map(mapProfileRowToSafePeer) };
      }

      // 3) Detect strict profiles_select_own_or_authorized RLS silently hiding peers
      //    when neither service_role nor get_same_coach_duel_peers RPC is installed yet.
      try {
        const rlsProbe = await fetch(
          `${url}/rest/v1/frekans_public_profiles?select=id&limit=1`,
          { headers }
        );
        if (rlsProbe.ok) {
          return {
            ok: false,
            error:
              'Sınıf arkadaşları güvenlik politikası (RLS) nedeniyle doğrudan okunamadı. Lütfen Kuzgun Arenası SQL güncellemesini (get_same_coach_duel_peers) uygulayın veya tekrar deneyin.',
          };
        }
      } catch {
        // Ignore probe network error and fall through to genuine empty list
      }

      return { ok: true, peers: [] };
    } catch {
      return {
        ok: false,
        error: 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
      };
    }
  };

  const settleDuelXpAtomically = async (params: {
    duel: KuzgunDuelRecord;
    winnerId: string | null;
    loserId: string | null;
    stakeXp: number;
    bearerToken: string;
  }): Promise<{ settled: boolean; viaRpc: boolean; error?: string }> => {
    const { duel, winnerId, loserId, stakeXp, bearerToken } = params;
    if (!winnerId || !loserId || stakeXp <= 0) {
      return { settled: true, viaRpc: false };
    }
    const { url } = deps.getSupabasePublicConfig();
    if (!url) return { settled: false, viaRpc: false, error: 'Veritabanı yapılandırması eksik.' };
    const headers = getDbAuthHeaders(bearerToken);

    // 1) Prefer atomic PostgreSQL RPC resolve_duel_xp_atomic — strictly verify `settled === true`
    try {
      const rpcResp = await fetch(`${url}/rest/v1/rpc/resolve_duel_xp_atomic`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          p_duel_id: duel.id,
          p_winner_id: winnerId,
          p_loser_id: loserId,
          p_stake_xp: stakeXp,
        }),
      });
      if (rpcResp.ok) {
        const rpcJson = (await rpcResp.json().catch(() => null)) as {
          settled?: boolean;
          reason?: string;
        } | null;
        if (rpcJson && rpcJson.settled === true) {
          return { settled: true, viaRpc: true };
        }
        return {
          settled: false,
          viaRpc: true,
          error: `XP transferi tamamlanamadı (${rpcJson?.reason || 'bilinmeyen durum'}).`,
        };
      }
      const errText = await rpcResp.text().catch(() => '');
      if (!isMissingTableOrRpcError(rpcResp.status, errText)) {
        return {
          settled: false,
          viaRpc: true,
          error: `XP transferi veritabanında reddedildi (HTTP ${rpcResp.status}).`,
        };
      }
    } catch {
      return {
        settled: false,
        viaRpc: true,
        error: 'XP transferi sırasında veritabanı bağlantısı kurulamadı.',
      };
    }

    // 2) Graceful fallback if service role key is configured (safe clamped update on authoritative `xp`)
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const [winnerRes, loserRes] = await Promise.all([
          fetchProfileById(winnerId, bearerToken),
          fetchProfileById(loserId, bearerToken),
        ]);
        if (winnerRes.ok && winnerRes.profile && loserRes.ok && loserRes.profile) {
          const nextWinnerXp = Math.max(
            0,
            resolveAuthoritativeSpendableXp(winnerRes.profile) + stakeXp
          );
          const nextLoserXp = Math.max(
            0,
            resolveAuthoritativeSpendableXp(loserRes.profile) - stakeXp
          );

          const [wPatch, lPatch] = await Promise.all([
            fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(winnerId)}`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ xp: nextWinnerXp }),
            }),
            fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(loserId)}`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ xp: nextLoserXp }),
            }),
          ]);
          if (wPatch.ok && lPatch.ok) {
            return { settled: true, viaRpc: false };
          }
          return { settled: false, viaRpc: false, error: 'XP bakiyesi güncellenemedi.' };
        }
      } catch {
        return { settled: false, viaRpc: false, error: 'XP bakiyesi güncellenirken hata oluştu.' };
      }
    }

    return {
      settled: false,
      viaRpc: false,
      error: 'XP transfer fonksiyonu (resolve_duel_xp_atomic) veritabanında bulunamadı.',
    };
  };

  /**
   * Single-transaction RPC wrapper for opponent completion + XP settlement.
   * Returns `{ status: 'settled' }` on success, `{ status: 'rpc_missing' }` when
   * migration isn't applied yet, or `{ status: 'error', error }` on real failure.
   */
  const completeDuelViaAtomicRpc = async (params: {
    duel: KuzgunDuelRecord;
    opponentScore: number;
    opponentTimeMs: number;
    opponentAnswers: number[];
    winnerId: string | null;
    loserId: string | null;
    isTie: boolean;
    xpDeltaWinner: number;
    xpDeltaLoser: number;
    bearerToken: string;
  }): Promise<
    | { status: 'settled'; completedAt?: string; winnerNewXp?: number | null; loserNewXp?: number | null }
    | { status: 'rpc_missing' }
    | { status: 'error'; error: string }
  > => {
    const { url } = deps.getSupabasePublicConfig();
    if (!url) return { status: 'rpc_missing' };
    try {
      const resp = await fetch(`${url}/rest/v1/rpc/complete_duel_and_settle_xp_atomic`, {
        method: 'POST',
        headers: getDbAuthHeaders(params.bearerToken),
        body: JSON.stringify({
          p_duel_id: params.duel.id,
          p_opponent_score: params.opponentScore,
          p_opponent_time_ms: params.opponentTimeMs,
          p_opponent_answers: params.opponentAnswers,
          p_winner_id: params.winnerId,
          p_loser_id: params.loserId,
          p_is_tie: params.isTie,
          p_xp_delta_winner: params.xpDeltaWinner,
          p_xp_delta_loser: params.xpDeltaLoser,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          settled?: boolean;
          completed_at?: string;
          winner_new_xp?: number | null;
          loser_new_xp?: number | null;
        } | null;
        if (json?.ok === true && json?.settled === true) {
          return {
            status: 'settled',
            completedAt: json.completed_at,
            winnerNewXp: json.winner_new_xp,
            loserNewXp: json.loser_new_xp,
          };
        }
        return {
          status: 'error',
          error: 'Düello sonucu ve XP transferi atomik olarak onaylanamadı.',
        };
      }
      const errText = await resp.text().catch(() => '');
      if (isMissingTableOrRpcError(resp.status, errText)) {
        return { status: 'rpc_missing' };
      }
      return {
        status: 'error',
        error: `Düello sonucu veritabanına kaydedilemedi (HTTP ${resp.status}). Lütfen tekrar deneyin.`,
      };
    } catch {
      return {
        status: 'error',
        error: 'Düello sonucu kaydedilirken veritabanı bağlantısı kurulamadı.',
      };
    }
  };

  const recordExposureInMemory = (studentId: string, questionId: string, timestampMs: number): void => {
    if (!studentId || !questionId || !Number.isFinite(timestampMs)) return;
    let map = exposureMap.get(studentId);
    if (!map) {
      map = new Map<string, number>();
      exposureMap.set(studentId, map);
    }
    const prev = map.get(questionId);
    if (!prev || timestampMs > prev) {
      map.set(questionId, timestampMs);
    }
  };

  /**
   * Loads per-question last exposure timestamps for BOTH Challenger and Opponent
   * without leaking raw peer history rows to the client.
   * Sources merged:
   *   1) In-memory exposureMap
   *   2) Historical duels in duelMap (challenger saw questions on created duels; opponent ONLY on completed duels)
   *   3) Supabase RPC `get_duel_pair_exposure_summary` (or direct table query with service role)
   */
  const loadPairExposureSummary = async (
    challengerId: string,
    opponentId: string,
    subject: KuzgunSubjectId,
    bearerToken: string
  ): Promise<{
    challengerExposures: Map<string, number>;
    opponentExposures: Map<string, number>;
  }> => {
    const challengerExposures = new Map<string, number>(exposureMap.get(challengerId) || []);
    const opponentExposures = new Map<string, number>(exposureMap.get(opponentId) || []);

    const mergeTs = (target: Map<string, number>, qId: string, tsMs: number) => {
      if (!qId || !Number.isFinite(tsMs)) return;
      const prev = target.get(qId);
      if (!prev || tsMs > prev) target.set(qId, tsMs);
    };

    // Merge known duel history safely (unplayed/rejected/expired duels NEVER count as seen by opponent!)
    for (const d of duelMap.values()) {
      if (d.subject !== subject || !Array.isArray(d.question_ids)) continue;
      const createdMs = Date.parse(d.created_at);
      const completedMs = d.completed_at ? Date.parse(d.completed_at) : createdMs;

      if (d.challenger_id === challengerId && Number.isFinite(createdMs)) {
        for (const qId of d.question_ids) mergeTs(challengerExposures, qId, createdMs);
      } else if (d.challenger_id === opponentId && Number.isFinite(createdMs)) {
        for (const qId of d.question_ids) mergeTs(opponentExposures, qId, createdMs);
      }

      if (d.status === 'completed' && Number.isFinite(completedMs)) {
        if (d.opponent_id === challengerId) {
          for (const qId of d.question_ids) mergeTs(challengerExposures, qId, completedMs);
        } else if (d.opponent_id === opponentId) {
          for (const qId of d.question_ids) mergeTs(opponentExposures, qId, completedMs);
        }
      }
    }

    const { url } = deps.getSupabasePublicConfig();
    if (!url) {
      return { challengerExposures, opponentExposures };
    }

    const headers = getDbAuthHeaders(bearerToken);
    const hasServiceKey = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());

    try {
      if (!hasServiceKey) {
        const rpcResp = await fetch(`${url}/rest/v1/rpc/get_duel_pair_exposure_summary`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            p_opponent_id: opponentId,
            p_subject: subject,
          }),
        });
        if (rpcResp.ok) {
          const rows = (await rpcResp.json().catch(() => [])) as Array<{
            question_id?: string;
            challenger_last_exposed_at?: string | null;
            opponent_last_exposed_at?: string | null;
          }>;
          if (Array.isArray(rows)) {
            for (const r of rows) {
              const qId = String(r.question_id || '').trim();
              if (!qId) continue;
              if (r.challenger_last_exposed_at) {
                mergeTs(challengerExposures, qId, Date.parse(r.challenger_last_exposed_at));
              }
              if (r.opponent_last_exposed_at) {
                mergeTs(opponentExposures, qId, Date.parse(r.opponent_last_exposed_at));
              }
            }
          }
          return { challengerExposures, opponentExposures };
        }
      } else {
        const resp = await fetch(
          `${url}/rest/v1/question_exposure_history?subject=eq.${encodeURIComponent(
            subject
          )}&student_id=in.(${encodeURIComponent(challengerId)},${encodeURIComponent(
            opponentId
          )})&select=student_id,question_id,exposed_at&limit=5000`,
          { headers }
        );
        if (resp.ok) {
          const rows = (await resp.json().catch(() => [])) as Array<{
            student_id?: string;
            question_id?: string;
            exposed_at?: string;
          }>;
          if (Array.isArray(rows)) {
            for (const r of rows) {
              const qId = String(r.question_id || '').trim();
              const ts = Date.parse(String(r.exposed_at || ''));
              if (!qId || !Number.isFinite(ts)) continue;
              if (r.student_id === challengerId) mergeTs(challengerExposures, qId, ts);
              if (r.student_id === opponentId) mergeTs(opponentExposures, qId, ts);
            }
          }
        }
      }
    } catch {
      // Best-effort DB lookup; in-memory + duel history already merged above
    }

    return { challengerExposures, opponentExposures };
  };

  /**
   * Records question exposure history ONLY when a student actually played/submitted
   * a duel turn (never called for unplayed/rejected/expired/cancelled invites).
   */
  const recordStudentExposures = async (
    duel: KuzgunDuelRecord,
    studentId: string,
    questions: KuzgunArenaQuestion[],
    breakdown: Array<{ questionId: string; isCorrect: boolean }>,
    auth: { userId: string; email: string; token: string }
  ): Promise<void> => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const correctnessMap = new Map(breakdown.map((b) => [b.questionId, b.isCorrect]));

    const entries = questions.map((q) => {
      recordExposureInMemory(studentId, q.id, nowMs);
      return {
        question_id: q.id,
        exam_track: q.exam_track,
        subject: q.subject,
        exposed_at: nowIso,
        answered_at: nowIso,
        is_correct: correctnessMap.get(q.id) ?? false,
      };
    });

    const { url } = deps.getSupabasePublicConfig();
    if (!url || entries.length === 0) return;

    const headers = getDbAuthHeaders(auth.token);
    const hasServiceKey = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());

    try {
      if (!hasServiceKey) {
        await fetch(`${url}/rest/v1/rpc/record_question_exposures_for_duel`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            p_duel_id: duel.id,
            p_entries: entries,
          }),
        });
      } else {
        await fetch(
          `${url}/rest/v1/question_exposure_history?on_conflict=student_id,question_id,duel_id`,
          {
            method: 'POST',
            headers: {
              ...headers,
              Prefer: 'resolution=merge-duplicates',
            },
            body: JSON.stringify(
              entries.map((e) => ({
                student_id: studentId,
                duel_id: duel.id,
                ...e,
              }))
            ),
          }
        );
      }
    } catch {
      // Best-effort persistence; in-memory exposureMap already updated
    }
  };

  /**
   * Calls server-side Gemini 4 Hydrogen with structured JSON schema to generate
   * MEB-curriculum-aligned original Turkish questions for Super Admin review.
   */
  const callGeminiQuestionGenerator = async (params: {
    examTrack: KuzgunExamTrack;
    subject: KuzgunSubjectId;
    topic: string;
    difficulty: KuzgunDifficulty;
    count: number;
  }): Promise<string> => {
    if (deps.generateAiQuestionsRaw) {
      return deps.generateAiQuestionsRaw(params);
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      const err = new Error(
        'Canlı Gemini AI bağlantısı yapılandırılmadı (GEMINI_API_KEY tanımlı değil).'
      );
      (err as Error & { statusCode?: number }).statusCode = 503;
      throw err;
    }

    const requiredOptions = params.examTrack === 'LGS' ? 4 : 5;
    const subjectLabel = KUZGUN_SUBJECT_MAP[params.subject]?.label || params.subject;
    const topicLine = params.topic
      ? `Odak Konu / MEB Kazanımı: ${params.topic}`
      : `Odak Konu / MEB Kazanımı: ${params.examTrack} ${subjectLabel} güncel MEB müfredat kazanımlarından çeşitli başlıklar`;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = [
      'Sen Türkiye MEB / ÖSYM müfredatına hâkim kıdemli bir akademik soru yazarısın.',
      'Görev: Mahfaza.co Kuzgun Arenası için tamamen ÖZGÜN, bilimsel olarak hatasız, açık ve anlaşılır çoktan seçmeli Türkçe sorular üretmek.',
      'KESİN KURALLAR:',
      `- Her soru için TAM OLARAK ${requiredOptions} adet birbirinden farklı seçenek üret.`,
      '- Seçenek metinlerinin başına "A)", "B)" gibi harf öneki YAZMA; sadece seçenek içeriğini yaz.',
      `- correct_index alanı 0 ile ${requiredOptions - 1} arasında doğru seçeneğin tam sayı indeksi olmalıdır.`,
      '- Her sorunun bilimsel olarak doğrulanmış tek bir kesin doğru cevabı ve kısa ama net bir çözüm açıklaması (short_explanation) olmalıdır.',
      '- Telifli sınav sorularını birebir kopyalama; MEB kazanımlarına uygun tamamen özgün sorular yaz.',
      '- Çıktıyı yalnızca verilen JSON şemasına uygun bir JSON dizisi olarak döndür.',
    ].join('\n');

    const prompt = [
      `Sınav Türü: ${params.examTrack}`,
      `Ders: ${subjectLabel}`,
      topicLine,
      `Zorluk Seviyesi: ${params.difficulty}`,
      `İstenen Soru Adedi: ${params.count}`,
      `Seçenek Sayısı: Her soruda tam olarak ${requiredOptions} seçenek`,
      'Birbirinden farklı konularda, çeldiricileri güçlü, net ve ölçme-değerlendirme ilkelerine uygun sorular üret.',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question_text: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correct_index: { type: Type.INTEGER },
              kazanim_tag: { type: Type.STRING },
              short_explanation: { type: Type.STRING },
            },
            required: [
              'question_text',
              'options',
              'correct_index',
              'kazanim_tag',
              'short_explanation',
            ],
          },
        },
      },
    });

    return response.text || '';
  };

  const requireSuperAdmin = async (
    req: Request,
    res: Response
  ): Promise<{ userId: string; email: string; token: string } | null> => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      res.status(401).json({ ok: false, error: auth.error });
      return null;
    }
    if (auth.email !== SUPER_ADMIN_EMAIL || !auth.confirmed) {
      res.status(403).json({
        ok: false,
        error: 'Kuzgun Arenası yönetimi yalnızca doğrulanmış Süper Yönetici içindir.',
      });
      return null;
    }
    return auth;
  };

  // ============================================================================
  // STUDENT DUEL ENDPOINTS (STRICT SAME-COACH ISOLATION)
  // ============================================================================

  app.get('/api/duels/lobby', async (req: Request, res: Response) => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    const callerRes = await fetchProfileById(auth.userId, auth.token);
    if (!callerRes.ok) {
      return res.status(502).json({
        ok: false,
        error: 'Sınıf arkadaşları ve profil verileri yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
      });
    }

    const caller = callerRes.profile;
    const coachId = String(caller?.coach_id || '').trim();
    const isRestricted = settingsCache.restrictedUserIds.includes(auth.userId);
    const spendableXp = resolveAuthoritativeSpendableXp(caller);

    const allDuels = Array.from(duelMap.values());
    const myDuels = allDuels
      .filter(
        (d) =>
          (d.challenger_id === auth.userId || d.opponent_id === auth.userId) &&
          (!coachId || d.coach_id === coachId)
      )
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    const incomingInvites = myDuels.filter(
      (d) => d.opponent_id === auth.userId && d.status === 'pending_opponent'
    );
    const outgoingPending = myDuels.filter(
      (d) => d.challenger_id === auth.userId && d.status === 'pending_opponent'
    );
    const history = myDuels.filter((d) => d.status !== 'pending_opponent').slice(0, 40);

    let peers: KuzgunPeerSummary[] = [];
    let peersStatus: 'no_coach' | 'ok' | 'error' = coachId ? 'ok' : 'no_coach';
    let peersError: string | null = null;

    if (coachId) {
      const peersRes = await fetchSameCoachPeers(coachId, auth.userId, auth.token);
      if (!peersRes.ok) {
        peersStatus = 'error';
        peersError = peersRes.error;
      } else {
        peersStatus = 'ok';
        peers = peersRes.peers.map((p) => {
          let wins = 0;
          let losses = 0;
          let ties = 0;
          for (const d of allDuels) {
            if (d.status !== 'completed') continue;
            if (d.challenger_id !== p.id && d.opponent_id !== p.id) continue;
            if (d.is_tie) ties++;
            else if (d.winner_id === p.id) wins++;
            else losses++;
          }
          const restricted = settingsCache.restrictedUserIds.includes(p.id);
          return {
            id: p.id,
            displayName: p.displayName,
            full_name: p.displayName,
            exam_type: p.examType,
            avatar: p.avatarUrl,
            avatar_url: p.avatarUrl,
            level: p.level,
            league: p.league,
            league_name: p.league,
            wins,
            losses,
            ties,
            available: p.available && !restricted,
            is_restricted: restricted,
          };
        });
      }
    }

    // Count caller's own win/loss/tie record & today's staked usage
    let myWins = 0;
    let myLosses = 0;
    let myTies = 0;
    for (const d of myDuels) {
      if (d.status !== 'completed') continue;
      if (d.is_tie) myTies++;
      else if (d.winner_id === auth.userId) myWins++;
      else myLosses++;
    }
    const nowMs = Date.now();
    const todayStakedUsed = myDuels.filter(
      (d) =>
        d.stake_xp > 0 &&
        (d.status === 'completed' || d.status === 'pending_opponent') &&
        isSameUtcDay(d.created_at, nowMs)
    ).length;

    const subjectQuestionCounts: Record<string, number> = {};
    for (const subj of KUZGUN_SUBJECTS) {
      subjectQuestionCounts[subj.id] = Array.from(questionMap.values()).filter(
        (q) => q.active && q.subject === subj.id
      ).length;
    }

    return res.json({
      ok: true,
      settings: {
        enabled: settingsCache.enabled,
        allowManualSelection: settingsCache.allowManualSelection,
        allowWheelSelection: settingsCache.allowWheelSelection,
        allowedQuestionCounts: settingsCache.allowedQuestionCounts,
        allowedSecondsPerQuestion: settingsCache.allowedSecondsPerQuestion,
        allowedStakeOptions: settingsCache.allowedStakeOptions,
        allowCustomStake: settingsCache.allowCustomStake,
        maxStakeXp: settingsCache.maxStakeXp,
        repetitionPolicy: settingsCache.repetitionPolicy,
        repetitionCooldownDays: settingsCache.repetitionCooldownDays,
        dailyStakedDuelLimit: settingsCache.dailyStakedDuelLimit,
        dailySameOpponentStakedLimit: settingsCache.dailySameOpponentStakedLimit,
        inviteExpiryHours: settingsCache.inviteExpiryHours,
        activeSubjects: settingsCache.activeSubjects,
      },
      me: {
        id: auth.userId,
        coach_id: coachId || null,
        full_name: String(caller?.full_name || 'Öğrenci'),
        xp: spendableXp,
        spendable_xp: spendableXp,
        is_restricted: isRestricted,
        wins: myWins,
        losses: myLosses,
        ties: myTies,
        today_staked_used: todayStakedUsed,
      },
      peers,
      peersStatus,
      peersError,
      incomingInvites,
      outgoingPending,
      history,
      pendingInviteCount: incomingInvites.length,
      subjectQuestionCounts,
    });
  });

  app.post('/api/duels/start-session', async (req: Request, res: Response) => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    if (!settingsCache.enabled) {
      return res.status(403).json({
        ok: false,
        error: 'Kuzgun Arenası şu anda yönetici tarafından geçici olarak duraklatıldı.',
      });
    }
    if (settingsCache.restrictedUserIds.includes(auth.userId)) {
      return res.status(403).json({
        ok: false,
        error: 'Hesabınız Kuzgun Arenası düelloları için geçici olarak kısıtlanmıştır.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const opponentId = String(body.opponentId || '').trim();
    const selectionMode = String(body.selectionMode || 'manual').trim() as KuzgunSelectionMode;
    const requestedSubject = String(body.subject || '').trim() as KuzgunSubjectId;
    const questionCount = Number(body.questionCount) as KuzgunQuestionCount;
    const secondsPerQuestion = Number(body.secondsPerQuestion) as KuzgunSecondsPerQuestion;
    const rawStakeXp = body.stakeXp;

    if (!opponentId || opponentId === auth.userId) {
      return res.status(400).json({ ok: false, error: 'Geçerli bir sınıf arkadaşı seçmelisiniz.' });
    }
    if (selectionMode === 'manual' && !settingsCache.allowManualSelection) {
      return res.status(400).json({ ok: false, error: 'Manuel ders seçimi şu anda kapalıdır.' });
    }
    if (selectionMode === 'wheel' && !settingsCache.allowWheelSelection) {
      return res.status(400).json({ ok: false, error: 'Çark ile rastgele ders seçimi kapalıdır.' });
    }
    if (selectionMode !== 'manual' && selectionMode !== 'wheel') {
      return res.status(400).json({ ok: false, error: 'Geçersiz kategori seçim modu.' });
    }
    if (!settingsCache.allowedQuestionCounts.includes(questionCount)) {
      return res.status(400).json({
        ok: false,
        error: `Soru sayısı izin verilen seçeneklerden biri olmalıdır (${settingsCache.allowedQuestionCounts.join(', ')}).`,
      });
    }
    if (!settingsCache.allowedSecondsPerQuestion.includes(secondsPerQuestion)) {
      return res.status(400).json({
        ok: false,
        error: `Soru başına süre izin verilen seçeneklerden biri olmalıdır (${settingsCache.allowedSecondsPerQuestion.join(', ')} sn).`,
      });
    }

    // Strict same-coach verification derived exclusively from authenticated DB profile
    const challengerRes = await fetchProfileById(auth.userId, auth.token);
    if (!challengerRes.ok) {
      return res.status(502).json({
        ok: false,
        error: 'Profil doğrulaması sırasında bir sorun oluştu. Lütfen tekrar deneyin.',
      });
    }
    const challenger = challengerRes.profile;
    const challengerCoachId = String(challenger?.coach_id || '').trim();

    if (!challenger || !challengerCoachId) {
      return res.status(403).json({
        ok: false,
        error: 'Kuzgun Arenası yalnızca bir akademik koça bağlı öğrenci gruplarında aktiftir.',
      });
    }

    const peersRes = await fetchSameCoachPeers(challengerCoachId, auth.userId, auth.token);
    if (!peersRes.ok) {
      return res.status(502).json({
        ok: false,
        error: 'Sınıf arkadaşları doğrulanırken bir sorun oluştu. Lütfen tekrar deneyin.',
      });
    }
    const opponent = peersRes.peers.find((p) => p.id === opponentId);
    if (!opponent || !opponent.available) {
      return res.status(403).json({
        ok: false,
        error: 'Yalnızca aynı akademik koça bağlı aktif sınıf arkadaşlarınızla düello yapabilirsiniz.',
      });
    }
    if (settingsCache.restrictedUserIds.includes(opponent.id)) {
      return res.status(403).json({
        ok: false,
        error: 'Seçilen öğrenci şu anda Kuzgun Arenası düellolarına kapalı.',
      });
    }

    // Validate student-defined custom XP stake against authoritative profiles.xp (no arbitrary cap!)
    const challengerSpendable = resolveAuthoritativeSpendableXp(challenger);
    const stakeValidation = validateCustomStakeXp({
      rawStakeXp,
      challengerBalance: challengerSpendable,
      allowCustomStake: settingsCache.allowCustomStake,
      maxStakeXp: settingsCache.maxStakeXp,
      allowedStakeOptions: settingsCache.allowedStakeOptions,
    });
    if (!stakeValidation.ok) {
      return res.status(400).json({ ok: false, error: stakeValidation.error });
    }
    const stakeXp = stakeValidation.stakeXp;

    // Anti-farming daily caps
    const capCheck = evaluateAntiFarmingCaps({
      duels: Array.from(duelMap.values()),
      challengerId: auth.userId,
      opponentId: opponent.id,
      stakeXp,
      dailyStakedDuelLimit: settingsCache.dailyStakedDuelLimit,
      dailySameOpponentStakedLimit: settingsCache.dailySameOpponentStakedLimit,
    });
    if (!capCheck.allowed) {
      return res.status(429).json({ ok: false, error: capCheck.reason });
    }

    // Resolve subject & run Fair Per-Student Smart Question Rotation (Equal Familiarity)
    const activeSubjects = settingsCache.activeSubjects;
    if (activeSubjects.length === 0) {
      return res.status(400).json({ ok: false, error: 'Aktif ders kategorisi bulunamadı.' });
    }

    const allQuestions = Array.from(questionMap.values());
    const candidateSubjects: KuzgunSubjectId[] =
      selectionMode === 'wheel'
        ? cryptoShuffle(activeSubjects)
        : activeSubjects.includes(requestedSubject)
        ? [requestedSubject]
        : [];

    if (candidateSubjects.length === 0) {
      return res.status(400).json({ ok: false, error: 'Seçilen ders kategorisi aktif değil.' });
    }

    let finalSubject: KuzgunSubjectId = candidateSubjects[0];
    let drawn: KuzgunArenaQuestion[] = [];
    let fairPoolError: string | null = null;

    for (const subj of candidateSubjects) {
      const { challengerExposures, opponentExposures } = await loadPairExposureSummary(
        auth.userId,
        opponent.id,
        subj,
        auth.token
      );
      const selection = selectFairDuelQuestions({
        questions: allQuestions,
        subject: subj,
        questionCount,
        preferredTrack: challenger.exam_type || 'YKS',
        challengerExposures,
        opponentExposures,
        repetitionPolicy: settingsCache.repetitionPolicy,
        repetitionCooldownDays: settingsCache.repetitionCooldownDays,
      });
      if (selection.ok) {
        finalSubject = subj;
        drawn = selection.questions;
        fairPoolError = null;
        break;
      }
      fairPoolError = selection.error;
    }

    if (drawn.length < questionCount) {
      return res.status(409).json({
        ok: false,
        code: 'INSUFFICIENT_FAIR_POOL',
        error:
          fairPoolError ||
          'Bu ders için iki oyuncuya da adil olacak yeterli yeni soru bulunmuyor. Soru havuzu güncellendiğinde tekrar deneyebilirsin.',
      });
    }

    const draftId = `kdraft-${crypto.randomBytes(8).toString('hex')}`;
    const nowMs = Date.now();
    const draft: ChallengerDraftSession = {
      draftId,
      coachId: challengerCoachId,
      challengerId: auth.userId,
      challengerName: String(challenger.full_name || 'Öğrenci'),
      opponentId: opponent.id,
      opponentName: opponent.displayName,
      subject: finalSubject,
      selectionMode,
      questionCount,
      secondsPerQuestion,
      stakeXp,
      questionIds: drawn.map((q) => q.id),
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 45 * 60 * 1000,
    };
    draftMap.set(draftId, draft);

    return res.json({
      ok: true,
      draftId,
      subject: finalSubject,
      selectionMode,
      questionCount,
      secondsPerQuestion,
      stakeXp,
      opponentName: draft.opponentName,
      questions: drawn.map(toPlayableQuestion),
    });
  });

  app.post('/api/duels/complete-challenger', async (req: Request, res: Response) => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const draftId = String(body.draftId || '').trim();
    const totalTimeMs = Math.max(
      1000,
      Math.min(60 * 60 * 1000, Math.floor(Number(body.totalTimeMs || 0)))
    );

    const draft = draftMap.get(draftId);
    if (!draft || draft.challengerId !== auth.userId) {
      return res.status(404).json({
        ok: false,
        error: 'Düello oturumu bulunamadı veya süresi doldu.',
      });
    }
    draftMap.delete(draftId);

    const questions = draft.questionIds
      .map((id) => questionMap.get(id))
      .filter((q): q is KuzgunArenaQuestion => Boolean(q));
    if (questions.length !== draft.questionCount) {
      return res.status(400).json({ ok: false, error: 'Soru seti doğrulanamadı.' });
    }

    const scored = scoreSubmittedAnswers(questions, body.answers);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + settingsCache.inviteExpiryHours * 60 * 60 * 1000
    ).toISOString();

    const duel: KuzgunDuelRecord = {
      id: `duel-${crypto.randomUUID()}`,
      coach_id: draft.coachId,
      challenger_id: draft.challengerId,
      challenger_name: draft.challengerName,
      opponent_id: draft.opponentId,
      opponent_name: draft.opponentName,
      subject: draft.subject,
      selection_mode: draft.selectionMode,
      question_count: draft.questionCount,
      seconds_per_question: draft.secondsPerQuestion,
      stake_xp: draft.stakeXp,
      question_ids: draft.questionIds,
      status: 'pending_opponent',
      challenger_score: scored.score,
      challenger_time_ms: totalTimeMs,
      challenger_answers: scored.sanitizedAnswers,
      opponent_score: null,
      opponent_time_ms: null,
      opponent_answers: [],
      winner_id: null,
      is_tie: false,
      xp_settled: false,
      xp_delta_winner: 0,
      xp_delta_loser: 0,
      expires_at: expiresAt,
      created_at: now.toISOString(),
      completed_at: null,
      cancelled_by: null,
    };

    duelMap.set(duel.id, duel);
    const insertRes = await insertDuelRecord(duel, auth);
    if (!insertRes.ok) {
      duelMap.delete(duel.id);
      // Restore draft so challenger can retry saving their completed answers
      draftMap.set(draft.draftId, draft);
      return res.status(502).json({ ok: false, error: insertRes.error });
    }

    // Record Challenger's exposure ONLY after challenger actually played & saved the duel
    await recordStudentExposures(duel, duel.challenger_id, questions, scored.breakdown, auth);

    return res.json({
      ok: true,
      duel,
      score: scored.score,
      totalQuestions: draft.questionCount,
      totalTimeMs,
      breakdown: scored.breakdown,
    });
  });

  app.post('/api/duels/:id/accept', async (req: Request, res: Response) => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    if (!settingsCache.enabled) {
      return res.status(403).json({ ok: false, error: 'Kuzgun Arenası şu anda pasiftir.' });
    }
    if (settingsCache.restrictedUserIds.includes(auth.userId)) {
      return res.status(403).json({
        ok: false,
        error: 'Hesabınız Kuzgun Arenası için kısıtlanmıştır.',
      });
    }

    const duelId = String(req.params.id || '').trim();
    const duel = duelMap.get(duelId);
    if (!duel) {
      return res.status(404).json({ ok: false, error: 'Düello daveti bulunamadı.' });
    }
    if (duel.opponent_id !== auth.userId) {
      return res.status(403).json({ ok: false, error: 'Bu düello daveti size ait değil.' });
    }
    if (duel.status !== 'pending_opponent') {
      return res.status(409).json({
        ok: false,
        error: 'Bu düello daveti artık bekleme durumunda değil.',
      });
    }

    // Re-verify same-coach isolation & opponent's own spendable XP balance
    const opponentRes = await fetchProfileById(auth.userId, auth.token);
    if (!opponentRes.ok) {
      return res.status(502).json({
        ok: false,
        error: 'Profil doğrulaması sırasında bir sorun oluştu. Lütfen tekrar deneyin.',
      });
    }
    const opponent = opponentRes.profile;
    if (!opponent || String(opponent.coach_id || '').trim() !== duel.coach_id) {
      return res.status(403).json({
        ok: false,
        error: 'Aynı koç grubu doğrulaması başarısız oldu.',
      });
    }
    const opponentSpendable = resolveAuthoritativeSpendableXp(opponent);
    if (duel.stake_xp > 0 && opponentSpendable < duel.stake_xp) {
      return res.status(400).json({
        ok: false,
        error: `Harcanabilir XP bakiyen (${opponentSpendable} XP) bu ${duel.stake_xp} XP bahisli düello için yetersiz.`,
      });
    }

    const questions = duel.question_ids
      .map((id) => questionMap.get(id))
      .filter((q): q is KuzgunArenaQuestion => Boolean(q));
    if (questions.length !== duel.question_count) {
      return res.status(500).json({ ok: false, error: 'Düello soru seti yüklenemedi.' });
    }

    return res.json({
      ok: true,
      duel: {
        id: duel.id,
        challenger_name: duel.challenger_name,
        subject: duel.subject,
        question_count: duel.question_count,
        seconds_per_question: duel.seconds_per_question,
        stake_xp: duel.stake_xp,
      },
      questions: questions.map(toPlayableQuestion),
    });
  });

  app.post('/api/duels/:id/submit-opponent', async (req: Request, res: Response) => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    const duelId = String(req.params.id || '').trim();
    if (settlingDuelLock.has(duelId)) {
      return res.status(409).json({ ok: false, error: 'Düello sonucu zaten işleniyor.' });
    }
    settlingDuelLock.add(duelId);

    try {
      const duel = duelMap.get(duelId);
      if (!duel) {
        return res.status(404).json({ ok: false, error: 'Düello bulunamadı.' });
      }
      if (duel.opponent_id !== auth.userId) {
        return res.status(403).json({ ok: false, error: 'Bu düelloyu yalnızca davet edilen rakip tamamlayabilir.' });
      }
      if (duel.status !== 'pending_opponent' || duel.xp_settled) {
        return res.status(409).json({ ok: false, error: 'Bu düello zaten sonuçlandırılmış.' });
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const totalTimeMs = Math.max(
        1000,
        Math.min(60 * 60 * 1000, Math.floor(Number(body.totalTimeMs || 0)))
      );

      const questions = duel.question_ids
        .map((id) => questionMap.get(id))
        .filter((q): q is KuzgunArenaQuestion => Boolean(q));
      if (questions.length !== duel.question_count) {
        return res.status(400).json({ ok: false, error: 'Düello soruları doğrulanamadı.' });
      }

      const scored = scoreSubmittedAnswers(questions, body.answers);
      const outcome = resolveDuelOutcome({
        challengerId: duel.challenger_id,
        opponentId: duel.opponent_id,
        challengerScore: duel.challenger_score,
        challengerTimeMs: duel.challenger_time_ms,
        opponentScore: scored.score,
        opponentTimeMs: totalTimeMs,
        stakeXp: duel.stake_xp,
      });

      const completedAtIso = new Date().toISOString();
      const needsXpTransfer =
        !outcome.isTie && duel.stake_xp > 0 && Boolean(outcome.winnerId && outcome.loserId);

      // Keep snapshot to guarantee clean rollback on any DB / settlement failure
      const prevSnapshot: KuzgunDuelRecord = { ...duel };
      let updatedSpendableXp: number | null = null;

      // Path A (Preferred): Single-transaction RPC completing duel + settling both players' XP
      const atomicRes = await completeDuelViaAtomicRpc({
        duel,
        opponentScore: scored.score,
        opponentTimeMs: totalTimeMs,
        opponentAnswers: scored.sanitizedAnswers,
        winnerId: outcome.winnerId,
        loserId: outcome.loserId,
        isTie: outcome.isTie,
        xpDeltaWinner: outcome.xpDeltaWinner,
        xpDeltaLoser: outcome.xpDeltaLoser,
        bearerToken: auth.token,
      });

      if (atomicRes.status === 'error') {
        return res.status(502).json({ ok: false, error: atomicRes.error });
      }

      if (atomicRes.status === 'settled') {
        duel.opponent_score = scored.score;
        duel.opponent_time_ms = totalTimeMs;
        duel.opponent_answers = scored.sanitizedAnswers;
        duel.winner_id = outcome.winnerId;
        duel.is_tie = outcome.isTie;
        duel.xp_delta_winner = outcome.xpDeltaWinner;
        duel.xp_delta_loser = outcome.xpDeltaLoser;
        duel.status = 'completed';
        duel.completed_at = atomicRes.completedAt || completedAtIso;
        duel.xp_settled = true;
        if (outcome.winnerId === auth.userId && typeof atomicRes.winnerNewXp === 'number') {
          updatedSpendableXp = atomicRes.winnerNewXp;
        } else if (outcome.loserId === auth.userId && typeof atomicRes.loserNewXp === 'number') {
          updatedSpendableXp = atomicRes.loserNewXp;
        }
        await syncDuelsFallbackAnnouncement(auth).catch(() => {});
      } else {
        // Path B (Fallback when complete_duel_and_settle_xp_atomic is not yet installed):
        // 1) HTTP PATCH (SQL UPDATE) so FOR UPDATE RLS allows opponent_id = auth.uid()!
        const patchPayload = {
          status: 'completed',
          opponent_score: scored.score,
          opponent_time_ms: totalTimeMs,
          opponent_answers: scored.sanitizedAnswers,
          winner_id: outcome.winnerId,
          is_tie: outcome.isTie,
          xp_settled: !needsXpTransfer,
          xp_delta_winner: outcome.xpDeltaWinner,
          xp_delta_loser: outcome.xpDeltaLoser,
          completed_at: completedAtIso,
        };

        const patchRes = await updateDuelRecord(duel.id, patchPayload, auth);
        if (!patchRes.ok) {
          return res.status(502).json({ ok: false, error: patchRes.error });
        }

        // 2) Settle staked XP atomically via resolve_duel_xp_atomic & verify settled === true
        if (needsXpTransfer && outcome.winnerId && outcome.loserId) {
          const settleRes = await settleDuelXpAtomically({
            duel,
            winnerId: outcome.winnerId,
            loserId: outcome.loserId,
            stakeXp: duel.stake_xp,
            bearerToken: auth.token,
          });
          if (!settleRes.settled) {
            // Compensating rollback so duel never ends up completed with unsettled XP
            if (patchRes.viaTable) {
              await updateDuelRecord(
                duel.id,
                {
                  status: prevSnapshot.status,
                  opponent_score: prevSnapshot.opponent_score,
                  opponent_time_ms: prevSnapshot.opponent_time_ms,
                  opponent_answers: prevSnapshot.opponent_answers || [],
                  winner_id: prevSnapshot.winner_id,
                  is_tie: prevSnapshot.is_tie,
                  xp_settled: false,
                  xp_delta_winner: 0,
                  xp_delta_loser: 0,
                  completed_at: null,
                },
                auth
              ).catch(() => {});
            }
            return res.status(502).json({
              ok: false,
              error:
                settleRes.error ||
                'XP ödülü aktarılamadığı için düello tamamlanamadı. Lütfen tekrar deneyin.',
            });
          }
          if (!settleRes.viaRpc && patchRes.viaTable) {
            await updateDuelRecord(duel.id, { xp_settled: true }, auth).catch(() => {});
          }
        }

        duel.opponent_score = scored.score;
        duel.opponent_time_ms = totalTimeMs;
        duel.opponent_answers = scored.sanitizedAnswers;
        duel.winner_id = outcome.winnerId;
        duel.is_tie = outcome.isTie;
        duel.xp_delta_winner = outcome.xpDeltaWinner;
        duel.xp_delta_loser = outcome.xpDeltaLoser;
        duel.status = 'completed';
        duel.completed_at = completedAtIso;
        duel.xp_settled = true;
      }

      // Record Opponent's exposure ONLY after opponent completed & settled the duel
      await recordStudentExposures(duel, duel.opponent_id, questions, scored.breakdown, auth);

      // Read authoritative post-settlement spendable XP for immediate UI sync
      if (updatedSpendableXp === null) {
        const refreshed = await fetchProfileById(auth.userId, auth.token);
        if (refreshed.ok && refreshed.profile) {
          updatedSpendableXp = resolveAuthoritativeSpendableXp(refreshed.profile);
        }
      }

      return res.json({
        ok: true,
        duel,
        opponentScore: scored.score,
        opponentTimeMs: totalTimeMs,
        outcome,
        breakdown: scored.breakdown,
        updatedSpendableXp,
      });
    } finally {
      settlingDuelLock.delete(duelId);
    }
  });

  app.post('/api/duels/:id/reject', async (req: Request, res: Response) => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    const duelId = String(req.params.id || '').trim();
    const duel = duelMap.get(duelId);
    if (!duel) {
      return res.status(404).json({ ok: false, error: 'Düello daveti bulunamadı.' });
    }
    if (duel.opponent_id !== auth.userId) {
      return res.status(403).json({ ok: false, error: 'Bu düello davetini yalnızca rakip reddedebilir.' });
    }
    if (duel.status !== 'pending_opponent') {
      return res.status(409).json({ ok: false, error: 'Bu düello artık reddedilemez.' });
    }

    const completedAtIso = new Date().toISOString();
    // CRITICAL: Zero XP change for BOTH challenger and opponent on rejection!
    // Uses HTTP PATCH (SQL UPDATE) so FOR UPDATE RLS allows opponent_id = auth.uid().
    const patchRes = await updateDuelRecord(
      duel.id,
      {
        status: 'rejected',
        winner_id: null,
        is_tie: false,
        xp_settled: false,
        xp_delta_winner: 0,
        xp_delta_loser: 0,
        completed_at: completedAtIso,
      },
      auth
    );
    if (!patchRes.ok) {
      return res.status(502).json({ ok: false, error: patchRes.error });
    }

    duel.status = 'rejected';
    duel.winner_id = null;
    duel.is_tie = false;
    duel.xp_settled = false;
    duel.xp_delta_winner = 0;
    duel.xp_delta_loser = 0;
    duel.completed_at = completedAtIso;

    return res.json({
      ok: true,
      duel,
      message: 'Düello daveti reddedildi. Her iki oyuncu için de 0 XP değişikliği uygulandı.',
    });
  });

  // ============================================================================
  // SUPER ADMIN KUZGUN ARENASI MANAGEMENT ENDPOINTS (mahfaza.co@gmail.com)
  // ============================================================================

  app.get('/api/admin/kuzgun-arena', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    expireStalePendingDuels();

    const duels = Array.from(duelMap.values()).sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
    );
    const questions = Array.from(questionMap.values());

    let completedCount = 0;
    let pendingCount = 0;
    let rejectedOrExpiredCount = 0;
    let totalXpVolume = 0;

    for (const d of duels) {
      if (d.status === 'completed') {
        completedCount++;
        if (!d.is_tie && d.stake_xp > 0) {
          totalXpVolume += d.stake_xp;
        }
      } else if (d.status === 'pending_opponent') {
        pendingCount++;
      } else if (d.status === 'rejected' || d.status === 'expired' || d.status === 'cancelled') {
        rejectedOrExpiredCount++;
      }
    }

    return res.json({
      ok: true,
      settings: settingsCache,
      questions,
      duels,
      kpis: {
        totalDuels: duels.length,
        completedCount,
        pendingCount,
        rejectedOrExpiredCount,
        totalXpVolume,
        totalQuestions: questions.length,
        activeQuestions: questions.filter((q) => q.active).length,
      },
    });
  });

  app.put('/api/admin/kuzgun-arena/settings', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const incoming = (body.settings || body) as Partial<KuzgunArenaSettings>;

    settingsCache = normalizeKuzgunArenaSettings({
      ...settingsCache,
      ...incoming,
      updatedAt: new Date().toISOString(),
      updatedBy: auth.email,
    });

    await persistSettingsBestEffort(auth);
    return res.json({ ok: true, settings: settingsCache });
  });

  app.post('/api/admin/kuzgun-arena/questions', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const validated = validateKuzgunQuestionInput(
      body,
      `kq-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
    );
    if (!validated.ok) {
      return res.status(400).json({ ok: false, error: validated.error });
    }

    const saved: KuzgunArenaQuestion = {
      ...validated.question,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: auth.email,
    };
    questionMap.set(saved.id, saved);
    await persistQuestionsBestEffort([saved], auth);

    return res.json({ ok: true, question: saved });
  });

  app.put('/api/admin/kuzgun-arena/questions/:id', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    const id = String(req.params.id || '').trim();
    const existing = questionMap.get(id);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Soru bulunamadı.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const merged = { ...existing, ...body, id };
    const validated = validateKuzgunQuestionInput(merged, id);
    if (!validated.ok) {
      return res.status(400).json({ ok: false, error: validated.error });
    }

    const updated: KuzgunArenaQuestion = {
      ...validated.question,
      created_at: existing.created_at,
      updated_at: new Date().toISOString(),
      created_by: existing.created_by || auth.email,
    };
    questionMap.set(id, updated);
    await persistQuestionsBestEffort([updated], auth);

    return res.json({ ok: true, question: updated });
  });

  app.post('/api/admin/kuzgun-arena/questions/bulk', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;

    const enforceOriginalSource = body.enforceOriginalSource === true;
    const existingTexts = new Set(Array.from(questionMap.values()).map((q) => q.question_text));

    let validQuestions: KuzgunArenaQuestion[] = [];
    let errors: Array<{ row: number; reason: string }> = [];
    let duplicateCount = 0;

    if (Array.isArray(body.approvedCandidates)) {
      const seenNorm = new Set(Array.from(existingTexts).map((t) => t.trim().toLowerCase()));
      (body.approvedCandidates as Array<Record<string, unknown>>).forEach((item, idx) => {
        const payload = enforceOriginalSource
          ? { ...item, source_type: 'MAHAFAZA_ORIGINAL', active: true }
          : item;
        const validated = validateKuzgunQuestionInput(
          payload,
          `kq-ai-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`
        );
        if (!validated.ok) {
          errors.push({ row: idx + 1, reason: validated.error });
          return;
        }
        const key = validated.question.question_text.trim().toLowerCase();
        if (seenNorm.has(key)) {
          duplicateCount++;
          return;
        }
        seenNorm.add(key);
        validQuestions.push(
          enforceOriginalSource
            ? { ...validated.question, source_type: 'MAHAFAZA_ORIGINAL', active: true }
            : validated.question
        );
      });
    } else {
      const rawText = typeof body.rawText === 'string' ? body.rawText : '';
      const parsed = parseBulkQuestionsText(rawText, existingTexts);
      validQuestions = parsed.validQuestions;
      errors = parsed.errors;
      duplicateCount = parsed.duplicateCount;
    }

    if (validQuestions.length === 0) {
      return res.status(400).json({
        ok: false,
        error: errors[0]?.reason || 'İçe aktarılabilecek geçerli yeni soru bulunamadı.',
        errors,
        duplicateCount,
      });
    }

    const nowIso = new Date().toISOString();
    const inserted: KuzgunArenaQuestion[] = validQuestions.map((q, idx) => ({
      ...q,
      id: `kq-${enforceOriginalSource ? 'ai' : 'bulk'}-${Date.now()}-${idx}-${crypto
        .randomBytes(2)
        .toString('hex')}`,
      created_at: nowIso,
      updated_at: nowIso,
      created_by: auth.email,
    }));

    for (const q of inserted) {
      questionMap.set(q.id, q);
    }
    await persistQuestionsBestEffort(inserted, auth);

    return res.json({
      ok: true,
      importedCount: inserted.length,
      duplicateCount,
      errors,
      questions: inserted,
    });
  });

  // ============================================================================
  // SUPER ADMIN ONE-CLICK GEMINI AI QUESTION GENERATOR (PREVIEW-ONLY — NO AUTO-INSERT)
  // ============================================================================
  app.post('/api/admin/kuzgun/generate-questions', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const examTrack = String(body.examTrack || 'YKS').trim().toUpperCase() as KuzgunExamTrack;
    const subject = String(body.subject || '').trim() as KuzgunSubjectId;
    const topic = String(body.topic || '').trim().slice(0, 200);
    const rawDifficulty = String(body.difficulty || 'Orta').trim();
    const difficulty = (rawDifficulty.charAt(0).toUpperCase() +
      rawDifficulty.slice(1).toLowerCase()) as KuzgunDifficulty;
    const count = Number(body.count);

    const validTracks: KuzgunExamTrack[] = ['YKS', 'LGS', 'KPSS', 'GENEL'];
    const validDiffs: KuzgunDifficulty[] = ['Kolay', 'Orta', 'Zor'];
    const validCounts = [10, 20, 30];
    const validSubjectIds = new Set<KuzgunSubjectId>(KUZGUN_SUBJECTS.map((s) => s.id));

    if (!validTracks.includes(examTrack)) {
      return res.status(400).json({ ok: false, error: 'Geçersiz sınav türü seçimi.' });
    }
    if (!validSubjectIds.has(subject)) {
      return res.status(400).json({ ok: false, error: 'Geçersiz ders kategorisi.' });
    }
    if (!validDiffs.includes(difficulty)) {
      return res.status(400).json({ ok: false, error: 'Geçersiz zorluk seviyesi.' });
    }
    if (!validCounts.includes(count)) {
      return res.status(400).json({
        ok: false,
        error: 'Üretilecek soru adedi 10, 20 veya 30 olmalıdır.',
      });
    }

    let rawAiText: string;
    try {
      rawAiText = await callGeminiQuestionGenerator({
        examTrack,
        subject,
        topic,
        difficulty,
        count,
      });
    } catch (err) {
      const statusCode = (err as Error & { statusCode?: number }).statusCode || 502;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Gemini AI soru üretimi sırasında bir hata oluştu.';
      return res.status(statusCode).json({ ok: false, error: message });
    }

    const validated = validateAndCheckAiGeneratedQuestions(
      rawAiText,
      { examTrack, subject, difficulty },
      Array.from(questionMap.values())
    );
    if (!validated.ok) {
      return res.status(422).json({ ok: false, error: validated.error });
    }

    // CRITICAL: Preview-only! NEVER auto-insert into questionMap or database here.
    return res.json({
      ok: true,
      examTrack,
      subject,
      difficulty,
      requestedCount: count,
      candidates: validated.candidates,
      rejectedCount: validated.rejectedCount,
      rejectionReasons: validated.rejectionReasons,
    });
  });

  app.post('/api/admin/kuzgun-arena/duels/:id/cancel', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    const duelId = String(req.params.id || '').trim();
    const duel = duelMap.get(duelId);
    if (!duel) {
      return res.status(404).json({ ok: false, error: 'Düello bulunamadı.' });
    }
    if (duel.status === 'completed') {
      return res.status(409).json({
        ok: false,
        error: 'Tamamlanmış bir düello iptal edilemez.',
      });
    }

    const completedAtIso = new Date().toISOString();
    const patchRes = await updateDuelRecord(
      duel.id,
      {
        status: 'cancelled',
        winner_id: null,
        is_tie: false,
        xp_settled: false,
        xp_delta_winner: 0,
        xp_delta_loser: 0,
        completed_at: completedAtIso,
        cancelled_by: auth.email,
      },
      auth
    );
    if (!patchRes.ok) {
      return res.status(502).json({ ok: false, error: patchRes.error });
    }

    duel.status = 'cancelled';
    duel.winner_id = null;
    duel.is_tie = false;
    duel.xp_settled = false;
    duel.xp_delta_winner = 0;
    duel.xp_delta_loser = 0;
    duel.completed_at = completedAtIso;
    duel.cancelled_by = auth.email;

    return res.json({ ok: true, duel });
  });

  app.post('/api/admin/kuzgun-arena/users/:userId/restrict', async (req: Request, res: Response) => {
    const auth = await requireSuperAdmin(req, res);
    if (!auth) return;

    await hydrateFromSupabase(auth.token);
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) {
      return res.status(400).json({ ok: false, error: 'Geçersiz kullanıcı kimliği.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const restrict =
      typeof body.restricted === 'boolean'
        ? body.restricted
        : !settingsCache.restrictedUserIds.includes(targetUserId);

    const nextSet = new Set(settingsCache.restrictedUserIds);
    if (restrict) nextSet.add(targetUserId);
    else nextSet.delete(targetUserId);

    settingsCache = normalizeKuzgunArenaSettings({
      ...settingsCache,
      restrictedUserIds: Array.from(nextSet),
      updatedAt: new Date().toISOString(),
      updatedBy: auth.email,
    });

    await persistSettingsBestEffort(auth);
    return res.json({ ok: true, restricted: restrict, settings: settingsCache });
  });
}
