import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Volume2,
  VolumeX,
  Award,
  BookOpen,
  Clock,
  Maximize2,
  Minimize2,
  EyeOff,
  Eye,
  Sparkles,
  Square,
  Bell,
  NotebookPen,
  AlertTriangle,
  BarChart3,
  Trees,
  Gem,
  Flame,
  Zap,
  MessageSquare,
  MessageSquareOff,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  AnimationIntensity,
  CharacterAnimationState,
  CharacterAppearanceConfig,
  FocusCompanionKind,
  GameWorldConfig,
  PomodoroArenaConfig,
  PomodoroSession,
  StudentProfile,
  StudyLog,
  XpEconomyConfig,
} from '../../types';
import {
  AMBIENT_SOUND_OPTIONS,
  AmbientSoundType,
  focusAudioEngine,
} from '../../services/audioEngine';
import { getStudySubjectsForProfile } from '../../config/exams';
import {
  computeAcademicLevel,
  DEFAULT_GAME_WORLD_CONFIG_SNAPSHOT,
  getXpRuleByEventKey,
  normalizeGameWorldConfig,
} from '../../config/leagueAndXpConfig';
import {
  computeCharacterEvolutionRank,
  mergeCharacterCatalog,
  normalizeCharacterAppearance,
  resolveHeroDisplayName,
} from '../../config/fantasyAcademyCatalog';
import {
  evaluatePomodoroSessionIntegrity,
  resolvePomodoroCompanionPhase,
} from '../../config/pomodoroSecurity';
import { AcademyCharacter3DStage } from '../game/AcademyCharacter3DStage';

interface OdakOdasiViewProps {
  student: StudentProfile;
  sessions: PomodoroSession[];
  pomodoroConfig?: PomodoroArenaConfig;
  xpEconomyConfig?: XpEconomyConfig;
  gameWorldConfig?: GameWorldConfig;
  appearance?: CharacterAppearanceConfig;
  animationIntensity?: AnimationIntensity;
  canUseAdvancedStats?: boolean;
  onCompleteSession: (session: PomodoroSession) => void;
  onTransferToStudyLog?: (log: StudyLog) => Promise<{ ok: boolean; error?: string }> | void;
  onTalkToHero?: () => void;
}

type TimerMode = 'pomodoro' | 'shortBreak' | 'longBreak' | 'custom';
type CompanionKind = FocusCompanionKind;

const POMODORO_STORAGE_KEY = 'mahfaza_active_pomodoro_v1';
const POMODORO_SILENT_MODE_KEY = 'mahfaza_pomodoro_silent_mode_v1';
const TREND_SUBJECT_PALETTE = ['#0F766E', '#0EA5E9', '#DC2626', '#D97706', '#7C3AED', '#4B5563'];

const FOCUS_STUDY_NUDGES = [
  'Sadece önündeki çalışma bloğuna odaklan; ben de masada seninle çalışıyorum.',
  'Harika gidiyorsun; küçük adımlarla ilerlemek büyük fark yaratır.',
  'Anlamadığın bir yer olursa not al, molada birlikte üzerinden geçeriz.',
  'Düzenli nefes ve sakin tempo, verimli odaklanmanın anahtarıdır.',
];

const BREAK_STUDY_NUDGES = [
  'Kısa bir mola zamanı; suyunu içip omuzlarını rahatça esnetebilirsin.',
  'Gözlerini ekrandan ayırıp nefes al; dinlenmiş zihin bir sonraki bloğa daha güçlü başlar.',
];

interface PersistedPomodoroState {
  status: 'running' | 'paused';
  mode: TimerMode;
  customMinutes: number;
  subject: string;
  topic: string;
  endTimestampMs: number | null;
  remainingSeconds: number;
  totalSeconds: number;
  sessionId: string | null;
  startedAtIso: string | null;
  sessionToken?: string | null;
}

