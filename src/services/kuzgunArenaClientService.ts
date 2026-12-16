import { supabase } from '../lib/supabase';
import type { StudentProfile } from '../types';
import {
  DEFAULT_KUZGUN_ARENA_SETTINGS,
  INSUFFICIENT_FAIR_POOL_MESSAGE,
  KUZGUN_SUBJECTS,
  KuzgunArenaQuestion,
  KuzgunArenaSettings,
  KuzgunDuelRecord,
  KuzgunPeerSummary,
  KuzgunPlayableQuestion,
  KuzgunQuestionCount,
  KuzgunRepetitionPolicy,
  KuzgunSecondsPerQuestion,
  KuzgunSelectionMode,
  KuzgunSubjectId,
  normalizeKuzgunArenaSettings,
  resolveDuelOutcome,
} from '../config/kuzgunArenaConfig';
import { DEFAULT_KUZGUN_QUESTION_BANK } from '../config/kuzgunArenaQuestionBank';

export interface KuzgunLobbyPayload {
  ok: boolean;
  error?: string;
  settings: {
    enabled: boolean;
    allowManualSelection: boolean;
    allowWheelSelection: boolean;
    allowedQuestionCounts: KuzgunQuestionCount[];
    allowedSecondsPerQuestion: KuzgunSecondsPerQuestion[];
    allowedStakeOptions: number[];
    allowCustomStake?: boolean;
    maxStakeXp: number | null;
    repetitionPolicy?: KuzgunRepetitionPolicy;
    repetitionCooldownDays?: number;
    dailyStakedDuelLimit: number;
    dailySameOpponentStakedLimit: number;
    inviteExpiryHours: number;
    activeSubjects: KuzgunSubjectId[];
  };
  me: {
    id: string;
    coach_id: string | null;
    full_name: string;
    xp: number;
    spendable_xp: number;
    is_restricted: boolean;
    wins: number;
    losses: number;
    ties: number;
    today_staked_used: number;
  };
  peers: KuzgunPeerSummary[];
  peersStatus?: 'no_coach' | 'ok' | 'error';
  peersError?: string | null;
  incomingInvites: KuzgunDuelRecord[];
  outgoingPending: KuzgunDuelRecord[];
  history: KuzgunDuelRecord[];
  pendingInviteCount: number;
  subjectQuestionCounts: Record<string, number>;
}

export interface KuzgunBreakdownItem {
  questionId: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  shortExplanation: string;
}

export interface KuzgunStartSessionResult {
  ok: boolean;
  error?: string;
  draftId?: string;
  subject?: KuzgunSubjectId;
  selectionMode?: KuzgunSelectionMode;
  questionCount?: KuzgunQuestionCount;
  secondsPerQuestion?: KuzgunSecondsPerQuestion;
  stakeXp?: number;
  opponentName?: string;
  questions?: KuzgunPlayableQuestion[];
}

export interface KuzgunCompleteChallengerResult {
  ok: boolean;
  error?: string;
  duel?: KuzgunDuelRecord;
  score?: number;
  totalQuestions?: number;
  totalTimeMs?: number;
  breakdown?: KuzgunBreakdownItem[];
}

export interface KuzgunAcceptInviteResult {
  ok: boolean;
  error?: string;
  duel?: {
    id: string;
    challenger_name: string;
    subject: KuzgunSubjectId;
    question_count: KuzgunQuestionCount;
    seconds_per_question: KuzgunSecondsPerQuestion;
    stake_xp: number;
  };
  questions?: KuzgunPlayableQuestion[];
}

export interface KuzgunSubmitOpponentResult {
  ok: boolean;
  error?: string;
  duel?: KuzgunDuelRecord;
  opponentScore?: number;
  opponentTimeMs?: number;
  breakdown?: KuzgunBreakdownItem[];
  updatedSpendableXp?: number | null;
}

export interface KuzgunRejectInviteResult {
  ok: boolean;
  error?: string;
  duel?: KuzgunDuelRecord;
  message?: string;
}

interface LocalChallengerDraft {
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
  inviteExpiryHours: number;
}

export interface KuzgunClientDeps {
  fetchFn?: typeof fetch;
  supabaseClient?: typeof supabase;
}

const QUESTION_MAP = new Map<string, KuzgunArenaQuestion>(
  DEFAULT_KUZGUN_QUESTION_BANK.map((q) => [q.id, q])
);
const localDraftMap = new Map<string, LocalChallengerDraft>();

/**
 * Detects static hosting (Netlify / CDN) responses where Express `/api/duels/*` is absent:
 * HTTP 404, HTTP 405, or non-JSON payloads (such as SPA `index.html` returned with 200 text/html).
 */
