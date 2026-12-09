import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Users,
  ClipboardCheck,
  FileSpreadsheet,
  ShoppingBag,
  FileBarChart2,
  Plus,
  Clock,
  AlertTriangle,
  Award,
  TrendingUp,
  Sparkles,
} from 'lucide-react';
import {
  BranchTeacherEvaluation,
  CoachMessage,
  CoachProfile,
  CoachStudentEvaluation,
  DailyQuestion,
  DailyQuestionSubmission,
  ExamResult,
  FeatureKey,
  GameWorldConfig,
  LeagueSeasonConfig,
  ParentMeeting,
  PomodoroSession,
  RewardClaim,
  RewardClaimStatus,
  RewardItem,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
  StudyTaskStatus,
  XpEconomyConfig,
  XpManagementLog,
  XpTopUpOrder,
  XpTransaction,
} from '../../types';
import {
  getExamProfileSummaryLabel,
  getStudySubjectsForProfile,
} from '../../config/exams';
import {
  BulkCleanupCandidateItem,
  BulkCleanupExecutionResult,
  PersistResult,
  RewardSafeMutationResult,
  SafeDeleteResult,
} from '../../services/supabasePersistence';
import {
  fetchPortfolioStudentSummaries,
  PortfolioStudentSummary,
} from '../../services/supabaseCapabilities';
import { downloadCoachPdfReport } from '../../services/coachPdfExportService';
import { UserAvatar } from '../UserAvatar';
import { CoachTasksSection } from './CoachTasksSection';
import { CoachStudentsSection } from './CoachStudentsSection';
import { CoachExamAnalyticsSection } from './CoachExamAnalyticsSection';
import { CoachRewardsSection } from './CoachRewardsSection';
import { CoachStudyReviewSection, ReviewDeskTab } from './CoachStudyReviewSection';
import {
  CoachReportsCalendarSection,
  CoachReportsSubView,
} from './CoachReportsCalendarSection';
import { CoachProfileSection } from './CoachProfileSection';
import {
  CoachMeetingsEvaluationCenter,
  MeetingsCenterTab,
} from './CoachMeetingsEvaluationCenter';
import { CoachXpManagementSection } from './CoachXpManagementSection';
import { CoachDailyQuestionsSection } from './CoachDailyQuestionsSection';
import { CoachLeaguesSection } from './CoachLeaguesSection';
import { CoachCommandCenter } from './CoachCommandCenter';

export type CoachSectionTab =
  | 'kontrol'
  | 'ogrenciler'
  | 'gorevler'
  | 'haftalik-program'
  | 'denemeler'
  | 'calismalar'
  | 'raporlar'
  | 'gorusmeler'
  | 'ligler'
  | 'xp-odul'
  | 'oduller'
  | 'profil'
  | 'xp'
  | 'sorular';

type StudentsHubSubTab = 'portfolio' | 'tasks' | 'reports';

