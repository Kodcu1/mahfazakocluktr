import crypto from 'node:crypto';
import {
  AiGeneratedQuestionCandidate,
  INSUFFICIENT_FAIR_POOL_MESSAGE,
  KUZGUN_SUBJECTS,
  KuzgunArenaQuestion,
  KuzgunDifficulty,
  KuzgunExamTrack,
  KuzgunQuestionCount,
  KuzgunRepetitionPolicy,
  KuzgunSubjectId,
} from '../config/kuzgunArenaConfig.ts';

export interface FairQuestionSelectionInput {
  questions: KuzgunArenaQuestion[];
  subject: KuzgunSubjectId;
  questionCount: KuzgunQuestionCount;
  preferredTrack?: string;
  /** Map of question_id -> last exposed timestamp (ms) for Challenger */
  challengerExposures: Map<string, number>;
  /** Map of question_id -> last exposed timestamp (ms) for Opponent */
  opponentExposures: Map<string, number>;
  repetitionPolicy: KuzgunRepetitionPolicy;
  repetitionCooldownDays: number;
  nowMs?: number;
  shuffleFn?: <T>(items: T[]) => T[];
}

export interface FairQuestionSelectionStats {
  totalActiveInSubject: number;
  unseenByBothCount: number;
  asymmetricExcludedCount: number;
  seenByBothCooldownEligibleCount: number;
  seenByBothCoolingDownCount: number;
  selectedFromPriority1: number;
  selectedFromPriority2: number;
}

export type FairQuestionSelectionResult =
  | {
      ok: true;
      questions: KuzgunArenaQuestion[];
      stats: FairQuestionSelectionStats;
    }
  | {
      ok: false;
      code: 'INSUFFICIENT_FAIR_POOL';
      error: string;
      stats: FairQuestionSelectionStats;
    };

function defaultCryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Equal-Familiarity Fair Question Selection Algorithm for 1v1 Kuzgun Arena duels.
 *
 * CRITICAL INVARIANT:
 *   Never select a question exposed to Challenger only OR Opponent only (asymmetric exposure).
 *
 * Priority 1: Questions unseen by BOTH Challenger and Opponent (randomized, preferring exam_track / GENEL).
 * Priority 2: ONLY if repetitionPolicy === 'ALLOW_REPEAT_AFTER_DAYS', questions previously exposed
 *             to BOTH participants where BOTH exposures are older than repetitionCooldownDays.
 * Priority 3: If Priority 1 + eligible Priority 2 < questionCount, block duel creation cleanly
 *             with the exact Turkish user-facing message.
 */