export function isExpressApiUnavailableResponse(
  resp: Pick<Response, 'status' | 'headers'> | null | undefined
): boolean {
  if (!resp) return true;
  if (resp.status === 404 || resp.status === 405) return true;
  const contentType = String(resp.headers?.get?.('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) return true;
  return false;
}

function browserCryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    let rand = Math.random();
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      rand = buf[0] / 4294967296;
    }
    const j = Math.floor(rand * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function generateUuidFallback(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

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

function isSameUtcDay(isoA: string, nowMs: number): boolean {
  const a = new Date(isoA);
  const b = new Date(nowMs);
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

function normalizeSettingsRow(r: Record<string, unknown> | null | undefined): KuzgunArenaSettings {
  if (!r) return normalizeKuzgunArenaSettings(DEFAULT_KUZGUN_ARENA_SETTINGS);
  return normalizeKuzgunArenaSettings({
    enabled: typeof r.enabled === 'boolean' ? r.enabled : undefined,
    allowManualSelection:
      typeof r.allow_manual_selection === 'boolean' ? r.allow_manual_selection : undefined,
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
      typeof r.repetition_cooldown_days === 'number' ? r.repetition_cooldown_days : undefined,
    dailyStakedDuelLimit:
      typeof r.daily_staked_duel_limit === 'number' ? r.daily_staked_duel_limit : undefined,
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

function buildSubjectQuestionCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const subj of KUZGUN_SUBJECTS) {
    counts[subj.id] = DEFAULT_KUZGUN_QUESTION_BANK.filter(
      (q) => q.active && q.subject === subj.id
    ).length;
  }
  return counts;
}

function scoreClientAnswers(
  questions: KuzgunArenaQuestion[],
  answers: number[]
): { score: number; sanitizedAnswers: number[]; breakdown: KuzgunBreakdownItem[] } {
  let score = 0;
  const sanitizedAnswers: number[] = [];
  const breakdown: KuzgunBreakdownItem[] = [];
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    const rawAns = Number(answers[i]);
    const selectedIndex =
      Number.isInteger(rawAns) && rawAns >= 0 && rawAns < q.options.length ? rawAns : -1;
    sanitizedAnswers.push(selectedIndex);
    const isCorrect = selectedIndex === q.correct_index;
    if (isCorrect) score += 1;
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

function selectFairQuestionsClient(params: {
  subject: KuzgunSubjectId;
  questionCount: KuzgunQuestionCount;
  preferredTrack?: string;
  challengerExposures: Map<string, number>;
  opponentExposures: Map<string, number>;
  repetitionPolicy: KuzgunRepetitionPolicy;
  repetitionCooldownDays: number;
  nowMs?: number;
}): { ok: true; questions: KuzgunArenaQuestion[] } | { ok: false; error: string } {
  const nowMs = params.nowMs ?? Date.now();
  const cooldownDays = Math.max(1, Math.min(365, Math.floor(params.repetitionCooldownDays || 30)));
  const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
  const normTrack = String(params.preferredTrack || '').trim().toUpperCase();

  const activeInSubject = DEFAULT_KUZGUN_QUESTION_BANK.filter(
    (q) => q.active && q.subject === params.subject
  );

  const unseenByBoth: KuzgunArenaQuestion[] = [];
  const seenByBothEligible: KuzgunArenaQuestion[] = [];

  for (const q of activeInSubject) {
    const aLastMs = params.challengerExposures.get(q.id);
    const bLastMs = params.opponentExposures.get(q.id);
    const aSeen = typeof aLastMs === 'number' && Number.isFinite(aLastMs);
    const bSeen = typeof bLastMs === 'number' && Number.isFinite(bLastMs);

    if (!aSeen && !bSeen) {
      unseenByBoth.push(q);
    } else if (aSeen !== bSeen) {
      // Strictly exclude asymmetric exposure (seen by one student only)
      continue;
    } else if (aSeen && bSeen) {
      const bothPastCooldown =
        nowMs - (aLastMs as number) >= cooldownMs && nowMs - (bLastMs as number) >= cooldownMs;
      if (params.repetitionPolicy === 'ALLOW_REPEAT_AFTER_DAYS' && bothPastCooldown) {
        seenByBothEligible.push(q);
      }
    }
  }

  const orderByTrack = (pool: KuzgunArenaQuestion[]) => {
    const preferred = browserCryptoShuffle(
      pool.filter((q) => q.exam_track === normTrack || q.exam_track === 'GENEL')
    );
    const others = browserCryptoShuffle(
      pool.filter((q) => q.exam_track !== normTrack && q.exam_track !== 'GENEL')
    );
    return [...preferred, ...others];
  };

  const p1 = orderByTrack(unseenByBoth);
  if (p1.length >= params.questionCount) {
    return { ok: true, questions: p1.slice(0, params.questionCount) };
  }

  const remaining = params.questionCount - p1.length;
  const p2 = orderByTrack(seenByBothEligible);
  if (p2.length >= remaining) {
    return { ok: true, questions: [...p1, ...p2.slice(0, remaining)] };
  }

  return { ok: false, error: INSUFFICIENT_FAIR_POOL_MESSAGE };
}

async function resolveAuthenticatedUserId(sb: typeof supabase): Promise<string | null> {
  try {
    const { data } = await sb.auth.getSession();
    if (data?.session?.user?.id) return data.session.user.id;
  } catch {
    // fallback to getUser
  }
  try {
    const { data } = await sb.auth.getUser();
    return data?.user?.id || null;
  } catch {
    return null;
  }
}

function isRpcMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

/**
 * Loads Kuzgun Arena lobby: tries Express `/api/duels/lobby` first, and transparently falls back
 * to authenticated RLS-protected Supabase RPC (`get_same_coach_duel_peers`) + direct table reads
 * when Express API is unavailable (e.g. static Netlify deployment returning 404 or HTML).
 */
export async function fetchKuzgunLobbyWithFallback(
  params: {
    token: string;
    fallbackStudent?: Pick<StudentProfile, 'id' | 'coach_id' | 'full_name' | 'xp'>;
  },
  deps: KuzgunClientDeps = {}
): Promise<
  | { ok: true; data: KuzgunLobbyPayload; source: 'express' | 'supabase_fallback' }
  | { ok: false; error: string }
> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  // 1) Try Express API first
  try {
    const resp = await fetchFn('/api/duels/lobby', {
      headers: { Authorization: `Bearer ${params.token}` },
    });
    if (!isExpressApiUnavailableResponse(resp)) {
      const json = (await resp.json().catch(() => null)) as KuzgunLobbyPayload | null;
      if (resp.ok && json?.ok) {
        return { ok: true, data: json, source: 'express' };
      }
      console.error('[KuzgunArena] Express /api/duels/lobby failed:', {
        status: resp.status,
        error: json?.error || 'unknown',
      });
      return {
        ok: false,
        error:
          json?.error ||
          'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
      };
    }
  } catch (expressErr) {
    console.warn(
      '[KuzgunArena] /api/duels/lobby unreachable; falling back to direct Supabase RPC.',
      expressErr
    );
  }

  // 2) Direct authenticated Supabase RPC + strict RLS fallback
  try {
    const userId = (await resolveAuthenticatedUserId(sb)) || params.fallbackStudent?.id || null;
    if (!userId) {
      console.error('[KuzgunArena] Supabase fallback failed: missing authenticated user id');
      return {
        ok: false,
        error: 'Oturum doğrulanamadı. Lütfen yeniden giriş yapın.',
      };
    }

    const [profileRes, settingsRes, peersRes, duelsRes] = await Promise.all([
      sb
        .from('profiles')
        .select('id, full_name, coach_id, xp, earned_xp_total, exam_type, avatar_url, league, is_suspended')
        .eq('id', userId)
        .maybeSingle(),
      sb.from('kuzgun_arena_settings').select('*').eq('id', 1).maybeSingle(),
      sb.rpc('get_same_coach_duel_peers'),
      sb
        .from('student_duels')
        .select('*')
        .or(`challenger_id.eq.${userId},opponent_id.eq.${userId}`)
        .order('created_at', { ascending: false })
        .limit(150),
    ]);

    if (profileRes.error) {
      console.error('[KuzgunArena] Supabase profiles query failed:', {
        code: profileRes.error.code,
        message: profileRes.error.message,
      });
    }
    if (settingsRes.error) {
      console.warn('[KuzgunArena] Supabase settings query fell back to defaults:', {
        code: settingsRes.error.code,
        message: settingsRes.error.message,
      });
    }
    if (duelsRes.error) {
      console.error('[KuzgunArena] Supabase student_duels query failed:', {
        code: duelsRes.error.code,
        message: duelsRes.error.message,
      });
    }

    const profileRow = (profileRes.data as Record<string, unknown> | null) || null;
    if (!profileRow && !params.fallbackStudent) {
      return {
        ok: false,
        error: 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
      };
    }

    const settings = normalizeSettingsRow(
      (settingsRes.data as Record<string, unknown> | null) || null
    );
    const coachId = String(
      profileRow?.coach_id ?? params.fallbackStudent?.coach_id ?? ''
    ).trim();
    const rawXp = Number(profileRow?.xp ?? params.fallbackStudent?.xp ?? 0);
    const spendableXp = Number.isFinite(rawXp) ? Math.max(0, Math.floor(rawXp)) : 0;
    const isRestricted = settings.restrictedUserIds.includes(userId);

    const nowMs = Date.now();
    const rawDuels = Array.isArray(duelsRes.data)
      ? (duelsRes.data as unknown as KuzgunDuelRecord[])
      : [];
    const myDuels: KuzgunDuelRecord[] = rawDuels
      .filter(
        (d) =>
          (d.challenger_id === userId || d.opponent_id === userId) &&
          (!coachId || d.coach_id === coachId)
      )
      .map((d) => {
        if (d.status === 'pending_opponent' && d.expires_at && Date.parse(d.expires_at) <= nowMs) {
          return { ...d, status: 'expired' as const };
        }
        return d;
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    const incomingInvites = myDuels.filter(
      (d) => d.opponent_id === userId && d.status === 'pending_opponent'
    );
    const outgoingPending = myDuels.filter(
      (d) => d.challenger_id === userId && d.status === 'pending_opponent'
    );
    const history = myDuels.filter((d) => d.status !== 'pending_opponent').slice(0, 40);

    let peers: KuzgunPeerSummary[] = [];
    let peersStatus: 'no_coach' | 'ok' | 'error' = coachId ? 'ok' : 'no_coach';
    let peersError: string | null = null;

    if (coachId) {
      if (peersRes.error) {
        console.error('[KuzgunArena] Supabase RPC get_same_coach_duel_peers failed:', {
          code: peersRes.error.code,
          message: peersRes.error.message,
          details: peersRes.error.details,
        });
        peersStatus = 'error';
        peersError =
          'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.';
      } else {
        const rpcRows = Array.isArray(peersRes.data)
          ? (peersRes.data as Array<Record<string, unknown>>)
          : [];
        peersStatus = 'ok';
        peers = rpcRows
          .filter((row) => String(row.id || '') !== userId)
          .map((row) => {
            const peerId = String(row.id || '');
            let wins = 0;
            let losses = 0;
            let ties = 0;
            for (const d of myDuels) {
              if (d.status !== 'completed') continue;
              if (d.challenger_id !== peerId && d.opponent_id !== peerId) continue;
              if (d.is_tie) ties += 1;
              else if (d.winner_id === peerId) wins += 1;
              else losses += 1;
            }
            const restricted = settings.restrictedUserIds.includes(peerId);
            const displayName = String(row.display_name || 'Öğrenci').trim() || 'Öğrenci';
            const rawExam = String(row.exam_type || 'YKS').toUpperCase();
            const examType: 'YKS' | 'LGS' | 'KPSS' =
              rawExam === 'LGS' || rawExam === 'KPSS' ? rawExam : 'YKS';
            const avatarUrl =
              typeof row.avatar_url === 'string' && row.avatar_url.trim()
                ? row.avatar_url.trim()
                : undefined;
            const league = String(row.league || 'Bronz').trim() || 'Bronz';
            const level = Math.max(1, Math.floor(Number(row.level || 1)));
            const available = row.available !== false && !restricted;
            return {
              id: peerId,
              displayName,
              full_name: displayName,
              exam_type: examType,
              avatar: avatarUrl,
              avatar_url: avatarUrl,
              level,
              league,
              league_name: league,
              wins,
              losses,
              ties,
              available,
              is_restricted: restricted,
            };
          });
      }
    }

    let myWins = 0;
    let myLosses = 0;
    let myTies = 0;
    for (const d of myDuels) {
      if (d.status !== 'completed') continue;
      if (d.is_tie) myTies += 1;
      else if (d.winner_id === userId) myWins += 1;
      else myLosses += 1;
    }

    const todayStakedUsed = myDuels.filter(
      (d) =>
        d.stake_xp > 0 &&
        (d.status === 'completed' || d.status === 'pending_opponent') &&
        isSameUtcDay(d.created_at, nowMs)
    ).length;

    return {
      ok: true,
      source: 'supabase_fallback',
      data: {
        ok: true,
        settings: {
          enabled: settings.enabled,
          allowManualSelection: settings.allowManualSelection,
          allowWheelSelection: settings.allowWheelSelection,
          allowedQuestionCounts: settings.allowedQuestionCounts,
          allowedSecondsPerQuestion: settings.allowedSecondsPerQuestion,
          allowedStakeOptions: settings.allowedStakeOptions,
          allowCustomStake: settings.allowCustomStake,
          maxStakeXp: settings.maxStakeXp,
          repetitionPolicy: settings.repetitionPolicy,
          repetitionCooldownDays: settings.repetitionCooldownDays,
          dailyStakedDuelLimit: settings.dailyStakedDuelLimit,
          dailySameOpponentStakedLimit: settings.dailySameOpponentStakedLimit,
          inviteExpiryHours: settings.inviteExpiryHours,
          activeSubjects: settings.activeSubjects,
        },
        me: {
          id: userId,
          coach_id: coachId || null,
          full_name: String(
            profileRow?.full_name || params.fallbackStudent?.full_name || 'Öğrenci'
          ),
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
        subjectQuestionCounts: buildSubjectQuestionCounts(),
      },
    };
  } catch (sbErr) {
    console.error('[KuzgunArena] Direct Supabase lobby fallback threw:', sbErr);
    return {
      ok: false,
      error: 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.',
    };
  }
}

/**
 * Lightweight pending duel invite count fetch for Sidebar badge polling (works on Netlify static too).
 */
export async function fetchPendingDuelInviteCountWithFallback(
  token: string,
  deps: KuzgunClientDeps = {}
): Promise<number | null> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  try {
    const resp = await fetchFn('/api/duels/lobby', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!isExpressApiUnavailableResponse(resp)) {
      const json = (await resp.json().catch(() => null)) as { ok?: boolean; pendingInviteCount?: number } | null;
      if (resp.ok && json?.ok) {
        return Number(json.pendingInviteCount || 0);
      }
      return null;
    }
  } catch {
    // Fall through to Supabase direct query
  }

  try {
    const userId = await resolveAuthenticatedUserId(sb);
    if (!userId) return null;
    const { data, error } = await sb
      .from('student_duels')
      .select('id, expires_at')
      .eq('opponent_id', userId)
      .eq('status', 'pending_opponent');
    if (error || !Array.isArray(data)) return null;
    const nowMs = Date.now();
    return data.filter((row) => !row.expires_at || Date.parse(String(row.expires_at)) > nowMs).length;
  } catch {
    return null;
  }
}

/**
 * Starts a challenger duel session: uses Express `/api/duels/start-session` when available,
 * otherwise executes fair equal-familiarity selection via Supabase RPC + local draft.
 */
export async function startKuzgunDuelSessionWithFallback(
  params: {
    token: string;
    opponentId: string;
    selectionMode: KuzgunSelectionMode;
    subject: KuzgunSubjectId;
    questionCount: KuzgunQuestionCount;
    secondsPerQuestion: KuzgunSecondsPerQuestion;
    stakeXp: number;
    lobby: KuzgunLobbyPayload;
  },
  deps: KuzgunClientDeps = {}
): Promise<KuzgunStartSessionResult> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  try {
    const resp = await fetchFn('/api/duels/start-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        opponentId: params.opponentId,
        selectionMode: params.selectionMode,
        subject: params.subject,
        questionCount: params.questionCount,
        secondsPerQuestion: params.secondsPerQuestion,
        stakeXp: params.stakeXp,
      }),
    });
    if (!isExpressApiUnavailableResponse(resp)) {
      const json = (await resp.json().catch(() => null)) as KuzgunStartSessionResult | null;
      if (resp.ok && json?.ok) return json;
      return { ok: false, error: json?.error || 'Düello başlatılamadı.' };
    }
  } catch (err) {
    console.warn('[KuzgunArena] /api/duels/start-session unreachable; using Supabase fallback.', err);
  }

  // Direct Supabase fallback
  try {
    const { lobby } = params;
    if (!lobby.settings.enabled) {
      return {
        ok: false,
        error: 'Kuzgun Arenası şu anda yönetici tarafından geçici olarak duraklatıldı.',
      };
    }
    if (lobby.me.is_restricted) {
      return {
        ok: false,
        error: 'Hesabınız Kuzgun Arenası düelloları için geçici olarak kısıtlanmıştır.',
      };
    }
    if (!lobby.me.coach_id) {
      return { ok: false, error: 'Düello başlatmak için bir koç grubuna bağlı olmalısınız.' };
    }
    const opponent = lobby.peers.find((p) => p.id === params.opponentId);
    if (!opponent || !opponent.available) {
      return { ok: false, error: 'Seçilen sınıf arkadaşı şu anda düello için uygun değil.' };
    }
    if (params.stakeXp < 0 || !Number.isInteger(params.stakeXp)) {
      return { ok: false, error: 'XP bahsi 0 veya pozitif bir tam sayı olmalıdır.' };
    }
    if (lobby.settings.maxStakeXp !== null && params.stakeXp > lobby.settings.maxStakeXp) {
      return {
        ok: false,
        error: `Yönetici üst sınırı: en fazla ${lobby.settings.maxStakeXp} XP bahis yapılabilir.`,
      };
    }
    if (params.stakeXp > lobby.me.spendable_xp) {
      return {
        ok: false,
        error: `Harcanabilir bakiyen (${lobby.me.spendable_xp} XP) bu bahis için yetersiz.`,
      };
    }

    // Anti-farming daily limits check
    if (params.stakeXp > 0) {
      const nowMs = Date.now();
      const allMyDuels = [...lobby.incomingInvites, ...lobby.outgoingPending, ...lobby.history];
      const relevantToday = allMyDuels.filter(
        (d) =>
          d.stake_xp > 0 &&
          (d.status === 'completed' || d.status === 'pending_opponent') &&
          isSameUtcDay(d.created_at, nowMs)
      );
      if (relevantToday.length >= lobby.settings.dailyStakedDuelLimit) {
        return {
          ok: false,
          error: `Günlük XP ödüllü düello limitine (${lobby.settings.dailyStakedDuelLimit}/gün) ulaştın. Dostluk (0 XP) düellosu başlatabilirsin.`,
        };
      }
      const samePairToday = relevantToday.filter(
        (d) =>
          (d.challenger_id === lobby.me.id && d.opponent_id === opponent.id) ||
          (d.challenger_id === opponent.id && d.opponent_id === lobby.me.id)
      ).length;
      if (samePairToday >= lobby.settings.dailySameOpponentStakedLimit) {
        return {
          ok: false,
          error: `Aynı rakiple günlük XP ödüllü düello limitine (${lobby.settings.dailySameOpponentStakedLimit}/gün) ulaşıldı. Dostluk (0 XP) modunu seçebilirsin.`,
        };
      }
    }

    const activeSubjects =
      lobby.settings.activeSubjects.length > 0
        ? lobby.settings.activeSubjects
        : DEFAULT_KUZGUN_ARENA_SETTINGS.activeSubjects;
    const finalSubject: KuzgunSubjectId =
      params.selectionMode === 'wheel'
        ? browserCryptoShuffle(activeSubjects)[0]
        : activeSubjects.includes(params.subject)
        ? params.subject
        : activeSubjects[0];

    // Fetch pair exposure summary via SECURITY DEFINER RPC (strict same-coach check inside DB)
    const challengerExposures = new Map<string, number>();
    const opponentExposures = new Map<string, number>();
    try {
      const expRes = await sb.rpc('get_duel_pair_exposure_summary', {
        p_opponent_id: opponent.id,
        p_subject: finalSubject,
      });
      if (!expRes.error && Array.isArray(expRes.data)) {
        for (const row of expRes.data as Array<{
          question_id?: string;
          challenger_last_exposed_at?: string | null;
          opponent_last_exposed_at?: string | null;
        }>) {
          const qId = String(row.question_id || '').trim();
          if (!qId) continue;
          if (row.challenger_last_exposed_at) {
            const ms = Date.parse(row.challenger_last_exposed_at);
            if (Number.isFinite(ms)) challengerExposures.set(qId, ms);
          }
          if (row.opponent_last_exposed_at) {
            const ms = Date.parse(row.opponent_last_exposed_at);
            if (Number.isFinite(ms)) opponentExposures.set(qId, ms);
          }
        }
      }
    } catch {
      // Optional rotation RPC not yet applied -> treat as fresh exposures
    }

    const fairRes = selectFairQuestionsClient({
      subject: finalSubject,
      questionCount: params.questionCount,
      preferredTrack: opponent.exam_type,
      challengerExposures,
      opponentExposures,
      repetitionPolicy: lobby.settings.repetitionPolicy || 'ALLOW_REPEAT_AFTER_DAYS',
      repetitionCooldownDays: lobby.settings.repetitionCooldownDays || 30,
    });
    if (!fairRes.ok) {
      return { ok: false, error: fairRes.error };
    }

    const draftId = `fallback-draft-${generateUuidFallback()}`;
    localDraftMap.set(draftId, {
      draftId,
      coachId: lobby.me.coach_id,
      challengerId: lobby.me.id,
      challengerName: lobby.me.full_name,
      opponentId: opponent.id,
      opponentName: opponent.displayName || opponent.full_name,
      subject: finalSubject,
      selectionMode: params.selectionMode,
      questionCount: params.questionCount,
      secondsPerQuestion: params.secondsPerQuestion,
      stakeXp: params.stakeXp,
      questionIds: fairRes.questions.map((q) => q.id),
      inviteExpiryHours: lobby.settings.inviteExpiryHours || 24,
    });

    return {
      ok: true,
      draftId,
      subject: finalSubject,
      selectionMode: params.selectionMode,
      questionCount: params.questionCount,
      secondsPerQuestion: params.secondsPerQuestion,
      stakeXp: params.stakeXp,
      opponentName: opponent.displayName || opponent.full_name,
      questions: fairRes.questions.map(toPlayableQuestion),
    };
  } catch (err) {
    console.error('[KuzgunArena] Supabase start-session fallback failed:', err);
    return { ok: false, error: 'Düello başlatılırken bir hata oluştu.' };
  }
}

/**
 * Completes Challenger's turn and persists the pending duel: uses Express `/api/duels/complete-challenger`
 * when available, otherwise inserts directly into `public.student_duels` (strict RLS) + records exposures via RPC.
 */
export async function completeChallengerDuelWithFallback(
  params: {
    token: string;
    draftId: string;
    answers: number[];
    totalTimeMs: number;
  },
  deps: KuzgunClientDeps = {}
): Promise<KuzgunCompleteChallengerResult> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  if (!params.draftId.startsWith('fallback-draft-')) {
    try {
      const resp = await fetchFn('/api/duels/complete-challenger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.token}`,
        },
        body: JSON.stringify({
          draftId: params.draftId,
          answers: params.answers,
          totalTimeMs: params.totalTimeMs,
        }),
      });
      if (!isExpressApiUnavailableResponse(resp)) {
        const json = (await resp.json().catch(() => null)) as KuzgunCompleteChallengerResult | null;
        if (resp.ok && json?.ok) return json;
        return {
          ok: false,
          error:
            json?.error || 'Düello sonucu veritabanına kaydedilemedi. Lütfen tekrar deneyin.',
        };
      }
    } catch (err) {
      console.warn('[KuzgunArena] /api/duels/complete-challenger unreachable; trying fallback.', err);
    }
  }

  // Direct Supabase RLS-protected INSERT fallback
  const draft = localDraftMap.get(params.draftId);
  if (!draft) {
    return { ok: false, error: 'Düello oturumu bulunamadı veya süresi doldu.' };
  }

  const questions = draft.questionIds
    .map((id) => QUESTION_MAP.get(id))
    .filter((q): q is KuzgunArenaQuestion => Boolean(q));
  if (questions.length !== draft.questionCount) {
    return { ok: false, error: 'Soru seti doğrulanamadı.' };
  }

  const scored = scoreClientAnswers(questions, params.answers);
  const safeTimeMs = Math.max(1000, Math.min(60 * 60 * 1000, Math.floor(params.totalTimeMs)));
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + draft.inviteExpiryHours * 60 * 60 * 1000
  ).toISOString();

  const duel: KuzgunDuelRecord = {
    id: `duel-${generateUuidFallback()}`,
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
    challenger_time_ms: safeTimeMs,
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

  try {
    const insertRes = await sb.from('student_duels').insert(duel).select('*').single();
    if (insertRes.error) {
      console.error('[KuzgunArena] Supabase student_duels INSERT failed:', {
        code: insertRes.error.code,
        message: insertRes.error.message,
      });
      return {
        ok: false,
        error: 'Düello sonucu veritabanına kaydedilemedi. Lütfen tekrar deneyin.',
      };
    }

    localDraftMap.delete(params.draftId);

    // Best-effort record challenger exposures via trusted SECURITY DEFINER RPC
    const nowIso = now.toISOString();
    const entries = questions.map((q, idx) => ({
      question_id: q.id,
      exam_track: q.exam_track,
      exposed_at: nowIso,
      answered_at: nowIso,
      is_correct: scored.breakdown[idx]?.isCorrect ?? null,
    }));
    await sb
      .rpc('record_question_exposures_for_duel', {
        p_duel_id: duel.id,
        p_entries: entries,
      })
      .then(({ error }) => {
        if (error && !isRpcMissingError(error)) {
          console.warn('[KuzgunArena] record_question_exposures_for_duel warning:', error.message);
        }
      });

    return {
      ok: true,
      duel: (insertRes.data as unknown as KuzgunDuelRecord) || duel,
      score: scored.score,
      totalQuestions: draft.questionCount,
      totalTimeMs: safeTimeMs,
      breakdown: scored.breakdown,
    };
  } catch (err) {
    console.error('[KuzgunArena] Supabase complete-challenger fallback threw:', err);
    return {
      ok: false,
      error: 'Düello sonucu veritabanına kaydedilemedi. Lütfen tekrar deneyin.',
    };
  }
}

