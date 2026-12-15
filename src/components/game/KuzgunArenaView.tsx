import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Disc3,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { StudentProfile } from '../../types';
import { UserAvatar } from '../UserAvatar';
import { ActiveTab } from '../Sidebar';
import {
  DEFAULT_KUZGUN_ARENA_SETTINGS,
  KUZGUN_SOURCE_META,
  KUZGUN_SUBJECT_MAP,
  KUZGUN_SUBJECTS,
  KuzgunDuelRecord,
  KuzgunPeerSummary,
  KuzgunPlayableQuestion,
  KuzgunQuestionCount,
  KuzgunRepetitionPolicy,
  KuzgunSecondsPerQuestion,
  KuzgunSelectionMode,
  KuzgunSubjectId,
  resolveKuzgunPeersUiState,
} from '../../config/kuzgunArenaConfig';

interface KuzgunArenaViewProps {
  student: StudentProfile;
  isDemoSession?: boolean;
  onNavigate?: (tab: ActiveTab) => void;
  onPendingInviteCountChange?: (count: number) => void;
  onRefreshXp?: (updatedSpendableXp?: number | null) => void;
}

interface LobbyResponse {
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

interface ActiveMatchState {
  role: 'challenger' | 'opponent';
  draftId?: string;
  duelId?: string;
  opponentName: string;
  subject: KuzgunSubjectId;
  questionCount: KuzgunQuestionCount;
  secondsPerQuestion: KuzgunSecondsPerQuestion;
  stakeXp: number;
  questions: KuzgunPlayableQuestion[];
  currentIndex: number;
  answers: number[];
  secondsLeft: number;
  startedAtMs: number;
  submitting: boolean;
}

interface MatchResultModalState {
  mode: 'challenger_sent' | 'duel_completed';
  duel: KuzgunDuelRecord;
  myScore: number;
  myTimeMs: number;
  breakdown: Array<{
    questionId: string;
    selectedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    shortExplanation: string;
  }>;
  questions: KuzgunPlayableQuestion[];
}

interface FailedSubmissionState {
  match: ActiveMatchState;
  finalAnswers: number[];
  totalTimeMs: number;
  errorMessage: string;
  retrying: boolean;
}

function formatDurationMs(ms: number | null | undefined): string {
  const safe = Math.max(0, Number(ms || 0));
  const sec = safe / 1000;
  return `${sec.toFixed(1).replace('.', ',')} sn`;
}

function formatTimeRemaining(expiresAtIso: string): string {
  const diffMs = Date.parse(expiresAtIso) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Süresi doldu';
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (hours > 0) return `${hours} sa ${mins} dk kaldı`;
  return `${mins} dk kaldı`;
}

function SubjectWheelSvg({
  subjects,
  rotationDeg,
}: {
  subjects: KuzgunSubjectId[];
  rotationDeg: number;
}) {
  const list = subjects.length > 0 ? subjects : (['tarih'] as KuzgunSubjectId[]);
  const sliceAngle = 360 / list.length;

  return (
    <div className="relative w-56 h-56 mx-auto flex items-center justify-center">
      {/* Üst Ok İşaretçisi */}
      <div
        aria-hidden="true"
        className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[9px] border-l-transparent border-r-[9px] border-r-transparent border-t-[16px] border-t-[#0F172A]"
      />
      <svg
        viewBox="0 0 200 200"
        className="w-52 h-52 rounded-full shadow-md border-4 border-[#0F172A]"
        style={{
          transform: `rotate(${rotationDeg}deg)`,
          transition: 'transform 1.8s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {list.map((subjId, idx) => {
          const meta = KUZGUN_SUBJECT_MAP[subjId];
          const startDeg = idx * sliceAngle - 90;
          const endDeg = startDeg + sliceAngle;
          const startRad = (startDeg * Math.PI) / 180;
          const endRad = (endDeg * Math.PI) / 180;
          const x1 = 100 + 96 * Math.cos(startRad);
          const y1 = 100 + 96 * Math.sin(startRad);
          const x2 = 100 + 96 * Math.cos(endRad);
          const y2 = 100 + 96 * Math.sin(endRad);
          const largeArc = sliceAngle > 180 ? 1 : 0;
          const midDeg = startDeg + sliceAngle / 2;
          const midRad = (midDeg * Math.PI) / 180;
          const tx = 100 + 60 * Math.cos(midRad);
          const ty = 100 + 60 * Math.sin(midRad);
          return (
            <g key={subjId}>
              <path
                d={`M100,100 L${x1},${y1} A96,96 0 ${largeArc},1 ${x2},${y2} Z`}
                fill={meta?.color || '#5B21B6'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                x={tx}
                y={ty}
                fill="#FFFFFF"
                fontSize="9"
                fontWeight="700"
                textAnchor="middle"
                dominantBaseline="middle"
                transform={`rotate(${midDeg + 90}, ${tx}, ${ty})`}
              >
                {meta?.shortLabel || subjId}
              </text>
            </g>
          );
        })}
        <circle cx="100" cy="100" r="20" fill="#0F172A" stroke="#FFFFFF" strokeWidth="3" />
        <text
          x="100"
          y="101"
          fill="#FFFFFF"
          fontSize="8"
          fontWeight="800"
          textAnchor="middle"
          dominantBaseline="middle"
        >
          KUZGUN
        </text>
      </svg>
    </div>
  );
}

export function KuzgunArenaView({
  student,
  isDemoSession = false,
  onNavigate,
  onPendingInviteCountChange,
  onRefreshXp,
}: KuzgunArenaViewProps) {
  const [lobby, setLobby] = useState<LobbyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'arena' | 'invites' | 'history'>('arena');

  // Duel creation modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedOpponentId, setSelectedOpponentId] = useState<string>('');
  const [selectionMode, setSelectionMode] = useState<KuzgunSelectionMode>('manual');
  const [selectedSubject, setSelectedSubject] = useState<KuzgunSubjectId>('tarih');
  const [selectedQuestionCount, setSelectedQuestionCount] = useState<KuzgunQuestionCount>(7);
  const [selectedSeconds, setSelectedSeconds] = useState<KuzgunSecondsPerQuestion>(20);
  const [selectedStakeXp, setSelectedStakeXp] = useState<number>(0);
  const [stakeInputText, setStakeInputText] = useState<string>('0');
  const [startingDuel, setStartingDuel] = useState(false);
  const [wheelSpinning, setWheelSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [wheelLandedSubject, setWheelLandedSubject] = useState<KuzgunSubjectId | null>(null);

  // Active match & result states
  const [activeMatch, setActiveMatch] = useState<ActiveMatchState | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResultModalState | null>(null);
  const [failedSubmission, setFailedSubmission] = useState<FailedSubmissionState | null>(null);
  const [busyDuelId, setBusyDuelId] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    try {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token || null;
    } catch {
      return null;
    }
  }, []);

  const loadLobby = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLobbyError(null);
    if (isDemoSession) {
      const demoLobby: LobbyResponse = {
        ok: true,
        settings: {
          enabled: DEFAULT_KUZGUN_ARENA_SETTINGS.enabled,
          allowManualSelection: DEFAULT_KUZGUN_ARENA_SETTINGS.allowManualSelection,
          allowWheelSelection: DEFAULT_KUZGUN_ARENA_SETTINGS.allowWheelSelection,
          allowedQuestionCounts: DEFAULT_KUZGUN_ARENA_SETTINGS.allowedQuestionCounts,
          allowedSecondsPerQuestion: DEFAULT_KUZGUN_ARENA_SETTINGS.allowedSecondsPerQuestion,
          allowedStakeOptions: DEFAULT_KUZGUN_ARENA_SETTINGS.allowedStakeOptions,
          allowCustomStake: DEFAULT_KUZGUN_ARENA_SETTINGS.allowCustomStake,
          maxStakeXp: DEFAULT_KUZGUN_ARENA_SETTINGS.maxStakeXp,
          repetitionPolicy: DEFAULT_KUZGUN_ARENA_SETTINGS.repetitionPolicy,
          repetitionCooldownDays: DEFAULT_KUZGUN_ARENA_SETTINGS.repetitionCooldownDays,
          dailyStakedDuelLimit: DEFAULT_KUZGUN_ARENA_SETTINGS.dailyStakedDuelLimit,
          dailySameOpponentStakedLimit:
            DEFAULT_KUZGUN_ARENA_SETTINGS.dailySameOpponentStakedLimit,
          inviteExpiryHours: DEFAULT_KUZGUN_ARENA_SETTINGS.inviteExpiryHours,
          activeSubjects: DEFAULT_KUZGUN_ARENA_SETTINGS.activeSubjects,
        },
        me: {
          id: student.id,
          coach_id: student.coach_id || null,
          full_name: student.full_name,
          xp: student.xp,
          spendable_xp: student.xp,
          is_restricted: false,
          wins: 4,
          losses: 1,
          ties: 0,
          today_staked_used: 0,
        },
        peers: [],
        peersStatus: student.coach_id ? 'ok' : 'no_coach',
        peersError: null,
        incomingInvites: [],
        outgoingPending: [],
        history: [],
        pendingInviteCount: 0,
        subjectQuestionCounts: {
          tarih: 22,
          turkce_edebiyat: 22,
          matematik: 22,
          cografya: 22,
          fen_bilimleri: 22,
          felsefe_genel_kultur: 22,
        },
      };
      setLobby(demoLobby);
      onPendingInviteCountChange?.(0);
      setLoading(false);
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      setLobbyError('Oturum doğrulanamadı. Lütfen yeniden giriş yapın.');
      setLoading(false);
      return;
    }

    try {
      const resp = await fetch('/api/duels/lobby', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await resp.json().catch(() => null)) as LobbyResponse | null;
      if (!resp.ok || !json?.ok) {
        setLobbyError(
          json?.error || 'Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.'
        );
      } else {
        setLobby(json);
        onPendingInviteCountChange?.(json.pendingInviteCount || 0);
        if (json.settings.activeSubjects.length > 0) {
          setSelectedSubject((prev) =>
            json.settings.activeSubjects.includes(prev) ? prev : json.settings.activeSubjects[0]
          );
        }
        if (json.settings.allowedQuestionCounts.length > 0) {
          setSelectedQuestionCount((prev) =>
            json.settings.allowedQuestionCounts.includes(prev)
              ? prev
              : json.settings.allowedQuestionCounts[0]
          );
        }
        if (json.settings.allowedSecondsPerQuestion.length > 0) {
          setSelectedSeconds((prev) =>
            json.settings.allowedSecondsPerQuestion.includes(prev)
              ? prev
              : json.settings.allowedSecondsPerQuestion[0]
          );
        }
        if (!json.settings.allowManualSelection && json.settings.allowWheelSelection) {
          setSelectionMode('wheel');
        }
      }
    } catch {
      setLobbyError('Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  }, [getAuthToken, isDemoSession, onPendingInviteCountChange, student]);

  useEffect(() => {
    void loadLobby();
  }, [loadLobby]);

  const finishActiveMatch = useCallback(
    async (match: ActiveMatchState, finalAnswers: number[], overrideTotalTimeMs?: number) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setActiveMatch((prev) => (prev ? { ...prev, submitting: true } : null));
      setFailedSubmission((prev) => (prev ? { ...prev, retrying: true } : null));
      const totalTimeMs =
        typeof overrideTotalTimeMs === 'number' && overrideTotalTimeMs > 0
          ? overrideTotalTimeMs
          : Math.max(1000, Date.now() - match.startedAtMs);

      const recordFailure = (message: string) => {
        setError(message);
        setActiveMatch(null);
        setMatchResult(null);
        setFailedSubmission({
          match,
          finalAnswers,
          totalTimeMs,
          errorMessage: message,
          retrying: false,
        });
      };

      try {
        const token = await getAuthToken();
        if (!token) {
          recordFailure('Oturum süresi doldu. Lütfen tekrar deneyin.');
          return;
        }

        if (match.role === 'challenger') {
          const resp = await fetch('/api/duels/complete-challenger', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              draftId: match.draftId,
              answers: finalAnswers,
              totalTimeMs,
            }),
          });
          const json = await resp.json().catch(() => null);
          if (!resp.ok || !json?.ok) {
            recordFailure(
              json?.error || 'Düello sonucu veritabanına kaydedilemedi. Lütfen tekrar deneyin.'
            );
            return;
          }
          setFailedSubmission(null);
          setMatchResult({
            mode: 'challenger_sent',
            duel: json.duel,
            myScore: json.score,
            myTimeMs: totalTimeMs,
            breakdown: json.breakdown || [],
            questions: match.questions,
          });
          setActiveMatch(null);
          await loadLobby();
        } else {
          const resp = await fetch(
            `/api/duels/${encodeURIComponent(match.duelId || '')}/submit-opponent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                answers: finalAnswers,
                totalTimeMs,
              }),
            }
          );
          const json = await resp.json().catch(() => null);
          if (!resp.ok || !json?.ok) {
            recordFailure(
              json?.error ||
                'Düello sonucu ve XP transferi kaydedilemedi. Lütfen "Sonucu Tekrar Kaydet" ile yeniden deneyin.'
            );
            return;
          }
          setFailedSubmission(null);
          setMatchResult({
            mode: 'duel_completed',
            duel: json.duel,
            myScore: json.opponentScore,
            myTimeMs: totalTimeMs,
            breakdown: json.breakdown || [],
            questions: match.questions,
          });
          setActiveMatch(null);
          onRefreshXp?.(
            typeof json.updatedSpendableXp === 'number' ? json.updatedSpendableXp : null
          );
          await loadLobby();
        }
      } catch {
        recordFailure(
          'Düello gönderilirken bağlantı hatası oluştu. Lütfen "Sonucu Tekrar Kaydet" ile yeniden deneyin.'
        );
      } finally {
        submittingRef.current = false;
      }
    },
    [getAuthToken, loadLobby, onRefreshXp]
  );

  // Per-question countdown timer during active play
  useEffect(() => {
    if (!activeMatch || activeMatch.submitting) return;
    const interval = setInterval(() => {
      setActiveMatch((prev) => {
        if (!prev || prev.submitting) return prev;
        if (prev.secondsLeft > 1) {
          return { ...prev, secondsLeft: prev.secondsLeft - 1 };
        }
        // Time expired for current question -> record -1 (blank) and advance
        const nextAnswers = [...prev.answers];
        nextAnswers[prev.currentIndex] = -1;
        if (prev.currentIndex + 1 >= prev.questions.length) {
          void finishActiveMatch(prev, nextAnswers);
          return { ...prev, answers: nextAnswers, secondsLeft: 0, submitting: true };
        }
        return {
          ...prev,
          answers: nextAnswers,
          currentIndex: prev.currentIndex + 1,
          secondsLeft: prev.secondsPerQuestion,
        };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [activeMatch, finishActiveMatch]);

  const handleSelectAnswer = (optionIdx: number) => {
    if (!activeMatch || activeMatch.submitting) return;
    const nextAnswers = [...activeMatch.answers];
    nextAnswers[activeMatch.currentIndex] = optionIdx;
    if (activeMatch.currentIndex + 1 >= activeMatch.questions.length) {
      void finishActiveMatch(activeMatch, nextAnswers);
      return;
    }
    setActiveMatch({
      ...activeMatch,
      answers: nextAnswers,
      currentIndex: activeMatch.currentIndex + 1,
      secondsLeft: activeMatch.secondsPerQuestion,
    });
  };

  const openChallengeModalForPeer = (peer: KuzgunPeerSummary) => {
    setError(null);
    setActionMsg(null);
    setSelectedOpponentId(peer.id);
    setWheelLandedSubject(null);
    setWheelSpinning(false);
    if (lobby?.settings.allowManualSelection) {
      setSelectionMode('manual');
    } else {
      setSelectionMode('wheel');
    }
    setSelectedStakeXp(0);
    setStakeInputText('0');
    setCreateModalOpen(true);
  };

  const stakeValidationState = useMemo(() => {
    const trimmed = stakeInputText.trim();
    if (trimmed === '') {
      return { valid: true, value: 0, error: null as string | null };
    }
    if (!/^\d+$/.test(trimmed)) {
      return {
        valid: false,
        value: 0,
        error: 'XP bahsi 0 veya pozitif bir tam sayı olmalıdır.',
      };
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      return {
        valid: false,
        value: 0,
        error: 'Geçerli bir XP bahis tutarı girin.',
      };
    }
    const maxCap = lobby?.settings.maxStakeXp ?? null;
    if (maxCap !== null && parsed > maxCap) {
      return {
        valid: false,
        value: parsed,
        error: `Yönetici üst sınırı: en fazla ${maxCap} XP bahis yapılabilir.`,
      };
    }
    const spendable = lobby?.me.spendable_xp ?? 0;
    if (parsed > spendable) {
      return {
        valid: false,
        value: parsed,
        error: `Harcanabilir bakiyen (${spendable} XP) bu bahis için yetersiz.`,
      };
    }
    return { valid: true, value: parsed, error: null as string | null };
  }, [lobby, stakeInputText]);

  const selectedOpponent = useMemo(
    () => lobby?.peers.find((p) => p.id === selectedOpponentId) || null,
    [lobby, selectedOpponentId]
  );

  const handleStartChallengerSession = async () => {
    if (!lobby || !selectedOpponentId) return;
    setError(null);
    setStartingDuel(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError('Düello başlatmak için aktif oturum gereklidir.');
        setStartingDuel(false);
        return;
      }
      const resp = await fetch('/api/duels/start-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          opponentId: selectedOpponentId,
          selectionMode,
          subject: selectedSubject,
          questionCount: selectedQuestionCount,
          secondsPerQuestion: selectedSeconds,
          stakeXp: selectedStakeXp,
        }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setError(json?.error || 'Düello başlatılamadı.');
        setStartingDuel(false);
        return;
      }

      const startMatchNow = () => {
        setCreateModalOpen(false);
        setWheelSpinning(false);
        setStartingDuel(false);
        setActiveMatch({
          role: 'challenger',
          draftId: json.draftId,
          opponentName: json.opponentName || selectedOpponent?.full_name || 'Rakip',
          subject: json.subject,
          questionCount: json.questionCount,
          secondsPerQuestion: json.secondsPerQuestion,
          stakeXp: json.stakeXp,
          questions: json.questions || [],
          currentIndex: 0,
          answers: new Array((json.questions || []).length).fill(-1),
          secondsLeft: json.secondsPerQuestion,
          startedAtMs: Date.now(),
          submitting: false,
        });
      };

      if (selectionMode === 'wheel') {
        const subjects = lobby.settings.activeSubjects;
        const landedIdx = Math.max(0, subjects.indexOf(json.subject));
        const sliceDeg = 360 / Math.max(1, subjects.length);
        const targetAngle = 360 - (landedIdx * sliceDeg + sliceDeg / 2);
        setWheelSpinning(true);
        setWheelLandedSubject(json.subject);
        setWheelRotation((prev) => prev + 1080 + targetAngle - (prev % 360));
        setTimeout(() => {
          startMatchNow();
        }, 2100);
      } else {
        startMatchNow();
      }
    } catch {
      setError('Düello başlatılırken bir hata oluştu.');
      setStartingDuel(false);
    }
  };

  const handleAcceptInvite = async (duel: KuzgunDuelRecord) => {
    setError(null);
    setBusyDuelId(duel.id);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const resp = await fetch(`/api/duels/${encodeURIComponent(duel.id)}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setError(json?.error || 'Düello daveti kabul edilemedi.');
        return;
      }
      setActiveMatch({
        role: 'opponent',
        duelId: duel.id,
        opponentName: duel.challenger_name,
        subject: duel.subject,
        questionCount: duel.question_count,
        secondsPerQuestion: duel.seconds_per_question,
        stakeXp: duel.stake_xp,
        questions: json.questions || [],
        currentIndex: 0,
        answers: new Array((json.questions || []).length).fill(-1),
        secondsLeft: duel.seconds_per_question,
        startedAtMs: Date.now(),
        submitting: false,
      });
    } catch {
      setError('Düello kabul edilirken hata oluştu.');
    } finally {
      setBusyDuelId(null);
    }
  };

  const handleRejectInvite = async (duel: KuzgunDuelRecord) => {
    setError(null);
    setBusyDuelId(duel.id);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const resp = await fetch(`/api/duels/${encodeURIComponent(duel.id)}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setError(json?.error || 'Düello reddedilemedi.');
        return;
      }
      setActionMsg(json.message || 'Düello daveti reddedildi (0 XP değişikliği).');
      await loadLobby();
    } catch {
      setError('Reddetme işlemi sırasında hata oluştu.');
    } finally {
      setBusyDuelId(null);
    }
  };

  // ============================================================================
  // ACTIVE TIMED GAMEPLAY SCREEN
  // ============================================================================
  if (activeMatch) {
    const q = activeMatch.questions[activeMatch.currentIndex];
    const subjectMeta = KUZGUN_SUBJECT_MAP[activeMatch.subject];
    const sourceMeta = q ? KUZGUN_SOURCE_META[q.source_type] : null;
    const timerPct = Math.max(
      0,
      Math.min(100, (activeMatch.secondsLeft / activeMatch.secondsPerQuestion) * 100)
    );
    const optionLetters = ['A', 'B', 'C', 'D', 'E'];

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Üst Bilgi & Zamanlayıcı */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[#5B21B6]">
                Kuzgun Arenası · {subjectMeta?.label || activeMatch.subject} · Rakip:{' '}
                {activeMatch.opponentName}
              </div>
              <h2 className="text-lg sm:text-xl font-black text-[#0F172A] tabular-nums">
                Soru {activeMatch.currentIndex + 1} / {activeMatch.questionCount}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-600 tabular-nums">
                {activeMatch.stakeXp > 0 ? `Bahis: ${activeMatch.stakeXp} XP` : 'Dostluk (0 XP)'}
              </span>
              <div
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-black text-sm tabular-nums ${
                  activeMatch.secondsLeft <= 5
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-[#0F172A] text-white'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{activeMatch.secondsLeft} sn</span>
              </div>
            </div>
          </div>

          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                activeMatch.secondsLeft <= 5 ? 'bg-rose-600' : 'bg-[#5B21B6]'
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        </div>

        {/* Soru Kartı */}
        {q && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span className="font-bold text-[#0F172A]">{q.exam_track}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>{q.kazanim_tag}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>{q.difficulty}</span>
              </div>
              {sourceMeta && (
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    sourceMeta.isOfficialVerified ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {sourceMeta.isOfficialVerified && <ShieldCheck className="w-3.5 h-3.5" />}
                  {sourceMeta.label}
                </span>
              )}
            </div>

            <p className="text-base sm:text-lg font-bold text-[#0F172A] leading-relaxed">
              {q.question_text}
            </p>

            <div className="space-y-2.5">
              {q.options.map((opt, idx) => (
                <button
                  key={`${q.id}-opt-${idx}`}
                  type="button"
                  disabled={activeMatch.submitting}
                  onClick={() => handleSelectAnswer(idx)}
                  className="w-full text-left min-h-[52px] px-4 py-3.5 rounded-2xl border border-slate-200 bg-[#F7F8FC] hover:bg-white hover:border-[#5B21B6] transition-all flex items-center gap-3.5 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B21B6]"
                >
                  <span className="w-8 h-8 rounded-xl bg-white border border-slate-200 group-hover:bg-[#5B21B6] group-hover:text-white group-hover:border-[#5B21B6] text-xs font-black text-[#0F172A] flex items-center justify-center shrink-0 transition-colors">
                    {optionLetters[idx] || idx + 1}
                  </span>
                  <span className="text-sm font-semibold text-[#0F172A] leading-snug">{opt}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MAIN LOBBY SCREEN
  // ============================================================================
  const authoritativeCoachId = lobby ? lobby.me.coach_id : student.coach_id || null;
  const peersUiState = resolveKuzgunPeersUiState({
    loading,
    lobbyError,
    peersError: lobby?.peersStatus === 'error' ? lobby.peersError || 'error' : lobby?.peersError,
    coachId: authoritativeCoachId,
    peersCount: lobby?.peers.length || 0,
  });
  const incomingCount = lobby?.incomingInvites.length || 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Üst Başlık & Kişisel Arena Özeti */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5B21B6]">
              <span>Aynı Koç Grubu 1v1 Bilgi Düellosu</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-slate-600">MEB / MEBİ Kazanım Uyumlu</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#0F172A] tracking-tight flex items-center gap-2.5">
              <Swords className="w-7 h-7 text-[#5B21B6] shrink-0" />
              <span>Kuzgun Arenası</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
              Aynı akademik koça bağlı sınıf arkadaşlarına 7, 14 veya 21 soruluk eşzamanlı kurallı
              düellolar gönder; reddedilen veya süresi dolan davetlerde 0 XP kaybıyla güvenle yarış.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {lobby && (
              <div className="flex items-center gap-4 px-4 py-2.5 rounded-2xl bg-[#F7F8FC] border border-slate-200 text-xs tabular-nums">
                <div>
                  <div className="text-slate-500">Galibiyet / Mağlubiyet</div>
                  <div className="font-black text-[#0F172A] text-sm">
                    {lobby.me.wins} G · {lobby.me.losses} M
                    {lobby.me.ties > 0 ? ` · ${lobby.me.ties} B` : ''}
                  </div>
                </div>
                <div className="w-px h-7 bg-slate-200" />
                <div>
                  <div className="text-slate-500">Harcanabilir XP</div>
                  <div className="font-black text-[#5B21B6] text-sm">
                    {lobby.me.spendable_xp} XP
                  </div>
                </div>
                <div className="w-px h-7 bg-slate-200" />
                <div>
                  <div className="text-slate-500">Bugünkü Ödüllü</div>
                  <div className="font-black text-[#0F172A] text-sm">
                    {lobby.me.today_staked_used} / {lobby.settings.dailyStakedDuelLimit}
                  </div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => void loadLobby()}
              disabled={loading}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>
          </div>
        </div>
      </div>

      {failedSubmission && (
        <div className="rounded-2xl bg-rose-50 border border-rose-300 p-5 space-y-3 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-black text-rose-900">
                  Düello Sonucu Kaydedilemedi
                </div>
                <p className="text-xs sm:text-sm text-rose-800 font-medium">
                  {failedSubmission.errorMessage}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFailedSubmission(null)}
              className="text-rose-700 hover:text-rose-900"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={failedSubmission.retrying}
              onClick={() =>
                void finishActiveMatch(
                  failedSubmission.match,
                  failedSubmission.finalAnswers,
                  failedSubmission.totalTimeMs
                )
              }
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] disabled:bg-slate-400 text-white text-xs font-bold transition inline-flex items-center gap-2"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${failedSubmission.retrying ? 'animate-spin' : ''}`}
              />
              <span>
                {failedSubmission.retrying ? 'Kaydediliyor...' : 'Sonucu Tekrar Kaydet'}
              </span>
            </button>
          </div>
        </div>
      )}

