import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  Flame,
  Gift,
  HelpCircle,
  MessageSquare,
  NotebookPen,
  Pencil,
  PhoneCall,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CoachMessage,
  CoachProfile,
  ExamResult,
  ParentMeeting,
  RewardClaim,
  StudentProfile,
  StudyLog,
  StudyProof,
  StudyTask,
} from '../../types';
import { getExamProfileSummaryLabel } from '../../config/exams';
import { encodeQuestTagMeta } from '../../config/leagueAndXpConfig';
import type { PortfolioStudentSummary } from '../../services/supabaseCapabilities';
import { UserAvatar } from '../UserAvatar';
import type { ReviewDeskTab } from './CoachStudyReviewSection';

interface CoachCommandCenterProps {
  coachProfile: CoachProfile;
  currentPlanName?: string;
  maxStudentCapacity?: number | null;
  coachStudents: Partial<StudentProfile>[];
  selectedStudentId?: string;
  portfolioSummaries: Record<string, PortfolioStudentSummary>;
  loadingSummaries?: boolean;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  parentMeetings: ParentMeeting[];
  claims: RewardClaim[];
  messages: CoachMessage[];
  portfolioExams?: ExamResult[];
  portfolioTasks?: StudyTask[];
  portfolioStudyLogs?: StudyLog[];
  portfolioProofs?: StudyProof[];
  portfolioMeetings?: ParentMeeting[];
  threadSummaries?: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
  dailyQuestionsCount: number;
  onSelectStudent?: (studentId: string) => void;
  onOpenStudent360: (studentId: string) => void;
  onAssignTaskToStudent: (studentId?: string) => void;
  onOpenStudentsList: () => void;
  onOpenStudyReview: (tab?: ReviewDeskTab) => void;
  onOpenExamAnalytics: (studentId?: string) => void;
  onOpenMeetings: () => void;
  onOpenLeagues?: () => void;
  onOpenRewardClaims: () => void;
  onOpenMessaging: () => void;
  onOpenAiStudio?: () => void;
  onOpenWeeklyPlanner: () => void;
  onOpenCoachProfile?: () => void;
  onOpenDailyQuestion?: () => void;
  onAddBatchTasks?: (
    tasks: StudyTask[]
  ) =>
    | Promise<{ ok: boolean; addedCount?: number; failedCount?: number; message?: string }>
    | { ok: boolean; addedCount?: number; failedCount?: number; message?: string };
}

type PortfolioCardFilter =
  | 'all'
  | 'LGS'
  | 'YKS'
  | 'KPSS'
  | 'sayisal'
  | 'esit_agirlik'
  | 'sozel'
  | 'dil'
  | 'followup';

type TableSortField =
  | 'name'
  | 'lastExamNet'
  | 'netDelta'
  | 'weeklyMinutes'
  | 'completionRate'
  | 'xp'
  | 'interventionScore';

interface CoachTodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

interface CoachFollowupNote {
  id: string;
  studentName?: string;
  text: string;
  createdAt: string;
}

function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(prefersReducedMotion ? value : 0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }
    const startVal = display;
    const diff = value - startVal;
    if (diff === 0) return;

    const durationMs = 400;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + diff * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, prefersReducedMotion]);

  return (
    <span className="tabular-nums">
      {display.toLocaleString('tr-TR')}
      {suffix}
    </span>
  );
}