/**
 * Accepts an incoming duel invite: tries Express `/api/duels/:id/accept`, otherwise verifies
 * via strict RLS Supabase queries and loads the exact duel question set.
 */
export async function acceptKuzgunDuelWithFallback(
  params: {
    token: string;
    duel: KuzgunDuelRecord;
  },
  deps: KuzgunClientDeps = {}
): Promise<KuzgunAcceptInviteResult> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  try {
    const resp = await fetchFn(`/api/duels/${encodeURIComponent(params.duel.id)}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.token}` },
    });
    if (!isExpressApiUnavailableResponse(resp)) {
      const json = (await resp.json().catch(() => null)) as KuzgunAcceptInviteResult | null;
      if (resp.ok && json?.ok) return json;
      return { ok: false, error: json?.error || 'Düello daveti kabul edilemedi.' };
    }
  } catch (err) {
    console.warn('[KuzgunArena] /api/duels/:id/accept unreachable; using Supabase fallback.', err);
  }

  try {
    const userId = await resolveAuthenticatedUserId(sb);
    if (!userId) {
      return { ok: false, error: 'Oturum doğrulanamadı. Lütfen yeniden giriş yapın.' };
    }

    const [duelRes, profileRes] = await Promise.all([
      sb.from('student_duels').select('*').eq('id', params.duel.id).maybeSingle(),
      sb.from('profiles').select('id, coach_id, xp').eq('id', userId).maybeSingle(),
    ]);

    if (duelRes.error || !duelRes.data) {
      console.error('[KuzgunArena] Supabase accept duel lookup failed:', duelRes.error);
      return { ok: false, error: 'Düello daveti bulunamadı.' };
    }
    const freshDuel = duelRes.data as unknown as KuzgunDuelRecord;
    if (freshDuel.opponent_id !== userId) {
      return { ok: false, error: 'Bu düello daveti size ait değil.' };
    }
    if (freshDuel.status !== 'pending_opponent') {
      return { ok: false, error: 'Bu düello daveti artık bekleme durumunda değil.' };
    }
    if (freshDuel.expires_at && Date.parse(freshDuel.expires_at) <= Date.now()) {
      return { ok: false, error: 'Bu düello davetinin süresi dolmuş.' };
    }

    const profileRow = profileRes.data as { coach_id?: string | null; xp?: number | null } | null;
    if (!profileRow || String(profileRow.coach_id || '').trim() !== freshDuel.coach_id) {
      return { ok: false, error: 'Aynı koç grubu doğrulaması başarısız oldu.' };
    }
    const spendableXp = Math.max(0, Math.floor(Number(profileRow.xp ?? 0)));
    if (freshDuel.stake_xp > 0 && spendableXp < freshDuel.stake_xp) {
      return {
        ok: false,
        error: `Harcanabilir XP bakiyen (${spendableXp} XP) bu ${freshDuel.stake_xp} XP bahisli düello için yetersiz.`,
      };
    }

    const questions = (freshDuel.question_ids || [])
      .map((id) => QUESTION_MAP.get(id))
      .filter((q): q is KuzgunArenaQuestion => Boolean(q));
    if (questions.length !== freshDuel.question_count) {
      return { ok: false, error: 'Düello soru seti yüklenemedi.' };
    }

    return {
      ok: true,
      duel: {
        id: freshDuel.id,
        challenger_name: freshDuel.challenger_name,
        subject: freshDuel.subject,
        question_count: freshDuel.question_count,
        seconds_per_question: freshDuel.seconds_per_question,
        stake_xp: freshDuel.stake_xp,
      },
      questions: questions.map(toPlayableQuestion),
    };
  } catch (err) {
    console.error('[KuzgunArena] Supabase accept fallback threw:', err);
    return { ok: false, error: 'Düello kabul edilirken hata oluştu.' };
  }
}

