export type KuzgunSubjectId =
  | 'tarih'
  | 'turkce_edebiyat'
  | 'matematik'
  | 'cografya'
  | 'fen_bilimleri'
  | 'felsefe_genel_kultur';

export type KuzgunSelectionMode = 'manual' | 'wheel';
export type KuzgunQuestionCount = 7 | 14 | 21;
export type KuzgunSecondsPerQuestion = 20 | 40;

export type KuzgunQuestionSourceType =
  | 'OFFICIAL_MEB'
  | 'OFFICIAL_MEBI'
  | 'OFFICIAL_OGM'
  | 'OFFICIAL_OSYM'
  | 'ADMIN_UPLOADED_AUTHORIZED'
  | 'MAHAFAZA_ORIGINAL';

export type KuzgunExamTrack = 'YKS' | 'LGS' | 'KPSS' | 'GENEL';
export type KuzgunDifficulty = 'Kolay' | 'Orta' | 'Zor';
export type KuzgunRepetitionPolicy = 'ALLOW_REPEAT_AFTER_DAYS' | 'STRICT_NO_REPEAT';

export const INSUFFICIENT_FAIR_POOL_MESSAGE =
  'Bu ders için iki oyuncuya da adil olacak yeterli yeni soru bulunmuyor. Soru havuzu güncellendiğinde tekrar deneyebilirsin.';

export type KuzgunDuelStatus =
  | 'pending_opponent'
  | 'completed'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export interface QuestionExposureRecord {
  id?: string;
  student_id: string;
  question_id: string;
  duel_id: string;
  exam_track: KuzgunExamTrack;
  subject: KuzgunSubjectId;
  exposed_at: string;
  answered_at?: string | null;
  is_correct?: boolean | null;
}

export interface AiGeneratedQuestionCandidate {
  tempId: string;
  source_type: 'MAHAFAZA_ORIGINAL';
  exam_track: KuzgunExamTrack;
  subject: KuzgunSubjectId;
  kazanim_tag: string;
  difficulty: KuzgunDifficulty;
  question_text: string;
  options: string[];
  correct_index: number;
  short_explanation: string;
  isDuplicate: boolean;
  isNearDuplicate: boolean;
  similarityScore: number;
  duplicateReason?: string | null;
}