      {error && !failedSubmission && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs sm:text-sm text-rose-800 font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-700 hover:text-rose-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs sm:text-sm text-emerald-800 font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STATE C (Tam Lobi Hatası) — Hata durumunda asla "koçsuz" veya "0 arkadaş" gösterme */}
      {!loading && lobbyError && !lobby ? (
        <div className="bg-white rounded-3xl border border-rose-200 p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-black text-[#0F172A]">
            Sınıf Arkadaşları Yüklenemedi
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.
          </p>
          <button
            type="button"
            onClick={() => void loadLobby()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-bold transition inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Tekrar Dene</span>
          </button>
        </div>
      ) : peersUiState === 'no_coach' ? (
        /* STATE A (Koç Atanmamış — coach_id null) */
        <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#5B21B6]/10 text-[#5B21B6] flex items-center justify-center mx-auto">
            <Users className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-black text-[#0F172A]">
            Kuzgun Arenası Koç Grubuyla Açılır
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Kuzgun Arenası, bir eğitim koçuna bağlı öğrenci grupları için açılır. Koç grubuna
            katıldığında arkadaşlarınla düello yapabilirsin.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('hesap-paketler')}
              className="px-5 py-3 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-bold transition"
            >
              Koç Davet Kodu Bağla / Hesabım
            </button>
          )}
        </div>
      ) : lobby && !lobby.settings.enabled ? (
        <div className="bg-white rounded-3xl border border-amber-200 p-8 text-center max-w-2xl mx-auto space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
          <h2 className="text-lg font-black text-[#0F172A]">
            Kuzgun Arenası Geçici Olarak Bakımda
          </h2>
          <p className="text-sm text-slate-600">
            Süper Yönetici tarafından arena yeni soru paketleri veya sezon güncellemesi için
            geçici olarak duraklatıldı.
          </p>
        </div>
      ) : lobby?.me.is_restricted ? (
        <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center max-w-2xl mx-auto space-y-3">
          <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
          <h2 className="text-lg font-black text-[#0F172A]">Arena Erişimin Kısıtlandı</h2>
          <p className="text-sm text-slate-600">
            Hesabın şu anda Kuzgun Arenası düelloları için kısıtlı durumdadır. Detaylar için
            akademik koçunla iletişime geçebilirsin.
          </p>
        </div>
      ) : (
        <>
          {/* Sekme Seçici */}
          <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-white border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveSubTab('arena')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                activeSubTab === 'arena'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              Sınıf Arkadaşları ({lobby?.peers.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('invites')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-2 ${
                activeSubTab === 'invites'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <span>Gelen &amp; Bekleyen Davetler</span>
              {incomingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black tabular-nums">
                  {incomingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('history')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                activeSubTab === 'history'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              Geçmiş Düellolar ({lobby?.history.length || 0})
            </button>
          </div>

          {/* Gelen Düello Teklifleri (Arena sekmesinde de her zaman görünür) */}
          {lobby && lobby.incomingInvites.length > 0 && activeSubTab !== 'history' && (
            <div className="space-y-3">
              <h2 className="text-base font-black text-[#0F172A] flex items-center gap-2">
                <span>Gelen Düello Teklifleri</span>
                <span className="text-xs font-bold text-rose-600 tabular-nums">
                  · {lobby.incomingInvites.length} Bekleyen
                </span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {lobby.incomingInvites.map((inv) => {
                  const subj = KUZGUN_SUBJECT_MAP[inv.subject];
                  const isBusy = busyDuelId === inv.id;
                  return (
                    <div
                      key={inv.id}
                      className="bg-white rounded-2xl border border-[#5B21B6]/30 p-5 shadow-xs space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-[#5B21B6]">
                            Gelen Düello Teklifi
                          </div>
                          <div className="text-base font-black text-[#0F172A]">
                            {inv.challenger_name} sana meydan okudu
                          </div>
                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-bold text-[#0F172A]">
                              {subj?.label || inv.subject}
                            </span>
                            <span>·</span>
                            <span>{inv.question_count} Soru</span>
                            <span>·</span>
                            <span>{inv.seconds_per_question} sn/soru</span>
                            <span>·</span>
                            <span className="font-bold text-[#5B21B6]">
                              {inv.stake_xp > 0 ? `${inv.stake_xp} XP Bahis` : 'Dostluk (0 XP)'}
                            </span>
                          </div>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                          {formatTimeRemaining(inv.expires_at)}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500">
                        Aynı sorular ve aynı süre ile oynanır. Reddetmen hâlinde iki oyuncu için de{' '}
                        <strong className="text-[#0F172A]">0 XP</strong> değişikliği olur.
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAcceptInvite(inv)}
                          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold transition inline-flex items-center justify-center gap-1.5"
                        >
                          <Swords className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Yükleniyor...' : 'Kabul Et & Oyna'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRejectInvite(inv)}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-700 text-xs font-bold transition"
                        >
                          Reddet
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SEKMESİ: SINIF ARKADAŞLARI */}
          {activeSubTab === 'arena' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-[#0F172A]">
                  Aynı Koç Grubundaki Sınıf Arkadaşların
                </h2>
                <span className="text-xs text-slate-500">
                  Sadece kendi koç grubundaki öğrenciler görünür
                </span>
              </div>

              {peersUiState === 'loading' ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Sınıf arkadaşları yükleniyor...
                </div>
              ) : peersUiState === 'error' ? (
                /* STATE C (API / Database / RLS Error) */
                <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3">
                  <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    Sınıf arkadaşları yüklenirken bir sorun oluştu. Lütfen tekrar deneyin.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadLobby()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold transition inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Tekrar Dene</span>
                  </button>
                </div>
              ) : peersUiState === 'empty_peers' || !lobby ? (
                /* STATE B (Koç Atanmış, Gerçekten 0 Başka Aktif Öğrenci) */
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <p className="text-sm font-bold text-[#0F172A]">
                    Koç grubunda henüz başka aktif öğrenci bulunmuyor.
                  </p>
                  <p className="text-xs text-slate-500">
                    Yeni öğrenciler katıldığında burada düello başlatabilirsin.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {lobby.peers.map((peer) => (
                    <div
                      key={peer.id}
                      className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-xs"
                    >
                      <div className="flex items-start gap-3.5">
                        <UserAvatar
                          name={peer.displayName || peer.full_name}
                          src={peer.avatar || peer.avatar_url}
                          size="md"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-extrabold text-[#0F172A] truncate">
                            {peer.displayName || peer.full_name}
                          </div>
                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-1.5 tabular-nums">
                            <span className="font-semibold text-[#5B21B6]">Sv. {peer.level}</span>
                            <span>·</span>
                            <span>{peer.league || peer.league_name}</span>
                            <span>·</span>
                            <span>{peer.exam_type}</span>
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {peer.wins} Galibiyet · {peer.losses} Mağlubiyet
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!peer.available || peer.is_restricted}
                        onClick={() => openChallengeModalForPeer(peer)}
                        className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold transition inline-flex items-center justify-center gap-2"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        <span>
                          {!peer.available || peer.is_restricted
                            ? 'Şu An Düelloya Kapalı'
                            : 'Düello Başlat'}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SEKMESİ: DAVETLER */}
          {activeSubTab === 'invites' && lobby && (
            <div className="space-y-4">
              {lobby.incomingInvites.length === 0 && lobby.outgoingPending.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Şu anda bekleyen gelen veya giden düello daveti bulunmuyor.
                </div>
              ) : (
                lobby.outgoingPending.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-black text-[#0F172A]">
                      Rakip Bekleyen Gönderdiğin Davetler ({lobby.outgoingPending.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {lobby.outgoingPending.map((duel) => {
                        const subj = KUZGUN_SUBJECT_MAP[duel.subject];
                        return (
                          <div
                            key={duel.id}
                            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[#0F172A]">
                                Rakip: {duel.opponent_name}
                              </span>
                              <span className="text-xs font-semibold text-amber-700">
                                {formatTimeRemaining(duel.expires_at)}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 tabular-nums">
                              {subj?.label || duel.subject} · {duel.question_count} Soru ·{' '}
                              {duel.seconds_per_question} sn ·{' '}
                              {duel.stake_xp > 0 ? `${duel.stake_xp} XP` : 'Dostluk'}
                            </div>
                            <div className="text-xs font-bold text-[#5B21B6] tabular-nums">
                              Senin Skorun: {duel.challenger_score} / {duel.question_count} (
                              {formatDurationMs(duel.challenger_time_ms)})
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {/* SEKMESİ: GEÇMİŞ */}
          {activeSubTab === 'history' && lobby && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              {lobby.history.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Henüz tamamlanmış veya sonuçlanmış bir düellon yok.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {lobby.history.map((d) => {
                    const iAmChallenger = d.challenger_id === lobby.me.id;
                    const opponentLabel = iAmChallenger ? d.opponent_name : d.challenger_name;
                    const myScore = iAmChallenger ? d.challenger_score : d.opponent_score;
                    const oppScore = iAmChallenger ? d.opponent_score : d.challenger_score;
                    const iWon = d.status === 'completed' && d.winner_id === lobby.me.id;
                    const iLost =
                      d.status === 'completed' && !d.is_tie && d.winner_id !== lobby.me.id;
                    const subj = KUZGUN_SUBJECT_MAP[d.subject];

                    return (
                      <div
                        key={d.id}
                        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-[#0F172A]">
                            {opponentLabel} · {subj?.label || d.subject}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {d.question_count} Soru · {d.seconds_per_question} sn ·{' '}
                            {d.stake_xp > 0 ? `${d.stake_xp} XP Bahis` : 'Dostluk (0 XP)'}
                          </div>
                        </div>

                        <div className="flex items-center gap-4 tabular-nums">
                          {d.status === 'completed' ? (
                            <>
                              <div className="text-sm font-black text-[#0F172A]">
                                {myScore ?? 0} – {oppScore ?? 0}
                              </div>
                              <div
                                className={`text-xs font-extrabold ${
                                  iWon
                                    ? 'text-emerald-700'
                                    : iLost
                                    ? 'text-rose-600'
                                    : 'text-slate-600'
                                }`}
                              >
                                {iWon
                                  ? d.stake_xp > 0
                                    ? `Kazandın (+${d.stake_xp} XP)`
                                    : 'Kazandın'
                                  : iLost
                                  ? d.stake_xp > 0
                                    ? `Kaybettin (-${d.stake_xp} XP)`
                                    : 'Kaybettin'
                                  : 'Berabere (0 XP)'}
                              </div>
                            </>
                          ) : (
                            <div className="text-xs font-bold text-slate-500">
                              {d.status === 'rejected'
                                ? 'Reddedildi (0 XP)'
                                : d.status === 'expired'
                                ? 'Süresi Doldu (0 XP)'
                                : 'İptal Edildi (0 XP)'}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ======================================================================== */}
      {/* DÜELLO OLUŞTURMA MODALI                                                 */}
      {/* ======================================================================== */}
      {createModalOpen && lobby && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kuzgun Arenası Düello Kurulumu"
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-3xl border border-slate-200 max-w-xl w-full p-6 sm:p-7 space-y-5 shadow-2xl my-8">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-[#0F172A]">
                  Yeni Düello Başlat
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rakibin aynı sorular ve aynı süre ile oynar.
                </p>
              </div>
              <button
                type="button"
                disabled={wheelSpinning}
                onClick={() => setCreateModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1. Rakip Seçimi */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#0F172A]">
                1. Rakip Seçimi (Aynı Koç Grubu)
              </label>
              <select
                value={selectedOpponentId}
                onChange={(e) => setSelectedOpponentId(e.target.value)}
                disabled={wheelSpinning}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#F7F8FC] text-sm font-semibold text-[#0F172A]"
              >
                {lobby.peers.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.available || p.is_restricted}>
                    {p.displayName || p.full_name} · Sv. {p.level} ({p.league || p.league_name})
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Kategori Seçim Modu */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0F172A]">
                  2. Kategori / Ders Seçimi
                </span>
                <div className="inline-flex p-1 rounded-xl bg-[#F7F8FC] border border-slate-200">
                  {lobby.settings.allowManualSelection && (
                    <button
                      type="button"
                      disabled={wheelSpinning}
                      onClick={() => setSelectionMode('manual')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        selectionMode === 'manual'
                          ? 'bg-[#0F172A] text-white'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      Manuel Ders Seç
                    </button>
                  )}
                  {lobby.settings.allowWheelSelection && (
                    <button
                      type="button"
                      disabled={wheelSpinning}
                      onClick={() => setSelectionMode('wheel')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 ${
                        selectionMode === 'wheel'
                          ? 'bg-[#5B21B6] text-white'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      <Disc3 className="w-3.5 h-3.5" />
                      <span>Çarkı Çevir</span>
                    </button>
                  )}
                </div>
              </div>

              {selectionMode === 'manual' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {lobby.settings.activeSubjects.map((subjId) => {
                    const meta = KUZGUN_SUBJECT_MAP[subjId];
                    const count = lobby.subjectQuestionCounts[subjId] || 0;
                    const active = selectedSubject === subjId;
                    return (
                      <button
                        key={subjId}
                        type="button"
                        onClick={() => setSelectedSubject(subjId)}
                        className={`p-3 rounded-xl border text-left transition ${
                          active
                            ? 'bg-[#5B21B6]/10 border-[#5B21B6] text-[#0F172A]'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{meta?.label || subjId}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {count} soru hazır
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 text-center space-y-3">
                  <SubjectWheelSvg
                    subjects={lobby.settings.activeSubjects}
                    rotationDeg={wheelRotation}
                  />
                  <p className="text-xs font-semibold text-slate-600">
                    {wheelSpinning && wheelLandedSubject
                      ? `Çark dönüyor... Seçilen kategori: ${
                          KUZGUN_SUBJECT_MAP[wheelLandedSubject]?.label
                        }`
                      : 'Başlattığında çark aktif derslerden birini rastgele belirler ve düello hemen başlar.'}
                  </p>
                </div>
              )}
            </div>

            {/* 3. Soru Sayısı & 4. Süre */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[#0F172A]">3. Soru Sayısı</span>
                <div className="grid grid-cols-3 gap-2">
                  {lobby.settings.allowedQuestionCounts.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={wheelSpinning}
                      onClick={() => setSelectedQuestionCount(cnt)}
                      className={`min-h-[42px] rounded-xl text-xs font-bold border transition tabular-nums ${
                        selectedQuestionCount === cnt
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {cnt} Soru
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[#0F172A]">
                  4. Soru Başına Süre
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {lobby.settings.allowedSecondsPerQuestion.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={wheelSpinning}
                      onClick={() => setSelectedSeconds(sec)}
                      className={`min-h-[42px] rounded-xl text-xs font-bold border transition tabular-nums ${
                        selectedSeconds === sec
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {sec} Saniye
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 5. XP Bahsi (Serbest Tutar + Hızlı Kısayollar) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="kuzgun-custom-stake-input"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  5. Bahis XP
                </label>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  Harcanabilir XP: <strong className="text-[#5B21B6]">{lobby.me.spendable_xp} XP</strong>
                  {lobby.settings.maxStakeXp !== null
                    ? ` · Üst Sınır: ${lobby.settings.maxStakeXp} XP`
                    : ' · Limitsiz'}
                </span>
              </div>

              {lobby.settings.allowCustomStake !== false && (
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="kuzgun-custom-stake-input"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={
                        lobby.settings.maxStakeXp !== null
                          ? Math.min(lobby.me.spendable_xp, lobby.settings.maxStakeXp)
                          : lobby.me.spendable_xp
                      }
                      step={1}
                      disabled={wheelSpinning}
                      value={stakeInputText}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStakeInputText(val);
                        const num = val.trim() === '' ? 0 : Number.parseInt(val, 10);
                        if (Number.isInteger(num) && num >= 0) {
                          setSelectedStakeXp(num);
                        }
                      }}
                      placeholder="Örn: 0, 75, 250, 500..."
                      className={`w-full min-h-[44px] pl-3.5 pr-12 py-2.5 rounded-xl border text-sm font-black tabular-nums transition ${
                        stakeValidationState.valid
                          ? 'border-slate-200 bg-[#F7F8FC] text-[#0F172A] focus:border-[#5B21B6] focus:bg-white'
                          : 'border-rose-300 bg-rose-50/50 text-rose-900'
                      }`}
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-500 pointer-events-none">
                      XP
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={wheelSpinning || lobby.me.spendable_xp <= 0}
                    onClick={() => {
                      const maxPossible =
                        lobby.settings.maxStakeXp !== null
                          ? Math.min(lobby.me.spendable_xp, lobby.settings.maxStakeXp)
                          : lobby.me.spendable_xp;
                      setSelectedStakeXp(maxPossible);
                      setStakeInputText(String(maxPossible));
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-[#0F172A] whitespace-nowrap"
                  >
                    Tümü
                  </button>
                </div>
              )}

              {/* Hızlı Seçim Kısayolları */}
              <div className="flex flex-wrap gap-2">
                {lobby.settings.allowedStakeOptions.map((stake) => {
                  const maxCap = lobby.settings.maxStakeXp;
                  const withinCap = maxCap === null || stake <= maxCap;
                  const canAfford = (stake === 0 || lobby.me.spendable_xp >= stake) && withinCap;
                  const isActive = stakeValidationState.valid && stakeValidationState.value === stake;
                  return (
                    <button
                      key={stake}
                      type="button"
                      disabled={wheelSpinning || !canAfford}
                      onClick={() => {
                        setSelectedStakeXp(stake);
                        setStakeInputText(String(stake));
                      }}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition tabular-nums ${
                        isActive
                          ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                          : canAfford
                          ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      {stake === 0 ? '0 XP (Dostluk)' : `${stake} XP`}
                    </button>
                  );
                })}
              </div>

              {!stakeValidationState.valid && stakeValidationState.error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
                  {stakeValidationState.error}
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                Davet gönderildiğinde XP kesilmez. Kazanan +{stakeValidationState.value} XP alır,
                kaybeden -{stakeValidationState.value} XP verir. Reddedilen veya süresi dolan
                davetlerde 0 XP değişimi olur.
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={
                startingDuel ||
                wheelSpinning ||
                !selectedOpponentId ||
                !stakeValidationState.valid
              }
              onClick={() => void handleStartChallengerSession()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white text-sm font-black transition inline-flex items-center justify-center gap-2"
            >
              {selectionMode === 'wheel' ? (
                <Disc3 className={`w-4 h-4 ${wheelSpinning ? 'animate-spin' : ''}`} />
              ) : (
                <Swords className="w-4 h-4" />
              )}
              <span>
                {wheelSpinning
                  ? 'Çark Dönüyor...'
                  : startingDuel
                  ? 'Düello Hazırlanıyor...'
                  : selectionMode === 'wheel'
                  ? 'Çarkı Çevir ve Düelloyu Başlat'
                  : 'Düelloyu Başlat ve İlk Turu Oyna'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* SONUÇ VE AÇIKLAMA MODALI                                                */}
      {/* ======================================================================== */}
      {matchResult && lobby && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Düello Sonucu"
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-6 sm:p-7 space-y-5 shadow-2xl my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#5B21B6]/10 text-[#5B21B6] flex items-center justify-center">
                  {matchResult.mode === 'challenger_sent' ? (
                    <Award className="w-5 h-5" />
                  ) : (
                    <Trophy className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-[#0F172A]">
                    {matchResult.mode === 'challenger_sent'
                      ? 'İlk Tur Tamamlandı · Davet Gönderildi'
                      : matchResult.duel.is_tie
                      ? 'Düello Berabere Bitti'
                      : matchResult.duel.winner_id === lobby.me.id
                      ? 'Tebrikler, Düelloyu Kazandın!'
                      : 'Düello Tamamlandı'}
                  </h2>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Skorun: {matchResult.myScore} / {matchResult.duel.question_count} · Süre:{' '}
                    {formatDurationMs(matchResult.myTimeMs)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMatchResult(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {matchResult.mode === 'challenger_sent' ? (
              <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 text-xs sm:text-sm text-slate-700">
                <strong>{matchResult.duel.opponent_name}</strong> davetini kabul edip aynı{' '}
                {matchResult.duel.question_count} soruyu çözdüğünde kazanan belirlenecek. Reddetme
                veya süre dolumu hâlinde <strong>0 XP</strong> değişimi olur.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-center tabular-nums">
                <div className="p-4 rounded-2xl bg-[#F7F8FC] border border-slate-200">
                  <div className="text-xs text-slate-500">{matchResult.duel.challenger_name}</div>
                  <div className="text-2xl font-black text-[#0F172A] mt-1">
                    {matchResult.duel.challenger_score} / {matchResult.duel.question_count}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDurationMs(matchResult.duel.challenger_time_ms)}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[#F7F8FC] border border-slate-200">
                  <div className="text-xs text-slate-500">{matchResult.duel.opponent_name}</div>
                  <div className="text-2xl font-black text-[#0F172A] mt-1">
                    {matchResult.duel.opponent_score ?? 0} / {matchResult.duel.question_count}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDurationMs(matchResult.duel.opponent_time_ms)}
                  </div>
                </div>
              </div>
            )}

            {/* Soru Çözüm Özeti */}
            <div className="space-y-2.5">
              <div className="text-xs font-extrabold text-[#0F172A]">Soru Analizi</div>
              {matchResult.breakdown.map((item, idx) => {
                const q = matchResult.questions[idx];
                const letters = ['A', 'B', 'C', 'D', 'E'];
                return (
                  <div
                    key={item.questionId}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-[#F7F8FC] space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">
                        {idx + 1}. {q?.question_text}
                      </span>
                      {item.isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                    </div>
                    <div className="text-slate-600">
                      Doğru Cevap:{' '}
                      <strong className="text-emerald-700">
                        {letters[item.correctIndex]} — {q?.options[item.correctIndex]}
                      </strong>
                    </div>
                    {item.shortExplanation && (
                      <div className="text-slate-500">{item.shortExplanation}</div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setMatchResult(null)}
              className="w-full min-h-[44px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-bold"
            >
              Arenaya Dön
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