/**
 * Completes Opponent's turn and atomically settles XP: tries Express `/api/duels/:id/submit-opponent`,
 * otherwise invokes `complete_duel_and_settle_xp_atomic` RPC directly (or RLS-protected PATCH +
 * `resolve_duel_xp_atomic` fallback) and records exposures via `record_question_exposures_for_duel`.
 */
export async function submitOpponentDuelWithFallback(
  params: {
    token: string;
    duelId: string;
    answers: number[];
    totalTimeMs: number;
  },
  deps: KuzgunClientDeps = {}
): Promise<KuzgunSubmitOpponentResult> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  try {
    const resp = await fetchFn(
      `/api/duels/${encodeURIComponent(params.duelId)}/submit-opponent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.token}`,
        },
        body: JSON.stringify({
          answers: params.answers,
          totalTimeMs: params.totalTimeMs,
        }),
      }
    );
    if (!isExpressApiUnavailableResponse(resp)) {
      const json = (await resp.json().catch(() => null)) as KuzgunSubmitOpponentResult | null;
      if (resp.ok && json?.ok) return json;
      return {
        ok: false,
        error:
          json?.error ||
          'Düello sonucu ve XP transferi kaydedilemedi. Lütfen "Sonucu Tekrar Kaydet" ile yeniden deneyin.',
      };
    }
  } catch (err) {
    console.warn(
      '[KuzgunArena] /api/duels/:id/submit-opponent unreachable; using Supabase RPC fallback.',
      err
    );
  }

  try {
    const userId = await resolveAuthenticatedUserId(sb);
    if (!userId) {
      return { ok: false, error: 'Oturum süresi doldu. Lütfen tekrar deneyin.' };
    }

    const duelRes = await sb
      .from('student_duels')
      .select('*')
      .eq('id', params.duelId)
      .maybeSingle();
    if (duelRes.error || !duelRes.data) {
      console.error('[KuzgunArena] Supabase submit-opponent duel fetch failed:', duelRes.error);
      return { ok: false, error: 'Düello bulunamadı.' };
    }

    const duel = duelRes.data as unknown as KuzgunDuelRecord;
    if (duel.opponent_id !== userId) {
      return { ok: false, error: 'Bu düelloyu yalnızca davet edilen rakip tamamlayabilir.' };
    }
    if (duel.status !== 'pending_opponent' || duel.xp_settled) {
      return { ok: false, error: 'Bu düello zaten sonuçlandırılmış.' };
    }

    const questions = (duel.question_ids || [])
      .map((id) => QUESTION_MAP.get(id))
      .filter((q): q is KuzgunArenaQuestion => Boolean(q));
    if (questions.length !== duel.question_count) {
      return { ok: false, error: 'Düello soruları doğrulanamadı.' };
    }

    const safeTimeMs = Math.max(1000, Math.min(60 * 60 * 1000, Math.floor(params.totalTimeMs)));
    const scored = scoreClientAnswers(questions, params.answers);
    const outcome = resolveDuelOutcome({
      challengerId: duel.challenger_id,
      opponentId: duel.opponent_id,
      challengerScore: duel.challenger_score,
      challengerTimeMs: duel.challenger_time_ms,
      opponentScore: scored.score,
      opponentTimeMs: safeTimeMs,
      stakeXp: duel.stake_xp,
    });

    const completedAtIso = new Date().toISOString();
    let updatedSpendableXp: number | null = null;
    let finalCompletedAt = completedAtIso;

    // Path A (Preferred): Single-transaction atomic completion + XP settlement RPC
    const atomicRes = await sb.rpc('complete_duel_and_settle_xp_atomic', {
      p_duel_id: duel.id,
      p_opponent_score: scored.score,
      p_opponent_time_ms: safeTimeMs,
      p_opponent_answers: scored.sanitizedAnswers,
      p_winner_id: outcome.winnerId,
      p_loser_id: outcome.loserId,
      p_is_tie: outcome.isTie,
      p_xp_delta_winner: outcome.xpDeltaWinner,
      p_xp_delta_loser: outcome.xpDeltaLoser,
    });

    if (atomicRes.error) {
      if (!isRpcMissingError(atomicRes.error)) {
        console.error('[KuzgunArena] complete_duel_and_settle_xp_atomic RPC failed:', {
          code: atomicRes.error.code,
          message: atomicRes.error.message,
        });
        return {
          ok: false,
          error:
            'Düello sonucu ve XP transferi kaydedilemedi. Lütfen "Sonucu Tekrar Kaydet" ile yeniden deneyin.',
        };
      }

      // Path B (Legacy DB fallback if atomic RPC not yet installed): RLS UPDATE + resolve_duel_xp_atomic
      const needsXpTransfer =
        !outcome.isTie && duel.stake_xp > 0 && Boolean(outcome.winnerId && outcome.loserId);
      const patchRes = await sb
        .from('student_duels')
        .update({
          status: 'completed',
          opponent_score: scored.score,
          opponent_time_ms: safeTimeMs,
          opponent_answers: scored.sanitizedAnswers,
          winner_id: outcome.winnerId,
          is_tie: outcome.isTie,
          xp_settled: !needsXpTransfer,
          xp_delta_winner: outcome.xpDeltaWinner,
          xp_delta_loser: outcome.xpDeltaLoser,
          completed_at: completedAtIso,
        })
        .eq('id', duel.id)
        .eq('status', 'pending_opponent')
        .select('*')
        .single();

      if (patchRes.error) {
        console.error('[KuzgunArena] Supabase student_duels UPDATE failed:', {
          code: patchRes.error.code,
          message: patchRes.error.message,
        });
        return {
          ok: false,
          error: 'Düello sonucu kaydedilemedi. Lütfen tekrar deneyin.',
        };
      }

      if (needsXpTransfer && outcome.winnerId && outcome.loserId) {
        const settleRes = await sb.rpc('resolve_duel_xp_atomic', {
          p_duel_id: duel.id,
          p_winner_id: outcome.winnerId,
          p_loser_id: outcome.loserId,
          p_stake_xp: duel.stake_xp,
        });
        const settleData = settleRes.data as { settled?: boolean } | null;
        if (settleRes.error || !settleData?.settled) {
          console.error('[KuzgunArena] resolve_duel_xp_atomic failed:', settleRes.error);
          // Compensating rollback to keep duel state consistent
          await sb
            .from('student_duels')
            .update({
              status: 'pending_opponent',
              opponent_score: null,
              opponent_time_ms: null,
              opponent_answers: [],
              winner_id: null,
              is_tie: false,
              xp_settled: false,
              xp_delta_winner: 0,
              xp_delta_loser: 0,
              completed_at: null,
            })
            .eq('id', duel.id);
          return {
            ok: false,
            error: 'XP ödülü aktarılamadığı için düello tamamlanamadı. Lütfen tekrar deneyin.',
          };
        }
      }
    } else {
      const rpcData = (atomicRes.data as {
        completed_at?: string;
        winner_new_xp?: number | null;
        loser_new_xp?: number | null;
      } | null) || {};
      if (rpcData.completed_at) finalCompletedAt = rpcData.completed_at;
      if (outcome.winnerId === userId && typeof rpcData.winner_new_xp === 'number') {
        updatedSpendableXp = rpcData.winner_new_xp;
      } else if (outcome.loserId === userId && typeof rpcData.loser_new_xp === 'number') {
        updatedSpendableXp = rpcData.loser_new_xp;
      }
    }

    const updatedDuel: KuzgunDuelRecord = {
      ...duel,
      status: 'completed',
      opponent_score: scored.score,
      opponent_time_ms: safeTimeMs,
      opponent_answers: scored.sanitizedAnswers,
      winner_id: outcome.winnerId,
      is_tie: outcome.isTie,
      xp_settled: true,
      xp_delta_winner: outcome.xpDeltaWinner,
      xp_delta_loser: outcome.xpDeltaLoser,
      completed_at: finalCompletedAt,
    };

    // Best-effort record opponent exposures via SECURITY DEFINER RPC
    const entries = questions.map((q, idx) => ({
      question_id: q.id,
      exam_track: q.exam_track,
      exposed_at: finalCompletedAt,
      answered_at: finalCompletedAt,
      is_correct: scored.breakdown[idx]?.isCorrect ?? null,
    }));
    await sb
      .rpc('record_question_exposures_for_duel', {
        p_duel_id: duel.id,
        p_entries: entries,
      })
      .then(({ error }) => {
        if (error && !isRpcMissingError(error)) {
          console.warn('[KuzgunArena] opponent exposure RPC warning:', error.message);
        }
      });

    if (updatedSpendableXp === null) {
      const profRes = await sb.from('profiles').select('xp').eq('id', userId).maybeSingle();
      if (!profRes.error && profRes.data && typeof profRes.data.xp === 'number') {
        updatedSpendableXp = Math.max(0, Math.floor(profRes.data.xp));
      }
    }

    return {
      ok: true,
      duel: updatedDuel,
      opponentScore: scored.score,
      opponentTimeMs: safeTimeMs,
      breakdown: scored.breakdown,
      updatedSpendableXp,
    };
  } catch (err) {
    console.error('[KuzgunArena] Supabase submit-opponent fallback threw:', err);
    return {
      ok: false,
      error:
        'Düello gönderilirken bağlantı hatası oluştu. Lütfen "Sonucu Tekrar Kaydet" ile yeniden deneyin.',
    };
  }
}