export interface KuzgunArenaQuestion {
  id: string;
  source_type: KuzgunQuestionSourceType;
  exam_track: KuzgunExamTrack;
  subject: KuzgunSubjectId;
  kazanim_tag: string;
  difficulty: KuzgunDifficulty;
  question_text: string;
  options: string[];
  correct_index: number;
  short_explanation: string;
  active: boolean;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

/** Client-safe question payload sent during active play (without answer key) */
export interface KuzgunPlayableQuestion {
  id: string;
  source_type: KuzgunQuestionSourceType;
  exam_track: KuzgunExamTrack;
  subject: KuzgunSubjectId;
  kazanim_tag: string;
  difficulty: KuzgunDifficulty;
  question_text: string;
  options: string[];
}

export interface KuzgunArenaSettings {
  enabled: boolean;
  allowManualSelection: boolean;
  allowWheelSelection: boolean;
  allowedQuestionCounts: KuzgunQuestionCount[];
  allowedSecondsPerQuestion: KuzgunSecondsPerQuestion[];
  /** Quick-pick shortcut chips shown below custom XP stake input (always includes 0) */
  allowedStakeOptions: number[];
  /** When true, students can freely type any integer XP stake >= 0 up to their spendable balance */
  allowCustomStake: boolean;
  /** Optional admin ceiling; null means unlimited (bounded naturally by player spendable XP) */
  maxStakeXp: number | null;
  /** Fair question rotation policy for questions previously seen by BOTH participants */
  repetitionPolicy: KuzgunRepetitionPolicy;
  /** Cooldown in days before a question seen by BOTH participants can be reused (default 30) */
  repetitionCooldownDays: number;
  dailyStakedDuelLimit: number;
  dailySameOpponentStakedLimit: number;
  inviteExpiryHours: number;
  activeSubjects: KuzgunSubjectId[];
  restrictedUserIds: string[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface KuzgunDuelRecord {
  id: string;
  coach_id: string;
  challenger_id: string;
  challenger_name: string;
  opponent_id: string;
  opponent_name: string;
  subject: KuzgunSubjectId;
  selection_mode: KuzgunSelectionMode;
  question_count: KuzgunQuestionCount;
  seconds_per_question: KuzgunSecondsPerQuestion;
  stake_xp: number;
  question_ids: string[];
  status: KuzgunDuelStatus;
  challenger_score: number;
  challenger_time_ms: number;
  challenger_answers?: number[];
  opponent_score: number | null;
  opponent_time_ms: number | null;
  opponent_answers?: number[];
  winner_id: string | null;
  is_tie: boolean;
  xp_settled: boolean;
  xp_delta_winner: number;
  xp_delta_loser: number;
  expires_at: string;
  created_at: string;
  completed_at: string | null;
  cancelled_by?: string | null;
}

export interface KuzgunPeerSummary {
  id: string;
  displayName: string;
  full_name: string;
  exam_type: 'YKS' | 'LGS' | 'KPSS';
  avatar?: string;
  avatar_url?: string;
  level: number;
  league: string;
  league_name: string;
  wins: number;
  losses: number;
  ties: number;
  available: boolean;
  is_restricted: boolean;
}

export type KuzgunPeersUiState = 'loading' | 'no_coach' | 'empty_peers' | 'error' | 'ready';

export function resolveKuzgunPeersUiState(params: {
  loading: boolean;
  lobbyError?: string | null;
  peersError?: string | null;
  coachId?: string | null;
  peersCount: number;
}): KuzgunPeersUiState {
  if (params.loading) return 'loading';
  if (params.lobbyError || params.peersError) return 'error';
  if (!params.coachId || !String(params.coachId).trim()) return 'no_coach';
  if (params.peersCount === 0) return 'empty_peers';
  return 'ready';
}

export interface KuzgunSubjectMeta {
  id: KuzgunSubjectId;
  label: string;
  shortLabel: string;
  color: string;
  accentBg: string;
  accentText: string;
}

export const KUZGUN_SUBJECTS: KuzgunSubjectMeta[] = [
  {
    id: 'tarih',
    label: 'Tarih',
    shortLabel: 'Tarih',
    color: '#B45309',
    accentBg: '#FEF3C7',
    accentText: '#92400E',
  },
  {
    id: 'turkce_edebiyat',
    label: 'Türkçe / Edebiyat',
    shortLabel: 'Türkçe',
    color: '#7C3AED',
    accentBg: '#EDE9FE',
    accentText: '#5B21B6',
  },
  {
    id: 'matematik',
    label: 'Matematik',
    shortLabel: 'Matematik',
    color: '#0369A1',
    accentBg: '#E0F2FE',
    accentText: '#075985',
  },
  {
    id: 'cografya',
    label: 'Coğrafya',
    shortLabel: 'Coğrafya',
    color: '#0F766E',
    accentBg: '#CCFBF1',
    accentText: '#115E59',
  },
  {
    id: 'fen_bilimleri',
    label: 'Fen Bilimleri',
    shortLabel: 'Fen',
    color: '#15803D',
    accentBg: '#DCFCE7',
    accentText: '#166534',
  },
  {
    id: 'felsefe_genel_kultur',
    label: 'Felsefe / Genel Kültür',
    shortLabel: 'Felsefe / GK',
    color: '#4338CA',
    accentBg: '#E0E7FF',
    accentText: '#3730A3',
  },
];

export const KUZGUN_SUBJECT_MAP: Record<KuzgunSubjectId, KuzgunSubjectMeta> = KUZGUN_SUBJECTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<KuzgunSubjectId, KuzgunSubjectMeta>
);

export const KUZGUN_SOURCE_META: Record<
  KuzgunQuestionSourceType,
  { label: string; isOfficialVerified: boolean }
> = {
  OFFICIAL_MEB: { label: 'Resmî MEB Kaynağı', isOfficialVerified: true },
  OFFICIAL_MEBI: { label: 'Resmî MEBİ Kaynağı', isOfficialVerified: true },
  OFFICIAL_OGM: { label: 'Resmî OGM Materyal', isOfficialVerified: true },
  OFFICIAL_OSYM: { label: 'Resmî ÖSYM Kaynağı', isOfficialVerified: true },
  ADMIN_UPLOADED_AUTHORIZED: { label: 'Yetkili Kurumsal Soru', isOfficialVerified: true },
  MAHAFAZA_ORIGINAL: { label: 'Mahfaza Özgün Sorusu', isOfficialVerified: false },
};

export const DEFAULT_KUZGUN_ARENA_SETTINGS: KuzgunArenaSettings = {
  enabled: true,
  allowManualSelection: true,
  allowWheelSelection: true,
  allowedQuestionCounts: [7, 14, 21],
  allowedSecondsPerQuestion: [20, 40],
  allowedStakeOptions: [0, 25, 50, 100, 250],
  allowCustomStake: true,
  maxStakeXp: null,
  repetitionPolicy: 'ALLOW_REPEAT_AFTER_DAYS',
  repetitionCooldownDays: 30,
  dailyStakedDuelLimit: 3,
  dailySameOpponentStakedLimit: 1,
  inviteExpiryHours: 24,
  activeSubjects: KUZGUN_SUBJECTS.map((s) => s.id),
  restrictedUserIds: [],
};

export function normalizeKuzgunArenaSettings(
  input?: Partial<KuzgunArenaSettings> | null
): KuzgunArenaSettings {
  const base = DEFAULT_KUZGUN_ARENA_SETTINGS;
  if (!input || typeof input !== 'object') {
    return {
      ...base,
      allowedQuestionCounts: [...base.allowedQuestionCounts],
      allowedSecondsPerQuestion: [...base.allowedSecondsPerQuestion],
      allowedStakeOptions: [...base.allowedStakeOptions],
      activeSubjects: [...base.activeSubjects],
      restrictedUserIds: [],
    };
  }

  const validCounts = (
    Array.isArray(input.allowedQuestionCounts)
      ? input.allowedQuestionCounts.filter((c): c is KuzgunQuestionCount =>
          c === 7 || c === 14 || c === 21
        )
      : base.allowedQuestionCounts
  );
  const allowedQuestionCounts: KuzgunQuestionCount[] =
    validCounts.length > 0 ? Array.from(new Set(validCounts)).sort((a, b) => a - b) : [7];

  const validSeconds = (
    Array.isArray(input.allowedSecondsPerQuestion)
      ? input.allowedSecondsPerQuestion.filter((s): s is KuzgunSecondsPerQuestion =>
          s === 20 || s === 40
        )
      : base.allowedSecondsPerQuestion
  );
  const allowedSecondsPerQuestion: KuzgunSecondsPerQuestion[] =
    validSeconds.length > 0 ? Array.from(new Set(validSeconds)).sort((a, b) => a - b) : [20];

  const allowCustomStake =
    typeof input.allowCustomStake === 'boolean' ? input.allowCustomStake : base.allowCustomStake;

  // maxStakeXp === null means unlimited (bounded naturally by spendable XP)
  let maxStakeXp: number | null = base.maxStakeXp;
  if (input.maxStakeXp === null) {
    maxStakeXp = null;
  } else if (typeof input.maxStakeXp === 'number' && Number.isFinite(input.maxStakeXp)) {
    maxStakeXp = Math.max(0, Math.floor(input.maxStakeXp));
  }

  const rawStakes = Array.isArray(input.allowedStakeOptions)
    ? input.allowedStakeOptions
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && (maxStakeXp === null || n <= maxStakeXp))
    : base.allowedStakeOptions;
  const stakeSet = new Set<number>([0, ...rawStakes]);
  const allowedStakeOptions = Array.from(stakeSet).sort((a, b) => a - b);