export function selectFairDuelQuestions(
  input: FairQuestionSelectionInput
): FairQuestionSelectionResult {
  const shuffle = input.shuffleFn || defaultCryptoShuffle;
  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();
  const cooldownDays = Math.max(1, Math.min(365, Math.floor(input.repetitionCooldownDays || 30)));
  const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
  const normTrack = String(input.preferredTrack || '').trim().toUpperCase();

  const activeInSubject = input.questions.filter(
    (q) => q.active && q.subject === input.subject
  );

  const unseenByBoth: KuzgunArenaQuestion[] = [];
  const seenByBothEligible: Array<{ q: KuzgunArenaQuestion; latestExposedMs: number }> = [];
  let asymmetricExcludedCount = 0;
  let seenByBothCoolingDownCount = 0;

  for (const q of activeInSubject) {
    const aLastMs = input.challengerExposures.get(q.id);
    const bLastMs = input.opponentExposures.get(q.id);
    const aSeen = typeof aLastMs === 'number' && Number.isFinite(aLastMs);
    const bSeen = typeof bLastMs === 'number' && Number.isFinite(bLastMs);

    if (!aSeen && !bSeen) {
      unseenByBoth.push(q);
    } else if (aSeen !== bSeen) {
      // Strictly exclude asymmetric exposure (seen by one player, unseen by the other)
      asymmetricExcludedCount++;
    } else if (aSeen && bSeen) {
      const bothPastCooldown =
        nowMs - (aLastMs as number) >= cooldownMs &&
        nowMs - (bLastMs as number) >= cooldownMs;
      if (input.repetitionPolicy === 'ALLOW_REPEAT_AFTER_DAYS' && bothPastCooldown) {
        seenByBothEligible.push({
          q,
          latestExposedMs: Math.max(aLastMs as number, bLastMs as number),
        });
      } else {
        seenByBothCoolingDownCount++;
      }
    }
  }

  // Prioritize exam_track / GENEL within Priority 1, randomized independently
  const p1Preferred = shuffle(
    unseenByBoth.filter((q) => q.exam_track === normTrack || q.exam_track === 'GENEL')
  );
  const p1Others = shuffle(
    unseenByBoth.filter((q) => q.exam_track !== normTrack && q.exam_track !== 'GENEL')
  );
  const orderedPriority1 = [...p1Preferred, ...p1Others];

  const statsBase = {
    totalActiveInSubject: activeInSubject.length,
    unseenByBothCount: unseenByBoth.length,
    asymmetricExcludedCount,
    seenByBothCooldownEligibleCount: seenByBothEligible.length,
    seenByBothCoolingDownCount,
  };

  if (orderedPriority1.length >= input.questionCount) {
    return {
      ok: true,
      questions: orderedPriority1.slice(0, input.questionCount),
      stats: {
        ...statsBase,
        selectedFromPriority1: input.questionCount,
        selectedFromPriority2: 0,
      },
    };
  }

  const remainingNeeded = input.questionCount - orderedPriority1.length;
  if (seenByBothEligible.length >= remainingNeeded) {
    // Shuffle eligible seen-by-both questions (favouring oldest exposures softly via track preference)
    const p2Preferred = shuffle(
      seenByBothEligible
        .filter((item) => item.q.exam_track === normTrack || item.q.exam_track === 'GENEL')
        .map((item) => item.q)
    );
    const p2Others = shuffle(
      seenByBothEligible
        .filter((item) => item.q.exam_track !== normTrack && item.q.exam_track !== 'GENEL')
        .map((item) => item.q)
    );
    const orderedPriority2 = [...p2Preferred, ...p2Others];
    const selectedP2 = orderedPriority2.slice(0, remainingNeeded);
    return {
      ok: true,
      questions: [...orderedPriority1, ...selectedP2],
      stats: {
        ...statsBase,
        selectedFromPriority1: orderedPriority1.length,
        selectedFromPriority2: selectedP2.length,
      },
    };
  }

  return {
    ok: false,
    code: 'INSUFFICIENT_FAIR_POOL',
    error: INSUFFICIENT_FAIR_POOL_MESSAGE,
    stats: {
      ...statsBase,
      selectedFromPriority1: 0,
      selectedFromPriority2: 0,
    },
  };
}

/**
 * Validates student-defined custom XP stake without arbitrary hardcoded ceilings.
 * Enforces:
 *   - Must be a non-negative integer (`>= 0`)
 *   - Must not exceed challenger's authoritative spendable XP balance (`public.profiles.xp`)
 *   - Honors optional admin cap ONLY if `maxStakeXp !== null`
 *   - Honors preset list ONLY if `allowCustomStake === false`
 */
