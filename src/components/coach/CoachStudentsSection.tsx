import { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Database,
  ArrowLeft,
  ChevronRight,
  Award,
  ClipboardCheck,
  FileSpreadsheet,
  NotebookPen,
  FileCheck2,
  ShoppingBag,
  MessageSquare,
  TrendingUp,
  AlertTriangle,
  LayoutGrid,
  Table as TableIcon,
  Users,
  CheckCircle2,
  Clock,
  Trash2,
  X,
} from 'lucide-react';
import {
  AytField,
  BranchTeacherEvaluation,
  CoachMessage,
  CoachProfile,
  CoachStudentEvaluation,
  ExamResult,
  ExamType,
  ParentMeeting,
  PomodoroSession,
  RewardClaim,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
  StudyTaskStatus,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import {
  fetchCoachAuthorizedStudents,
  fetchPortfolioStudentSummaries,
  PortfolioStudentSummary,
} from '../../services/supabaseCapabilities';
import {
  getExamProfileSummaryLabel,
  getStudySubjectsForProfile,
} from '../../config/exams';
import { CoachTasksSection } from './CoachTasksSection';
import { CoachExamAnalyticsSection } from './CoachExamAnalyticsSection';
import { Coach360StudentProfile } from './Coach360StudentProfile';
import { KocMesajlasmaView } from '../views/KocMesajlasmaView';
import type { MeetingsCenterTab } from './CoachMeetingsEvaluationCenter';
import { SafeDeleteResult } from '../../services/supabasePersistence';

interface CoachStudentsSectionProps {
  student: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  onSelectStudent?: (studentId: string) => void;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions?: PomodoroSession[];
  branchEvaluations?: BranchTeacherEvaluation[];
  parentMeetings?: ParentMeeting[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  hasCoachEvalTable?: boolean;
  claims: RewardClaim[];
  messages: CoachMessage[];
  loadingMessages?: boolean;
  threadSummaries?: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
  currentUserId?: string;
  schemaAvailable?: boolean;
  messageSyncError?: string | null;
  onAddTask: (task: StudyTask) => void;
  onReviewTask: (
    taskId: string,
    status: StudyTaskStatus,
    coachNote: string
  ) => { ok: boolean; message?: string };
  onSaveExam: (exam: ExamResult) => void;
  onSaveCoachEvaluation?: (evalData: CoachStudentEvaluation) => void;
  onSendMessage: (text: string) => Promise<import('../../services/supabasePersistence').PersistResult> | void;
  onMarkMessagesRead?: (threadStudentId?: string) => void;
  onRetryMessageSync?: () => void;
  onDeleteTask?: (taskId: string) => Promise<SafeDeleteResult>;
  onDeleteExam?: (examId: string) => Promise<SafeDeleteResult>;
  onDeleteStudyLog?: (logId: string) => Promise<SafeDeleteResult>;
  onDeleteProof?: (proofId: string) => Promise<SafeDeleteResult>;
  onDeleteRewardClaim?: (claimId: string) => Promise<SafeDeleteResult>;
  onDeleteMessage?: (messageId: string) => Promise<SafeDeleteResult>;
  onClearMessages?: () => Promise<SafeDeleteResult>;
  onJumpToTab?: (
    tab: 'gorevler' | 'denemeler' | 'calismalar' | 'oduller' | 'raporlar' | 'gorusmeler',
    subTab?: MeetingsCenterTab
  ) => void;
  requestedStudentId?: string | null;
  onConsumeRequestedStudent?: () => void;
}

type StudentFilter =
  | 'all'
  | 'active'
  | 'inactive'
  | 'needs_followup'
  | 'needs_exam'
  | 'completed_tasks';

type DetailTab =
  | 'overview'
  | 'performance'
  | 'exams'
  | 'tasks'
  | 'logs'
  | 'proofs'
  | 'rewards'
  | 'messaging';

export function CoachStudentsSection({
  student,
  coachStudents = [],
  onSelectStudent,
  coachProfile,
  tasks,
  exams,
  studyLogs,
  proofs,
  pomodoroSessions = [],
  branchEvaluations = [],
  parentMeetings = [],
  coachEvaluation,
  studentSelfEvaluation,
  hasCoachEvalTable = false,
  claims,
  messages,
  loadingMessages = false,
  threadSummaries,
  currentUserId,
  schemaAvailable = false,
  messageSyncError = null,
  onAddTask,
  onReviewTask,
  onSaveExam,
  onSaveCoachEvaluation,
  onSendMessage,
  onMarkMessagesRead,
  onRetryMessageSync,
  onDeleteTask,
  onDeleteExam,
  onDeleteStudyLog,
  onDeleteProof,
  onDeleteRewardClaim,
  onDeleteMessage,
  onClearMessages,
  onJumpToTab,
  requestedStudentId,
  onConsumeRequestedStudent,
}: CoachStudentsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<StudentFilter>('all');
  const [examFilter, setExamFilter] = useState<'ALL' | ExamType>('ALL');
  const [fieldFilter, setFieldFilter] = useState<'ALL' | AytField>('ALL');
  const [studyDateMin, setStudyDateMin] = useState('');
  const [examDateMin, setExamDateMin] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [dbCheckNotice, setDbCheckNotice] = useState<string | null>(null);
  const [portfolioSummaries, setPortfolioSummaries] = useState<
    Record<string, PortfolioStudentSummary>
  >({});
  const [actionModalKind, setActionModalKind] = useState<'followup' | 'evaluations' | null>(null);
  const [inlineConfirmDelete, setInlineConfirmDelete] = useState<
    | { kind: 'log'; id: string; label: string }
    | { kind: 'proof'; id: string; label: string }
    | { kind: 'claim'; id: string; label: string }
    | null
  >(null);
  const [inlineDeleting, setInlineDeleting] = useState(false);
  const [inlineDeleteError, setInlineDeleteError] = useState<string | null>(null);

  const handleConfirmInlineDelete = async () => {
    if (!inlineConfirmDelete) return;
    setInlineDeleting(true);
    setInlineDeleteError(null);
    let res: SafeDeleteResult | undefined;
    if (inlineConfirmDelete.kind === 'log') {
      res = await onDeleteStudyLog?.(inlineConfirmDelete.id);
    } else if (inlineConfirmDelete.kind === 'proof') {
      res = await onDeleteProof?.(inlineConfirmDelete.id);
    } else {
      res = await onDeleteRewardClaim?.(inlineConfirmDelete.id);
    }
    setInlineDeleting(false);
    if (res && !res.ok) {
      setInlineDeleteError(res.error || 'Kayıt kalıcı olarak silinemedi.');
      return;
    }
    setInlineConfirmDelete(null);
  };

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
    fetchCoachAuthorizedStudents().then((res) => {
      if (!res.available && res.reason) {
        setDbCheckNotice(res.reason);
      }
    });
  }, []);

  useEffect(() => {
    const ids = coachStudents.map((s) => s.id || '').filter(Boolean);
    if (ids.length === 0) {
      setPortfolioSummaries({});
      return;
    }
    let cancelled = false;
    void fetchPortfolioStudentSummaries(ids).then((res) => {
      if (!cancelled && res.available) {
        setPortfolioSummaries(res.summaries);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coachStudentIdsKey]);

  const subjects = useMemo(
    () => getStudySubjectsForProfile(student.exam_type, student.ayt_field),
    [student.exam_type, student.ayt_field]
  );

  const authorizedStudents = useMemo<StudentProfile[]>(() => {
    if (coachStudents.length === 0) return [];
    return coachStudents.map((cs) =>
      cs.id === student.id
        ? student
        : {
            ...student,
            ...cs,
            id: cs.id || '',
            full_name: cs.full_name || 'Öğrenci',
            username: cs.username || 'ogrenci',
            exam_type: cs.exam_type || 'YKS',
            xp: cs.xp ?? 0,
            earned_xp_total: cs.earned_xp_total ?? cs.xp ?? 0,
            streak_days: cs.streak_days ?? 0,
          }
    );
  }, [coachStudents, student]);

  useEffect(() => {
    if (!requestedStudentId) return;
    if (authorizedStudents.some((s) => s.id === requestedStudentId)) {
      setSelectedStudentId(requestedStudentId);
      setDetailTab('overview');
      onSelectStudent?.(requestedStudentId);
      onConsumeRequestedStudent?.();
    }
  }, [requestedStudentId, authorizedStudents, onSelectStudent, onConsumeRequestedStudent]);

  // Live selected-student metrics (used inside Selected Student 360 header & merged into portfolio row)
  const selectedStudentLiveMetrics = useMemo(() => {
    const sortedLogs = [...studyLogs].sort((a, b) => b.date.localeCompare(a.date));
    const sortedExams = [...exams].sort((a, b) => b.date.localeCompare(a.date));
    const lastStudyDate = sortedLogs[0]?.date || null;
    const lastExam = sortedExams[0] || null;
    const lastExamDate = lastExam?.date || null;
    const activeTasksCount = tasks.filter(
      (t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi'
    ).length;
    const pendingTaskProofs = tasks.filter(
      (t) =>
        Boolean(t.proof_image_url?.trim()) &&
        (t.status === 'Kanıt Gönderildi' ||
          t.status === 'Kanıt gönderildi' ||
          t.status === 'İnceleme bekliyor')
    ).length;
    const pendingStudyProofs = proofs.filter(
      (p) => p.status === 'İnceleniyor' && Boolean(p.image_url?.trim())
    ).length;
    const totalPendingProofs = pendingTaskProofs + pendingStudyProofs;
    const completedTasksCount = tasks.filter(
      (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
    ).length;

    const today = new Date().toISOString().split('T')[0];
    const weekAgoDate = new Date();
    weekAgoDate.setDate(weekAgoDate.getDate() - 7);
    const weekAgoIso = weekAgoDate.toISOString().split('T')[0];
    const weeklyStudyMins = studyLogs
      .filter((l) => l.date >= weekAgoIso)
      .reduce((acc, l) => acc + l.duration_minutes, 0);

    const overdueTasksCount = tasks.filter(
      (t) => !t.completed && t.status !== 'İptal edildi' && t.due_date < today
    ).length;
    const revisionCount =
      tasks.filter((t) => t.status === 'Revizyon' || t.status === 'Revizyon istendi').length +
      proofs.filter((p) => p.status === 'Revizyon').length;
    const helpRequestedCount = tasks.filter((t) => t.status === 'Yardım istendi').length;

    const lastActionDate =
      [lastStudyDate, lastExamDate, tasks[0]?.due_date]
        .filter(Boolean)
        .sort((a, b) => String(b).localeCompare(String(a)))[0] || null;

    return {
      lastStudyDate,
      lastExam,
      lastExamDate,
      weeklyStudyMins,
      activeTasksCount,
      completedTasksCount,
      totalPendingProofs,
      overdueTasksCount,
      revisionCount,
      helpRequestedCount,
      studyLogsCount: studyLogs.length,
      examsCount: exams.length,
      branchEvaluationsCount: branchEvaluations.length,
      hasCoachSummary: Boolean(coachEvaluation?.visible_summary),
      lastActionDate,
    };
  }, [studyLogs, exams, tasks, proofs, branchEvaluations.length, coachEvaluation]);

  type StudentRowMetrics = {
    isActive: boolean;
    needsFollowup: boolean;
    pendingEvaluationsCount: number;
    hasRecentStudy: boolean;
    needsExam: boolean;
    allTasksCompleted: boolean;
    lastStudyDate: string | null;
    lastExamDate: string | null;
    lastExamNet: number | null;
    lastExamName: string | null;
    weeklyStudyMins: number;
    activeTasksCount: number;
    pendingProofsCount: number;
    overdueTasksCount: number;
    revisionCount: number;
    helpRequestedCount: number;
    branchEvaluationsCount: number;
    lastActionDate: string | null;
    oldestPendingDate: string | null;
    trackingStatusLabel: string;
    trackingStatusColor: string;
  };

  const rowMetricsById = useMemo(() => {
    const map: Record<string, StudentRowMetrics> = {};
    authorizedStudents.forEach((st) => {
      const isSelected = Boolean(st.id && st.id === student.id);
      const batch = st.id ? portfolioSummaries[st.id] : undefined;

      const studyLogsCount = isSelected
        ? selectedStudentLiveMetrics.studyLogsCount
        : batch?.studyLogsCount ?? 0;
      const completedTasksCount = isSelected
        ? selectedStudentLiveMetrics.completedTasksCount
        : batch?.completedTasksCount ?? 0;
      const activeTasksCount = isSelected
        ? selectedStudentLiveMetrics.activeTasksCount
        : batch?.activeTasksCount ?? 0;
      const examsCount = isSelected
        ? selectedStudentLiveMetrics.examsCount
        : batch?.examsCount ?? 0;
      const lastStudyDate = isSelected
        ? selectedStudentLiveMetrics.lastStudyDate
        : batch?.lastStudyDate ?? null;
      const lastExamDate = isSelected
        ? selectedStudentLiveMetrics.lastExamDate
        : batch?.lastExamDate ?? null;
      const lastExamNet = isSelected
        ? selectedStudentLiveMetrics.lastExam?.total_net ?? null
        : batch?.lastExamNet ?? null;
      const lastExamName = isSelected
        ? selectedStudentLiveMetrics.lastExam?.exam_name ?? null
        : batch?.lastExamName ?? null;
      const weeklyStudyMins = isSelected
        ? selectedStudentLiveMetrics.weeklyStudyMins
        : batch?.weeklyStudyMins ?? 0;
      const pendingProofsCount = isSelected
        ? selectedStudentLiveMetrics.totalPendingProofs
        : (batch?.pendingTaskProofsCount ?? 0) + (batch?.pendingStudyProofsCount ?? 0);
      const overdueTasksCount = isSelected
        ? selectedStudentLiveMetrics.overdueTasksCount
        : batch?.overdueTasksCount ?? 0;
      const revisionCount = isSelected
        ? selectedStudentLiveMetrics.revisionCount
        : (batch?.revisionTasksCount ?? 0) + (batch?.revisionProofsCount ?? 0);
      const helpRequestedCount = isSelected
        ? selectedStudentLiveMetrics.helpRequestedCount
        : batch?.helpRequestedTasksCount ?? 0;
      const branchEvaluationsCount = isSelected
        ? selectedStudentLiveMetrics.branchEvaluationsCount
        : batch?.branchEvaluationsCount ?? 0;
      const lastActionDate = isSelected
        ? selectedStudentLiveMetrics.lastActionDate
        : batch?.lastActionDate ?? null;
      const oldestPendingDate = batch?.oldestPendingDate ?? lastActionDate;

      const hasProfileActivity =
        (st.xp ?? 0) > 0 || (st.earned_xp_total ?? 0) > 0 || (st.streak_days ?? 0) > 0;
      const isActive =
        hasProfileActivity ||
        studyLogsCount > 0 ||
        completedTasksCount > 0 ||
        activeTasksCount > 0 ||
        examsCount > 0;

      const needsFollowup =
        overdueTasksCount > 0 ||
        revisionCount > 0 ||
        helpRequestedCount > 0 ||
        pendingProofsCount > 0 ||
        !lastStudyDate;

      const pendingEvaluationsCount =
        pendingProofsCount +
        helpRequestedCount +
        (branchEvaluationsCount === 0 && isActive ? 1 : 0);

      const trackingStatusLabel =
        helpRequestedCount > 0
          ? 'Yardım İstendi'
          : overdueTasksCount > 0 || revisionCount > 0 || pendingProofsCount > 0
          ? 'Takip Gerekiyor'
          : isActive
          ? 'Düzenli İlerliyor'
          : 'Kayıt Bekleniyor';

      const trackingStatusColor =
        helpRequestedCount > 0
          ? 'text-[#DC2626]'
          : overdueTasksCount > 0 || revisionCount > 0 || pendingProofsCount > 0
          ? 'text-[#D97706]'
          : isActive
          ? 'text-[#0F766E]'
          : 'text-[#6B7280]';

      map[st.id] = {
        isActive,
        needsFollowup,
        pendingEvaluationsCount,
        hasRecentStudy: Boolean(lastStudyDate),
        needsExam: examsCount === 0,
        allTasksCompleted:
          (activeTasksCount + completedTasksCount) > 0 && activeTasksCount === 0,
        lastStudyDate,
        lastExamDate,
        lastExamNet,
        lastExamName,
        weeklyStudyMins,
        activeTasksCount,
        pendingProofsCount,
        overdueTasksCount,
        revisionCount,
        helpRequestedCount,
        branchEvaluationsCount,
        lastActionDate,
        oldestPendingDate,
        trackingStatusLabel,
        trackingStatusColor,
      };
    });
    return map;
  }, [authorizedStudents, student.id, portfolioSummaries, selectedStudentLiveMetrics]);

  const portfolioKpis = useMemo(() => {
    const rows = authorizedStudents.map((st) => rowMetricsById[st.id]).filter(Boolean);
    return {
      totalCount: authorizedStudents.length,
      activeCount: rows.filter((r) => r.isActive).length,
      followupCount: rows.filter((r) => r.needsFollowup).length,
      pendingEvaluationsTotal: rows.reduce((acc, r) => acc + r.pendingEvaluationsCount, 0),
    };
  }, [authorizedStudents, rowMetricsById]);

  interface ActionableQueueItem {
    id: string;
    studentId: string;
    studentName: string;
    examLabel: string;
    actionType: string;
    reason: string;
    createdDate: string;
    lastActionDate: string;
    recommendedStep: string;
    targetTab: DetailTab;
  }

  const actionableItems = useMemo(() => {
    const items: ActionableQueueItem[] = [];
    authorizedStudents.forEach((st) => {
      const m = rowMetricsById[st.id];
      if (!m) return;
      const examLabel = getExamProfileSummaryLabel(st.exam_type, st.ayt_field);
      const createdDate = m.oldestPendingDate || st.joined_at || '—';
      const lastDate = m.lastActionDate || m.lastStudyDate || m.lastExamDate || '—';

      if (m.pendingProofsCount > 0) {
        items.push({
          id: `${st.id}-proofs`,
          studentId: st.id,
          studentName: st.full_name,
          examLabel,
          actionType: 'Kanıt Onayı',
          reason: `${m.pendingProofsCount} çalışma/görev kanıtı koç incelemesi bekliyor.`,
          createdDate,
          lastActionDate: lastDate,
          recommendedStep: 'Kanıtları inceleyip onayla veya revizyon iste.',
          targetTab: 'proofs',
        });
      }
      if (m.helpRequestedCount > 0) {
        items.push({
          id: `${st.id}-help`,
          studentId: st.id,
          studentName: st.full_name,
          examLabel,
          actionType: 'Yardım Talebi',
          reason: `${m.helpRequestedCount} program bloğunda öğrenci yardım talep etti.`,
          createdDate,
          lastActionDate: lastDate,
          recommendedStep: 'Görev detayına bak ve öğrenciyle mesajlaş.',
          targetTab: 'tasks',
        });
      }
      if (m.overdueTasksCount > 0) {
        items.push({
          id: `${st.id}-overdue`,
          studentId: st.id,
          studentName: st.full_name,
          examLabel,
          actionType: 'Geciken Görev',
          reason: `Teslim tarihi geçmiş ${m.overdueTasksCount} tamamlanmamış görev var.`,
          createdDate,
          lastActionDate: lastDate,
          recommendedStep: 'Program tarihlerini güncelle veya durum takibi yap.',
          targetTab: 'tasks',
        });
      }
      if (m.revisionCount > 0) {
        items.push({
          id: `${st.id}-revision`,
          studentId: st.id,
          studentName: st.full_name,
          examLabel,
          actionType: 'Revizyon Takibi',
          reason: `${m.revisionCount} kayıt revizyon bekliyor.`,
          createdDate,
          lastActionDate: lastDate,
          recommendedStep: 'Revizyon sürecini kontrol et.',
          targetTab: 'proofs',
        });
      }
      if (m.branchEvaluationsCount === 0 && m.isActive) {
        items.push({
          id: `${st.id}-eval`,
          studentId: st.id,
          studentName: st.full_name,
          examLabel,
          actionType: 'Branş Değerlendirmesi',
          reason: 'Aktif öğrenci için henüz branş öğretmeni değerlendirmesi girilmemiş.',
          createdDate: st.joined_at || '—',
          lastActionDate: lastDate,
          recommendedStep: '360° Dosyadan veya Görüşmelerden değerlendirme ekle.',
          targetTab: 'overview',
        });
      }
      if (!m.lastStudyDate) {
        items.push({
          id: `${st.id}-nolog`,
          studentId: st.id,
          studentName: st.full_name,
          examLabel,
          actionType: 'Çalışma Kaydı Yok',
          reason: 'Henüz çalışma kaydı girilmedi.',
          createdDate: st.joined_at || '—',
          lastActionDate: lastDate,
          recommendedStep: 'Öğrenciye çalışma programı başlat veya hatırlatma gönder.',
          targetTab: 'logs',
        });
      }
    });
    return items;
  }, [authorizedStudents, rowMetricsById]);

  const modalItems = useMemo(() => {
    if (actionModalKind === 'evaluations') {
      return actionableItems.filter((item) =>
        ['Kanıt Onayı', 'Yardım Talebi', 'Branş Değerlendirmesi', 'Revizyon Takibi'].includes(
          item.actionType
        )
      );
    }
    if (actionModalKind === 'followup') {
      return actionableItems.filter((item) =>
        [
          'Geciken Görev',
          'Yardım Talebi',
          'Revizyon Takibi',
          'Kanıt Onayı',
          'Çalışma Kaydı Yok',
        ].includes(item.actionType)
      );
    }
    return [];
  }, [actionModalKind, actionableItems]);

  const examCounts = useMemo(() => {
    return {
      ALL: authorizedStudents.length,
      LGS: authorizedStudents.filter((s) => s.exam_type === 'LGS').length,
      YKS: authorizedStudents.filter((s) => s.exam_type === 'YKS').length,
      KPSS: authorizedStudents.filter((s) => s.exam_type === 'KPSS').length,
    };
  }, [authorizedStudents]);

  const filteredStudents = useMemo(() => {
    return authorizedStudents.filter((st) => {
      const m = rowMetricsById[st.id];
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${st.full_name} ${st.username} ${st.exam_type} ${
          st.ayt_field || ''
        } ${st.target_university || ''} ${st.target_department || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (examFilter !== 'ALL' && st.exam_type !== examFilter) return false;
      if (examFilter === 'YKS' && fieldFilter !== 'ALL' && st.ayt_field !== fieldFilter) {
        return false;
      }
      if (studyDateMin && (!m?.lastStudyDate || m.lastStudyDate < studyDateMin)) {
        return false;
      }
      if (examDateMin && (!m?.lastExamDate || m.lastExamDate < examDateMin)) {
        return false;
      }
      if (filter === 'active') return Boolean(m?.isActive);
      if (filter === 'inactive') return !m?.isActive;
      if (filter === 'needs_exam') return Boolean(m?.needsExam);
      if (filter === 'completed_tasks') return Boolean(m?.allTasksCompleted);
      if (filter === 'needs_followup') return Boolean(m?.needsFollowup);
      return true;
    });
  }, [
    authorizedStudents,
    rowMetricsById,
    searchQuery,
    examFilter,
    fieldFilter,
    studyDateMin,
    examDateMin,
    filter,
  ]);

  const selectedStudent = selectedStudentId
    ? authorizedStudents.find((s) => s.id === selectedStudentId) || null
    : null;

  // =========================================================================
  // STUDENT 360° DETAIL SCREEN (Light SaaS Aesthetic)
  // =========================================================================
  if (selectedStudent) {
    const totalStudyMins = studyLogs.reduce((a, l) => a + l.duration_minutes, 0);
    const studentClaims = claims.filter((c) => c.student_id === selectedStudent.id);

    const DETAIL_TABS: Array<{ id: DetailTab; label: string; icon: React.ReactNode }> = [
      { id: 'overview', label: '1. 360° Gelişim Dosyası', icon: <TrendingUp className="w-3.5 h-3.5" /> },
      { id: 'performance', label: '2. Akademik Performans', icon: <Award className="w-3.5 h-3.5" /> },
      { id: 'exams', label: '3. Deneme Sonuçları', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
      { id: 'tasks', label: '4. Görevler', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
      { id: 'logs', label: '5. Çalışma Kayıtları', icon: <NotebookPen className="w-3.5 h-3.5" /> },
      { id: 'proofs', label: '6. Kanıtlar', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
      { id: 'rewards', label: '7. Ödüller', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
      { id: 'messaging', label: '8. Mesajlaşma', icon: <MessageSquare className="w-3.5 h-3.5" /> },
    ];

    return (
      <div className="space-y-5 w-full max-w-full overflow-x-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedStudentId(null)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5 transition"
          >
            <ArrowLeft className="w-4 h-4" /> Öğrencilerim Listesine Dön
          </button>

          <span className="text-xs text-[#6B7280] truncate max-w-full">
            Yetkili Koç Erişimi · ID: <code className="font-mono">{selectedStudent.id}</code>
          </span>
        </div>

        {/* Warm Editorial Student Detail Summary Header */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <UserAvatar
              src={selectedStudent.avatar_url}
              name={selectedStudent.full_name}
              size="lg"
              ringClassName="border-2 border-[#99F6E4]"
            />
            <div className="min-w-0">
              <div className="text-xs text-[#0F766E] font-semibold">
                @{selectedStudent.username} ·{' '}
                {getExamProfileSummaryLabel(selectedStudent.exam_type, selectedStudent.ayt_field)} ·{' '}
                {selectedStudent.league} Lig
              </div>
              <h3 className="text-xl font-bold text-[#111827] truncate mt-0.5">
                {selectedStudent.full_name}
              </h3>
              <p className="text-xs text-[#6B7280] truncate mt-0.5">
                {selectedStudent.target_university
                  ? `${selectedStudent.target_university}${
                      selectedStudent.target_department
                        ? ` / ${selectedStudent.target_department}`
                        : ''
                    }`
                  : 'Hedef üniversite/bölüm henüz girilmedi'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums shrink-0">
            <div className="bg-[#F9FAFB] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB]">
              <div className="text-[11px] text-[#6B7280]">XP Bakiyesi</div>
              <div className="font-bold text-base text-[#D97706]">{selectedStudent.xp} XP</div>
            </div>
            <div className="bg-[#F9FAFB] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB]">
              <div className="text-[11px] text-[#6B7280]">Çalışma Süresi</div>
              <div className="font-bold text-base text-[#111827]">{totalStudyMins} dk</div>
            </div>
            <div className="bg-[#F9FAFB] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB]">
              <div className="text-[11px] text-[#6B7280]">Aktif Görev</div>
              <div className="font-bold text-base text-[#0F766E]">
                {selectedStudentLiveMetrics.activeTasksCount}
              </div>
            </div>
            <div className="bg-[#F9FAFB] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB]">
              <div className="text-[11px] text-[#6B7280]">Bekleyen Kanıt</div>
              <div className="font-bold text-base text-[#0F766E]">
                {selectedStudentLiveMetrics.totalPendingProofs}
              </div>
            </div>
          </div>
        </div>

        {/* 8-Tab Navigation */}
        <div className="bg-white p-1.5 rounded-2xl border border-[#E5E7EB] flex items-center gap-1.5 overflow-x-auto">
          {DETAIL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                detailTab === t.id
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#6B7280] hover:bg-[#F9FAFB]'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {detailTab === 'overview' && (
          <Coach360StudentProfile
            student={selectedStudent}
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
            onSaveCoachEvaluation={onSaveCoachEvaluation}
            onJumpToCoachSection={(target, subTab) => onJumpToTab?.(target, subTab)}
          />
        )}

        {detailTab === 'performance' && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
            <h4 className="font-bold text-base text-[#111827]">
              Akademik Performans ve Branş Dağılımı
            </h4>
            {studyLogs.length === 0 ? (
              <p className="text-xs text-[#6B7280]">
                Performans hesaplaması için henüz çalışma kaydı bulunmuyor.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs tabular-nums min-w-[460px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                      <th className="py-2.5 px-3">Ders</th>
                      <th className="py-2.5 px-3 text-right">Kayıt Sayısı</th>
                      <th className="py-2.5 px-3 text-right">Toplam Süre</th>
                      <th className="py-2.5 px-3 text-right">Toplam Soru</th>
                      <th className="py-2.5 px-3 text-right">Ort. Verim</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {Array.from(
                      studyLogs.reduce((map, l) => {
                        const prev = map.get(l.subject) || { count: 0, mins: 0, qs: 0, effSum: 0 };
                        map.set(l.subject, {
                          count: prev.count + 1,
                          mins: prev.mins + l.duration_minutes,
                          qs: prev.qs + l.solved_questions,
                          effSum: prev.effSum + l.efficiency,
                        });
                        return map;
                      }, new Map<string, { count: number; mins: number; qs: number; effSum: number }>())
                    ).map(([subj, v]) => (
                      <tr key={subj} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-3 font-semibold text-[#111827]">{subj}</td>
                        <td className="py-2.5 px-3 text-right">{v.count}</td>
                        <td className="py-2.5 px-3 text-right">{v.mins} dk</td>
                        <td className="py-2.5 px-3 text-right">{v.qs}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#0F766E]">
                          {(v.effSum / v.count).toFixed(1)} / 5
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {detailTab === 'exams' && (
          <CoachExamAnalyticsSection
            student={selectedStudent}
            exams={exams}
            schemaAvailable={schemaAvailable}
            onSaveExam={onSaveExam}
            onDeleteExam={onDeleteExam}
          />
        )}

        {detailTab === 'tasks' && (
          <CoachTasksSection
            student={selectedStudent}
            coachName={coachProfile.full_name}
            tasks={tasks}
            subjects={subjects}
            onAddTask={onAddTask}
            onReviewTask={onReviewTask}
            onDeleteTask={onDeleteTask}
          />
        )}

        {detailTab === 'logs' && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="p-5 border-b border-[#E5E7EB] flex items-center justify-between">
              <h4 className="font-bold text-base text-[#111827]">Öğrenci Çalışma Kayıtları</h4>
              {onJumpToTab && (
                <button
                  type="button"
                  onClick={() => onJumpToTab('calismalar')}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  İnceleme Merkezine Git
                </button>
              )}
            </div>
            {studyLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">Çalışma kaydı bulunmuyor.</div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {studyLogs.map((l) => (
                  <div key={l.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="text-[#6B7280] tabular-nums">
                        <strong className="text-[#0F766E]">{l.subject}</strong> · {l.date} ·{' '}
                        {l.duration_minutes} dk · {l.solved_questions} soru
                      </div>
                      <div className="font-bold text-sm text-[#111827] mt-0.5 truncate">
                        {l.title || l.topic}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#6B7280]">{l.review_status}</span>
                      {onDeleteStudyLog && (
                        <button
                          type="button"
                          onClick={() => {
                            setInlineDeleteError(null);
                            setInlineConfirmDelete({
                              kind: 'log',
                              id: l.id,
                              label: `${l.subject} — ${l.title || l.topic}`,
                            });
                          }}
                          title="Çalışma Kaydını Kalıcı Sil"
                          aria-label="Çalışma Kaydını Kalıcı Sil"
                          className="p-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {detailTab === 'proofs' && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="p-5 border-b border-[#E5E7EB] flex items-center justify-between">
              <h4 className="font-bold text-base text-[#111827]">Çalışma Kanıtları</h4>
              {onJumpToTab && (
                <button
                  type="button"
                  onClick={() => onJumpToTab('calismalar')}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  Kanıt İncelemeye Git
                </button>
              )}
            </div>
            {proofs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">Yüklenmiş kanıt yok.</div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {proofs.map((p) => (
                  <div key={p.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="text-[#6B7280]">
                        <strong className="text-[#0F766E]">{p.subject}</strong> · {p.topic} · {p.date}
                      </div>
                      <div className="font-bold text-sm text-[#111827] mt-0.5 truncate">{p.title}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#6B7280]">{p.status}</span>
                      {onDeleteProof && (
                        <button
                          type="button"
                          onClick={() => {
                            setInlineDeleteError(null);
                            setInlineConfirmDelete({
                              kind: 'proof',
                              id: p.id,
                              label: p.title,
                            });
                          }}
                          title="Çalışma Kanıtını Kalıcı Sil"
                          aria-label="Çalışma Kanıtını Kalıcı Sil"
                          className="p-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {detailTab === 'rewards' && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="p-5 border-b border-[#E5E7EB] flex items-center justify-between">
              <h4 className="font-bold text-base text-[#111827]">Ödül Talepleri</h4>
              {onJumpToTab && (
                <button
                  type="button"
                  onClick={() => onJumpToTab('oduller')}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  Ödül Yönetimine Git
                </button>
              )}
            </div>
            {studentClaims.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                Öğrencinin ödül talebi bulunmuyor.
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {studentClaims.map((c) => (
                  <div key={c.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-[#111827] truncate">{c.reward_title}</div>
                      <div className="text-[#6B7280]">
                        {c.reward_category} · {c.xp_locked} XP
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#0F766E]">{c.status}</span>
                      {onDeleteRewardClaim && (
                        <button
                          type="button"
                          onClick={() => {
                            setInlineDeleteError(null);
                            setInlineConfirmDelete({
                              kind: 'claim',
                              id: c.id,
                              label: c.reward_title,
                            });
                          }}
                          title="Ödül Talebini Kalıcı Sil"
                          aria-label="Ödül Talebini Kalıcı Sil"
                          className="p-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {detailTab === 'messaging' && (
          <KocMesajlasmaView
            student={selectedStudent}
            coachProfile={coachProfile}
            coachStudents={coachStudents}
            selectedThreadId={selectedStudent.id || null}
            onSelectStudent={onSelectStudent}
            threadSummaries={threadSummaries}
            currentUserId={currentUserId}
            activeRole="coach"
            messages={messages}
            loadingMessages={loadingMessages}
            schemaAvailable={schemaAvailable}
            syncError={messageSyncError}
            onSendMessage={onSendMessage}
            onMarkMessagesRead={onMarkMessagesRead}
            onDeleteMessage={onDeleteMessage}
            onClearMessages={onClearMessages}
            onRetrySync={onRetryMessageSync}
          />
        )}

        {inlineConfirmDelete && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inline-student-delete-title"
          >
            <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
              <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span id="inline-student-delete-title">Kaydı Kalıcı Olarak Sil</span>
                </div>
                <button
                  type="button"
                  disabled={inlineDeleting}
                  onClick={() => setInlineConfirmDelete(null)}
                  className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
                  <strong>&ldquo;{inlineConfirmDelete.label}&rdquo;</strong> kaydı veritabanından (ve varsa ekli depolama dosyasından) kalıcı olarak silinecektir. Devam etmek istiyor musunuz?
                </p>
                {inlineDeleteError && (
                  <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium">
                    {inlineDeleteError}
                  </div>
                )}
                <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                  <button
                    type="button"
                    disabled={inlineDeleting}
                    onClick={() => setInlineConfirmDelete(null)}
                    className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={inlineDeleting}
                    onClick={() => void handleConfirmInlineDelete()}
                    className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                  >
                    {inlineDeleting ? 'Siliniyor...' : 'Evet, Kalıcı Sil'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // ÖĞRENCİLERİM LIST VIEW (Crisp Nordic Studio Light)
  // =========================================================================
  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      {/* Top Title + KPI Strip */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xl font-bold text-[#111827]">Öğrencilerim</h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Yetkili tüm öğrencilerin gerçek aktivite durumu, son deneme netleri ve 360° dosyaları.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-[#F9FAFB] p-1 rounded-xl border border-[#E5E7EB] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                viewMode === 'table'
                  ? 'bg-white text-[#0F766E] shadow-2xs border border-[#E5E7EB]'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" /> Tablo Görünümü
            </button>
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                viewMode === 'card'
                  ? 'bg-white text-[#0F766E] shadow-2xs border border-[#E5E7EB]'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Kart Görünümü
            </button>
          </div>
        </div>

        {/* 4 Portfolio KPI Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-medium text-[#6B7280]">Toplam Öğrenci</div>
              <div className="text-2xl font-bold text-[#111827] mt-0.5">
                {portfolioKpis.totalCount}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFilter(filter === 'active' ? 'all' : 'active')}
            className="text-left min-h-[44px] p-4 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA]/70 border border-[#E5E7EB] hover:border-[#0F766E]/50 flex items-center justify-between gap-2 transition"
          >
            <div>
              <div className="text-[11px] font-medium text-[#6B7280]">Aktif Öğrenci</div>
              <div className="text-2xl font-bold text-[#0F766E] mt-0.5">
                {portfolioKpis.activeCount}
              </div>
              <div className="text-[10px] font-semibold text-[#0F766E] mt-0.5">
                Aktifleri filtrele
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActionModalKind('followup')}
            className="text-left min-h-[44px] p-4 rounded-xl bg-[#F9FAFB] hover:bg-[#FFFBEB] border border-[#E5E7EB] hover:border-[#D97706]/60 flex items-center justify-between gap-2 transition"
          >
            <div>
              <div className="text-[11px] font-medium text-[#6B7280]">Takip Gerektiren</div>
              <div className="text-2xl font-bold text-[#D97706] mt-0.5">
                {portfolioKpis.followupCount}
              </div>
              <div className="text-[10px] font-semibold text-[#D97706] mt-0.5">
                Listeyi incele →
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#FFFBEB] text-[#D97706] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActionModalKind('evaluations')}
            className="text-left min-h-[44px] p-4 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] hover:border-[#0F766E]/60 flex items-center justify-between gap-2 transition"
          >
            <div>
              <div className="text-[11px] font-medium text-[#6B7280]">Bekleyen Değerlendirme</div>
              <div className="text-2xl font-bold text-[#0F766E] mt-0.5">
                {portfolioKpis.pendingEvaluationsTotal}
              </div>
              <div className="text-[10px] font-semibold text-[#0F766E] mt-0.5">
                İşlemleri aç →
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </button>
        </div>
      </div>

      {/* Honest Multi-Student DB Status */}
      {dbCheckNotice && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-3.5 flex items-start gap-3 text-xs text-[#111827]">
          <Database className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <strong>Çoklu Öğrenci Veritabanı Durumu:</strong> {dbCheckNotice} Şu anda yalnızca
            yetkili öğrenci oturumu listelenir; sahte öğrenci kaydı eklenmez.
          </div>
        </div>
      )}

      {/* Top-Level Strict Exam Tabs + YKS Field Sub-Tabs + Search */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'ALL', label: `Tüm Öğrenciler (${examCounts.ALL})` },
              { id: 'LGS', label: `LGS (${examCounts.LGS})` },
              { id: 'YKS', label: `YKS (${examCounts.YKS})` },
              { id: 'KPSS', label: `KPSS (${examCounts.KPSS})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setExamFilter(tab.id);
                if (tab.id !== 'YKS') {
                  setFieldFilter('ALL');
                }
              }}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                examFilter === tab.id
                  ? 'bg-[#111827] text-white'
                  : 'bg-[#F9FAFB] text-[#6B7280] hover:bg-[#F3F4F6] border border-[#E5E7EB]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {examFilter === 'YKS' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'ALL', label: 'Tüm YKS Alanları' },
                { id: 'sayisal', label: 'Sayısal' },
                { id: 'esit_agirlik', label: 'Eşit Ağırlık' },
                { id: 'sozel', label: 'Sözel' },
                { id: 'dil', label: 'Dil' },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setFieldFilter(sub.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  fieldFilter === sub.id
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-white text-[#6B7280] hover:bg-[#F3F4F6] border border-[#E5E7EB]'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Öğrenci adı, kullanıcı adı veya hedef ara..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] placeholder-[#6B7280] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <input
            type="date"
            value={studyDateMin}
            onChange={(e) => setStudyDateMin(e.target.value)}
            title="Son Çalışma Tarihi (En Az)"
            aria-label="Son Çalışma Tarihi Filtresi"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs"
          />

          <input
            type="date"
            value={examDateMin}
            onChange={(e) => setExamDateMin(e.target.value)}
            title="Son Deneme Tarihi (En Az)"
            aria-label="Son Deneme Tarihi Filtresi"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'active', label: 'Aktif' },
                { id: 'inactive', label: 'Pasif' },
                { id: 'needs_followup', label: 'Gelişim Takibi Gerekenler' },
                { id: 'needs_exam', label: 'Deneme Beklenenler' },
                { id: 'completed_tasks', label: 'Görevleri Tamamlayanlar' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  filter === f.id
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-[#F9FAFB] text-[#6B7280] hover:bg-[#F3F4F6] border border-[#E5E7EB]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {(searchQuery ||
            filter !== 'all' ||
            examFilter !== 'ALL' ||
            fieldFilter !== 'ALL' ||
            studyDateMin ||
            examDateMin) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFilter('all');
                setExamFilter('ALL');
                setFieldFilter('ALL');
                setStudyDateMin('');
                setExamDateMin('');
              }}
              className="min-h-[40px] px-2 text-xs font-semibold text-[#0F766E] hover:underline"
            >
              Filtreleri Sıfırla
            </button>
          )}
        </div>
      </div>

      {/* Empty Filter / No Assigned Students State */}
      {filteredStudents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-10 text-center space-y-2">
          {authorizedStudents.length === 0 ? (
            <>
              <Users className="w-8 h-8 text-[#D1D5DB] mx-auto" />
              <p className="text-sm font-semibold text-[#111827]">
                Henüz hesabınıza bağlı bir öğrenci bulunmuyor.
              </p>
              <p className="text-xs text-[#6B7280] max-w-md mx-auto">
                Gerçek koç hesapları boş portföy ile başlar. Öğrencileriniz profilinizle
                eşleştirildiğinde burada listelenecektir.
              </p>
            </>
          ) : (
            <>
              <AlertTriangle className="w-8 h-8 text-[#D1D5DB] mx-auto" />
              <p className="text-sm font-semibold text-[#111827]">
                Seçili filtre veya arama kriteriyle eşleşen öğrenci bulunmuyor.
              </p>
            </>
          )}
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE VIEW */}
          {viewMode === 'table' && (
            <div className="hidden md:block bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280] font-semibold">
                      <th className="py-3.5 px-4">Öğrenci</th>
                      <th className="py-3.5 px-3">Sınav / Hedef</th>
                      <th className="py-3.5 px-3 text-right">Son Deneme</th>
                      <th className="py-3.5 px-3 text-right">Haftalık Çalışma</th>
                      <th className="py-3.5 px-3 text-center">Aktif Görev</th>
                      <th className="py-3.5 px-3">Son Çalışma</th>
                      <th className="py-3.5 px-3">Takip Durumu</th>
                      <th className="py-3.5 px-4 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {filteredStudents.map((st) => {
                      const row = rowMetricsById[st.id];
                      return (
                        <tr
                          key={st.id}
                          className="hover:bg-[#F9FAFB] transition cursor-pointer"
                          onClick={() => {
                            if (st.id && st.id !== student.id) {
                              onSelectStudent?.(st.id);
                            }
                            setSelectedStudentId(st.id);
                            setDetailTab('overview');
                          }}
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                src={st.avatar_url}
                                name={st.full_name}
                                size="lg"
                                ringClassName="border border-[#E5E7EB]"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-sm text-[#111827] truncate">
                                  {st.full_name}
                                </div>
                                <div className="text-[11px] text-[#6B7280]">
                                  @{st.username} · {st.league} Lig
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="font-semibold text-[#111827]">
                              {getExamProfileSummaryLabel(st.exam_type, st.ayt_field)}
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate max-w-[200px]">
                              {st.target_university
                                ? `${st.target_university}${
                                    st.target_department ? ` · ${st.target_department}` : ''
                                  }`
                                : 'Hedef belirtilmedi'}
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right font-bold text-[#0F766E]">
                            {row?.lastExamNet !== null && row?.lastExamNet !== undefined
                              ? `${row.lastExamNet} Net`
                              : 'Kayıt yok'}
                          </td>

                          <td className="py-3.5 px-3 text-right font-semibold text-[#111827]">
                            {((row?.weeklyStudyMins || 0) / 60).toFixed(1)} sa ({row?.weeklyStudyMins || 0} dk)
                          </td>

                          <td className="py-3.5 px-3 text-center font-semibold text-[#111827]">
                            {row?.activeTasksCount ?? 0}
                          </td>

                          <td className="py-3.5 px-3 font-mono text-[#6B7280]">
                            {row?.lastStudyDate || 'Kayıt yok'}
                          </td>

                          <td className="py-3.5 px-3">
                            <span
                              className={`text-xs font-semibold whitespace-nowrap ${
                                row?.trackingStatusColor || 'text-[#6B7280]'
                              }`}
                            >
                              {row?.trackingStatusLabel || 'Kayıt Bekleniyor'}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (st.id && st.id !== student.id) {
                                  onSelectStudent?.(st.id);
                                }
                                setSelectedStudentId(st.id);
                                setDetailTab('overview');
                              }}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              360° Dosyayı Aç <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CARD VIEW (Always shown on Mobile, and on Desktop when viewMode === 'card') */}
          <div
            className={`${
              viewMode === 'table' ? 'md:hidden' : ''
            } grid grid-cols-1 lg:grid-cols-2 gap-4`}
          >
            {filteredStudents.map((st) => {
              const row = rowMetricsById[st.id];
              return (
                <div
                  key={st.id}
                  className="bg-white rounded-2xl border border-[#E5E7EB] p-5 hover:border-[#0F766E] transition space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <UserAvatar
                        src={st.avatar_url}
                        name={st.full_name}
                        size="xl"
                        ringClassName="border-2 border-[#99F6E4]"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-[#0F766E]">
                            {getExamProfileSummaryLabel(st.exam_type, st.ayt_field)}
                          </span>
                          <span className="text-[#D1D5DB]">·</span>
                          <span
                            className={`text-xs font-semibold ${
                              row?.trackingStatusColor || 'text-[#6B7280]'
                            }`}
                          >
                            {row?.trackingStatusLabel || 'Kayıt Bekleniyor'}
                          </span>
                        </div>
                        <h4 className="font-bold text-lg text-[#111827] truncate">
                          {st.full_name}
                        </h4>
                        <p className="text-xs text-[#6B7280] truncate">
                          {st.target_university
                            ? `${st.target_university}${
                                st.target_department ? ` — ${st.target_department}` : ''
                              }`
                            : 'Hedef üniversite/bölüm belirtilmedi'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (st.id && st.id !== student.id) {
                          onSelectStudent?.(st.id);
                        }
                        setSelectedStudentId(st.id);
                        setDetailTab('overview');
                      }}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      360° Dosyayı Aç <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E5E7EB] text-xs tabular-nums">
                    <div>
                      <span className="text-[#6B7280] block text-[11px]">Son Deneme Neti</span>
                      <strong className="text-[#0F766E] text-sm">
                        {row?.lastExamNet !== null && row?.lastExamNet !== undefined
                          ? `${row.lastExamNet} Net`
                          : 'Kayıt yok'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block text-[11px]">Haftalık Çalışma</span>
                      <strong className="text-[#111827]">
                        {((row?.weeklyStudyMins || 0) / 60).toFixed(1)} saat
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block text-[11px]">Aktif Görev</span>
                      <strong className="text-[#111827]">{row?.activeTasksCount ?? 0} görev</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block text-[11px]">Son Çalışma</span>
                      <strong className="text-[#111827]">
                        {row?.lastStudyDate || 'Kayıt yok'}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Actionable Queue Modal (Follow-up / Pending Evaluations) */}
      {actionModalKind && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="portfolio-action-modal-title"
        >
          <div className="bg-white rounded-2xl border border-[#E5E7EB] w-full max-w-3xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#F9FAFB] border-b border-[#E5E7EB] flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#0F766E]">
                  Koç Aksiyon Listesi · Portföy Geneli
                </div>
                <h4
                  id="portfolio-action-modal-title"
                  className="text-base font-extrabold text-[#111827]"
                >
                  {actionModalKind === 'followup'
                    ? `Takip Gerektiren Öğrenciler (${modalItems.length})`
                    : `Bekleyen Değerlendirmeler (${modalItems.length})`}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setActionModalKind(null)}
                aria-label="Kapat"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#6B7280] hover:bg-[#E5E7EB]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
              {modalItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6B7280]">
                  Bu başlık altında bekleyen herhangi bir işlem bulunmuyor.
                </div>
              ) : (
                modalItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border border-[#E5E7EB] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <strong className="text-sm text-[#111827]">{item.studentName}</strong>
                        <span className="text-[#D1D5DB]">·</span>
                        <span className="font-semibold text-[#0F766E]">{item.examLabel}</span>
                        <span className="text-[#D1D5DB]">·</span>
                        <span className="font-bold text-[#D97706]">{item.actionType}</span>
                      </div>
                      <p className="text-[#111827]">{item.reason}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6B7280] tabular-nums">
                        <span>Oluşturma: {item.createdDate}</span>
                        <span>·</span>
                        <span>Son İşlem: {item.lastActionDate}</span>
                        <span>·</span>
                        <span className="text-[#0F766E] font-medium">{item.recommendedStep}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (item.studentId && item.studentId !== student.id) {
                          onSelectStudent?.(item.studentId);
                        }
                        setSelectedStudentId(item.studentId);
                        setDetailTab(item.targetTab);
                        setActionModalKind(null);
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      İncele & Aç <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
