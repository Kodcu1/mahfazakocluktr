import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Clock,
  CheckCircle2,
  TrendingUp,
  Target,
  ChevronRight,
  Play,
  X,
  NotebookPen,
  Sparkles,
  Info,
  Flame,
  Shield,
  Swords,
  CalendarDays,
  Plus,
  Trash2,
  ShieldCheck,
  Hourglass,
  MapPin,
  Lock,
  Compass,
  Megaphone,
  Trees,
  Landmark,
  BookOpen,
  Globe,
  FlaskConical,
  Crown,
  ChevronDown,
  ChevronUp,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  DailyQuestion,
  DailyQuestionSubmission,
  ExamResult,
  FrekansNotification,
  GameWorldConfig,
  GlobalQuestTemplate,
  LeagueSeasonConfig,
  PomodoroSession,
  RewardClaim,
  RewardItem,
  StudentPersonalGoal,
  StudentProfile,
  StudyLog,
  StudyProof,
  StudyTask,
  XpEconomyConfig,
  XpTransaction,
} from '../../types';
import { ActiveTab } from '../Sidebar';
import { getDailyTargetMinutesForProfile, getExamProfileSummaryLabel } from '../../config/exams';
import { WeeklyGoalInsight } from '../WeeklyGoalInsight';
import { SemesterMilestonesCard } from '../SemesterMilestonesCard';
import { LeagueCrestSvg } from '../common/LeagueCrests';
import {
  COSMETIC_FRAMES,
  COSMETIC_TITLES,
  EvaluatedWorldRegion,
  computeAcademicLevel,
  computeActiveSeasonScore,
  decodeQuestTagMeta,
  evaluateAcademicBadges,
  evaluateWorldRegionsProgress,
  getNextLeagueInfo,
  getXpRuleByEventKey,
  normalizeGameWorldConfig,
  normalizeLeagueSeasonConfig,
} from '../../config/leagueAndXpConfig';
import { PEDAGOGICAL_TYPE_LABELS } from '../../services/aiAssistantService';

interface GenelBakisViewProps {
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs?: StudyProof[];
  pomodoroSessions: PomodoroSession[];
  xpTransactions: XpTransaction[];
  rewards: RewardItem[];
  claims: RewardClaim[];
  frekansNotifications: FrekansNotification[];
  dailyQuestions: DailyQuestion[];
  questionSubmissions: DailyQuestionSubmission[];
  leagueSeasonConfig?: LeagueSeasonConfig;
  xpEconomyConfig?: XpEconomyConfig;
  gameWorldConfig?: GameWorldConfig;
  personalGoals?: StudentPersonalGoal[];
  equippedFrameId?: string;
  equippedTitleId?: string;
  onSavePersonalGoals?: (goals: StudentPersonalGoal[]) => void;
  onToggleTask: (id: string) => void;
  onNavigate: (tab: ActiveTab) => void;
  onSolveDailyQuestion: (qId: string, ans: string) => void;
}

export function estimateRemainingTodayXp(
  tasks: StudyTask[],
  todayIso: string
): { remainingXp: number; remainingTaskCount: number } {
  const active = tasks.filter(
    (t) => t.published_to_student !== false && t.status !== 'İptal edildi'
  );
  const dueToday = active.filter((t) => t.due_date === todayIso);
  const scoped = dueToday.length > 0 ? dueToday : active;
  const remaining = scoped.filter(
    (t) =>
      !t.xpAwarded &&
      !t.completed &&
      t.status !== 'Tamamlandı' &&
      t.status !== 'Onaylandı'
  );
  const remainingXp = remaining.reduce((acc, t) => acc + (t.xp_reward ?? 50), 0);
  return { remainingXp, remainingTaskCount: remaining.length };
}

function resolveTaskQuestState(task: StudyTask): {
  label: string;
  tone: 'verified' | 'proof_pending' | 'completed' | 'pending';
} {
  const status = task.status || (task.completed ? 'Tamamlandı' : 'Bekliyor');
  if (status === 'Onaylandı') {
    return { label: 'Koç Onaylı', tone: 'verified' };
  }
  if (
    status === 'Kanıt Gönderildi' ||
    status === 'Kanıt gönderildi' ||
    status === 'İnceleme bekliyor'
  ) {
    return { label: 'Kanıt Onay Bekliyor', tone: 'proof_pending' };
  }
  if (task.completed || status === 'Tamamlandı') {
    return { label: 'Tamamlandı', tone: 'completed' };
  }
  if (status === 'Revizyon' || status === 'Revizyon istendi') {
    return { label: 'Revizyon Gerekli', tone: 'proof_pending' };
  }
  return { label: 'Bekleyen Görev', tone: 'pending' };
}

const GLOBAL_QUEST_KIND_LABELS: Record<GlobalQuestTemplate['kind'], string> = {
  daily: 'Günlük Görev',
  weekly: 'Haftalık Görev',
  mastery: 'Ustalık Görevi',
  boss: 'Boss Görevi',
  seasonal: 'Sezonluk Etkinlik',
  group: 'Grup Meydan Okuması',
  challenge: 'Özel Meydan Okuma',
};

function renderRegionIcon(visualKey: EvaluatedWorldRegion['visualKey']) {
  switch (visualKey) {
    case 'forest':
      return <Trees className="w-4 h-4" />;
    case 'fortress':
      return <Landmark className="w-4 h-4" />;
    case 'stage':
      return <BookOpen className="w-4 h-4" />;
    case 'atlas':
      return <Globe className="w-4 h-4" />;
    case 'lab':
      return <FlaskConical className="w-4 h-4" />;
    case 'arena':
      return <Swords className="w-4 h-4" />;
    case 'temple':
      return <Compass className="w-4 h-4" />;
    case 'tower':
    default:
      return <Crown className="w-4 h-4" />;
  }
}