export function validateCustomStakeXp(params: {
  rawStakeXp: unknown;
  challengerBalance: number;
  allowCustomStake: boolean;
  maxStakeXp: number | null;
  allowedStakeOptions: number[];
}): { ok: true; stakeXp: number } | { ok: false; error: string } {
  const num =
    params.rawStakeXp === undefined || params.rawStakeXp === null || params.rawStakeXp === ''
      ? 0
      : Number(params.rawStakeXp);

  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
    return {
      ok: false,
      error: 'XP bahsi 0 veya pozitif bir tam sayı olmalıdır.',
    };
  }

  if (params.maxStakeXp !== null && num > params.maxStakeXp) {
    return {
      ok: false,
      error: `XP bahsi yönetici üst sınırını (${params.maxStakeXp} XP) aşamaz.`,
    };
  }

  if (!params.allowCustomStake && !params.allowedStakeOptions.includes(num)) {
    return {
      ok: false,
      error: 'Seçilen XP bahsi aktif ekonomi kurallarına uygun değil.',
    };
  }

  const safeBalance = Math.max(0, Math.floor(Number(params.challengerBalance || 0)));
  if (num > 0 && num > safeBalance) {
    return {
      ok: false,
      error: `Bu XP bahsi için harcanabilir bakiyen yetersiz (Mevcut: ${safeBalance} XP).`,
    };
  }

  return { ok: true, stakeXp: num };
}

/**
 * Normalizes Turkish text for exact/near-duplicate detection.
 */