  const repetitionPolicy: KuzgunRepetitionPolicy =
    input.repetitionPolicy === 'STRICT_NO_REPEAT'
      ? 'STRICT_NO_REPEAT'
      : 'ALLOW_REPEAT_AFTER_DAYS';

  const repetitionCooldownDays = Math.max(
    1,
    Math.min(365, Math.floor(Number(input.repetitionCooldownDays ?? base.repetitionCooldownDays)))
  );

  const validSubjectIds = new Set<KuzgunSubjectId>(KUZGUN_SUBJECTS.map((s) => s.id));
  const rawSubjects = Array.isArray(input.activeSubjects)
    ? input.activeSubjects.filter((s): s is KuzgunSubjectId =>
        validSubjectIds.has(s as KuzgunSubjectId)
      )
    : base.activeSubjects;
  const activeSubjects: KuzgunSubjectId[] =
    rawSubjects.length > 0 ? Array.from(new Set(rawSubjects)) : ['tarih'];

  let allowManualSelection =
    typeof input.allowManualSelection === 'boolean'
      ? input.allowManualSelection
      : base.allowManualSelection;
  const allowWheelSelection =
    typeof input.allowWheelSelection === 'boolean'
      ? input.allowWheelSelection
      : base.allowWheelSelection;
  if (!allowManualSelection && !allowWheelSelection) {
    allowManualSelection = true;
  }