function loadPersistedPomodoro(): PersistedPomodoroState | null {
  try {
    const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedPomodoroState;
    if (!parsed || typeof parsed.totalSeconds !== 'number' || typeof parsed.remainingSeconds !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePersistedPomodoro(state: PersistedPomodoroState | null) {
  try {
    if (!state) {
      window.localStorage.removeItem(POMODORO_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function FocusCompanionSvg({
  kind,
  progressRatio,
  isBreakMode,
}: {
  kind: CompanionKind;
  progressRatio: number;
  isBreakMode: boolean;
}) {
  const pct = Math.max(0, Math.min(1, progressRatio));
  const stage =
    pct >= 0.99 ? 4 : pct >= 0.75 ? 3 : pct >= 0.5 ? 2 : pct >= 0.25 ? 1 : 0;

  const stageLabels =
    kind === 'tree'
      ? ['Tohum', 'Filiz', 'Genç Fidan', 'Gelişen Çınar', 'Tamamlanmış Altın Taç']
      : kind === 'fire'
      ? ['Kıvılcım', 'Sıcak Kor', 'Yükselen Alev', 'Mavi Odak Ateşi', 'Sönmez Meşale']
      : kind === 'energy'
      ? ['Statik Yük', 'Akım Dalgası', 'Plazma Halkası', 'Yüksek Voltaj', 'Tam Rezonans']
      : ['Ham Çekirdek', 'Işık Filizi', 'Enerji Kuvarsı', 'Kuzgun Kristali', 'Tam Şarjlı Kristal'];

  return (
    <div className="flex flex-col items-center justify-center gap-1.5">
      <svg
        width="108"
        height="108"
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={stageLabels[stage]}
        className="select-none"
      >
        <defs>
          <radialGradient id="aq-aura" cx="50%" cy="55%" r="50%">
            <stop
              offset="0%"
              stopColor={
                isBreakMode
                  ? '#14B8A6'
                  : kind === 'fire'
                  ? '#F97316'
                  : kind === 'energy'
                  ? '#8B5CF6'
                  : '#0EA5E9'
              }
              stopOpacity="0.28"
            />
            <stop offset="100%" stopColor="#0F766E" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="64" r="48" fill="url(#aq-aura)" />
        {/* Ground pedestal */}
        <ellipse cx="60" cy="100" rx="34" ry="7" fill="#0F766E" fillOpacity="0.22" />
        <ellipse cx="60" cy="99" rx="24" ry="4" fill="#14B8A6" fillOpacity="0.35" />

        {kind === 'tree' ? (
          <>
            {stage === 0 && (
              <path
                d="M60 82C65 82 68 87 68 92C68 96 64 99 60 99C56 99 52 96 52 92C52 87 55 82 60 82Z"
                fill="#10B981"
                stroke="#A7F3D0"
                strokeWidth="1.5"
              />
            )}
            {stage >= 1 && (
              <path
                d={
                  stage === 1
                    ? 'M60 99V74'
                    : stage === 2
                    ? 'M60 99V58M60 76L49 67M60 72L71 63'
                    : 'M60 99V46M60 74L44 60M60 66L76 54M60 56L50 44'
                }
                stroke="#92400E"
                strokeWidth={stage >= 3 ? 6 : 4}
                strokeLinecap="round"
              />
            )}
            {stage === 1 && (
              <>
                <ellipse cx="52" cy="70" rx="8" ry="5" transform="rotate(-24 52 70)" fill="#34D399" />
                <ellipse cx="68" cy="70" rx="8" ry="5" transform="rotate(24 68 70)" fill="#10B981" />
              </>
            )}
            {stage === 2 && (
              <>
                <circle cx="60" cy="52" r="17" fill="#10B981" fillOpacity="0.88" />
                <circle cx="48" cy="61" r="11" fill="#34D399" fillOpacity="0.85" />
                <circle cx="72" cy="60" r="11" fill="#059669" fillOpacity="0.9" />
              </>
            )}
            {stage >= 3 && (
              <>
                <circle cx="60" cy="43" r="22" fill="#059669" />
                <circle cx="43" cy="55" r="16" fill="#10B981" />
                <circle cx="77" cy="54" r="16" fill="#10B981" />
                <circle cx="60" cy="36" r="14" fill="#34D399" />
              </>
            )}
            {stage === 4 && (
              <>
                <circle cx="46" cy="44" r="3.5" fill="#FBBF24" />
                <circle cx="72" cy="42" r="3.5" fill="#FBBF24" />
                <circle cx="60" cy="27" r="4" fill="#FDE047" />
                <circle cx="53" cy="55" r="3" fill="#FDE047" />
                <circle cx="74" cy="58" r="3" fill="#FBBF24" />
              </>
            )}
          </>
        ) : kind === 'fire' ? (
          <>
            <path
              d={
                stage === 0
                  ? 'M60 76C66 83 68 90 60 97C52 90 54 83 60 76Z'
                  : stage === 1
                  ? 'M60 58C72 72 74 88 60 98C46 88 48 72 60 58Z'
                  : stage === 2
                  ? 'M60 40C78 60 80 86 60 98C40 86 42 60 60 40Z'
                  : 'M60 22C84 50 86 84 60 98C34 84 36 50 60 22Z'
              }
              fill={stage >= 3 ? '#F97316' : '#FB923C'}
              stroke="#FED7AA"
              strokeWidth="1.5"
            />
            {stage >= 2 && (
              <path
                d={
                  stage >= 3
                    ? 'M60 42C72 60 72 84 60 95C48 84 48 60 60 42Z'
                    : 'M60 56C68 70 68 86 60 95C52 86 52 70 60 56Z'
                }
                fill="#FDE047"
              />
            )}
            {stage === 4 && (
              <>
                <circle cx="42" cy="48" r="3" fill="#FDE047" />
                <circle cx="78" cy="44" r="3" fill="#FB923C" />
                <circle cx="60" cy="18" r="3.5" fill="#FEF08A" />
              </>
            )}
          </>
        ) : kind === 'energy' ? (
          <>
            <circle
              cx="60"
              cy="64"
              r={stage === 0 ? 12 : stage === 1 ? 18 : stage === 2 ? 24 : 30}
              fill="#7C3AED"
              fillOpacity="0.28"
              stroke="#A78BFA"
              strokeWidth="2"
            />
            {stage >= 2 && (
              <circle
                cx="60"
                cy="64"
                r={stage >= 3 ? 20 : 14}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            )}
            <polygon
              points={
                stage === 0
                  ? '62,54 54,66 61,66 58,76 67,63 60,63'
                  : '65,36 47,64 59,64 53,90 74,58 61,58'
              }
              fill={stage === 4 ? '#FDE047' : '#38BDF8'}
              stroke="#E0F2FE"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {stage === 4 && (
              <>
                <circle cx="32" cy="52" r="3" fill="#38BDF8" />
                <circle cx="88" cy="52" r="3" fill="#FDE047" />
                <circle cx="60" cy="24" r="3.5" fill="#A78BFA" />
              </>
            )}
          </>
        ) : (
          <>
            {/* Academic Energy Crystal evolving across 5 stages */}
            <polygon
              points={
                stage === 0
                  ? '60,72 70,86 60,98 50,86'
                  : stage === 1
                  ? '60,54 74,78 60,98 46,78'
                  : stage === 2
                  ? '60,38 78,70 60,98 42,70'
                  : '60,24 82,66 60,98 38,66'
              }
              fill={stage === 4 ? '#38BDF8' : '#0EA5E9'}
              fillOpacity="0.85"
              stroke={stage === 4 ? '#FDE047' : '#BAE6FD'}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {stage >= 2 && (
              <>
                <polygon
                  points="36,68 46,78 40,94 29,82"
                  fill="#7C3AED"
                  fillOpacity="0.78"
                  stroke="#DDD6FE"
                  strokeWidth="1.2"
                />
                <polygon
                  points="84,68 91,82 80,94 74,78"
                  fill="#7C3AED"
                  fillOpacity="0.78"
                  stroke="#DDD6FE"
                  strokeWidth="1.2"
                />
              </>
            )}
            {stage >= 3 && (
              <polygon
                points="60,24 82,66 60,64"
                fill="#E0F2FE"
                fillOpacity="0.48"
              />
            )}
            {stage === 4 && (
              <>
                <circle cx="60" cy="18" r="3.5" fill="#FDE047" />
                <circle cx="30" cy="52" r="2.5" fill="#7DD3FC" />
                <circle cx="90" cy="50" r="2.5" fill="#FDE047" />
              </>
            )}
          </>
        )}
      </svg>
      <span className="text-[11px] font-bold text-[#0F766E] student-dark:text-sky-300">
        {stageLabels[stage]}
      </span>
    </div>
  );
}

export function OdakOdasiView({
  student,
  sessions,
  pomodoroConfig,
  xpEconomyConfig,
  gameWorldConfig,
  appearance,
  animationIntensity = 'standard',
  canUseAdvancedStats = true,
  onCompleteSession,
  onTransferToStudyLog,
  onTalkToHero,
}: OdakOdasiViewProps) {
  const cfg = pomodoroConfig || DEFAULT_GAME_WORLD_CONFIG_SNAPSHOT.pomodoro;
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const catalog = useMemo(() => mergeCharacterCatalog(gw.characterCatalog), [gw.characterCatalog]);
  const normalizedAppearance = useMemo(
    () => (appearance ? normalizeCharacterAppearance(appearance) : null),
    [appearance]
  );
  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );
  const evolution = useMemo(
    () =>
      computeCharacterEvolutionRank({
        earnedXpTotal: student.earned_xp_total,
        ownedPaidOrMilestoneCount: 0,
      }),
    [student.earned_xp_total]
  );
  const presetMinutesList = useMemo(
    () => (cfg.presetMinutes && cfg.presetMinutes.length > 0 ? cfg.presetMinutes : [25, 40, 50, 60]),
    [cfg.presetMinutes]
  );
  const pomodoroRule = useMemo(
    () => getXpRuleByEventKey(xpEconomyConfig, 'pomodoro_complete'),
    [xpEconomyConfig]
  );
  const effectiveXpReward =
    pomodoroRule?.active === false ? 0 : (pomodoroRule?.xpAmount ?? cfg.xpReward ?? 25);
  const effectiveSeasonPoints =
    pomodoroRule?.active === false
      ? 0
      : typeof pomodoroRule?.seasonPoints === 'number'
      ? pomodoroRule.seasonPoints
      : cfg.seasonPointsReward ?? effectiveXpReward;
  const minValidMinutes = Math.max(5, cfg.minValidMinutes || 15);
  const todayIso = new Date().toISOString().split('T')[0];
  const todayCompletedCount = useMemo(
    () =>
      sessions.filter(
        (s) => s.completed && (s.ended_at || s.started_at || '').startsWith(todayIso)
      ).length,
    [sessions, todayIso]
  );
  const dailyCapReached =
    cfg.dailySessionLimit > 0 && todayCompletedCount >= cfg.dailySessionLimit;

  const subjects = useMemo(
    () => getStudySubjectsForProfile(student.exam_type, student.ayt_field),
    [student.exam_type, student.ayt_field]
  );

  const initialSaved = useMemo(() => loadPersistedPomodoro(), []);
  const defaultFocusMins = presetMinutesList[0] || 25;

  const [mode, setMode] = useState<TimerMode>(initialSaved?.mode || 'pomodoro');
  const [selectedFocusMinutes, setSelectedFocusMinutes] = useState<number>(defaultFocusMins);
  const [companionDisplayMode, setCompanionDisplayMode] = useState<'hero' | 'symbol'>(
    normalizedAppearance ? 'hero' : 'symbol'
  );
  const [companionKind, setCompanionKind] = useState<CompanionKind>(
    cfg.defaultCompanion || 'crystal'
  );
  const [nudgeIndex, setNudgeIndex] = useState(0);
  const [customMinutes, setCustomMinutes] = useState(initialSaved?.customMinutes || 40);
  const [totalSeconds, setTotalSeconds] = useState(
    initialSaved?.totalSeconds || defaultFocusMins * 60
  );
  const [remainingSeconds, setRemainingSeconds] = useState(() => {
    if (!initialSaved) return defaultFocusMins * 60;
    if (initialSaved.status === 'running' && initialSaved.endTimestampMs) {
      return Math.max(0, Math.ceil((initialSaved.endTimestampMs - Date.now()) / 1000));
    }
    return Math.max(0, initialSaved.remainingSeconds);
  });
  const [isRunning, setIsRunning] = useState(() => {
    if (!initialSaved) return false;
    return Boolean(
      initialSaved.status === 'running' &&
        initialSaved.endTimestampMs &&
        initialSaved.endTimestampMs > Date.now()
    );
  });

  const [subject, setSubject] = useState(
    initialSaved?.subject || subjects[0]?.name || 'Matematik'
  );
  const [topic, setTopic] = useState(
    initialSaved?.topic || subjects[0]?.sampleTopics[0] || 'Genel Çalışma'
  );
  const [ambientSound, setAmbientSound] = useState<AmbientSoundType>('none');
  const [volume, setVolume] = useState(0.35);

  const [fullscreenFocus, setFullscreenFocus] = useState(false);
  const [hideDistractions, setHideDistractions] = useState(false);
  const [silentStudyMode, setSilentStudyMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(POMODORO_SILENT_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [bubbleDismissed, setBubbleDismissed] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);
  const [poseCycleStep, setPoseCycleStep] = useState(0);
  const [breakAlert, setBreakAlert] = useState<string | null>(null);
  const [celebrationSession, setCelebrationSession] = useState<PomodoroSession | null>(null);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const [transferredIds, setTransferredIds] = useState<Record<string, boolean>>({});
  const [transferBusyId, setTransferBusyId] = useState<string | null>(null);
  const [transferFeedback, setTransferFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const endTimestampRef = useRef<number | null>(
    initialSaved?.status === 'running' ? initialSaved.endTimestampMs : null
  );
  const startedAtIsoRef = useRef<string | null>(initialSaved?.startedAtIso || null);
  const sessionIdRef = useRef<string | null>(initialSaved?.sessionId || null);
  const sessionTokenRef = useRef<string | null>(initialSaved?.sessionToken || null);

  useEffect(() => {
    const matched = subjects.find((s) => s.name === subject) || subjects[0];
    if (matched) {
      if (matched.name !== subject && !initialSaved) setSubject(matched.name);
      if (
        !initialSaved &&
        matched.sampleTopics.length > 0 &&
        !matched.sampleTopics.includes(topic)
      ) {
        setTopic(matched.sampleTopics[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects]);

  useEffect(() => {
    return () => {
      focusAudioEngine.stop();
    };
  }, []);

  const persistCurrentState = useCallback(
    (
      nextStatus: 'running' | 'paused',
      nextRemaining: number,
      nextEndTs: number | null,
      overrideMode?: TimerMode,
      overrideTotal?: number
    ) => {
      savePersistedPomodoro({
        status: nextStatus,
        mode: overrideMode ?? mode,
        customMinutes,
        subject,
        topic,
        endTimestampMs: nextEndTs,
        remainingSeconds: nextRemaining,
        totalSeconds: overrideTotal ?? totalSeconds,
        sessionId: sessionIdRef.current,
        startedAtIso: startedAtIsoRef.current,
        sessionToken: sessionTokenRef.current,
      });
    },
    [mode, customMinutes, subject, topic, totalSeconds]
  );

  const toggleFullscreenFocus = async () => {
    const next = !fullscreenFocus;
    setFullscreenFocus(next);
    try {
      if (next && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Graceful fallback inside sandboxed iframes
    }
  };

  const finishSession = useCallback(
    (manualFinish: boolean, endedAtOverrideIso?: string) => {
      setIsRunning(false);
      endTimestampRef.current = null;
      savePersistedPomodoro(null);

      if (mode !== 'pomodoro' && mode !== 'custom') {
        focusAudioEngine.playCompletionChime();
        setBreakAlert('Mola süren doldu! Yeni bir odak oturumuna hazır olduğunda başlatabilirsin.');
        setCompletionBanner('Mola tamamlandı. Yeni odak oturumuna başlayabilirsiniz.');
        return;
      }

      const endedAtIso = endedAtOverrideIso || new Date().toISOString();
      const startedAtIso = startedAtIsoRef.current || endedAtIso;
      const elapsedSeconds = totalSeconds - remainingSeconds;
      const claimedMinutes = manualFinish
        ? Math.floor(elapsedSeconds / 60)
        : Math.max(Math.round(totalSeconds / 60), Math.floor(elapsedSeconds / 60));

      const currentSessionId = sessionIdRef.current || `pomo-${Date.now()}`;
      const existingIds = new Set(sessions.map((s) => s.id));
      const integrity = evaluatePomodoroSessionIntegrity({
        sessionId: currentSessionId,
        startedAtIso,
        endedAtIso,
        claimedMinutes,
        minValidMinutes,
        existingSessionIds: existingIds,
      });

      const actualMinutes = integrity.verifiedMinutes;
      const isValidForXp = integrity.ok && integrity.isEligibleForXp;
      const xpEarned = isValidForXp && !dailyCapReached ? effectiveXpReward : 0;

      const token = sessionTokenRef.current;
      sessionTokenRef.current = null;
      if (token) {
        void fetch('/api/pomodoro/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionToken: token,
            sessionId: currentSessionId,
            startedAtIso,
            endedAtIso,
            claimedMinutes,
            minValidMinutes,
          }),
        }).catch(() => undefined);
      }

      const sessionRecord: PomodoroSession = {
        id: currentSessionId,
        subject,
        topic: topic.trim() || 'Genel Çalışma',
        started_at: startedAtIso,
        ended_at: endedAtIso,
        planned_minutes: Math.round(totalSeconds / 60),
        actual_minutes: Math.max(1, actualMinutes),
        completed: isValidForXp || !manualFinish,
        xp_earned: xpEarned,
      };

      if (!manualFinish) {
        focusAudioEngine.playCompletionChime();
      }

      onCompleteSession(sessionRecord);
      sessionIdRef.current = null;
      startedAtIsoRef.current = null;
      setCelebrationSession(sessionRecord);
      setBreakAlert(
        `Odak oturumu tamamlandı! Şimdi ${cfg.shortBreakMinutes} dakikalık kısa molaya geçebilirsin.`
      );

      setCompletionBanner(
        xpEarned > 0
          ? `Tebrikler! ${subject} (${sessionRecord.topic}) odak oturumu tamamlandı ve +${xpEarned} XP (+${effectiveSeasonPoints} Sezon) kazanıldı.`
          : !integrity.ok
          ? 'Oturum zaman doğrulamasını geçemediği için XP tanımlanmadı.'
          : dailyCapReached
          ? `Oturum kaydedildi. Günlük ${cfg.dailySessionLimit} geçerli odak XP sınırına ulaşıldı.`
          : `Oturum kaydedildi. Geçerli odak XP kazanımı için en az ${minValidMinutes} dakikalık kesintisiz gerçek çalışma gereklidir.`
      );
    },
    [
      mode,
      totalSeconds,
      remainingSeconds,
      minValidMinutes,
      dailyCapReached,
      effectiveXpReward,
      effectiveSeasonPoints,
      cfg.shortBreakMinutes,
      cfg.dailySessionLimit,
      subject,
      topic,
      sessions,
      onCompleteSession,
    ]
  );

  // Persist silent study toggle
  useEffect(() => {
    try {
      window.localStorage.setItem(POMODORO_SILENT_MODE_KEY, String(silentStudyMode));
    } catch {
      // ignore storage errors
    }
  }, [silentStudyMode]);

  // Rotate calm study nudges every 90 seconds & advance realistic study/break poses smoothly
  useEffect(() => {
    if (!isRunning) return;
    const nudgeTimer = window.setInterval(() => {
      setNudgeIndex((i) => i + 1);
      setBubbleDismissed(false);
    }, 90_000);
    const poseIntervalMs = mode === 'shortBreak' || mode === 'longBreak' ? 16_000 : 22_000;
    const poseTimer = window.setInterval(() => {
      setPoseCycleStep((s) => s + 1);
    }, poseIntervalMs);
    return () => {
      window.clearInterval(nudgeTimer);
      window.clearInterval(poseTimer);
    };
  }, [isRunning, mode]);

  // Hardened mount recovery: never blindly grant XP from tampered/stale localStorage
  useEffect(() => {
    if (
      initialSaved &&
      initialSaved.status === 'running' &&
      initialSaved.endTimestampMs &&
      initialSaved.endTimestampMs <= Date.now()
    ) {
      const recoveryEndIso = new Date(initialSaved.endTimestampMs).toISOString();
      const recoveryDelayMs = Date.now() - initialSaved.endTimestampMs;
      const check = evaluatePomodoroSessionIntegrity({
        sessionId: initialSaved.sessionId,
        startedAtIso: initialSaved.startedAtIso,
        endedAtIso: recoveryEndIso,
        claimedMinutes: Math.round(initialSaved.totalSeconds / 60),
        minValidMinutes,
        existingSessionIds: new Set(sessions.map((s) => s.id)),
      });

      if (check.ok && check.isEligibleForXp && recoveryDelayMs <= 30 * 60_000) {
        finishSession(false, recoveryEndIso);
      } else {
        savePersistedPomodoro(null);
        sessionIdRef.current = null;
        startedAtIsoRef.current = null;
        sessionTokenRef.current = null;
        endTimestampRef.current = null;
        setIsRunning(false);
        setRemainingSeconds(totalSeconds);
        setCompletionBanner(
          'Önceki yarım kalmış oturum geçerlilik süresi dışında kaldığı için XP eklenmeden sıfırlandı.'
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      if (!endTimestampRef.current) return;
      const diffMs = endTimestampRef.current - Date.now();
      const secs = Math.max(0, Math.ceil(diffMs / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0) {
        finishSession(false);
      }
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [isRunning, finishSession]);

  const handleStartOrResume = () => {
    setCompletionBanner(null);
    setBreakAlert(null);
    setCelebrationSession(null);
    setWasCancelled(false);
    setBubbleDismissed(false);
    if (!sessionIdRef.current) {
      setPoseCycleStep(0);
      const newSessionId = `pomo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      sessionIdRef.current = newSessionId;
      startedAtIsoRef.current = new Date().toISOString();
      if (mode === 'pomodoro' || mode === 'custom') {
        void fetch('/api/pomodoro/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: newSessionId,
            plannedMinutes: Math.round(totalSeconds / 60),
            userId: student.id,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data && typeof data.sessionToken === 'string') {
              sessionTokenRef.current = data.sessionToken;
            }
          })
          .catch(() => undefined);
      }
    }
    const nextEnd = Date.now() + remainingSeconds * 1000;
    endTimestampRef.current = nextEnd;
    setIsRunning(true);
    persistCurrentState('running', remainingSeconds, nextEnd);
  };

  const handlePause = () => {
    let pausedRemaining = remainingSeconds;
    if (endTimestampRef.current) {
      pausedRemaining = Math.max(0, Math.ceil((endTimestampRef.current - Date.now()) / 1000));
      setRemainingSeconds(pausedRemaining);
    }
    endTimestampRef.current = null;
    setIsRunning(false);
    persistCurrentState('paused', pausedRemaining, null);
  };

  const switchMode = (nextMode: TimerMode, minsOverride?: number) => {
    const cancelledOngoing =
      nextMode === mode &&
      typeof minsOverride === 'undefined' &&
      (Boolean(sessionIdRef.current) || isRunning || remainingSeconds < totalSeconds);
    setIsRunning(false);
    endTimestampRef.current = null;
    sessionIdRef.current = null;
    startedAtIsoRef.current = null;
    sessionTokenRef.current = null;
    savePersistedPomodoro(null);
    setCompletionBanner(null);
    setBreakAlert(null);
    setCelebrationSession(null);
    setWasCancelled(cancelledOngoing);
    setBubbleDismissed(false);
    setPoseCycleStep(0);
    setMode(nextMode);

    if (nextMode === 'pomodoro' && typeof minsOverride === 'number') {
      setSelectedFocusMinutes(minsOverride);
    }

    const mins =
      nextMode === 'pomodoro'
        ? minsOverride ?? selectedFocusMinutes
        : nextMode === 'shortBreak'
        ? Math.max(1, cfg.shortBreakMinutes || 5)
        : nextMode === 'longBreak'
        ? Math.max(5, cfg.longBreakMinutes || 15)
        : minsOverride ?? customMinutes;

    const secs = Math.max(1, mins) * 60;
    setTotalSeconds(secs);
    setRemainingSeconds(secs);
  };

  const handleSubjectChange = (nextSubj: string) => {
    setSubject(nextSubj);
    const matched = subjects.find((s) => s.name === nextSubj);
    if (matched && matched.sampleTopics.length > 0) {
      setTopic(matched.sampleTopics[0]);
    }
  };

  const handleTransferSessionToLog = async (session: PomodoroSession) => {
    if (!onTransferToStudyLog || transferredIds[session.id] || transferBusyId) return;
    setTransferFeedback(null);
    setTransferBusyId(session.id);

    const startTime = new Date(session.started_at).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const endTime = new Date(session.ended_at).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const newLog: StudyLog = {
      id: `log-pomo-${session.id}`,
      student_id: student.id,
      title: `Odak Odası · ${session.subject}`,
      date: new Date(session.ended_at).toISOString().split('T')[0],
      start_time: startTime,
      end_time: endTime,
      subject: session.subject,
      topic: session.topic || 'Odak Çalışması',
      solved_questions: 0,
      duration_minutes: Math.max(1, session.actual_minutes),
      efficiency: 4,
      difficulty: 'Orta',
      notes: `Odak Odası'ndaki ${session.actual_minutes} dakikalık Pomodoro oturumundan tek tıkla aktarıldı.`,
      xp_earned: 0,
      review_status: 'İnceleniyor',
      created_at: new Date().toISOString(),
    };

    const res = await onTransferToStudyLog(newLog);
    setTransferBusyId(null);

    if (res && res.ok === false) {
      setTransferFeedback({
        type: 'error',
        text: res.error || 'Oturum çalışma kaydına aktarılamadı.',
      });
      return;
    }

    setTransferredIds((prev) => ({ ...prev, [session.id]: true }));
    const studyRule = getXpRuleByEventKey(xpEconomyConfig, 'study_log_approval');
    const studyApprovalXp = studyRule && studyRule.active ? Math.max(0, studyRule.xpAmount) : 0;
    setTransferFeedback({
      type: 'success',
      text:
        studyApprovalXp > 0
          ? `"${session.subject} · ${session.topic}" oturumu Çalışma Kayıtları'na iletildi. Koç onayladığında +${studyApprovalXp} XP kazanılır.`
          : `"${session.subject} · ${session.topic}" oturumu Çalışma Kayıtları'na iletildi.`,
    });
  };

  const handleSelectSound = (type: AmbientSoundType) => {
    setAmbientSound(type);
    focusAudioEngine.setVolume(volume);
    focusAudioEngine.play(type);
  };

  const handleStopSound = () => {
    focusAudioEngine.stop();
    setAmbientSound('none');
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    focusAudioEngine.setVolume(v);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const focusTrends = useMemo(() => {
    const dayMap = new Map<string, { minutes: number; count: number }>();
    const today = new Date();
    const last7Days: Array<{ dateKey: string; label: string; minutes: number; count: number }> = [];

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const dateKey = d.toISOString().split('T')[0];
      const weekday = d.toLocaleDateString('tr-TR', { weekday: 'short' });
      const dayMonth = d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
      dayMap.set(dateKey, { minutes: 0, count: 0 });
      last7Days.push({
        dateKey,
        label: `${weekday} ${dayMonth}`,
        minutes: 0,
        count: 0,
      });
    }

    const subjectMap = new Map<string, { minutes: number; count: number }>();
    let totalMinutesAll = 0;

    sessions.forEach((s) => {
      const mins = Math.max(0, Number(s.actual_minutes) || 0);
      totalMinutesAll += mins;
      const rawDate = (s.ended_at || s.started_at || '').slice(0, 10);
      if (dayMap.has(rawDate)) {
        const prev = dayMap.get(rawDate)!;
        dayMap.set(rawDate, { minutes: prev.minutes + mins, count: prev.count + 1 });
      }
      const subj = s.subject || 'Genel';
      const prevSubj = subjectMap.get(subj) || { minutes: 0, count: 0 };
      subjectMap.set(subj, { minutes: prevSubj.minutes + mins, count: prevSubj.count + 1 });
    });

    const dailySeries = last7Days.map((item) => {
      const agg = dayMap.get(item.dateKey) || { minutes: 0, count: 0 };
      return {
        ...item,
        minutes: agg.minutes,
        count: agg.count,
      };
    });

    const weeklyTotalMinutes = dailySeries.reduce((acc, d) => acc + d.minutes, 0);

    const subjectTotals = Array.from(subjectMap.entries())
      .map(([subjName, vals]) => ({
        subject: subjName,
        minutes: vals.minutes,
        count: vals.count,
      }))
      .sort((a, b) => b.minutes - a.minutes);

    return {
      dailySeries,
      subjectTotals,
      weeklyTotalMinutes,
      totalMinutesAll,
    };
  }, [sessions]);

  const progressRatio = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);
  const isBreakMode = mode === 'shortBreak' || mode === 'longBreak';
  const companionPhase = resolvePomodoroCompanionPhase({
    mode,
    isRunning,
    remainingSeconds,
    totalSeconds,
    hasCompletedCelebration: Boolean(celebrationSession),
    wasCancelled,
    poseCycleStep,
  });
  const activeSubjectTopics =
    subjects.find((s) => s.name === subject)?.sampleTopics || ['Genel Çalışma'];

  const timerSurface = (
    <div
      className={`${
        fullscreenFocus
          ? 'fixed inset-0 z-50 flex flex-col justify-center overflow-y-auto p-5 sm:p-10 bg-[#F9FAFB] student-dark:bg-[#0B1020]'
          : 'rounded-2xl p-6 sm:p-9 border border-[#E5E7EB] student-dark:border-slate-700/60'
      } text-center relative overflow-hidden transition-colors duration-300 ${
        isBreakMode
          ? 'bg-[#F0FDFA] student-dark:bg-[#0D1E2C]'
          : 'bg-white student-dark:bg-[#131B2E]'
      }`}
    >
      <div className="relative z-10 max-w-3xl mx-auto w-full space-y-6">
        {/* Top Focus Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
            {student.exam_type} Odak Odası · {isBreakMode ? 'Dinlenme' : subject}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] p-0.5 border border-[#E5E7EB] student-dark:border-slate-700">
              <button
                type="button"
                onClick={() => setCompanionKind('crystal')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                  companionKind === 'crystal'
                    ? 'bg-white student-dark:bg-sky-500 text-[#0F766E] student-dark:text-slate-950'
                    : 'text-[#6B7280] student-dark:text-slate-300'
                }`}
              >
                <Gem className="w-3 h-3" /> Kristal
              </button>
              <button
                type="button"
                onClick={() => setCompanionKind('tree')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                  companionKind === 'tree'
                    ? 'bg-white student-dark:bg-emerald-500 text-[#0F766E] student-dark:text-slate-950'
                    : 'text-[#6B7280] student-dark:text-slate-300'
                }`}
              >
                <Trees className="w-3 h-3" /> Ağaç
              </button>
              <button
                type="button"
                onClick={() => setCompanionKind('fire')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                  companionKind === 'fire'
                    ? 'bg-white student-dark:bg-orange-500 text-[#C2410C] student-dark:text-slate-950'
                    : 'text-[#6B7280] student-dark:text-slate-300'
                }`}
              >
                <Flame className="w-3 h-3" /> Ateş
              </button>
              <button
                type="button"
                onClick={() => setCompanionKind('energy')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                  companionKind === 'energy'
                    ? 'bg-white student-dark:bg-violet-500 text-[#6D28D9] student-dark:text-white'
                    : 'text-[#6B7280] student-dark:text-slate-300'
                }`}
              >
                <Zap className="w-3 h-3" /> Enerji
              </button>
            </div>
            {!fullscreenFocus && (
              <button
                type="button"
                onClick={() => setHideDistractions((v) => !v)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] border border-[#E5E7EB] student-dark:border-slate-700 text-[#6B7280] student-dark:text-slate-300 hover:text-[#111827] student-dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                {hideDistractions ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {hideDistractions ? 'Tüm Ekranı Göster' : 'Sade Görünüm'}
              </button>
            )}
            <button
              type="button"
              onClick={toggleFullscreenFocus}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] border border-[#E5E7EB] student-dark:border-slate-700 text-[#6B7280] student-dark:text-slate-300 hover:text-[#111827] student-dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
            >
              {fullscreenFocus ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" /> Tam Ekrandan Çık
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" /> Tam Ekran Odak Modu
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mode Selector (Driven by Super Admin Pomodoro Arena Config) */}
        <div className="inline-flex flex-wrap justify-center bg-[#F3F4F6] student-dark:bg-[#0B1020] p-1.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 gap-1.5">
          {presetMinutesList.map((mins) => {
            const isSelected = mode === 'pomodoro' && selectedFocusMinutes === mins;
            return (
              <button
                key={`preset-${mins}`}
                type="button"
                onClick={() => switchMode('pomodoro', mins)}
                className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap tabular-nums ${
                  isSelected
                    ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold'
                    : 'text-[#6B7280] student-dark:text-slate-300 hover:bg-white student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
                }`}
              >
                {mins} dk Odak
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => switchMode('shortBreak')}
            className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap tabular-nums ${
              mode === 'shortBreak'
                ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold'
                : 'text-[#6B7280] student-dark:text-slate-300 hover:bg-white student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            {cfg.shortBreakMinutes} dk Mola
          </button>
          <button
            type="button"
            onClick={() => switchMode('longBreak')}
            className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap tabular-nums ${
              mode === 'longBreak'
                ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold'
                : 'text-[#6B7280] student-dark:text-slate-300 hover:bg-white student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            {cfg.longBreakMinutes} dk Uzun Mola
          </button>
          {cfg.allowCustomMinutes !== false && (
            <button
              type="button"
              onClick={() => switchMode('custom')}
              className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                mode === 'custom'
                  ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold'
                  : 'text-[#6B7280] student-dark:text-slate-300 hover:bg-white student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
              }`}
            >
              Özel Süre
            </button>
          )}
        </div>

        {mode === 'custom' && cfg.allowCustomMinutes !== false && !isRunning && (
          <div className="flex items-center justify-center gap-3 text-xs">
            <label htmlFor="custom-mins" className="text-[#6B7280] student-dark:text-slate-300 font-medium">
              Özel Süre (dk):
            </label>
            <input
              id="custom-mins"
              type="number"
              min={minValidMinutes}
              max={120}
              value={customMinutes}
              onChange={(e) => {
                const val = Math.max(5, Math.min(120, parseInt(e.target.value, 10) || 25));
                setCustomMinutes(val);
                switchMode('custom', val);
              }}
              className="w-20 px-3 py-1.5 rounded-lg bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-white text-center font-mono tabular-nums focus:outline-none focus:border-[#0F766E] student-dark:focus:border-sky-400"
            />
          </div>
        )}

        {/* Timer Ring + Evolving Companion Visual */}
        <div className="flex flex-col md:flex-row items-center justify-center gap-6 sm:gap-10">
          <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center shrink-0">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
              <circle
                cx="130"
                cy="130"
                r={radius}
                stroke="currentColor"
                className="text-[#E5E7EB] student-dark:text-slate-700/70"
                strokeWidth="9"
                fill="transparent"
              />
              <circle
                cx="130"
                cy="130"
                r={radius}
                stroke="currentColor"
                className={`${
                  isBreakMode
                    ? 'text-[#0F766E] student-dark:text-emerald-400'
                    : 'text-[#0F766E] student-dark:text-sky-400'
                } transition-all duration-500 motion-reduce:transition-none`}
                strokeWidth="9"
                strokeLinecap="round"
                fill="transparent"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
              <span className="text-[11px] uppercase tracking-wider text-[#6B7280] student-dark:text-slate-400 font-semibold truncate max-w-full">
                {isBreakMode ? 'Dinlenme Modu' : `${subject} · ${topic}`}
              </span>
              <div className="text-4xl sm:text-5xl font-extrabold font-mono tabular-nums tracking-tight text-[#111827] student-dark:text-white mt-1">
                {formatTime(remainingSeconds)}
              </div>
              <span className="text-[11px] text-[#6B7280] student-dark:text-slate-400 mt-1 tabular-nums">
                %{Math.round(progressRatio * 100)} tamamlandı
              </span>
            </div>
          </div>

          <div
            className={`p-3.5 rounded-2xl bg-[#F9FAFB] student-dark:bg-[#0B1020]/70 border border-[#E5E7EB] student-dark:border-slate-700/70 w-full max-w-[335px] space-y-2.5 ${
              animationIntensity !== 'off' && progressRatio >= 0.99
                ? 'ring-2 ring-amber-400/60'
                : ''
            }`}
          >
            {normalizedAppearance && (
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-slate-200/70 student-dark:bg-slate-800/80 p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setCompanionDisplayMode('hero')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      companionDisplayMode === 'hero'
                        ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950'
                        : 'text-[#4B5563] student-dark:text-slate-300'
                    }`}
                  >
                    Kahramanım
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanionDisplayMode('symbol')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      companionDisplayMode === 'symbol'
                        ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950'
                        : 'text-[#4B5563] student-dark:text-slate-300'
                    }`}
                  >
                    Sembolik
                  </button>
                </div>

                {companionDisplayMode === 'hero' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSilentStudyMode((v) => !v);
                      setBubbleDismissed(false);
                    }}
                    title={silentStudyMode ? 'Çalışma balonlarını göster' : 'Sessiz çalışma modunu aç'}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border transition ${
                      silentStudyMode
                        ? 'bg-slate-800 border-slate-600 text-slate-200'
                        : 'bg-white student-dark:bg-slate-900 border-[#E5E7EB] student-dark:border-slate-700 text-[#4B5563] student-dark:text-slate-300 hover:text-[#111827] student-dark:hover:text-white'
                    }`}
                  >
                    {silentStudyMode ? (
                      <>
                        <MessageSquareOff className="w-3 h-3 text-amber-400" /> Sessiz
                      </>
                    ) : (
                      <>
                        <MessageSquare className="w-3 h-3 text-sky-400" /> Sessiz Çalışma
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {normalizedAppearance && companionDisplayMode === 'hero' ? (
              <div className="space-y-2">
                <AcademyCharacter3DStage
                  appearance={normalizedAppearance}
                  catalog={catalog}
                  evolutionRank={evolution.current}
                  academicLevel={levelInfo.level}
                  heroDisplayName={resolveHeroDisplayName(normalizedAppearance, student.full_name)}
                  animationState={companionPhase.animationState}
                  studyRoomMode={true}
                  isAnimationPaused={companionPhase.isAnimationPaused}
                  cameraPreset="three-quarter"
                  focusMode="full"
                  stageTheme="akademi"
                  showControlsOverlay={false}
                  showAnimationBar={false}
                  onTalkToHero={onTalkToHero}
                  animationIntensity={animationIntensity}
                  heightClass="h-[235px] sm:h-[255px]"
                />
                <div className="flex items-center justify-between gap-2 px-1 text-[10px] font-bold text-[#0F766E] student-dark:text-sky-300">
                  <span className="truncate">{companionPhase.activityLabel}</span>
                </div>
                {!silentStudyMode && !bubbleDismissed && (
                  <div className="rounded-xl bg-white/95 student-dark:bg-slate-900/95 border border-[#E5E7EB] student-dark:border-slate-700/70 px-2.5 py-2 text-[11px] font-semibold text-[#1F2937] student-dark:text-slate-200 leading-snug flex items-start justify-between gap-2 text-left">
                    <span>
                      {companionPhase.phase === 'completed'
                        ? 'Harika bir oturumdu! Bu emeğin çok değerli, kısa bir molayı hak ettin.'
                        : companionPhase.phase === 'cancelled'
                        ? 'Oturumu sıfırladık; hazır hissettiğinde masaya yeniden oturabiliriz.'
                        : companionPhase.phase === 'paused'
                        ? 'Kısa bir duraklama verdik; hazır olduğunda kaldığımız yerden devam ederiz.'
                        : companionPhase.phase === 'short_break' || companionPhase.phase === 'long_break'
                        ? BREAK_STUDY_NUDGES[nudgeIndex % BREAK_STUDY_NUDGES.length]
                        : companionPhase.phase === 'focus'
                        ? FOCUS_STUDY_NUDGES[nudgeIndex % FOCUS_STUDY_NUDGES.length]
                        : `${resolveHeroDisplayName(normalizedAppearance, student.full_name)} çalışma masasında seninle başlamaya hazır.`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBubbleDismissed(true)}
                      aria-label="Mesajı gizle"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-600 student-dark:hover:text-slate-200 shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
                {onTalkToHero && (
                  <button
                    type="button"
                    onClick={onTalkToHero}
                    className="w-full py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/40 text-[11px] font-extrabold text-violet-700 student-dark:text-violet-300 transition"
                  >
                    Kahramanımla Konuş
                  </button>
                )}
              </div>
            ) : (
              <FocusCompanionSvg
                kind={companionKind}
                progressRatio={progressRatio}
                isBreakMode={isBreakMode}
              />
            )}

            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400 pt-0.5 tabular-nums space-y-0.5">
              <div>
                ≥{minValidMinutes} dk odak: +{effectiveXpReward} XP · +{effectiveSeasonPoints} Sezon
              </div>
              <div>
                Bugün: {todayCompletedCount}/{cfg.dailySessionLimit} oturum
              </div>
            </div>
          </div>
        </div>

        {/* Primary Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={isRunning ? handlePause : handleStartOrResume}
            className="min-h-[46px] px-7 py-3 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-bold text-sm transition flex items-center gap-2"
          >
            {isRunning ? (
              <>
                <Pause className="w-4 h-4 fill-current" /> Duraklat
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />{' '}
                {remainingSeconds < totalSeconds ? 'Devam Et' : 'Başlat'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => switchMode(mode)}
            className="min-h-[46px] px-4 py-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] border border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-slate-100 text-xs font-semibold transition flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4 text-[#6B7280] student-dark:text-slate-300" /> Sıfırla
          </button>

          {sessionIdRef.current && (
            <button
              type="button"
              onClick={() => finishSession(true)}
              className="min-h-[46px] px-4 py-3 rounded-xl bg-[#F0FDFA] student-dark:bg-emerald-500/15 border border-[#99F6E4] student-dark:border-emerald-500/35 text-[#0F766E] student-dark:text-emerald-300 text-xs font-semibold transition flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" /> Seansı Bitir
            </button>
          )}
        </div>

        {/* Ambient Soundscapes */}
        <div className="pt-5 border-t border-[#E5E7EB] student-dark:border-slate-700/60 space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-[#6B7280] student-dark:text-slate-400 flex items-center gap-1.5 mr-1">
              {ambientSound === 'none' ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
              )}
              Ortam Sesi:
            </span>

            {AMBIENT_SOUND_OPTIONS.map((snd) => (
              <button
                key={snd.id}
                type="button"
                onClick={() => handleSelectSound(snd.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                  ambientSound === snd.id
                    ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 border-[#0F766E] student-dark:border-sky-500'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700 hover:bg-[#F3F4F6]'
                }`}
              >
                {snd.label}
              </button>
            ))}
          </div>

          {ambientSound !== 'none' && (
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[#6B7280] student-dark:text-slate-300">Ses Seviyesi</span>
                <input
                  type="range"
                  min={0.05}
                  max={0.9}
                  step={0.05}
                  value={volume}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="w-28 accent-[#0F766E]"
                  aria-label="Ses Seviyesi"
                />
              </div>
              <button
                type="button"
                onClick={handleStopSound}
                className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] student-dark:bg-rose-500/20 hover:bg-[#FEE2E2] text-[#DC2626] student-dark:text-rose-300 border border-[#FECACA] student-dark:border-rose-500/35 text-xs font-semibold flex items-center gap-1.5"
              >
                <Square className="w-3 h-3 fill-current" /> Sesi Durdur
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6 w-full overflow-x-hidden">
      {breakAlert && (
        <div className="bg-[#F0FDFA] student-dark:bg-sky-500/15 border border-[#99F6E4] student-dark:border-sky-500/35 rounded-2xl p-4 text-xs sm:text-sm text-[#111827] student-dark:text-slate-100 font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400 shrink-0" />
            <span>{breakAlert}</span>
          </div>
          <button
            type="button"
            onClick={() => switchMode('shortBreak')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] text-white student-dark:text-slate-950 text-xs font-bold shrink-0 transition"
          >
            {cfg.shortBreakMinutes} dk Molayı Başlat
          </button>
        </div>
      )}

      {completionBanner && (
        <div className="bg-[#F0FDFA] student-dark:bg-emerald-500/15 border border-[#99F6E4] student-dark:border-emerald-500/35 rounded-2xl p-4 text-xs sm:text-sm text-[#0F766E] student-dark:text-emerald-300 font-medium flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{completionBanner}</span>
        </div>
      )}

      {transferFeedback && (
        <div
          className={`rounded-2xl p-4 border text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
            transferFeedback.type === 'success'
              ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 border-[#99F6E4] student-dark:border-emerald-500/35 text-[#0F766E] student-dark:text-emerald-300'
              : 'bg-[#FEF2F2] student-dark:bg-rose-500/15 border-[#FECACA] student-dark:border-rose-500/35 text-[#DC2626] student-dark:text-rose-300'
          }`}
        >
          {transferFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{transferFeedback.text}</span>
        </div>
      )}

      {/* Subject & Topic Selector */}
      {!hideDistractions && (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 border border-[#E5E7EB] student-dark:border-slate-700/60 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Çalışılan Ders ({student.exam_type})
            </label>
            <select
              disabled={isRunning}
              value={subject}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 text-sm bg-white student-dark:bg-[#0B1020] text-[#111827] student-dark:text-white disabled:opacity-60 min-h-[44px] focus:outline-none focus:border-[#0F766E] student-dark:focus:border-sky-400"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.name}>
                  {sub.name} ({sub.scopeLabel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Odak Konusu
            </label>
            <input
              type="text"
              disabled={isRunning}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              list="focus-topic-suggestions"
              placeholder="Konu adını yazın veya seçin..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 text-sm bg-white student-dark:bg-[#0B1020] text-[#111827] student-dark:text-white disabled:opacity-60 min-h-[44px] focus:outline-none focus:border-[#0F766E] student-dark:focus:border-sky-400"
            />
            <datalist id="focus-topic-suggestions">
              {activeSubjectTopics.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
        </div>
      )}

      {timerSurface}

      {/* Focus Trends Visualization */}
      {!hideDistractions && (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
                <BarChart3 className="w-4 h-4" />
                Odak Eğilimleri (Focus Trends)
              </div>
              <h4 className="font-bold text-base sm:text-lg text-[#111827] student-dark:text-white mt-0.5">
                Son 7 Günlük Odak Süresi ve Ders Dağılımı
              </h4>
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <div className="px-3 py-1.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700">
                <span className="text-[#6B7280] student-dark:text-slate-400">7 Gün Toplamı: </span>
                <strong className="text-[#111827] student-dark:text-white">
                  {focusTrends.weeklyTotalMinutes} dk
                </strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/15 border border-[#99F6E4] student-dark:border-sky-500/35">
                <span className="text-[#0F766E] student-dark:text-sky-300">Genel Toplam: </span>
                <strong className="text-[#0F766E] student-dark:text-sky-300">
                  {focusTrends.totalMinutesAll} dk
                </strong>
              </div>
            </div>
          </div>

          {!canUseAdvancedStats ? (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5 text-center space-y-2">
              <div className="text-xs font-extrabold text-amber-700 student-dark:text-amber-300">
                Gelişmiş Odak Analitiği
              </div>
              <p className="text-xs text-[#4B5563] student-dark:text-slate-300 max-w-md mx-auto">
                7 günlük Pomodoro süre dağılımı ve branş bazlı odak grafikleri Gelişmiş Öğrenci paketinde veya koç kapsamıyla açılır.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#F9FAFB] student-dark:bg-[#0B1020] rounded-2xl p-4 border border-[#E5E7EB] student-dark:border-slate-700/70 space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold text-[#111827] student-dark:text-white">
                    7 Günlük Pomodoro Süresi (dk)
                  </h5>
                  <span className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                    Son 7 takvim günü
                  </span>
                </div>

              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={focusTrends.dailySeries}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.22} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#94A3B8', fontSize: 10 }}
                      axisLine={{ stroke: '#475569' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148,163,184,0.1)' }}
                      contentStyle={{
                        backgroundColor: '#131B2E',
                        border: '1px solid rgba(148,163,184,0.3)',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                      formatter={(value) => [`${value ?? 0} dk`, 'Odak Süresi']}
                    />
                    <Bar
                      dataKey="minutes"
                      name="Odak Süresi"
                      fill="#0EA5E9"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#F9FAFB] student-dark:bg-[#0B1020] rounded-2xl p-4 border border-[#E5E7EB] student-dark:border-slate-700/70 space-y-3">
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-bold text-[#111827] student-dark:text-white">
                  Derslere Göre Toplam Odak Süresi
                </h5>
                <span className="text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                  {focusTrends.subjectTotals.length} ders
                </span>
              </div>

              {focusTrends.subjectTotals.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-center text-xs text-[#6B7280] student-dark:text-slate-400 px-4">
                  Ders dağılımını görmek için en az bir Pomodoro oturumu tamamlayın.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="h-[180px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={focusTrends.subjectTotals}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.22} horizontal={false} />
                        <XAxis
                          type="number"
                          tick={{ fill: '#94A3B8', fontSize: 10 }}
                          axisLine={{ stroke: '#475569' }}
                          tickLine={false}
                          allowDecimals={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="subject"
                          width={90}
                          tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 600 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(148,163,184,0.1)' }}
                          contentStyle={{
                            backgroundColor: '#131B2E',
                            border: '1px solid rgba(148,163,184,0.3)',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#F8FAFC',
                          }}
                          formatter={(value) => [`${value ?? 0} dk`, 'Toplam Odak']}
                        />
                        <Bar dataKey="minutes" radius={[0, 6, 6, 0]} maxBarSize={24}>
                          {focusTrends.subjectTotals.map((entry, idx) => (
                            <Cell
                              key={entry.subject}
                              fill={TREND_SUBJECT_PALETTE[idx % TREND_SUBJECT_PALETTE.length]}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1 tabular-nums">
                    {focusTrends.subjectTotals.map((item, idx) => (
                      <span
                        key={item.subject}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700 text-[11px] text-[#111827] student-dark:text-slate-100"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              TREND_SUBJECT_PALETTE[idx % TREND_SUBJECT_PALETTE.length],
                          }}
                        />
                        <span className="font-semibold">{item.subject}:</span>
                        <span className="text-[#6B7280] student-dark:text-slate-300">
                          {item.minutes} dk ({item.count})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Verified Focus Session History */}
      {!hideDistractions && (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden">
          <div className="p-5 border-b border-[#E5E7EB] student-dark:border-slate-700/60 flex items-center justify-between">
            <div>
              <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
                Doğrulanmış Odak Oturumları
              </h4>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                {(() => {
                  const studyRule = getXpRuleByEventKey(xpEconomyConfig, 'study_log_approval');
                  const studyApprovalXp = studyRule && studyRule.active ? Math.max(0, studyRule.xpAmount) : 0;
                  return studyApprovalXp > 0
                    ? `Zaman damgasıyla kaydedilen gerçek çalışma süreleri; Çalışma Kayıtları'na aktarılıp koç onayından geçtiğinde +${studyApprovalXp} XP kazandırır.`
                    : `Zaman damgasıyla kaydedilen gerçek çalışma süreleri Çalışma Kayıtları'na aktarılabilir.`;
                })()}
              </p>
            </div>
            <span className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 tabular-nums">
              {sessions.length} oturum
            </span>
          </div>

          {sessions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
              Henüz tamamlanmış bir odak oturumu bulunmuyor.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] student-dark:divide-slate-700/60">
              {sessions.map((s) => {
                const isTransferred = Boolean(transferredIds[s.id]);
                const isBusy = transferBusyId === s.id;
                return (
                  <div
                    key={s.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-400 flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-[#111827] student-dark:text-white">
                          {s.subject} · {s.topic}
                        </div>
                        <div className="text-[#6B7280] student-dark:text-slate-400 flex items-center gap-2 mt-0.5 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {s.actual_minutes} dk gerçek süre
                          </span>
                          <span>·</span>
                          <span>
                            {new Date(s.ended_at).toLocaleTimeString('tr-TR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-bold text-[#D97706] student-dark:text-amber-300 flex items-center gap-1 tabular-nums">
                        <Award className="w-4 h-4" /> +{s.xp_earned} XP
                      </span>

                      {onTransferToStudyLog && (
                        <button
                          type="button"
                          disabled={isTransferred || isBusy}
                          onClick={() => void handleTransferSessionToLog(s)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-lg font-semibold text-xs inline-flex items-center gap-1.5 transition ${
                            isTransferred
                              ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 text-[#0F766E] student-dark:text-emerald-300 border border-[#99F6E4] student-dark:border-emerald-500/35 cursor-default'
                              : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F0FDFA] text-[#0F766E] student-dark:text-sky-300 border border-[#E5E7EB] student-dark:border-slate-700'
                          }`}
                        >
                          {isTransferred ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> Çalışma Kaydına İletildi
                            </>
                          ) : (
                            <>
                              <NotebookPen className="w-3.5 h-3.5" />
                              {(() => {
                                if (isBusy) return 'Aktarılıyor...';
                                const studyRule = getXpRuleByEventKey(xpEconomyConfig, 'study_log_approval');
                                const studyApprovalXp =
                                  studyRule && studyRule.active ? Math.max(0, studyRule.xpAmount) : 0;
                                return studyApprovalXp > 0
                                  ? `Çalışma Kaydına Aktar (Koç onayında +${studyApprovalXp} XP)`
                                  : 'Çalışma Kaydına Aktar';
                              })()}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Session Celebration Modal */}
      {celebrationSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4">
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl max-w-md w-full border border-[#E5E7EB] student-dark:border-slate-700 shadow-2xl overflow-hidden text-center p-6 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#F0FDFA] student-dark:bg-sky-500/20 text-[#0F766E] student-dark:text-sky-300 flex items-center justify-center mx-auto">
              <Sparkles className="w-7 h-7" />
            </div>
            <div>
              <span className="text-xs font-bold text-[#0F766E] student-dark:text-sky-400 uppercase tracking-wider">
                Odak Oturumu Özeti
              </span>
              <h4 className="text-xl font-extrabold text-[#111827] student-dark:text-white mt-1">
                {celebrationSession.subject} · {celebrationSession.topic}
              </h4>
            </div>
            <div className="grid grid-cols-2 gap-3 bg-[#F9FAFB] student-dark:bg-[#0B1020] p-4 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 tabular-nums">
              <div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                  Gerçek Süre
                </div>
                <div className="text-lg font-bold text-[#111827] student-dark:text-white">
                  {celebrationSession.actual_minutes} dk
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                  Kazanılan XP
                </div>
                <div className="text-lg font-bold text-[#D97706] student-dark:text-amber-300">
                  +{celebrationSession.xp_earned} XP
                </div>
              </div>
            </div>

            {onTransferToStudyLog && (
              <button
                type="button"
                disabled={
                  Boolean(transferredIds[celebrationSession.id]) ||
                  transferBusyId === celebrationSession.id
                }
                onClick={() => void handleTransferSessionToLog(celebrationSession)}
                className="w-full min-h-[44px] rounded-xl bg-[#F0FDFA] student-dark:bg-[#1D2742] text-[#0F766E] student-dark:text-sky-300 border border-[#99F6E4] student-dark:border-sky-500/40 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-70"
              >
                <NotebookPen className="w-4 h-4" />
                {(() => {
                  if (transferredIds[celebrationSession.id]) {
                    return 'Çalışma Kayıtlarına İletildi (Koç Onayı Bekliyor)';
                  }
                  if (transferBusyId === celebrationSession.id) {
                    return 'Aktarılıyor...';
                  }
                  const studyRule = getXpRuleByEventKey(xpEconomyConfig, 'study_log_approval');
                  const studyApprovalXp =
                    studyRule && studyRule.active ? Math.max(0, studyRule.xpAmount) : 0;
                  return studyApprovalXp > 0
                    ? `Çalışma Kaydına Aktar (Koç onayında +${studyApprovalXp} XP)`
                    : 'Çalışma Kaydına Aktar';
                })()}
              </button>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setCelebrationSession(null);
                  switchMode('shortBreak');
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 font-semibold text-xs border border-[#E5E7EB] student-dark:border-slate-700 hover:bg-[#F3F4F6]"
              >
                {cfg.shortBreakMinutes} Dk Molaya Geç
              </button>
              <button
                type="button"
                onClick={() => {
                  setCelebrationSession(null);
                  switchMode('pomodoro', selectedFocusMinutes);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs"
              >
                Yeni Odak Başlat
              </button>
              <button
                type="button"
                onClick={() => setCelebrationSession(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] text-white student-dark:text-slate-950 font-bold text-xs"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