export function normalizeQuestionFingerprint(text: string): string {
  return String(text || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[.,;:!?"'()\[\]{}–—\-_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeNormalized(normalizedText: string): Set<string> {
  const tokens = normalizedText
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  return new Set(tokens);
}

export function computeQuestionTokenSimilarity(textA: string, textB: string): number {
  const normA = normalizeQuestionFingerprint(textA);
  const normB = normalizeQuestionFingerprint(textB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const setA = tokenizeNormalized(normA);
  const setB = tokenizeNormalized(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface AiValidationParams {
  examTrack: KuzgunExamTrack;
  subject: KuzgunSubjectId;
  difficulty: KuzgunDifficulty;
}

export interface AiValidationResult {
  ok: true;
  candidates: AiGeneratedQuestionCandidate[];
  rejectedCount: number;
  rejectionReasons: string[];
}

export type AiParseAndValidateOutput =
  | AiValidationResult
  | { ok: false; error: string };

/**
 * Strictly validates Gemini AI-generated question payloads, rejects malformed JSON,
 * enforces 4-option LGS / 5-option YKS-KPSS-GENEL rules, forces `MAHAFAZA_ORIGINAL`
 * provenance (never `OFFICIAL_*`), and flags exact & near-duplicates against existing bank.
 */
export function validateAndCheckAiGeneratedQuestions(
  rawInput: string | unknown[],
  params: AiValidationParams,
  existingQuestions: Array<{ question_text: string }>
): AiParseAndValidateOutput {
  const validSubjects = new Set<KuzgunSubjectId>(KUZGUN_SUBJECTS.map((s) => s.id));
  if (!validSubjects.has(params.subject)) {
    return { ok: false, error: 'Geçersiz ders kategorisi.' };
  }

  let items: unknown[];
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { ok: false, error: 'AI modeli boş yanıt döndürdü.' };
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        items = parsed;
      } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)) {
        items = (parsed as { questions: unknown[] }).questions;
      } else {
        return { ok: false, error: 'AI yanıtı beklenen JSON soru dizisi biçiminde değil.' };
      }
    } catch {
      return { ok: false, error: 'AI yanıtı geçerli JSON olarak ayrıştırılamadı.' };
    }
  } else if (Array.isArray(rawInput)) {
    items = rawInput;
  } else {
    return { ok: false, error: 'AI yanıtı beklenen dizi biçiminde değil.' };
  }

  const requiredOptions = params.examTrack === 'LGS' ? 4 : 5;
  const existingNorms = existingQuestions.map((q) => ({
    text: q.question_text,
    norm: normalizeQuestionFingerprint(q.question_text),
  }));

  const candidates: AiGeneratedQuestionCandidate[] = [];
  const rejectionReasons: string[] = [];
  const seenBatchNorms: Array<{ text: string; norm: string }> = [];

  items.forEach((entry, idx) => {
    const label = `Soru #${idx + 1}`;
    if (!entry || typeof entry !== 'object') {
      rejectionReasons.push(`${label}: Geçersiz nesne yapısı.`);
      return;
    }
    const obj = entry as Record<string, unknown>;
    const questionText = String(obj.question_text || '').trim();
    if (questionText.length < 12 || questionText.length > 900) {
      rejectionReasons.push(`${label}: Soru metni 12–900 karakter aralığında olmalıdır.`);
      return;
    }

    const rawOptions = Array.isArray(obj.options)
      ? obj.options.map((o) => String(o ?? '').trim()).filter((o) => o.length > 0)
      : [];
    if (rawOptions.length !== requiredOptions) {
      rejectionReasons.push(
        `${label}: ${params.examTrack} için tam olarak ${requiredOptions} seçenek gereklidir (gelen: ${rawOptions.length}).`
      );
      return;
    }

    const uniqueOptNorms = new Set(rawOptions.map((o) => o.toLocaleLowerCase('tr-TR')));
    if (uniqueOptNorms.size !== rawOptions.length) {
      rejectionReasons.push(`${label}: Seçenekler birbirinden farklı olmalıdır.`);
      return;
    }

    const correctIndex = Number(obj.correct_index);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= requiredOptions) {
      rejectionReasons.push(
        `${label}: Doğru cevap indeksi 0–${requiredOptions - 1} aralığında tam sayı olmalıdır.`
      );
      return;
    }

    const shortExplanation = String(obj.short_explanation || '').trim();
    if (shortExplanation.length < 8) {
      rejectionReasons.push(`${label}: Kısa çözüm açıklaması boş olamaz.`);
      return;
    }

    const kazanimTag =
      String(obj.kazanim_tag || '').trim().slice(0, 120) ||
      `${params.examTrack} · MEB Kazanım Uyumlu`;

    const candidateNorm = normalizeQuestionFingerprint(questionText);
    let isDuplicate = false;
    let isNearDuplicate = false;
    let bestSimilarity = 0;
    let duplicateReason: string | null = null;

    for (const ref of [...existingNorms, ...seenBatchNorms]) {
      if (ref.norm && ref.norm === candidateNorm) {
        isDuplicate = true;
        bestSimilarity = 1;
        duplicateReason = 'Mevcut soru bankasında veya bu üretimde birebir aynı soru mevcut.';
        break;
      }
      const sim = computeQuestionTokenSimilarity(questionText, ref.text);
      if (sim > bestSimilarity) {
        bestSimilarity = sim;
      }
      if (sim >= 0.72) {
        isNearDuplicate = true;
        duplicateReason = `Mevcut bir soruya yüksek benzerlik (%${Math.round(sim * 100)}): "${ref.text.slice(0, 75)}${ref.text.length > 75 ? '…' : ''}"`;
      }
    }

    seenBatchNorms.push({ text: questionText, norm: candidateNorm });

    candidates.push({
      tempId: `ai-cand-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
      // CRITICAL: AI-generated questions are ALWAYS forced to MAHAFAZA_ORIGINAL (never OFFICIAL_*)
      source_type: 'MAHAFAZA_ORIGINAL',
      exam_track: params.examTrack,
      subject: params.subject,
      kazanim_tag: kazanimTag,
      difficulty: params.difficulty,
      question_text: questionText,
      options: rawOptions,
      correct_index: correctIndex,
      short_explanation: shortExplanation.slice(0, 420),
      isDuplicate,
      isNearDuplicate: !isDuplicate && isNearDuplicate,
      similarityScore: Number(bestSimilarity.toFixed(2)),
      duplicateReason,
    });
  });

  if (candidates.length === 0) {
    return {
      ok: false,
      error:
        rejectionReasons[0] ||
        'AI çıktısından doğrulamayı geçen soru elde edilemedi. Lütfen tekrar deneyin.',
    };
  }

  return {
    ok: true,
    candidates,
    rejectedCount: rejectionReasons.length,
    rejectionReasons,
  };
}