function formatDurationCompact(mins: number): string {
  if (mins <= 0) return '0 dk';
  if (mins < 60) return `${mins} dk`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} sa ${m} dk` : `${h} sa`;
}

function getTurkishGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi çalışmalar';
  return 'İyi akşamlar';
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Kayıt yok';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso.slice(0, 10);
  return new Date(parsed).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
  });
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso.slice(0, 10));
  const b = Date.parse(toIso.slice(0, 10));
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.round((b - a) / 86400000);
}

export function CoachCommandCenter({
  coachProfile,
  currentPlanName = 'Koç Paketi',
  maxStudentCapacity = null,
  coachStudents,
  selectedStudentId,
  portfolioSummaries,
  loadingSummaries = false,
  tasks,
  exams,
  studyLogs,
  proofs,
  parentMeetings,
  claims,
  messages,
  portfolioExams,
  portfolioTasks,
  portfolioStudyLogs,
  portfolioProofs,
  portfolioMeetings,
  threadSummaries,
  dailyQuestionsCount,
  onSelectStudent,
  onOpenStudent360,
  onAssignTaskToStudent,
  onOpenStudentsList,
  onOpenStudyReview,
  onOpenExamAnalytics,
  onOpenMeetings,
  onOpenLeagues,
  onOpenRewardClaims,
  onOpenMessaging,
  onOpenAiStudio,
  onOpenWeeklyPlanner,
  onOpenCoachProfile,
  onOpenDailyQuestion,
  onAddBatchTasks,
}: CoachCommandCenterProps) {
  const prefersReducedMotion = useReducedMotion();
  const [portfolioFilter, setPortfolioFilter] = useState<PortfolioCardFilter>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [sortField, setSortField] = useState<TableSortField>('interventionScore');
  const [sortAsc, setSortAsc] = useState(false);

  const dailyGoalStorageKey = `mahfaza_coach_daily_goals_${coachProfile.id || 'default'}`;
  const personalWorkspaceKey = `mahfaza_coach_personal_workspace_${coachProfile.id || 'default'}`;

  const [dailyGoalTarget, setDailyGoalTarget] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(dailyGoalStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { reviewAndCoachingTarget?: number };
        if (
          typeof parsed.reviewAndCoachingTarget === 'number' &&
          parsed.reviewAndCoachingTarget >= 1
        ) {
          return parsed.reviewAndCoachingTarget;
        }
      }
    } catch {
      // ignore storage errors
    }
    return 10;
  });
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(dailyGoalTarget));

  const [coachTodos, setCoachTodos] = useState<CoachTodoItem[]>(() => {
    try {
      const raw = localStorage.getItem(personalWorkspaceKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { todos?: CoachTodoItem[] };
        if (Array.isArray(parsed.todos)) return parsed.todos;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [coachNotes, setCoachNotes] = useState<CoachFollowupNote[]>(() => {
    try {
      const raw = localStorage.getItem(personalWorkspaceKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { notes?: CoachFollowupNote[] };
        if (Array.isArray(parsed.notes)) return parsed.notes;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [newTodoText, setNewTodoText] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteStudent, setNewNoteStudent] = useState('');
  const [workspaceTab, setWorkspaceTab] = useState<'todos' | 'notes' | 'programs' | 'risk'>('todos');

  // Boss Görev / Haftalık Etkinlik Modal State
  const [showQuestModal, setShowQuestModal] = useState(false);
  const [questTargetMode, setQuestTargetMode] = useState<'all' | 'single'>('all');
  const [questTargetStudentId, setQuestTargetStudentId] = useState<string>(selectedStudentId || '');
  const [questKind, setQuestKind] = useState<'boss' | 'weekly_event'>('boss');
  const [questTitle, setQuestTitle] = useState('');
  const [questSubject, setQuestSubject] = useState('Genel');
  const [questDueDate, setQuestDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [questDurationMinutes, setQuestDurationMinutes] = useState(90);
  const [questTargetQuestions, setQuestTargetQuestions] = useState(80);
  const [questXpReward, setQuestXpReward] = useState(120);
  const [questCriteria, setQuestCriteria] = useState('');
  const [questCoachNote, setQuestCoachNote] = useState('');
  const [submittingQuest, setSubmittingQuest] = useState(false);
  const [questFeedback, setQuestFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        personalWorkspaceKey,
        JSON.stringify({ todos: coachTodos, notes: coachNotes })
      );
    } catch {
      // ignore storage errors
    }
  }, [coachTodos, coachNotes, personalWorkspaceKey]);

  const saveDailyGoal = () => {
    const parsed = Math.max(1, Math.min(100, Math.round(Number(goalInput) || 10)));
    setDailyGoalTarget(parsed);
    setGoalInput(String(parsed));
    setEditingGoal(false);
    try {
      localStorage.setItem(
        dailyGoalStorageKey,
        JSON.stringify({ reviewAndCoachingTarget: parsed })
      );
    } catch {
      // ignore storage errors
    }
  };

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('tr-TR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const authorizedIds = useMemo(
    () => new Set(coachStudents.map((s) => s.id || '').filter(Boolean)),
    [coachStudents]
  );

  const studentById = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile>>();
    coachStudents.forEach((s) => {
      if (s.id) map.set(s.id, s);
    });
    return map;
  }, [coachStudents]);

  // Deduplicated portfolio datasets
  const mergedLogs = useMemo(() => {
    const map = new Map<string, StudyLog>();
    (portfolioStudyLogs || []).forEach((l) => {
      if (l?.id) map.set(l.id, l);
    });
    studyLogs.forEach((l) => {
      if (l?.id) map.set(l.id, l);
    });
    const list = Array.from(map.values());
    return authorizedIds.size > 0
      ? list.filter((l) => !l.student_id || authorizedIds.has(l.student_id))
      : list;
  }, [portfolioStudyLogs, studyLogs, authorizedIds]);

  const mergedProofs = useMemo(() => {
    const map = new Map<string, StudyProof>();
    (portfolioProofs || []).forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    proofs.forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    const list = Array.from(map.values());
    return authorizedIds.size > 0
      ? list.filter((p) => !p.student_id || authorizedIds.has(p.student_id))
      : list;
  }, [portfolioProofs, proofs, authorizedIds]);

  const mergedTasks = useMemo(() => {
    const map = new Map<string, StudyTask>();
    (portfolioTasks || []).forEach((t) => {
      if (t?.id) map.set(t.id, t);
    });
    tasks.forEach((t) => {
      if (t?.id) map.set(t.id, t);
    });
    const list = Array.from(map.values());
    return authorizedIds.size > 0
      ? list.filter((t) => !t.student_id || authorizedIds.has(t.student_id))
      : list;
  }, [portfolioTasks, tasks, authorizedIds]);

  const mergedExams = useMemo(() => {
    const map = new Map<string, ExamResult>();
    (portfolioExams || []).forEach((e) => {
      if (e?.id) map.set(e.id, e);
    });
    exams.forEach((e) => {
      if (e?.id) map.set(e.id, e);
    });
    const list = Array.from(map.values());
    return authorizedIds.size > 0
      ? list.filter((e) => !e.student_id || authorizedIds.has(e.student_id))
      : list;
  }, [portfolioExams, exams, authorizedIds]);

  const mergedMeetings = useMemo(() => {
    const map = new Map<string, ParentMeeting>();
    (portfolioMeetings || []).forEach((m) => {
      if (m?.id) map.set(m.id, m);
    });
    parentMeetings.forEach((m) => {
      if (m?.id) map.set(m.id, m);
    });
    const list = Array.from(map.values());
    return authorizedIds.size > 0
      ? list.filter((m) => !m.student_id || authorizedIds.has(m.student_id))
      : list;
  }, [portfolioMeetings, parentMeetings, authorizedIds]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const sevenDaysAgoIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().slice(0, 10);
  }, []);
  const nextSevenDaysIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  }, []);

  const hasAttachment = (url?: string | null) =>
    Boolean(url && url.trim().length > 0 && url.trim() !== 'none');

  // Per-student portfolio metrics + auto-ranked intervention score
  const studentRows = useMemo(() => {
    return coachStudents.map((cs) => {
      const sid = cs.id || '';
      const sum = sid ? portfolioSummaries[sid] : undefined;

      const sLogs = mergedLogs
        .filter((l) => l.student_id === sid)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const sTasks = mergedTasks.filter((t) => t.student_id === sid);
      const sProofs = mergedProofs.filter((p) => p.student_id === sid);
      const sExams = mergedExams
        .filter((e) => e.student_id === sid)
        .sort((a, b) => b.date.localeCompare(a.date));

      const weeklyMinsFromLogs = sLogs
        .filter((l) => l.date >= sevenDaysAgoIso && l.date <= todayIso)
        .reduce((acc, l) => acc + (l.duration_minutes || 0), 0);
      const weeklyMinutes = sLogs.length > 0 ? weeklyMinsFromLogs : sum?.weeklyStudyMins ?? 0;

      const latestExam = sExams[0];
      const priorExam = sExams[1];
      const lastExamNet = latestExam?.total_net ?? sum?.lastExamNet ?? null;
      const netDelta =
        latestExam && priorExam
          ? Math.round((latestExam.total_net - priorExam.total_net) * 100) / 100
          : null;
      const targetNetGap =
        latestExam && latestExam.target_net > 0
          ? Math.round((latestExam.target_net - latestExam.total_net) * 100) / 100
          : null;

      const pendingProofs =
        sProofs.filter((p) => hasAttachment(p.image_url) && p.status === 'İnceleniyor').length +
        sTasks.filter(
          (t) =>
            hasAttachment(t.proof_image_url) &&
            (t.status === 'Kanıt Gönderildi' ||
              t.status === 'Kanıt gönderildi' ||
              t.status === 'İnceleme bekliyor')
        ).length;

      const revisionPending =
        sProofs.filter((p) => hasAttachment(p.image_url) && p.status === 'Revizyon').length +
        sLogs.filter((l) => l.review_status === 'Revizyon').length +
        sTasks.filter((t) => t.status === 'Revizyon' || t.status === 'Revizyon istendi').length;

      const helpRequested = sTasks.filter(
        (t) =>
          t.status === 'Yardım istendi' ||
          t.student_feedback === 'Yardım istiyorum'
      ).length;

      const overdueTasks =
        sTasks.length > 0
          ? sTasks.filter(
              (t) => !t.completed && t.status !== 'İptal edildi' && t.due_date < todayIso
            ).length
          : sum?.overdueTasksCount ?? 0;

      const activeTasks = sTasks.filter(
        (t) => t.status !== 'İptal edildi' && !t.completed && t.status !== 'Onaylandı'
      );
      const totalTasksCount =
        sTasks.length > 0
          ? sTasks.filter((t) => t.status !== 'İptal edildi').length
          : (sum?.activeTasksCount ?? 0) + (sum?.completedTasksCount ?? 0);
      const completedTasksCount =
        sTasks.length > 0
          ? sTasks.filter(
              (t) =>
                t.status !== 'İptal edildi' && (t.completed || t.status === 'Onaylandı')
            ).length
          : sum?.completedTasksCount ?? 0;

      const completionRate =
        totalTasksCount > 0 ? Math.round((completedTasksCount / totalTasksCount) * 100) : 0;

      const programTasks = sTasks.filter((t) => Boolean(t.pedagogical_type));
      const publishedProgramCount = programTasks.filter(
        (t) => t.published_to_student !== false
      ).length;
      const draftProgramCount = programTasks.filter(
        (t) => t.published_to_student === false
      ).length;

      const lastStudyDate = sLogs[0]?.date || sum?.lastStudyDate || null;
      const activityCandidates = [
        lastStudyDate || '',
        latestExam?.date || '',
        sProofs[0]?.date || '',
        sTasks[0]?.updated_at?.slice(0, 10) || '',
      ].filter(Boolean);
      const lastActivityDate =
        activityCandidates.sort((a, b) => b.localeCompare(a))[0] || null;

      const daysSinceStudy = lastStudyDate ? daysBetweenIso(lastStudyDate, todayIso) : 999;

      const hasProfileActivity =
        (cs.xp ?? 0) > 0 || (cs.earned_xp_total ?? 0) > 0 || (cs.streak_days ?? 0) > 0;
      const isActive =
        hasProfileActivity ||
        sLogs.length > 0 ||
        sTasks.length > 0 ||
        sExams.length > 0 ||
        (sum?.studyLogsCount ?? 0) > 0 ||
        (sum?.activeTasksCount ?? 0) > 0 ||
        (sum?.completedTasksCount ?? 0) > 0 ||
        (sum?.examsCount ?? 0) > 0;

      // Auto-ranked intervention scoring
      let interventionScore = 0;
      const interventionReasons: string[] = [];

      if (helpRequested > 0) {
        interventionScore += 45 + helpRequested * 8;
        interventionReasons.push(`${helpRequested} yardım talebi`);
      }
      if (overdueTasks > 0) {
        interventionScore += 24 + overdueTasks * 6;
        interventionReasons.push(`${overdueTasks} geciken görev`);
      }
      if (revisionPending > 0) {
        interventionScore += 20 + revisionPending * 4;
        interventionReasons.push(`${revisionPending} revizyon bekliyor`);
      }
      if (pendingProofs > 0) {
        interventionScore += 14 + pendingProofs * 3;
        interventionReasons.push(`${pendingProofs} kanıt onayı bekliyor`);
      }
      if (!lastStudyDate) {
        interventionScore += 22;
        interventionReasons.push('Henüz çalışma kaydı yok');
      } else if (daysSinceStudy >= 3) {
        interventionScore += 20 + Math.min(12, daysSinceStudy);
        interventionReasons.push(`${daysSinceStudy} gündür çalışma kaydı yok`);
      }
      if (netDelta !== null && netDelta < -2) {
        interventionScore += 18;
        interventionReasons.push(`Son denemede ${netDelta} net düşüş`);
      } else if (targetNetGap !== null && targetNetGap >= 10) {
        interventionScore += 12;
        interventionReasons.push(`Hedefin ${targetNetGap} net gerisinde`);
      }
      if (totalTasksCount >= 2 && completionRate < 50) {
        interventionScore += 14;
        interventionReasons.push(`Görev tamamlama %${completionRate}`);
      }

      const needsFollowup =
        helpRequested > 0 ||
        overdueTasks > 0 ||
        revisionPending > 0 ||
        pendingProofs > 0 ||
        daysSinceStudy >= 3 ||
        (totalTasksCount >= 2 && completionRate < 50);

      const interventionStatus: 'Müdahale Gerekli' | 'Yakın Takip' | 'Düzenli' | 'Başlangıç' =
        interventionScore >= 35
          ? 'Müdahale Gerekli'
          : needsFollowup
          ? 'Yakın Takip'
          : isActive
          ? 'Düzenli'
          : 'Başlangıç';

      return {
        student: cs,
        sid,
        examLabel: getExamProfileSummaryLabel(cs.exam_type || 'YKS', cs.ayt_field),
        weeklyMinutes,
        lastExamNet,
        netDelta,
        pendingProofs,
        revisionPending,
        helpRequested,
        overdueTasks,
        activeTasksCount: activeTasks.length,
        totalTasksCount,
        completedTasksCount,
        completionRate,
        publishedProgramCount,
        draftProgramCount,
        lastActivityDate,
        daysSinceStudy,
        isActive,
        needsFollowup,
        interventionScore,
        interventionReasons,
        interventionStatus,
        targetActionTab: (helpRequested > 0
          ? 'help_requests'
          : pendingProofs > 0
          ? 'pending_proofs'
          : revisionPending > 0
          ? 'revision'
          : undefined) as ReviewDeskTab | undefined,
      };
    });
  }, [
    coachStudents,
    portfolioSummaries,
    mergedLogs,
    mergedTasks,
    mergedProofs,
    mergedExams,
    sevenDaysAgoIso,
    todayIso,
  ]);

  // B. 8 Distinct Portfolio KPIs
  const portfolioStats = useMemo(() => {
    const totalStudents = studentRows.length;
    const activeStudents = studentRows.filter((r) => r.isActive).length;
    const followupStudents = studentRows.filter((r) => r.needsFollowup).length;

    const pendingProofsCount =
      mergedProofs.filter((p) => hasAttachment(p.image_url) && p.status === 'İnceleniyor')
        .length +
      mergedTasks.filter(
        (t) =>
          hasAttachment(t.proof_image_url) &&
          (t.status === 'Kanıt Gönderildi' ||
            t.status === 'Kanıt gönderildi' ||
            t.status === 'İnceleme bekliyor')
      ).length;

    const revisionCount =
      mergedProofs.filter((p) => hasAttachment(p.image_url) && p.status === 'Revizyon').length +
      mergedLogs.filter((l) => l.review_status === 'Revizyon').length +
      mergedTasks.filter((t) => t.status === 'Revizyon' || t.status === 'Revizyon istendi').length;

    const helpRequestsCount = mergedTasks.filter(
      (t) =>
        t.status === 'Yardım istendi' ||
        t.student_feedback === 'Yardım istiyorum'
    ).length;

    const overdueTasksCount = mergedTasks.filter(
      (t) => !t.completed && t.status !== 'İptal edildi' && t.due_date < todayIso
    ).length;

    const weeklyStudyMinutes = studentRows.reduce((acc, r) => acc + r.weeklyMinutes, 0);

    const upcomingMeetingsCount = mergedMeetings.filter(
      (m) =>
        (m.status === 'Planlandı' || m.status === 'Takip Gerekiyor') &&
        m.meeting_date >= todayIso &&
        m.meeting_date <= nextSevenDaysIso
    ).length;

    const upcomingMockTasksCount = mergedTasks.filter(
      (t) =>
        !t.completed &&
        t.status !== 'İptal edildi' &&
        (t.type === 'deneme' || t.pedagogical_type === 'genel_deneme' || t.pedagogical_type === 'brans_denemesi') &&
        t.due_date >= todayIso &&
        t.due_date <= nextSevenDaysIso
    ).length;

    const pendingMeetingsCount = mergedMeetings.filter(
      (m) => m.status === 'Planlandı' || m.status === 'Takip Gerekiyor'
    ).length;

    const todayDueTasksCount = mergedTasks.filter(
      (t) => !t.completed && t.status !== 'İptal edildi' && t.due_date === todayIso
    ).length;

    const pendingClaimsCount = claims.filter((c) => c.status === 'Bekliyor').length;

    const unreadMessagesCount = threadSummaries
      ? Object.values(threadSummaries).reduce((acc, t) => acc + (t.unreadCount || 0), 0)
      : messages.filter((m) => m.sender_role === 'student' && !m.read).length;

    // Coach daily real activity toward daily coaching target
    const reviewedTodayProofs = mergedProofs.filter(
      (p) =>
        (p.status === 'Onaylandı' || p.status === 'Revizyon') &&
        (p.updated_at || p.date || '').slice(0, 10) === todayIso
    ).length;
    const reviewedTodayLogs = mergedLogs.filter(
      (l) =>
        (l.review_status === 'Onaylandı' || l.review_status === 'Revizyon') &&
        (l.date || l.created_at || '').slice(0, 10) === todayIso
    ).length;
    const tasksHandledToday = mergedTasks.filter(
      (t) =>
        (t.updated_at || t.created_at || t.due_date || '').slice(0, 10) === todayIso &&
        (t.status === 'Onaylandı' || Boolean(t.coach_note))
    ).length;
    const meetingsToday = mergedMeetings.filter(
      (m) => m.meeting_date === todayIso && m.status === 'Gerçekleştirildi'
    ).length;

    const todayCoachProgress =
      reviewedTodayProofs + reviewedTodayLogs + tasksHandledToday + meetingsToday;

    return {
      totalStudents,
      activeStudents,
      followupStudents,
      pendingProofsCount,
      revisionCount,
      helpRequestsCount,
      overdueTasksCount,
      weeklyStudyMinutes,
      upcomingEventsCount: upcomingMeetingsCount + upcomingMockTasksCount,
      upcomingMeetingsCount,
      upcomingMockTasksCount,
      pendingMeetingsCount,
      todayDueTasksCount,
      pendingClaimsCount,
      unreadMessagesCount,
      todayCoachProgress,
    };
  }, [
    studentRows,
    mergedProofs,
    mergedTasks,
    mergedLogs,
    mergedMeetings,
    claims,
    threadSummaries,
    messages,
    todayIso,
    nextSevenDaysIso,
  ]);

  // C. Auto-ranked Priority Student Queue
  const priorityStudentQueue = useMemo(() => {
    return studentRows
      .filter((r) => r.interventionScore > 0 && r.interventionReasons.length > 0)
      .sort((a, b) => b.interventionScore - a.interventionScore)
      .slice(0, 6);
  }, [studentRows]);

  // D. Filtered & Sorted Student Table
  const filteredAndSortedStudentRows = useMemo(() => {
    const query = studentSearch.trim().toLocaleLowerCase('tr-TR');
    const filtered = studentRows.filter((row) => {
      const s = row.student;
      if (query) {
        const haystack = [
          s.full_name || '',
          row.examLabel,
          s.target_university || '',
          s.target_department || '',
          s.league || '',
        ]
          .join(' ')
          .toLocaleLowerCase('tr-TR');
        if (!haystack.includes(query)) return false;
      }

      switch (portfolioFilter) {
        case 'LGS':
        case 'YKS':
        case 'KPSS':
          return (s.exam_type || 'YKS') === portfolioFilter;
        case 'sayisal':
        case 'esit_agirlik':
        case 'sozel':
        case 'dil':
          return (s.exam_type || 'YKS') === 'YKS' && s.ayt_field === portfolioFilter;
        case 'followup':
          return row.needsFollowup;
        default:
          return true;
      }
    });

    const dir = sortAsc ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortField) {
        case 'name':
          return (
            dir * (a.student.full_name || '').localeCompare(b.student.full_name || '', 'tr-TR')
          );
        case 'lastExamNet':
          return dir * ((a.lastExamNet ?? -999) - (b.lastExamNet ?? -999));
        case 'netDelta':
          return dir * ((a.netDelta ?? -999) - (b.netDelta ?? -999));
        case 'weeklyMinutes':
          return dir * (a.weeklyMinutes - b.weeklyMinutes);
        case 'completionRate':
          return dir * (a.completionRate - b.completionRate);
        case 'xp':
          return dir * ((a.student.xp ?? 0) - (b.student.xp ?? 0));
        default:
          return dir * (a.interventionScore - b.interventionScore);
      }
    });
  }, [studentRows, studentSearch, portfolioFilter, sortField, sortAsc]);

  const toggleSort = (field: TableSortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  // E. Recharts Analytics Datasets (real data only)
  const weeklyStudyTrendData = useMemo(() => {
    const days: Array<{ date: string; label: string; minutes: number }> = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('tr-TR', { weekday: 'short' });
      const dayMinutes = mergedLogs
        .filter((l) => l.date === iso)
        .reduce((acc, l) => acc + (l.duration_minutes || 0), 0);
      days.push({ date: iso, label, minutes: dayMinutes });
    }
    return days;
  }, [mergedLogs]);

  const examNetChartData = useMemo(() => {
    return [...mergedExams]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-8)
      .map((ex) => {
        const st = studentById.get(ex.student_id);
        const firstName = (st?.full_name || 'Öğrenci').split(' ')[0];
        return {
          label: `${firstName} · ${ex.exam_name.slice(0, 10)}`,
          net: Number(ex.total_net || 0),
          target: Number(ex.target_net || 0),
        };
      });
  }, [mergedExams, studentById]);

  const subjectPerformanceData = useMemo(() => {
    const agg = new Map<string, { netSum: number; accSum: number; count: number }>();
    mergedExams.forEach((ex) => {
      (ex.branches || []).forEach((b) => {
        if (!b.subjectName) return;
        const cur = agg.get(b.subjectName) || { netSum: 0, accSum: 0, count: 0 };
        cur.netSum += Number(b.net || 0);
        cur.accSum += Number(b.accuracyPercent || 0);
        cur.count += 1;
        agg.set(b.subjectName, cur);
      });
    });
    return Array.from(agg.entries())
      .map(([subject, stat]) => ({
        subject: subject.length > 14 ? `${subject.slice(0, 13)}…` : subject,
        ortNet: Math.round((stat.netSum / stat.count) * 10) / 10,
        dogruluk: Math.round(stat.accSum / stat.count),
      }))
      .sort((a, b) => b.ortNet - a.ortNet)
      .slice(0, 8);
  }, [mergedExams]);

  const taskCompletionChartData = useMemo(() => {
    return studentRows.slice(0, 8).map((r) => ({
      name: (r.student.full_name || 'Öğrenci').split(' ')[0],
      oran: r.completionRate,
    }));
  }, [studentRows]);

  const progressDistributionData = useMemo(() => {
    const steady = studentRows.filter((r) => r.interventionStatus === 'Düzenli').length;
    const followup = studentRows.filter((r) => r.interventionStatus === 'Yakın Takip').length;
    const intervention = studentRows.filter((r) => r.interventionStatus === 'Müdahale Gerekli').length;
    const onboarding = studentRows.filter((r) => r.interventionStatus === 'Başlangıç').length;
    return [
      { label: 'Düzenli', count: steady, color: '#0F766E' },
      { label: 'Yakın Takip', count: followup, color: '#D97706' },
      { label: 'Müdahale Gerekli', count: intervention, color: '#E11D48' },
      { label: 'Başlangıç', count: onboarding, color: '#2563EB' },
    ];
  }, [studentRows]);

  // F. Chronological Real Live Activity Feed (including published weekly programs)
  const recentActivities = useMemo(() => {
    interface FeedItem {
      id: string;
      kind: 'message' | 'study_log' | 'proof' | 'exam' | 'task' | 'program' | 'help' | 'claim';
      title: string;
      subtitle: string;
      timestamp: string;
      timeText: string;
      onClick: () => void;
    }

    const items: FeedItem[] = [];
    const formatTime = (iso?: string) => {
      if (!iso) return 'Güncel';
      const parsed = Date.parse(iso);
      if (Number.isNaN(parsed)) return iso.slice(0, 10);
      return new Date(parsed).toLocaleString('tr-TR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    };

    if (threadSummaries) {
      Object.entries(threadSummaries).forEach(([sid, info]) => {
        const msg = info.lastMessage;
        if (!msg) return;
        const stName = studentById.get(sid)?.full_name || msg.sender_name || 'Öğrenci';
        const ts = msg.created_at_iso || msg.created_at || '';
        items.push({
          id: `msg:${msg.id}`,
          kind: 'message',
          title: `${stName} · Mesaj`,
          subtitle: msg.message,
          timestamp: ts,
          timeText: formatTime(ts),
          onClick: onOpenMessaging,
        });
      });
    } else {
      messages.slice(-5).forEach((m) => {
        const ts = m.created_at_iso || m.created_at || '';
        items.push({
          id: `msg:${m.id}`,
          kind: 'message',
          title: `${m.sender_name} · Mesaj`,
          subtitle: m.message,
          timestamp: ts,
          timeText: formatTime(ts),
          onClick: onOpenMessaging,
        });
      });
    }

    mergedProofs.slice(0, 12).forEach((p) => {
      const stName = studentById.get(p.student_id)?.full_name || 'Öğrenci';
      const ts = p.created_at || p.date || '';
      items.push({
        id: `proof:${p.id}`,
        kind: 'proof',
        title: `${stName} · Kanıt (${p.status})`,
        subtitle: `${p.subject} — ${p.title}`,
        timestamp: ts,
        timeText: formatTime(ts),
        onClick: () =>
          onOpenStudyReview(p.status === 'İnceleniyor' ? 'pending_proofs' : 'approved'),
      });
    });

    mergedLogs.slice(0, 12).forEach((l) => {
      const stName = studentById.get(l.student_id)?.full_name || 'Öğrenci';
      const ts = l.created_at || l.date || '';
      items.push({
        id: `log:${l.id}`,
        kind: 'study_log',
        title: `${stName} · Çalışma Kaydı`,
        subtitle: `${l.subject} · ${l.duration_minutes} dk · ${l.solved_questions || 0} soru`,
        timestamp: ts,
        timeText: formatTime(ts),
        onClick: () => onOpenStudyReview('all_logs'),
      });
    });

    mergedExams.slice(0, 10).forEach((e) => {
      const stName = studentById.get(e.student_id)?.full_name || 'Öğrenci';
      const ts = e.created_at || e.date || '';
      items.push({
        id: `exam:${e.id}`,
        kind: 'exam',
        title: `${stName} · Deneme Sonucu`,
        subtitle: `${e.exam_name} — ${e.total_net} Net`,
        timestamp: ts,
        timeText: formatTime(ts),
        onClick: () => onOpenExamAnalytics(e.student_id),
      });
    });

    // Group published program tasks so weekly publishes show cleanly
    const programGroups = new Map<
      string,
      { sid: string; count: number; ts: string; published: boolean }
    >();
    mergedTasks.forEach((t) => {
      if (t.pedagogical_type) {
        const sid = t.student_id || '';
        const batchKey = `${sid}:${(t.created_at || t.start_date || t.due_date || '').slice(0, 13)}`;
        const ts = t.created_at || t.start_date || t.due_date || '';
        const existing = programGroups.get(batchKey);
        if (existing) {
          existing.count += 1;
          if (ts > existing.ts) existing.ts = ts;
        } else {
          programGroups.set(batchKey, {
            sid,
            count: 1,
            ts,
            published: t.published_to_student !== false,
          });
        }
        return;
      }

      const stName = studentById.get(t.student_id || '')?.full_name || 'Öğrenci';
      const ts = t.student_feedback_at || t.proof_submitted_at || t.updated_at || t.created_at || t.due_date || '';
      const isHelp =
        t.status === 'Yardım istendi' ||
        t.student_feedback === 'Yardım istiyorum';
      items.push({
        id: `task:${t.id}`,
        kind: isHelp ? 'help' : 'task',
        title: isHelp
          ? `${stName} · Yardım İstedi`
          : `${stName} · Görev (${t.status || (t.completed ? 'Tamamlandı' : 'Atandı')})`,
        subtitle: `${t.subject} — ${t.title}`,
        timestamp: ts,
        timeText: formatTime(ts),
        onClick: () =>
          isHelp ? onOpenStudyReview('help_requests') : onAssignTaskToStudent(t.student_id),
      });
    });

    programGroups.forEach((grp, key) => {
      const stName = studentById.get(grp.sid)?.full_name || 'Öğrenci';
      items.push({
        id: `prog:${key}`,
        kind: 'program',
        title: `${stName} · ${grp.published ? 'Program Yayınlandı' : 'Program Taslağı'}`,
        subtitle: `${grp.count} çalışma bloğu içeriyor`,
        timestamp: grp.ts,
        timeText: formatTime(grp.ts),
        onClick: () => {
          if (grp.sid) onSelectStudent?.(grp.sid);
          onOpenWeeklyPlanner();
        },
      });
    });

    claims.slice(0, 8).forEach((c) => {
      const ts = c.updated_at || c.requested_at || '';
      items.push({
        id: `claim:${c.id}`,
        kind: 'claim',
        title: `${c.student_name} · Ödül Talebi (${c.status})`,
        subtitle: `${c.reward_title} (${c.xp_locked} XP)`,
        timestamp: ts,
        timeText: formatTime(ts),
        onClick: onOpenRewardClaims,
      });
    });

    return items
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
      .slice(0, 14);
  }, [
    threadSummaries,
    messages,
    mergedProofs,
    mergedLogs,
    mergedExams,
    mergedTasks,
    claims,
    studentById,
    onOpenMessaging,
    onOpenStudyReview,
    onOpenExamAnalytics,
    onAssignTaskToStudent,
    onOpenRewardClaims,
    onSelectStudent,
    onOpenWeeklyPlanner,
  ]);

  // G. Real Achievement & Motivation Rankings
  const motivationMetrics = useMemo(() => {
    const mostConsistent = [...studentRows]
      .filter((r) => r.weeklyMinutes > 0 || (r.student.streak_days ?? 0) > 0)
      .sort(
        (a, b) =>
          b.weeklyMinutes + (b.student.streak_days ?? 0) * 30 -
          (a.weeklyMinutes + (a.student.streak_days ?? 0) * 30)
      )
      .slice(0, 3);

    const topImprovers = [...studentRows]
      .filter((r) => r.netDelta !== null && r.netDelta > 0)
      .sort((a, b) => (b.netDelta ?? 0) - (a.netDelta ?? 0))
      .slice(0, 3);

    const topXpStreaks = [...studentRows]
      .filter((r) => (r.student.xp ?? 0) > 0 || (r.student.streak_days ?? 0) > 0)
      .sort((a, b) => (b.student.xp ?? 0) - (a.student.xp ?? 0))
      .slice(0, 3);

    return { mostConsistent, topImprovers, topXpStreaks };
  }, [studentRows]);

  const dailyGoalPct = Math.min(
    100,
    Math.round((portfolioStats.todayCoachProgress / Math.max(1, dailyGoalTarget)) * 100)
  );
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (dailyGoalPct / 100) * ringCircumference;

  const containerMotion = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.25 },
      };

  const handleAddTodo = () => {
    const trimmed = newTodoText.trim();
    if (!trimmed) return;
    setCoachTodos((prev) => [
      {
        id: `todo-${Date.now()}`,
        text: trimmed,
        done: false,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setNewTodoText('');
  };

  const handleAddNote = () => {
    const trimmed = newNoteText.trim();
    if (!trimmed) return;
    setCoachNotes((prev) => [
      {
        id: `note-${Date.now()}`,
        studentName: newNoteStudent.trim() || undefined,
        text: trimmed,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setNewNoteText('');
    setNewNoteStudent('');
  };

  return (
    <div className="space-y-6">
      {/* A. KARŞILAMA VE GÜNLÜK ÖZET */}
      <motion.section
        {...containerMotion}
        aria-label="Karşılama ve Günlük Akademik Özet"
        className="rounded-3xl border border-[#E2E8F0] bg-gradient-to-br from-[#F0FDFA] via-[#FFFFFF] to-[#EFF6FF] p-5 sm:p-6"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <UserAvatar
              src={coachProfile.avatar_url}
              name={coachProfile.full_name}
              size="xl"
              ringClassName="border-2 border-[#0F766E]/30 shadow-xs"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="text-xs font-semibold text-[#0F766E] capitalize">
                {todayFormatted}
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight text-balance">
                {getTurkishGreeting()}, {coachProfile.full_name}
              </h2>
              <p className="text-xs text-[#475569] leading-relaxed tabular-nums">
                Bugün{' '}
                <strong className="text-[#0F172A]">{portfolioStats.activeStudents}</strong> aktif
                öğrenci,{' '}
                <strong className="text-[#2563EB]">{portfolioStats.todayDueTasksCount}</strong>{' '}
                planlı günlük görev,{' '}
                <strong className="text-[#D97706]">{portfolioStats.pendingProofsCount}</strong>{' '}
                bekleyen kanıt ve{' '}
                <strong className="text-[#E11D48]">{portfolioStats.helpRequestsCount}</strong>{' '}
                yardım talebi bulunuyor.
              </p>
              <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                <span className="font-semibold text-[#0F172A]">
                  {coachProfile.title || 'Akademik Koç'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#0F766E]">{currentPlanName}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Portföy:{' '}
                  <strong className="text-[#0F172A]">
                    {portfolioStats.totalStudents}
                    {maxStudentCapacity ? ` / ${maxStudentCapacity}` : ''}
                  </strong>
                </span>
              </div>
              <div className="pt-1.5 flex flex-wrap items-center gap-2">
                {onOpenAiStudio && (
                  <button
                    type="button"
                    onClick={onOpenAiStudio}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>AI Koç Stüdyosu</span>
                  </button>
                )}
                {onOpenDailyQuestion && (
                  <button
                    type="button"
                    onClick={onOpenDailyQuestion}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FFFBEB] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 transition tabular-nums"
                  >
                    <Award className="w-3.5 h-3.5 text-[#D97706]" />
                    <span>Günün Sorusu ({dailyQuestionsCount})</span>
                  </button>
                )}
                {onOpenCoachProfile && (
                  <button
                    type="button"
                    onClick={onOpenCoachProfile}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 transition"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Profil & Ayarlar</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Personal Daily Coaching Target & Progress Ring */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 flex items-center gap-4 shrink-0 sm:min-w-[300px]">
            <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="6"
                />
                <motion.circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke="#0F766E"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  initial={
                    prefersReducedMotion ? false : { strokeDashoffset: ringCircumference }
                  }
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.65, ease: 'easeOut' }}
                />
              </svg>
              <span className="absolute text-xs font-extrabold text-[#0F172A] tabular-nums">
                %{dailyGoalPct}
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                  Günlük Koçluk Hedefi
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setGoalInput(String(dailyGoalTarget));
                    setEditingGoal((v) => !v);
                  }}
                  aria-label="Günlük koçluk hedefini düzenle"
                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              {editingGoal ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    className="w-16 px-2 py-1 rounded-lg border border-[#CBD5E1] text-xs font-bold text-[#0F172A] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={saveDailyGoal}
                    className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-[11px] font-semibold"
                  >
                    Kaydet
                  </button>
                </div>
              ) : (
                <div className="text-sm font-bold text-[#0F172A] tabular-nums">
                  {portfolioStats.todayCoachProgress} / {dailyGoalTarget} inceleme & aksiyon
                </div>
              )}
              <p className="text-[11px] text-[#64748B] leading-snug">
                Bugün yapılan kanıt incelemeleri, geri bildirimler ve görüşmeler.
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* B. AKADEMİK DURUM KARTLARI (8 Kart) + Hızlı İşlemler */}
      <section aria-label="Akademik Durum Kartları" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
            B. Akademik Durum Kartları
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: 'Öğrenci Listesi', icon: <Users className="w-3.5 h-3.5 text-[#0F766E]" />, onClick: onOpenStudentsList },
              { label: 'Görev Ata', icon: <Plus className="w-3.5 h-3.5 text-[#2563EB]" />, onClick: () => onAssignTaskToStudent() },
              { label: 'Kanıtları İncele', icon: <ClipboardCheck className="w-3.5 h-3.5 text-[#D97706]" />, onClick: () => onOpenStudyReview('pending_proofs') },
              { label: 'Deneme Ekle', icon: <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />, onClick: () => onOpenExamAnalytics() },
              { label: 'Haftalık Program', icon: <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />, onClick: onOpenWeeklyPlanner },
              { label: 'Mesajlaşma', icon: <MessageSquare className="w-3.5 h-3.5 text-[#0F766E]" />, onClick: onOpenMessaging },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={q.onClick}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#0F766E]/50 text-[11px] font-semibold text-[#0F172A] inline-flex items-center gap-1.5 transition"
              >
                {q.icon}
                <span>{q.label}</span>
              </button>
            ))}
            {onAddBatchTasks && (
              <button
                type="button"
                onClick={() => {
                  setQuestTargetStudentId(selectedStudentId || coachStudents[0]?.id || '');
                  setShowQuestModal(true);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[11px] font-bold text-[#B45309] inline-flex items-center gap-1.5 transition"
              >
                <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
                <span>Boss Görev / Haftalık Etkinlik Başlat</span>
              </button>
            )}
          </div>
        </div>

        {questFeedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              questFeedback.type === 'success'
                ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
            }`}
          >
            <span>{questFeedback.text}</span>
            <button type="button" onClick={() => setQuestFeedback(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loadingSummaries && coachStudents.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 rounded-2xl border border-[#E2E8F0] bg-white p-4 flex flex-col justify-between"
              >
                <div className="h-3 w-24 rounded bg-[#E2E8F0]" />
                <div className="h-6 w-14 rounded bg-[#E2E8F0]" />
                <div className="h-2.5 w-28 rounded bg-[#F1F5F9]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              {
                label: 'Toplam Yetkili Öğrenci',
                value: portfolioStats.totalStudents,
                tone: 'text-[#0F172A]',
                sub: maxStudentCapacity ? `Paket kapasitesi: ${maxStudentCapacity}` : 'Yetkili portföy',
                onClick: onOpenStudentsList,
              },
              {
                label: 'Aktif Öğrenci',
                value: portfolioStats.activeStudents,
                tone: 'text-[#0F766E]',
                sub: 'Çalışma / görev akışı aktif',
                onClick: () => setPortfolioFilter('all'),
              },
              {
                label: 'Takip Gerektiren',
                value: portfolioStats.followupStudents,
                tone: 'text-[#D97706]',
                sub: 'Gecikme, risk veya inceleme',
                onClick: () => setPortfolioFilter('followup'),
              },
              {
                label: 'Bekleyen Kanıt',
                value: portfolioStats.pendingProofsCount,
                tone: 'text-[#2563EB]',
                sub: 'Onay bekleyen dosya / görev',
                onClick: () => onOpenStudyReview('pending_proofs'),
              },
              {
                label: 'Revizyon Bekleyen',
                value: portfolioStats.revisionCount,
                tone: 'text-[#E11D48]',
                sub: 'Düzenleme istenen kayıtlar',
                onClick: () => onOpenStudyReview('revision'),
              },
              {
                label: 'Yardım İsteği',
                value: portfolioStats.helpRequestsCount,
                tone: 'text-[#7C3AED]',
                sub: 'Destek isteyen öğrenciler',
                onClick: () => onOpenStudyReview('help_requests'),
              },
              {
                label: 'Son 7 Gün Çalışma',
                value: portfolioStats.weeklyStudyMinutes,
                suffix: ' dk',
                tone: 'text-[#0F766E]',
                sub: formatDurationCompact(portfolioStats.weeklyStudyMinutes),
                onClick: () => onOpenStudyReview('all_logs'),
              },
              {
                label: 'Yaklaşan Deneme & Görüşme',
                value: portfolioStats.upcomingEventsCount,
                tone: 'text-[#2563EB]',
                sub: `${portfolioStats.upcomingMockTasksCount} deneme · ${portfolioStats.upcomingMeetingsCount} görüşme (7g)`,
                onClick: onOpenMeetings,
              },
            ].map((card, idx) => (
              <motion.button
                key={card.label}
                type="button"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: prefersReducedMotion ? 0 : idx * 0.025 }}
                onClick={card.onClick}
                className="text-left bg-white hover:border-[#0F766E]/60 rounded-2xl border border-[#E2E8F0] p-4 transition flex flex-col justify-between min-h-[104px]"
              >
                <div className="text-[11px] font-semibold text-[#64748B]">{card.label}</div>
                <div className={`text-2xl font-extrabold mt-1 ${card.tone}`}>
                  <AnimatedNumber value={card.value} suffix={card.suffix || ''} />
                </div>
                <div className="text-[11px] text-[#64748B] mt-1.5 truncate">{card.sub}</div>
              </motion.button>
            ))}
          </div>
        )}
      </section>

      {/* C. BUGÜNÜN ÖNCELİKLERİ (Otomatik Sıralı Müdahale Önerileri + İşlem Kuyrukları) */}
      <section aria-label="Bugünün Öncelikleri" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              C. Bugünün Öncelikleri
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Gerçek verilere göre müdahale gerektiren öğrenciler önem sırasıyla listelenir.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
            <button
              type="button"
              onClick={() => onOpenStudyReview('pending_proofs')}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#2563EB] text-[#0F172A] font-semibold transition"
            >
              Kanıtlar: <strong className="text-[#2563EB]">{portfolioStats.pendingProofsCount}</strong>
            </button>
            <button
              type="button"
              onClick={() => onOpenStudyReview('help_requests')}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#7C3AED] text-[#0F172A] font-semibold transition"
            >
              Yardım: <strong className="text-[#7C3AED]">{portfolioStats.helpRequestsCount}</strong>
            </button>
            <button
              type="button"
              onClick={() => onOpenMessaging()}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#0F766E] text-[#0F172A] font-semibold transition"
            >
              Okunmamış Mesaj: <strong className="text-[#0F766E]">{portfolioStats.unreadMessagesCount}</strong>
            </button>
            <button
              type="button"
              onClick={onOpenRewardClaims}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#D97706] text-[#0F172A] font-semibold transition"
            >
              Ödül Talebi: <strong className="text-[#D97706]">{portfolioStats.pendingClaimsCount}</strong>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">
          {priorityStudentQueue.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B] flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5 text-[#0F766E]" />
              <span className="font-semibold text-[#0F172A]">
                Bugün için acil müdahale bekleyen öğrenci kaydı bulunmuyor.
              </span>
              <span>Tüm aktif öğrenciler düzenli çalışma akışında görünüyor.</span>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {priorityStudentQueue.map((row, index) => (
                <div
                  key={row.sid || row.student.full_name}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] transition"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#F1F5F9] text-[11px] font-bold text-[#475569] flex items-center justify-center shrink-0 tabular-nums">
                      {index + 1}
                    </span>
                    <UserAvatar
                      src={row.student.avatar_url}
                      name={row.student.full_name || 'Öğrenci'}
                      size="sm"
                      ringClassName="border border-[#E2E8F0]"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {row.student.full_name || 'Öğrenci'}
                        </span>
                        <span className="text-[11px] text-[#64748B]">{row.examLabel}</span>
                        <span className="text-[11px] text-[#94A3B8]" aria-hidden="true">·</span>
                        <span
                          className={`text-[11px] font-semibold ${
                            row.interventionStatus === 'Müdahale Gerekli'
                              ? 'text-[#E11D48]'
                              : 'text-[#D97706]'
                          }`}
                        >
                          {row.interventionStatus}
                        </span>
                      </div>
                      <div className="text-xs text-[#475569] mt-0.5">
                        {row.interventionReasons.join(' · ')}
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                        Son aktivite: {formatShortDate(row.lastActivityDate)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {row.targetActionTab && (
                      <button
                        type="button"
                        onClick={() => {
                          if (row.sid) onSelectStudent?.(row.sid);
                          onOpenStudyReview(row.targetActionTab);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:border-[#2563EB] text-xs font-semibold text-[#2563EB] transition"
                      >
                        İncele
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (row.sid) onSelectStudent?.(row.sid);
                        onOpenStudent360(row.sid);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1 transition"
                    >
                      <span>360° Dosya</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAssignTaskToStudent(row.sid)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold transition"
                    >
                      Görev Ata
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* D. ÖĞRENCİ GELİŞİM TABLOSU */}
      <section aria-label="Öğrenci Gelişim Tablosu" className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              D. Öğrenci Gelişim Tablosu ({filteredAndSortedStudentRows.length} / {studentRows.length})
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Tüm yetkili öğrencilerin son deneme neti, net değişimi, haftalık çalışma süresi ve müdahale durumu.
            </p>
          </div>
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Öğrenci adı, sınav veya hedef ara..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Tümü' },
              { id: 'LGS', label: 'LGS' },
              { id: 'YKS', label: 'YKS' },
              { id: 'KPSS', label: 'KPSS' },
              { id: 'sayisal', label: 'Sayısal' },
              { id: 'esit_agirlik', label: 'Eşit Ağırlık' },
              { id: 'sozel', label: 'Sözel' },
              { id: 'dil', label: 'Dil' },
              { id: 'followup', label: 'Takip Gerektiren' },
            ] as Array<{ id: PortfolioCardFilter; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPortfolioFilter(opt.id)}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-semibold border transition ${
                portfolioFilter === opt.id
                  ? 'bg-[#0F766E] border-[#0F766E] text-white'
                  : 'bg-white border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {filteredAndSortedStudentRows.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-[#E2E8F0] p-8 text-center text-xs text-[#64748B]">
            {studentRows.length === 0
              ? 'Henüz hesabınıza bağlı bir öğrenci bulunmuyor. Öğrencilerim (360°) bölümünden davet kodu paylaşabilirsiniz.'
              : 'Arama veya filtre kriterine uyan öğrenci bulunamadı.'}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold text-[#475569]">
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>Öğrenci</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">Sınav / Alan</th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('lastExamNet')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>Son Net</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('netDelta')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>Değişim</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('weeklyMinutes')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>Haftalık Süre</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('completionRate')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>Görev %</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('xp')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>XP / Lig</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-3">Son Aktivite</th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('interventionScore')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        <span>Durum</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">Hızlı İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-xs tabular-nums">
                  {filteredAndSortedStudentRows.map((row) => {
                    const s = row.student;
                    const isSelected = row.sid && row.sid === selectedStudentId;
                    return (
                      <tr
                        key={row.sid || s.full_name}
                        className={`hover:bg-[#F8FAFC] transition ${
                          isSelected ? 'bg-[#F0FDFA]/40' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <UserAvatar
                              src={s.avatar_url}
                              name={s.full_name || 'Öğrenci'}
                              size="sm"
                              ringClassName="border border-[#E2E8F0]"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-[#0F172A] truncate">
                                {s.full_name || 'Öğrenci'}
                              </div>
                              {s.target_university && (
                                <div className="text-[11px] text-[#64748B] truncate max-w-[180px]">
                                  {s.target_university}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#475569] font-medium whitespace-nowrap">
                          {row.examLabel}
                        </td>
                        <td className="py-3 px-3 font-bold text-[#0F172A] whitespace-nowrap">
                          {row.lastExamNet !== null ? `${row.lastExamNet} Net` : '—'}
                        </td>
                        <td className="py-3 px-3 font-semibold whitespace-nowrap">
                          {row.netDelta === null ? (
                            <span className="text-[#94A3B8]">—</span>
                          ) : (
                            <span
                              className={
                                row.netDelta >= 0 ? 'text-[#0F766E]' : 'text-[#E11D48]'
                              }
                            >
                              {row.netDelta >= 0 ? `+${row.netDelta}` : row.netDelta}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[#0F172A] font-medium whitespace-nowrap">
                          {formatDurationCompact(row.weeklyMinutes)}
                        </td>
                        <td className="py-3 px-3 min-w-[115px]">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#0F766E]"
                                style={{ width: `${row.completionRate}%` }}
                              />
                            </div>
                            <span className="font-semibold text-[#0F172A] text-[11px]">
                              %{row.completionRate}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-bold text-[#D97706]">
                            {(s.xp ?? 0).toLocaleString('tr-TR')} XP
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {s.league || 'Gümüş'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#64748B] whitespace-nowrap">
                          {formatShortDate(row.lastActivityDate)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-bold ${
                              row.interventionStatus === 'Müdahale Gerekli'
                                ? 'text-[#E11D48]'
                                : row.interventionStatus === 'Yakın Takip'
                                ? 'text-[#D97706]'
                                : row.interventionStatus === 'Düzenli'
                                ? 'text-[#0F766E]'
                                : 'text-[#2563EB]'
                            }`}
                          >
                            {row.interventionStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (row.sid) onSelectStudent?.(row.sid);
                                onOpenStudent360(row.sid);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#0F172A] transition"
                            >
                              360° Dosya
                            </button>
                            <button
                              type="button"
                              onClick={() => onAssignTaskToStudent(row.sid)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D5E58] text-white text-[11px] font-semibold transition"
                            >
                              Görev Ata
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Conversion (< md) */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filteredAndSortedStudentRows.map((row) => {
                const s = row.student;
                return (
                  <div
                    key={row.sid || s.full_name}
                    className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={s.avatar_url}
                          name={s.full_name || 'Öğrenci'}
                          size="md"
                          ringClassName="border border-[#E2E8F0]"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0F172A] truncate">
                            {s.full_name || 'Öğrenci'}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {row.examLabel} · {s.league || 'Gümüş'} Lig
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          row.interventionStatus === 'Müdahale Gerekli'
                            ? 'text-[#E11D48]'
                            : row.interventionStatus === 'Yakın Takip'
                            ? 'text-[#D97706]'
                            : 'text-[#0F766E]'
                        }`}
                      >
                        {row.interventionStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F1F5F9] text-xs tabular-nums">
                      <div>
                        <div className="text-[10px] text-[#64748B]">Son Net / Δ</div>
                        <div className="font-bold text-[#0F172A]">
                          {row.lastExamNet !== null ? `${row.lastExamNet}` : '—'}{' '}
                          {row.netDelta !== null && (
                            <span
                              className={
                                row.netDelta >= 0 ? 'text-[#0F766E]' : 'text-[#E11D48]'
                              }
                            >
                              ({row.netDelta >= 0 ? `+${row.netDelta}` : row.netDelta})
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#64748B]">Bu Hafta</div>
                        <div className="font-bold text-[#0F172A]">
                          {formatDurationCompact(row.weeklyMinutes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#64748B]">Görev / XP</div>
                        <div className="font-bold text-[#D97706]">
                          %{row.completionRate} · {(s.xp ?? 0).toLocaleString('tr-TR')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (row.sid) onSelectStudent?.(row.sid);
                          onOpenStudent360(row.sid);
                        }}
                        className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#0F172A]"
                      >
                        360° Dosya
                      </button>
                      <button
                        type="button"
                        onClick={() => onAssignTaskToStudent(row.sid)}
                        className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                      >
                        Görev Ata
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* E. AKADEMİK GELİŞİM GRAFİKLERİ */}
      <section aria-label="Akademik Gelişim Grafikleri" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
            E. Akademik Gelişim Grafikleri
          </h3>
          <span className="text-[11px] text-[#64748B]">
            Portföy geneli gerçek çalışma, deneme ve branş metrikleri
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Chart 1: Weekly Study Trend */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#0F766E]" />
                <span>Haftalık Çalışma Süresi (Son 7 Gün)</span>
              </div>
              <span className="text-[11px] text-[#64748B] tabular-nums">dk / gün</span>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={weeklyStudyTrendData}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="coachStudyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0F766E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0F766E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val: any) => [`${val} dk`, 'Çalışma Süresi']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '12px',
                      borderColor: '#E2E8F0',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="minutes"
                    stroke="#0F766E"
                    strokeWidth={2.5}
                    fill="url(#coachStudyGrad)"
                    isAnimationActive={!prefersReducedMotion}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Exam Net Changes */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#2563EB]" />
                <span>Deneme Netleri & Hedef Karşılaştırması</span>
              </div>
              <span className="text-[11px] text-[#64748B]">Son {examNetChartData.length} deneme</span>
            </div>
            {examNetChartData.length === 0 ? (
              <div className="h-52 flex flex-col items-center justify-center text-xs text-[#64748B] gap-1.5">
                <span>Henüz portföyde kayıtlı deneme sonucu bulunmuyor.</span>
                <button
                  type="button"
                  onClick={() => onOpenExamAnalytics()}
                  className="text-[#2563EB] font-semibold hover:underline"
                >
                  Deneme Analizi ekranından ilk sonucu ekle →
                </button>
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={examNetChartData}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '12px',
                        borderColor: '#E2E8F0',
                      }}
                    />
                    <Bar
                      dataKey="net"
                      name="Gerçek Net"
                      fill="#2563EB"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!prefersReducedMotion}
                    />
                    <Bar
                      dataKey="target"
                      name="Hedef Net"
                      fill="#CBD5E1"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!prefersReducedMotion}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Chart 3: Subject Performance Breakdown */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-[#7C3AED]" />
                <span>Ders Bazlı Ortalama Net Gelişimi</span>
              </div>
              <span className="text-[11px] text-[#64748B]">Branş kırılımı ort.</span>
            </div>
            {subjectPerformanceData.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[#64748B] text-center px-4">
                Branş bazlı doğru/yanlış dağılımı içeren deneme sonucu eklendiğinde ders performansı burada görünür.
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={subjectPerformanceData}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="subject" tick={{ fontSize: 10, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        name === 'ortNet' ? `${val} Net` : `%${val}`,
                        name === 'ortNet' ? 'Ort. Net' : 'Doğruluk',
                      ]}
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '12px',
                        borderColor: '#E2E8F0',
                      }}
                    />
                    <Bar
                      dataKey="ortNet"
                      fill="#7C3AED"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!prefersReducedMotion}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Chart 4 & 5 Combined Split: Task Completion + Distribution */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[#0F766E]" />
                <span>Görev Tamamlama & Öğrenci Dağılımı</span>
              </div>
              <span className="text-[11px] text-[#64748B] tabular-nums">
                {studentRows.length} öğrenci
              </span>
            </div>
            {taskCompletionChartData.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[#64748B]">
                Henüz öğrenci kaydı bulunmuyor.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-auto sm:h-52">
                <div className="h-44 sm:h-full w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={taskCompletionChartData}
                      margin={{ top: 8, right: 6, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748B' }} />
                      <Tooltip
                        formatter={(val: any) => [`%${val}`, 'Görev Tamamlama']}
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '12px',
                          borderColor: '#E2E8F0',
                        }}
                      />
                      <Bar
                        dataKey="oran"
                        fill="#0F766E"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!prefersReducedMotion}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-44 sm:h-full w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={progressDistributionData}
                      layout="vertical"
                      margin={{ top: 8, right: 12, left: 10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={98}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val: any) => [`${val} öğrenci`, 'Sayı']}
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '12px',
                          borderColor: '#E2E8F0',
                        }}
                      />
                      <Bar
                        dataKey="count"
                        radius={[0, 6, 6, 0]}
                        isAnimationActive={!prefersReducedMotion}
                      >
                        {progressDistributionData.map((entry) => (
                          <Cell key={entry.label} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* F. CANLI AKADEMİK AKTİVİTE + G. BAŞARI & MOTİVASYON + KOÇ KİŞİSEL ÇALIŞMA ALANI */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* F. Canlı Akademik Aktivite */}
        <section
          aria-label="Canlı Akademik Aktivite"
          className="xl:col-span-6 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              F. Canlı Akademik Aktivite
            </h3>
            <span className="text-[11px] text-[#64748B]">
              Gerçek zamanlı öğrenci ve program hareketleri
            </span>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
            {recentActivities.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                Portföyünüzde henüz görüntülenecek gerçek aktivite bulunmuyor.
              </div>
            ) : (
              recentActivities.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={act.onClick}
                  className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center shrink-0">
                      {act.kind === 'message' ? (
                        <MessageSquare className="w-4 h-4 text-[#0F766E]" />
                      ) : act.kind === 'proof' ? (
                        <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                      ) : act.kind === 'study_log' ? (
                        <Clock className="w-4 h-4 text-[#0F766E]" />
                      ) : act.kind === 'exam' ? (
                        <FileSpreadsheet className="w-4 h-4 text-[#7C3AED]" />
                      ) : act.kind === 'program' ? (
                        <Calendar className="w-4 h-4 text-[#2563EB]" />
                      ) : act.kind === 'help' ? (
                        <HelpCircle className="w-4 h-4 text-[#E11D48]" />
                      ) : act.kind === 'claim' ? (
                        <Gift className="w-4 h-4 text-[#D97706]" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#0F766E]" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0F172A] truncate">{act.title}</div>
                      <div className="text-[11px] text-[#64748B] truncate">{act.subtitle}</div>
                    </div>
                  </div>
                  <span className="text-[11px] text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
                    {act.timeText}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        {/* G. Başarı & Motivasyon + Koçun Kişisel Akademik Yönetimi */}
        <div className="xl:col-span-6 space-y-5">
          {/* G1. Başarı ve Motivasyon Alanı */}
          <section aria-label="Başarı ve Motivasyon" className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                G. Başarı & Motivasyon Alanı
              </h3>
              {onOpenLeagues && (
                <button
                  type="button"
                  onClick={onOpenLeagues}
                  className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                >
                  Ligler & Sıralamalar →
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Haftanın En İstikrarlıları */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Flame className="w-4 h-4 text-[#D97706]" />
                  <span>En İstikrarlılar</span>
                </div>
                {motivationMetrics.mostConsistent.length === 0 ? (
                  <p className="text-[11px] text-[#64748B]">Henüz haftalık çalışma verisi yok.</p>
                ) : (
                  <div className="space-y-2">
                    {motivationMetrics.mostConsistent.map((r, i) => (
                      <button
                        key={r.sid || i}
                        type="button"
                        onClick={() => onOpenStudent360(r.sid)}
                        className="w-full text-left flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAFC] p-1 rounded-lg transition"
                      >
                        <span className="font-semibold text-[#0F172A] truncate">
                          {i + 1}. {r.student.full_name}
                        </span>
                        <span className="text-[11px] font-bold text-[#0F766E] tabular-nums shrink-0">
                          {formatDurationCompact(r.weeklyMinutes)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* En Fazla Net Gelişimi */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <TrendingUp className="w-4 h-4 text-[#2563EB]" />
                  <span>En Çok Gelişenler</span>
                </div>
                {motivationMetrics.topImprovers.length === 0 ? (
                  <p className="text-[11px] text-[#64748B]">
                    Net değişimi için en az 2 deneme kaydı gerekir.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {motivationMetrics.topImprovers.map((r, i) => (
                      <button
                        key={r.sid || i}
                        type="button"
                        onClick={() => onOpenExamAnalytics(r.sid)}
                        className="w-full text-left flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAFC] p-1 rounded-lg transition"
                      >
                        <span className="font-semibold text-[#0F172A] truncate">
                          {i + 1}. {r.student.full_name}
                        </span>
                        <span className="text-[11px] font-bold text-[#2563EB] tabular-nums shrink-0">
                          +{r.netDelta} Net
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Çalışma Serileri & Lig */}
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Trophy className="w-4 h-4 text-[#7C3AED]" />
                  <span>Seri & Lig Liderleri</span>
                </div>
                {motivationMetrics.topXpStreaks.length === 0 ? (
                  <p className="text-[11px] text-[#64748B]">Henüz XP / seri verisi yok.</p>
                ) : (
                  <div className="space-y-2">
                    {motivationMetrics.topXpStreaks.map((r, i) => (
                      <button
                        key={r.sid || i}
                        type="button"
                        onClick={() => onOpenStudent360(r.sid)}
                        className="w-full text-left flex items-center justify-between gap-2 text-xs hover:bg-[#F8FAFC] p-1 rounded-lg transition"
                      >
                        <span className="font-semibold text-[#0F172A] truncate">
                          {r.student.full_name}
                        </span>
                        <span className="text-[11px] font-bold text-[#D97706] tabular-nums shrink-0">
                          {r.student.streak_days ?? 0}g · {(r.student.xp ?? 0).toLocaleString('tr-TR')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* G2. Koçun Kişisel Akademik Çalışma Alanı */}
          <section aria-label="Koç Kişisel Çalışma Alanı" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569] flex items-center gap-1.5">
                <NotebookPen className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>Koç Kişisel Çalışma Alanı</span>
              </h3>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'todos', label: 'Yapılacaklar' },
                    { id: 'notes', label: 'Takip Notları' },
                    { id: 'programs', label: 'Program Takibi' },
                    { id: 'risk', label: 'Risk Listesi' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setWorkspaceTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      workspaceTab === t.id
                        ? 'bg-[#0F766E] border-[#0F766E] text-white'
                        : 'bg-white border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              {workspaceTab === 'todos' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newTodoText}
                      onChange={(e) => setNewTodoText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddTodo();
                      }}
                      placeholder="Bugün yapılacak koçluk görevi ekle..."
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                    />
                    <button
                      type="button"
                      onClick={handleAddTodo}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold shrink-0"
                    >
                      Ekle
                    </button>
                  </div>
                  {coachTodos.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-2 text-center">
                      Kişisel yapılacaklar listeniz boş. Görüşme veya program hatırlatıcıları ekleyebilirsiniz.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] max-h-52 overflow-y-auto">
                      {coachTodos.map((todo) => (
                        <div key={todo.id} className="py-2 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCoachTodos((prev) =>
                                prev.map((it) =>
                                  it.id === todo.id ? { ...it, done: !it.done } : it
                                )
                              )
                            }
                            className="flex items-center gap-2 text-left min-w-0 flex-1"
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                todo.done
                                  ? 'bg-[#0F766E] border-[#0F766E] text-white'
                                  : 'border-[#CBD5E1] bg-white'
                              }`}
                            >
                              {todo.done && <Check className="w-3 h-3" />}
                            </span>
                            <span
                              className={`text-xs truncate ${
                                todo.done ? 'line-through text-[#94A3B8]' : 'text-[#0F172A] font-medium'
                              }`}
                            >
                              {todo.text}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCoachTodos((prev) => prev.filter((it) => it.id !== todo.id))
                            }
                            aria-label="Görevi sil"
                            className="p-1 text-[#94A3B8] hover:text-[#E11D48] transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {workspaceTab === 'notes' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={newNoteStudent}
                      onChange={(e) => setNewNoteStudent(e.target.value)}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] text-xs text-[#0F172A] bg-white"
                    >
                      <option value="">Genel Ajanda Notu</option>
                      {coachStudents.map((cs) => (
                        <option key={cs.id || cs.full_name} value={cs.full_name || ''}>
                          {cs.full_name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddNote();
                      }}
                      placeholder="Takip notu veya ajanda maddesi..."
                      className="sm:col-span-2 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleAddNote}
                      className="px-3 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold"
                    >
                      Notu Kaydet
                    </button>
                  </div>
                  {coachNotes.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-2 text-center">
                      Henüz kişisel takip notu eklenmedi.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] max-h-48 overflow-y-auto">
                      {coachNotes.map((n) => (
                        <div key={n.id} className="py-2 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#0F766E] flex items-center gap-1.5">
                              <span>{n.studentName || 'Genel Ajanda'}</span>
                              <span className="text-[#94A3B8]">·</span>
                              <span className="text-[#64748B] font-normal tabular-nums">
                                {formatShortDate(n.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-[#0F172A] mt-0.5">{n.text}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setCoachNotes((prev) => prev.filter((it) => it.id !== n.id))
                            }
                            aria-label="Notu sil"
                            className="p-1 text-[#94A3B8] hover:text-[#E11D48] shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {workspaceTab === 'programs' && (
                <div className="space-y-2 max-h-56 overflow-y-auto divide-y divide-[#F1F5F9]">
                  {studentRows.length === 0 ? (
                    <p className="text-xs text-[#64748B] text-center py-3">Öğrenci bulunmuyor.</p>
                  ) : (
                    studentRows.map((r) => (
                      <div
                        key={r.sid || r.student.full_name}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0F172A] truncate">
                            {r.student.full_name}
                          </div>
                          <div className="text-[11px] text-[#64748B] tabular-nums">
                            {r.publishedProgramCount > 0
                              ? `Yayında: ${r.publishedProgramCount} blok`
                              : 'Yayında haftalık program yok'}
                            {r.draftProgramCount > 0 ? ` · Taslak: ${r.draftProgramCount}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (r.sid) onSelectStudent?.(r.sid);
                            onOpenAiStudio ? onOpenAiStudio() : onOpenWeeklyPlanner();
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] hover:border-[#0F766E] text-[11px] font-semibold text-[#0F766E] shrink-0"
                        >
                          {r.publishedProgramCount > 0 ? 'Düzenle' : 'Program Oluştur'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {workspaceTab === 'risk' && (
                <div className="space-y-2 max-h-56 overflow-y-auto divide-y divide-[#F1F5F9]">
                  {studentRows.filter((r) => r.needsFollowup).length === 0 ? (
                    <p className="text-xs text-[#64748B] text-center py-3">
                      Risk listesinde öğrenci bulunmuyor.
                    </p>
                  ) : (
                    studentRows
                      .filter((r) => r.needsFollowup)
                      .sort((a, b) => b.interventionScore - a.interventionScore)
                      .map((r) => (
                        <div
                          key={r.sid || r.student.full_name}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#0F172A] truncate">
                              {r.student.full_name}{' '}
                              <span className="text-[#E11D48] font-semibold">
                                ({r.interventionStatus})
                              </span>
                            </div>
                            <div className="text-[11px] text-[#64748B] truncate">
                              {r.interventionReasons.join(' · ') || 'Takip gerekiyor'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenStudent360(r.sid)}
                            className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] text-[11px] font-semibold text-[#0F172A] shrink-0"
                          >
                            360° Dosya
                          </button>
                        </div>
                      ))
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Boss Görev / Haftalık Etkinlik Modal */}
      {showQuestModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !submittingQuest && setShowQuestModal(false)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E2E8F0] max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] flex items-center justify-center">
                  <Trophy className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-[#0F172A]">
                    Boss Görev / Haftalık Etkinlik Başlat
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Seçili öğrenciye veya tüm yetkili portföye XP ödüllü özel görev yayınlayın.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submittingQuest && setShowQuestModal(false)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setQuestKind('boss')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  questKind === 'boss'
                    ? 'bg-[#FFFBEB] border-[#D97706] text-[#92400E]'
                    : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
                }`}
              >
                <div className="font-bold">Boss Görevi</div>
                <div className="text-[10px] opacity-80">Yüksek odak / deneme meydan okuması</div>
              </button>
              <button
                type="button"
                onClick={() => setQuestKind('weekly_event')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  questKind === 'weekly_event'
                    ? 'bg-[#F0FDFA] border-[#0F766E] text-[#115E59]'
                    : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
                }`}
              >
                <div className="font-bold">Haftalık Etkinlik</div>
                <div className="text-[10px] opacity-80">Toplu hafta sonu / seri etkinliği</div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-[#475569]">Hedef Kitle</span>
                <select
                  value={questTargetMode}
                  onChange={(e) => setQuestTargetMode(e.target.value as 'all' | 'single')}
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#0F172A]"
                >
                  <option value="all">
                    Tüm Yetkili Öğrenciler ({coachStudents.filter((s) => s.id).length})
                  </option>
                  <option value="single">Tek Öğrenci Seç</option>
                </select>
              </label>

              {questTargetMode === 'single' ? (
                <label className="space-y-1">
                  <span className="font-semibold text-[#475569]">Öğrenci</span>
                  <select
                    value={questTargetStudentId}
                    onChange={(e) => setQuestTargetStudentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#0F172A]"
                  >
                    {coachStudents
                      .filter((s) => Boolean(s.id))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} ({s.exam_type || 'YKS'})
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label className="space-y-1">
                  <span className="font-semibold text-[#475569]">Ders / Alan</span>
                  <input
                    type="text"
                    value={questSubject}
                    onChange={(e) => setQuestSubject(e.target.value)}
                    placeholder="Örn: Genel / Matematik"
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
                  />
                </label>
              )}
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[#475569]">Görev / Etkinlik Başlığı *</span>
              <input
                type="text"
                value={questTitle}
                onChange={(e) => setQuestTitle(e.target.value)}
                placeholder={
                  questKind === 'boss'
                    ? 'Örn: Hafta Sonu Full Deneme & Yanlış Defteri Boss Mücadelesi'
                    : 'Örn: 5 Gün Kesintisiz Paragraf + Problem Etkinliği'
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#0F172A]"
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
              <label className="space-y-1">
                <span className="font-semibold text-[#475569]">Son Tarih</span>
                <input
                  type="date"
                  value={questDueDate}
                  onChange={(e) => setQuestDueDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#475569]">Süre (dk)</span>
                <input
                  type="number"
                  min={15}
                  max={360}
                  value={questDurationMinutes}
                  onChange={(e) => setQuestDurationMinutes(Math.max(15, Number(e.target.value) || 60))}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#475569]">Hedef Soru</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={questTargetQuestions}
                  onChange={(e) => setQuestTargetQuestions(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#475569]">XP Ödülü</span>
                <input
                  type="number"
                  min={25}
                  max={500}
                  step={5}
                  value={questXpReward}
                  onChange={(e) => setQuestXpReward(Math.max(25, Math.min(500, Number(e.target.value) || 100)))}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-bold text-[#D97706]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[#475569]">Tamamlama Ölçütü (Başarı Kriteri)</span>
              <input
                type="text"
                value={questCriteria}
                onChange={(e) => setQuestCriteria(e.target.value)}
                placeholder="Örn: Süreli çözüm fotoğrafı + yanlış analiz notu yükle"
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[#475569]">Koç Notu (Opsiyonel)</span>
              <textarea
                rows={2}
                value={questCoachNote}
                onChange={(e) => setQuestCoachNote(e.target.value)}
                placeholder="Öğrencilere motivasyon ve uygulama yönergesi..."
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                disabled={submittingQuest}
                onClick={() => setShowQuestModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E2E8F0] bg-white text-[#475569] font-semibold"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={submittingQuest || !questTitle.trim()}
                onClick={async () => {
                  if (!onAddBatchTasks || !questTitle.trim() || submittingQuest) return;
                  const targetIds =
                    questTargetMode === 'all'
                      ? coachStudents.map((s) => s.id || '').filter(Boolean)
                      : [questTargetStudentId || selectedStudentId || ''].filter(Boolean);
                  if (targetIds.length === 0) {
                    setQuestFeedback({ type: 'error', text: 'Hedef öğrenci bulunamadı.' });
                    return;
                  }
                  setSubmittingQuest(true);
                  try {
                    const encoded = encodeQuestTagMeta({
                      description:
                        questCriteria.trim() ||
                        `${questKind === 'boss' ? 'Özel Boss Mücadelesi' : 'Haftalık Etkinlik'} · ${
                          questTargetQuestions > 0 ? `${questTargetQuestions} soru` : `${questDurationMinutes} dk odak`
                        }`,
                      coachNote: questCoachNote.trim(),
                      questKind,
                      completionCriteria: questCriteria.trim() || undefined,
                    });
                    const todayStr = new Date().toISOString().slice(0, 10);
                    const batch: StudyTask[] = targetIds.map((sid, idx) => ({
                      id: `quest-${questKind}-${Date.now()}-${idx}`,
                      student_id: sid,
                      title: questTitle.trim(),
                      description: encoded.description,
                      subject: questSubject.trim() || 'Genel',
                      topic: questKind === 'boss' ? 'Boss Görevi' : 'Haftalık Etkinlik',
                      pedagogical_type: questKind === 'boss' ? 'genel_deneme' : 'soru_cozumu',
                      published_to_student: true,
                      target_questions: questTargetQuestions > 0 ? questTargetQuestions : undefined,
                      duration_minutes: questDurationMinutes,
                      start_date: todayStr,
                      due_date: questDueDate || todayStr,
                      priority: 'Yüksek',
                      difficulty: 'Zor',
                      xp_reward: questXpReward,
                      requires_proof: true,
                      type: questKind === 'boss' ? 'deneme' : 'soru',
                      completed: false,
                      xpAwarded: false,
                      assigned_by: coachProfile.full_name,
                      status: 'Atandı',
                      coach_note: encoded.coach_note || undefined,
                    }));
                    const res = await onAddBatchTasks(batch);
                    if (res.ok) {
                      setQuestFeedback({
                        type: 'success',
                        text: `${res.addedCount ?? batch.length} öğrenciye ${
                          questKind === 'boss' ? 'Boss Görevi' : 'Haftalık Etkinlik'
                        } başarıyla yayınlandı.`,
                      });
                      setQuestTitle('');
                      setQuestCriteria('');
                      setQuestCoachNote('');
                      setShowQuestModal(false);
                    } else {
                      setQuestFeedback({
                        type: 'error',
                        text: res.message || 'Görevler yayınlanamadı.',
                      });
                    }
                  } finally {
                    setSubmittingQuest(false);
                  }
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{submittingQuest ? 'Yayınlanıyor...' : 'Görevi Yayınla'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