  const restrictedUserIds = Array.isArray(input.restrictedUserIds)
    ? Array.from(
        new Set(
          input.restrictedUserIds
            .map((id) => String(id || '').trim())
            .filter((id) => id.length > 0)
        )
      )
    : [];

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : base.enabled,
    allowManualSelection,
    allowWheelSelection,
    allowedQuestionCounts,
    allowedSecondsPerQuestion,
    allowedStakeOptions,
    allowCustomStake,
    maxStakeXp,
    repetitionPolicy,
    repetitionCooldownDays,
    dailyStakedDuelLimit: Math.max(
      0,
      Math.min(50, Math.floor(Number(input.dailyStakedDuelLimit ?? base.dailyStakedDuelLimit)))
    ),
    dailySameOpponentStakedLimit: Math.max(
      0,
      Math.min(
        20,
        Math.floor(
          Number(input.dailySameOpponentStakedLimit ?? base.dailySameOpponentStakedLimit)
        )
      )
    ),
    inviteExpiryHours: Math.max(
      1,
      Math.min(168, Math.floor(Number(input.inviteExpiryHours ?? base.inviteExpiryHours)))
    ),
    activeSubjects,
    restrictedUserIds,
    updatedAt: input.updatedAt,
    updatedBy: input.updatedBy,
  };
}

/**
 * Pure deterministic settlement calculation for a completed duel.
 * - Higher score wins; if scores tie, faster totalTimeMs wins.
 * - Winner gains +stakeXp, Loser loses -stakeXp.
 * - Exact tie (same score AND same time): 0 XP change for both.
 */
export function resolveDuelOutcome(params: {
  challengerId: string;
  opponentId: string;
  challengerScore: number;
  challengerTimeMs: number;
  opponentScore: number;
  opponentTimeMs: number;
  stakeXp: number;
}): {
  winnerId: string | null;
  loserId: string | null;
  isTie: boolean;
  xpDeltaWinner: number;
  xpDeltaLoser: number;
} {
  const stake = Math.max(0, Math.floor(params.stakeXp || 0));
  const cScore = Math.max(0, Math.floor(params.challengerScore || 0));
  const oScore = Math.max(0, Math.floor(params.opponentScore || 0));
  const cTime = Math.max(0, Math.floor(params.challengerTimeMs || 0));
  const oTime = Math.max(0, Math.floor(params.opponentTimeMs || 0));

  if (cScore > oScore || (cScore === oScore && cTime < oTime)) {
    return {
      winnerId: params.challengerId,
      loserId: params.opponentId,
      isTie: false,
      xpDeltaWinner: stake,
      xpDeltaLoser: -stake,
    };
  }
  if (oScore > cScore || (oScore === cScore && oTime < cTime)) {
    return {
      winnerId: params.opponentId,
      loserId: params.challengerId,
      isTie: false,
      xpDeltaWinner: stake,
      xpDeltaLoser: -stake,
    };
  }
  return {
    winnerId: null,
    loserId: null,
    isTie: true,
    xpDeltaWinner: 0,
    xpDeltaLoser: 0,
  };
}