export function GenelBakisView({
  student,
  tasks,
  exams,
  studyLogs,
  proofs = [],
  pomodoroSessions,
  xpTransactions,
  dailyQuestions,
  questionSubmissions,
  leagueSeasonConfig,
  xpEconomyConfig,
  gameWorldConfig,
  personalGoals = [],
  equippedFrameId,
  equippedTitleId,
  onSavePersonalGoals,
  onToggleTask,
  onNavigate,
  onSolveDailyQuestion,
}: GenelBakisViewProps) {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const [solvingQuestionId, setSolvingQuestionId] = useState<string | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string>('');
  const [xpTooltipOpen, setXpTooltipOpen] = useState(false);
  const xpTooltipContainerRef = useRef<HTMLDivElement | null>(null);

  const [worldMapExpanded, setWorldMapExpanded] = useState(
    () => gw.themeAndMotion.studentDefaultHomeMode !== 'compact_classic'
  );
  const [selectedRegion, setSelectedRegion] = useState<EvaluatedWorldRegion | null>(null);
  const [selectedQuestTask, setSelectedQuestTask] = useState<StudyTask | null>(null);
  const [selectedGlobalQuest, setSelectedGlobalQuest] = useState<GlobalQuestTemplate | null>(null);

  const [goalTitleInput, setGoalTitleInput] = useState('');
  const [goalTargetInput, setGoalTargetInput] = useState('');
  const [goalCategoryInput, setGoalCategoryInput] = useState<StudentPersonalGoal['category']>('gunluk');

  useEffect(() => {
    setWorldMapExpanded(gw.themeAndMotion.studentDefaultHomeMode !== 'compact_classic');
  }, [gw.themeAndMotion.studentDefaultHomeMode]);

  useEffect(() => {
    if (!xpTooltipOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setXpTooltipOpen(false);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (
        xpTooltipContainerRef.current &&
        !xpTooltipContainerRef.current.contains(e.target as Node)
      ) {
        setXpTooltipOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [xpTooltipOpen]);

  const profileSummary = getExamProfileSummaryLabel(student.exam_type, student.ayt_field);
  const dailyTargetMinutes = getDailyTargetMinutesForProfile(student.exam_type);
  const todayIso = new Date().toISOString().split('T')[0];

  const normalizedConfig = useMemo(
    () => normalizeLeagueSeasonConfig(leagueSeasonConfig),
    [leagueSeasonConfig]
  );

  const activeSeason = useMemo(
    () =>
      normalizedConfig.seasons.find((s) => s.id === normalizedConfig.activeSeasonId) ||
      normalizedConfig.seasons.find((s) => s.status === 'active') ||
      normalizedConfig.seasons[0] ||
      null,
    [normalizedConfig]
  );

  const seasonDaysRemaining = useMemo(() => {
    if (!activeSeason?.endDate) return 0;
    const diff = Date.parse(`${activeSeason.endDate}T23:59:59`) - Date.now();
    return Math.max(0, Math.ceil(diff / 86400_000));
  }, [activeSeason]);

  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );

  const leagueInfo = useMemo(
    () => getNextLeagueInfo(student.earned_xp_total, normalizedConfig.leagues),
    [student.earned_xp_total, normalizedConfig.leagues]
  );

  const seasonScoreInfo = useMemo(
    () => computeActiveSeasonScore(xpTransactions, activeSeason),
    [xpTransactions, activeSeason]
  );

  const evaluatedRegions = useMemo(
    () =>
      evaluateWorldRegionsProgress({
        examType: student.exam_type,
        aytField: student.ayt_field,
        regions: gw.regions,
        studyLogs,
        exams,
        pomodoroSessions,
        tasks,
        streakDays: student.streak_days,
      }),
    [
      student.exam_type,
      student.ayt_field,
      gw.regions,
      studyLogs,
      exams,
      pomodoroSessions,
      tasks,
      student.streak_days,
    ]
  );

  const unlockedRegionsCount = useMemo(
    () => evaluatedRegions.filter((r) => r.status !== 'locked').length,
    [evaluatedRegions]
  );

  const dynamicBadges = useMemo(
    () =>
      evaluateAcademicBadges({
        studyLogs,
        proofs,
        pomodoroSessions,
        tasks,
        exams,
        streakDays: student.streak_days,
        earnedXpTotal: student.earned_xp_total,
        badgeCatalog: gw.badges,
        minPomodoroMinutes: gw.pomodoro.minValidMinutes,
      }),
    [
      studyLogs,
      proofs,
      pomodoroSessions,
      tasks,
      exams,
      student.streak_days,
      student.earned_xp_total,
      gw.badges,
      gw.pomodoro.minValidMinutes,
    ]
  );

  const earnedDynamicBadgesCount = useMemo(
    () => dynamicBadges.filter((b) => b.status === 'earned').length,
    [dynamicBadges]
  );

  const activeGlobalQuests = useMemo(
    () =>
      gw.globalQuests.filter(
        (q) => q.active && q.examTypes.includes(student.exam_type)
      ),
    [gw.globalQuests, student.exam_type]
  );

  const taskCompletionRule = useMemo(
    () => getXpRuleByEventKey(xpEconomyConfig, 'task_completion'),
    [xpEconomyConfig]
  );

  const motionDisabled = gw.themeAndMotion.animationIntensity === 'off';

  const activeFrame = useMemo(
    () =>
      COSMETIC_FRAMES.find((f) => f.id === equippedFrameId) || COSMETIC_FRAMES[0],
    [equippedFrameId]
  );

  const activeTitle = useMemo(
    () =>
      COSMETIC_TITLES.find((t) => t.id === equippedTitleId) || COSMETIC_TITLES[0],
    [equippedTitleId]
  );

  const todayStats = useMemo(() => {
    const todayLogs = studyLogs.filter((l) => l.date === todayIso);
    const logMins = todayLogs.reduce((acc, l) => acc + l.duration_minutes, 0);
    const pomoMins = pomodoroSessions
      .filter((s) => s.ended_at.startsWith(todayIso))
      .reduce((acc, s) => acc + s.actual_minutes, 0);
    const todayQuestions = todayLogs.reduce((acc, l) => acc + l.solved_questions, 0);
    const totalQuestions = studyLogs.reduce((acc, l) => acc + l.solved_questions, 0);
    const approvedMinutes =
      studyLogs
        .filter((l) => l.review_status === 'Onaylandı')
        .reduce((acc, l) => acc + l.duration_minutes, 0) +
      pomodoroSessions
        .filter((s) => s.completed && s.actual_minutes >= 15)
        .reduce((acc, s) => acc + s.actual_minutes, 0);
    const pendingProofReviews =
      proofs.filter((p) => p.status === 'İnceleniyor').length +
      tasks.filter(
        (t) =>
          t.status === 'Kanıt Gönderildi' ||
          t.status === 'Kanıt gönderildi' ||
          t.status === 'İnceleme bekliyor'
      ).length;

    return {
      todayMinutes: logMins + pomoMins,
      todayQuestions,
      totalQuestions,
      approvedMinutes,
      pendingProofReviews,
    };
  }, [studyLogs, pomodoroSessions, proofs, tasks, todayIso]);

  const todayTargetPercent = Math.min(
    100,
    Math.round((todayStats.todayMinutes / Math.max(1, dailyTargetMinutes)) * 100)
  );

  const latestExam = exams[0] || null;
  const previousExam = exams[1] || null;
  const examNetDelta =
    latestExam && previousExam
      ? Math.round((latestExam.total_net - previousExam.total_net) * 100) / 100
      : null;

  const activeDailyQuestion = dailyQuestions[0] || null;
  const dailySubmission = activeDailyQuestion
    ? questionSubmissions.find(
        (s) => s.question_id === activeDailyQuestion.id && s.student_id === student.id
      )
    : null;

  const activePublishedTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.published_to_student !== false && t.status !== 'İptal edildi'
      ),
    [tasks]
  );

  const specialQuests = useMemo(() => {
    const bossQuests: Array<{ task: StudyTask; meta: ReturnType<typeof decodeQuestTagMeta> }> = [];
    const weeklyEvents: Array<{ task: StudyTask; meta: ReturnType<typeof decodeQuestTagMeta> }> = [];
    activePublishedTasks.forEach((task) => {
      const meta = decodeQuestTagMeta(task);
      if (meta.questKind === 'boss') bossQuests.push({ task, meta });
      else if (meta.questKind === 'weekly_event') weeklyEvents.push({ task, meta });
    });
    return { bossQuests, weeklyEvents };
  }, [activePublishedTasks]);

  const todayTasks = useMemo(() => {
    const dueToday = activePublishedTasks.filter((t) => t.due_date === todayIso);
    return (dueToday.length > 0 ? dueToday : activePublishedTasks).slice(0, 6);
  }, [activePublishedTasks, todayIso]);

  const remainingTodayXp = useMemo(
    () => estimateRemainingTodayXp(tasks, todayIso),
    [tasks, todayIso]
  );

  const handleAddPersonalGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSavePersonalGoals || !goalTitleInput.trim()) return;
    const nextGoal: StudentPersonalGoal = {
      id: `pg-${Date.now()}`,
      title: goalTitleInput.trim().slice(0, 80),
      targetLabel: goalTargetInput.trim().slice(0, 48) || 'Tamamla',
      category: goalCategoryInput,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    onSavePersonalGoals([nextGoal, ...personalGoals]);
    setGoalTitleInput('');
    setGoalTargetInput('');
  };

  const handleTogglePersonalGoal = (goalId: string) => {
    if (!onSavePersonalGoals) return;
    const next = personalGoals.map((g) =>
      g.id === goalId
        ? {
            ...g,
            completed: !g.completed,
            completedAt: !g.completed ? new Date().toISOString() : undefined,
          }
        : g
    );
    onSavePersonalGoals(next);
  };

  const handleDeletePersonalGoal = (goalId: string) => {
    if (!onSavePersonalGoals) return;
    onSavePersonalGoals(personalGoals.filter((g) => g.id !== goalId));
  };

  const initials = (student.full_name || 'Ö')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* WORLD ANNOUNCEMENT BANNER (Super Admin Broadcast) */}
      {gw.themeAndMotion.worldAnnouncementBanner.trim() && (
        <div className="bg-[#FFFBEB] student-dark:bg-amber-500/15 border border-[#FDE68A] student-dark:border-amber-400/35 rounded-2xl px-4 py-3 flex items-start sm:items-center gap-3 text-xs sm:text-sm text-[#92400E] student-dark:text-amber-200">
          <Megaphone className="w-4 h-4 text-[#D97706] student-dark:text-amber-300 shrink-0 mt-0.5 sm:mt-0" />
          <div className="flex-1 min-w-0 font-semibold">
            {gw.themeAndMotion.worldAnnouncementBanner}
          </div>
          {gw.themeAndMotion.featuredEventTitle.trim() && (
            <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-lg bg-white/80 student-dark:bg-amber-500/20 text-[11px] font-bold text-[#B45309] student-dark:text-amber-200 shrink-0">
              {gw.themeAndMotion.featuredEventTitle}
            </span>
          )}
        </div>
      )}

      {/* ACADEMY PLAYER HUD */}
      <motion.section
        initial={motionDisabled ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: motionDisabled ? 0 : 0.28 }}
        className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          {/* Player Identity + Frame + Level */}
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              <div
                className={`w-16 h-16 rounded-2xl overflow-hidden bg-[#F0FDFA] student-dark:bg-[#1D2742] flex items-center justify-center font-extrabold text-lg text-[#0F766E] student-dark:text-sky-300 ${activeFrame.ringClass}`}
              >
                {student.avatar_url ? (
                  <img
                    src={student.avatar_url}
                    alt={student.full_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
              <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950 text-[10px] font-extrabold tabular-nums border border-white student-dark:border-[#131B2E]">
                Sv.{levelInfo.level}
              </span>
            </div>

            <div className="min-w-0 space-y-1 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="mhfz-accent-text student-dark:text-sky-400">
                  {profileSummary}
                </span>
                <span className="text-[#D1D5DB] student-dark:text-slate-600">·</span>
                <span className="text-[#D97706] student-dark:text-amber-300 font-bold">
                  {activeTitle.label}
                </span>
                <span className="text-[#D1D5DB] student-dark:text-slate-600">·</span>
                <span className="inline-flex items-center gap-1 text-[#D97706] student-dark:text-amber-400 font-bold tabular-nums">
                  <Flame
                    className={`w-3.5 h-3.5 ${
                      student.streak_days > 0 ? 'animate-flame' : 'opacity-50'
                    }`}
                  />
                  {student.streak_days} Gün Seri
                </span>
                {gw.general.goldEnabled && (
                  <>
                    <span className="text-[#D1D5DB] student-dark:text-slate-600">·</span>
                    <span className="text-[#B45309] student-dark:text-amber-300 font-bold tabular-nums">
                      {student.gold ?? 0} Altın
                    </span>
                  </>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827] student-dark:text-white truncate">
                İyi çalışmalar, {student.full_name}
              </h2>

              <div className="max-w-md space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
                  <span className="text-[#6B7280] student-dark:text-slate-300">
                    {levelInfo.title} · Seviye {levelInfo.level}
                  </span>
                  <span className="mhfz-accent-text student-dark:text-sky-400">
                    {student.earned_xp_total} / {levelInfo.nextLevelMinXp} Kalıcı XP
                  </span>
                </div>
                <div className="w-full h-2 bg-[#F3F4F6] student-dark:bg-[#0B1020] rounded-full overflow-hidden">
                  <div
                    className="h-full mhfz-accent-bg student-dark:bg-gradient-to-r student-dark:from-sky-400 student-dark:to-violet-500 rounded-full transition-all duration-300"
                    style={{ width: `${levelInfo.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* League Crest + Season Status + Quick Actions */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('ligler')}
              className="px-3.5 py-2 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#0F766E] student-dark:hover:border-sky-400/60 flex items-center gap-2.5 text-left transition"
            >
              <LeagueCrestSvg
                leagueName={leagueInfo.current.name}
                accentColor={leagueInfo.current.accentColor}
                size="sm"
              />
              <div className="tabular-nums">
                <div className="text-xs font-extrabold text-[#111827] student-dark:text-white">
                  {leagueInfo.current.name} Ligi
                </div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-300">
                  {activeSeason ? `${activeSeason.name.split(':')[0]} · ` : ''}
                  {seasonScoreInfo.seasonScore} Sezon Puanı
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('odak-odasi')}
              className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#111827] student-dark:bg-sky-500 hover:bg-[#1F2937] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-bold text-xs transition inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Odak Başlat
            </button>
            <button
              type="button"
              onClick={() => onNavigate('calisma-kaydi')}
              className="min-h-[42px] px-4 py-2.5 rounded-xl bg-white student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] student-dark:hover:bg-slate-700/60 border border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-slate-100 font-semibold text-xs transition inline-flex items-center gap-2 whitespace-nowrap"
            >
              <NotebookPen className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
              Çalışma Ekle
            </button>
          </div>
        </div>

        {/* HUD Sub-strip: Daily Goal Bar + Weekly Goal Insight + Season Countdown */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center pt-4 border-t border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="lg:col-span-7 space-y-2.5 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#111827] student-dark:text-slate-100">
                <Target className="w-4 h-4 mhfz-accent-text student-dark:text-sky-400" />
                Günlük Çalışma Hedefi
              </span>
              <span className="text-[#111827] student-dark:text-white">
                {todayStats.todayMinutes} / {dailyTargetMinutes} dk (%{todayTargetPercent})
              </span>
            </div>
            <div className="w-full h-2.5 bg-[#F3F4F6] student-dark:bg-[#0B1020] rounded-full overflow-hidden">
              <div
                className="h-full mhfz-accent-bg student-dark:bg-sky-400 rounded-full transition-all duration-300 motion-reduce:transition-none"
                style={{ width: `${todayTargetPercent}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] student-dark:text-slate-400">
              <span>
                Doğrulanmış Süre:{' '}
                <strong className="text-[#111827] student-dark:text-slate-200">
                  {todayStats.approvedMinutes} dk
                </strong>
                {todayStats.pendingProofReviews > 0
                  ? ` · ${todayStats.pendingProofReviews} kanıt koç onayında`
                  : ''}
              </span>
              {activeSeason && (
                <span>
                  {activeSeason.name}: <strong className="text-[#0F766E] student-dark:text-amber-300">{seasonDaysRemaining} gün kaldı</strong>
                </span>
              )}
            </div>

            {activeDailyQuestion && (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#6B7280] student-dark:text-slate-300 inline-flex items-center gap-1.5 truncate">
                  <Sparkles className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400 shrink-0" />
                  <strong className="text-[#111827] student-dark:text-white">Günün Sorusu:</strong>
                  <span className="truncate">{activeDailyQuestion.title}</span>
                </span>
                {dailySubmission ? (
                  <span className="text-[#0F766E] student-dark:text-emerald-400 font-bold tabular-nums shrink-0">
                    Tamamlandı (+{dailySubmission.xp_earned} XP)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSolvingQuestionId(activeDailyQuestion.id);
                      setSelectedAnswer('');
                    }}
                    className="font-bold text-[#0F766E] student-dark:text-amber-300 hover:underline whitespace-nowrap shrink-0 tabular-nums"
                  >
                    Soruyu Çöz (+{activeDailyQuestion.xp_reward} XP)
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <WeeklyGoalInsight
              student={student}
              tasks={tasks}
              onOpenTasks={() => onNavigate('gorevlerim')}
            />
          </div>
        </div>
      </motion.section>

      {/* CORE METRICS */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
        <button
          type="button"
          onClick={() => onNavigate('odak-odasi')}
          className="text-left bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-[#0F766E] student-dark:hover:border-sky-400/70 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] student-dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
              Bugünkü Süre
            </span>
            <ChevronRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#111827] student-dark:text-white">
            {todayStats.todayMinutes} dk
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Günlük hedef: {dailyTargetMinutes} dk
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('calisma-kaydi')}
          className="text-left bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-[#0F766E] student-dark:hover:border-sky-400/70 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] student-dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <NotebookPen className="w-4 h-4 text-[#0F766E] student-dark:text-emerald-400" />
              Çözülen Soru
            </span>
            <ChevronRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#111827] student-dark:text-white">
            {todayStats.todayQuestions} soru
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Toplam kayıtlı: {todayStats.totalQuestions} soru
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deneme-merkezi')}
          className="text-left bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-[#0F766E] student-dark:hover:border-sky-400/70 transition space-y-2"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#6B7280] student-dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#0F766E] student-dark:text-violet-400" />
              Son Deneme Neti
            </span>
            <ChevronRight className="w-4 h-4" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-3xl font-extrabold text-[#111827] student-dark:text-white">
              {latestExam ? `${latestExam.total_net} Net` : 'Kayıt Yok'}
            </div>
            {examNetDelta !== null && (
              <span
                className={`text-xs font-bold ${
                  examNetDelta >= 0
                    ? 'text-[#0F766E] student-dark:text-emerald-400'
                    : 'text-[#DC2626] student-dark:text-rose-400'
                }`}
              >
                {examNetDelta >= 0 ? `+${examNetDelta}` : examNetDelta}
              </span>
            )}
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400 truncate">
            {latestExam
              ? `${latestExam.exam_name} · Hedef ${latestExam.target_net}`
              : 'İlk denemeni eklemek için tıkla'}
          </div>
        </button>
      </section>

      {/* MAHAFAZA — AKADEMİ DÜNYASI (8 Bölge İlerleme Haritası) */}
      <section className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#0F766E] student-dark:text-sky-400">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{gw.general.worldName}</span>
              {gw.themeAndMotion.featuredEventTitle.trim() && (
                <>
                  <span className="text-[#D1D5DB] student-dark:text-slate-600">·</span>
                  <span className="text-[#D97706] student-dark:text-amber-300">
                    {gw.themeAndMotion.featuredEventTitle}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
              {gw.themeAndMotion.featuredEventSubtitle || gw.general.seasonTagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
            <button
              type="button"
              onClick={() => onNavigate('profilim')}
              className="px-3 py-1.5 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/15 border border-[#FDE68A] student-dark:border-amber-400/35 text-xs font-bold text-[#B45309] student-dark:text-amber-300 hover:border-amber-400 transition"
            >
              {earnedDynamicBadgesCount}/{dynamicBadges.length} Rozet
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/15 border border-[#99F6E4] student-dark:border-sky-500/35 text-xs font-bold text-[#0F766E] student-dark:text-sky-300">
              {unlockedRegionsCount}/{evaluatedRegions.length} Bölge Açık
            </span>
            <button
              type="button"
              onClick={() => setWorldMapExpanded((prev) => !prev)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700 text-xs font-semibold text-[#111827] student-dark:text-slate-100 inline-flex items-center gap-1"
            >
              {worldMapExpanded ? (
                <>
                  Daralt <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Haritayı Aç <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {worldMapExpanded && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            {evaluatedRegions.map((region) => {
              const isLocked = region.status === 'locked';
              const isMastered = region.status === 'mastered';
              return (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => setSelectedRegion(region)}
                  className={`text-left p-4 rounded-2xl border transition space-y-2.5 ${
                    isMastered
                      ? 'bg-[#FFFBEB]/70 student-dark:bg-amber-500/10 border-[#FDE68A] student-dark:border-amber-400/40 hover:border-amber-400'
                      : isLocked
                      ? 'bg-[#F9FAFB]/80 student-dark:bg-[#0B1020] border-[#E5E7EB] student-dark:border-slate-800 opacity-85 hover:opacity-100'
                      : 'bg-[#F0FDFA]/50 student-dark:bg-[#1D2742] border-[#99F6E4] student-dark:border-sky-500/35 hover:border-[#0F766E] student-dark:hover:border-sky-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{
                        backgroundColor: isLocked ? '#9CA3AF' : region.accentColor || '#0F766E',
                      }}
                    >
                      {isLocked ? <Lock className="w-4 h-4" /> : renderRegionIcon(region.visualKey)}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tabular-nums ${
                        isMastered
                          ? 'bg-[#FEF3C7] student-dark:bg-amber-500/20 text-[#B45309] student-dark:text-amber-300'
                          : isLocked
                          ? 'bg-[#E5E7EB] student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-400'
                          : 'bg-[#CCFBF1] student-dark:bg-emerald-500/20 text-[#0F766E] student-dark:text-emerald-300'
                      }`}
                    >
                      {isMastered ? 'Ustalık' : isLocked ? 'Kilitli' : 'Açık'}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#111827] student-dark:text-white truncate">
                      {region.order}. {region.title}
                    </div>
                    <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                      {region.subtitle}
                    </div>
                  </div>

                  <div className="space-y-1 tabular-nums">
                    <div className="flex items-center justify-between text-[10px] font-semibold">
                      <span className="text-[#6B7280] student-dark:text-slate-400">
                        {region.matchedLogsCount} kayıt · {region.matchedQuestionsCount} soru
                      </span>
                      <span className="text-[#0F766E] student-dark:text-sky-300 font-bold">
                        %{region.masteryPercent}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#E5E7EB] student-dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${region.masteryPercent}%`,
                          backgroundColor: isLocked ? '#9CA3AF' : region.accentColor || '#0F766E',
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* GLOBAL ACADEMY QUESTS (Super Admin Central Events) */}
      {activeGlobalQuests.length > 0 && (
        <section className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0F766E] student-dark:text-sky-400">
              <Compass className="w-4 h-4" />
              Akademi Dünya Görevleri ({student.exam_type})
            </div>
            <span className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
              {activeGlobalQuests.length} aktif etkinlik
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {activeGlobalQuests.slice(0, 6).map((gq) => (
              <button
                key={gq.id}
                type="button"
                onClick={() => setSelectedGlobalQuest(gq)}
                className="text-left p-4 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#0F766E] student-dark:hover:border-sky-400 transition space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] student-dark:bg-sky-500/20 text-[#0F766E] student-dark:text-sky-300 text-[10px] font-extrabold uppercase">
                    {GLOBAL_QUEST_KIND_LABELS[gq.kind]}
                  </span>
                  <span className="text-xs font-extrabold text-[#D97706] student-dark:text-amber-300 tabular-nums">
                    +{gq.xpReward} XP · +{gq.seasonPointsReward} Sezon
                  </span>
                </div>
                <div className="text-xs font-extrabold text-[#111827] student-dark:text-white line-clamp-1">
                  {gq.title}
                </div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-300 line-clamp-2">
                  {gq.completionCriteria}
                </div>
                <div className="text-[10px] font-semibold text-[#0F766E] student-dark:text-sky-400 tabular-nums">
                  {gq.subject} · {gq.durationMinutes} dk
                  {gq.targetQuestions > 0 ? ` · ${gq.targetQuestions} soru` : ''}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* BOSS QUESTS & WEEKLY ACADEMIC EVENTS (Shown when coach assigns Boss/Event tasks) */}
      {(specialQuests.bossQuests.length > 0 || specialQuests.weeklyEvents.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {specialQuests.bossQuests.length > 0 && (
            <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-amber-300/70 student-dark:border-amber-400/35 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#B45309] student-dark:text-amber-300">
                  <Swords className="w-4 h-4" />
                  Akademik Boss Görevleri
                </div>
                <span className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                  {specialQuests.bossQuests.length} görev
                </span>
              </div>
              <div className="space-y-2.5">
                {specialQuests.bossQuests.slice(0, 3).map(({ task, meta }) => {
                  const st = resolveTaskQuestState(task);
                  return (
                    <div
                      key={task.id}
                      onClick={() =>
                        task.requires_proof && !task.proof_image_url
                          ? onNavigate('gorevlerim')
                          : onToggleTask(task.id)
                      }
                      className="p-3.5 rounded-xl bg-[#FFFBEB]/60 student-dark:bg-[#1D2742] border border-[#FDE68A] student-dark:border-amber-400/30 cursor-pointer hover:border-amber-400 transition space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#111827] student-dark:text-white truncate">
                          {task.title}
                        </span>
                        <span className="text-xs font-extrabold text-[#D97706] student-dark:text-amber-300 tabular-nums shrink-0">
                          +{task.xp_reward ?? 120} XP
                        </span>
                      </div>
                      {meta.completionCriteria && (
                        <div className="text-[11px] text-[#6B7280] student-dark:text-slate-300">
                          Tamamlama Ölçütü: {meta.completionCriteria}
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px] tabular-nums pt-0.5">
                        <span className="text-[#6B7280] student-dark:text-slate-400">
                          {task.subject} · {task.due_date}
                        </span>
                        <span className="font-bold text-[#0F766E] student-dark:text-sky-300">
                          {st.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {specialQuests.weeklyEvents.length > 0 && (
            <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#DDD6FE] student-dark:border-violet-400/35 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#6D28D9] student-dark:text-violet-300">
                  <CalendarDays className="w-4 h-4" />
                  Haftalık Akademik Etkinlik
                </div>
                <span className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                  {specialQuests.weeklyEvents.length} etkinlik
                </span>
              </div>
              <div className="space-y-2.5">
                {specialQuests.weeklyEvents.slice(0, 3).map(({ task, meta }) => {
                  const st = resolveTaskQuestState(task);
                  return (
                    <div
                      key={task.id}
                      onClick={() =>
                        task.requires_proof && !task.proof_image_url
                          ? onNavigate('gorevlerim')
                          : onToggleTask(task.id)
                      }
                      className="p-3.5 rounded-xl bg-[#F5F3FF]/70 student-dark:bg-[#1D2742] border border-[#DDD6FE] student-dark:border-violet-400/30 cursor-pointer hover:border-violet-400 transition space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#111827] student-dark:text-white truncate">
                          {task.title}
                        </span>
                        <span className="text-xs font-extrabold text-[#D97706] student-dark:text-amber-300 tabular-nums shrink-0">
                          +{task.xp_reward ?? 100} XP
                        </span>
                      </div>
                      {meta.completionCriteria && (
                        <div className="text-[11px] text-[#6B7280] student-dark:text-slate-300">
                          Tamamlama Ölçütü: {meta.completionCriteria}
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px] tabular-nums pt-0.5">
                        <span className="text-[#6B7280] student-dark:text-slate-400">
                          {task.subject} · {task.due_date}
                        </span>
                        <span className="font-bold text-[#0F766E] student-dark:text-sky-300">
                          {st.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Semester Milestones & Study Streak Badges */}
      <SemesterMilestonesCard
        examType={student.exam_type}
        streakDays={student.streak_days}
        achievements={student.achievements}
        studyLogs={studyLogs}
        pomodoroSessions={pomodoroSessions}
      />

      {/* DAILY QUEST MAP & PERSONAL GOALS */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Daily Quest Map */}
        <section className="xl:col-span-8 bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E7EB] student-dark:border-slate-700/60 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[#111827] student-dark:text-white">
                  Günlük Görev Haritası
                </h3>
                <div
                  ref={xpTooltipContainerRef}
                  className="relative inline-flex items-center"
                  onMouseEnter={() => setXpTooltipOpen(true)}
                  onMouseLeave={() => setXpTooltipOpen(false)}
                >
                  <button
                    type="button"
                    aria-describedby={xpTooltipOpen ? 'remaining-today-xp-tooltip' : undefined}
                    aria-expanded={xpTooltipOpen}
                    aria-label="Bugünkü kalan tahmini XP bilgisi"
                    onFocus={() => setXpTooltipOpen(true)}
                    onBlur={() => setXpTooltipOpen(false)}
                    onClick={() => setXpTooltipOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFFBEB] student-dark:bg-amber-500/15 hover:bg-[#FEF3C7] border border-[#FDE68A] student-dark:border-amber-400/35 text-[11px] font-bold text-[#D97706] student-dark:text-amber-300 tabular-nums transition focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {remainingTodayXp.remainingTaskCount > 0
                        ? `Kalan +${remainingTodayXp.remainingXp} XP`
                        : 'Tamamlandı'}
                    </span>
                  </button>
                  {xpTooltipOpen && (
                    <div
                      id="remaining-today-xp-tooltip"
                      role="tooltip"
                      className="absolute left-0 top-full mt-2 z-30 w-64 rounded-xl bg-white student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-600 shadow-lg p-3 text-xs text-[#111827] student-dark:text-slate-100"
                    >
                      <div className="font-bold text-[#0F766E] student-dark:text-sky-400 mb-0.5">
                        Bugünkü Tahmini Kalan XP
                      </div>
                      {remainingTodayXp.remainingTaskCount > 0 ? (
                        <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed tabular-nums">
                          Bugün bekleyen{' '}
                          <strong className="text-[#111827] student-dark:text-white">
                            {remainingTodayXp.remainingTaskCount} görev
                          </strong>{' '}
                          tamamlanıp onaylandığında toplam{' '}
                          <strong className="text-[#D97706] student-dark:text-amber-300">
                            +{remainingTodayXp.remainingXp} XP
                          </strong>{' '}
                          kazanılabilir.
                        </p>
                      ) : (
                        <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                          Bugün için kalan açık görev bulunmuyor.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                {student.coach_name} tarafından atanan güncel görevler · Tamamlama ölçütünü kontrol et
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('gorevlerim')}
              className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Tüm Görevler & Kanıtlar
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {todayTasks.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
              Bugün için bekleyen görev bulunmuyor.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] student-dark:divide-slate-700/60">
              {todayTasks.map((task) => {
                const meta = decodeQuestTagMeta(task);
                const state = resolveTaskQuestState(task);
                const isVerifiedOrDone = state.tone === 'verified' || state.tone === 'completed';
                const pedLabel = task.pedagogical_type
                  ? PEDAGOGICAL_TYPE_LABELS[task.pedagogical_type]
                  : null;
                return (
                  <div
                    key={task.id}
                    onClick={() => setSelectedQuestTask(task)}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] student-dark:hover:bg-[#1D2742]/70 transition cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        aria-label={isVerifiedOrDone ? 'Görevi bekliyor yap' : 'Görevi tamamlandı işaretle'}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (task.requires_proof && !task.proof_image_url) {
                            onNavigate('gorevlerim');
                            return;
                          }
                          onToggleTask(task.id);
                        }}
                        className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border shrink-0 transition ${
                          isVerifiedOrDone
                            ? 'bg-[#0F766E] student-dark:bg-emerald-500 border-[#0F766E] student-dark:border-emerald-500 text-white'
                            : state.tone === 'proof_pending'
                            ? 'bg-[#FFFBEB] student-dark:bg-amber-500/20 border-[#D97706] text-[#D97706]'
                            : 'border-[#D1D5DB] student-dark:border-slate-600 bg-white student-dark:bg-[#0B1020]'
                        }`}
                      >
                        {isVerifiedOrDone ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : state.tone === 'proof_pending' ? (
                          <Hourglass className="w-3 h-3" />
                        ) : null}
                      </button>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {meta.questKind === 'boss' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FFFBEB] student-dark:bg-amber-500/20 text-[#B45309] student-dark:text-amber-300 text-[10px] font-extrabold uppercase">
                              Boss
                            </span>
                          )}
                          {meta.questKind === 'weekly_event' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F5F3FF] student-dark:bg-violet-500/20 text-[#6D28D9] student-dark:text-violet-300 text-[10px] font-extrabold uppercase">
                              Etkinlik
                            </span>
                          )}
                          <span
                            className={`text-sm font-semibold truncate ${
                              isVerifiedOrDone
                                ? 'line-through text-[#6B7280] student-dark:text-slate-500'
                                : 'text-[#111827] student-dark:text-white'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                          {task.subject}
                          {pedLabel ? ` · ${pedLabel}` : ''} · {task.duration_minutes} dk · {task.due_date}
                          {task.requires_proof ? ' · Kanıt Gerekli (Koç Onayında XP)' : ''}
                        </div>
                        {meta.completionCriteria && (
                          <div className="text-[11px] text-[#0F766E] student-dark:text-sky-300 truncate">
                            Ölçüt: {meta.completionCriteria}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-0.5 shrink-0 tabular-nums">
                      <span className="text-xs font-bold text-[#D97706] student-dark:text-amber-300">
                        +{task.xp_reward ?? 50} XP
                      </span>
                      <span
                        className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                          state.tone === 'verified'
                            ? 'text-[#0F766E] student-dark:text-emerald-400'
                            : state.tone === 'proof_pending'
                            ? 'text-[#D97706] student-dark:text-amber-300'
                            : state.tone === 'completed'
                            ? 'text-[#0F766E] student-dark:text-sky-400'
                            : 'text-[#6B7280] student-dark:text-slate-400'
                        }`}
                      >
                        {state.tone === 'verified' && <ShieldCheck className="w-3 h-3" />}
                        {state.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Personal Goals Tracker */}
        <section className="xl:col-span-4 bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-4 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#111827] student-dark:text-white flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
                Kişisel Hedeflerim
              </h3>
              <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                Kendi günlük ve haftalık akademik hedeflerini takip et.
              </p>
            </div>
            <span className="text-xs font-bold text-[#0F766E] student-dark:text-sky-400 tabular-nums">
              {personalGoals.filter((g) => g.completed).length}/{personalGoals.length}
            </span>
          </div>

          {onSavePersonalGoals && (
            <form onSubmit={handleAddPersonalGoal} className="space-y-2">
              <input
                type="text"
                value={goalTitleInput}
                onChange={(e) => setGoalTitleInput(e.target.value)}
                placeholder="Örn: Paragraftan 30 soru hatasız çöz"
                className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-[#0B1020] text-xs text-[#111827] student-dark:text-white focus:outline-none focus:border-[#0F766E] student-dark:focus:border-sky-400"
              />
              <div className="flex gap-2">
                <select
                  value={goalCategoryInput}
                  onChange={(e) =>
                    setGoalCategoryInput(e.target.value as StudentPersonalGoal['category'])
                  }
                  className="px-2.5 py-2 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-[#0B1020] text-xs text-[#111827] student-dark:text-white"
                >
                  <option value="gunluk">Günlük</option>
                  <option value="haftalik">Haftalık</option>
                  <option value="deneme">Deneme</option>
                </select>
                <input
                  type="text"
                  value={goalTargetInput}
                  onChange={(e) => setGoalTargetInput(e.target.value)}
                  placeholder="Ölçüt (30 soru / +5 net)"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-[#0B1020] text-xs text-[#111827] student-dark:text-white focus:outline-none focus:border-[#0F766E] student-dark:focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!goalTitleInput.trim()}
                  aria-label="Kişisel hedef ekle"
                  className="px-3 py-2 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold text-xs disabled:opacity-40 inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ekle
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2 flex-1 max-h-72 overflow-y-auto pr-0.5">
            {personalGoals.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-dashed border-[#E5E7EB] student-dark:border-slate-700 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
                Henüz kişisel hedef eklemedin. Yukarıdan kendi hedefini belirleyebilirsin.
              </div>
            ) : (
              personalGoals.map((goal) => (
                <div
                  key={goal.id}
                  className={`p-3 rounded-xl border flex items-start justify-between gap-2.5 transition ${
                    goal.completed
                      ? 'bg-[#F0FDFA]/60 student-dark:bg-emerald-500/10 border-[#99F6E4] student-dark:border-emerald-500/30'
                      : 'bg-[#F9FAFB] student-dark:bg-[#1D2742]/70 border-[#E5E7EB] student-dark:border-slate-700/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleTogglePersonalGoal(goal.id)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        goal.completed
                          ? 'bg-[#0F766E] student-dark:bg-emerald-500 border-[#0F766E] text-white'
                          : 'border-[#D1D5DB] student-dark:border-slate-600 bg-white student-dark:bg-[#0B1020]'
                      }`}
                    >
                      {goal.completed && <CheckCircle2 className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-bold leading-snug ${
                          goal.completed
                            ? 'line-through text-[#6B7280] student-dark:text-slate-500'
                            : 'text-[#111827] student-dark:text-white'
                        }`}
                      >
                        {goal.title}
                      </div>
                      <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                        {goal.category === 'gunluk'
                          ? 'Günlük'
                          : goal.category === 'haftalik'
                          ? 'Haftalık'
                          : 'Deneme'}{' '}
                        · {goal.targetLabel}
                      </div>
                    </div>
                  </button>
                  {onSavePersonalGoals && (
                    <button
                      type="button"
                      onClick={() => handleDeletePersonalGoal(goal.id)}
                      aria-label="Hedefi sil"
                      className="p-1 text-[#9CA3AF] hover:text-[#DC2626] transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Daily Question Modal */}
      {activeDailyQuestion && solvingQuestionId === activeDailyQuestion.id && (
        <div className="fixed inset-0 z-50 bg-[#111827]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] student-dark:border-slate-700 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
                  {activeDailyQuestion.subject} · {activeDailyQuestion.difficulty}
                </span>
                <h3 className="font-extrabold text-lg text-[#111827] student-dark:text-white">
                  {activeDailyQuestion.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSolvingQuestionId(null)}
                className="p-1.5 rounded-lg text-[#6B7280] student-dark:text-slate-400 hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm font-medium text-[#111827] student-dark:text-slate-100 leading-relaxed bg-[#F9FAFB] student-dark:bg-[#0B1020] p-4 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700">
              {activeDailyQuestion.question_text}
            </p>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#111827] student-dark:text-slate-200">
                Seçeneğini Seç:
              </label>
              <div className="grid grid-cols-1 gap-2">
                {activeDailyQuestion.options.map((opt, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSelectedAnswer(opt)}
                    className={`w-full text-left px-4 py-3 rounded-xl border text-xs font-semibold transition ${
                      selectedAnswer === opt
                        ? 'border-[#0F766E] student-dark:border-sky-400 bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-300'
                        : 'border-[#E5E7EB] student-dark:border-slate-700 bg-white student-dark:bg-[#1D2742] hover:bg-[#F9FAFB] student-dark:hover:bg-slate-700/60 text-[#111827] student-dark:text-slate-100'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-3 border-t border-[#E5E7EB] student-dark:border-slate-700">
              <button
                type="button"
                onClick={() => setSolvingQuestionId(null)}
                className="flex-1 min-h-[40px] py-2 rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 text-xs font-semibold"
              >
                İptal
              </button>
              <button
                type="button"
                disabled={!selectedAnswer}
                onClick={() => {
                  onSolveDailyQuestion(activeDailyQuestion.id, selectedAnswer);
                  setSolvingQuestionId(null);
                }}
                className="flex-1 min-h-[40px] py-2 rounded-xl bg-[#111827] student-dark:bg-sky-500 hover:bg-[#1F2937] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 text-xs font-bold disabled:opacity-40 transition"
              >
                Cevabı Gönder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6-Question Quest Detail Modal (Bugünün Görevi) */}
      {selectedQuestTask && (() => {
        const meta = decodeQuestTagMeta(selectedQuestTask);
        const st = resolveTaskQuestState(selectedQuestTask);
        const xpReward = selectedQuestTask.xp_reward ?? taskCompletionRule?.xpAmount ?? 50;
        const seasonPoints =
          typeof taskCompletionRule?.seasonPoints === 'number'
            ? taskCompletionRule.seasonPoints
            : xpReward;
        const needsProof = Boolean(selectedQuestTask.requires_proof) && !selectedQuestTask.proof_image_url;
        const pedLabel = selectedQuestTask.pedagogical_type
          ? PEDAGOGICAL_TYPE_LABELS[selectedQuestTask.pedagogical_type]
          : null;

        return (
          <div
            className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setSelectedQuestTask(null)}
          >
            <div
              className="bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] student-dark:border-slate-700 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#0F766E] student-dark:text-sky-400 uppercase tracking-wider">
                    Görev Detay Kartı · {selectedQuestTask.subject}
                  </div>
                  <h4 className="font-extrabold text-base truncate">{selectedQuestTask.title}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedQuestTask(null)}
                  className="p-1.5 rounded-lg bg-white student-dark:bg-[#0B1020] text-[#6B7280] student-dark:text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700/70 space-y-1">
                  <div className="font-bold text-[#0F766E] student-dark:text-sky-400">1. Ne Yapılacak?</div>
                  <p className="text-[#111827] student-dark:text-slate-100 leading-relaxed">
                    {meta.cleanDescription || `${selectedQuestTask.subject}${selectedQuestTask.topic ? ` · ${selectedQuestTask.topic}` : ''} çalışması.`}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700/70 space-y-1">
                  <div className="font-bold text-[#0F766E] student-dark:text-sky-400">2. Neden Verildi?</div>
                  <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                    {meta.cleanCoachNote ||
                      (pedLabel
                        ? `${pedLabel} aşamasında eksik kapatma ve konu hakimiyetini kalıcı hâle getirmek için atandı.`
                        : `${student.coach_name} tarafından haftalık akademik ilerlemeni güçlendirmek amacıyla atandı.`)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700/70 space-y-1">
                    <div className="font-bold text-[#0F766E] student-dark:text-sky-400">3. Süre & Soru</div>
                    <div className="font-extrabold text-sm text-[#111827] student-dark:text-white">
                      {selectedQuestTask.duration_minutes} dk
                      {selectedQuestTask.target_questions
                        ? ` · ${selectedQuestTask.target_questions} soru`
                        : ''}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-400/35 space-y-1">
                    <div className="font-bold text-[#B45309] student-dark:text-amber-300">5. Ne Kazandıracak?</div>
                    <div className="font-extrabold text-sm text-[#D97706] student-dark:text-amber-300">
                      +{xpReward} Kalıcı XP · +{seasonPoints} Sezon
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 space-y-1">
                  <div className="font-bold text-[#0F766E] student-dark:text-sky-300">4. Nasıl Tamamlanacak?</div>
                  <p className="text-[#111827] student-dark:text-slate-100">
                    {meta.completionCriteria || 'Çalışmayı tamamlayıp görev durumunu işaretle.'}
                    {selectedQuestTask.requires_proof
                      ? ' (Kanıt fotoğrafı yüklenip koç tarafından onaylandığında XP tanımlanır.)'
                      : ''}
                  </p>
                  <div className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-300 pt-0.5">
                    Durum: {st.label} · Son Tarih: {selectedQuestTask.due_date}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedQuestTask(null);
                      onNavigate('odak-odasi');
                    }}
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> Odak Sayacı Başlat
                  </button>
                  {needsProof ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedQuestTask(null);
                        onNavigate('gorevlerim');
                      }}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#0F766E] text-white font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" /> Kanıt Yükle
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleTask(selectedQuestTask.id);
                        setSelectedQuestTask(null);
                      }}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#0F766E] text-white font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {selectedQuestTask.completed ? 'Bekliyora Al' : 'Tamamlandı İşaretle'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* World Region Detail Modal */}
      {selectedRegion && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedRegion(null)}
        >
          <div
            className="bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white rounded-2xl w-full max-w-md border border-[#E5E7EB] student-dark:border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: selectedRegion.accentColor || '#0F766E' }}
                >
                  {renderRegionIcon(selectedRegion.visualKey)}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#0F766E] student-dark:text-sky-400">
                    Bölge #{selectedRegion.order} · {selectedRegion.subtitle}
                  </div>
                  <h4 className="font-extrabold text-base truncate">{selectedRegion.title}</h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRegion(null)}
                className="p-1.5 rounded-lg bg-white student-dark:bg-[#0B1020] text-[#6B7280] student-dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                {selectedRegion.description}
              </p>

              <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
                <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700">
                  <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">Hakimiyet</div>
                  <div className="text-base font-extrabold text-[#0F766E] student-dark:text-sky-300">
                    %{selectedRegion.masteryPercent}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700">
                  <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">Kayıt</div>
                  <div className="text-base font-extrabold text-[#111827] student-dark:text-white">
                    {selectedRegion.matchedLogsCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700">
                  <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">Soru / Dk</div>
                  <div className="text-base font-extrabold text-[#111827] student-dark:text-white">
                    {selectedRegion.matchedQuestionsCount}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 text-[#0F766E] student-dark:text-sky-200 font-semibold">
                {selectedRegion.nextHint}
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const targetTab: ActiveTab =
                      selectedRegion.visualKey === 'arena'
                        ? 'deneme-merkezi'
                        : selectedRegion.visualKey === 'temple'
                        ? 'odak-odasi'
                        : 'calisma-kaydi';
                    setSelectedRegion(null);
                    onNavigate(targetTab);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold"
                >
                  Bölge Çalışmasına Git
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRegion(null)}
                  className="px-4 min-h-[42px] rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 font-semibold"
                >
                  Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Quest Detail Modal */}
      {selectedGlobalQuest && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedGlobalQuest(null)}
        >
          <div
            className="bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white rounded-2xl w-full max-w-md border border-[#E5E7EB] student-dark:border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#0F766E] student-dark:text-sky-400 uppercase">
                  {GLOBAL_QUEST_KIND_LABELS[selectedGlobalQuest.kind]} · {selectedGlobalQuest.subject}
                </div>
                <h4 className="font-extrabold text-base truncate">{selectedGlobalQuest.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGlobalQuest(null)}
                className="p-1.5 rounded-lg bg-white student-dark:bg-[#0B1020] text-[#6B7280] student-dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                {selectedGlobalQuest.description}
              </p>
              <div className="p-3 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30">
                <div className="font-bold text-[#0F766E] student-dark:text-sky-300">Tamamlama Ölçütü</div>
                <div className="text-[#111827] student-dark:text-slate-100 mt-0.5">
                  {selectedGlobalQuest.completionCriteria}
                </div>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-400/30 tabular-nums">
                <span className="font-semibold text-[#B45309] student-dark:text-amber-300">
                  {selectedGlobalQuest.durationMinutes} dk
                  {selectedGlobalQuest.targetQuestions > 0
                    ? ` · ${selectedGlobalQuest.targetQuestions} soru`
                    : ''}
                </span>
                <span className="font-extrabold text-[#D97706] student-dark:text-amber-300">
                  +{selectedGlobalQuest.xpReward} XP · +{selectedGlobalQuest.seasonPointsReward} Sezon
                </span>
              </div>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const dest: ActiveTab =
                      selectedGlobalQuest.requiresProof
                        ? 'calisma-kaydi'
                        : 'odak-odasi';
                    setSelectedGlobalQuest(null);
                    onNavigate(dest);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold"
                >
                  {selectedGlobalQuest.requiresProof ? 'Çalışma & Kanıt Ekle' : 'Odak Odasını Aç'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedGlobalQuest(null)}
                  className="px-4 min-h-[42px] rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 font-semibold"
                >
                  Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
