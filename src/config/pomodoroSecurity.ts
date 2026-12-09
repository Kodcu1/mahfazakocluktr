export const POMODORO_MAX_SESSION_MINUTES = 180;
export const POMODORO_MAX_STALE_WINDOW_MS = 6 * 60 * 60 * 1000;

export interface PomodoroIntegrityInput {
  sessionId?: string | null;
  startedAtIso?: string | null;
  endedAtIso?: string | null;
  claimedMinutes?: number;
  minValidMinutes: number;
  existingSessionIds?: ReadonlySet<string> | string[];
  nowMs?: number;
}

export interface PomodoroIntegrityResult {
  ok: boolean;
  verifiedMinutes: number;
  isEligibleForXp: boolean;
  reason:
    | 'ok'
    | 'duplicate_session'
    | 'invalid_timestamps'
    | 'clock_tampered'
    | 'stale_session'
    | 'below_min_duration';
}

export function evaluatePomodoroSessionIntegrity(
  input: PomodoroIntegrityInput
): PomodoroIntegrityResult {
  const minValid = Math.max(5, Number(input.minValidMinutes) || 15);
  const existingSet = Array.isArray(input.existingSessionIds)
    ? new Set(input.existingSessionIds)
    : input.existingSessionIds;

  if (input.sessionId && existingSet && existingSet.has(input.sessionId)) {
    return {
      ok: false,
      verifiedMinutes: 0,
      isEligibleForXp: false,
      reason: 'duplicate_session',
    };
  }

  const startedMs = input.startedAtIso ? Date.parse(input.startedAtIso) : NaN;
  const endedMs = input.endedAtIso ? Date.parse(input.endedAtIso) : NaN;
  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();

  if (!Number.isFinite(startedMs) || !Number.isFinite(endedMs)) {
    return {
      ok: false,
      verifiedMinutes: 0,
      isEligibleForXp: false,
      reason: 'invalid_timestamps',
    };
  }

  // Reject future start or end timestamps beyond minor 30s skew
  if (startedMs > endedMs || startedMs > nowMs + 30_000 || endedMs > nowMs + 30_000) {
    return {
      ok: false,
      verifiedMinutes: 0,
      isEligibleForXp: false,
      reason: 'clock_tampered',
    };
  }

  const wallElapsedMs = endedMs - startedMs;
  if (wallElapsedMs > POMODORO_MAX_STALE_WINDOW_MS) {
    return {
      ok: false,
      verifiedMinutes: 0,
      isEligibleForXp: false,
      reason: 'stale_session',
    };
  }

  // Allow tiny timer precision tolerance (up to 15 seconds) when a countdown hits 00:00
  const wallMinutes = Math.min(
    POMODORO_MAX_SESSION_MINUTES,
    Math.max(0, Math.floor((wallElapsedMs + 15_000) / 60_000))
  );

  const claimed =
    typeof input.claimedMinutes === 'number' && Number.isFinite(input.claimedMinutes)
      ? Math.max(0, Math.round(input.claimedMinutes))
      : wallMinutes;

  const verifiedMinutes = Math.min(wallMinutes, claimed);

  if (verifiedMinutes < minValid) {
    return {
      ok: true,
      verifiedMinutes,
      isEligibleForXp: false,
      reason: 'below_min_duration',
    };
  }

  return {
    ok: true,
    verifiedMinutes,
    isEligibleForXp: true,
    reason: 'ok',
  };
}

export type PomodoroLifecycleTimerMode = 'pomodoro' | 'shortBreak' | 'longBreak' | 'custom';

export interface PomodoroCompanionPhaseState {
  phase: 'preparing' | 'focus' | 'paused' | 'short_break' | 'long_break' | 'completed' | 'cancelled';
  animationState:
    | 'idle'
    | 'celebration'
    | 'victory'
    | 'study_prepare'
    | 'study_write'
    | 'study_read'
    | 'study_think'
    | 'study_break_stretch'
    | 'study_break_drink';
  isAnimationPaused: boolean;
  activityLabel: string;
}

const FOCUS_POSE_CYCLE: Array<{
  anim: 'study_write' | 'study_read' | 'study_think';
  label: string;
}> = [
  { anim: 'study_write', label: 'Masada not alıp yazıyor' },
  { anim: 'study_write', label: 'Masada seninle çalışıyor' },
  { anim: 'study_read', label: 'Kitap ve sayfa inceliyor' },
  { anim: 'study_write', label: 'Odak bloğunda yazıyor' },
  { anim: 'study_think', label: 'Kısa süre düşünüyor' },
];

export function resolvePomodoroCompanionPhase(params: {
  mode: PomodoroLifecycleTimerMode;
  isRunning: boolean;
  remainingSeconds: number;
  totalSeconds: number;
  hasCompletedCelebration: boolean;
  wasCancelled: boolean;
  poseCycleStep?: number;
}): PomodoroCompanionPhaseState {
  const {
    mode,
    isRunning,
    remainingSeconds,
    totalSeconds,
    hasCompletedCelebration,
    wasCancelled,
    poseCycleStep = 0,
  } = params;

  if (hasCompletedCelebration) {
    return {
      phase: 'completed',
      animationState: 'celebration',
      isAnimationPaused: false,
      activityLabel: 'Oturum tamamlandı · Tebrik ediyor',
    };
  }

  if (wasCancelled) {
    return {
      phase: 'cancelled',
      animationState: 'idle',
      isAnimationPaused: false,
      activityLabel: 'Hazır · Normal duruşta',
    };
  }

  if (mode === 'shortBreak') {
    const useDrink = poseCycleStep % 2 === 1;
    return {
      phase: 'short_break',
      animationState: useDrink ? 'study_break_drink' : 'study_break_stretch',
      isAnimationPaused: !isRunning && remainingSeconds < totalSeconds,
      activityLabel:
        !isRunning && remainingSeconds < totalSeconds
          ? 'Kısa mola duraklatıldı'
          : useDrink
          ? 'Kısa mola · Su/çay içip dinleniyor'
          : 'Kısa mola · Ayakta esniyor',
    };
  }

  if (mode === 'longBreak') {
    const useDrink = poseCycleStep % 3 === 2;
    return {
      phase: 'long_break',
      animationState: useDrink ? 'study_break_drink' : 'study_break_stretch',
      isAnimationPaused: !isRunning && remainingSeconds < totalSeconds,
      activityLabel:
        !isRunning && remainingSeconds < totalSeconds
          ? 'Uzun mola duraklatıldı'
          : useDrink
          ? 'Uzun mola · İçecek molası ve nefes'
          : 'Uzun mola · Rahat esneme ve dinlenme',
    };
  }

  const slot = FOCUS_POSE_CYCLE[Math.abs(poseCycleStep) % FOCUS_POSE_CYCLE.length];

  if (isRunning) {
    return {
      phase: 'focus',
      animationState: slot.anim,
      isAnimationPaused: false,
      activityLabel: slot.label,
    };
  }

  if (remainingSeconds < totalSeconds) {
    return {
      phase: 'paused',
      animationState: slot.anim,
      isAnimationPaused: true,
      activityLabel: 'Duraklatıldı · Masada bekliyor',
    };
  }

  return {
    phase: 'preparing',
    animationState: 'study_prepare',
    isAnimationPaused: false,
    activityLabel: 'Masanın başında hazırlanıyor',
  };
}