/**
 * Validates and normalizes a single question (for both single add and bulk JSON/CSV import).
 */
export function validateKuzgunQuestionInput(
  raw: Record<string, unknown>,
  fallbackId?: string
): { ok: true; question: KuzgunArenaQuestion } | { ok: false; error: string } {
  const validSubjects = new Set<KuzgunSubjectId>(KUZGUN_SUBJECTS.map((s) => s.id));
  const validSources = new Set<KuzgunQuestionSourceType>(
    Object.keys(KUZGUN_SOURCE_META) as KuzgunQuestionSourceType[]
  );
  const validTracks = new Set<KuzgunExamTrack>(['YKS', 'LGS', 'KPSS', 'GENEL']);
  const validDiffs = new Set<KuzgunDifficulty>(['Kolay', 'Orta', 'Zor']);

  const subject = String(raw.subject || '').trim() as KuzgunSubjectId;
  if (!validSubjects.has(subject)) {
    return { ok: false, error: `Geçersiz ders kategorisi: "${subject || 'boş'}"` };
  }

  const source_type = (String(raw.source_type || 'MAHAFAZA_ORIGINAL').trim() ||
    'MAHAFAZA_ORIGINAL') as KuzgunQuestionSourceType;
  if (!validSources.has(source_type)) {
    return { ok: false, error: `Geçersiz kaynak türü: "${source_type}"` };
  }

  const exam_track = (String(raw.exam_track || 'GENEL').trim().toUpperCase() ||
    'GENEL') as KuzgunExamTrack;
  if (!validTracks.has(exam_track)) {
    return { ok: false, error: `Geçersiz sınav türü: "${exam_track}"` };
  }

  const rawDiff = String(raw.difficulty || 'Orta').trim();
  const normalizedDiff = (rawDiff.charAt(0).toUpperCase() + rawDiff.slice(1).toLowerCase()) as KuzgunDifficulty;
  const difficulty: KuzgunDifficulty = validDiffs.has(normalizedDiff) ? normalizedDiff : 'Orta';

  const question_text = String(raw.question_text || '').trim();
  if (question_text.length < 8 || question_text.length > 900) {
    return { ok: false, error: 'Soru metni 8 ile 900 karakter arasında olmalıdır.' };
  }

  let options: string[] = [];
  if (Array.isArray(raw.options)) {
    options = raw.options.map((o) => String(o ?? '').trim()).filter((o) => o.length > 0);
  }
  const expectedOptionMin = 4;
  const expectedOptionMax = 5;
  if (options.length < expectedOptionMin || options.length > expectedOptionMax) {
    return {
      ok: false,
      error: 'Seçenek sayısı 4 (LGS) veya 5 (YKS/KPSS) adet olmalıdır.',
    };
  }
  if (exam_track === 'LGS' && options.length !== 4) {
    return { ok: false, error: 'LGS soruları tam olarak 4 seçenek içermelidir.' };
  }

  const correct_index = Number(raw.correct_index);
  if (!Number.isInteger(correct_index) || correct_index < 0 || correct_index >= options.length) {
    return {
      ok: false,
      error: `Doğru cevap indeksi 0 ile ${options.length - 1} arasında tam sayı olmalıdır.`,
    };
  }

  const kazanim_tag = String(raw.kazanim_tag || 'MEB Kazanım Uyumlu').trim().slice(0, 120);
  const short_explanation = String(raw.short_explanation || '').trim().slice(0, 420);
  const active = typeof raw.active === 'boolean' ? raw.active : true;
  const id = String(raw.id || fallbackId || `kq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`).trim();

  return {
    ok: true,
    question: {
      id,
      source_type,
      exam_track,
      subject,
      kazanim_tag: kazanim_tag || 'MEB Kazanım Uyumlu',
      difficulty,
      question_text,
      options,
      correct_index,
      short_explanation,
      active,
    },
  };
}