/**
 * Rejects an incoming duel invite with zero XP transfer: uses Express `/api/duels/:id/reject`
 * when available, otherwise performs an RLS-protected UPDATE directly on `public.student_duels`.
 */
export async function rejectKuzgunDuelWithFallback(
  params: {
    token: string;
    duelId: string;
  },
  deps: KuzgunClientDeps = {}
): Promise<KuzgunRejectInviteResult> {
  const fetchFn = deps.fetchFn || fetch;
  const sb = deps.supabaseClient || supabase;

  try {
    const resp = await fetchFn(`/api/duels/${encodeURIComponent(params.duelId)}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.token}` },
    });
    if (!isExpressApiUnavailableResponse(resp)) {
      const json = (await resp.json().catch(() => null)) as KuzgunRejectInviteResult | null;
      if (resp.ok && json?.ok) return json;
      return { ok: false, error: json?.error || 'Düello reddedilemedi.' };
    }
  } catch (err) {
    console.warn('[KuzgunArena] /api/duels/:id/reject unreachable; using Supabase fallback.', err);
  }

  try {
    const userId = await resolveAuthenticatedUserId(sb);
    if (!userId) {
      return { ok: false, error: 'Oturum doğrulanamadı. Lütfen yeniden giriş yapın.' };
    }

    const patchRes = await sb
      .from('student_duels')
      .update({
        status: 'rejected',
        winner_id: null,
        is_tie: false,
        xp_settled: false,
        xp_delta_winner: 0,
        xp_delta_loser: 0,
        completed_at: new Date().toISOString(),
      })
      .eq('id', params.duelId)
      .eq('opponent_id', userId)
      .eq('status', 'pending_opponent')
      .select('*')
      .maybeSingle();

    if (patchRes.error || !patchRes.data) {
      console.error('[KuzgunArena] Supabase reject PATCH failed:', {
        code: patchRes.error?.code,
        message: patchRes.error?.message,
      });
      return { ok: false, error: 'Düello reddedilemedi.' };
    }

    return {
      ok: true,
      duel: patchRes.data as unknown as KuzgunDuelRecord,
      message: 'Düello daveti reddedildi (0 XP değişikliği).',
    };
  } catch (err) {
    console.error('[KuzgunArena] Supabase reject fallback threw:', err);
    return { ok: false, error: 'Reddetme işlemi sırasında hata oluştu.' };
  }
}
