import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  GraduationCap,
  History,
  Lock,
  Phone,
  PhoneCall,
  Plus,
  Save,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  BranchCriterionEntry,
  BranchEvaluationCriterionKey,
  BranchTeacherEvaluation,
  BranchTeacherRating,
  CoachProfile,
  CoachStudentEvaluation,
  ExamResult,
  ParentMeeting,
  ParentMeetingMethod,
  ParentMeetingStatus,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import {
  BRANCH_EVALUATION_CRITERIA_META,
  BranchTeacherBlueprintItem,
  RATING_SCALE_LABELS,
  getBranchTeacherBlueprint,
  getExamProfileSummaryLabel,
  resolveEffectiveBranchBlueprint,
} from '../../config/exams';
import { downloadCoachPdfReport } from '../../services/coachPdfExportService';
import type { SafeDeleteResult } from '../../services/supabasePersistence';
import {
  PortfolioFilterBar,
  PortfolioFilterState,
  createDefaultPortfolioFilterState,
  describePortfolioFilters,
  matchesPortfolioDateRange,
  matchesPortfolioStudentFilter,
} from './PortfolioFilterBar';

export type MeetingsCenterTab = 'all' | 'parent' | 'branch' | 'history';

interface CoachMeetingsEvaluationCenterProps {
  student: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  branchEvaluations: BranchTeacherEvaluation[];
  parentMeetings: ParentMeeting[];
  portfolioBranchEvaluations?: BranchTeacherEvaluation[];
  portfolioParentMeetings?: ParentMeeting[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  hasBranchEvalTable?: boolean;
  hasParentMeetingsTable?: boolean;
  isAdminView?: boolean;
  coaches?: Array<{ id: string; full_name: string }>;
  initialTab?: MeetingsCenterTab;
  onSelectStudent?: (studentId: string) => void;
  onSaveBranchEvaluation: (evalItem: BranchTeacherEvaluation, targetStudentId?: string) => void;
  onAddParentMeeting: (meeting: ParentMeeting, targetStudentId?: string) => void;
  onUpdateParentMeeting: (meeting: ParentMeeting, targetStudentId?: string) => void;
  onDeleteParentMeeting?: (
    meetingId: string,
    targetStudentId?: string
  ) => Promise<SafeDeleteResult>;
  onDeleteBranchEvaluation?: (
    evalId: string,
    branchId: string,
    targetStudentId?: string
  ) => Promise<SafeDeleteResult>;
}

interface UnifiedMeetingRow {
  id: string;
  kind: 'parent' | 'branch';
  kindLabel: string;
  studentId: string;
  studentName: string;
  studentAvatar?: string;
  examScopeLabel: string;
  participantName: string;
  participantSub: string;
  date: string;
  time?: string;
  status: string;
  statusBucket: 'Planlandı' | 'Gerçekleştirildi' | 'Takip Gerekiyor' | 'İptal';
  nextActionText: string;
  summaryText: string;
  sourceParent?: ParentMeeting;
  sourceBranch?: BranchTeacherEvaluation;
}

const emptyCriteria = (): Record<BranchEvaluationCriterionKey, BranchCriterionEntry> => ({
  participation: { rating: null, comment: '' },
  topic_mastery: { rating: null, comment: '' },
  problem_solving: { rating: null, comment: '' },
  attention_error_analysis: { rating: null, comment: '' },
  homework_responsibility: { rating: null, comment: '' },
  study_discipline: { rating: null, comment: '' },
  exam_performance: { rating: null, comment: '' },
});

function formatBranchProgressCopy(evaluatedCount: number, totalCount: number): string {
  if (totalCount <= 0) return 'Branş listesi tanımlanmadı';
  if (evaluatedCount === 0) {
    return `${totalCount} branştan henüz hiçbiri değerlendirilmedi`;
  }
  if (evaluatedCount >= totalCount) {
    return `${totalCount} branşın tamamı değerlendirildi`;
  }
  return `${totalCount} branştan ${evaluatedCount} branş değerlendirildi`;
}

export function CoachMeetingsEvaluationCenter({
  student,
  coachStudents = [],
  coachProfile,
  tasks,
  exams,
  studyLogs,
  proofs,
  branchEvaluations,
  parentMeetings,
  portfolioBranchEvaluations,
  portfolioParentMeetings,
  coachEvaluation,
  studentSelfEvaluation,
  isAdminView = false,
  coaches = [],
  initialTab = 'all',
  onSelectStudent,
  onSaveBranchEvaluation,
  onAddParentMeeting,
  onUpdateParentMeeting,
  onDeleteParentMeeting,
  onDeleteBranchEvaluation,
}: CoachMeetingsEvaluationCenterProps) {
  const [activeTab, setActiveTab] = useState<MeetingsCenterTab>(initialTab);
  const [filter, setFilter] = useState<PortfolioFilterState>(() =>
    createDefaultPortfolioFilterState()
  );
  const [meetingTypeFilter, setMeetingTypeFilter] = useState<'all' | 'parent' | 'branch'>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<
    | { kind: 'parent'; meeting: ParentMeeting }
    | { kind: 'branch'; evaluation: BranchTeacherEvaluation }
    | null
  >(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [deleteTargetError, setDeleteTargetError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const authorizedStudents = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile> & { id: string; full_name: string }>();
    coachStudents.forEach((cs) => {
      if (cs.id) {
        map.set(cs.id, { ...cs, id: cs.id, full_name: cs.full_name || 'Öğrenci' });
      }
    });
    if (student?.id && !map.has(student.id)) {
      map.set(student.id, student);
    }
    return Array.from(map.values());
  }, [coachStudents, student]);

  const studentById = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile> & { id: string; full_name: string }>();
    authorizedStudents.forEach((s) => map.set(s.id, s));
    return map;
  }, [authorizedStudents]);

  const allParentMeetings = useMemo(() => {
    const raw =
      portfolioParentMeetings && portfolioParentMeetings.length > 0
        ? portfolioParentMeetings
        : parentMeetings;
    const allowedIds = new Set(authorizedStudents.map((s) => s.id));
    return allowedIds.size > 0
      ? raw.filter((m) => !m.student_id || allowedIds.has(m.student_id))
      : raw;
  }, [portfolioParentMeetings, parentMeetings, authorizedStudents]);

  const allBranchEvaluations = useMemo(() => {
    const raw =
      portfolioBranchEvaluations && portfolioBranchEvaluations.length > 0
        ? portfolioBranchEvaluations
        : branchEvaluations;
    const allowedIds = new Set(authorizedStudents.map((s) => s.id));
    return allowedIds.size > 0
      ? raw.filter((b) => !b.student_id || allowedIds.has(b.student_id))
      : raw;
  }, [portfolioBranchEvaluations, branchEvaluations, authorizedStudents]);

  // Unified Portfolio Meetings Rows
  const unifiedRows = useMemo<UnifiedMeetingRow[]>(() => {
    const list: UnifiedMeetingRow[] = [];

    for (const m of allParentMeetings) {
      const st = studentById.get(m.student_id) || student;
      const statusBucket: UnifiedMeetingRow['statusBucket'] =
        m.status === 'Takip Gerekiyor' || m.requires_followup
          ? 'Takip Gerekiyor'
          : m.status === 'Planlandı'
          ? 'Planlandı'
          : m.status === 'İptal'
          ? 'İptal'
          : 'Gerçekleştirildi';

      const participantLabel = m.parent_name?.trim()
        ? m.parent_name.trim()
        : m.purpose || 'Veli Görüşmesi';
      const participantSubLabel = [
        m.parent_name?.trim() && m.parent_relation ? m.parent_relation : '',
        m.method,
      ]
        .filter(Boolean)
        .join(' · ');

      list.push({
        id: `pm:${m.id}`,
        kind: 'parent',
        kindLabel: 'Veli Görüşmesi',
        studentId: m.student_id,
        studentName: st.full_name || 'Öğrenci',
        studentAvatar: st.avatar_url,
        examScopeLabel: getExamProfileSummaryLabel(st.exam_type || 'YKS', st.ayt_field),
        participantName: participantLabel,
        participantSub: participantSubLabel,
        date: m.meeting_date,
        time: m.meeting_time,
        status: m.status,
        statusBucket,
        nextActionText:
          m.next_steps ||
          (m.next_meeting_date ? `Sonraki görüşme: ${m.next_meeting_date}` : '') ||
          m.agreed_decisions ||
          '—',
        summaryText:
          m.discussion_summary || m.purpose || m.agenda_items || 'Veli görüşmesi',
        sourceParent: m,
      });
    }

    for (const ev of allBranchEvaluations) {
      const st = studentById.get(ev.student_id) || student;
      const dateStr = ev.meeting_date || ev.evaluated_at;
      const needsFollowup = !ev.strengths && !ev.recommendations;
      list.push({
        id: `bt:${ev.id}`,
        kind: 'branch',
        kindLabel: 'Branş Öğretmeni Görüşmesi',
        studentId: ev.student_id,
        studentName: st.full_name || 'Öğrenci',
        studentAvatar: st.avatar_url,
        examScopeLabel: getExamProfileSummaryLabel(st.exam_type || 'YKS', st.ayt_field),
        participantName: ev.teacher_name || 'Branş Öğretmeni',
        participantSub: `${ev.branch_name} (${ev.exam_scope_label || 'Branş'})`,
        date: dateStr,
        status: needsFollowup ? 'Takip Gerekiyor' : 'Gerçekleştirildi',
        statusBucket: needsFollowup ? 'Takip Gerekiyor' : 'Gerçekleştirildi',
        nextActionText: ev.next_term_goal || ev.recommendations || '—',
        summaryText:
          ev.general_comment || ev.strengths || `${ev.branch_name} değerlendirmesi`,
        sourceBranch: ev,
      });
    }

    return list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [allParentMeetings, allBranchEvaluations, studentById, student]);

  // Apply unified filters
  const filteredRows = useMemo(() => {
    const q = filter.searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      const st = studentById.get(row.studentId) || student;
      if (!matchesPortfolioStudentFilter(st, filter)) return false;
      if (!matchesPortfolioDateRange(row.date, filter)) return false;
      if (meetingTypeFilter !== 'all' && row.kind !== meetingTypeFilter) return false;
      if (filter.itemStatus !== 'all' && row.statusBucket !== filter.itemStatus) return false;
      if (q) {
        const hay = `${row.studentName} ${row.kindLabel} ${row.participantName} ${row.participantSub} ${row.summaryText} ${row.nextActionText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedRows, studentById, student, filter, meetingTypeFilter]);

  const kpis = useMemo(() => {
    const parentRows = filteredRows.filter((r) => r.kind === 'parent');
    const branchRows = filteredRows.filter((r) => r.kind === 'branch');
    const plannedCount = parentRows.filter((r) => r.statusBucket === 'Planlandı').length;
    const completedCount = filteredRows.filter(
      (r) => r.statusBucket === 'Gerçekleştirildi'
    ).length;
    const followupCount = filteredRows.filter(
      (r) => r.statusBucket === 'Takip Gerekiyor'
    ).length;

    return {
      totalParent: parentRows.length,
      planned: plannedCount,
      completed: completedCount,
      followup: followupCount,
      totalBranch: branchRows.length,
      totalHistory: filteredRows.length,
    };
  }, [filteredRows]);

  const filteredParentMeetings = useMemo(
    () =>
      filteredRows
        .filter((r) => r.kind === 'parent' && r.sourceParent)
        .map((r) => r.sourceParent!),
    [filteredRows]
  );

  // =========================================================================
  // PARENT MEETING MODAL STATE
  // =========================================================================
  const [showParentModal, setShowParentModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<ParentMeeting | null>(null);
  const [selectedStudentIdForParent, setSelectedStudentIdForParent] = useState(student.id);
  const [parentName, setParentName] = useState('');
  const [parentRelation, setParentRelation] = useState('Anne');
  const [parentPhone, setParentPhone] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [meetingTime, setMeetingTime] = useState('16:00');
  const [method, setMethod] = useState<ParentMeetingMethod>('Yüz yüze');
  const [purpose, setPurpose] = useState('');
  const [preNote, setPreNote] = useState('');
  const [agendaItems, setAgendaItems] = useState('');
  const [status, setStatus] = useState<ParentMeetingStatus>('Planlandı');
  const [discussionSummary, setDiscussionSummary] = useState('');
  const [parentEvaluation, setParentEvaluation] = useState('');
  const [coachMeetingEvaluation, setCoachMeetingEvaluation] = useState('');
  const [agreedDecisions, setAgreedDecisions] = useState('');
  const [parentRequests, setParentRequests] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [nextMeetingDate, setNextMeetingDate] = useState('');
  const [requiresFollowup, setRequiresFollowup] = useState(false);

  const resetParentForm = (existing?: ParentMeeting) => {
    const defaultTarget =
      existing?.student_id ||
      (filter.studentId !== 'all' ? filter.studentId : authorizedStudents[0]?.id || student.id);
    setSelectedStudentIdForParent(defaultTarget);
    setParentName(existing?.parent_name || '');
    setParentRelation(existing?.parent_relation || 'Anne');
    setParentPhone(existing?.parent_phone || '');
    setParentEmail(existing?.parent_email || '');
    setMeetingDate(existing?.meeting_date || new Date().toISOString().split('T')[0]);
    setMeetingTime(existing?.meeting_time || '16:00');
    setMethod(existing?.method || 'Yüz yüze');
    setPurpose(existing?.purpose || '');
    setPreNote(existing?.pre_note || '');
    setAgendaItems(existing?.agenda_items || '');
    setStatus(existing?.status || 'Planlandı');
    setDiscussionSummary(existing?.discussion_summary || '');
    setParentEvaluation(existing?.parent_evaluation || '');
    setCoachMeetingEvaluation(existing?.coach_evaluation || '');
    setAgreedDecisions(existing?.agreed_decisions || '');
    setParentRequests(existing?.parent_requests || '');
    setNextSteps(existing?.next_steps || '');
    setNextMeetingDate(existing?.next_meeting_date || '');
    setRequiresFollowup(existing?.requires_followup ?? false);
  };

  const openCreateParentModal = () => {
    setEditingMeeting(null);
    resetParentForm();
    setShowParentModal(true);
  };

  const openEditParentModal = (m: ParentMeeting) => {
    setEditingMeeting(m);
    resetParentForm(m);
    setShowParentModal(true);
  };

  const handleSaveParentMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!purpose.trim()) return;
    const nowIso = new Date().toISOString().split('T')[0];

    const payload: ParentMeeting = {
      id: editingMeeting ? editingMeeting.id : `pm-${Date.now()}`,
      student_id: selectedStudentIdForParent,
      parent_name: '',
      parent_relation: '',
      parent_phone: undefined,
      parent_email: undefined,
      meeting_date: meetingDate,
      meeting_time: meetingTime,
      method,
      purpose: purpose.trim(),
      pre_note: preNote.trim() || undefined,
      agenda_items: agendaItems.trim(),
      status,
      discussion_summary: discussionSummary.trim() || undefined,
      parent_evaluation: parentEvaluation.trim() || undefined,
      coach_evaluation: coachMeetingEvaluation.trim() || undefined,
      agreed_decisions: agreedDecisions.trim() || undefined,
      parent_requests: parentRequests.trim() || undefined,
      next_steps: nextSteps.trim() || undefined,
      next_meeting_date: nextMeetingDate.trim() || undefined,
      requires_followup: requiresFollowup || status === 'Takip Gerekiyor',
      coach_name: coachProfile.full_name,
      created_at: editingMeeting ? editingMeeting.created_at : nowIso,
      updated_at: nowIso,
    };

    if (editingMeeting) {
      onUpdateParentMeeting(payload, selectedStudentIdForParent);
      setNotice('Veli görüşme kaydı güncellendi.');
    } else {
      onAddParentMeeting(payload, selectedStudentIdForParent);
      setNotice('Yeni veli görüşmesi kaydedildi.');
    }
    setShowParentModal(false);
    setTimeout(() => setNotice(null), 4000);
  };

  // =========================================================================
  // BRANCH TEACHER EVALUATION STATE (Target Student Selectable inside Tab)
  // =========================================================================
  const [branchTargetStudentId, setBranchTargetStudentId] = useState<string>(
    () => authorizedStudents[0]?.id || student.id
  );

  const branchTargetStudent = useMemo(
    () => studentById.get(branchTargetStudentId) || student,
    [studentById, branchTargetStudentId, student]
  );

  const branchTargetEvaluations = useMemo(
    () => allBranchEvaluations.filter((e) => e.student_id === branchTargetStudent.id),
    [allBranchEvaluations, branchTargetStudent.id]
  );

  const [customBranches, setCustomBranches] = useState<BranchTeacherBlueprintItem[]>([]);
  const branchBlueprint = useMemo(
    () =>
      resolveEffectiveBranchBlueprint(
        branchTargetStudent.exam_type || 'YKS',
        branchTargetStudent.ayt_field,
        customBranches,
        branchTargetEvaluations
      ),
    [
      branchTargetStudent.exam_type,
      branchTargetStudent.ayt_field,
      customBranches,
      branchTargetEvaluations,
    ]
  );

  const [selectedBranch, setSelectedBranch] = useState<BranchTeacherBlueprintItem>(
    () => getBranchTeacherBlueprint(student.exam_type, student.ayt_field)[0]
  );
  const [branchSearch, setBranchSearch] = useState('');
  const [showAddCustomModal, setShowAddCustomModal] = useState(false);
  const [customNameInput, setCustomNameInput] = useState('');
  const [customScopeInput, setCustomScopeInput] = useState('Özel Branş / Takviye');
  const [customAddError, setCustomAddError] = useState<string | null>(null);

  useEffect(() => {
    if (
      branchBlueprint.length > 0 &&
      !branchBlueprint.some((b) => b.branchId === selectedBranch?.branchId)
    ) {
      setSelectedBranch(branchBlueprint[0]);
    }
  }, [branchBlueprint, selectedBranch]);

  const existingEvalForBranch = useMemo(
    () =>
      branchTargetEvaluations.find(
        (ev) =>
          ev.branch_id === selectedBranch?.branchId ||
          ev.branch_name.trim().toLowerCase() === selectedBranch?.branchName.trim().toLowerCase() ||
          (selectedBranch?.branchId === 'bt-yks-matematik' &&
            (ev.branch_id === 'bt-tyt-matematik' ||
              ev.branch_id === 'bt-ayt-matematik' ||
              ev.branch_name.toLowerCase().includes('matematik'))) ||
          (selectedBranch?.branchId === 'bt-yks-felsefe' &&
            ev.branch_name.toLowerCase().includes('felsefe')) ||
          (selectedBranch?.branchId === 'bt-ayt-edebiyat' &&
            ev.branch_name.toLowerCase().includes('edebiyat'))
      ) || null,
    [branchTargetEvaluations, selectedBranch]
  );

  const [teacherName, setTeacherName] = useState('');
  const [teacherTitle, setTeacherTitle] = useState('');
  const [branchMeetingDate, setBranchMeetingDate] = useState(() =>
    new Date().toISOString().split('T')[0]
  );
  const [criteria, setCriteria] = useState<
    Record<BranchEvaluationCriterionKey, BranchCriterionEntry>
  >(() => emptyCriteria());
  const [strengths, setStrengths] = useState('');
  const [weaknesses, setWeaknesses] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [nextTermGoal, setNextTermGoal] = useState('');
  const [generalComment, setGeneralComment] = useState('');

  useEffect(() => {
    if (existingEvalForBranch) {
      setTeacherName(existingEvalForBranch.teacher_name || '');
      setTeacherTitle(existingEvalForBranch.teacher_title || '');
      setBranchMeetingDate(
        existingEvalForBranch.meeting_date ||
          existingEvalForBranch.evaluated_at ||
          new Date().toISOString().split('T')[0]
      );
      setCriteria(existingEvalForBranch.criteria || emptyCriteria());
      setStrengths(existingEvalForBranch.strengths || '');
      setWeaknesses(existingEvalForBranch.weaknesses || '');
      setRecommendations(existingEvalForBranch.recommendations || '');
      setNextTermGoal(existingEvalForBranch.next_term_goal || '');
      setGeneralComment(existingEvalForBranch.general_comment || '');
    } else {
      setTeacherName('');
      setTeacherTitle('');
      setBranchMeetingDate(new Date().toISOString().split('T')[0]);
      setCriteria(emptyCriteria());
      setStrengths('');
      setWeaknesses('');
      setRecommendations('');
      setNextTermGoal('');
      setGeneralComment('');
    }
  }, [existingEvalForBranch, selectedBranch, branchTargetStudent.id]);

  const handleSaveBranchForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) return;
    const todayIso = new Date().toISOString().split('T')[0];

    onSaveBranchEvaluation(
      {
        id: existingEvalForBranch?.id || `bt-${selectedBranch.branchId}-${Date.now()}`,
        student_id: branchTargetStudent.id,
        branch_id: selectedBranch.branchId,
        branch_name: selectedBranch.branchName,
        exam_scope_label: selectedBranch.examScopeLabel,
        is_custom: Boolean(selectedBranch.isCustom),
        teacher_name: teacherName.trim(),
        teacher_title: teacherTitle.trim() || undefined,
        meeting_date: branchMeetingDate || todayIso,
        criteria,
        strengths: strengths.trim(),
        weaknesses: weaknesses.trim(),
        recommendations: recommendations.trim(),
        next_term_goal: nextTermGoal.trim(),
        general_comment: generalComment.trim(),
        evaluator_name: coachProfile.full_name,
        evaluated_at: todayIso,
      },
      branchTargetStudent.id
    );

    setNotice(
      `${branchTargetStudent.full_name} · ${selectedBranch.branchName} branş değerlendirmesi kaydedildi.`
    );
    setTimeout(() => setNotice(null), 4000);
  };

  const filteredBlueprint = useMemo(() => {
    if (!branchSearch.trim()) return branchBlueprint;
    const q = branchSearch.toLowerCase();
    return branchBlueprint.filter(
      (b) =>
        b.branchName.toLowerCase().includes(q) || b.examScopeLabel.toLowerCase().includes(q)
    );
  }, [branchBlueprint, branchSearch]);

  const handleConfirmDeleteTarget = async () => {
    if (!confirmDeleteTarget) return;
    setDeletingTarget(true);
    setDeleteTargetError(null);
    if (confirmDeleteTarget.kind === 'parent') {
      const res = await onDeleteParentMeeting?.(
        confirmDeleteTarget.meeting.id,
        confirmDeleteTarget.meeting.student_id
      );
      setDeletingTarget(false);
      if (res && !res.ok) {
        setDeleteTargetError(res.error || 'Veli görüşmesi silinemedi.');
        return;
      }
      setNotice(`"${confirmDeleteTarget.meeting.purpose}" görüşmesi silindi.`);
    } else {
      const res = await onDeleteBranchEvaluation?.(
        confirmDeleteTarget.evaluation.id,
        confirmDeleteTarget.evaluation.branch_id,
        confirmDeleteTarget.evaluation.student_id
      );
      setDeletingTarget(false);
      if (res && !res.ok) {
        setDeleteTargetError(res.error || 'Branş değerlendirmesi silinemedi.');
        return;
      }
      setNotice(`"${confirmDeleteTarget.evaluation.branch_name}" değerlendirmesi silindi.`);
    }
    setConfirmDeleteTarget(null);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleExportSinglePdf = async (
    reportType: 'meetings_bundle' | 'parent_meeting' | 'branch_teacher_form',
    targetStudentId: string,
    opts?: { selectedMeetingId?: string; selectedBranchId?: string; blankBranchForm?: boolean }
  ) => {
    const stPartial = studentById.get(targetStudentId) || student;
    const targetStudent: StudentProfile = {
      ...student,
      ...stPartial,
      id: stPartial.id,
      full_name: stPartial.full_name,
    };
    setNotice('PDF hazırlanıyor...');
    const res = await downloadCoachPdfReport(reportType, {
      student: targetStudent,
      coachProfile,
      tasks,
      exams,
      studyLogs,
      proofs,
      branchEvaluations: allBranchEvaluations.filter((b) => b.student_id === targetStudent.id),
      customBranches,
      coachEvaluation,
      studentSelfEvaluation,
      parentMeetings: allParentMeetings.filter((m) => m.student_id === targetStudent.id),
      selectedMeetingId: opts?.selectedMeetingId,
      selectedBranchId: opts?.selectedBranchId,
      blankBranchForm: opts?.blankBranchForm,
    });
    if (res.ok) {
      setNotice(`"${res.fileName}" başarıyla indirildi.`);
      setTimeout(() => setNotice(null), 4000);
    }
  };

  const handleExportPortfolioMeetingsPdf = async () => {
    const matchingStudentIds = Array.from(
      new Set([
        ...authorizedStudents
          .filter((s) => matchesPortfolioStudentFilter(s, filter))
          .map((s) => s.id),
      ])
    );
    const entries = matchingStudentIds.map((sid) => {
      const st = studentById.get(sid)!;
      return {
        student: st,
        parentMeetings: filteredRows
          .filter((r) => r.studentId === sid && r.kind === 'parent' && r.sourceParent)
          .map((r) => r.sourceParent!),
        branchEvaluations: filteredRows
          .filter((r) => r.studentId === sid && r.kind === 'branch' && r.sourceBranch)
          .map((r) => r.sourceBranch!),
      };
    });

    setNotice('Portföy görüşme PDF raporu hazırlanıyor...');
    const res = await downloadCoachPdfReport('portfolio_meetings_bundle', {
      student,
      coachProfile,
      tasks,
      exams,
      studyLogs,
      proofs,
      branchEvaluations: [],
      parentMeetings: [],
      portfolioFilterSummary: describePortfolioFilters(filter, authorizedStudents),
      portfolioEntries: entries,
    });
    if (res.ok) {
      setNotice(`"${res.fileName}" indirildi.`);
      setTimeout(() => setNotice(null), 4000);
    }
  };

  const evaluatedBranchCountForTarget = branchBlueprint.filter((bp) =>
    branchTargetEvaluations.some(
      (ev) =>
        ev.branch_id === bp.branchId ||
        ev.branch_name.trim().toLowerCase() === bp.branchName.trim().toLowerCase() ||
        (bp.branchId === 'bt-yks-matematik' &&
          (ev.branch_id === 'bt-tyt-matematik' ||
            ev.branch_id === 'bt-ayt-matematik' ||
            ev.branch_name.toLowerCase().includes('matematik'))) ||
        (bp.branchId === 'bt-yks-felsefe' &&
          ev.branch_name.toLowerCase().includes('felsefe')) ||
        (bp.branchId === 'bt-ayt-edebiyat' &&
          ev.branch_name.toLowerCase().includes('edebiyat'))
    )
  ).length;

  return (
    <div className="space-y-5">
      {/* 1. Page Title & Header Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827] tracking-tight">
            Veli & Branş Görüşmeleri Merkezi
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
            <span>
              Yetkili tüm öğrencilerinizin veli ve branş öğretmeni görüşmeleri varsayılan portföy görünümünde listelenir.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateParentModal}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yeni Veli Görüşmesi</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('branch')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5 transition"
          >
            <GraduationCap className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>Branş Değerlendirmesi Yaz</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportPortfolioMeetingsPdf()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] hover:bg-[#CCFBF1]/70 text-[#0F766E] text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Portföy Görüşme PDF</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-medium text-[#0F766E] flex items-center justify-between"
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. 6 Top Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Toplam Veli Görüşmesi</div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-1">
            {kpis.totalParent}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Portföy toplamı</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Planlanan</div>
          <div className="text-2xl font-bold text-[#0F766E] tabular-nums mt-1">
            {kpis.planned}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Yaklaşan görüşmeler</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Gerçekleştirilen</div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-1">
            {kpis.completed}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Tamamlanan kayıtlar</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Takip Gerektiren</div>
          <div className="text-2xl font-bold text-[#D97706] tabular-nums mt-1">
            {kpis.followup}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Aksiyon bekleyenler</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Branş Öğretmeni Görüşmeleri</div>
          <div className="text-2xl font-bold text-[#0F766E] tabular-nums mt-1">
            {kpis.totalBranch}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Değerlendirme formları</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Görüşme Geçmişi</div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-1">
            {kpis.totalHistory}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Birleşik kronoloji</div>
        </div>
      </div>

      {/* 3. Unified Filter Center */}
      <PortfolioFilterBar
        filter={filter}
        onChange={setFilter}
        students={authorizedStudents}
        isAdminView={isAdminView}
        coaches={coaches}
        statusLabel="Görüşme Durumu"
        statusOptions={[
          { value: 'Planlandı', label: 'Planlandı' },
          { value: 'Gerçekleştirildi', label: 'Gerçekleştirildi' },
          { value: 'Takip Gerekiyor', label: 'Takip Gerekiyor' },
          { value: 'İptal', label: 'İptal' },
        ]}
        searchPlaceholder="Öğrenci, veli, branş öğretmeni veya görüşme notu ara..."
        resultSummary={`${filteredRows.length} görüşme kaydı`}
        extraControls={
          <select
            value={meetingTypeFilter}
            onChange={(e) =>
              setMeetingTypeFilter(e.target.value as 'all' | 'parent' | 'branch')
            }
            aria-label="Görüşme Türü"
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#111827]"
          >
            <option value="all">Tüm Görüşme Türleri</option>
            <option value="parent">Veli Görüşmesi</option>
            <option value="branch">Branş Öğretmeni Görüşmesi</option>
          </select>
        }
      />

      {/* 4. Sub-tabs + Main Views */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E5E7EB] pb-3">
          {(
            [
              { id: 'all', label: `Portföy Tablosu (${filteredRows.length})`, icon: Users },
              {
                id: 'parent',
                label: `Veli Görüşmeleri (${filteredParentMeetings.length})`,
                icon: PhoneCall,
              },
              { id: 'branch', label: 'Branş Öğretmeni Değerlendirmeleri', icon: GraduationCap },
              { id: 'history', label: `Görüşme Geçmişi (${filteredRows.length})`, icon: History },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition border inline-flex items-center gap-1.5 tabular-nums ${
                  activeTab === tab.id
                    ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                    : 'bg-[#F9FAFB] border-transparent text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: UNIFIED PORTFOLIO TABLE (Default) */}
        {activeTab === 'all' && (
          <>
            {filteredRows.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-[#E5E7EB] rounded-2xl space-y-2">
                <p className="text-sm font-semibold text-[#111827]">
                  Seçili filtrelerde görüşme kaydı bulunmuyor
                </p>
                <p className="text-xs text-[#6B7280]">
                  Yukarıdan yeni veli görüşmesi planlayabilir veya branş değerlendirmesi ekleyebilirsiniz.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280]">
                        <th className="py-3 px-3">Öğrenci</th>
                        <th className="py-3 px-3">Görüşme Türü</th>
                        <th className="py-3 px-3">Veli / Öğretmen</th>
                        <th className="py-3 px-3">Tarih</th>
                        <th className="py-3 px-3">Durum</th>
                        <th className="py-3 px-3">Sonraki İşlem</th>
                        <th className="py-3 px-3 text-right">İşlemler</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] text-xs">
                      {filteredRows.map((row) => (
                        <tr key={row.id} className="hover:bg-[#F9FAFB] align-top transition">
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar
                                name={row.studentName}
                                src={row.studentAvatar}
                                size="sm"
                              />
                              <div>
                                <button
                                  type="button"
                                  onClick={() => onSelectStudent?.(row.studentId)}
                                  className="font-semibold text-[#111827] hover:text-[#0F766E] text-left"
                                >
                                  {row.studentName}
                                </button>
                                <div className="text-[11px] text-[#6B7280]">
                                  {row.examScopeLabel}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-medium text-[#111827]">
                            {row.kindLabel}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#111827]">
                              {row.participantName}
                            </div>
                            <div className="text-[11px] text-[#6B7280]">
                              {row.participantSub}
                            </div>
                          </td>
                          <td className="py-3 px-3 tabular-nums whitespace-nowrap text-[#374151]">
                            <div>{row.date}</div>
                            {row.time && (
                              <div className="text-[11px] text-[#6B7280]">{row.time}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                row.statusBucket === 'Takip Gerekiyor'
                                  ? 'text-[#D97706]'
                                  : row.statusBucket === 'İptal'
                                  ? 'text-[#6B7280]'
                                  : 'text-[#0F766E]'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 max-w-[240px]">
                            <p className="text-[#374151] line-clamp-2">{row.nextActionText}</p>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {row.kind === 'parent' && row.sourceParent ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditParentModal(row.sourceParent!)}
                                    className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#0F766E] text-[11px] font-semibold text-[#111827]"
                                  >
                                    Düzenle
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleExportSinglePdf('parent_meeting', row.studentId, {
                                        selectedMeetingId: row.sourceParent!.id,
                                      })
                                    }
                                    title="Öğrenci Görüşme PDF"
                                    className="p-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:text-[#0F766E]"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                  {onDeleteParentMeeting && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteTarget({
                                          kind: 'parent',
                                          meeting: row.sourceParent!,
                                        })
                                      }
                                      className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#DC2626]"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              ) : row.kind === 'branch' && row.sourceBranch ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBranchTargetStudentId(row.studentId);
                                      setActiveTab('branch');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#0F766E] text-[11px] font-semibold text-[#111827]"
                                  >
                                    Branşa Git
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleExportSinglePdf(
                                        'branch_teacher_form',
                                        row.studentId,
                                        { selectedBranchId: row.sourceBranch!.branch_id }
                                      )
                                    }
                                    className="p-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:text-[#0F766E]"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                  {onDeleteBranchEvaluation && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteTarget({
                                          kind: 'branch',
                                          evaluation: row.sourceBranch!,
                                        })
                                      }
                                      className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#DC2626]"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg:hidden space-y-3">
                  {filteredRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={row.studentName}
                            src={row.studentAvatar}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#111827] truncate">
                              {row.studentName}
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate">
                              {row.kindLabel} · {row.date}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            row.statusBucket === 'Takip Gerekiyor'
                              ? 'text-[#D97706]'
                              : 'text-[#0F766E]'
                          }`}
                        >
                          {row.status}
                        </span>
                      </div>

                      <div className="text-xs text-[#111827] font-medium">
                        {row.participantName} ·{' '}
                        <span className="text-[#6B7280] font-normal">{row.participantSub}</span>
                      </div>
                      <p className="text-xs text-[#6B7280]">{row.summaryText}</p>
                      <div className="text-[11px] text-[#374151]">
                        Sonraki işlem: {row.nextActionText}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        {row.kind === 'parent' && row.sourceParent ? (
                          <button
                            type="button"
                            onClick={() => openEditParentModal(row.sourceParent!)}
                            className="flex-1 min-h-[44px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827]"
                          >
                            Düzenle / Görüntüle
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setBranchTargetStudentId(row.studentId);
                              setActiveTab('branch');
                            }}
                            className="flex-1 min-h-[44px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827]"
                          >
                            Branş Değerlendirmesini Aç
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* TAB 2: PARENT MEETINGS */}
        {activeTab === 'parent' && (
          <div className="space-y-3">
            {filteredParentMeetings.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B7280] border border-dashed border-[#E5E7EB] rounded-2xl">
                Seçili kapsamda veli görüşmesi kaydı bulunmuyor.
              </div>
            ) : (
              filteredParentMeetings.map((m) => {
                const st = studentById.get(m.student_id) || student;
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#111827]">
                          {st.full_name} — {m.purpose}
                        </div>
                        <div className="text-xs text-[#6B7280] mt-0.5 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1">
                            {m.method === 'Online görüşme' ? (
                              <Video className="w-3.5 h-3.5" />
                            ) : (
                              <Phone className="w-3.5 h-3.5" />
                            )}
                            {m.method}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {m.meeting_date} {m.meeting_time}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            m.status === 'Takip Gerekiyor' ? 'text-[#D97706]' : 'text-[#0F766E]'
                          }`}
                        >
                          {m.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditParentModal(m)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-xs font-semibold text-[#111827] inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Düzenle</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleExportSinglePdf('parent_meeting', m.student_id, {
                              selectedMeetingId: m.id,
                            })
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </div>

                    {(m.discussion_summary || m.agreed_decisions || m.next_steps) && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-[#F3F4F6] text-xs text-[#374151]">
                        {m.discussion_summary && (
                          <div>
                            <div className="text-[11px] font-semibold text-[#6B7280]">Özet</div>
                            <p className="mt-0.5">{m.discussion_summary}</p>
                          </div>
                        )}
                        {m.agreed_decisions && (
                          <div>
                            <div className="text-[11px] font-semibold text-[#6B7280]">Kararlar</div>
                            <p className="mt-0.5">{m.agreed_decisions}</p>
                          </div>
                        )}
                        {m.next_steps && (
                          <div>
                            <div className="text-[11px] font-semibold text-[#6B7280]">
                              Sonraki Adım
                            </div>
                            <p className="mt-0.5">{m.next_steps}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: BRANCH TEACHER EVALUATIONS */}
        {activeTab === 'branch' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                    Değerlendirilecek Öğrenci
                  </label>
                  <select
                    value={branchTargetStudent.id}
                    onChange={(e) => setBranchTargetStudentId(e.target.value)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827]"
                  >
                    {authorizedStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.full_name} ({st.exam_type || 'YKS'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-[#6B7280]">Branş Durumu</div>
                  <div className="text-xs font-semibold text-[#0F766E] mt-1">
                    {formatBranchProgressCopy(
                      evaluatedBranchCountForTarget,
                      branchBlueprint.length
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustomNameInput('');
                    setCustomScopeInput('Özel Branş / Takviye');
                    setCustomAddError(null);
                    setShowAddCustomModal(true);
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Özel Branş Ekle</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleExportSinglePdf('branch_teacher_form', branchTargetStudent.id, {
                      blankBranchForm: true,
                    })
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#374151] inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Boş Form PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleExportSinglePdf('branch_teacher_form', branchTargetStudent.id)
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Branş Raporu PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Branch Selector */}
              <div className="lg:col-span-4 space-y-2">
                <input
                  type="text"
                  value={branchSearch}
                  onChange={(e) => setBranchSearch(e.target.value)}
                  placeholder="Branş ara..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                />
                <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                  {filteredBlueprint.map((bp) => {
                    const hasEval = branchTargetEvaluations.some(
                      (ev) =>
                        ev.branch_id === bp.branchId ||
                        ev.branch_name.trim().toLowerCase() === bp.branchName.trim().toLowerCase() ||
                        (bp.branchId === 'bt-yks-matematik' &&
                          (ev.branch_id === 'bt-tyt-matematik' ||
                            ev.branch_id === 'bt-ayt-matematik' ||
                            ev.branch_name.toLowerCase().includes('matematik'))) ||
                        (bp.branchId === 'bt-yks-felsefe' &&
                          ev.branch_name.toLowerCase().includes('felsefe')) ||
                        (bp.branchId === 'bt-ayt-edebiyat' &&
                          ev.branch_name.toLowerCase().includes('edebiyat'))
                    );
                    const isSelected = selectedBranch?.branchId === bp.branchId;
                    return (
                      <button
                        key={bp.branchId}
                        type="button"
                        onClick={() => setSelectedBranch(bp)}
                        className={`w-full text-left p-3 rounded-xl border transition ${
                          isSelected
                            ? 'bg-[#F0FDFA] border-[#99F6E4]'
                            : 'bg-white border-[#E5E7EB] hover:bg-[#F9FAFB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#111827]">{bp.branchName}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              hasEval ? 'text-[#0F766E]' : 'text-[#6B7280]'
                            }`}
                          >
                            {hasEval ? 'Değerlendirildi' : 'Bekliyor'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">
                          {bp.examScopeLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Branch Form */}
              <form
                onSubmit={handleSaveBranchForm}
                className="lg:col-span-8 rounded-2xl border border-[#E5E7EB] p-4 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#111827]">
                      {selectedBranch?.branchName} — {branchTargetStudent.full_name}
                    </h4>
                    <p className="text-[11px] text-[#6B7280]">
                      {selectedBranch?.examScopeLabel} · 7 kriter üzerinden öğretmen görüşmesi
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Branş Öğretmeni Adı
                    </label>
                    <input
                      type="text"
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      placeholder="Örn: Mehmet Yılmaz"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Ünvan / Kurum
                    </label>
                    <input
                      type="text"
                      value={teacherTitle}
                      onChange={(e) => setTeacherTitle(e.target.value)}
                      placeholder="Örn: Zümre Başkanı"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Görüşme Tarihi
                    </label>
                    <input
                      type="date"
                      value={branchMeetingDate}
                      onChange={(e) => setBranchMeetingDate(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  {BRANCH_EVALUATION_CRITERIA_META.map((crit) => {
                    const entry = criteria[crit.key] || { rating: null, comment: '' };
                    return (
                      <div
                        key={crit.key}
                        className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#111827]">{crit.label}</span>
                          <div className="flex items-center gap-1">
                            {([1, 2, 3, 4, 5] as BranchTeacherRating[]).map((r) => (
                              <button
                                key={r}
                                type="button"
                                title={RATING_SCALE_LABELS[r]}
                                onClick={() =>
                                  setCriteria((prev) => ({
                                    ...prev,
                                    [crit.key]: {
                                      ...prev[crit.key],
                                      rating: prev[crit.key]?.rating === r ? null : r,
                                    },
                                  }))
                                }
                                className={`w-8 h-8 rounded-lg text-xs font-bold border transition ${
                                  entry.rating === r
                                    ? 'bg-[#0F766E] border-[#0F766E] text-white'
                                    : 'bg-white border-[#E5E7EB] text-[#374151]'
                                }`}
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                        </div>
                        <input
                          type="text"
                          value={entry.comment}
                          onChange={(e) =>
                            setCriteria((prev) => ({
                              ...prev,
                              [crit.key]: { ...prev[crit.key], comment: e.target.value },
                            }))
                          }
                          placeholder="Gözlem notu (opsiyonel)..."
                          className="w-full px-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-white text-xs"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Güçlü Yönler
                    </label>
                    <textarea
                      rows={2}
                      value={strengths}
                      onChange={(e) => setStrengths(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Eksik Konular / Zayıf Yönler
                    </label>
                    <textarea
                      rows={2}
                      value={weaknesses}
                      onChange={(e) => setWeaknesses(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Öğretmen Önerileri
                    </label>
                    <textarea
                      rows={2}
                      value={recommendations}
                      onChange={(e) => setRecommendations(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                      Bir Sonraki Görüşme Hedefi
                    </label>
                    <textarea
                      rows={2}
                      value={nextTermGoal}
                      onChange={(e) => setNextTermGoal(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    <span>Branş Değerlendirmesini Kaydet</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* TAB 4: UNIFIED CHRONOLOGICAL HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            {filteredRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B7280] border border-dashed border-[#E5E7EB] rounded-2xl">
                Kronolojik görüşme geçmişi bulunamadı.
              </div>
            ) : (
              filteredRows.map((row) => (
                <div
                  key={`hist-${row.id}`}
                  className="p-4 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-[#111827]">
                      {row.studentName} · {row.kindLabel} ·{' '}
                      <span className="text-[#0F766E]">{row.participantName}</span>
                    </div>
                    <p className="text-xs text-[#374151]">{row.summaryText}</p>
                    <div className="text-[11px] text-[#6B7280] tabular-nums">
                      {row.date}
                      {row.time ? ` ${row.time}` : ''} · {row.status} · Sonraki işlem:{' '}
                      {row.nextActionText}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Parent Meeting Modal (Always lets coach pick student!) */}
      {showParentModal && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowParentModal(false)}
        >
          <form
            onSubmit={handleSaveParentMeeting}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl border border-[#E5E7EB] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <h3 className="text-base font-bold text-[#111827]">
                {editingMeeting ? 'Veli Görüşmesini Düzenle' : 'Yeni Veli Görüşmesi Planla / Kaydet'}
              </h3>
              <button
                type="button"
                onClick={() => setShowParentModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                  Öğrenci Seçin *
                </label>
                <select
                  value={selectedStudentIdForParent}
                  onChange={(e) => setSelectedStudentIdForParent(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827]"
                >
                  {authorizedStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} ({st.exam_type || 'YKS'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                  Görüşme Durumu *
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ParentMeetingStatus)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827]"
                >
                  <option value="Planlandı">Planlandı</option>
                  <option value="Gerçekleştirildi">Gerçekleştirildi</option>
                  <option value="Takip Gerekiyor">Takip Gerekiyor</option>
                  <option value="İptal">İptal</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                  İletişim Yöntemi
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as ParentMeetingMethod)}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                >
                  <option value="Yüz yüze">Yüz yüze</option>
                  <option value="Telefon">Telefon</option>
                  <option value="Online görüşme">Online görüşme</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                  Tarih &amp; Saat
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs tabular-nums"
                  />
                  <input
                    type="time"
                    value={meetingTime}
                    onChange={(e) => setMeetingTime(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                Görüşme Amacı / Konusu *
              </label>
              <input
                required
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Örn: Aylık deneme analizi ve çalışma disiplini değerlendirmesi"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                  Görüşme Özeti / Sonucu
                </label>
                <textarea
                  rows={2}
                  value={discussionSummary}
                  onChange={(e) => setDiscussionSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                  Alınan Kararlar & Takip Adımı
                </label>
                <textarea
                  rows={2}
                  value={nextSteps}
                  onChange={(e) => setNextSteps(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB]">
              <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
                <input
                  type="checkbox"
                  checked={requiresFollowup}
                  onChange={(e) => setRequiresFollowup(e.target.checked)}
                  className="w-4 h-4 rounded text-[#0F766E]"
                />
                <span>Takip gerektiriyor olarak işaretle</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowParentModal(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                >
                  {editingMeeting ? 'Güncelle' : 'Kaydet'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Custom Branch Modal */}
      {showAddCustomModal && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddCustomModal(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = customNameInput.trim();
              if (!trimmed) {
                setCustomAddError('Branş adı zorunludur.');
                return;
              }
              const newItem: BranchTeacherBlueprintItem = {
                branchId: `custom-bt-${Date.now()}`,
                branchName: trimmed,
                examScopeLabel: customScopeInput.trim() || 'Özel Branş / Takviye',
                isCustom: true,
              };
              setCustomBranches((prev) => [...prev, newItem]);
              setSelectedBranch(newItem);
              setShowAddCustomModal(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#E5E7EB] max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-[#111827]">Özel Branş Ekle</h3>
            {customAddError && (
              <p className="text-xs text-[#DC2626] font-medium">{customAddError}</p>
            )}
            <input
              type="text"
              value={customNameInput}
              onChange={(e) => setCustomNameInput(e.target.value)}
              placeholder="Ders / Branş Adı (Örn: Geometri)"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
            />
            <input
              type="text"
              value={customScopeInput}
              onChange={(e) => setCustomScopeInput(e.target.value)}
              placeholder="Kapsam (Örn: Özel Ders / Takviye)"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCustomModal(false)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
              >
                Branş Ekle
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation */}
      {confirmDeleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deletingTarget && setConfirmDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E5E7EB] max-w-md w-full p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-[#DC2626]">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-base font-bold">Kaydı Sil</h3>
            </div>
            {deleteTargetError && (
              <p className="text-xs text-[#DC2626]">{deleteTargetError}</p>
            )}
            <p className="text-xs text-[#6B7280]">
              Bu görüşme kaydını kalıcı olarak silmek istediğinize emin misiniz?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => setConfirmDeleteTarget(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => void handleConfirmDeleteTarget()}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
              >
                {deletingTarget ? 'Siliniyor...' : 'Sil'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