/**
 * Parses either JSON array or semicolon/comma-separated CSV batch of questions for Super Admin bulk import.
 * CSV headers supported:
 * exam_track,subject,source_type,difficulty,kazanim_tag,question_text,option_a,option_b,option_c,option_d,option_e,correct_index,short_explanation
 */
export function parseBulkQuestionsText(
  rawText: string,
  existingTexts: Set<string> = new Set()
): {
  validQuestions: KuzgunArenaQuestion[];
  errors: Array<{ row: number; reason: string }>;
  duplicateCount: number;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      validQuestions: [],
      errors: [{ row: 1, reason: 'İçe aktarılacak veri boş.' }],
      duplicateCount: 0,
    };
  }

  const seenNormalized = new Set<string>(
    Array.from(existingTexts).map((t) => t.trim().toLowerCase())
  );
  const validQuestions: KuzgunArenaQuestion[] = [];
  const errors: Array<{ row: number; reason: string }> = [];
  let duplicateCount = 0;

  let rawItems: Array<Record<string, unknown>> = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      rawItems = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return {
        validQuestions: [],
        errors: [{ row: 1, reason: 'Geçersiz JSON biçimi. Dizi ([...]) bekleniyor.' }],
        duplicateCount: 0,
      };
    }
  } else {
    // Simple RFC-4180-compatible CSV / semicolon parser
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      return {
        validQuestions: [],
        errors: [{ row: 1, reason: 'CSV biçiminde başlık satırı ve en az 1 soru satırı gereklidir.' }],
        duplicateCount: 0,
      };
    }
    const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
    const parseLine = (line: string): string[] => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delimiter && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      result.push(current.trim());
      return result;
    };

    const headers = parseLine(lines[0]).map((h) => h.trim().toLowerCase());
    for (let idx = 1; idx < lines.length; idx++) {
      const cols = parseLine(lines[idx]);
      const obj: Record<string, unknown> = {};
      headers.forEach((h, cIdx) => {
        obj[h] = cols[cIdx] ?? '';
      });
      const options = [obj.option_a, obj.option_b, obj.option_c, obj.option_d, obj.option_e]
        .map((v) => String(v ?? '').trim())
        .filter((v) => v.length > 0);
      const rawCorrect = String(obj.correct_index ?? '').trim().toUpperCase();
      const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
      const correct_index =
        rawCorrect in letterMap ? letterMap[rawCorrect] : Number.parseInt(rawCorrect, 10);
      rawItems.push({
        exam_track: obj.exam_track || 'GENEL',
        subject: obj.subject,
        source_type: obj.source_type || 'MAHAFAZA_ORIGINAL',
        difficulty: obj.difficulty || 'Orta',
        kazanim_tag: obj.kazanim_tag || 'MEB Kazanım Uyumlu',
        question_text: obj.question_text,
        options,
        correct_index,
        short_explanation: obj.short_explanation || '',
        active: true,
      });
    }
  }

  if (rawItems.length > 500) {
    return {
      validQuestions: [],
      errors: [{ row: 1, reason: 'Tek seferde en fazla 500 soru yüklenebilir.' }],
      duplicateCount: 0,
    };
  }

  rawItems.forEach((item, index) => {
    const validated = validateKuzgunQuestionInput(item, `kq-bulk-${Date.now()}-${index + 1}`);
    if (!validated.ok) {
      errors.push({ row: index + 1, reason: validated.error });
      return;
    }
    const normKey = validated.question.question_text.trim().toLowerCase();
    if (seenNormalized.has(normKey)) {
      duplicateCount++;
      return;
    }
    seenNormalized.add(normKey);
    validQuestions.push(validated.question);
  });

  return { validQuestions, errors, duplicateCount };
}