interface CoachDashboardViewProps {
  student: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  onSelectStudent?: (studentId: string) => void;
  onRefreshStudyLogs?: () => Promise<void> | void;
  coachProfile: CoachProfile;
  isDemoSession?: boolean;
  maxStudentCapacity?: number | null;
  onGuardFeature?: (featureKey: FeatureKey, currentUsage?: number) => boolean;
  activeSection: CoachSectionTab;
  onSelectSection: (section: CoachSectionTab) => void;
  reportsSubView?: CoachReportsSubView;
  onChangeReportsSubView?: (view: CoachReportsSubView) => void;
  rewardsSubTab?: 'catalog' | 'claims';
  onChangeRewardsSubTab?: (tab: 'catalog' | 'claims') => void;
  tasks: StudyTask[];
  exams: ExamResult[];
  rewards: RewardItem[];
  claims: RewardClaim[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions?: PomodoroSession[];
  messages: CoachMessage[];
  branchEvaluations: BranchTeacherEvaluation[];
  parentMeetings: ParentMeeting[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  dailyQuestions: DailyQuestion[];
  questionSubmissions: DailyQuestionSubmission[];
  xpLogs: XpManagementLog[];
  portfolioExams?: ExamResult[];
  portfolioTasks?: StudyTask[];
  portfolioStudyLogs?: StudyLog[];
  portfolioProofs?: StudyProof[];
  portfolioMeetings?: ParentMeeting[];
  portfolioBranchEvaluations?: BranchTeacherEvaluation[];
  portfolioXpTransactions?: XpTransaction[];
  portfolioClaims?: RewardClaim[];
  requestedReviewTab?: ReviewDeskTab;
  onConsumeRequestedReviewTab?: () => void;
  requested360StudentId?: string | null;
  onConsumeRequested360Student?: () => void;
  requestedXpSubTab?: 'history' | 'grant' | 'revoke' | 'topup_requests';
  onConsumeRequestedXpSubTab?: () => void;
  xpTopUpOrders?: XpTopUpOrder[];
  xpTopUpSchemaReady?: boolean;
  onMarkTopUpUnderReview?: (orderId: string, note?: string) => Promise<{ ok: boolean; error?: string }>;
  onApproveTopUpOrder?: (
    orderId: string,
    bankConfirmed: boolean,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRejectTopUpOrder?: (orderId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  leagueSeasonConfig?: LeagueSeasonConfig;
  xpEconomyConfig?: XpEconomyConfig;
  gameWorldConfig?: GameWorldConfig;
  schemaAvailable?: boolean;
  hasCalendarTable?: boolean;
  hasBranchEvalTable?: boolean;
  hasParentMeetingsTable?: boolean;
  hasCoachEvalTable?: boolean;
  onAddTask: (task: StudyTask) => void;
  onAddBatchTasks?: (
    newTasks: StudyTask[]
  ) =>
    | Promise<{ ok: boolean; addedCount?: number; failedCount?: number; message?: string }>
    | { ok: boolean; addedCount?: number; failedCount?: number; message?: string };
  onReviewTask: (
    taskId: string,
    status: StudyTaskStatus,
    coachNote: string,
    targetStudentId?: string
  ) => { ok: boolean; message?: string };
  onSaveExam: (exam: ExamResult, targetStudentId?: string) => void;
  onVerifyExamAnalysis?: (
    exam: ExamResult,
    targetStudentId?: string
  ) => { ok: boolean; message: string } | Promise<{ ok: boolean; message: string }>;
  rewardsError?: string | null;
  onSaveReward: (
    reward: RewardItem
  ) => Promise<PersistResult<RewardItem>> | PersistResult<RewardItem> | void;
  onToggleRewardActive: (
    rewardId: string
  ) => Promise<PersistResult<RewardItem>> | PersistResult<RewardItem> | void;
  onArchiveReward?: (reward: RewardItem) => Promise<RewardSafeMutationResult>;
  onRestoreReward?: (reward: RewardItem) => Promise<RewardSafeMutationResult>;
  onDeleteReward?: (reward: RewardItem) => Promise<RewardSafeMutationResult>;
  onProcessClaim: (
    claimId: string,
    nextStatus: RewardClaimStatus,
    coachNote?: string
  ) => Promise<PersistResult> | PersistResult | void;
  onReviewProof: (
    proofId: string,
    status: 'Onaylandı' | 'Revizyon',
    coachNote: string,
    targetStudentId?: string
  ) => void;
  onReviewStudyLog: (
    logId: string,
    status: 'Onaylandı' | 'Revizyon',
    feedback: string,
    targetStudentId?: string
  ) => void;
  onDeleteStudyLog?: (logId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onDeleteProof?: (proofId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onBulkClearAttachments?: (
    items: BulkCleanupCandidateItem[]
  ) => Promise<BulkCleanupExecutionResult>;
  onBulkDeleteRecords?: (
    items: BulkCleanupCandidateItem[]
  ) => Promise<BulkCleanupExecutionResult>;
  onDeleteExam?: (examId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onDeleteTask?: (taskId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onDeleteParentMeeting?: (meetingId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onDeleteBranchEvaluation?: (
    evalId: string,
    branchId: string,
    targetStudentId?: string
  ) => Promise<SafeDeleteResult>;
  onDeleteRewardClaim?: (claimId: string) => Promise<SafeDeleteResult>;
  onDeleteXpLog?: (logId: string) => Promise<SafeDeleteResult>;
  onDeleteMessage?: (messageId: string) => Promise<SafeDeleteResult>;
  onClearMessages?: () => Promise<SafeDeleteResult>;
  hasMoreStudyLogs?: boolean;
  loadingMoreStudyLogs?: boolean;
  onLoadMoreStudyLogs?: () => void;
  pendingCleanupsCount?: number;
  onRetryPendingCleanups?: () => Promise<void>;
  onUpdateCoachProfile: (updated: Partial<CoachProfile>) => void;
  onSaveBranchEvaluation: (evalItem: BranchTeacherEvaluation, targetStudentId?: string) => void;
  onAddParentMeeting: (meeting: ParentMeeting, targetStudentId?: string) => void;
  onUpdateParentMeeting: (meeting: ParentMeeting, targetStudentId?: string) => void;
  onSaveCoachEvaluation: (evalData: CoachStudentEvaluation) => void;
  messageSyncError?: string | null;
  loadingMessages?: boolean;
  threadSummaries?: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
  currentUserId?: string;
  currentPlanName?: string;
  onSendMessage: (text: string) => Promise<import('../../services/supabasePersistence').PersistResult> | void;
  onMarkMessagesRead?: (threadStudentId?: string) => void;
  onRetryMessageSync?: () => void;
  onOpenMessagingCenter: () => void;
  onOpenAiStudio?: () => void;
  onOpenCoachProfile?: () => void;
  onGrantXp: (amount: number, reason: string, targetStudentId?: string, ruleId?: string) => void;
  onRevokeXp: (amount: number, reason: string, targetStudentId?: string) => void;
  onReverseXpTransaction?: (
    tx: XpTransaction,
    targetStudentId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onExportPortfolioExamPdf?: (filterSummary: string, filteredExams: ExamResult[]) => void;
  onAddDailyQuestion: (q: DailyQuestion) => void;
  onDeleteDailyQuestion: (id: string) => void;
}

export function CoachDashboardView({
  student,
  coachStudents = [],
  onSelectStudent,
  onRefreshStudyLogs,
  coachProfile,
  isDemoSession = false,
  maxStudentCapacity = 2,
  onGuardFeature,
  activeSection,
  onSelectSection,
  reportsSubView = 'reports',
  onChangeReportsSubView,
  rewardsSubTab = 'claims',
  onChangeRewardsSubTab,
  tasks,
  exams,
  rewards,
  claims,
  studyLogs,
  proofs,
  pomodoroSessions = [],
  messages,
  branchEvaluations,
  parentMeetings,
  coachEvaluation,
  studentSelfEvaluation,
  schemaAvailable = false,
  hasCalendarTable = false,
  hasBranchEvalTable = false,
  hasParentMeetingsTable = false,
  hasCoachEvalTable = false,
  onAddTask,
  onAddBatchTasks,
  onReviewTask,
  onSaveExam,
  onVerifyExamAnalysis,
  rewardsError = null,
  onSaveReward,
  onToggleRewardActive,
  onArchiveReward,
  onRestoreReward,
  onDeleteReward,
  onProcessClaim,
  onReviewProof,
  onReviewStudyLog,
  onDeleteStudyLog,
  onDeleteProof,
  onBulkClearAttachments,
  onBulkDeleteRecords,
  onDeleteExam,
  onDeleteTask,
  onDeleteParentMeeting,
  onDeleteBranchEvaluation,
  onDeleteRewardClaim,
  onDeleteXpLog,
  onDeleteMessage,
  onClearMessages,
  hasMoreStudyLogs = false,
  loadingMoreStudyLogs = false,
  onLoadMoreStudyLogs,
  pendingCleanupsCount = 0,
  onRetryPendingCleanups,
  onUpdateCoachProfile,
  onSaveBranchEvaluation,
  onAddParentMeeting,
  onUpdateParentMeeting,
  onSaveCoachEvaluation,
  messageSyncError = null,
  loadingMessages = false,
  threadSummaries,
  currentUserId,
  currentPlanName,
  onSendMessage,
  onMarkMessagesRead,
  onRetryMessageSync,
  onOpenMessagingCenter,
  onOpenAiStudio,
  onOpenCoachProfile,
  dailyQuestions,
  questionSubmissions,
  xpLogs,
  portfolioExams,
  portfolioTasks,
  portfolioStudyLogs,
  portfolioProofs,
  portfolioMeetings,
  portfolioBranchEvaluations,
  portfolioXpTransactions,
  portfolioClaims,
  requestedReviewTab,
  onConsumeRequestedReviewTab,
  requested360StudentId,
  onConsumeRequested360Student,
  requestedXpSubTab,
  onConsumeRequestedXpSubTab,
  xpTopUpOrders = [],
  xpTopUpSchemaReady = true,
  onMarkTopUpUnderReview,
  onApproveTopUpOrder,
  onRejectTopUpOrder,
  leagueSeasonConfig,
  xpEconomyConfig,
  gameWorldConfig,
  onGrantXp,
  onRevokeXp,
  onReverseXpTransaction,
  onExportPortfolioExamPdf,
  onAddDailyQuestion,
  onDeleteDailyQuestion,
}: CoachDashboardViewProps) {
  const [studentsSubTab, setStudentsSubTab] = useState<StudentsHubSubTab>('portfolio');
  const [xpRewardsSubTab, setXpRewardsSubTab] = useState<'xp' | 'rewards'>('xp');
  const [overviewSubTab, setOverviewSubTab] = useState<'summary' | 'daily_question'>('summary');
  const [triggerCreateTask, setTriggerCreateTask] = useState(false);
  const [meetingsInitialTab, setMeetingsInitialTab] = useState<MeetingsCenterTab>('parent');
  const [internalRequested360StudentId, setInternalRequested360StudentId] = useState<string | null>(null);
  const [internalRequestedReviewTab, setInternalRequestedReviewTab] = useState<ReviewDeskTab | undefined>(undefined);
  const [portfolioSummaries, setPortfolioSummaries] = useState<
    Record<string, PortfolioStudentSummary>
  >({});
  const [loadingSummaries, setLoadingSummaries] = useState(false);

  const effectiveRequested360StudentId = requested360StudentId || internalRequested360StudentId;
  const handleConsume360Student = useCallback(() => {
    setInternalRequested360StudentId(null);
    onConsumeRequested360Student?.();
  }, [onConsumeRequested360Student]);

  const effectiveRequestedReviewTab = requestedReviewTab || internalRequestedReviewTab;
  const handleConsumeReviewTab = useCallback(() => {
    setInternalRequestedReviewTab(undefined);
    onConsumeRequestedReviewTab?.();
  }, [onConsumeRequestedReviewTab]);

  const mergedPortfolioClaims = useMemo(() => {
    const map = new Map<string, RewardClaim>();
    for (const c of portfolioClaims || []) {
      if (c?.id) map.set(c.id, c);
    }
    for (const c of claims || []) {
      if (c?.id) map.set(c.id, c);
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.requested_at || '').localeCompare(a.requested_at || '')
    );
  }, [portfolioClaims, claims]);

  const coachStudentIdsKey = useMemo(
    () =>
      coachStudents
        .map((s) => s.id || '')
        .filter(Boolean)
        .sort()
        .join(','),
    [coachStudents]
  );

  useEffect(() => {
    const ids = coachStudents.map((s) => s.id || '').filter(Boolean);
    if (ids.length === 0) {
      setPortfolioSummaries({});
      setLoadingSummaries(false);
      return;
    }
    let cancelled = false;
    setLoadingSummaries(true);
    void fetchPortfolioStudentSummaries(ids)
      .then((res) => {
        if (!cancelled && res.available) {
          setPortfolioSummaries(res.summaries);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSummaries(false);
      });
    return () => {
      cancelled = true;
    };
  }, [coachStudentIdsKey]);

  const normalizedCenter:
    | 'kontrol'
    | 'ogrenciler'
    | 'calismalar'
    | 'denemeler'
    | 'gorusmeler'
    | 'ligler'
    | 'xp-odul'
    | 'profil' =
    activeSection === 'calismalar'
      ? 'calismalar'
      : activeSection === 'denemeler'
      ? 'denemeler'
      : activeSection === 'gorusmeler'
      ? 'gorusmeler'
      : activeSection === 'ligler'
      ? 'ligler'
      : activeSection === 'xp-odul' || activeSection === 'xp' || activeSection === 'oduller'
      ? 'xp-odul'
      : activeSection === 'profil'
      ? 'profil'
      : activeSection === 'ogrenciler' ||
        activeSection === 'gorevler' ||
        activeSection === 'raporlar' ||
        activeSection === 'haftalik-program'
      ? 'ogrenciler'
      : 'kontrol';

  useEffect(() => {
    if (activeSection === 'gorevler') setStudentsSubTab('tasks');
    else if (activeSection === 'raporlar') setStudentsSubTab('reports');
    else if (activeSection === 'haftalik-program') {
      setStudentsSubTab('reports');
      onChangeReportsSubView?.('calendar');
    } else if (activeSection === 'xp') setXpRewardsSubTab('xp');
    else if (activeSection === 'oduller') setXpRewardsSubTab('rewards');
    else if (activeSection === 'sorular') setOverviewSubTab('daily_question');
  }, [activeSection, onChangeReportsSubView]);

  useEffect(() => {
    if (requestedXpSubTab === 'topup_requests') {
      setXpRewardsSubTab('xp');
    }
  }, [requestedXpSubTab]);

  const pendingXpTopUpCount = useMemo(
    () =>
      xpTopUpOrders.filter(
        (o) =>
          o.status === 'submitted' || o.status === 'under_review' || o.status === 'bank_verified'
      ).length,
    [xpTopUpOrders]
  );

  const setActiveCenter = useCallback(
    (
      next:
        | 'kontrol'
        | 'ogrenciler'
        | 'calismalar'
        | 'denemeler'
        | 'gorusmeler'
        | 'ligler'
        | 'xp-odul'
    ) => {
      onSelectSection(next);
    },
    [onSelectSection]
  );

  const openStudentsSubTab = useCallback(
    (sub: StudentsHubSubTab) => {
      if (sub === 'reports' && onGuardFeature && !onGuardFeature('coach.advanced_reports')) {
        return;
      }
      setStudentsSubTab(sub);
      onSelectSection('ogrenciler');
    },
    [onGuardFeature, onSelectSection]
  );

  const handleConsumeTaskTrigger = useCallback(() => setTriggerCreateTask(false), []);

  const studentSubjects = useMemo(
    () => getStudySubjectsForProfile(student.exam_type, student.ayt_field),
    [student.exam_type, student.ayt_field]
  );

  const dashboardStats = useMemo(() => {
    const today = new Date();
    const todayIso = today.toISOString().split('T')[0];
    const sevenDaysAgo = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];

    const totalStudents = coachStudents.length;
    const authorizedStudentIds = new Set(
      coachStudents.map((cs) => cs.id || '').filter(Boolean)
    );
    const hasAttachment = (url?: string | null) => Boolean(url && url.trim().length > 0);
    const pendingTaskProofs = tasks.filter(
      (t) =>
        hasAttachment(t.proof_image_url) &&
        (t.status === 'Kanıt Gönderildi' ||
          t.status === 'Kanıt gönderildi' ||
          t.status === 'İnceleme bekliyor')
    ).length;
    const pendingStudyProofs = proofs.filter(
      (p) => p.status === 'İnceleniyor' && hasAttachment(p.image_url)
    ).length;
    const totalPendingProofs = pendingTaskProofs + pendingStudyProofs;
    const pendingClaimsCount = mergedPortfolioClaims.filter((c) => c.status === 'Bekliyor').length;

    const weeklyLogs = studyLogs.filter((l) => l.date >= sevenDaysAgo && l.date <= todayIso);
    const weeklyMinutes = weeklyLogs.reduce((acc, l) => acc + (l.duration_minutes || 0), 0);
    const weeklyQuestions = weeklyLogs.reduce((acc, l) => acc + (l.solved_questions || 0), 0);

    const overdueTasksCount = tasks.filter(
      (t) => !t.completed && t.status !== 'İptal edildi' && t.due_date < todayIso
    ).length;

    const upcomingTasks = tasks
      .filter((t) => !t.completed && t.status !== 'İptal edildi' && t.due_date >= todayIso)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));

    const recentExams = [...exams].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);

    // Portfolio-wide totals combining batched summaries + live deduplicated portfolio records
    let portfolioActiveCount = 0;
    let portfolioPendingProofs = 0;
    let portfolioFollowupCount = 0;

    const hasPortfolioReviewData =
      portfolioProofs !== undefined || portfolioTasks !== undefined;
    if (hasPortfolioReviewData) {
      const proofMap = new Map<string, StudyProof>();
      for (const p of portfolioProofs || []) {
        if (p?.id) proofMap.set(p.id, p);
      }
      for (const p of proofs) {
        if (p?.id) proofMap.set(p.id, { ...p, student_id: p.student_id || student.id });
      }
      const taskMap = new Map<string, StudyTask>();
      for (const t of portfolioTasks || []) {
        if (t?.id) taskMap.set(t.id, t);
      }
      for (const t of tasks) {
        if (t?.id) taskMap.set(t.id, { ...t, student_id: t.student_id || student.id });
      }
      proofMap.forEach((p) => {
        const sid = p.student_id || student.id;
        if (
          authorizedStudentIds.has(sid) &&
          hasAttachment(p.image_url) &&
          p.status === 'İnceleniyor'
        ) {
          portfolioPendingProofs += 1;
        }
      });
      taskMap.forEach((t) => {
        const sid = t.student_id || student.id;
        if (
          authorizedStudentIds.has(sid) &&
          hasAttachment(t.proof_image_url) &&
          (t.status === 'Kanıt Gönderildi' ||
            t.status === 'Kanıt gönderildi' ||
            t.status === 'İnceleme bekliyor')
        ) {
          portfolioPendingProofs += 1;
        }
      });
    }

    coachStudents.forEach((cs) => {
      const sid = cs.id || '';
      const isSelected = sid && sid === student.id;
      const sum = sid ? portfolioSummaries[sid] : undefined;
      const hasProfileActivity =
        (cs.xp ?? 0) > 0 || (cs.earned_xp_total ?? 0) > 0 || (cs.streak_days ?? 0) > 0;
      const sActive = isSelected
        ? hasProfileActivity || studyLogs.length > 0 || tasks.length > 0 || exams.length > 0
        : hasProfileActivity ||
          (sum?.studyLogsCount ?? 0) > 0 ||
          (sum?.activeTasksCount ?? 0) > 0 ||
          (sum?.completedTasksCount ?? 0) > 0 ||
          (sum?.examsCount ?? 0) > 0;
      if (sActive) portfolioActiveCount += 1;

      const sPendingProofs = isSelected
        ? totalPendingProofs
        : (sum?.pendingTaskProofsCount ?? 0) + (sum?.pendingStudyProofsCount ?? 0);
      if (!hasPortfolioReviewData) {
        portfolioPendingProofs += sPendingProofs;
      }

      const sOverdue = isSelected ? overdueTasksCount : sum?.overdueTasksCount ?? 0;
      const sLastStudy = isSelected ? weeklyLogs[0]?.date || studyLogs[0]?.date : sum?.lastStudyDate;
      if (sOverdue > 0 || sPendingProofs > 0 || !sLastStudy) {
        portfolioFollowupCount += 1;
      }
    });

    return {
      totalStudents,
      portfolioActiveCount,
      portfolioPendingProofs,
      portfolioFollowupCount,
      weeklyMinutes,
      weeklyQuestions,
      totalPendingProofs,
      pendingClaimsCount,
      overdueTasksCount,
      upcomingTasks: upcomingTasks.slice(0, 4),
      recentExams,
    };
  }, [
    tasks,
    proofs,
    mergedPortfolioClaims,
    portfolioProofs,
    portfolioTasks,
    exams,
    studyLogs,
    coachStudents,
    portfolioSummaries,
    student.id,
  ]);

  const handleExportExamPdf = useCallback(
    (examId?: string) => {
      if (onGuardFeature && !onGuardFeature('coach.bulk_pdf_export')) {
        return;
      }
      void downloadCoachPdfReport('exam_analysis', {
        student,
        coachProfile,
        tasks,
        exams,
        studyLogs,
        proofs,
        branchEvaluations,
        coachEvaluation,
        studentSelfEvaluation,
        parentMeetings,
        selectedExamId: examId,
      });
    },
    [
      onGuardFeature,
      student,
      coachProfile,
      tasks,
      exams,
      studyLogs,
      proofs,
      branchEvaluations,
      coachEvaluation,
      studentSelfEvaluation,
      parentMeetings,
    ]
  );

  const handleExportStudyPdf = useCallback(() => {
    if (onGuardFeature && !onGuardFeature('coach.bulk_pdf_export')) {
      return;
    }
    void downloadCoachPdfReport('study_logs', {
      student,
      coachProfile,
      tasks,
      exams,
      studyLogs,
      proofs,
      branchEvaluations,
      coachEvaluation,
      studentSelfEvaluation,
      parentMeetings,
    });
  }, [
    onGuardFeature,
    student,
    coachProfile,
    tasks,
    exams,
    studyLogs,
    proofs,
    branchEvaluations,
    coachEvaluation,
    studentSelfEvaluation,
    parentMeetings,
  ]);

  const latestStudentExam = useMemo(() => {
    if (!exams || exams.length === 0) return null;
    return [...exams].sort((a, b) => b.date.localeCompare(a.date))[0] || null;
  }, [exams]);

  const hasActiveStudent = Boolean(student.id);
  const examSummaryLabel = getExamProfileSummaryLabel(student.exam_type, student.ayt_field);
  const lastNetText = latestStudentExam ? `${latestStudentExam.total_net} Net` : 'Henüz deneme yok';
  const isPortfolioWideCenter =
    normalizedCenter === 'calismalar' ||
    normalizedCenter === 'denemeler' ||
    normalizedCenter === 'gorusmeler' ||
    normalizedCenter === 'ligler';

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Top Context Strip: Hidden on Kokpit ('kontrol'), portfolio-wide on 4 centers, contextual on student views */}
      {normalizedCenter === 'kontrol' ? null : isPortfolioWideCenter ? (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print-hidden">
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar
              src={coachProfile.avatar_url}
              name={coachProfile.full_name}
              size="lg"
              ringClassName="border border-[#99F6E4]"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]">
                  Portföy Geneli Merkezi
                </span>
                <span className="text-xs font-semibold text-[#6B7280] truncate">
                  {coachProfile.full_name} · {coachStudents.length} Yetkili Öğrenci
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#111827] truncate mt-1">
                {normalizedCenter === 'calismalar'
                  ? 'Tüm Yetkili Öğrencilerin Çalışma & Kanıt Akışı'
                  : normalizedCenter === 'denemeler'
                  ? 'Tüm Yetkili Öğrencilerin Deneme & Net Analizi'
                  : normalizedCenter === 'gorusmeler'
                  ? 'Tüm Yetkili Öğrencilerin Veli & Branş Görüşmeleri'
                  : 'Yetkili Öğrenci Portföyü Lig & Sıralama Merkezi'}
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5 truncate">
                Aşağıdaki tablo ve sayaçlar portföyünüzdeki tüm öğrencileri kapsar; filtreleri aşağıdan yönetebilirsiniz.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 lg:border-l border-[#E5E7EB] lg:pl-4">
            {coachStudents.length > 0 && onSelectStudent && (
              <div className="flex items-center gap-1.5">
                <select
                  value={student.id}
                  onChange={(e) => onSelectStudent(e.target.value)}
                  aria-label="Hızlı 360° Öğrenci Geçişi"
                  title="Hızlı görev, deneme veya 360° profil için öğrenci seçimi"
                  className="px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs font-semibold focus:border-[#0F766E] focus:outline-none min-h-[38px] max-w-[190px]"
                >
                  {coachStudents.map((cs) => (
                    <option key={cs.id} value={cs.id}>
                      {cs.full_name} ({cs.exam_type || 'YKS'})
                    </option>
                  ))}
                </select>
                {hasActiveStudent && (
                  <button
                    type="button"
                    onClick={() => {
                      setInternalRequested360StudentId(student.id);
                      openStudentsSubTab('portfolio');
                    }}
                    className="px-3 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#0F766E] text-xs font-semibold whitespace-nowrap transition min-h-[38px]"
                  >
                    360° Dosya
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                openStudentsSubTab('tasks');
                setTriggerCreateTask(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition min-h-[38px]"
            >
              <Plus className="w-3.5 h-3.5" /> Görev Ata
            </button>
            {onOpenAiStudio && (
              <button
                type="button"
                onClick={onOpenAiStudio}
                className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition min-h-[38px]"
              >
                <Sparkles className="w-3.5 h-3.5" /> AI Stüdyo
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print-hidden">
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar
              src={hasActiveStudent ? student.avatar_url : coachProfile.avatar_url}
              name={hasActiveStudent ? student.full_name : coachProfile.full_name}
              size="lg"
              ringClassName="border border-[#E5E7EB]"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0F766E] truncate">
                {coachProfile.full_name} · {coachProfile.title}
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#111827] truncate mt-0.5">
                {hasActiveStudent
                  ? `${student.full_name.toLocaleUpperCase('tr-TR')} · ${examSummaryLabel.toLocaleUpperCase('tr-TR')}`
                  : 'Henüz bağlı öğrenci bulunmuyor'}
              </h3>
              {hasActiveStudent ? (
                <div className="text-xs text-[#6B7280] mt-0.5 tabular-nums truncate">
                  Son Net: <strong className="text-[#111827]">{lastNetText}</strong> | XP:{' '}
                  <strong className="text-[#D97706]">{student.xp}</strong> | Seri:{' '}
                  <strong className="text-[#0F766E]">{student.streak_days} gün</strong>
                </div>
              ) : (
                <div className="text-xs text-[#6B7280] mt-0.5">
                  Öğrencilerim (360°) bölümünden davet kodu paylaşarak öğrenci bağlayabilirsiniz.
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {coachStudents.length > 0 && onSelectStudent && (
              <select
                value={student.id}
                onChange={(e) => onSelectStudent(e.target.value)}
                aria-label="Aktif Öğrenci Seçimi"
                className="px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs font-semibold focus:border-[#0F766E] focus:outline-none min-h-[38px]"
              >
                {coachStudents.map((cs) => (
                  <option key={cs.id} value={cs.id}>
                    {cs.full_name} ({cs.exam_type || 'YKS'})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                openStudentsSubTab('tasks');
                setTriggerCreateTask(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition min-h-[38px]"
            >
              <Plus className="w-3.5 h-3.5" /> Görev Ata
            </button>
            <button
              type="button"
              onClick={() => setActiveCenter('denemeler')}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition min-h-[38px]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" /> Deneme Ekle
            </button>
            {onOpenAiStudio && (
              <button
                type="button"
                onClick={onOpenAiStudio}
                className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition min-h-[38px]"
              >
                <Sparkles className="w-3.5 h-3.5" /> ✨ AI Stüdyo
              </button>
            )}
          </div>
        </div>
      )}

      {/* CENTER 1: MAHAFAZA KOÇ KOKPİTİ */}
      {normalizedCenter === 'kontrol' && (
        <div className="space-y-5">
          {overviewSubTab === 'daily_question' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setOverviewSubTab('summary')}
                  className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0F172A] transition"
                >
                  ← Koç Kokpitine Dön
                </button>
              </div>
              <CoachDailyQuestionsSection
                student={student}
                coachName={coachProfile.full_name}
                dailyQuestions={dailyQuestions}
                submissions={questionSubmissions}
                onAddQuestion={onAddDailyQuestion}
                onDeleteQuestion={onDeleteDailyQuestion}
              />
            </div>
          ) : (
            <CoachCommandCenter
              coachProfile={coachProfile}
              currentPlanName={currentPlanName}
              maxStudentCapacity={maxStudentCapacity}
              coachStudents={coachStudents}
              selectedStudentId={student.id}
              portfolioSummaries={portfolioSummaries}
              loadingSummaries={loadingSummaries}
              tasks={tasks}
              exams={exams}
              studyLogs={studyLogs}
              proofs={proofs}
              parentMeetings={parentMeetings}
              claims={mergedPortfolioClaims}
              messages={messages}
              portfolioExams={portfolioExams}
              portfolioTasks={portfolioTasks}
              portfolioStudyLogs={portfolioStudyLogs}
              portfolioProofs={portfolioProofs}
              portfolioMeetings={portfolioMeetings}
              threadSummaries={threadSummaries}
              dailyQuestionsCount={dailyQuestions.length}
              onSelectStudent={onSelectStudent}
              onOpenStudent360={(sid) => {
                if (sid) onSelectStudent?.(sid);
                setInternalRequested360StudentId(sid);
                openStudentsSubTab('portfolio');
              }}
              onAssignTaskToStudent={(sid) => {
                if (sid) onSelectStudent?.(sid);
                openStudentsSubTab('tasks');
                setTriggerCreateTask(true);
              }}
              onOpenStudentsList={() => openStudentsSubTab('portfolio')}
              onOpenStudyReview={(tab) => {
                if (tab) setInternalRequestedReviewTab(tab);
                setActiveCenter('calismalar');
              }}
              onOpenExamAnalytics={(sid) => {
                if (sid) onSelectStudent?.(sid);
                setActiveCenter('denemeler');
              }}
              onOpenMeetings={() => setActiveCenter('gorusmeler')}
              onOpenLeagues={() => setActiveCenter('ligler')}
              onOpenRewardClaims={() => {
                onChangeRewardsSubTab?.('claims');
                setXpRewardsSubTab('rewards');
                setActiveCenter('xp-odul');
              }}
              onOpenMessaging={onOpenMessagingCenter}
              onOpenAiStudio={onOpenAiStudio}
              onOpenWeeklyPlanner={() => {
                onChangeReportsSubView?.('calendar');
                openStudentsSubTab('reports');
              }}
              onOpenCoachProfile={onOpenCoachProfile}
              onOpenDailyQuestion={() => setOverviewSubTab('daily_question')}
              onAddBatchTasks={onAddBatchTasks}
            />
          )}
        </div>
      )}

      {/* CENTER 2: ÖĞRENCİLERİM (360°) — Portföy, Program & Görevler, Raporlar */}
      {normalizedCenter === 'ogrenciler' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-1.5 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'portfolio', label: 'Öğrenci Portföyü & 360°', icon: <Users className="w-3.5 h-3.5" /> },
                { id: 'tasks', label: 'Program & Görev Yönetimi', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
                { id: 'reports', label: 'Raporlar & Takvim', icon: <FileBarChart2 className="w-3.5 h-3.5" /> },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => openStudentsSubTab(sub.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  studentsSubTab === sub.id
                    ? 'mhfz-accent-bg text-white'
                    : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
                }`}
              >
                {sub.icon}
                {sub.label}
              </button>
            ))}
          </div>

          {studentsSubTab === 'portfolio' && (
            <CoachStudentsSection
              student={student}
              coachStudents={coachStudents}
              onSelectStudent={onSelectStudent}
              coachProfile={coachProfile}
              tasks={tasks}
              exams={exams}
              studyLogs={studyLogs}
              proofs={proofs}
              pomodoroSessions={pomodoroSessions}
              branchEvaluations={branchEvaluations}
              parentMeetings={parentMeetings}
              coachEvaluation={coachEvaluation}
              studentSelfEvaluation={studentSelfEvaluation}
              hasCoachEvalTable={hasCoachEvalTable}
              claims={claims}
              messages={messages}
              loadingMessages={loadingMessages}
              threadSummaries={threadSummaries}
              currentUserId={currentUserId}
              schemaAvailable={schemaAvailable}
              messageSyncError={messageSyncError}
              onAddTask={onAddTask}
              onReviewTask={onReviewTask}
              onSaveExam={onSaveExam}
              onSaveCoachEvaluation={onSaveCoachEvaluation}
              onSendMessage={onSendMessage}
              onMarkMessagesRead={onMarkMessagesRead}
              onRetryMessageSync={onRetryMessageSync}
              onDeleteTask={onDeleteTask}
              onDeleteExam={onDeleteExam}
              onDeleteStudyLog={onDeleteStudyLog}
              onDeleteProof={onDeleteProof}
              onDeleteRewardClaim={onDeleteRewardClaim}
              onDeleteMessage={onDeleteMessage}
              onClearMessages={onClearMessages}
              requestedStudentId={effectiveRequested360StudentId}
              onConsumeRequestedStudent={handleConsume360Student}
              onJumpToTab={(t, subTab) => {
                if (t === 'gorusmeler') {
                  if (subTab) setMeetingsInitialTab(subTab);
                  setActiveCenter('gorusmeler');
                } else if (t === 'gorevler') {
                  openStudentsSubTab('tasks');
                } else if (t === 'oduller') {
                  setXpRewardsSubTab('rewards');
                  setActiveCenter('xp-odul');
                } else if (t === 'raporlar') {
                  openStudentsSubTab('reports');
                } else if (t === 'calismalar') {
                  setActiveCenter('calismalar');
                } else if (t === 'denemeler') {
                  setActiveCenter('denemeler');
                }
              }}
            />
          )}

          {studentsSubTab === 'tasks' && (
            <CoachTasksSection
              student={student}
              coachName={coachProfile.full_name}
              tasks={tasks}
              subjects={studentSubjects}
              xpEconomyConfig={xpEconomyConfig}
              gameWorldConfig={gameWorldConfig}
              externalCreateModalTrigger={triggerCreateTask}
              onConsumeCreateTrigger={handleConsumeTaskTrigger}
              onAddTask={onAddTask}
              onReviewTask={onReviewTask}
              onDeleteTask={onDeleteTask}
            />
          )}

          {studentsSubTab === 'reports' && (
            <CoachReportsCalendarSection
              student={student}
              coachProfile={coachProfile}
              tasks={tasks}
              exams={exams}
              studyLogs={studyLogs}
              proofs={proofs}
              rewards={rewards}
              branchEvaluations={branchEvaluations}
              coachEvaluation={coachEvaluation}
              studentSelfEvaluation={studentSelfEvaluation}
              parentMeetings={parentMeetings}
              hasCalendarTable={hasCalendarTable}
              activeSubView={reportsSubView}
              onSubViewChange={onChangeReportsSubView}
            />
          )}
        </div>
      )}

      {/* CENTER 3: ÇALIŞMA & KANIT ONAYI (TÜM YETKİLİ ÖĞRENCİLER) */}
      {normalizedCenter === 'calismalar' && (
        <CoachStudyReviewSection
          student={student}
          coachStudents={coachStudents}
          onSelectStudent={onSelectStudent}
          onOpenStudent360={(sid) => {
            if (sid) onSelectStudent?.(sid);
            setInternalRequested360StudentId(sid);
            openStudentsSubTab('portfolio');
          }}
          initialTab={effectiveRequestedReviewTab}
          onConsumeInitialTab={handleConsumeReviewTab}
          studyLogs={studyLogs}
          proofs={proofs}
          tasks={tasks}
          portfolioStudyLogs={portfolioStudyLogs}
          portfolioProofs={portfolioProofs}
          portfolioTasks={portfolioTasks}
          subjects={studentSubjects}
          onReviewProof={onReviewProof}
          onReviewStudyLog={onReviewStudyLog}
          onReviewTask={onReviewTask}
          onDeleteProof={onDeleteProof}
          onDeleteStudyLog={onDeleteStudyLog}
          onBulkClearAttachments={onBulkClearAttachments}
          onBulkDeleteRecords={onBulkDeleteRecords}
          hasMoreStudyLogs={hasMoreStudyLogs}
          loadingMoreStudyLogs={loadingMoreStudyLogs}
          onLoadMoreStudyLogs={onLoadMoreStudyLogs}
          pendingCleanupsCount={pendingCleanupsCount}
          onRetryPendingCleanups={onRetryPendingCleanups}
          onExportStudyPdf={handleExportStudyPdf}
          onRefreshStudyLogs={onRefreshStudyLogs}
        />
      )}

      {/* CENTER 4: DENEME ANALİZİ & PDF (TÜM YETKİLİ ÖĞRENCİLER) */}
      {normalizedCenter === 'denemeler' && (
        <CoachExamAnalyticsSection
          student={student}
          coachStudents={coachStudents}
          onSelectStudent={onSelectStudent}
          exams={exams}
          portfolioExams={portfolioExams}
          xpEconomyConfig={xpEconomyConfig}
          schemaAvailable={schemaAvailable}
          onSaveExam={onSaveExam}
          onVerifyExamAnalysis={onVerifyExamAnalysis}
          onDeleteExam={onDeleteExam}
          onExportExamPdf={handleExportExamPdf}
          onExportPortfolioExamPdf={(payload) => {
            if (onGuardFeature && !onGuardFeature('coach.bulk_pdf_export')) {
              return;
            }
            const flatExams = payload.entries.flatMap((entry) => entry.exams);
            if (onExportPortfolioExamPdf) {
              onExportPortfolioExamPdf(payload.filterSummary, flatExams);
            } else {
              void downloadCoachPdfReport('portfolio_exam_analysis', {
                student,
                coachProfile,
                tasks: portfolioTasks || tasks,
                exams: flatExams,
                studyLogs: portfolioStudyLogs || studyLogs,
                proofs: portfolioProofs || proofs,
                branchEvaluations: portfolioBranchEvaluations || branchEvaluations,
                parentMeetings: portfolioMeetings || parentMeetings,
                portfolioFilterSummary: payload.filterSummary,
                portfolioEntries: payload.entries,
              });
            }
          }}
        />
      )}

      {/* CENTER 5: VELİ & BRANŞ GÖRÜŞMELERİ (TÜM YETKİLİ ÖĞRENCİLER) */}
      {normalizedCenter === 'gorusmeler' && (
        <CoachMeetingsEvaluationCenter
          student={student}
          coachStudents={coachStudents}
          onSelectStudent={onSelectStudent}
          coachProfile={coachProfile}
          tasks={tasks}
          exams={exams}
          studyLogs={studyLogs}
          proofs={proofs}
          branchEvaluations={branchEvaluations}
          parentMeetings={parentMeetings}
          portfolioBranchEvaluations={portfolioBranchEvaluations}
          portfolioParentMeetings={portfolioMeetings}
          coachEvaluation={coachEvaluation}
          studentSelfEvaluation={studentSelfEvaluation}
          hasBranchEvalTable={hasBranchEvalTable}
          hasParentMeetingsTable={hasParentMeetingsTable}
          initialTab={meetingsInitialTab}
          onSaveBranchEvaluation={onSaveBranchEvaluation}
          onAddParentMeeting={onAddParentMeeting}
          onUpdateParentMeeting={onUpdateParentMeeting}
          onDeleteParentMeeting={onDeleteParentMeeting}
          onDeleteBranchEvaluation={onDeleteBranchEvaluation}
        />
      )}

      {/* CENTER: LİGLER VE SIRALAMALAR (TÜM YETKİLİ ÖĞRENCİLER) */}
      {normalizedCenter === 'ligler' && (
        <CoachLeaguesSection
          coachStudents={coachStudents}
          portfolioXpTransactions={portfolioXpTransactions}
          leagueSeasonConfig={leagueSeasonConfig}
          gameWorldConfig={gameWorldConfig}
          onSelectStudent={onSelectStudent}
          onOpenStudent360={(sid) => {
            if (sid) {
              onSelectStudent?.(sid);
              setInternalRequested360StudentId(sid);
            }
            openStudentsSubTab('portfolio');
          }}
        />
      )}

      {/* CENTER 6: XP & ÖDÜL YÖNETİMİ (Standalone Menu Center with 2 Tabs) */}
      {normalizedCenter === 'xp-odul' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-1.5 flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setXpRewardsSubTab('xp')}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
                xpRewardsSubTab === 'xp'
                  ? 'bg-[#111827] text-white'
                  : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <Award className="w-4 h-4 text-[#D97706]" />
              XP Yönetimi
              {pendingXpTopUpCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                  {pendingXpTopUpCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setXpRewardsSubTab('rewards')}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
                xpRewardsSubTab === 'rewards'
                  ? 'bg-[#111827] text-white'
                  : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <ShoppingBag className="w-4 h-4 text-[#D97706]" />
              Ödül Talepleri & Kataloğu
              {dashboardStats.pendingClaimsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                  {dashboardStats.pendingClaimsCount}
                </span>
              )}
            </button>
          </div>

          {xpRewardsSubTab === 'xp' ? (
            <CoachXpManagementSection
              student={student}
              coachStudents={coachStudents}
              coachName={coachProfile.full_name}
              xpLogs={xpLogs}
              portfolioXpTransactions={portfolioXpTransactions}
              xpEconomyConfig={xpEconomyConfig}
              xpTopUpOrders={xpTopUpOrders}
              xpTopUpSchemaReady={xpTopUpSchemaReady}
              requestedSubTab={requestedXpSubTab}
              onConsumeRequestedSubTab={onConsumeRequestedXpSubTab}
              onMarkTopUpUnderReview={onMarkTopUpUnderReview}
              onApproveTopUpOrder={onApproveTopUpOrder}
              onRejectTopUpOrder={onRejectTopUpOrder}
              onGrantXp={onGrantXp}
              onRevokeXp={onRevokeXp}
              onReverseXpTransaction={onReverseXpTransaction}
              onDeleteXpLog={onDeleteXpLog}
            />
          ) : (
            <CoachRewardsSection
              student={student}
              coachName={coachProfile.full_name}
              rewards={rewards}
              claims={mergedPortfolioClaims}
              rewardsError={rewardsError}
              schemaAvailable={schemaAvailable}
              activeSubTab={rewardsSubTab}
              onSubTabChange={onChangeRewardsSubTab}
              onSaveReward={onSaveReward}
              onToggleRewardActive={onToggleRewardActive}
              onArchiveReward={onArchiveReward}
              onRestoreReward={onRestoreReward}
              onDeleteReward={onDeleteReward}
              onProcessClaim={onProcessClaim}
              onDeleteClaim={onDeleteRewardClaim}
            />
          )}
        </div>
      )}

      {/* Fallback direct profile route if triggered */}
      {normalizedCenter === 'profil' && (
        <CoachProfileSection
          coachProfile={coachProfile}
          isDemoSession={isDemoSession}
          onUpdateCoachProfile={onUpdateCoachProfile}
        />
      )}
    </div>
  );
}
