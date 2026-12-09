import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  FileText,
  HardDrive,
  HelpCircle,
  MessageSquare,
  Paperclip,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  StudentProfile,
  StudyLog,
  StudyProof,
  StudyTask,
  StudyTaskStatus,
} from '../../types';
import type { StudySubjectDefinition } from '../../config/exams';
import {
  BulkCleanupCandidateItem,
  BulkCleanupExecutionResult,
  SafeDeleteResult,
  StorageObjectSizeEstimate,
  estimateStorageObjectsSizes,
} from '../../services/supabasePersistence';
import { UserAvatar } from '../UserAvatar';
import {
  PortfolioFilterBar,
  PortfolioFilterState,
  createDefaultPortfolioFilterState,
  matchesPortfolioDateRange,
  matchesPortfolioStudentFilter,
} from './PortfolioFilterBar';

interface CoachStudyReviewSectionProps {
  student?: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  tasks?: StudyTask[];
  portfolioStudyLogs?: StudyLog[];
  portfolioProofs?: StudyProof[];
  portfolioTasks?: StudyTask[];
  subjects: StudySubjectDefinition[];
  isAdminView?: boolean;
  coaches?: Array<{ id: string; full_name: string }>;
  onSelectStudent?: (studentId: string) => void;
  onOpenStudent360?: (studentId: string) => void;
  initialTab?: ReviewDeskTab;
  onConsumeInitialTab?: () => void;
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
  onReviewTask?: (
    taskId: string,
    status: StudyTaskStatus,
    coachNote: string,
    targetStudentId?: string
  ) => { ok: boolean; message?: string };
  onDeleteProof?: (proofId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onDeleteStudyLog?: (logId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onBulkClearAttachments?: (
    items: BulkCleanupCandidateItem[]
  ) => Promise<BulkCleanupExecutionResult>;
  onBulkDeleteRecords?: (
    items: BulkCleanupCandidateItem[]
  ) => Promise<BulkCleanupExecutionResult>;
  hasMoreStudyLogs?: boolean;
  loadingMoreStudyLogs?: boolean;
  onLoadMoreStudyLogs?: () => void;
  pendingCleanupsCount?: number;
  onRetryPendingCleanups?: () => Promise<void>;
  onExportStudyPdf?: () => void;
  onRefreshStudyLogs?: () => Promise<void> | void;
}

export type ReviewDeskTab =
  | 'pending_proofs'
  | 'all_logs'
  | 'approved'
  | 'revision'
  | 'help_requests';

interface UnifiedReviewRow {
  rowKey: string;
  kind: 'proof' | 'task_proof' | 'study_log';
  rawId: string;
  studentId: string;
  studentName: string;
  studentAvatar?: string;
  examScopeLabel: string;
  subject: string;
  title: string;
  topic: string;
  solvedQuestions: number;
  durationMinutes: number;
  dateStr: string;
  sortTimestamp: string;
  timeLabel: string;
  statusLabel: string;
  normalizedStatus: 'pending' | 'approved' | 'revision' | 'help' | 'other';
  isProofItem: boolean;
  isHelpRequest: boolean;
  mediaUrl?: string;
  xpEarned: number;
  coachNote: string;
  studentNote: string;
  sourceProof?: StudyProof;
  sourceLog?: StudyLog;
  sourceTask?: StudyTask;
}

const PAGE_SIZE = 20;

function isPdfAttachment(url?: string, title?: string): boolean {
  const lowerUrl = (url || '').toLowerCase();
  const lowerTitle = (title || '').toLowerCase();
  return (
    lowerUrl.startsWith('data:application/pdf') ||
    lowerUrl.includes('.pdf') ||
    lowerTitle.endsWith('.pdf')
  );
}

function formatExamFieldLabel(st?: Partial<StudentProfile>): string {
  const exam = st?.exam_type || 'YKS';
  if (exam !== 'YKS' || !st?.ayt_field) return exam;
  const fieldLabels: Record<string, string> = {
    sayisal: 'YKS Sayısal',
    esit_agirlik: 'YKS Eşit Ağırlık',
    sozel: 'YKS Sözel',
    dil: 'YKS Dil',
  };
  return fieldLabels[st.ayt_field] || 'YKS';
}

function formatDateTimeLabel(dateStr: string, iso?: string): string {
  const cleanDate = dateStr ? dateStr.slice(0, 10).split('-').reverse().join('.') : '—';
  if (iso && iso.includes('T')) {
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) {
      const hhmm = parsed.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      return `${cleanDate} · ${hhmm}`;
    }
  }
  return cleanDate;
}

function formatStorageBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'Hesaplanamıyor (Storage metaverisi sınırlı)';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CoachStudyReviewSection({
  student,
  coachStudents = [],
  studyLogs,
  proofs,
  tasks = [],
  portfolioStudyLogs,
  portfolioProofs,
  portfolioTasks,
  subjects,
  isAdminView = false,
  coaches = [],
  onSelectStudent,
  onOpenStudent360,
  initialTab,
  onConsumeInitialTab,
  onReviewProof,
  onReviewStudyLog,
  onReviewTask,
  onDeleteProof,
  onDeleteStudyLog,
  onBulkClearAttachments,
  onBulkDeleteRecords,
  hasMoreStudyLogs = false,
  loadingMoreStudyLogs = false,
  onLoadMoreStudyLogs,
  pendingCleanupsCount = 0,
  onRetryPendingCleanups,
  onExportStudyPdf,
  onRefreshStudyLogs,
}: CoachStudyReviewSectionProps) {
  const [filter, setFilter] = useState<PortfolioFilterState>(() =>
    createDefaultPortfolioFilterState()
  );
  const [activeTab, setActiveTab] = useState<ReviewDeskTab>(initialTab || 'all_logs');
  const [proofSubMode, setProofSubMode] = useState<'pending' | 'all'>('pending');
  const [approvedSubMode, setApprovedSubMode] = useState<'study_logs' | 'proofs'>('study_logs');
  const [revisionSubMode, setRevisionSubMode] = useState<'proofs' | 'records'>('proofs');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [recentQuickFilter, setRecentQuickFilter] = useState<'all' | 'today' | '7d'>('all');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      if (initialTab === 'pending_proofs') setProofSubMode('pending');
      setSelectedKeys(new Set());
      setCurrentPage(1);
      onConsumeInitialTab?.();
    }
  }, [initialTab, onConsumeInitialTab]);

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [batchNote, setBatchNote] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [retryingCleanup, setRetryingCleanup] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
    details?: string[];
  } | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    kind: 'log' | 'proof';
    id: string;
    studentId: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [inspectRow, setInspectRow] = useState<UnifiedReviewRow | null>(null);

  const [bulkConfirmModal, setBulkConfirmModal] = useState<{
    mode: 'attachments_only' | 'records_and_attachments';
    rows: UnifiedReviewRow[];
    candidates: BulkCleanupCandidateItem[];
    affectedStudents: string[];
    studyLogsCount: number;
    proofsCount: number;
    taskProofsCount: number;
    uniqueUrlsCount: number;
    skippedProtectedTaskCount: number;
  } | null>(null);
  const [sizeEstimate, setSizeEstimate] = useState<StorageObjectSizeEstimate | null>(null);
  const [estimatingSize, setEstimatingSize] = useState(false);
  const [bulkProcessing, setBulkProcessing] = useState(false);

  const authorizedStudents = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile>>();
    coachStudents.forEach((cs) => {
      if (cs.id) map.set(cs.id, cs);
    });
    if (student?.id && !map.has(student.id)) {
      map.set(student.id, student);
    }
    return Array.from(map.values());
  }, [coachStudents, student]);

  const studentById = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile>>();
    authorizedStudents.forEach((s) => {
      if (s.id) map.set(s.id, s);
    });
    return map;
  }, [authorizedStudents]);

  const allProofs = useMemo(() => {
    const map = new Map<string, StudyProof>();
    (portfolioProofs || []).forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    proofs.forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    const allowedIds = new Set(authorizedStudents.map((s) => s.id).filter(Boolean));
    const merged = Array.from(map.values());
    return allowedIds.size > 0
      ? merged.filter((p) => !p.student_id || allowedIds.has(p.student_id))
      : merged;
  }, [portfolioProofs, proofs, authorizedStudents]);

  const allStudyLogs = useMemo(() => {
    const map = new Map<string, StudyLog>();
    (portfolioStudyLogs || []).forEach((l) => {
      if (l?.id) map.set(l.id, l);
    });
    studyLogs.forEach((l) => {
      if (l?.id) map.set(l.id, l);
    });
    const allowedIds = new Set(authorizedStudents.map((s) => s.id).filter(Boolean));
    const merged = Array.from(map.values());
    return allowedIds.size > 0
      ? merged.filter((l) => !l.student_id || allowedIds.has(l.student_id))
      : merged;
  }, [portfolioStudyLogs, studyLogs, authorizedStudents]);

  const allTasks = useMemo(() => {
    const map = new Map<string, StudyTask>();
    (portfolioTasks || []).forEach((t) => {
      if (t?.id) map.set(t.id, t);
    });
    tasks.forEach((t) => {
      if (t?.id) map.set(t.id, t);
    });
    const allowedIds = new Set(authorizedStudents.map((s) => s.id).filter(Boolean));
    const merged = Array.from(map.values());
    return allowedIds.size > 0
      ? merged.filter((t) => !t.student_id || allowedIds.has(t.student_id))
      : merged;
  }, [portfolioTasks, tasks, authorizedStudents]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const sevenDaysAgoIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  }, []);

  const unifiedRows = useMemo<UnifiedReviewRow[]>(() => {
    const rows: UnifiedReviewRow[] = [];

    for (const p of allProofs) {
      const sid = p.student_id || student?.id || '';
      const st = studentById.get(sid) || student;
      const hasAttachment = Boolean(p.image_url && p.image_url.trim().length > 0);
      const normalizedStatus: UnifiedReviewRow['normalizedStatus'] =
        p.status === 'Onaylandı'
          ? 'approved'
          : p.status === 'Revizyon'
          ? 'revision'
          : 'pending';
      rows.push({
        rowKey: `proof:${p.id}`,
        kind: 'proof',
        rawId: p.id,
        studentId: sid,
        studentName: st?.full_name || 'Öğrenci',
        studentAvatar: st?.avatar_url,
        examScopeLabel: formatExamFieldLabel(st),
        subject: p.subject,
        title: p.title,
        topic: p.topic || 'Çalışma Kanıtı',
        solvedQuestions: 0,
        durationMinutes: 0,
        dateStr: (p.date || todayIso).slice(0, 10),
        sortTimestamp: p.created_at || p.date || todayIso,
        timeLabel: formatDateTimeLabel(p.date || todayIso, p.created_at),
        statusLabel: p.status || 'İnceleniyor',
        normalizedStatus,
        isProofItem: hasAttachment,
        isHelpRequest: false,
        mediaUrl: hasAttachment ? p.image_url : undefined,
        xpEarned: p.xp_earned || 0,
        coachNote: p.coach_note || '',
        studentNote: p.topic || '',
        sourceProof: p,
      });
    }

    for (const t of allTasks) {
      const hasAttachment = Boolean(t.proof_image_url && t.proof_image_url.trim().length > 0);
      const isHelp =
        t.status === 'Yardım istendi' || t.student_feedback === 'Yardım istiyorum';
      const isTaskRev = t.status === 'Revizyon' || t.status === 'Revizyon istendi';
      const isTaskApproved = t.status === 'Onaylandı';

      if (!hasAttachment && !isHelp && !isTaskRev) {
        continue;
      }

      const sid = t.student_id || student?.id || '';
      const st = studentById.get(sid) || student;
      const normalizedStatus: UnifiedReviewRow['normalizedStatus'] = isHelp
        ? 'help'
        : isTaskApproved
        ? 'approved'
        : isTaskRev
        ? 'revision'
        : hasAttachment
        ? 'pending'
        : 'other';

      rows.push({
        rowKey: `task:${t.id}`,
        kind: 'task_proof',
        rawId: t.id,
        studentId: sid,
        studentName: st?.full_name || 'Öğrenci',
        studentAvatar: st?.avatar_url,
        examScopeLabel: formatExamFieldLabel(st),
        subject: t.subject,
        title: t.title,
        topic: t.topic || t.subtopic || 'Koç Görevi',
        solvedQuestions: t.solved_questions ?? t.target_questions ?? 0,
        durationMinutes: t.duration_minutes || 0,
        dateStr: (t.proof_submitted_at || t.due_date || todayIso).slice(0, 10),
        sortTimestamp: t.proof_submitted_at || t.updated_at || t.due_date || todayIso,
        timeLabel: formatDateTimeLabel(
          t.proof_submitted_at || t.due_date || todayIso,
          t.proof_submitted_at
        ),
        statusLabel: isHelp ? 'Yardım istendi' : t.status || 'Kanıt Gönderildi',
        normalizedStatus,
        isProofItem: hasAttachment,
        isHelpRequest: isHelp,
        mediaUrl: hasAttachment ? t.proof_image_url : undefined,
        xpEarned: t.xpAwarded ? t.xp_reward ?? 50 : 0,
        coachNote: t.coach_note || '',
        studentNote: t.proof_note || t.student_feedback_note || t.description || '',
        sourceTask: t,
      });
    }

    for (const l of allStudyLogs) {
      const sid = l.student_id || student?.id || '';
      const st = studentById.get(sid) || student;
      const hasAttachment = Boolean(l.proof_image_url && l.proof_image_url.trim().length > 0);
      const normalizedStatus: UnifiedReviewRow['normalizedStatus'] =
        l.review_status === 'Onaylandı'
          ? 'approved'
          : l.review_status === 'Revizyon'
          ? 'revision'
          : 'pending';

      rows.push({
        rowKey: `log:${l.id}`,
        kind: 'study_log',
        rawId: l.id,
        studentId: sid,
        studentName: st?.full_name || 'Öğrenci',
        studentAvatar: st?.avatar_url,
        examScopeLabel: formatExamFieldLabel(st),
        subject: l.subject,
        title: l.title || `${l.subject} Çalışması`,
        topic: l.topic || '',
        solvedQuestions: l.solved_questions || 0,
        durationMinutes: l.duration_minutes || 0,
        dateStr: (l.date || l.created_at || todayIso).slice(0, 10),
        sortTimestamp: l.created_at || l.date || todayIso,
        timeLabel:
          l.start_time && l.end_time
            ? `${formatDateTimeLabel(l.date)} (${l.start_time}–${l.end_time})`
            : formatDateTimeLabel(l.date, l.created_at),
        statusLabel: l.review_status || 'İnceleniyor',
        normalizedStatus,
        isProofItem: false,
        isHelpRequest: false,
        mediaUrl: hasAttachment ? l.proof_image_url : undefined,
        xpEarned: l.xp_earned || 0,
        coachNote: l.coach_feedback || '',
        studentNote: l.notes || '',
        sourceLog: l,
      });
    }

    return rows;
  }, [allProofs, allTasks, allStudyLogs, studentById, student, todayIso]);

  const scopedRows = useMemo(() => {
    const q = filter.searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      const st = studentById.get(row.studentId) || student;
      if (!matchesPortfolioStudentFilter(st, filter)) return false;
      if (!matchesPortfolioDateRange(row.dateStr, filter)) return false;
      if (subjectFilter !== 'all' && row.subject !== subjectFilter) return false;
      if (recentQuickFilter === 'today' && row.dateStr !== todayIso) return false;
      if (recentQuickFilter === '7d' && row.dateStr < sevenDaysAgoIso) return false;
      if (filter.itemStatus !== 'all') {
        if (filter.itemStatus === 'pending' && row.normalizedStatus !== 'pending') return false;
        if (filter.itemStatus === 'approved' && row.normalizedStatus !== 'approved') return false;
        if (filter.itemStatus === 'revision' && row.normalizedStatus !== 'revision') return false;
        if (filter.itemStatus === 'help' && !row.isHelpRequest) return false;
      }
      if (q) {
        const hay = `${row.studentName} ${row.examScopeLabel} ${row.subject} ${row.title} ${row.topic} ${row.studentNote} ${row.coachNote}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    unifiedRows,
    studentById,
    student,
    filter,
    subjectFilter,
    recentQuickFilter,
    todayIso,
    sevenDaysAgoIso,
  ]);

  // Strict separation: Study Logs (akademik çalışma kaydı) vs Proof Attachments (dosya/görsel eki)
  const kpis = useMemo(() => {
    const totalStudyLogsCount = scopedRows.filter((r) => r.kind === 'study_log').length;
    const approvedStudyLogsCount = scopedRows.filter(
      (r) => r.kind === 'study_log' && r.normalizedStatus === 'approved'
    ).length;
    const pendingStudyLogsCount = scopedRows.filter(
      (r) => r.kind === 'study_log' && r.normalizedStatus === 'pending'
    ).length;
    const revisionStudyLogsCount = scopedRows.filter(
      (r) => r.kind === 'study_log' && r.normalizedStatus === 'revision'
    ).length;
    const reviewedStudyLogsCount = totalStudyLogsCount - pendingStudyLogsCount;

    const totalProofsCount = scopedRows.filter((r) => r.isProofItem).length;
    const approvedProofsCount = scopedRows.filter(
      (r) => r.isProofItem && r.normalizedStatus === 'approved'
    ).length;
    const pendingProofsCount = scopedRows.filter(
      (r) => r.isProofItem && r.normalizedStatus === 'pending'
    ).length;
    const revisionProofsCount = scopedRows.filter(
      (r) => r.isProofItem && r.normalizedStatus === 'revision'
    ).length;
    const revisionNonProofRecordsCount = scopedRows.filter(
      (r) => !r.isProofItem && r.normalizedStatus === 'revision'
    ).length;

    const helpWaitingCount = scopedRows.filter((r) => r.isHelpRequest).length;

    return {
      totalStudyLogsCount,
      reviewedStudyLogsCount,
      approvedStudyLogsCount,
      pendingStudyLogsCount,
      revisionStudyLogsCount,
      totalProofsCount,
      approvedProofsCount,
      pendingProofsCount,
      revisionProofsCount,
      revisionNonProofRecordsCount,
      helpWaitingCount,
    };
  }, [scopedRows]);

  const displayedRows = useMemo(() => {
    let list: UnifiedReviewRow[] = [];
    if (activeTab === 'all_logs') {
      list = scopedRows.filter((r) => r.kind === 'study_log');
      return [...list].sort((a, b) => b.sortTimestamp.localeCompare(a.sortTimestamp));
    }
    if (activeTab === 'pending_proofs') {
      list =
        proofSubMode === 'pending'
          ? scopedRows.filter((r) => r.isProofItem && r.normalizedStatus === 'pending')
          : scopedRows.filter((r) => r.isProofItem);
      return [...list].sort((a, b) =>
        proofSubMode === 'pending'
          ? a.sortTimestamp.localeCompare(b.sortTimestamp)
          : b.sortTimestamp.localeCompare(a.sortTimestamp)
      );
    }
    if (activeTab === 'approved') {
      list =
        approvedSubMode === 'study_logs'
          ? scopedRows.filter((r) => r.kind === 'study_log' && r.normalizedStatus === 'approved')
          : scopedRows.filter((r) => r.isProofItem && r.normalizedStatus === 'approved');
      return [...list].sort((a, b) => b.sortTimestamp.localeCompare(a.sortTimestamp));
    }
    if (activeTab === 'revision') {
      list =
        revisionSubMode === 'proofs'
          ? scopedRows.filter((r) => r.isProofItem && r.normalizedStatus === 'revision')
          : scopedRows.filter((r) => !r.isProofItem && r.normalizedStatus === 'revision');
      return [...list].sort((a, b) => b.sortTimestamp.localeCompare(a.sortTimestamp));
    }
    list = scopedRows.filter((r) => r.isHelpRequest);
    return [...list].sort((a, b) => a.sortTimestamp.localeCompare(b.sortTimestamp));
  }, [scopedRows, activeTab, proofSubMode, approvedSubMode, revisionSubMode]);

  const totalPages = Math.max(1, Math.ceil(displayedRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return displayedRows.slice(start, start + PAGE_SIZE);
  }, [displayedRows, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    proofSubMode,
    approvedSubMode,
    revisionSubMode,
    filter,
    subjectFilter,
    recentQuickFilter,
  ]);

  // Safety invariant: never retain off-scope or hidden selections when filters/tabs change
  useEffect(() => {
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev;
      const validKeys = new Set(displayedRows.map((r) => r.rowKey));
      let removedCount = 0;
      const next = new Set<string>();
      prev.forEach((k) => {
        if (validKeys.has(k)) next.add(k);
        else removedCount += 1;
      });
      if (removedCount === 0) return prev;
      setSelectionNotice(
        `Filtre veya sekme değiştiği için görünmeyen ${removedCount} kayıt güvenlik nedeniyle seçimden çıkarıldı.`
      );
      return next;
    });
  }, [displayedRows]);

  const selectedRows = useMemo(
    () => displayedRows.filter((r) => selectedKeys.has(r.rowKey)),
    [displayedRows, selectedKeys]
  );

  const selectedWithMediaCount = useMemo(
    () => selectedRows.filter((r) => Boolean(r.mediaUrl) || r.kind === 'proof').length,
    [selectedRows]
  );

  const selectedDeletableRecordsCount = useMemo(
    () => selectedRows.filter((r) => r.kind === 'study_log' || r.kind === 'proof').length,
    [selectedRows]
  );

  const selectedOnCurrentPageCount = useMemo(
    () => paginatedRows.filter((r) => selectedKeys.has(r.rowKey)).length,
    [paginatedRows, selectedKeys]
  );

  const allPageSelected =
    paginatedRows.length > 0 && paginatedRows.every((r) => selectedKeys.has(r.rowKey));
  const allFilteredSelected =
    displayedRows.length > 0 && displayedRows.every((r) => selectedKeys.has(r.rowKey));

  const hasExtraOrBarFilters =
    filter.studentId !== 'all' ||
    filter.searchQuery.trim() !== '' ||
    filter.examType !== 'all' ||
    filter.aytField !== 'all' ||
    filter.activeStatus !== 'all' ||
    filter.gradeLevel !== 'all' ||
    filter.coachId !== 'all' ||
    filter.itemStatus !== 'all' ||
    filter.leagueName !== 'all' ||
    filter.dateFrom !== '' ||
    filter.dateTo !== '' ||
    subjectFilter !== 'all' ||
    recentQuickFilter !== 'all';

  const subjectOptions = useMemo(() => {
    const set = new Set<string>(subjects.map((s) => s.name));
    unifiedRows.forEach((r) => {
      if (r.subject) set.add(r.subject);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [subjects, unifiedRows]);

  const showBanner = (
    type: 'success' | 'warning' | 'error',
    text: string,
    details?: string[]
  ) => {
    setStatusBanner({ type, text, details });
    setTimeout(() => setStatusBanner(null), 6500);
  };

  const handleRefreshClick = async () => {
    if (!onRefreshStudyLogs || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshStudyLogs();
      showBanner('success', 'Tüm öğrenci çalışma kayıtları ve kanıtlar sunucudan güncellendi.');
    } catch {
      showBanner('error', 'Kayıtlar yenilenemedi. Lütfen tekrar deneyin.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSingleAction = (
    row: UnifiedReviewRow,
    action: 'Onaylandı' | 'Revizyon',
    customNote?: string
  ) => {
    const note = (customNote ?? noteDrafts[row.rowKey] ?? row.coachNote ?? '').trim();
    if (row.kind === 'proof') {
      onReviewProof(row.rawId, action, note, row.studentId);
      showBanner(
        action === 'Onaylandı' ? 'success' : 'warning',
        action === 'Onaylandı'
          ? `${row.studentName} · kanıt onaylandı.`
          : `${row.studentName} · revizyon notu iletildi.`
      );
      return;
    }
    if (row.kind === 'task_proof') {
      if (!onReviewTask) return;
      const targetStatus: StudyTaskStatus =
        action === 'Onaylandı' ? 'Onaylandı' : 'Revizyon istendi';
      const res = onReviewTask(row.rawId, targetStatus, note, row.studentId);
      showBanner(res.ok ? 'success' : 'error', res.message || 'Görev güncellendi.');
      return;
    }
    onReviewStudyLog(row.rawId, action, note, row.studentId);
    showBanner(
      action === 'Onaylandı' ? 'success' : 'warning',
      `${row.studentName} · çalışma kaydı "${action}" olarak işaretlendi.`
    );
  };

  const handleSaveNoteOnly = (row: UnifiedReviewRow) => {
    const note = (noteDrafts[row.rowKey] ?? row.coachNote ?? '').trim();
    if (!note) {
      showBanner('warning', 'Lütfen açıklama metni yazın.');
      return;
    }
    if (row.kind === 'proof') {
      const curStatus = row.sourceProof?.status === 'Onaylandı' ? 'Onaylandı' : 'Revizyon';
      onReviewProof(row.rawId, curStatus, note, row.studentId);
    } else if (row.kind === 'task_proof' && onReviewTask && row.sourceTask) {
      onReviewTask(row.rawId, row.sourceTask.status || 'İnceleme bekliyor', note, row.studentId);
    } else if (row.kind === 'study_log' && row.sourceLog) {
      const st = row.sourceLog.review_status === 'Onaylandı' ? 'Onaylandı' : 'Revizyon';
      onReviewStudyLog(row.rawId, st, note, row.studentId);
    }
    showBanner('success', `${row.studentName} için koç açıklaması kaydedildi.`);
  };

  const toggleSelectRow = (rowKey: string) => {
    setSelectionNotice(null);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const handleToggleSelectCurrentPage = () => {
    setSelectionNotice(null);
    const pageKeys = paginatedRows.map((r) => r.rowKey);
    if (pageKeys.length === 0) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageKeys.forEach((k) => next.delete(k));
      } else {
        pageKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const handleToggleSelectAllFiltered = () => {
    setSelectionNotice(null);
    const filteredKeys = displayedRows.map((r) => r.rowKey);
    if (filteredKeys.length === 0) return;
    if (allFilteredSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(filteredKeys));
    }
  };

  const handleBatchReview = (action: 'Onaylandı' | 'Revizyon') => {
    if (selectedRows.length === 0) return;
    let processed = 0;
    let skipped = 0;

    for (const row of selectedRows) {
      if (action === 'Onaylandı' && row.normalizedStatus === 'approved') {
        skipped += 1;
        continue;
      }
      const note = batchNote.trim() || noteDrafts[row.rowKey] || row.coachNote || '';
      if (row.kind === 'proof') {
        onReviewProof(row.rawId, action, note, row.studentId);
        processed += 1;
      } else if (row.kind === 'task_proof' && onReviewTask) {
        const res = onReviewTask(
          row.rawId,
          action === 'Onaylandı' ? 'Onaylandı' : 'Revizyon istendi',
          note,
          row.studentId
        );
        if (res.ok) processed += 1;
        else skipped += 1;
      } else if (row.kind === 'study_log') {
        onReviewStudyLog(row.rawId, action, note, row.studentId);
        processed += 1;
      }
    }

    setSelectedKeys(new Set());
    setBatchNote('');
    showBanner(
      processed > 0 ? 'success' : 'warning',
      `${processed} kayıt "${action}" olarak işlendi${
        skipped > 0 ? ` (${skipped} kayıt zaten onaylı veya uygun olmadığı için atlandı)` : ''
      }.`
    );
  };

  const openBulkCleanupModal = (mode: 'attachments_only' | 'records_and_attachments') => {
    if (selectedRows.length === 0) return;

    const targetRows =
      mode === 'attachments_only'
        ? selectedRows.filter((r) => Boolean(r.mediaUrl) || r.kind === 'proof')
        : selectedRows.filter((r) => r.kind === 'study_log' || r.kind === 'proof');

    const skippedProtectedTaskCount =
      mode === 'records_and_attachments'
        ? selectedRows.filter((r) => r.kind === 'task_proof').length
        : 0;

    if (targetRows.length === 0) {
      showBanner(
        'warning',
        mode === 'attachments_only'
          ? 'Seçili kayıtlarda temizlenebilecek görsel veya PDF eki bulunamadı.'
          : 'Seçili satırlar yalnızca koç görevi içeriyor; görev kayıtları korunur. Yalnızca kanıt ekini temizlemek için "Yalnızca Ekleri Temizle" seçeneğini kullanın.'
      );
      return;
    }

    const candidates: BulkCleanupCandidateItem[] = targetRows.map((r) => ({
      rowKey: r.rowKey,
      kind: r.kind,
      rawId: r.rawId,
      studentId: r.studentId,
      label: `${r.studentName} · ${r.subject} · ${r.title}`,
      mediaUrl: r.mediaUrl,
    }));

    const affectedStudents = Array.from(
      new Set(targetRows.map((r) => r.studentName).filter(Boolean))
    );
    const uniqueUrls = Array.from(
      new Set(targetRows.map((r) => r.mediaUrl?.trim()).filter((u): u is string => Boolean(u)))
    );

    setBulkConfirmModal({
      mode,
      rows: targetRows,
      candidates,
      affectedStudents,
      studyLogsCount: targetRows.filter((r) => r.kind === 'study_log').length,
      proofsCount: targetRows.filter((r) => r.kind === 'proof').length,
      taskProofsCount: targetRows.filter((r) => r.kind === 'task_proof').length,
      uniqueUrlsCount: uniqueUrls.length,
      skippedProtectedTaskCount,
    });

    setSizeEstimate(null);
    if (uniqueUrls.length > 0) {
      setEstimatingSize(true);
      void estimateStorageObjectsSizes(uniqueUrls)
        .then((est) => setSizeEstimate(est))
        .catch(() => setSizeEstimate(null))
        .finally(() => setEstimatingSize(false));
    } else {
      setEstimatingSize(false);
    }
  };

  const executeBulkCleanup = async () => {
    if (!bulkConfirmModal || bulkProcessing) return;
    setBulkProcessing(true);
    try {
      const handler =
        bulkConfirmModal.mode === 'attachments_only'
          ? onBulkClearAttachments
          : onBulkDeleteRecords;

      if (!handler) {
        showBanner('error', 'Toplu temizlik işleyicisi kullanılamıyor.');
        return;
      }

      const res = await handler(bulkConfirmModal.candidates);

      const succeededIds = new Set<string>([
        ...res.updatedLogIds.map((id) => `log:${id}`),
        ...res.deletedLogIds.map((id) => `log:${id}`),
        ...res.updatedProofIds.map((id) => `proof:${id}`),
        ...res.deletedProofIds.map((id) => `proof:${id}`),
        ...res.clearedTaskIds.map((id) => `task:${id}`),
      ]);

      setSelectedKeys((prev) => {
        const next = new Set(prev);
        succeededIds.forEach((k) => next.delete(k));
        return next;
      });

      const detailLines = res.failures.slice(0, 5).map((f) => `${f.label}: ${f.reason}`);

      if (res.dbFailedCount === 0 && res.storageFailedCount === 0) {
        showBanner(
          'success',
          bulkConfirmModal.mode === 'attachments_only'
            ? `${res.dbSucceededCount} kaydın eki temizlendi. ${res.storageDeletedCount} Storage dosyası kaldırıldı${
                res.storagePreservedCount > 0
                  ? `, ${res.storagePreservedCount} dosya başka kayıtlarda kullanıldığı için korundu`
                  : ''
              }.`
            : `${res.dbSucceededCount} kayıt kalıcı olarak silindi. ${res.storageDeletedCount} Storage dosyası kaldırıldı${
                res.storagePreservedCount > 0
                  ? `, ${res.storagePreservedCount} dosya başka kayıtlarda kullanıldığı için korundu`
                  : ''
              }.`
        );
      } else if (res.dbSucceededCount > 0) {
        showBanner(
          'warning',
          `Kısmi tamamlandı: ${res.dbSucceededCount} başarılı, ${res.dbFailedCount} kayıt başarısız. Storage: ${res.storageDeletedCount} silindi, ${res.storageFailedCount} başarısız.`,
          detailLines
        );
      } else {
        showBanner(
          'error',
          res.error || 'Seçilen kayıtlar temizlenemedi. Yetki veya bağlantı durumunu kontrol edin.',
          detailLines
        );
      }
    } finally {
      setBulkProcessing(false);
      setBulkConfirmModal(null);
    }
  };

  const confirmDelete = async () => {
    if (!confirmDeleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res =
        confirmDeleteTarget.kind === 'proof' && onDeleteProof
          ? await onDeleteProof(confirmDeleteTarget.id, confirmDeleteTarget.studentId)
          : confirmDeleteTarget.kind === 'log' && onDeleteStudyLog
          ? await onDeleteStudyLog(confirmDeleteTarget.id, confirmDeleteTarget.studentId)
          : { ok: false, error: 'Silme işlemi desteklenmiyor.' };
      if (!res.ok) {
        showBanner('error', res.error || 'Kayıt silinemedi.');
      } else {
        showBanner('success', `"${confirmDeleteTarget.label}" kalıcı olarak silindi.`);
      }
    } finally {
      setDeleting(false);
      setConfirmDeleteTarget(null);
    }
  };

  const switchTab = (nextTab: ReviewDeskTab) => {
    setActiveTab(nextTab);
    setSelectedKeys(new Set());
    setSelectionNotice(null);
  };

  return (
    <div className="space-y-5">
      {/* 1. Title & Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Çalışma & Kanıt Onayı Merkezi
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Akademik çalışma kayıtları ile görsel/PDF kanıt dosyaları ayrı ayrı sayılır ve güvenle yönetilir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onRefreshStudyLogs && (
            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={refreshing}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#0F766E] ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>{refreshing ? 'Yenileniyor...' : 'Sunucudan Yenile'}</span>
            </button>
          )}
          {onExportStudyPdf && (
            <button
              type="button"
              onClick={onExportStudyPdf}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Çalışma PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Banners */}
      {statusBanner && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl border text-xs font-medium space-y-1.5 ${
            statusBanner.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : statusBanner.type === 'warning'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <span>{statusBanner.text}</span>
            <button type="button" onClick={() => setStatusBanner(null)} className="p-1">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {statusBanner.details && statusBanner.details.length > 0 && (
            <ul className="list-disc pl-5 text-[11px] opacity-90 space-y-0.5">
              {statusBanner.details.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {pendingCleanupsCount > 0 && onRetryPendingCleanups && (
        <div className="px-4 py-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
          <span>
            Depolamada temizlenmeyi bekleyen {pendingCleanupsCount} dosya var.
          </span>
          <button
            type="button"
            disabled={retryingCleanup}
            onClick={async () => {
              setRetryingCleanup(true);
              try {
                await onRetryPendingCleanups();
              } finally {
                setRetryingCleanup(false);
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-[#D97706] text-white font-semibold text-xs"
          >
            {retryingCleanup ? 'Deneniyor...' : 'Temizliği Yeniden Dene'}
          </button>
        </div>
      )}

      {/* 2. Strictly Separated KPIs: 4 Study Log Counters + 5 Proof & Help Counters */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Study Logs KPI Group */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Akademik Çalışma Kayıtları
            </span>
            <span className="text-[11px] text-[#64748B]">Ders, soru ve süre oturumları</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2.5 tabular-nums">
            <button
              type="button"
              onClick={() => switchTab('all_logs')}
              className={`text-left rounded-xl border p-3 transition ${
                activeTab === 'all_logs'
                  ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Toplam Çalışma Kaydı</div>
              <div className="text-xl font-bold text-[#0F172A] mt-0.5">
                {kpis.totalStudyLogsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => switchTab('all_logs')}
              className="text-left rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB]/50 p-3 transition"
            >
              <div className="text-[11px] font-medium text-[#64748B]">İncelenen Çalışma Kaydı</div>
              <div className="text-xl font-bold text-[#2563EB] mt-0.5">
                {kpis.reviewedStudyLogsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setApprovedSubMode('study_logs');
                switchTab('approved');
              }}
              className={`text-left rounded-xl border p-3 transition ${
                activeTab === 'approved' && approvedSubMode === 'study_logs'
                  ? 'border-[#0F766E] bg-[#F0FDFA]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0F766E]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Onaylanan Çalışma Kaydı</div>
              <div className="text-xl font-bold text-[#0F766E] mt-0.5">
                {kpis.approvedStudyLogsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => switchTab('all_logs')}
              className="text-left rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#D97706]/50 p-3 transition"
            >
              <div className="text-[11px] font-medium text-[#64748B]">Bekleyen Çalışma Kaydı</div>
              <div className="text-xl font-bold text-[#D97706] mt-0.5">
                {kpis.pendingStudyLogsCount}
              </div>
            </button>
          </div>
        </div>

        {/* Proof Files & Help KPI Group */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
              Kanıt Dosyaları & Destek Talepleri
            </span>
            <span className="text-[11px] text-[#64748B]">
              Fotoğraf, ekran görüntüsü ve PDF ekleri
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 tabular-nums">
            <button
              type="button"
              onClick={() => {
                setProofSubMode('all');
                switchTab('pending_proofs');
              }}
              className={`text-left rounded-xl border p-3 transition ${
                activeTab === 'pending_proofs' && proofSubMode === 'all'
                  ? 'border-[#0F766E] bg-[#F0FDFA]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0F766E]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Toplam Kanıt Dosyası</div>
              <div className="text-xl font-bold text-[#0F172A] mt-0.5">
                {kpis.totalProofsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setApprovedSubMode('proofs');
                switchTab('approved');
              }}
              className={`text-left rounded-xl border p-3 transition ${
                activeTab === 'approved' && approvedSubMode === 'proofs'
                  ? 'border-[#0F766E] bg-[#F0FDFA]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0F766E]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Onaylanan Kanıt</div>
              <div className="text-xl font-bold text-[#0F766E] mt-0.5">
                {kpis.approvedProofsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setProofSubMode('pending');
                switchTab('pending_proofs');
              }}
              className={`text-left rounded-xl border p-3 transition ${
                activeTab === 'pending_proofs' && proofSubMode === 'pending'
                  ? 'border-[#D97706] bg-[#FFFBEB]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#D97706]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Bekleyen Kanıt</div>
              <div className="text-xl font-bold text-[#D97706] mt-0.5">
                {kpis.pendingProofsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setRevisionSubMode('proofs');
                switchTab('revision');
              }}
              className={`text-left rounded-xl border p-3 transition ${
                activeTab === 'revision' && revisionSubMode === 'proofs'
                  ? 'border-[#E11D48] bg-[#FFF1F2]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#E11D48]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Revizyon İstenen Kanıt</div>
              <div className="text-xl font-bold text-[#E11D48] mt-0.5">
                {kpis.revisionProofsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => switchTab('help_requests')}
              className={`text-left rounded-xl border p-3 transition col-span-2 sm:col-span-1 ${
                activeTab === 'help_requests'
                  ? 'border-[#7C3AED] bg-[#F5F3FF]'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#7C3AED]/50'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B]">Yardım İstekleri</div>
              <div className="text-xl font-bold text-[#7C3AED] mt-0.5">
                {kpis.helpWaitingCount}
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* 3. Unified Filter Center */}
      <PortfolioFilterBar
        filter={filter}
        onChange={(next) => {
          if (next.dateFrom !== filter.dateFrom || next.dateTo !== filter.dateTo) {
            if (next.dateFrom || next.dateTo) setRecentQuickFilter('all');
          }
          setFilter(next);
        }}
        onResetAll={() => {
          setSubjectFilter('all');
          setRecentQuickFilter('all');
        }}
        students={authorizedStudents}
        isAdminView={isAdminView}
        coaches={coaches}
        statusLabel="İnceleme Durumu"
        statusOptions={[
          { value: 'pending', label: 'Bekliyor / İnceleniyor' },
          { value: 'approved', label: 'Onaylandı' },
          { value: 'revision', label: 'Revizyon' },
          { value: 'help', label: 'Yardım İsteği' },
        ]}
        searchPlaceholder="Öğrenci, ders, konu veya açıklama ara..."
        resultSummary={`${displayedRows.length} kayıt gösteriliyor`}
        extraControls={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Branş Filtresi"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
            >
              <option value="all">Tüm Dersler</option>
              {subjectOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {(
                [
                  { id: 'all', label: 'Tüm Tarihler' },
                  { id: 'today', label: 'Bugün' },
                  { id: '7d', label: 'Son 7 Gün' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setRecentQuickFilter(opt.id);
                    if (opt.id !== 'all' && (filter.dateFrom || filter.dateTo)) {
                      setFilter((prev) => ({ ...prev, dateFrom: '', dateTo: '' }));
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    recentQuickFilter === opt.id
                      ? 'bg-white text-[#0F766E] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        }
      />

      {/* 4. Tabs, Sub-toggles, Selection & Safe Bulk Cleanup Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'all_logs',
                  label: `Çalışma Kayıtları (${kpis.totalStudyLogsCount})`,
                },
                {
                  id: 'pending_proofs',
                  label: `Kanıtlar (${kpis.totalProofsCount})`,
                },
                {
                  id: 'approved',
                  label: `Onaylananlar · ${kpis.approvedStudyLogsCount} çalışma / ${kpis.approvedProofsCount} kanıt`,
                },
                {
                  id: 'revision',
                  label: `Revizyon · ${kpis.revisionProofsCount} kanıt / ${kpis.revisionNonProofRecordsCount} kayıt`,
                },
                {
                  id: 'help_requests',
                  label: `Yardım İstekleri (${kpis.helpWaitingCount})`,
                },
              ] as Array<{ id: ReviewDeskTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition border tabular-nums ${
                  activeTab === tab.id
                    ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                    : 'bg-[#F8FAFC] border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>Onaylanan kanıta XP yalnızca 1 kez tanımlanır</span>
          </div>
        </div>

        {/* Sub-mode switcher to keep Çalışma Kaydı and Kanıt strictly separated inside tabs */}
        {(activeTab === 'pending_proofs' || activeTab === 'approved' || activeTab === 'revision') && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            {activeTab === 'pending_proofs' && (
              <>
                <span className="text-[11px] font-semibold text-[#475569]">
                  Kanıt Dosyası Görünümü:
                </span>
                <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      setProofSubMode('pending');
                      setSelectedKeys(new Set());
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      proofSubMode === 'pending'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Bekleyen Kanıtlar ({kpis.pendingProofsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProofSubMode('all');
                      setSelectedKeys(new Set());
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      proofSubMode === 'all'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Tüm Kanıt Dosyaları ({kpis.totalProofsCount})
                  </button>
                </div>
              </>
            )}

            {activeTab === 'approved' && (
              <>
                <span className="text-[11px] font-semibold text-[#475569]">
                  Onaylı Kayıt Türü (birleştirilmeden ayrı listelenir):
                </span>
                <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      setApprovedSubMode('study_logs');
                      setSelectedKeys(new Set());
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      approvedSubMode === 'study_logs'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Onaylanan Çalışma Kayıtları ({kpis.approvedStudyLogsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setApprovedSubMode('proofs');
                      setSelectedKeys(new Set());
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      approvedSubMode === 'proofs'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Onaylanan Kanıt Dosyaları ({kpis.approvedProofsCount})
                  </button>
                </div>
              </>
            )}

            {activeTab === 'revision' && (
              <>
                <span className="text-[11px] font-semibold text-[#475569]">
                  Revizyon Kayıt Türü:
                </span>
                <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      setRevisionSubMode('proofs');
                      setSelectedKeys(new Set());
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      revisionSubMode === 'proofs'
                        ? 'bg-[#E11D48] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Revizyon İstenen Kanıtlar ({kpis.revisionProofsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRevisionSubMode('records');
                      setSelectedKeys(new Set());
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                      revisionSubMode === 'records'
                        ? 'bg-[#0F172A] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Revizyon Çalışma / Görev ({kpis.revisionNonProofRecordsCount})
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {selectionNotice && (
          <div className="px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E] flex items-center justify-between gap-2">
            <span>{selectionNotice}</span>
            <button
              type="button"
              onClick={() => setSelectionNotice(null)}
              className="p-0.5 hover:text-[#0F172A]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Batch Selection, Review & Safe Bulk Cleanup Toolbar */}
        <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={paginatedRows.length === 0}
                onClick={handleToggleSelectCurrentPage}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 hover:border-[#0F766E] disabled:opacity-40 transition tabular-nums"
              >
                {allPageSelected ? (
                  <CheckSquare className="w-4 h-4 text-[#0F766E]" />
                ) : (
                  <Square className="w-4 h-4 text-[#64748B]" />
                )}
                <span>
                  {allPageSelected
                    ? `Bu Sayfayı Bırak (${paginatedRows.length})`
                    : `Bu Sayfadakileri Seç (${paginatedRows.length})`}
                </span>
              </button>

              {displayedRows.length > paginatedRows.length && (
                <button
                  type="button"
                  onClick={handleToggleSelectAllFiltered}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#2563EB] inline-flex items-center gap-1.5 hover:border-[#2563EB] transition tabular-nums"
                >
                  {allFilteredSelected ? (
                    <CheckSquare className="w-4 h-4" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                  <span>
                    {allFilteredSelected
                      ? 'Tüm Seçimi Kaldır'
                      : `Filtreye Uyan Tümünü Seç (${displayedRows.length})`}
                  </span>
                </button>
              )}

              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKeys(new Set());
                    setSelectionNotice(null);
                  }}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#64748B] hover:text-[#0F172A] hover:bg-white transition"
                >
                  Seçimi Temizle
                </button>
              )}
            </div>

            <div className="text-xs font-semibold text-[#334155] tabular-nums">
              {selectedKeys.size > 0 ? (
                <span>
                  <strong className="text-[#0F766E]">{selectedKeys.size} kayıt seçili</strong>
                  {selectedKeys.size > selectedOnCurrentPageCount &&
                    ` (${selectedOnCurrentPageCount} bu sayfada, ${
                      selectedKeys.size - selectedOnCurrentPageCount
                    } diğer sayfalarda)`}
                </span>
              ) : (
                <span className="font-medium text-[#64748B]">
                  Toplu işlem veya güvenli temizlik için kayıt seçin
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-2.5 border-t border-[#E2E8F0]">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={batchNote}
                onChange={(e) => setBatchNote(e.target.value)}
                placeholder="Toplu açıklama / koç notu (opsiyonel)..."
                disabled={selectedKeys.size === 0}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white text-xs text-[#0F172A] w-full sm:w-64 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={selectedKeys.size === 0}
                onClick={() => handleBatchReview('Onaylandı')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Seçilenleri Onayla</span>
              </button>
              <button
                type="button"
                disabled={selectedKeys.size === 0}
                onClick={() => handleBatchReview('Revizyon')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Seçilenlere Revizyon İste</span>
              </button>
            </div>

            {(onBulkClearAttachments || onBulkDeleteRecords) && (
              <div className="flex flex-wrap items-center gap-2">
                {onBulkClearAttachments && (
                  <button
                    type="button"
                    disabled={selectedWithMediaCount === 0}
                    onClick={() => openBulkCleanupModal('attachments_only')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-[#FDE68A] text-[#B45309] hover:bg-[#FFFBEB] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 transition tabular-nums"
                    title="Çalışma ve görev kayıtlarını korur; yalnızca seçili fotoğraf/PDF eklerini ve kullanılmayan Storage dosyalarını siler."
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>
                      Yalnızca Ekleri Temizle
                      {selectedWithMediaCount > 0 ? ` (${selectedWithMediaCount})` : ''}
                    </span>
                  </button>
                )}
                {onBulkDeleteRecords && (
                  <button
                    type="button"
                    disabled={selectedDeletableRecordsCount === 0}
                    onClick={() => openBulkCleanupModal('records_and_attachments')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition tabular-nums"
                    title="Seçili çalışma kayıtlarını ve kanıtlarını, kullanılmayan Storage ekleriyle birlikte kalıcı olarak siler."
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      Kayıtları ve Ekleri Kalıcı Sil
                      {selectedDeletableRecordsCount > 0
                        ? ` (${selectedDeletableRecordsCount})`
                        : ''}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Empty State */}
        {displayedRows.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3 border border-dashed border-[#E2E8F0] rounded-2xl bg-[#F8FAFC]/60">
            <p className="text-sm font-semibold text-[#0F172A]">
              {activeTab === 'pending_proofs'
                ? proofSubMode === 'pending'
                  ? 'İnceleme bekleyen yüklü kanıt dosyası bulunmuyor'
                  : 'Seçili kapsamda kanıt dosyası bulunamadı'
                : activeTab === 'all_logs'
                ? 'Seçili kapsamda çalışma kaydı bulunamadı'
                : activeTab === 'approved'
                ? approvedSubMode === 'study_logs'
                  ? 'Onaylanmış çalışma kaydı bulunamadı'
                  : 'Onaylanmış kanıt dosyası bulunamadı'
                : activeTab === 'revision'
                ? 'Revizyon bekleyen kayıt bulunamadı'
                : 'Bekleyen yardım isteği bulunamadı'}
            </p>
            <p className="text-xs text-[#64748B] max-w-xl mx-auto">
              {hasExtraOrBarFilters
                ? 'Aktif filtreler bu sekmedeki kayıtları daraltıyor olabilir. Filtreleri temizleyebilir veya diğer sekmelere geçebilirsiniz.'
                : activeTab === 'pending_proofs' && proofSubMode === 'pending'
                ? `Öğrenciler tarafından yüklenip onay bekleyen görsel/PDF kanıt bulunmuyor (${kpis.totalStudyLogsCount} çalışma kaydı ve ${kpis.totalProofsCount} toplam kanıt dosyası mevcut).`
                : 'Yeni kayıtlar eklendikçe bu alanda otomatik olarak listelenir.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {activeTab !== 'all_logs' && kpis.totalStudyLogsCount > 0 && (
                <button
                  type="button"
                  onClick={() => switchTab('all_logs')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold transition tabular-nums"
                >
                  Çalışma Kayıtlarını Gör ({kpis.totalStudyLogsCount})
                </button>
              )}
              {activeTab === 'pending_proofs' &&
                proofSubMode === 'pending' &&
                kpis.totalProofsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setProofSubMode('all')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-xs font-semibold transition tabular-nums"
                  >
                    Tüm Kanıt Dosyalarını Göster ({kpis.totalProofsCount})
                  </button>
                )}
              {activeTab !== 'help_requests' && kpis.helpWaitingCount > 0 && (
                <button
                  type="button"
                  onClick={() => switchTab('help_requests')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs font-semibold transition tabular-nums"
                >
                  Yardım İsteklerini Gör ({kpis.helpWaitingCount})
                </button>
              )}
              {hasExtraOrBarFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter(createDefaultPortfolioFilterState());
                    setSubjectFilter('all');
                    setRecentQuickFilter('all');
                    setSelectedKeys(new Set());
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0F172A] transition"
                >
                  Filtreleri Temizle
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                    <th className="py-2.5 px-2 w-10">Seç</th>
                    <th className="py-2.5 px-3">Öğrenci & Alan</th>
                    <th className="py-2.5 px-3">Ders & Başlık</th>
                    <th className="py-2.5 px-3 text-right">Soru / Süre</th>
                    <th className="py-2.5 px-3">Tarih</th>
                    <th className="py-2.5 px-3">Kanıt Eki</th>
                    <th className="py-2.5 px-3">İnceleme Durumu</th>
                    <th className="py-2.5 px-3 text-right">İşlemler</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-xs">
                  {paginatedRows.map((row) => {
                    const isSelected = selectedKeys.has(row.rowKey);
                    const isPdf = isPdfAttachment(row.mediaUrl, row.title);
                    const noteValue = noteDrafts[row.rowKey] ?? row.coachNote;

                    return (
                      <tr
                        key={row.rowKey}
                        className={`align-top transition ${
                          isSelected ? 'bg-[#F0FDFA]/60' : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <td className="py-3 px-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectRow(row.rowKey)}
                            aria-label={`${row.studentName} ${row.title} seç`}
                            className="w-4 h-4 rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E] mt-1"
                          />
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              name={row.studentName}
                              src={row.studentAvatar}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  (onOpenStudent360 || onSelectStudent)?.(row.studentId)
                                }
                                title="Öğrencinin 360° profilini aç"
                                className="font-semibold text-[#0F172A] hover:text-[#0F766E] hover:underline text-left truncate block max-w-[165px]"
                              >
                                {row.studentName}
                              </button>
                              <div className="text-[11px] text-[#64748B] mt-0.5 truncate max-w-[165px]">
                                {row.examScopeLabel} ·{' '}
                                {row.kind === 'proof'
                                  ? 'Kanıt Dosyası'
                                  : row.kind === 'task_proof'
                                  ? 'Görev Kanıtı'
                                  : 'Çalışma Kaydı'}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 max-w-[230px]">
                          <div className="font-semibold text-[#0F172A] truncate">{row.subject}</div>
                          <div className="text-[#334155] mt-0.5 line-clamp-1" title={row.title}>
                            {row.title}
                          </div>
                          {row.topic && (
                            <div
                              className="text-[11px] text-[#64748B] line-clamp-1 mt-0.5"
                              title={row.topic}
                            >
                              {row.topic}
                            </div>
                          )}
                          <input
                            type="text"
                            value={noteValue}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [row.rowKey]: e.target.value,
                              }))
                            }
                            placeholder="Koç açıklaması ekle..."
                            className="mt-2 w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[11px] text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                          />
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#0F172A]">
                            {row.solvedQuestions > 0 ? `${row.solvedQuestions} soru` : '—'}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-0.5">
                            {row.durationMinutes > 0 ? `${row.durationMinutes} dk` : '—'}
                          </div>
                        </td>

                        <td className="py-3 px-3 tabular-nums whitespace-nowrap text-[#334155]">
                          <div>{row.timeLabel}</div>
                          {row.xpEarned > 0 && (
                            <div className="text-[11px] text-[#D97706] font-semibold mt-0.5 inline-flex items-center gap-1">
                              <Award className="w-3 h-3" />
                              <span>+{row.xpEarned} XP</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          {row.mediaUrl ? (
                            <button
                              type="button"
                              onClick={() => setInspectRow(row)}
                              className="inline-flex items-center gap-2 p-1 pr-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0F766E] transition"
                              title="Kanıtı Büyüt"
                            >
                              <span className="w-10 h-9 rounded overflow-hidden bg-white flex items-center justify-center shrink-0">
                                {isPdf ? (
                                  <FileText className="w-4 h-4 text-[#0F766E]" />
                                ) : (
                                  <img
                                    src={row.mediaUrl}
                                    alt={row.title}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </span>
                              <span className="text-[11px] font-semibold text-[#0F766E] whitespace-nowrap">
                                {isPdf ? 'PDF' : 'Görsel'}
                              </span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#64748B] whitespace-nowrap">
                              Ek bulunmuyor
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              row.normalizedStatus === 'approved'
                                ? 'text-[#0F766E]'
                                : row.normalizedStatus === 'revision'
                                ? 'text-[#E11D48]'
                                : row.normalizedStatus === 'help'
                                ? 'text-[#7C3AED]'
                                : 'text-[#D97706]'
                            }`}
                          >
                            {row.statusLabel}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {row.isHelpRequest ? (
                              <button
                                type="button"
                                onClick={() => setInspectRow(row)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <HelpCircle className="w-3.5 h-3.5" />
                                <span>Yardım İsteğini Görüntüle</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setInspectRow(row)}
                                className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>İncele</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={row.normalizedStatus === 'approved'}
                              onClick={() => handleSingleAction(row, 'Onaylandı')}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-40 text-white text-[11px] font-semibold transition"
                            >
                              Onayla
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSingleAction(row, 'Revizyon')}
                              className="px-2.5 py-1.5 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] text-[11px] font-semibold transition"
                            >
                              Revizyon İste
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSaveNoteOnly(row)}
                              title="Açıklama Kaydet"
                              className="px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>Açıklama Yaz</span>
                            </button>

                            {(row.kind === 'proof' && onDeleteProof) ||
                            (row.kind === 'study_log' && onDeleteStudyLog) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteTarget({
                                    kind: row.kind === 'proof' ? 'proof' : 'log',
                                    id: row.rawId,
                                    studentId: row.studentId,
                                    label: row.title,
                                  })
                                }
                                title="Kaydı Sil"
                                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Cards */}
            <div className="lg:hidden space-y-3">
              {paginatedRows.map((row) => {
                const isSelected = selectedKeys.has(row.rowKey);
                const isPdf = isPdfAttachment(row.mediaUrl, row.title);
                const noteValue = noteDrafts[row.rowKey] ?? row.coachNote;

                return (
                  <div
                    key={row.rowKey}
                    className={`rounded-2xl border p-4 space-y-3 transition ${
                      isSelected
                        ? 'border-[#0F766E] bg-[#F0FDFA]/50'
                        : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(row.rowKey)}
                          aria-label={`${row.studentName} ${row.title} seç`}
                          className="w-5 h-5 rounded border-[#CBD5E1] text-[#0F766E] shrink-0"
                        />
                        <UserAvatar name={row.studentName} src={row.studentAvatar} size="sm" />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              (onOpenStudent360 || onSelectStudent)?.(row.studentId)
                            }
                            className="text-sm font-bold text-[#0F172A] hover:text-[#0F766E] hover:underline truncate block max-w-full text-left"
                          >
                            {row.studentName}
                          </button>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {row.examScopeLabel} · {row.subject} · {row.timeLabel}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-semibold block ${
                            row.normalizedStatus === 'approved'
                              ? 'text-[#0F766E]'
                              : row.normalizedStatus === 'revision'
                              ? 'text-[#E11D48]'
                              : row.normalizedStatus === 'help'
                              ? 'text-[#7C3AED]'
                              : 'text-[#D97706]'
                          }`}
                        >
                          {row.statusLabel}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {row.mediaUrl ? (isPdf ? 'PDF Kanıt' : 'Görsel Kanıt') : 'Ek bulunmuyor'}
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] break-words">
                        {row.title}
                      </div>
                      {row.topic && (
                        <div className="text-xs text-[#64748B] mt-0.5 break-words">{row.topic}</div>
                      )}
                      <div className="text-[11px] text-[#334155] mt-1 tabular-nums">
                        {row.solvedQuestions > 0 ? `${row.solvedQuestions} soru` : 'Soru girilmedi'} ·{' '}
                        {row.durationMinutes > 0 ? `${row.durationMinutes} dk` : 'Süre yok'}
                      </div>
                    </div>

                    {row.mediaUrl && (
                      <button
                        type="button"
                        onClick={() => setInspectRow(row)}
                        className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 flex items-center justify-between text-xs font-semibold text-[#0F766E]"
                      >
                        <span className="inline-flex items-center gap-2">
                          {isPdf ? <FileText className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          <span>{isPdf ? 'PDF Kanıtını Görüntüle' : 'Görseli Büyüt'}</span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [row.rowKey]: e.target.value,
                        }))
                      }
                      placeholder="Koç açıklaması yazın..."
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#0F172A]"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={row.normalizedStatus === 'approved'}
                        onClick={() => handleSingleAction(row, 'Onaylandı')}
                        className="min-h-[44px] rounded-xl bg-[#0F766E] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        Onayla
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSingleAction(row, 'Revizyon')}
                        className="min-h-[44px] rounded-xl border border-[#FECACA] bg-white text-[#DC2626] text-xs font-semibold"
                      >
                        Revizyon İste
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectRow(row)}
                        className="min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-xs font-semibold"
                      >
                        {row.isHelpRequest ? 'Yardım İsteğini Gör' : 'Detaylı İncele'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveNoteOnly(row)}
                        className="min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-xs font-semibold"
                      >
                        Açıklama Kaydet
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Client-Side Pagination Controls */}
            {totalPages > 1 && (
              <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                <div className="text-[#64748B]">
                  Sayfa <strong className="text-[#0F172A]">{safePage}</strong> / {totalPages} ·{' '}
                  {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, displayedRows.length)} arası ({displayedRows.length}{' '}
                  kayıt)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 font-semibold text-[#0F172A] inline-flex items-center gap-1 transition"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Önceki</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 font-semibold text-[#0F172A] inline-flex items-center gap-1 transition"
                  >
                    <span>Sonraki</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'all_logs' && hasMoreStudyLogs && onLoadMoreStudyLogs && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={onLoadMoreStudyLogs}
              disabled={loadingMoreStudyLogs}
              className="min-h-[44px] px-5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A]"
            >
              {loadingMoreStudyLogs ? 'Yükleniyor...' : 'Sunucudan Daha Fazla Çalışma Kaydı Yükle'}
            </button>
          </div>
        )}
      </div>

      {/* Large Inspect Modal */}
      {inspectRow && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectRow(null)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E2E8F0] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">{inspectRow.title}</h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {inspectRow.studentName} · {inspectRow.examScopeLabel} · {inspectRow.subject} ·{' '}
                  {inspectRow.timeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRow(null)}
                className="p-2 rounded-xl text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspectRow.isHelpRequest && (
              <div className="p-3.5 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] text-xs text-[#5B21B6] space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4" />
                  <span>Öğrenci Yardım İsteği</span>
                </div>
                <p>{inspectRow.studentNote || 'Öğrenci görev üzerinde destek talep etti.'}</p>
              </div>
            )}

            {!inspectRow.isHelpRequest && inspectRow.studentNote && (
              <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#334155]">
                <div className="font-semibold text-[#0F172A] mb-1">Öğrenci Notu</div>
                <p>{inspectRow.studentNote}</p>
              </div>
            )}

            {inspectRow.mediaUrl ? (
              isPdfAttachment(inspectRow.mediaUrl, inspectRow.title) ? (
                <div className="rounded-2xl border border-[#E2E8F0] overflow-hidden bg-[#F8FAFC]">
                  <iframe
                    src={inspectRow.mediaUrl}
                    title={inspectRow.title}
                    className="w-full h-[380px]"
                  />
                </div>
              ) : (
                <div className="rounded-2xl border border-[#E2E8F0] overflow-hidden bg-[#F8FAFC] flex items-center justify-center">
                  <img
                    src={inspectRow.mediaUrl}
                    alt={inspectRow.title}
                    className="max-h-[420px] w-auto object-contain"
                  />
                </div>
              )
            ) : (
              <div className="py-6 text-center text-xs text-[#64748B] border border-dashed border-[#E2E8F0] rounded-2xl">
                Bu kayıt için yüklenmiş görsel veya PDF eki bulunmuyor.
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#0F172A]">
                Koç Değerlendirme Notu
              </label>
              <textarea
                rows={2}
                value={noteDrafts[inspectRow.rowKey] ?? inspectRow.coachNote}
                onChange={(e) =>
                  setNoteDrafts((prev) => ({
                    ...prev,
                    [inspectRow.rowKey]: e.target.value,
                  }))
                }
                placeholder="Öğrenciye geri bildirim veya revizyon açıklaması yazın..."
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#0F172A]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => {
                  handleSaveNoteOnly(inspectRow);
                  setInspectRow(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-[#0F172A]"
              >
                Açıklama Kaydet
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSingleAction(inspectRow, 'Revizyon');
                  setInspectRow(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs font-semibold text-[#DC2626]"
              >
                Revizyon İste
              </button>
              <button
                type="button"
                disabled={inspectRow.normalizedStatus === 'approved'}
                onClick={() => {
                  handleSingleAction(inspectRow, 'Onaylandı');
                  setInspectRow(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-40 text-white text-xs font-semibold"
              >
                Onayla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Delete Bulk Cleanup Confirmation Modal */}
      {bulkConfirmModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !bulkProcessing && setBulkConfirmModal(null)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E2E8F0] max-w-lg w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    bulkConfirmModal.mode === 'attachments_only'
                      ? 'bg-[#FFFBEB] text-[#D97706]'
                      : 'bg-[#FFF1F2] text-[#E11D48]'
                  }`}
                >
                  {bulkConfirmModal.mode === 'attachments_only' ? (
                    <Eraser className="w-5 h-5" />
                  ) : (
                    <Trash2 className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">
                    {bulkConfirmModal.mode === 'attachments_only'
                      ? 'Yalnızca Ekleri Temizle'
                      : 'Kayıtları ve Ekleri Kalıcı Sil'}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {bulkConfirmModal.mode === 'attachments_only'
                      ? 'Çalışma kayıtları ve görevler korunur; bağlı dosya ekleri kaldırılır.'
                      : 'Seçilen çalışma kayıtları, kanıtlar ve kullanılmayan Storage dosyaları kalıcı silinir.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={bulkProcessing}
                onClick={() => setBulkConfirmModal(null)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">İşlenecek Çalışma Kaydı</span>
                <strong className="text-[#0F172A]">{bulkConfirmModal.studyLogsCount}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">İşlenecek Kanıt Dosyası</span>
                <strong className="text-[#0F172A]">
                  {bulkConfirmModal.proofsCount + bulkConfirmModal.taskProofsCount}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64748B] inline-flex items-center gap-1">
                  <Paperclip className="w-3.5 h-3.5" />
                  Benzersiz Dosya / Storage Eki
                </span>
                <strong className="text-[#0F172A]">{bulkConfirmModal.uniqueUrlsCount} dosya</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64748B] inline-flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5" />
                  Tahmini Depolama Boyutu
                </span>
                <strong className="text-[#0F766E]">
                  {estimatingSize
                    ? 'Hesaplanıyor...'
                    : bulkConfirmModal.uniqueUrlsCount === 0
                    ? '0 B (Ek yok)'
                    : formatStorageBytes(sizeEstimate?.totalBytes ?? null)}
                </strong>
              </div>
              <div className="pt-2 border-t border-[#E2E8F0]">
                <div className="text-[#64748B] mb-1">
                  Etkilenen Öğrenciler ({bulkConfirmModal.affectedStudents.length})
                </div>
                <div className="font-semibold text-[#0F172A] leading-relaxed">
                  {bulkConfirmModal.affectedStudents.join(', ')}
                </div>
              </div>
            </div>

            {bulkConfirmModal.skippedProtectedTaskCount > 0 && (
              <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] text-[#1D4ED8]">
                Not: Seçiminizdeki {bulkConfirmModal.skippedProtectedTaskCount} koç görevi kaydı
                koruma altındadır ve kalıcı kayıt silme kapsamına alınmamıştır.
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-[11px] text-[#9F1239] space-y-1">
              <div className="font-bold">Geri Alınamaz İşlem ve Veri Koruma Garantisi</div>
              <p>
                Bu işlem geri alınamaz. Öğrenci profilleri, deneme sonuçları, koç görevleri,
                mesajlar, XP geçmişi ve lig puanları kesinlikle silinmez. Başka kayıtlarda hâlâ
                referans gösterilen Storage dosyaları otomatik olarak korunur.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={bulkProcessing}
                onClick={() => setBulkConfirmModal(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#334155]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={bulkProcessing}
                onClick={() => void executeBulkCleanup()}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-white text-xs font-semibold transition ${
                  bulkConfirmModal.mode === 'attachments_only'
                    ? 'bg-[#D97706] hover:bg-[#B45309]'
                    : 'bg-[#E11D48] hover:bg-[#BE123C]'
                }`}
              >
                {bulkProcessing
                  ? 'İşleniyor...'
                  : bulkConfirmModal.mode === 'attachments_only'
                  ? 'Onayla ve Ekleri Temizle'
                  : 'Onayla ve Kalıcı Sil'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Record Delete Confirmation Modal */}
      {confirmDeleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setConfirmDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E2E8F0] max-w-md w-full p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[#0F172A]">Kaydı Sil</h3>
            <p className="text-xs text-[#64748B]">
              <strong>{confirmDeleteTarget.label}</strong> kaydını kalıcı olarak silmek
              istediğinizden emin misiniz?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#334155]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-semibold"
              >
                {deleting ? 'Siliniyor...' : 'Kalıcı Olarak Sil'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
