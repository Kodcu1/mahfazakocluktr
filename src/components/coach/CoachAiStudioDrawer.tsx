import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  FileDown,
  FileSpreadsheet,
  Layers,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  AcademicAiPolicyConfig,
  CoachAcademicAnalysisReport,
  CoachProfile,
  DeficitRootCauseType,
  ExamResult,
  PomodoroSession,
  StudentProfile,
  StudyLog,
  StudyTask,
  SubscriptionPlan,
  UserSubscription,
} from '../../types';
import { getExamProfileSummaryLabel } from '../../config/exams';
import {
  filterCurriculumCatalog,
  getCurriculumVerificationSummary,
  getOfficialCurriculumExamGuidance,
  KpssLevel,
} from '../../config/curriculumCatalog';
import {
  AI_QUOTA_EXCEEDED_MESSAGE,
  AiQuotaStatus,
  consumeAiDailyQuota,
  getAiDailyQuotaStatus,
} from '../../services/featureGate';
import {
  AI_UNCONFIGURED_BANNER,
  AiChatTurn,
  AiEngineMode,
  AiServerStatus,
  analyzeCoachStudentWithAi,
  analyzeExamsRuleBased,
  buildAutoDeficitsFromStudentData,
  buildDeduplicatedTasksFromPlan,
  COACH_STRATEGY_PRESETS,
  CoachStrategyKey,
  computeDraftPlanHash,
  computeExamSubjectDeltaBreakdown,
  computeScheduleComparison,
  computeStudentStudioKpis,
  computeSubjectPriorityScores,
  computeWeeklyPlanSummaryMetrics,
  createManualDraftPlanItem,
  DEFICIT_ROOT_CAUSE_OPTIONS,
  DraftWeeklyPlanItem,
  ExamXrayResult,
  fetchAiServerStatus,
  generateCoachWeeklyPlanWithAi,
  generateExamXrayWithAi,
  generateParentBulletinsWithAi,
  generateRuleBasedParentBulletins,
  getStrictAiSubjectCatalog,
  getSubjectVisualsForCatalog,
  loadCoachStudioDraft,
  mapPedagogicalTypeToStudyTaskType,
  NINE_CORE_PEDAGOGICAL_CATEGORIES,
  ParentBulletinDrafts,
  ParsedPreviousSchedule,
  parsePreviousScheduleWithAi,
  PEDAGOGICAL_TYPE_LABELS,
  PedagogicalTaskType,
  replanSingleDaySchedule,
  saveCoachStudioDraft,
  sendCoachChatWithAi,
  SuggestedChatTask,
  UnifiedDeficitItem,
  validateDraftPlanQuality,
  validateWeeklyPlanConflicts,
  WeeklyPlanWizardParams,
} from '../../services/aiAssistantService';
import {
  downloadCoachPdfReport,
  generateVerifiedPdfBlob,
  printPdfBlobSafely,
} from '../../services/coachPdfExportService';
import { PdfPreviewModal } from '../common/PdfPreviewModal';

type StudioTab = 'plan' | 'xray' | 'bulletin' | 'chat';
type PlanStage = 1 | 2 | 3 | 4 | 5;

export interface BatchTaskAssignResult {
  ok: boolean;
  addedCount?: number;
  failedCount?: number;
  message?: string;
}

interface CoachAiStudioDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  isSuperAdmin: boolean;
  subscription: UserSubscription | null | undefined;
  plans: SubscriptionPlan[];
  student: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  onSelectStudent?: (studentId: string) => void;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  pomodoroSessions: PomodoroSession[];
  aiPolicies?: AcademicAiPolicyConfig;
  onAddBatchTasks: (
    tasks: StudyTask[]
  ) => Promise<BatchTaskAssignResult> | BatchTaskAssignResult;
  onJumpToAddExam: () => void;
  onGoToPackages: () => void;
}

const WEEKDAY_CHIPS: Array<{ idx: number; label: string }> = [
  { idx: 0, label: 'Pzt' },
  { idx: 1, label: 'Sal' },
  { idx: 2, label: 'Çar' },
  { idx: 3, label: 'Per' },
  { idx: 4, label: 'Cum' },
  { idx: 5, label: 'Cmt' },
  { idx: 6, label: 'Paz' },
];

const PLAN_STAGE_LABELS: Array<{ stage: PlanStage; short: string; label: string }> = [
  { stage: 1, short: '1. Öğrenci Profili', label: 'Öğrenci Profili' },
  { stage: 2, short: '2. Akademik Analiz', label: 'Akademik Analiz' },
  { stage: 3, short: '3. Müfredat & Eksikler', label: 'Müfredat ve Eksikler' },
  { stage: 4, short: '4. Programı Oluştur', label: 'Programı Oluştur' },
  { stage: 5, short: '5. Düzenle & Yayımla', label: 'Düzenle ve Yayımla' },
];

const QUICK_COACH_PROMPTS = [
  'Bu öğrenciye bugün ne ödev vereyim?',
  'Motivasyonu düştü, nasıl yaklaşmalıyım?',
  'Haftalık net hedefi kaç olmalı?',
  'Veli görüşmesinde ilk ne söyleyeyim?',
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printBulletinSection(title: string, studentName: string, bodyText: string) {
  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)} — ${escapeHtml(studentName)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #172B3A; padding: 32px; line-height: 1.65; }
  h1 { font-size: 18px; margin: 0 0 6px; color: #0F766E; }
  .meta { font-size: 12px; color: #64748B; margin-bottom: 20px; border-bottom: 1px solid #E2E8F0; padding-bottom: 12px; }
  pre { white-space: pre-wrap; font-family: inherit; font-size: 13px; margin: 0; }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">Öğrenci: ${escapeHtml(studentName)} · Tarih: ${new Date().toLocaleDateString('tr-TR')}</div>
  <pre>${escapeHtml(bodyText)}</pre>
</body>
</html>`);
      doc.close();
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        iframe.remove();
      }, 1500);
      return;
    }
  } catch {
    // Fallback below
  }
  window.print();
}

function computeDueDateAndLabel(
  baseDateIso: string,
  dayIndex: number
): { dueDate: string; dayLabel: string } {
  const parts = baseDateIso.split('-').map((p) => parseInt(p, 10));
  const dt =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + dayIndex))
      : new Date(Date.now() + dayIndex * 86400000);
  const dueDate = dt.toISOString().split('T')[0];
  const jsDay = dt.getUTCDay();
  const trIdx = jsDay === 0 ? 6 : jsDay - 1;
  const weekdayNames = [
    'Pazartesi',
    'Salı',
    'Çarşamba',
    'Perşembe',
    'Cuma',
    'Cumartesi',
    'Pazar',
  ];
  return {
    dueDate,
    dayLabel: `${weekdayNames[trIdx]} (${dueDate.slice(5).split('-').reverse().join('.')})`,
  };
}

function addDaysToIso(baseIso: string, days: number): string {
  const parts = baseIso.split('-').map((p) => parseInt(p, 10));
  const dt =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days))
      : new Date(Date.now() + days * 86400000);
  return dt.toISOString().split('T')[0];
}

export function CoachAiStudioDrawer({
  isOpen,
  onClose,
  userId,
  isSuperAdmin,
  subscription,
  plans,
  student,
  coachStudents = [],
  onSelectStudent,
  coachProfile,
  tasks,
  exams,
  studyLogs,
  pomodoroSessions,
  aiPolicies,
  onAddBatchTasks,
  onJumpToAddExam,
  onGoToPackages,
}: CoachAiStudioDrawerProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('plan');
  const [planStage, setPlanStage] = useState<PlanStage>(1);
  const [serverStatus, setServerStatus] = useState<AiServerStatus | null>(null);
  const [quota, setQuota] = useState<AiQuotaStatus>(() =>
    getAiDailyQuotaStatus({ userId, role: 'coach', subscription, plans, isSuperAdmin })
  );
  const [lastMode, setLastMode] = useState<AiEngineMode>('rule_based');
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [exportingPdfTab, setExportingPdfTab] = useState<StudioTab | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // PDF In-Studio Preview Modal (pdfjs-dist canvas)
  const [pdfPreviewBlob, setPdfPreviewBlob] = useState<Blob | null>(null);
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState<string>('Haftalık Çalışma Programı');
  const [pdfPreviewFileName, setPdfPreviewFileName] = useState<string>('mahfaza-program.pdf');
  const [loadingPdfPreview, setLoadingPdfPreview] = useState(false);
  const [loadingPrintPdf, setLoadingPrintPdf] = useState(false);

  // Plan Wizard & Curriculum State
  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);
  const subjectCatalog = useMemo(
    () => getStrictAiSubjectCatalog(student.exam_type, student.ayt_field),
    [student.exam_type, student.ayt_field]
  );

  const [planDurationDays, setPlanDurationDays] = useState<7 | 14 | 30>(7);
  const [kpssLevel, setKpssLevel] = useState<KpssLevel>('lisans');
  const [strategyKey, setStrategyKey] = useState<CoachStrategyKey>('eksik_konu');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(() => addDaysToIso(todayIso, 6));
  const [dailyHours, setDailyHours] = useState(3.5);
  const [dailyQuestionTarget, setDailyQuestionTarget] = useState(90);
  const [breakNote, setBreakNote] = useState(
    'Her 45-55 dk odak sonrası 10 dk mola (görev süresine dahil edilmez)'
  );
  const [intensity, setIntensity] = useState<'hafif' | 'dengeli' | 'yogun'>('dengeli');
  const [subjectDistributionMode, setSubjectDistributionMode] = useState<
    'dengeli' | 'zayif_agirlikli' | 'branş_odakli'
  >(aiPolicies?.defaultDistributionMode || 'zayif_agirlikli');
  const [mockExamFrequency, setMockExamFrequency] = useState<'yok' | 'haftada_1' | 'haftada_2'>(
    'haftada_1'
  );
  const [studyDays, setStudyDays] = useState<number[]>([0, 1, 2, 3, 4, 5]);
  const [restDays, setRestDays] = useState<number[]>([6]);
  const [branchMockDays, setBranchMockDays] = useState<number[]>([]);
  const [prioritySubjects, setPrioritySubjects] = useState<string[]>([]);
  const [difficultSubjects, setDifficultSubjects] = useState<string[]>([]);
  const [schoolCourseHoursNote, setSchoolCourseHoursNote] = useState('');
  const [learningPaceNote, setLearningPaceNote] = useState('');
  const [topicPriorities, setTopicPriorities] = useState('');
  const [coachInstruction, setCoachInstruction] = useState('');
  const [mockExamDay, setMockExamDay] = useState<number | null>(5);
  const [singleSubjectException, setSingleSubjectException] = useState(false);

  // Previous Schedule Upload State
  const [uploadedPreviousSchedule, setUploadedPreviousSchedule] =
    useState<ParsedPreviousSchedule | null>(null);
  const [uploadingSchedule, setUploadingSchedule] = useState(false);
  const [scheduleParseError, setScheduleParseError] = useState<string | null>(null);
  const [scheduleImportNotice, setScheduleImportNotice] = useState<string | null>(null);
  const scheduleFileInputRef = useRef<HTMLInputElement | null>(null);

  // Stage 1: Hierarchical Curriculum Browser + Unified Deficits Pool
  const [currSearchQuery, setCurrSearchQuery] = useState('');
  const [currSubjectFilter, setCurrSubjectFilter] = useState('');
  const [expandedCurrSubjects, setExpandedCurrSubjects] = useState<Record<string, boolean>>({});
  const [expandedCurrUnits, setExpandedCurrUnits] = useState<Record<string, boolean>>({});
  const [selectedDeficits, setSelectedDeficits] = useState<UnifiedDeficitItem[]>([]);
  const [manualDeficitSubject, setManualDeficitSubject] = useState('');
  const [manualDeficitUnit, setManualDeficitUnit] = useState('');
  const [manualDeficitTopic, setManualDeficitTopic] = useState('');
  const [manualDeficitSubtopic, setManualDeficitSubtopic] = useState('');
  const [manualDeficitRootCause, setManualDeficitRootCause] =
    useState<DeficitRootCauseType>('Kavrama eksiği');
  const [manualDeficitSeverity, setManualDeficitSeverity] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [manualDeficitReason, setManualDeficitReason] = useState('');
  const [academicAnalysisReport, setAcademicAnalysisReport] =
    useState<CoachAcademicAnalysisReport | null>(null);
  const [loadingAcademicAnalysis, setLoadingAcademicAnalysis] = useState(false);
  const [replanningDayIdx, setReplanningDayIdx] = useState<number | null>(null);

  // Stage 3: Draft Plan, Drag/Drop, Task Detail Editor & Approval
  const [draftPlan, setDraftPlan] = useState<DraftWeeklyPlanItem[]>([]);
  const [planSummary, setPlanSummary] = useState<string>('');
  const [goalSummary, setGoalSummary] = useState<string>('');
  const [coachGeneralAssessment, setCoachGeneralAssessment] = useState<string>('');
  const [qualityExceptionNote, setQualityExceptionNote] = useState<string>('');
  const [draftStatus, setDraftStatus] = useState<
    'Atanmamış' | 'Taslak' | 'Onaylandı ve Öğrenciye Atandı'
  >('Atanmamış');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [lastApprovedHash, setLastApprovedHash] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [otherToolsMenuOpen, setOtherToolsMenuOpen] = useState(false);
  const [showManualCurriculumPicker, setShowManualCurriculumPicker] = useState(true);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [showQcDetails, setShowQcDetails] = useState(false);
  const [calendarWeekPage, setCalendarWeekPage] = useState(0);
  const [deficitSuggestionNotice, setDeficitSuggestionNotice] = useState<string | null>(null);
  const [dismissedAutoDeficitIds, setDismissedAutoDeficitIds] = useState<string[]>([]);

  const [loadingPlan, setLoadingPlan] = useState(false);
  const [assigningPlan, setAssigningPlan] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Tab 2: Exam X-Ray
  const [xrayResult, setXrayResult] = useState<ExamXrayResult | null>(null);
  const [xrayCoachNotes, setXrayCoachNotes] = useState('');
  const [loadingXray, setLoadingXray] = useState(false);
  const xrayEditedByCoachRef = useRef(false);

  // Tab 3: Parent Bulletins + Section Toggles
  const [bulletins, setBulletins] = useState<ParentBulletinDrafts | null>(null);
  const [loadingBulletins, setLoadingBulletins] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bulletinSections, setBulletinSections] = useState({
    studySummary: true,
    taskDiscipline: true,
    examAnalysis: true,
    coachAssessment: true,
  });
  const bulletinsEditedByCoachRef = useRef(false);

  // Tab 4: Coach Strategy Chat
  const [chatTurns, setChatTurns] = useState<AiChatTurn[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const hasSelectedStudent = Boolean(student.id);

  const studentKpis = useMemo(
    () =>
      computeStudentStudioKpis({
        student,
        tasks,
        exams,
        studyLogs,
        pomodoroSessions,
      }),
    [student, tasks, exams, studyLogs, pomodoroSessions]
  );

  // 7d & 30d diagnostics for Stage 1 Röntgen
  const xrayMetrics = useMemo(() => {
    const sevenAgo = addDaysToIso(todayIso, -6);
    const thirtyAgo = addDaysToIso(todayIso, -29);
    const logs7 = studyLogs.filter((l) => l.date >= sevenAgo);
    const logs30 = studyLogs.filter((l) => l.date >= thirtyAgo);
    const mins7 = logs7.reduce((s, l) => s + (l.duration_minutes || 0), 0);
    const qs7 = logs7.reduce((s, l) => s + (l.solved_questions || 0), 0);
    const mins30 = logs30.reduce((s, l) => s + (l.duration_minutes || 0), 0);
    const qs30 = logs30.reduce((s, l) => s + (l.solved_questions || 0), 0);
    const activeDates7 = new Set(logs7.map((l) => l.date));
    let zeroDays7 = 0;
    for (let i = 0; i < 7; i += 1) {
      if (!activeDates7.has(addDaysToIso(todayIso, -i))) zeroDays7 += 1;
    }
    const avgEff =
      logs30.length > 0
        ? Math.round((logs30.reduce((s, l) => s + (l.efficiency || 3), 0) / logs30.length) * 10) / 10
        : null;
    return { mins7, qs7, mins30, qs30, zeroDays7, avgEff };
  }, [studyLogs, todayIso]);

  const filteredCurriculum = useMemo(
    () =>
      filterCurriculumCatalog({
        examType: student.exam_type,
        aytField: student.ayt_field,
        kpssLevel,
        searchQuery: currSearchQuery,
        subjectName: currSubjectFilter,
      }),
    [student.exam_type, student.ayt_field, kpssLevel, currSearchQuery, currSubjectFilter]
  );

  const curriculumVerificationSummary = useMemo(
    () => getCurriculumVerificationSummary(filteredCurriculum),
    [filteredCurriculum]
  );

  const completionRatePercent = useMemo(() => {
    const active = tasks.filter((t) => t.status !== 'İptal edildi');
    if (active.length === 0) return 75;
    const done = active.filter(
      (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
    ).length;
    return Math.round((done / active.length) * 100);
  }, [tasks]);

  const examGuidance = useMemo(
    () => getOfficialCurriculumExamGuidance(student.exam_type, student.ayt_field, kpssLevel),
    [student.exam_type, student.ayt_field, kpssLevel]
  );

  const policyMaxHours = useMemo(() => {
    if (aiPolicies?.maxDailyMinutes && aiPolicies.maxDailyMinutes > 0) {
      return Math.min(12, Math.max(0.5, Number((aiPolicies.maxDailyMinutes / 60).toFixed(1))));
    }
    return 12;
  }, [aiPolicies?.maxDailyMinutes]);

  const policyMaxQuestions = useMemo(() => {
    if (aiPolicies?.maxDailyQuestions && aiPolicies.maxDailyQuestions > 0) {
      return Math.min(350, Math.max(15, aiPolicies.maxDailyQuestions));
    }
    return 350;
  }, [aiPolicies?.maxDailyQuestions]);

  const currentWizardParams: WeeklyPlanWizardParams = useMemo(
    () => ({
      startDate,
      endDate,
      planDurationDays,
      kpssLevel,
      dailyHours,
      dailyQuestionTarget,
      studyDays,
      prioritySubjects,
      difficultSubjects,
      schoolCourseHoursNote,
      learningPaceNote,
      completionRatePercent,
      uploadedPreviousSchedule,
      mockExamDay: mockExamFrequency === 'yok' ? null : mockExamDay,
      branchMockDays,
      strategyKey,
      intensity,
      topicPriorities,
      subjectDistributionMode,
      mockExamFrequency,
      restDays,
      coachInstruction,
      breakNote,
      singleSubjectException,
      selectedDeficits,
      aiPolicies,
    }),
    [
      startDate,
      endDate,
      planDurationDays,
      kpssLevel,
      dailyHours,
      dailyQuestionTarget,
      studyDays,
      prioritySubjects,
      difficultSubjects,
      schoolCourseHoursNote,
      learningPaceNote,
      completionRatePercent,
      uploadedPreviousSchedule,
      mockExamFrequency,
      mockExamDay,
      branchMockDays,
      strategyKey,
      intensity,
      topicPriorities,
      subjectDistributionMode,
      restDays,
      coachInstruction,
      breakNote,
      singleSubjectException,
      selectedDeficits,
      aiPolicies,
    ]
  );

  const priorityScores = useMemo(
    () =>
      computeSubjectPriorityScores({
        student,
        exams,
        studyLogs,
        wizardParams: currentWizardParams,
      }),
    [student, exams, studyLogs, currentWizardParams]
  );

  const wizardConflictWarnings = useMemo(
    () => validateWeeklyPlanConflicts(currentWizardParams),
    [currentWizardParams]
  );

  const qualityReport = useMemo(
    () =>
      validateDraftPlanQuality({
        draftItems: draftPlan,
        student,
        wizardParams: currentWizardParams,
        existingTasks: tasks,
      }),
    [draftPlan, student, currentWizardParams, tasks]
  );

  const planMetrics = useMemo(() => computeWeeklyPlanSummaryMetrics(draftPlan), [draftPlan]);
  const currentDraftHash = useMemo(() => computeDraftPlanHash(draftPlan), [draftPlan]);

  const editingItem = useMemo(
    () => draftPlan.find((d) => d.id === editingItemId) || null,
    [draftPlan, editingItemId]
  );

  const scheduleComparison = useMemo(
    () => computeScheduleComparison(uploadedPreviousSchedule, draftPlan),
    [uploadedPreviousSchedule, draftPlan]
  );

  const subjectDeltaBreakdown = useMemo(
    () => computeExamSubjectDeltaBreakdown(exams),
    [exams]
  );

  const autoDetectedSuggestions = useMemo(
    () =>
      buildAutoDeficitsFromStudentData(student, exams, studyLogs, kpssLevel).filter(
        (d) => !dismissedAutoDeficitIds.includes(d.id)
      ),
    [student, exams, studyLogs, kpssLevel, dismissedAutoDeficitIds]
  );

  const missingProfileFields = useMemo(() => {
    const missing: string[] = [];
    if (!student.target_university && !student.target_department) {
      missing.push('Hedef üniversite / okul / bölüm bilgisi');
    }
    if (!student.target_score) {
      missing.push('Hedef puan veya hedef net bilgisi');
    }
    if (student.exam_type === 'YKS' && !student.ayt_field) {
      missing.push('YKS alan seçimi (Sayısal / Eşit Ağırlık / Sözel / Dil)');
    }
    if (!schoolCourseHoursNote.trim()) {
      missing.push('Okul / kurs saatleri notu');
    }
    return missing;
  }, [student.target_university, student.target_department, student.target_score, student.exam_type, student.ayt_field, schoolCourseHoursNote]);

  const pedagogicalStageSummary = useMemo(() => {
    const counts = new Map<PedagogicalTaskType, number>();
    draftPlan.forEach((item) => {
      const key = item.pedagogicalType || 'soru_cozumu';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries());
  }, [draftPlan]);

  // Sync endDate when startDate or planDurationDays changes
  useEffect(() => {
    setEndDate(addDaysToIso(startDate, planDurationDays - 1));
  }, [startDate, planDurationDays]);

  // Refresh server status & quota when opened
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setQuota(getAiDailyQuotaStatus({ userId, role: 'coach', subscription, plans, isSuperAdmin }));
    void fetchAiServerStatus().then((st) => {
      if (!active) return;
      setServerStatus(st);
      setLastMode(st.configured ? 'gemini' : 'rule_based');
    });
    return () => {
      active = false;
    };
  }, [isOpen, userId, subscription, plans, isSuperAdmin]);

  // Restore saved draft or reset student-bound state whenever student or track changes
  useEffect(() => {
    const strictCatalog = getStrictAiSubjectCatalog(student.exam_type, student.ayt_field);
    setManualDeficitSubject(strictCatalog[0]?.name || 'Matematik');
    const saved = student.id ? loadCoachStudioDraft(userId, student.id) : null;

    if (saved) {
      setDraftPlan(saved.draftPlan || []);
      setPlanSummary(saved.planSummary || '');
      if (saved.wizardParams) {
        setStartDate(saved.wizardParams.startDate || todayIso);
        if (saved.wizardParams.planDurationDays) {
          setPlanDurationDays(saved.wizardParams.planDurationDays);
        }
        setEndDate(
          saved.wizardParams.endDate ||
            addDaysToIso(saved.wizardParams.startDate || todayIso, (saved.wizardParams.planDurationDays || 7) - 1)
        );
        if (saved.wizardParams.kpssLevel) setKpssLevel(saved.wizardParams.kpssLevel);
        setDailyHours(saved.wizardParams.dailyHours || 3.5);
        setDailyQuestionTarget(saved.wizardParams.dailyQuestionTarget || 90);
        setStudyDays(saved.wizardParams.studyDays || [0, 1, 2, 3, 4, 5]);
        setPrioritySubjects(
          (saved.wizardParams.prioritySubjects || []).filter((ps) =>
            strictCatalog.some((c) => c.name === ps)
          )
        );
        setDifficultSubjects(
          (saved.wizardParams.difficultSubjects || []).filter((ds) =>
            strictCatalog.some((c) => c.name === ds)
          )
        );
        setSchoolCourseHoursNote(saved.wizardParams.schoolCourseHoursNote || '');
        setLearningPaceNote(saved.wizardParams.learningPaceNote || '');
        setUploadedPreviousSchedule(saved.wizardParams.uploadedPreviousSchedule || null);
        setMockExamDay(saved.wizardParams.mockExamDay ?? 5);
        setBranchMockDays(saved.wizardParams.branchMockDays || []);
        if (saved.wizardParams.strategyKey) setStrategyKey(saved.wizardParams.strategyKey);
        if (saved.wizardParams.intensity) setIntensity(saved.wizardParams.intensity);
        if (saved.wizardParams.subjectDistributionMode) {
          setSubjectDistributionMode(saved.wizardParams.subjectDistributionMode);
        }
        if (saved.wizardParams.mockExamFrequency) {
          setMockExamFrequency(saved.wizardParams.mockExamFrequency);
        }
        setRestDays(saved.wizardParams.restDays || [6]);
        setTopicPriorities(saved.wizardParams.topicPriorities || '');
        setCoachInstruction(saved.wizardParams.coachInstruction || '');
        if (saved.wizardParams.breakNote) setBreakNote(saved.wizardParams.breakNote);
        setSingleSubjectException(Boolean(saved.wizardParams.singleSubjectException));
        setSelectedDeficits(saved.wizardParams.selectedDeficits || []);
      }
      setDraftStatus(saved.status || 'Taslak');
      setLastSavedAt(saved.savedAt || null);
      setLastApprovedHash(saved.lastApprovedHash || null);
      setPlanStage((saved.draftPlan || []).length > 0 ? 5 : 1);
    } else {
      setDraftPlan([]);
      setPlanSummary('');
      setDraftStatus('Atanmamış');
      setLastSavedAt(null);
      setLastApprovedHash(null);
      setDifficultSubjects([]);
      setSchoolCourseHoursNote('');
      setLearningPaceNote('');
      setUploadedPreviousSchedule(null);
      setPrioritySubjects(strictCatalog.slice(0, 2).map((s) => s.name));
      setSelectedDeficits(buildAutoDeficitsFromStudentData(student, exams, studyLogs, kpssLevel));
      setPlanStage(1);
    }
    setDismissedAutoDeficitIds([]);

    setGoalSummary(
      student.target_university
        ? `${student.target_university}${student.target_department ? ` · ${student.target_department}` : ''}`
        : `${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} Net & Kazanım Güçlendirme`
    );
    setEditingItemId(null);
    setCalendarWeekPage(0);
    setShowQcDetails(false);
    setDeficitSuggestionNotice(null);
    setScheduleParseError(null);
    setScheduleImportNotice(null);
    setTransferFeedback(null);
    setBannerNotice(null);
    setPdfNotice(null);
    setManualDeficitUnit('');
    setManualDeficitSubtopic('');
    setManualDeficitRootCause('Kavrama eksiği');
    setManualDeficitSeverity(4);
    setAcademicAnalysisReport(null);
    setLoadingAcademicAnalysis(false);
    setReplanningDayIdx(null);
    setXrayCoachNotes('');
    xrayEditedByCoachRef.current = false;
    bulletinsEditedByCoachRef.current = false;
    setXrayResult(analyzeExamsRuleBased(student, exams));
    setBulletins(
      generateRuleBasedParentBulletins(
        student,
        coachProfile,
        tasks,
        exams,
        studyLogs,
        pomodoroSessions
      )
    );
    setChatTurns([
      {
        id: `init-${student.id || 'none'}`,
        role: 'assistant',
        text: student.id
          ? `${student.full_name} (${getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}) için strateji masası hazır. Öğrencinin açık görevleri, son denemeleri ve çalışma serisi üzerinden bana doğrudan soru sorabilir, verilen görev önerilerini taslağa ekleyip düzenleyebilirsiniz.`
          : 'Henüz aktif bağlı bir öğrenci seçilmedi. Yukarıdaki öğrenci seçicisinden bir öğrenci seçerek AI Koç Stüdyosu araçlarını çalıştırabilirsiniz.',
        createdAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, [student.id, student.exam_type, student.ayt_field, userId]);

  useEffect(() => {
    if (!isOpen || !hasSelectedStudent) return;
    if (!xrayEditedByCoachRef.current) {
      setXrayResult((prev) => (prev?.mode === 'gemini' ? prev : analyzeExamsRuleBased(student, exams)));
    }
    if (!bulletinsEditedByCoachRef.current) {
      setBulletins((prev) =>
        prev?.mode === 'gemini'
          ? prev
          : generateRuleBasedParentBulletins(
              student,
              coachProfile,
              tasks,
              exams,
              studyLogs,
              pomodoroSessions
            )
      );
    }
  }, [isOpen, hasSelectedStudent, exams, tasks, studyLogs, pomodoroSessions, student, coachProfile]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatTurns, loadingChat]);

  if (!isOpen) return null;

  const refreshQuota = () => {
    setQuota(getAiDailyQuotaStatus({ userId, role: 'coach', subscription, plans, isSuperAdmin }));
  };

  const checkAndConsumeQuota = (): AiQuotaStatus | null => {
    const current = getAiDailyQuotaStatus({
      userId,
      role: 'coach',
      subscription,
      plans,
      isSuperAdmin,
    });
    if (!current.allowed) {
      setQuota(current);
      setBannerNotice(AI_QUOTA_EXCEEDED_MESSAGE);
      return null;
    }
    const next = consumeAiDailyQuota({
      userId,
      role: 'coach',
      subscription,
      plans,
      isSuperAdmin,
    });
    setQuota(next);
    return next;
  };

  const applyStrategyPreset = (key: CoachStrategyKey) => {
    const preset = COACH_STRATEGY_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    setStrategyKey(preset.key);
    setIntensity(preset.intensity);
    setDailyHours(Math.min(preset.defaultHours, policyMaxHours));
    setDailyQuestionTarget(Math.min(preset.defaultQuestions, policyMaxQuestions));
    setSubjectDistributionMode(preset.subjectDistributionMode);
  };

  const toggleStudyDay = (dayIdx: number) => {
    setStudyDays((prev) => {
      const next = prev.includes(dayIdx)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayIdx)
          : prev
        : [...prev, dayIdx].sort((a, b) => a - b);
      if (next.includes(dayIdx)) {
        setRestDays((r) => r.filter((d) => d !== dayIdx));
      }
      return next;
    });
  };

  const toggleRestDay = (dayIdx: number) => {
    setRestDays((prev) => {
      const exists = prev.includes(dayIdx);
      const next = exists ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort((a, b) => a - b);
      if (!exists) {
        setStudyDays((sd) => (sd.length > 1 ? sd.filter((d) => d !== dayIdx) : sd));
      }
      return next;
    });
  };

  const toggleBranchMockDay = (dayIdx: number) => {
    setBranchMockDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  const togglePrioritySubject = (subjectName: string) => {
    setPrioritySubjects((prev) =>
      prev.includes(subjectName) ? prev.filter((s) => s !== subjectName) : [...prev, subjectName]
    );
  };

  const toggleDifficultSubject = (subjectName: string) => {
    setDifficultSubjects((prev) =>
      prev.includes(subjectName) ? prev.filter((s) => s !== subjectName) : [...prev, subjectName]
    );
  };

  const handleUploadPreviousSchedule = async (file: File | null | undefined) => {
    if (!file || !hasSelectedStudent) return;
    setScheduleParseError(null);
    setScheduleImportNotice(null);

    if (file.size > 10 * 1024 * 1024) {
      setScheduleParseError('Dosya boyutu 10 MB sınırını aşıyor. Daha küçük bir dosya yükleyin.');
      return;
    }

    setUploadingSchedule(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Dosya okunamadı.'));
        reader.readAsDataURL(file);
      });

      const res = await parsePreviousScheduleWithAi({
        userId,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        student,
      });

      if (!res.ok) {
        setScheduleParseError(res.error);
        return;
      }

      setUploadedPreviousSchedule(res.schedule);
      if (res.schedule.detectedIntensity) {
        setIntensity(res.schedule.detectedIntensity);
      }
      setScheduleImportNotice(
        `${res.schedule.fileName} analiz edildi (${res.schedule.items.length} blok). Tamamlanmayan satırları düzenleyip eksik havuzuna aktarabilirsiniz.`
      );
    } catch (err) {
      setScheduleParseError(
        err instanceof Error ? err.message : 'Dosya yükleme sırasında beklenmeyen hata oluştu.'
      );
    } finally {
      setUploadingSchedule(false);
      if (scheduleFileInputRef.current) {
        scheduleFileInputRef.current.value = '';
      }
    }
  };

  const handleCarryOverUnfinishedFromUpload = () => {
    if (!uploadedPreviousSchedule) return;
    const unfinished = uploadedPreviousSchedule.items.filter((i) => !i.completed);
    if (unfinished.length === 0) {
      setScheduleImportNotice('Yüklenen programda tamamlanmamış blok işaretlenmemiş.');
      return;
    }
    let addedCount = 0;
    setSelectedDeficits((prev) => {
      const existing = new Set(prev.map((d) => `${d.subject}::${d.topic}`.toLocaleLowerCase('tr-TR')));
      const additions: UnifiedDeficitItem[] = [];
      for (const item of unfinished) {
        const key = `${item.subject}::${item.topic}`.toLocaleLowerCase('tr-TR');
        if (existing.has(key)) continue;
        existing.add(key);
        addedCount += 1;
        additions.push({
          id: `carry-${item.id}`,
          subject: item.subject,
          unit: item.unit,
          topic: item.topic,
          subtopic: item.subtopic,
          source: 'koc_manuel',
          severity: 4,
          reason: `Önceki programdan devreden tamamlanmamış blok (${item.dayLabel})`,
          estimatedMinutes: item.durationMinutes,
        });
      }
      return [...prev, ...additions];
    });
    setScheduleImportNotice(
      addedCount > 0
        ? `${addedCount} tamamlanmamış çalışma bloğu eksik konu havuzuna aktarıldı.`
        : 'Tamamlanmamış bloklar zaten eksik havuzunda mevcut.'
    );
  };

  const markDraftModified = () => {
    setDraftStatus((prev) => (prev === 'Onaylandı ve Öğrenciye Atandı' ? 'Taslak' : prev));
    setTransferFeedback(null);
  };

  // Curriculum Deficit Pool Helpers
  const isTopicInDeficits = (topicId: string, subtopicName?: string) =>
    selectedDeficits.some(
      (d) => d.topicId === topicId && (!subtopicName || d.subtopic === subtopicName)
    );

  const toggleCurriculumTopicDeficit = (item: {
    subject: string;
    unit: string;
    topicId: string;
    topic: string;
    subtopic?: string;
    learningOutcome?: string;
    prerequisiteTopicIds?: string[];
    estimatedMinutes?: number;
    curriculumVersion?: string;
    sourceLabel?: string;
  }) => {
    const existing = selectedDeficits.find(
      (d) => d.topicId === item.topicId && (d.subtopic || '') === (item.subtopic || '')
    );
    if (existing) {
      setSelectedDeficits((prev) => prev.filter((d) => d.id !== existing.id));
    } else {
      setSelectedDeficits((prev) => [
        ...prev,
        {
          id: `curr-${item.topicId}-${item.subtopic || 'topic'}-${Date.now().toString(36)}`,
          subject: item.subject,
          unit: item.unit,
          topic: item.topic,
          subtopic: item.subtopic,
          topicId: item.topicId,
          source: 'mufredat',
          severity: 4,
          reason: 'Koç tarafından müfredat ağacından seçildi',
          learningOutcome: item.learningOutcome,
          prerequisiteTopicIds: item.prerequisiteTopicIds,
          estimatedMinutes: item.estimatedMinutes,
          curriculumVersion: item.curriculumVersion,
          sourceLabel: item.sourceLabel,
        },
      ]);
    }
  };

  const handleSelectWholeUnit = (
    subjectName: string,
    unitName: string,
    topics: Array<{
      id: string;
      name: string;
      learning_outcome: string;
      prerequisite_topic_ids: string[];
      estimated_minutes: number;
      curriculum_version: string;
      source_type: string;
    }>
  ) => {
    setSelectedDeficits((prev) => {
      const next = [...prev];
      for (const t of topics) {
        const exists = next.some((d) => d.topicId === t.id);
        if (!exists) {
          next.push({
            id: `curr-unit-${t.id}`,
            subject: subjectName,
            unit: unitName,
            topic: t.name,
            topicId: t.id,
            source: 'mufredat',
            severity: 4,
            reason: `${unitName} ünitesi toplu seçim`,
            learningOutcome: t.learning_outcome,
            prerequisiteTopicIds: t.prerequisite_topic_ids,
            estimatedMinutes: t.estimated_minutes,
            curriculumVersion: t.curriculum_version,
            sourceLabel: t.source_type,
          });
        }
      }
      return next;
    });
  };

  const handleAddManualDeficit = () => {
    const cleanTopic = manualDeficitTopic.trim();
    if (!cleanTopic) return;
    setSelectedDeficits((prev) => [
      ...prev,
      {
        id: `man-def-${Date.now().toString(36)}`,
        subject: manualDeficitSubject || subjectCatalog[0]?.name || 'Matematik',
        unit: manualDeficitUnit.trim() || undefined,
        topic: cleanTopic,
        subtopic: manualDeficitSubtopic.trim() || undefined,
        rootCause: manualDeficitRootCause,
        source: 'koc_manuel',
        severity: manualDeficitSeverity,
        reason: manualDeficitReason.trim() || 'Koç tarafından manuel eksik eklendi',
      },
    ]);
    setManualDeficitUnit('');
    setManualDeficitTopic('');
    setManualDeficitSubtopic('');
    setManualDeficitReason('');
  };

  const handleAnalyzeStudentWithAi = async () => {
    if (!hasSelectedStudent || loadingAcademicAnalysis) return;
    const qAfter = checkAndConsumeQuota();
    if (!qAfter) return;
    setLoadingAcademicAnalysis(true);
    setBannerNotice(null);
    try {
      const res = await analyzeCoachStudentWithAi({
        userId,
        planDailyLimit: quota.dailyLimit,
        student,
        tasks,
        exams,
        studyLogs,
        deficits: selectedDeficits,
      });
      setAcademicAnalysisReport(res.report);
      setLastMode(res.mode);
      if (res.notice) setBannerNotice(res.notice);
    } finally {
      setLoadingAcademicAnalysis(false);
    }
  };

  const handleReplanSingleDay = async (targetDayIndex: number) => {
    if (!hasSelectedStudent || replanningDayIdx !== null || loadingPlan) return;
    const qAfter = checkAndConsumeQuota();
    if (!qAfter) return;
    setReplanningDayIdx(targetDayIndex);
    setBannerNotice(null);
    try {
      const res = await replanSingleDaySchedule({
        userId,
        planDailyLimit: quota.dailyLimit,
        student,
        tasks,
        exams,
        studyLogs,
        wizardParams: currentWizardParams,
        currentDraftItems: draftPlan,
        targetDayIndex,
      });
      if (res.ok) {
        markDraftModified();
        setDraftPlan(res.items);
        setDraftStatus('Taslak');
      }
      setLastMode(res.mode);
      if (res.notice) setBannerNotice(res.notice);
    } finally {
      setReplanningDayIdx(null);
    }
  };

  const handleGeneratePlan = async () => {
    if (!hasSelectedStudent || loadingPlan) return;
    const qAfter = checkAndConsumeQuota();
    if (!qAfter) return;

    setLoadingPlan(true);
    setTransferFeedback(null);
    setBannerNotice(null);
    try {
      const res = await generateCoachWeeklyPlanWithAi({
        userId,
        planDailyLimit: quota.dailyLimit,
        student,
        tasks,
        exams,
        studyLogs,
        wizardParams: currentWizardParams,
      });
      if (res.quotaExceeded) {
        setBannerNotice(res.notice || AI_QUOTA_EXCEEDED_MESSAGE);
        refreshQuota();
        return;
      }
      setDraftPlan(res.items);
      setPlanSummary(res.summary);
      setDraftStatus('Taslak');
      setCalendarWeekPage(0);
      setLastMode(res.mode);
      setPlanStage(5);
      if (res.notice) setBannerNotice(res.notice);
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleUpdateDraftItem = (itemId: string, patch: Partial<DraftWeeklyPlanItem>) => {
    markDraftModified();
    setDraftPlan((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const merged = { ...item, ...patch };
        if (patch.pedagogicalType !== undefined) {
          merged.type = mapPedagogicalTypeToStudyTaskType(patch.pedagogicalType, merged.type);
          merged.methodSummary = PEDAGOGICAL_TYPE_LABELS[patch.pedagogicalType];
          if (patch.pedagogicalType === 'konu_ogrenme' && patch.targetQuestions === undefined) {
            merged.targetQuestions = 0;
          }
        }
        if (patch.subject !== undefined) {
          const visuals = getSubjectVisualsForCatalog(patch.subject, subjectCatalog);
          merged.accentHex = visuals.accentHex;
          merged.bgClass = visuals.bgClass;
          merged.textClass = visuals.textClass;
          merged.borderClass = visuals.borderClass;
        }
        if (patch.dayIndex !== undefined) {
          const { dueDate, dayLabel } = computeDueDateAndLabel(startDate, patch.dayIndex);
          merged.dueDate = dueDate;
          merged.dayLabel = dayLabel;
        }
        return merged;
      })
    );
  };

  const handleAddManualDraftRow = (targetDayIdx?: number) => {
    if (!hasSelectedStudent) return;
    const defaultDay = targetDayIdx ?? studyDays[0] ?? 0;
    const defaultSub = prioritySubjects[0] || subjectCatalog[0]?.name;
    const newRow = createManualDraftPlanItem({
      student,
      startDate,
      dayIndex: defaultDay,
      subjectName: defaultSub,
    });
    setDraftPlan((prev) => [...prev, newRow]);
    if (!planSummary) {
      setPlanSummary(
        `${student.full_name} için koç tarafından özelleştirilmiş çalışma programı taslağı.`
      );
    }
    setDraftStatus('Taslak');
    setTransferFeedback(null);
    setEditingItemId(newRow.id);
  };

  const handleMoveDraftItemInList = (sourceId: string, direction: -1 | 1) => {
    const idx = draftPlan.findIndex((i) => i.id === sourceId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= draftPlan.length) return;
    markDraftModified();
    setDraftPlan((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleDropOnItemOrDay = (targetDayIndex: number, targetItemId?: string) => {
    if (!draggingItemId) return;
    const srcIdx = draftPlan.findIndex((i) => i.id === draggingItemId);
    if (srcIdx < 0) {
      setDraggingItemId(null);
      return;
    }
    markDraftModified();
    const { dueDate, dayLabel } = computeDueDateAndLabel(startDate, targetDayIndex);
    setDraftPlan((prev) => {
      const next = [...prev];
      const [moved] = next.splice(srcIdx, 1);
      const updatedMoved: DraftWeeklyPlanItem = {
        ...moved,
        dayIndex: targetDayIndex,
        dueDate,
        dayLabel,
      };
      if (targetItemId) {
        const destIdx = next.findIndex((i) => i.id === targetItemId);
        if (destIdx >= 0) {
          next.splice(destIdx, 0, updatedMoved);
          return next;
        }
      }
      next.push(updatedMoved);
      return next;
    });
    setDraggingItemId(null);
  };

  const handleDuplicateDraftItem = (itemId: string) => {
    const idx = draftPlan.findIndex((i) => i.id === itemId);
    const source = idx >= 0 ? draftPlan[idx] : null;
    if (!source) return;
    markDraftModified();
    const copy: DraftWeeklyPlanItem = {
      ...source,
      id: `dup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: `${source.title} (Kopya)`,
    };
    setDraftPlan((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const handleDeleteDraftItem = (itemId: string) => {
    markDraftModified();
    setDraftPlan((prev) => prev.filter((item) => item.id !== itemId));
    if (editingItemId === itemId) setEditingItemId(null);
  };

  const handleSaveDraftOnly = () => {
    if (!hasSelectedStudent || draftPlan.length === 0) return;
    const nowLabel = new Date().toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const ok = saveCoachStudioDraft(userId, student.id, {
      draftPlan,
      planSummary,
      wizardParams: currentWizardParams,
      savedAt: nowLabel,
      lastApprovedHash: lastApprovedHash || undefined,
      status: 'Taslak',
    });
    if (ok) {
      setDraftStatus('Taslak');
      setLastSavedAt(nowLabel);
      setTransferFeedback({
        type: 'info',
        text: `Taslak kaydedildi (${nowLabel}). Öğrenciye henüz atanmadı; düzenlemeye devam edebilirsiniz.`,
      });
    } else {
      setTransferFeedback({
        type: 'error',
        text: 'Taslak tarayıcı önbelleğine kaydedilemedi.',
      });
    }
  };

  const handleAddTextRecommendationToPlan = (recText: string, defaultSub?: string) => {
    if (!hasSelectedStudent) return;
    const matchedSub =
      subjectCatalog.find((s) =>
        recText.toLocaleLowerCase('tr-TR').includes(s.name.toLocaleLowerCase('tr-TR'))
      ) ||
      subjectCatalog.find((s) => s.name === defaultSub) ||
      subjectCatalog[0];
    const targetDay = studyDays[0] ?? 0;
    const row = createManualDraftPlanItem({
      student,
      startDate,
      dayIndex: targetDay,
      subjectName: matchedSub?.name,
      pedagogicalType: recText.toLowerCase().includes('tekrar')
        ? 'aralikli_tekrar'
        : recText.toLowerCase().includes('yanlış')
        ? 'yanlis_analizi'
        : 'soru_cozumu',
      topic: recText.slice(0, 72),
      durationMinutes: 45,
      targetQuestions: 25,
      coachNote: `Net Avcısı önerisinden eklendi: ${recText}`,
      deficitSource: 'deneme_ai',
    });
    setDraftPlan((prev) => [...prev, row]);
    setDraftStatus('Taslak');
    setTransferFeedback({
      type: 'info',
      text: `"${row.title}" Net Avcısı önerisinden taslak programa eklendi.`,
    });
    setActiveTab('plan');
    setPlanStage(5);
  };

  const handleAddSuggestedChatTaskToPlan = (
    suggestion: SuggestedChatTask,
    openEditorAfter = false
  ) => {
    if (!hasSelectedStudent) return;
    const strictSub =
      subjectCatalog.find((s) => s.name.toLowerCase() === suggestion.subject.toLowerCase()) ||
      subjectCatalog[0];
    const resolvedSubject = strictSub?.name || suggestion.subject;
    const visuals = getSubjectVisualsForCatalog(resolvedSubject, subjectCatalog);
    const { dueDate, dayLabel } = computeDueDateAndLabel(startDate, suggestion.dayIndex || 0);
    const newId = `chat-sug-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nextRow: DraftWeeklyPlanItem = {
      id: newId,
      dayIndex: suggestion.dayIndex || 0,
      dayLabel,
      dueDate,
      subject: resolvedSubject,
      topic: suggestion.topic,
      title: suggestion.title,
      description: suggestion.coachNote,
      type: suggestion.type,
      pedagogicalType:
        suggestion.type === 'konu'
          ? 'konu_ogrenme'
          : suggestion.type === 'tekrar'
          ? 'aralikli_tekrar'
          : suggestion.type === 'deneme'
          ? 'brans_denemesi'
          : 'soru_cozumu',
      methodSummary: 'Strateji Ortağı AI Önerisi',
      durationMinutes: suggestion.durationMinutes,
      targetQuestions: suggestion.targetQuestions,
      priority: suggestion.priority,
      difficulty: suggestion.priority === 'Yüksek' ? 'Zor' : 'Orta',
      xpReward: suggestion.priority === 'Yüksek' ? 75 : 50,
      coachNote: suggestion.coachNote,
      deficitSource: 'koc_manuel',
      accentHex: visuals.accentHex,
      bgClass: visuals.bgClass,
      textClass: visuals.textClass,
      borderClass: visuals.borderClass,
    };

    setDraftPlan((prev) => [...prev, nextRow]);
    if (!planSummary) {
      setPlanSummary(`${student.full_name} için koç strateji sohbetinden derlenen çalışma taslağı.`);
    }
    setDraftStatus('Taslak');
    setTransferFeedback({
      type: 'info',
      text: `"${nextRow.title}" haftalık program taslağına eklendi. Düzenleyip onaylayabilirsiniz.`,
    });
    if (openEditorAfter) {
      setEditingItemId(newId);
    }
    setActiveTab('plan');
    setPlanStage(5);
  };

  const handleRejectSuggestedChatTask = (turnId: string, suggestionIndex: number) => {
    setChatTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turnId || !t.suggestedTasks) return t;
        return {
          ...t,
          suggestedTasks: t.suggestedTasks.filter((_, idx) => idx !== suggestionIndex),
        };
      })
    );
  };

  const composeFilteredBulletinText = (rawText: string): string => {
    if (!bulletins) return rawText;
    const ms = bulletins.metricsSummary;
    const blocks: string[] = [];
    if (bulletinSections.studySummary) {
      blocks.push(
        `• Haftalık Çalışma: ${(ms.weeklyMinutes / 60).toFixed(1)} saat (${ms.weeklyMinutes} dk) · ${ms.weeklyQuestions} soru`
      );
    }
    if (bulletinSections.taskDiscipline) {
      blocks.push(
        ms.taskCompletionRate !== null
          ? `• Görev Disiplini: %${ms.taskCompletionRate} (${ms.completedTasksCount}/${ms.totalActiveTasksCount} görev tamamlandı)`
          : '• Görev Disiplini: Açık atanmış görev yok'
      );
    }
    if (bulletinSections.examAnalysis) {
      blocks.push(
        ms.latestExamNet !== null
          ? `• Son Deneme Sonucu: ${ms.latestExamNet} Net${
              ms.examNetDelta !== null
                ? ` (${ms.examNetDelta >= 0 ? '+' : ''}${ms.examNetDelta} net değişim)`
                : ''
            }`
          : '• Son Deneme Sonucu: Henüz kayıtlı deneme bulunmuyor'
      );
    }
    if (bulletinSections.coachAssessment) {
      blocks.push(`\n${rawText}`);
    }
    return blocks.join('\n').trim() || rawText;
  };

  const buildWeeklyPlanPdfPayload = () => ({
    startDate,
    endDate,
    planDurationDays,
    dailyHours,
    dailyQuestionTarget,
    goalSummary,
    analysisSummary: planSummary,
    summary:
      planSummary ||
      `${student.full_name} için ${planDurationDays} günlük çalışma programı (${draftPlan.length} görev bloğu).`,
    selectedDeficits: selectedDeficits.map((d) => ({
      subject: d.subject,
      topic: d.topic,
      subtopic: d.subtopic,
      source: d.source,
      severity: d.severity,
    })),
    repetitionAndMockPlan:
      mockExamFrequency !== 'yok'
        ? `Deneme Sıklığı: ${mockExamFrequency === 'haftada_1' ? 'Haftada 1 Genel Deneme' : 'Haftada 2 Genel Deneme'} · Aralıklı Tekrar (+2 / +5 / +14 gün) otomatik entegre edildi.`
        : 'Aralıklı Tekrar (+2 / +5 gün) blokları aktif çalışma günlerine dağıtıldı.',
    coachGeneralAssessment:
      coachGeneralAssessment.trim() ||
      qualityExceptionNote.trim() ||
      coachInstruction.trim() ||
      undefined,
    qualityScoreLabel: `${qualityReport.passedCount}/12 (%${qualityReport.score})`,
    breakNote,
    items: draftPlan,
  });

  const handleOpenPdfPreview = async () => {
    if (!hasSelectedStudent || loadingPdfPreview) return;
    setLoadingPdfPreview(true);
    setPdfNotice(null);
    try {
      const { blob, fileName, title } = await generateVerifiedPdfBlob('ai_weekly_plan', {
        student,
        coachProfile,
        tasks,
        exams,
        studyLogs,
        proofs: [],
        pomodoroSessions,
        branchEvaluations: [],
        parentMeetings: [],
        aiWeeklyPlan: buildWeeklyPlanPdfPayload(),
      });
      setPdfPreviewBlob(blob);
      setPdfPreviewFileName(fileName);
      setPdfPreviewTitle(title);
    } catch {
      setPdfNotice('PDF önizleme oluşturulurken bir hata oluştu.');
    } finally {
      setLoadingPdfPreview(false);
    }
  };

  const handlePrintWeeklyPlanPdf = async () => {
    if (!hasSelectedStudent || loadingPrintPdf) return;
    setLoadingPrintPdf(true);
    setPdfNotice(null);
    try {
      const { blob, fileName } = await generateVerifiedPdfBlob('ai_weekly_plan', {
        student,
        coachProfile,
        tasks,
        exams,
        studyLogs,
        proofs: [],
        pomodoroSessions,
        branchEvaluations: [],
        parentMeetings: [],
        aiWeeklyPlan: buildWeeklyPlanPdfPayload(),
      });
      const res = printPdfBlobSafely(blob, fileName);
      if (!res.printed) {
        setPdfNotice(`${fileName} mobil yazdırma uyumluluğu için indirildi.`);
      }
    } catch {
      setPdfNotice('PDF yazdırılırken beklenmeyen bir hata oluştu.');
    } finally {
      setLoadingPrintPdf(false);
    }
  };

  const handleExportPdf = async (
    tab: StudioTab,
    reportType: 'ai_weekly_plan' | 'ai_exam_xray' | 'ai_parent_bulletin',
    customBulletinTitle?: string,
    customBulletinContent?: string
  ) => {
    if (!hasSelectedStudent || exportingPdfTab) return;
    setExportingPdfTab(tab);
    setPdfNotice(null);
    try {
      const res = await downloadCoachPdfReport(reportType, {
        student,
        coachProfile,
        tasks,
        exams,
        studyLogs,
        proofs: [],
        pomodoroSessions,
        branchEvaluations: [],
        parentMeetings: [],
        aiWeeklyPlan: reportType === 'ai_weekly_plan' ? buildWeeklyPlanPdfPayload() : undefined,
        aiExamXray:
          reportType === 'ai_exam_xray' && xrayResult
            ? { ...xrayResult, coachNotes: xrayCoachNotes }
            : undefined,
        aiParentBulletin:
          reportType === 'ai_parent_bulletin' && bulletins
            ? {
                activeToneTitle: customBulletinTitle || 'Veli Bilgilendirme Bülteni (Seçili Bölümler)',
                editedContent: composeFilteredBulletinText(
                  customBulletinContent || bulletins.whatsappWarm
                ),
                drafts: {
                  ...bulletins,
                  whatsappWarm: composeFilteredBulletinText(bulletins.whatsappWarm),
                  formalMeeting: composeFilteredBulletinText(bulletins.formalMeeting),
                  monthlyReport: composeFilteredBulletinText(bulletins.monthlyReport),
                },
              }
            : undefined,
      });
      setPdfNotice(
        `${res.fileName} doğrulandı ve indirildi${
          res.byteLength ? ` (${Math.round(res.byteLength / 1024)} KB)` : ''
        }.`
      );
    } catch {
      setPdfNotice('PDF oluşturulurken beklenmeyen bir durum oluştu; lütfen tekrar deneyin.');
    } finally {
      setExportingPdfTab(null);
    }
  };

  const handleTransferDraftsToTasks = async () => {
    if (!hasSelectedStudent || draftPlan.length === 0 || assigningPlan) return;

    if (!qualityReport.passedCritical && !qualityExceptionNote.trim()) {
      setTransferFeedback({
        type: 'error',
        text: 'Kritik kalite kontrol uyarısı varken program sessizce onaylanamaz. Taslağı düzeltin veya istisna gerekçesi yazın.',
      });
      return;
    }

    if (
      draftStatus === 'Onaylandı ve Öğrenciye Atandı' &&
      lastApprovedHash &&
      currentDraftHash === lastApprovedHash
    ) {
      setTransferFeedback({
        type: 'info',
        text: 'Bu program sürümü zaten onaylanıp öğrenciye atandı. Değişiklik yapmadan yeniden atama yapılamaz.',
      });
      return;
    }

    const { tasksToAdd, skippedDuplicatesCount } = buildDeduplicatedTasksFromPlan({
      draftItems: draftPlan,
      existingTasks: tasks,
      studentId: student.id,
      coachName: coachProfile.full_name,
      startDate,
      publishedToStudent: true,
    });

    if (tasksToAdd.length === 0) {
      setTransferFeedback({
        type: 'info',
        text: `Tüm taslak satırları (${skippedDuplicatesCount} görev) öğrencinin mevcut listesinde zaten yer aldığı için mükerrer görev oluşturulmadı.`,
      });
      return;
    }

    setAssigningPlan(true);
    setTransferFeedback(null);
    try {
      const res = await Promise.resolve(onAddBatchTasks(tasksToAdd));
      if (!res.ok) {
        setTransferFeedback({
          type: 'error',
          text:
            res.message ||
            'Görevlerin veritabanına kaydedilmesi sırasında hata oluştu. Hiçbir görev sahte onaylanmadı.',
        });
        return;
      }

      const added = res.addedCount ?? tasksToAdd.length;
      const failed = res.failedCount ?? 0;
      const nowLabel = new Date().toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit',
      });

      if (failed > 0) {
        setTransferFeedback({
          type: 'error',
          text:
            res.message ||
            `${added} görev veritabanına yazıldı ancak ${failed} görev kaydedilemedi. Taslak durumunda bırakıldı.`,
        });
        return;
      }

      setDraftStatus('Onaylandı ve Öğrenciye Atandı');
      setLastApprovedHash(currentDraftHash);
      setLastSavedAt(nowLabel);
      saveCoachStudioDraft(userId, student.id, {
        draftPlan,
        planSummary,
        wizardParams: currentWizardParams,
        savedAt: nowLabel,
        lastApprovedHash: currentDraftHash,
        lastApprovedAt: nowLabel,
        status: 'Onaylandı ve Öğrenciye Atandı',
      });

      setTransferFeedback({
        type: 'success',
        text:
          `${added} görev onaylandı ve ${student.full_name} öğrencisinin çalışma listesine kalıcı olarak atandı.` +
          (skippedDuplicatesCount > 0
            ? ` (${skippedDuplicatesCount} mevcut mükerrer satır atlandı.)`
            : ''),
      });
    } finally {
      setAssigningPlan(false);
    }
  };

  const handleRunExamXray = async () => {
    if (!hasSelectedStudent || exams.length === 0 || loadingXray) return;
    const qAfter = checkAndConsumeQuota();
    if (!qAfter) return;

    setLoadingXray(true);
    setBannerNotice(null);
    xrayEditedByCoachRef.current = false;
    try {
      const res = await generateExamXrayWithAi({
        userId,
        planDailyLimit: quota.dailyLimit,
        student,
        tasks,
        exams,
        studyLogs,
      });
      if (res.quotaExceeded) {
        setBannerNotice(res.notice || AI_QUOTA_EXCEEDED_MESSAGE);
        refreshQuota();
        return;
      }
      setXrayResult(res);
      setLastMode(res.mode);
      if (res.notice) setBannerNotice(res.notice);
    } finally {
      setLoadingXray(false);
    }
  };

  const handleGenerateBulletins = async () => {
    if (!hasSelectedStudent || loadingBulletins) return;
    const qAfter = checkAndConsumeQuota();
    if (!qAfter) return;

    setLoadingBulletins(true);
    setBannerNotice(null);
    bulletinsEditedByCoachRef.current = false;
    try {
      const res = await generateParentBulletinsWithAi({
        userId,
        planDailyLimit: quota.dailyLimit,
        student,
        coachProfile,
        tasks,
        exams,
        studyLogs,
        pomodoroSessions,
      });
      if (res.quotaExceeded) {
        setBannerNotice(res.notice || AI_QUOTA_EXCEEDED_MESSAGE);
        refreshQuota();
        return;
      }
      setBulletins(res);
      setLastMode(res.mode);
      if (res.notice) setBannerNotice(res.notice);
    } finally {
      setLoadingBulletins(false);
    }
  };

  const handleCopyDraft = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(composeFilteredBulletinText(value));
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleSendCoachPrompt = async (overridePrompt?: string) => {
    const clean = (overridePrompt ?? chatInput).trim();
    if (!clean || !hasSelectedStudent || loadingChat) return;

    const qAfter = checkAndConsumeQuota();
    if (!qAfter) return;

    if (!overridePrompt) setChatInput('');
    setBannerNotice(null);

    const userTurn: AiChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
      createdAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
    };
    const nextHistory = [...chatTurns, userTurn];
    setChatTurns(nextHistory);
    setLoadingChat(true);

    try {
      const res = await sendCoachChatWithAi({
        userId,
        planDailyLimit: quota.dailyLimit,
        prompt: clean,
        history: nextHistory,
        student,
        tasks,
        exams,
        studyLogs,
      });

      if (res.quotaExceeded) {
        setBannerNotice(res.notice || AI_QUOTA_EXCEEDED_MESSAGE);
        refreshQuota();
        return;
      }

      if (!res.ok) {
        setChatTurns((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text:
              res.error ||
              'Canlı AI strateji servisine ulaşılamadı. Sahte yanıt üretilmedi; lütfen yeniden deneyin.',
            isError: true,
            retryPrompt: clean,
            createdAt: new Date().toLocaleTimeString('tr-TR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
        return;
      }

      setLastMode('gemini');
      setChatTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          mode: 'gemini',
          suggestedTasks: res.suggestedTasks,
          createdAt: new Date().toLocaleTimeString('tr-TR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } finally {
      setLoadingChat(false);
    }
  };

  const effectiveMode: AiEngineMode =
    serverStatus?.configured && lastMode === 'gemini' ? 'gemini' : 'rule_based';
  const dailyBudgetMinutes = Math.round(
    dailyHours * 60 * (intensity === 'hafif' ? 0.85 : intensity === 'yogun' ? 1.15 : 1)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-[#172B3A]/40 backdrop-blur-[2px] print-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mahfaza AI Koç Stüdyosu"
    >
      <div className="w-full h-full sm:max-w-[1380px] sm:w-[96vw] sm:h-[92vh] sm:rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] shadow-2xl flex flex-col overflow-hidden">
        {/* Studio Header */}
        <div className="bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#0F766E]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#172B3A] tracking-tight">
                  AI Koç Stüdyosu
                </h2>
                <span className="text-xs text-[#64748B] tabular-nums">
                  {effectiveMode === 'gemini' ? 'Canlı Gemini AI' : 'Akıllı Pedagojik Motor'} ·{' '}
                  {quota.dailyLimit === null
                    ? 'Sınırsız AI'
                    : `Kalan: ${quota.remaining}/${quota.dailyLimit}`}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#64748B]">
                <UserCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                {hasSelectedStudent ? (
                  <span className="truncate font-semibold text-[#172B3A]">
                    {student.full_name} ·{' '}
                    <span className="font-normal text-[#64748B]">
                      {getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}
                    </span>
                  </span>
                ) : (
                  <span className="text-[#D97706] font-semibold">Henüz öğrenci seçilmedi</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {coachStudents.length > 0 && onSelectStudent && (
              <div className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#0F766E]" />
                <select
                  aria-label="AI Stüdyosu Aktif Öğrenci Seçici"
                  value={student.id || ''}
                  onChange={(e) => {
                    if (e.target.value) onSelectStudent(e.target.value);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#172B3A] focus:border-[#0F766E] focus:outline-none max-w-[240px]"
                >
                  {!student.id && <option value="">Öğrenci seçin...</option>}
                  {coachStudents.map((cs) => {
                    const csId = cs.id || '';
                    const csExam = cs.exam_type
                      ? getExamProfileSummaryLabel(cs.exam_type, cs.ayt_field)
                      : 'Sınav Profili';
                    return (
                      <option key={csId || cs.full_name} value={csId}>
                        {cs.full_name || 'Öğrenci'} · {csExam}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {activeTab !== 'plan' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('plan');
                  setOtherToolsMenuOpen(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Program Oluşturucuya Dön
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setOtherToolsMenuOpen((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                  activeTab !== 'plan'
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-white hover:bg-[#F8FAFC] text-[#172B3A] border-[#E2E8F0]'
                }`}
              >
                <span>Diğer Araçlar</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {otherToolsMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-[#E2E8F0] shadow-xl py-1.5 z-40">
                  {(
                    [
                      {
                        id: 'xray',
                        label: 'Net Avcısı (Deneme Röntgeni)',
                        icon: Target,
                      },
                      {
                        id: 'bulletin',
                        label: 'Veli Bülteni',
                        icon: FileSpreadsheet,
                      },
                      {
                        id: 'chat',
                        label: 'Strateji Ortağı',
                        icon: MessageSquare,
                      },
                    ] as const
                  ).map((tool) => {
                    const ToolIcon = tool.icon;
                    const isCur = activeTab === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tool.id);
                          setOtherToolsMenuOpen(false);
                        }}
                        className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition ${
                          isCur
                            ? 'bg-[#F0FDFA] text-[#0F766E]'
                            : 'text-[#172B3A] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <ToolIcon className="w-4 h-4 text-[#0F766E] shrink-0" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="AI Stüdyosunu Kapat"
              className="p-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#64748B] hover:text-[#172B3A] transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Notice & Quota Banners */}
        {(bannerNotice || !quota.allowed || pdfNotice) && (
          <div className="px-4 sm:px-6 pt-3 space-y-2 shrink-0">
            {!quota.allowed && (
              <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2 text-xs text-[#92400E]">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                  <span>{AI_QUOTA_EXCEEDED_MESSAGE}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToPackages();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Paketleri İncele
                </button>
              </div>
            )}

            {bannerNotice && quota.allowed && (
              <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs text-[#0F766E] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {bannerNotice === AI_UNCONFIGURED_BANNER
                    ? 'Canlı Gemini API anahtarı tanımlı olmadığından Yerel Pedagojik Motor ile tam kapsamlı planlama yapılıyor.'
                    : bannerNotice}
                </span>
              </div>
            )}

            {pdfNotice && (
              <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] flex items-center justify-between gap-2">
                <span>{pdfNotice}</span>
                <button
                  type="button"
                  onClick={() => setPdfNotice(null)}
                  className="text-[#0F766E] hover:text-[#172B3A]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Main Workspace Scroll Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {!hasSelectedStudent ? (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-10 text-center space-y-3 max-w-lg mx-auto my-8">
              <Users className="w-10 h-10 text-[#0F766E] mx-auto" />
              <h3 className="text-base font-bold text-[#172B3A]">Aktif Öğrenci Seçin</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                AI Koç Stüdyosu yalnızca seçili öğrencinin gerçek verileriyle çalışır. Üst menüden bir öğrenci seçerek 5 adımlı program oluşturucuyu başlatabilirsiniz.
              </p>
            </div>
          ) : (
            <>
              {/* ================================================================ */}
              {/* PRIMARY SCREEN: 5-STEP GUIDED ACADEMIC PLAN STUDIO               */}
              {/* ================================================================ */}
              {activeTab === 'plan' && (
                <div className="space-y-4">
                  {/* 5-Step Horizontal Stepper */}
                  <div className="bg-white rounded-2xl border border-[#E2E8F0] p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 flex-1">
                      {PLAN_STAGE_LABELS.map((st) => {
                        const isActive = planStage === st.stage;
                        const isDone =
                          (st.stage === 1 && planStage > 1) ||
                          (st.stage === 2 && planStage > 2) ||
                          (st.stage === 3 && selectedDeficits.length > 0 && planStage > 3) ||
                          (st.stage === 4 && draftPlan.length > 0 && planStage > 4) ||
                          (st.stage === 5 && draftStatus === 'Onaylandı ve Öğrenciye Atandı');
                        return (
                          <button
                            key={st.stage}
                            type="button"
                            onClick={() => setPlanStage(st.stage)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition border ${
                              isActive
                                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                : isDone
                                ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4] hover:bg-[#CCFBF1]'
                                : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] hover:text-[#172B3A]'
                            }`}
                          >
                            <span>{st.short}</span>
                            {st.stage === 3 && selectedDeficits.length > 0 && (
                              <span className="tabular-nums opacity-85">({selectedDeficits.length})</span>
                            )}
                            {st.stage === 5 && draftPlan.length > 0 && (
                              <span className="tabular-nums opacity-85">({draftPlan.length})</span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="text-[11px] font-semibold text-[#64748B] px-2">
                      {draftStatus}
                      {lastSavedAt ? ` · ${lastSavedAt}` : ''}
                    </div>
                  </div>

                  {/* ============================================================ */}
                  {/* ADIM 1: ÖĞRENCİ PROFİLİ                                      */}
                  {/* ============================================================ */}
                  {planStage === 1 && (
                    <div className="space-y-4">
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-bold text-[#172B3A]">
                              Adım 1 · Öğrenci Profili ve Koşullar
                            </h3>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Sınav türü, alan, hedef okul/puan, günlük çalışma süresi, uygun günler ve okul/kurs koşullarını doğrulayın.
                            </p>
                          </div>
                          {student.exam_type === 'KPSS' && (
                            <select
                              value={kpssLevel}
                              onChange={(e) => setKpssLevel(e.target.value as KpssLevel)}
                              aria-label="KPSS Düzeyi"
                              className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#172B3A]"
                            >
                              <option value="lisans">KPSS Lisans</option>
                              <option value="onlisans">KPSS Ön Lisans</option>
                              <option value="ortaogretim">KPSS Ortaöğretim</option>
                            </select>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                            <div className="text-[11px] text-[#64748B]">Öğrenci & Sınav Alanı</div>
                            <div className="font-bold text-[#172B3A] mt-0.5 truncate">
                              {student.full_name}
                            </div>
                            <div className="text-[11px] text-[#0F766E] font-semibold mt-0.5">
                              {getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                            <div className="text-[11px] text-[#64748B]">Hedef Üniversite / Bölüm</div>
                            <div className="font-bold text-[#172B3A] mt-0.5 truncate">
                              {student.target_university || 'Belirtilmemiş'}
                            </div>
                            <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {student.target_department || (student.target_score ? `Hedef: ${student.target_score}` : 'Profil bilgisi eksik')}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                            <div className="text-[11px] text-[#64748B]">Günlük Çalışma Kapasitesi</div>
                            <div className="font-bold text-[#0F766E] mt-0.5">
                              {dailyHours} saat ({dailyBudgetMinutes} dk) · {dailyQuestionTarget} soru
                            </div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">
                              Haftalık {studyDays.length} çalışma · {restDays.length} dinlenme günü
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                            <div className="text-[11px] text-[#64748B]">Mevcut Görev Disiplini</div>
                            <div className="font-bold text-[#172B3A] mt-0.5">
                              %{completionRatePercent} tamamlama
                            </div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">
                              Seri: {student.streak_days ?? 0} gün · {student.league || 'Gümüş'} Lig
                            </div>
                          </div>
                        </div>

                        {missingProfileFields.length > 0 && (
                          <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs space-y-1">
                            <div className="font-bold text-[#92400E]">
                              Tamamlanması Önerilen Profil / Koşul Alanları
                            </div>
                            <div className="text-[11px] text-[#92400E]">
                              {missingProfileFields.join(' · ')} — Eksik alanlar için uydurma veri üretilmez; mevcut verilere göre devam edebilir veya aşağıdan günlük saat/okul koşullarını girebilirsiniz.
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Günlük Çalışma Saati
                            </span>
                            <input
                              type="number"
                              min={0.5}
                              max={12}
                              step={0.5}
                              value={dailyHours}
                              onChange={(e) =>
                                setDailyHours(Math.max(0.5, Math.min(12, Number(e.target.value) || 3.5)))
                              }
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Günlük Soru Hedefi
                            </span>
                            <input
                              type="number"
                              min={15}
                              max={350}
                              step={5}
                              value={dailyQuestionTarget}
                              onChange={(e) =>
                                setDailyQuestionTarget(
                                  Math.max(15, Math.min(350, Number(e.target.value) || 90))
                                )
                              }
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Okul / Kurs / Özel Ders Saatleri
                            </span>
                            <input
                              type="text"
                              value={schoolCourseHoursNote}
                              onChange={(e) => setSchoolCourseHoursNote(e.target.value)}
                              placeholder="Örn: Hafta içi 08:30-15:30 okul..."
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Öğrenme Hızı & Odak Süresi
                            </span>
                            <input
                              type="text"
                              value={learningPaceNote}
                              onChange={(e) => setLearningPaceNote(e.target.value)}
                              placeholder="Örn: 40 dk bloklarla daha verimli..."
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <span className="font-semibold text-[#172B3A] block">Uygun Çalışma Günleri</span>
                            <div className="flex flex-wrap gap-1.5">
                              {WEEKDAY_CHIPS.map((d) => {
                                const selected = studyDays.includes(d.idx);
                                return (
                                  <button
                                    key={d.idx}
                                    type="button"
                                    onClick={() => toggleStudyDay(d.idx)}
                                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold border transition ${
                                      selected
                                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                        : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                                    }`}
                                  >
                                    {d.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <span className="font-semibold text-[#172B3A] block">
                              Dinlenme Günleri
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {WEEKDAY_CHIPS.map((d) => {
                                const selected = restDays.includes(d.idx);
                                return (
                                  <button
                                    key={d.idx}
                                    type="button"
                                    onClick={() => toggleRestDay(d.idx)}
                                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold border transition ${
                                      selected
                                        ? 'bg-[#FFFBEB] text-[#D97706] border-[#D97706]'
                                        : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                                    }`}
                                  >
                                    {d.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-[#E2E8F0] flex justify-end">
                          <button
                            type="button"
                            onClick={() => setPlanStage(2)}
                            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <span>2. Akademik Analize Geç</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ============================================================ */}
                  {/* ADIM 2: AKADEMİK ANALİZ                                      */}
                  {/* ============================================================ */}
                  {planStage === 2 && (
                    <div className="space-y-4">
                      {/* 7d / 30d Real Performance Summary */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                          <div>
                            <span className="text-[#64748B]">Son Deneme: </span>
                            <span className="font-bold text-[#172B3A]">
                              {exams.length > 0 ? studentKpis.latestNetLabel : 'Kayıt yok'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#64748B]">Son 7 Gün: </span>
                            <span className="font-bold text-[#172B3A]">
                              {(xrayMetrics.mins7 / 60).toFixed(1)} sa · {xrayMetrics.qs7} soru
                            </span>
                          </div>
                          <div>
                            <span className="text-[#64748B]">Son 30 Gün: </span>
                            <span className="font-bold text-[#172B3A]">
                              {(xrayMetrics.mins30 / 60).toFixed(1)} sa · {xrayMetrics.qs30} soru
                            </span>
                          </div>
                          <div>
                            <span className="text-[#64748B]">Tamamlama: </span>
                            <span className="font-bold text-[#0F766E]">
                              {studentKpis.taskCompletionLabel}
                            </span>
                          </div>
                          {exams.length > 0 && (
                            <div>
                              <span className="text-[#64748B]">Öncelikli Ders: </span>
                              <span className="font-bold text-[#D97706]">
                                {studentKpis.weakestSubjectLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* AI Academic Analysis & Kuzgun Insight Card */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-[#172B3A]">
                              Akademik Durum Raporu &amp; Kuzgun Akademik Analizi
                            </h3>
                            <p className="text-[11px] text-[#64748B]">
                              Deneme netleri, görev uyumu, çalışma logları ve seçili eksikleri birleştirerek en kritik 3 gelişim alanını çıkarır.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={loadingAcademicAnalysis || !hasSelectedStudent}
                            onClick={handleAnalyzeStudentWithAi}
                            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {loadingAcademicAnalysis
                                ? 'Analiz Ediliyor...'
                                : academicAnalysisReport
                                ? 'Analizi Yenile'
                                : 'Yapay Zekâ ile Analiz Et'}
                            </span>
                          </button>
                        </div>

                        {academicAnalysisReport && (
                          <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                    academicAnalysisReport.riskLevel === 'yüksek'
                                      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                                      : academicAnalysisReport.riskLevel === 'düşük'
                                      ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                                      : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                                  }`}
                                >
                                  Risk Seviyesi:{' '}
                                  {academicAnalysisReport.riskLevel === 'yüksek'
                                    ? 'Yüksek'
                                    : academicAnalysisReport.riskLevel === 'düşük'
                                    ? 'Düşük'
                                    : 'Orta'}
                                </span>
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]">
                                  {academicAnalysisReport.generatedByAi
                                    ? 'Gemini AI Analizi'
                                    : 'Kural Tabanlı Yerel Analiz'}
                                </span>
                              </div>
                              <span className="text-[11px] text-[#64748B] tabular-nums">
                                {new Date(academicAnalysisReport.generatedAt).toLocaleTimeString('tr-TR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>

                            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                              <div className="text-[11px] font-bold text-[#172B3A]">Genel Durum Özeti</div>
                              <p className="text-xs text-[#334155] leading-relaxed">
                                {academicAnalysisReport.situationSummary}
                              </p>
                            </div>

                            <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] space-y-1">
                              <div className="text-[11px] font-bold text-[#0F766E]">
                                Kuzgun Akademik Değerlendirmesi
                              </div>
                              <p className="text-xs text-[#134E4A] leading-relaxed">
                                {academicAnalysisReport.kuzgunInsight}
                              </p>
                            </div>

                            {academicAnalysisReport.top3GrowthAreas.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-bold text-[#172B3A]">
                                  Öncelikli 3 Gelişim Alanı
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                  {academicAnalysisReport.top3GrowthAreas.map((area, idx) => (
                                    <div
                                      key={`${area.area}-${idx}`}
                                      className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-1"
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span className="font-bold text-[#172B3A] truncate">
                                          {idx + 1}. {area.area}
                                        </span>
                                      </div>
                                      <div className="inline-block px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-semibold text-[#B45309]">
                                        {area.rootCause}
                                      </div>
                                      <p className="text-[11px] text-[#475569] leading-snug">
                                        {area.actionHint}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {academicAnalysisReport.assumptionsAndUncertainty && (
                              <p className="text-[11px] text-[#64748B] italic">
                                Not ve Belirsizlik Payı: {academicAnalysisReport.assumptionsAndUncertainty}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {exams.length === 0 && (
                        <div className="bg-[#FFFBEB] rounded-2xl border border-[#FDE68A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-bold text-[#172B3A]">
                              Bu öğrencinin henüz deneme kaydı bulunmuyor.
                            </div>
                            <p className="text-[#64748B]">
                              İsterseniz önce deneme ekleyebilir veya sonraki adımda doğrudan müfredattan eksik konu seçerek ilerleyebilirsiniz.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJumpToAddExam();
                            }}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white font-semibold whitespace-nowrap shrink-0"
                          >
                            Deneme Ekleyerek Analiz Et
                          </button>
                        </div>
                      )}

                      {/* Subject Breakdown & Error Root-Cause Classification */}
                      {subjectDeltaBreakdown.length > 0 && (
                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-bold text-[#172B3A]">
                                Ders Bazlı Performans & Eksik Türü Sınıflandırması
                              </h3>
                              <p className="text-[11px] text-[#64748B]">
                                Son denemelerdeki doğru, yanlış ve boş oranlarından türetilir: Bilgi eksiği · Dikkat hatası · Hız & süre yönetimi.
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 tabular-nums">
                            {subjectDeltaBreakdown.map((row) => {
                              const errorType =
                                row.emptyCount > row.wrongCount && row.emptyCount >= 3
                                  ? 'Hız & Süre Yönetimi'
                                  : row.wrongCount >= row.emptyCount &&
                                    row.accuracyPercent >= 55 &&
                                    row.wrongCount >= 3
                                  ? 'Dikkat Hatası'
                                  : 'Bilgi Eksiği';
                              return (
                                <div
                                  key={row.subjectName}
                                  className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-[#172B3A]">{row.subjectName}</span>
                                    <span
                                      className={`text-[11px] font-bold ${
                                        row.tag === 'Acil Müdahale'
                                          ? 'text-[#E11D48]'
                                          : row.tag === 'Gelişiyor' || row.tag === 'Güçlü'
                                          ? 'text-[#0F766E]'
                                          : 'text-[#D97706]'
                                      }`}
                                    >
                                      {row.tag}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#475569]">
                                    Net: <strong className="text-[#172B3A]">{row.latestNet}</strong>
                                    {row.delta !== null && (
                                      <span
                                        className={`ml-1 font-semibold ${
                                          row.delta >= 0 ? 'text-[#0F766E]' : 'text-[#E11D48]'
                                        }`}
                                      >
                                        ({row.delta >= 0 ? `+${row.delta}` : row.delta})
                                      </span>
                                    )}
                                    {' · '}Doğruluk %{row.accuracyPercent} · {row.wrongCount}Y / {row.emptyCount}B
                                  </div>
                                  <div className="text-[11px] font-semibold text-[#7C3AED]">
                                    Odak Türü: {errorType}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* AI Priority & Suggested Deficits (Accept / Reject) */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-[#172B3A] inline-flex items-center gap-1.5">
                              <Sparkles className="w-4 h-4 text-[#0F766E]" />
                              <span>AI Eksik Öncelik Önerileri</span>
                            </h3>
                            <p className="text-[11px] text-[#64748B]">
                              Önerilen her konuyu tek tek kabul ederek eksik havuzuna alabilir veya reddedebilirsiniz.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setDismissedAutoDeficitIds([]);
                              const detected = buildAutoDeficitsFromStudentData(
                                student,
                                exams,
                                studyLogs,
                                kpssLevel
                              );
                              let addedCount = 0;
                              setSelectedDeficits((prev) => {
                                const ids = new Set(prev.map((d) => `${d.subject}::${d.topic}`));
                                const additions = detected.filter(
                                  (d) => !ids.has(`${d.subject}::${d.topic}`)
                                );
                                addedCount = additions.length;
                                return [...prev, ...additions];
                              });
                              setDeficitSuggestionNotice(
                                addedCount > 0
                                  ? `${addedCount} önerilen konu eksik havuzuna eklendi.`
                                  : detected.length > 0
                                  ? 'Önerilen eksik konular zaten havuzda bulunuyor.'
                                  : 'Otomatik öneri için yeterli deneme/kayıt bulunamadı; sonraki adımda müfredattan seçebilirsiniz.'
                              );
                            }}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-[#0F766E] font-semibold inline-flex items-center gap-1.5"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Tüm Önerileri Ekle
                          </button>
                        </div>

                        {deficitSuggestionNotice && (
                          <div className="p-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] flex items-center justify-between gap-2">
                            <span>{deficitSuggestionNotice}</span>
                            <button
                              type="button"
                              onClick={() => setDeficitSuggestionNotice(null)}
                              aria-label="Kapat"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {autoDetectedSuggestions.length === 0 ? (
                          <p className="text-[11px] text-[#64748B] py-2">
                            Görüntülenecek ek AI önerisi kalmadı. Sonraki adımda müfredat kataloğundan konu seçebilirsiniz.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {autoDetectedSuggestions.map((sug) => {
                              const alreadyAdded = selectedDeficits.some(
                                (d) =>
                                  d.subject === sug.subject &&
                                  d.topic === sug.topic
                              );
                              return (
                                <div
                                  key={sug.id}
                                  className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-[#172B3A]">
                                      {sug.subject} · {sug.topic}
                                      {sug.subtopic ? ` → ${sug.subtopic}` : ''}
                                    </div>
                                    <div className="text-[11px] text-[#64748B] mt-0.5">
                                      Önem {sug.severity}/5 · {sug.reason}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {alreadyAdded ? (
                                      <span className="text-[11px] font-bold text-[#0F766E] px-2.5 py-1">
                                        ✓ Havuzda
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedDeficits((prev) => [...prev, sug])
                                        }
                                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0F766E] hover:bg-[#0D5E58] text-white text-[11px] font-semibold"
                                      >
                                        Kabul Et
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDismissedAutoDeficitIds((prev) => [...prev, sug.id])
                                      }
                                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#FEF2F2] text-[11px] font-semibold text-[#64748B] hover:text-[#B91C1C]"
                                    >
                                      Reddet
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Previous Schedule Upload & Editable Carryover */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-[#172B3A]">
                              Önceki Çalışma Programını Yükle (İsteğe Bağlı)
                            </h3>
                            <p className="text-[11px] text-[#64748B] mt-0.5">
                              PDF, JPG, PNG, DOCX, XLSX, XLS veya CSV (en fazla 10 MB) yükleyin; tamamlanmamış konuları yeni programa taşıyalım.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <input
                              ref={scheduleFileInputRef}
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.xls,.csv"
                              onChange={(e) => void handleUploadPreviousSchedule(e.target.files?.[0])}
                              className="hidden"
                              aria-label="Önceki Program Dosyası Seç"
                            />
                            <button
                              type="button"
                              disabled={uploadingSchedule}
                              onClick={() => scheduleFileInputRef.current?.click()}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-[#0F766E] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Upload className="w-4 h-4" />
                              {uploadingSchedule ? 'Analiz Ediliyor...' : 'Önceki Programımı Yükle'}
                            </button>
                            {uploadedPreviousSchedule && (
                              <button
                                type="button"
                                onClick={handleCarryOverUnfinishedFromUpload}
                                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white font-semibold whitespace-nowrap"
                              >
                                Tamamlanmamışları Eksik Havuzuna Al
                              </button>
                            )}
                          </div>
                        </div>

                        {scheduleParseError && (
                          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs">
                            {scheduleParseError}
                          </div>
                        )}

                        {scheduleImportNotice && (
                          <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs flex items-center justify-between gap-2">
                            <span>{scheduleImportNotice}</span>
                            <button
                              type="button"
                              onClick={() => setScheduleImportNotice(null)}
                              className="text-[#0F766E] hover:text-[#172B3A]"
                              aria-label="Bildirimi Kapat"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {uploadedPreviousSchedule && (
                          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                              <span>
                                <strong className="text-[#172B3A]">{uploadedPreviousSchedule.fileName}</strong>
                                {' · '}
                                {uploadedPreviousSchedule.summary}
                              </span>
                              <button
                                type="button"
                                onClick={() => setUploadedPreviousSchedule(null)}
                                className="text-[#B91C1C] font-semibold hover:underline"
                              >
                                Yüklenen Programı Kaldır
                              </button>
                            </div>

                            {uploadedPreviousSchedule.items.length > 0 && (
                              <div className="max-h-56 overflow-y-auto border border-[#E2E8F0] rounded-xl overflow-x-auto">
                                <table className="w-full text-left border-collapse text-[11px]">
                                  <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                                    <tr>
                                      <th className="py-2 px-2.5 font-semibold">Tamamlandı</th>
                                      <th className="py-2 px-2.5 font-semibold">Ders</th>
                                      <th className="py-2 px-2.5 font-semibold">Konu</th>
                                      <th className="py-2 px-2.5 font-semibold text-right">Süre (dk)</th>
                                      <th className="py-2 px-2.5 font-semibold text-right">Soru</th>
                                      <th className="py-2 px-2.5 font-semibold text-right">Sil</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                                    {uploadedPreviousSchedule.items.map((row) => (
                                      <tr key={row.id}>
                                        <td className="py-1.5 px-2.5">
                                          <input
                                            type="checkbox"
                                            checked={row.completed}
                                            onChange={(e) =>
                                              setUploadedPreviousSchedule((prev) =>
                                                prev
                                                  ? {
                                                      ...prev,
                                                      items: prev.items.map((it) =>
                                                        it.id === row.id
                                                          ? { ...it, completed: e.target.checked }
                                                          : it
                                                      ),
                                                    }
                                                  : prev
                                              )
                                            }
                                            aria-label={`${row.topic} tamamlandı durumu`}
                                            className="w-4 h-4 accent-[#0F766E]"
                                          />
                                        </td>
                                        <td className="py-1.5 px-2.5">
                                          <input
                                            type="text"
                                            value={row.subject}
                                            onChange={(e) =>
                                              setUploadedPreviousSchedule((prev) =>
                                                prev
                                                  ? {
                                                      ...prev,
                                                      items: prev.items.map((it) =>
                                                        it.id === row.id
                                                          ? { ...it, subject: e.target.value }
                                                          : it
                                                      ),
                                                    }
                                                  : prev
                                              )
                                            }
                                            className="w-28 px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#172B3A]"
                                          />
                                        </td>
                                        <td className="py-1.5 px-2.5">
                                          <input
                                            type="text"
                                            value={row.topic}
                                            onChange={(e) =>
                                              setUploadedPreviousSchedule((prev) =>
                                                prev
                                                  ? {
                                                      ...prev,
                                                      items: prev.items.map((it) =>
                                                        it.id === row.id
                                                          ? { ...it, topic: e.target.value }
                                                          : it
                                                      ),
                                                    }
                                                  : prev
                                              )
                                            }
                                            className="w-full min-w-[140px] px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                                          />
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right tabular-nums">
                                          <input
                                            type="number"
                                            min={15}
                                            max={240}
                                            value={row.durationMinutes}
                                            onChange={(e) =>
                                              setUploadedPreviousSchedule((prev) =>
                                                prev
                                                  ? {
                                                      ...prev,
                                                      items: prev.items.map((it) =>
                                                        it.id === row.id
                                                          ? {
                                                              ...it,
                                                              durationMinutes:
                                                                Math.max(15, Number(e.target.value) || 40),
                                                            }
                                                          : it
                                                      ),
                                                    }
                                                  : prev
                                              )
                                            }
                                            className="w-16 px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-right tabular-nums"
                                          />
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right tabular-nums">
                                          <input
                                            type="number"
                                            min={0}
                                            max={300}
                                            value={row.targetQuestions}
                                            onChange={(e) =>
                                              setUploadedPreviousSchedule((prev) =>
                                                prev
                                                  ? {
                                                      ...prev,
                                                      items: prev.items.map((it) =>
                                                        it.id === row.id
                                                          ? {
                                                              ...it,
                                                              targetQuestions:
                                                                Math.max(0, Number(e.target.value) || 0),
                                                            }
                                                          : it
                                                      ),
                                                    }
                                                  : prev
                                              )
                                            }
                                            className="w-16 px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-right tabular-nums"
                                          />
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setUploadedPreviousSchedule((prev) =>
                                                prev
                                                  ? {
                                                      ...prev,
                                                      items: prev.items.filter((it) => it.id !== row.id),
                                                    }
                                                  : prev
                                              )
                                            }
                                            aria-label="Satırı Sil"
                                            className="p-1 rounded text-[#B91C1C] hover:bg-[#FEF2F2]"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPlanStage(1)}
                          className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-[#64748B] hover:text-[#172B3A]"
                        >
                          ← 1. Öğrenci Profiline Dön
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlanStage(3)}
                          className="min-h-[40px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <span>3. Müfredat ve Eksiklere Geç</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ============================================================ */}
                  {/* ADIM 3: MÜFREDAT VE EKSİKLER                                 */}
                  {/* ============================================================ */}
                  {planStage === 3 && (
                    <div className="space-y-4">
                      {/* Official Exam & Curriculum Guidance Banner */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[#172B3A]">
                            {examGuidance.examLabel} · {examGuidance.headline}
                          </div>
                          <div className="text-[11px] font-semibold text-[#64748B]">
                            {examGuidance.officialSources.map((s) => s.label).join(' · ')}
                          </div>
                        </div>
                        <ul className="space-y-0.5 text-[11px] text-[#475569] list-disc pl-4">
                          {examGuidance.officialNotes.map((note, nIdx) => (
                            <li key={nIdx}>{note}</li>
                          ))}
                        </ul>
                        {curriculumVerificationSummary.auxiliaryCount > 0 && (
                          <div className="p-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E]">
                            Not: Katalogda {curriculumVerificationSummary.verifiedCount} resmî MEB/ÖSYM kazanımına ek olarak {curriculumVerificationSummary.auxiliaryCount} yardımcı/taslak alt başlık bulunur; taslak veya yardımcı başlıklar kaynak etiketleriyle ayrılmıştır.
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        {/* Left: Collapsed-by-default Subject -> Unit -> Topic Curriculum Browser */}
                        {showManualCurriculumPicker && (
                          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-bold text-[#172B3A] inline-flex items-center gap-1.5">
                                  <BookOpen className="w-4 h-4 text-[#0F766E]" />
                                  {student.exam_type} Resmî Müfredat Kataloğu
                                </h3>
                                <p className="text-[11px] text-[#64748B] mt-0.5">
                                  {curriculumVerificationSummary.verifiedCount} Resmî Konu · {curriculumVerificationSummary.auxiliaryCount} Yardımcı Kaynak · Dersleri açarak ünite veya konu seçebilirsiniz.
                                </p>
                              </div>

                              {student.exam_type === 'KPSS' && (
                                <select
                                  value={kpssLevel}
                                  onChange={(e) => setKpssLevel(e.target.value as KpssLevel)}
                                  aria-label="KPSS Düzeyi"
                                  className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#172B3A]"
                                >
                                  <option value="lisans">KPSS Lisans</option>
                                  <option value="onlisans">KPSS Ön Lisans</option>
                                  <option value="ortaogretim">KPSS Ortaöğretim</option>
                                </select>
                              )}
                            </div>

                            {/* Search & Subject Filter */}
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <div className="sm:col-span-7 relative">
                                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={currSearchQuery}
                                  onChange={(e) => setCurrSearchQuery(e.target.value)}
                                  placeholder="Konu, alt konu veya kazanım ara..."
                                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#172B3A] focus:border-[#0F766E] focus:outline-none"
                                />
                              </div>
                              <select
                                value={currSubjectFilter}
                                onChange={(e) => setCurrSubjectFilter(e.target.value)}
                                aria-label="Müfredat Ders Filtresi"
                                className="sm:col-span-5 px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#172B3A]"
                              >
                                <option value="">Tüm Dersler</option>
                                {subjectCatalog.map((s) => (
                                  <option key={s.id} value={s.name}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Hierarchical Accordion (Collapsed by default unless searching) */}
                            <div className="max-h-[430px] overflow-y-auto space-y-2 pr-1">
                              {filteredCurriculum.map((sub) => {
                                const isSubOpen =
                                  expandedCurrSubjects[sub.id] ?? Boolean(currSearchQuery.trim());
                                return (
                                  <div
                                    key={sub.id}
                                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] overflow-hidden"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedCurrSubjects((prev) => ({
                                          ...prev,
                                          [sub.id]: !isSubOpen,
                                        }))
                                      }
                                      className="w-full px-3.5 py-2.5 bg-white flex items-center justify-between gap-2 text-left hover:bg-[#F0FDFA]/50"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        {isSubOpen ? (
                                          <ChevronDown className="w-4 h-4 text-[#0F766E] shrink-0" />
                                        ) : (
                                          <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
                                        )}
                                        <span className="text-xs font-extrabold text-[#172B3A] truncate">
                                          {sub.subject_name}
                                        </span>
                                      </div>
                                      <span className="text-[11px] font-semibold text-[#0F766E] whitespace-nowrap">
                                        {sub.units.length} Ünite
                                      </span>
                                    </button>

                                    {isSubOpen && (
                                      <div className="p-2.5 space-y-2 border-t border-[#E2E8F0]">
                                        {sub.units.map((unit) => {
                                          const isUnitOpen =
                                            expandedCurrUnits[unit.id] ?? Boolean(currSearchQuery.trim());
                                          return (
                                            <div
                                              key={unit.id}
                                              className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden"
                                            >
                                              <div className="px-3 py-2 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setExpandedCurrUnits((prev) => ({
                                                      ...prev,
                                                      [unit.id]: !isUnitOpen,
                                                    }))
                                                  }
                                                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#172B3A]"
                                                >
                                                  {isUnitOpen ? (
                                                    <ChevronDown className="w-3.5 h-3.5 text-[#0F766E]" />
                                                  ) : (
                                                    <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                                                  )}
                                                  {unit.name}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleSelectWholeUnit(
                                                      sub.subject_name,
                                                      unit.name,
                                                      unit.topics
                                                    )
                                                  }
                                                  className="px-2.5 py-1 rounded-lg bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-[11px] font-semibold text-[#0F766E] whitespace-nowrap"
                                                >
                                                  Bütün Üniteyi Seç
                                                </button>
                                              </div>

                                              {isUnitOpen && (
                                                <div className="divide-y divide-[#E2E8F0]">
                                                  {unit.topics.map((topic) => {
                                                    const checked = isTopicInDeficits(topic.id);
                                                    return (
                                                      <div key={topic.id} className="p-2.5 space-y-1.5">
                                                        <label className="flex items-start gap-2 cursor-pointer">
                                                          <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() =>
                                                              toggleCurriculumTopicDeficit({
                                                                subject: sub.subject_name,
                                                                unit: unit.name,
                                                                topicId: topic.id,
                                                                topic: topic.name,
                                                                learningOutcome:
                                                                  topic.learning_outcome,
                                                                prerequisiteTopicIds:
                                                                  topic.prerequisite_topic_ids,
                                                                estimatedMinutes:
                                                                  topic.estimated_minutes,
                                                                curriculumVersion:
                                                                  topic.curriculum_version,
                                                                sourceLabel: topic.source_type,
                                                              })
                                                            }
                                                            className="mt-0.5 w-3.5 h-3.5 accent-[#0F766E]"
                                                          />
                                                          <div className="min-w-0 flex-1">
                                                            <div className="flex flex-wrap items-center justify-between gap-1">
                                                              <span className="text-xs font-bold text-[#172B3A]">
                                                                {topic.name}
                                                              </span>
                                                              <span className="text-[10px] text-[#64748B] tabular-nums whitespace-nowrap">
                                                                {topic.estimated_minutes} dk ·{' '}
                                                                {topic.difficulty_level}
                                                              </span>
                                                            </div>
                                                          </div>
                                                        </label>

                                                        {topic.subtopics.length > 0 && (
                                                          <div className="pl-6 space-y-1 pt-1">
                                                            {topic.subtopics.map((st) => {
                                                              const stChecked = isTopicInDeficits(
                                                                topic.id,
                                                                st.name
                                                              );
                                                              return (
                                                                <label
                                                                  key={st.id}
                                                                  className="flex items-center justify-between gap-2 text-[11px] text-[#172B3A] cursor-pointer py-0.5 hover:bg-[#F8FAFC] rounded px-1"
                                                                >
                                                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                                                    <input
                                                                      type="checkbox"
                                                                      checked={stChecked}
                                                                      onChange={() =>
                                                                        toggleCurriculumTopicDeficit({
                                                                          subject: sub.subject_name,
                                                                          unit: unit.name,
                                                                          topicId: topic.id,
                                                                          topic: topic.name,
                                                                          subtopic: st.name,
                                                                          learningOutcome:
                                                                            st.learning_outcome,
                                                                          prerequisiteTopicIds:
                                                                            st.prerequisite_topic_ids
                                                                              .length > 0
                                                                              ? st.prerequisite_topic_ids
                                                                              : topic.prerequisite_topic_ids,
                                                                          estimatedMinutes:
                                                                            st.estimated_minutes,
                                                                          curriculumVersion:
                                                                            st.curriculum_version,
                                                                          sourceLabel:
                                                                            st.source_type,
                                                                        })
                                                                      }
                                                                      className="w-3 h-3 accent-[#0F766E]"
                                                                    />
                                                                    <span className="truncate font-medium">
                                                                      {st.name}
                                                                    </span>
                                                                  </span>
                                                                  <span className="text-[10px] text-[#64748B] tabular-nums whitespace-nowrap">
                                                                    {st.estimated_minutes} dk
                                                                  </span>
                                                                </label>
                                                              );
                                                            })}
                                                          </div>
                                                        )}
                                                      </div>
                                                    );
                                                  })}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Right: Compact Manual Entry + Selected Deficits Pool */}
                        <div className={showManualCurriculumPicker ? 'lg:col-span-5 space-y-4' : 'lg:col-span-12 space-y-4'}>
                          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2.5">
                            <h4 className="text-xs font-bold text-[#172B3A]">
                              Manuel Eksik Konu Ekle
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                              <select
                                value={manualDeficitSubject}
                                onChange={(e) => setManualDeficitSubject(e.target.value)}
                                aria-label="Manuel Eksik Dersi"
                                className="sm:col-span-4 px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#172B3A]"
                              >
                                {subjectCatalog.map((s) => (
                                  <option key={s.id} value={s.name}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={manualDeficitUnit}
                                onChange={(e) => setManualDeficitUnit(e.target.value)}
                                placeholder="Ünite (opsiyonel)"
                                className="sm:col-span-4 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                              />
                              <input
                                type="text"
                                value={manualDeficitTopic}
                                onChange={(e) => setManualDeficitTopic(e.target.value)}
                                placeholder="Konu adı *"
                                className="sm:col-span-4 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                              />
                              <input
                                type="text"
                                value={manualDeficitSubtopic}
                                onChange={(e) => setManualDeficitSubtopic(e.target.value)}
                                placeholder="Alt konu (opsiyonel)"
                                className="sm:col-span-4 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                              />
                              <select
                                value={manualDeficitRootCause}
                                onChange={(e) =>
                                  setManualDeficitRootCause(e.target.value as DeficitRootCauseType)
                                }
                                aria-label="Kök Neden"
                                className="sm:col-span-5 px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-medium text-[#172B3A]"
                              >
                                {DEFICIT_ROOT_CAUSE_OPTIONS.map((rc) => (
                                  <option key={rc} value={rc}>
                                    {rc}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={manualDeficitSeverity}
                                onChange={(e) =>
                                  setManualDeficitSeverity(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)
                                }
                                aria-label="Önem Derecesi"
                                className="sm:col-span-3 px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#172B3A]"
                              >
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>
                                    Önem {n}/5
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={manualDeficitReason}
                                onChange={(e) => setManualDeficitReason(e.target.value)}
                                placeholder="Koç notu / gerekçe (opsiyonel)..."
                                className="sm:col-span-9 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                              />
                              <button
                                type="button"
                                onClick={handleAddManualDeficit}
                                className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Ekle
                              </button>
                            </div>
                          </div>

                          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h4 className="text-xs font-bold text-[#172B3A]">
                                  Seçilen Eksik Konular ({selectedDeficits.length})
                                </h4>
                                <p className="text-[11px] text-[#64748B]">
                                  Öncelik sırasına göre programa otomatik yerleştirilir.
                                </p>
                              </div>
                              {selectedDeficits.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedDeficits([])}
                                  className="text-[11px] font-semibold text-[#B91C1C] hover:underline"
                                >
                                  Temizle
                                </button>
                              )}
                            </div>

                            <div className="max-h-[280px] overflow-y-auto space-y-2 pr-1">
                              {selectedDeficits.length === 0 ? (
                                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#64748B] text-center">
                                  Soldan konu seçin, manuel ekleyin veya &ldquo;AI ile Eksikleri Öner&rdquo; butonunu kullanın.
                                </div>
                              ) : (
                                selectedDeficits.map((def) => (
                                  <div
                                    key={def.id}
                                    className="p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-[#0F766E] text-[11px]">
                                          {def.subject}
                                        </span>
                                        {def.unit && (
                                          <span className="text-[10px] text-[#64748B] truncate max-w-[140px]">
                                            · {def.unit}
                                          </span>
                                        )}
                                        {def.rootCause && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-semibold text-[#B45309]">
                                            {def.rootCause}
                                          </span>
                                        )}
                                      </div>
                                      <div className="font-semibold text-[#172B3A] truncate">
                                        {def.topic}
                                        {def.subtopic ? ` → ${def.subtopic}` : ''}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <select
                                        value={def.severity}
                                        onChange={(e) => {
                                          const nextSev = Number(e.target.value) as 1 | 2 | 3 | 4 | 5;
                                          setSelectedDeficits((prev) =>
                                            prev.map((d) =>
                                              d.id === def.id ? { ...d, severity: nextSev } : d
                                            )
                                          );
                                        }}
                                        aria-label="Önem derecesi"
                                        className="px-1.5 py-1 rounded-lg border border-[#E2E8F0] bg-white text-[11px] font-bold text-[#172B3A]"
                                      >
                                        {[5, 4, 3, 2, 1].map((n) => (
                                          <option key={n} value={n}>
                                            Önem {n}/5
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedDeficits((prev) =>
                                            prev.filter((d) => d.id !== def.id)
                                          )
                                        }
                                        aria-label="Eksik Konuyu Kaldır"
                                        className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#FEF2F2] text-[#B91C1C]"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>

                            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0]">
                              <button
                                type="button"
                                onClick={() => setPlanStage(2)}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-[#64748B] hover:text-[#172B3A]"
                              >
                                ← 2. Akademik Analize Dön
                              </button>
                              <button
                                type="button"
                                onClick={() => setPlanStage(4)}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                4. Program Ayarlarına Geç
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ============================================================ */}
                  {/* ADIM 4: PROGRAMI OLUŞTUR                                     */}
                  {/* ============================================================ */}
                  {planStage === 4 && (
                    <div className="space-y-4">
                      {/* Core Controls */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-[#172B3A]">
                              Program Süresi, Çalışma Günleri ve Hedefler
                            </h3>
                            <p className="text-xs text-[#64748B]">
                              Temel ayarları belirleyip akıllı programı oluşturun; detayları dilerseniz Gelişmiş Ayarlar&apos;dan açabilirsiniz.
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {([7, 14, 30] as const).map((daysOpt) => (
                              <button
                                key={daysOpt}
                                type="button"
                                onClick={() => setPlanDurationDays(daysOpt)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap ${
                                  planDurationDays === daysOpt
                                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                    : 'bg-[#F8FAFC] text-[#172B3A] border-[#E2E8F0]'
                                }`}
                              >
                                {daysOpt} Günlük
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Strategy Presets */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          {COACH_STRATEGY_PRESETS.map((preset) => {
                            const active = strategyKey === preset.key;
                            return (
                              <button
                                key={preset.key}
                                type="button"
                                onClick={() => applyStrategyPreset(preset.key)}
                                className={`p-3 rounded-xl border text-left transition ${
                                  active
                                    ? 'bg-[#F0FDFA] border-[#0F766E] ring-1 ring-[#0F766E]'
                                    : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#0F766E]/40'
                                }`}
                              >
                                <div className="font-bold text-[#172B3A]">{preset.label}</div>
                                <div className="text-[11px] text-[#64748B] mt-0.5 line-clamp-2">
                                  {preset.description}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {aiPolicies && (
                          <div className="px-3.5 py-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[11px] text-[#0F766E] flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              Merkezi Akademik AI Politikası Aktif:
                            </span>
                            <span className="tabular-nums">
                              Maks {aiPolicies.maxDailyMinutes} dk/gün · Maks {aiPolicies.maxDailyQuestions} soru/gün · Min {aiPolicies.minRestDaysPerWeek} dinlenme · Maks Zorluk: {aiPolicies.maxDifficulty}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">Başlangıç</span>
                            <input
                              type="date"
                              value={startDate}
                              onChange={(e) => setStartDate(e.target.value)}
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">Bitiş</span>
                            <input
                              type="date"
                              value={endDate}
                              onChange={(e) => setEndDate(e.target.value)}
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Günlük Süre ({dailyBudgetMinutes} dk)
                            </span>
                            <input
                              type="number"
                              min={0.5}
                              max={policyMaxHours}
                              step={0.5}
                              value={dailyHours}
                              onChange={(e) =>
                                setDailyHours(
                                  Math.max(0.5, Math.min(policyMaxHours, Number(e.target.value) || 3.5))
                                )
                              }
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Günlük Soru Hedefi
                            </span>
                            <input
                              type="number"
                              min={15}
                              max={policyMaxQuestions}
                              step={5}
                              value={dailyQuestionTarget}
                              onChange={(e) =>
                                setDailyQuestionTarget(
                                  Math.max(15, Math.min(policyMaxQuestions, Number(e.target.value) || 90))
                                )
                              }
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">Yoğunluk</span>
                            <select
                              value={intensity}
                              onChange={(e) =>
                                setIntensity(e.target.value as 'hafif' | 'dengeli' | 'yogun')
                              }
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                            >
                              <option value="hafif">Hafif</option>
                              <option value="dengeli">Dengeli</option>
                              <option value="yogun">Yoğun Kamp</option>
                            </select>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                          <div className="space-y-1.5">
                            <span className="font-semibold text-[#172B3A] block">Çalışma Günleri</span>
                            <div className="flex flex-wrap gap-1.5">
                              {WEEKDAY_CHIPS.map((d) => {
                                const selected = studyDays.includes(d.idx);
                                return (
                                  <button
                                    key={d.idx}
                                    type="button"
                                    onClick={() => toggleStudyDay(d.idx)}
                                    className={`px-2.5 py-1.5 rounded-lg font-semibold border transition ${
                                      selected
                                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                        : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                                    }`}
                                  >
                                    {d.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <span className="font-semibold text-[#172B3A] block">
                              Dinlenme Günleri (0 Görev)
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {WEEKDAY_CHIPS.map((d) => {
                                const selected = restDays.includes(d.idx);
                                return (
                                  <button
                                    key={d.idx}
                                    type="button"
                                    onClick={() => toggleRestDay(d.idx)}
                                    className={`px-2.5 py-1.5 rounded-lg font-semibold border transition ${
                                      selected
                                        ? 'bg-[#FFFBEB] text-[#D97706] border-[#D97706]'
                                        : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                                    }`}
                                  >
                                    {d.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Multi-Factor Academic Inputs (Okul/Kurs, Zorlanılan Dersler, Öğrenme Hızı, Tamamlama Oranı) */}
                        <div className="border-t border-[#E2E8F0] pt-3 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#172B3A]">
                              Zorlanılan Dersler & Öğrenci Koşulları
                            </span>
                            <span className="text-[11px] text-[#64748B] tabular-nums">
                              Mevcut Görev Tamamlama Ortalaması: <strong className="text-[#0F766E]">%{completionRatePercent}</strong>
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {subjectCatalog.map((sub) => {
                              const picked = difficultSubjects.includes(sub.name);
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => toggleDifficultSubject(sub.name)}
                                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition min-h-[36px] ${
                                    picked
                                      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                                      : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:border-[#0F766E]/40'
                                  }`}
                                >
                                  {sub.name}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="space-y-1">
                              <span className="font-semibold text-[#172B3A] block">
                                Okul / Kurs / Özel Ders Saatleri
                              </span>
                              <input
                                type="text"
                                value={schoolCourseHoursNote}
                                onChange={(e) => setSchoolCourseHoursNote(e.target.value)}
                                placeholder="Örn: Hafta içi 08:30-15:30 okul, Cmt öğlene kadar kurs"
                                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="font-semibold text-[#172B3A] block">
                                Öğrenme Hızı & Odak Süresi Notu
                              </span>
                              <input
                                type="text"
                                value={learningPaceNote}
                                onChange={(e) => setLearningPaceNote(e.target.value)}
                                placeholder="Örn: Geometri kavramlarında yavaş ilerliyor, 40 dk blok uygun"
                                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                              />
                            </label>
                          </div>
                        </div>

                        {/* Collapsible Advanced Settings */}
                        <div className="border-t border-[#E2E8F0] pt-3">
                          <button
                            type="button"
                            onClick={() => setShowAdvancedSettings((prev) => !prev)}
                            className="inline-flex items-center gap-2 text-xs font-bold text-[#0F766E] hover:underline"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Gelişmiş Ayarlar (Ders Önceliği, Deneme & Koç Talimatı)</span>
                            {showAdvancedSettings ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {showAdvancedSettings && (
                            <div className="mt-3 pt-3 border-t border-[#E2E8F0] space-y-4">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <label className="space-y-1">
                                  <span className="font-semibold text-[#172B3A] block">
                                    Ders Dağılım Modu
                                  </span>
                                  <select
                                    value={subjectDistributionMode}
                                    onChange={(e) =>
                                      setSubjectDistributionMode(
                                        e.target.value as 'dengeli' | 'zayif_agirlikli' | 'branş_odakli'
                                      )
                                    }
                                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                                  >
                                    <option value="zayif_agirlikli">Zayıf & Eksik Ağırlıklı</option>
                                    <option value="dengeli">Tüm Alan Dengeli</option>
                                    <option value="branş_odakli">Seçili Öncelik Odaklı</option>
                                  </select>
                                </label>
                                <label className="space-y-1">
                                  <span className="font-semibold text-[#172B3A] block">
                                    Genel Deneme Sıklığı
                                  </span>
                                  <select
                                    value={mockExamFrequency}
                                    onChange={(e) =>
                                      setMockExamFrequency(
                                        e.target.value as 'yok' | 'haftada_1' | 'haftada_2'
                                      )
                                    }
                                    aria-label="Genel Deneme Sıklığı"
                                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                                  >
                                    <option value="yok">Genel Deneme Yok</option>
                                    <option value="haftada_1">Haftada 1 Genel</option>
                                    <option value="haftada_2">Haftada 2 Genel</option>
                                  </select>
                                </label>
                                <label className="space-y-1">
                                  <span className="font-semibold text-[#172B3A] block">
                                    Deneme Günü
                                  </span>
                                  <select
                                    disabled={mockExamFrequency === 'yok'}
                                    value={mockExamDay === null ? '' : String(mockExamDay)}
                                    onChange={(e) =>
                                      setMockExamDay(e.target.value === '' ? null : Number(e.target.value))
                                    }
                                    aria-label="Genel Deneme Günü"
                                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A] disabled:opacity-50"
                                  >
                                    <option value="">Seçilmedi</option>
                                    {WEEKDAY_CHIPS.map((d) => (
                                      <option key={d.idx} value={d.idx}>
                                        {d.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#172B3A] mr-1">
                                  Branş Deneme Günleri:
                                </span>
                                {WEEKDAY_CHIPS.map((d) => (
                                  <button
                                    key={d.idx}
                                    type="button"
                                    onClick={() => toggleBranchMockDay(d.idx)}
                                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                                      branchMockDays.includes(d.idx)
                                        ? 'bg-[#F0FDFA] text-[#0F766E] border-[#0F766E]'
                                        : 'bg-white text-[#64748B] border-[#E2E8F0]'
                                    }`}
                                  >
                                    {d.label}
                                  </button>
                                ))}
                              </div>

                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-[#172B3A]">
                                    Ders Öncelik Ağırlıkları (Tıklayarak Seç)
                                  </span>
                                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-[#172B3A]">
                                    <input
                                      type="checkbox"
                                      checked={singleSubjectException}
                                      onChange={(e) => setSingleSubjectException(e.target.checked)}
                                      className="w-3.5 h-3.5 accent-[#D97706]"
                                    />
                                    Tek Ders Yoğunlaştırma İstisnası
                                  </label>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {priorityScores.map((ps) => {
                                    const picked = prioritySubjects.includes(ps.subject);
                                    return (
                                      <button
                                        key={ps.subject}
                                        type="button"
                                        onClick={() => togglePrioritySubject(ps.subject)}
                                        className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                                          picked
                                            ? 'bg-[#F0FDFA] border-[#0F766E]'
                                            : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#0F766E]/40'
                                        }`}
                                      >
                                        <span className="font-bold text-[#172B3A] truncate">
                                          {ps.subject}
                                        </span>
                                        <span className="font-extrabold text-[#0F766E] tabular-nums shrink-0">
                                          {ps.totalScore}p
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <label className="space-y-1">
                                  <span className="font-semibold text-[#172B3A] block">
                                    Ek Konu Öncelikleri
                                  </span>
                                  <input
                                    type="text"
                                    value={topicPriorities}
                                    onChange={(e) => setTopicPriorities(e.target.value)}
                                    placeholder="Örn: Problemler, Optik..."
                                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="font-semibold text-[#172B3A] block">
                                    Mola Düzeni Notu
                                  </span>
                                  <input
                                    type="text"
                                    value={breakNote}
                                    onChange={(e) => setBreakNote(e.target.value)}
                                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="font-semibold text-[#172B3A] block">
                                    Koç Özel Talimatı
                                  </span>
                                  <input
                                    type="text"
                                    value={coachInstruction}
                                    onChange={(e) => setCoachInstruction(e.target.value)}
                                    placeholder="Örn: Yanlış defteri tutulacak..."
                                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[#172B3A]"
                                  />
                                </label>
                              </div>
                            </div>
                          )}
                        </div>

                        {wizardConflictWarnings.length > 0 && (
                          <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] space-y-1">
                            <div className="font-bold text-[#D97706] inline-flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Planlama Uyarıları
                            </div>
                            <ul className="list-disc pl-5 text-[11px] text-[#92400E] space-y-0.5">
                              {wizardConflictWarnings.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setPlanStage(3)}
                            className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#64748B] hover:text-[#172B3A]"
                          >
                            ← 3. Müfredat ve Eksiklere Dön
                          </button>

                          <div className="flex flex-wrap items-center gap-2">
                            {draftPlan.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setPlanStage(5)}
                                className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-[#172B3A] hover:border-[#0F766E]"
                              >
                                Mevcut Taslağı Düzenle →
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={loadingPlan || !quota.allowed}
                              onClick={() => void handleGeneratePlan()}
                              className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:bg-[#E2E8F0] disabled:text-[#64748B] text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap min-h-[42px]"
                            >
                              <Zap className="w-4 h-4" />
                              {loadingPlan ? 'Program Oluşturuluyor...' : 'Akıllı Programı Oluştur'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ============================================================ */}
                  {/* ADIM 5: DÜZENLE VE YAYIMLA                                   */}
                  {/* ============================================================ */}
                  {planStage === 5 && (
                    <div className="space-y-4">
                      {/* 3 Top KPIs + Actions */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                          <div className="text-xs font-semibold text-[#64748B]">Haftalık / Toplam Süre</div>
                          <div className="text-lg font-extrabold text-[#0F766E] mt-1">
                            {(planMetrics.totalMinutes / 60).toFixed(1)} saat ({planMetrics.totalMinutes} dk)
                          </div>
                        </div>
                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                          <div className="text-xs font-semibold text-[#64748B]">Toplam Soru Hedefi</div>
                          <div className="text-lg font-extrabold text-[#172B3A] mt-1">
                            {planMetrics.totalQuestions} soru
                          </div>
                        </div>
                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                          <div className="text-xs font-semibold text-[#64748B]">Toplam Görev Bloğu</div>
                          <div className="text-lg font-extrabold text-[#172B3A] mt-1">
                            {planMetrics.totalTasks} görev ({planMetrics.activeDayCount} gün)
                          </div>
                        </div>
                      </div>

                      {/* Old vs New Schedule Comparison (Shown when previous schedule is uploaded) */}
                      {scheduleComparison && (
                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2.5 text-xs tabular-nums">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="font-bold text-[#172B3A]">
                              Önceki Program vs Yeni Program Karşılaştırması
                            </h4>
                            <span className="text-[11px] text-[#0F766E] font-semibold">
                              Devreden Eksik Kapsama: {scheduleComparison.coveredCarryOverCount} /{' '}
                              {scheduleComparison.unfinishedCarryOverCount}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                              <div className="text-[11px] text-[#64748B]">Önceki Toplam Süre</div>
                              <div className="font-bold text-[#172B3A] mt-0.5">
                                {scheduleComparison.previousTotalMinutes} dk
                              </div>
                            </div>
                            <div className="p-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4]">
                              <div className="text-[11px] text-[#0F766E]">Yeni Plan Süre</div>
                              <div className="font-bold text-[#0F766E] mt-0.5">
                                {scheduleComparison.newTotalMinutes} dk (
                                {scheduleComparison.newTotalMinutes -
                                  scheduleComparison.previousTotalMinutes >=
                                0
                                  ? '+'
                                  : ''}
                                {scheduleComparison.newTotalMinutes -
                                  scheduleComparison.previousTotalMinutes}{' '}
                                dk)
                              </div>
                            </div>
                            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                              <div className="text-[11px] text-[#64748B]">Önceki Soru</div>
                              <div className="font-bold text-[#172B3A] mt-0.5">
                                {scheduleComparison.previousTotalQuestions} soru
                              </div>
                            </div>
                            <div className="p-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4]">
                              <div className="text-[11px] text-[#0F766E]">Yeni Plan Soru</div>
                              <div className="font-bold text-[#0F766E] mt-0.5">
                                {scheduleComparison.newTotalQuestions} soru
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Plain-Turkish Quality Control Summary */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <ShieldCheck
                              className={`w-4 h-4 ${
                                qualityReport.passedCritical ? 'text-[#0F766E]' : 'text-[#D97706]'
                              }`}
                            />
                            <span className="font-bold text-[#172B3A]">
                              Kalite Kontrol: {qualityReport.passedCount}/12 kontrol geçti (%{qualityReport.score})
                            </span>
                            {!qualityReport.passedCritical && (
                              <span className="text-[#B91C1C] font-semibold">
                                · {qualityReport.blockingReasons.length} kritik uyarı var
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleAddManualDraftRow()}
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5 text-[#0F766E]" />
                              Görev Ekle
                            </button>
                            <button
                              type="button"
                              onClick={() => setPlanStage(4)}
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B] text-xs font-semibold whitespace-nowrap"
                            >
                              Ayarları Değiştir
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowQcDetails((prev) => !prev)}
                              className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#172B3A] text-xs font-semibold whitespace-nowrap"
                            >
                              {showQcDetails ? 'Kontrol Detayını Gizle' : 'Kalite Raporunu Gör'}
                            </button>
                          </div>
                        </div>

                        {pedagogicalStageSummary.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569] border-t border-[#F1F5F9] pt-2 tabular-nums">
                            <span className="font-bold text-[#172B3A]">Pedagojik Dağılım:</span>
                            {pedagogicalStageSummary.map(([typeKey, cnt]) => (
                              <span key={typeKey}>
                                {PEDAGOGICAL_TYPE_LABELS[typeKey]}: <strong className="text-[#0F766E]">{cnt}</strong>
                              </span>
                            ))}
                          </div>
                        )}

                        {aiPolicies && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-xl px-3 py-2 tabular-nums">
                            <span className="font-semibold">
                              AI Politikası Sınırları: Maks {aiPolicies.maxDailyMinutes} dk/gün · Maks {aiPolicies.maxDailyQuestions} soru/gün · Zorluk ≤ {aiPolicies.maxDifficulty}
                            </span>
                            <span>
                              {aiPolicies.coachReviewRequiredBeforePublish
                                ? 'Yayın öncesi koç onayı zorunlu'
                                : 'Hızlı koç onayı açık'}
                            </span>
                          </div>
                        )}

                        {!qualityReport.passedCritical && (
                          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-2 text-xs">
                            <ul className="list-disc pl-5 text-[#991B1B] space-y-0.5">
                              {qualityReport.blockingReasons.map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                            <input
                              type="text"
                              value={qualityExceptionNote}
                              onChange={(e) => setQualityExceptionNote(e.target.value)}
                              placeholder="Kritik uyarıya rağmen atamak için kısa istisna gerekçesi yazın..."
                              className="w-full px-3 py-2 rounded-xl border border-[#FECACA] bg-white text-[#172B3A]"
                            />
                          </div>
                        )}

                        {showQcDetails && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                            {qualityReport.checks.map((chk) => (
                              <div
                                key={chk.id}
                                className={`p-2.5 rounded-xl border text-[11px] ${
                                  chk.passed
                                    ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#172B3A]'
                                    : chk.severity === 'critical'
                                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                                }`}
                              >
                                <div className="font-bold flex items-center gap-1.5">
                                  {chk.passed ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                                  )}
                                  <span>{chk.title}</span>
                                </div>
                                <div className="opacity-85 mt-0.5 leading-snug">{chk.detail}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Clean 7-Day Weekly Calendar Grid + Side Task Detail Editor */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <div className={editingItem ? 'lg:col-span-8 space-y-3' : 'lg:col-span-12 space-y-3'}>
                          {draftPlan.length === 0 ? (
                            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center space-y-3">
                              <Layers className="w-9 h-9 text-[#0F766E] mx-auto" />
                              <h4 className="text-sm font-bold text-[#172B3A]">
                                Program Taslağı Henüz Boş
                              </h4>
                              <p className="text-xs text-[#64748B]">
                                4. adımdan akıllı program oluşturabilir veya manuel görev ekleyebilirsiniz.
                              </p>
                              <div className="flex justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPlanStage(4)}
                                  className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                                >
                                  4. Adıma Git
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAddManualDraftRow()}
                                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] bg-white text-[#172B3A] text-xs font-semibold"
                                >
                                  Manuel Görev Ekle
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {planDurationDays > 7 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {Array.from(
                                    { length: Math.ceil(planDurationDays / 7) },
                                    (_, wIdx) => (
                                      <button
                                        key={wIdx}
                                        type="button"
                                        onClick={() => setCalendarWeekPage(wIdx)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                                          calendarWeekPage === wIdx
                                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                            : 'bg-white text-[#64748B] border-[#E2E8F0]'
                                        }`}
                                      >
                                        {wIdx + 1}. Hafta
                                      </button>
                                    )
                                  )}
                                </div>
                              )}

                              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                                {Array.from({ length: 7 }, (_, offset) => calendarWeekPage * 7 + offset)
                                  .filter((dayIdx) => dayIdx < planDurationDays)
                                  .map((dayIdx) => {
                                    const dayItems = draftPlan.filter((i) => i.dayIndex === dayIdx);
                                    const { dayLabel } = computeDueDateAndLabel(startDate, dayIdx);
                                    const dayMins = dayItems.reduce(
                                      (s, i) => s + (i.durationMinutes || 0),
                                      0
                                    );
                                    const dayQs = dayItems.reduce(
                                      (s, i) => s + (i.targetQuestions || 0),
                                      0
                                    );
                                    const isRest = restDays.includes(dayIdx % 7);

                                    return (
                                      <div
                                        key={dayIdx}
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={() => handleDropOnItemOrDay(dayIdx)}
                                        className="bg-white rounded-2xl border border-[#E2E8F0] flex flex-col overflow-hidden"
                                      >
                                        <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                                          <div className="min-w-0">
                                            <div className="text-xs font-extrabold text-[#172B3A] truncate">
                                              {dayLabel}
                                            </div>
                                            <div className="text-[11px] text-[#64748B] tabular-nums">
                                              {isRest && dayItems.length === 0
                                                ? 'Dinlenme Günü'
                                                : `${dayMins} dk · ${dayQs} soru`}
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              disabled={replanningDayIdx !== null || loadingPlan}
                                              onClick={() => handleReplanSingleDay(dayIdx)}
                                              title="Tek Gün Yeniden Planla"
                                              aria-label={`${dayLabel} için Tek Gün Yeniden Planla`}
                                              className="px-2 py-1 rounded-lg bg-white border border-[#E2E8F0] hover:border-[#0F766E] text-[#0F766E] text-[10px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                                            >
                                              <RefreshCw
                                                className={`w-3 h-3 ${
                                                  replanningDayIdx === dayIdx ? 'animate-spin' : ''
                                                }`}
                                              />
                                              <span className="hidden sm:inline">Yenile</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleAddManualDraftRow(dayIdx)}
                                              aria-label={`${dayLabel} günü için görev ekle`}
                                              className="p-1.5 rounded-lg bg-white border border-[#E2E8F0] hover:border-[#0F766E] text-[#0F766E]"
                                            >
                                              <Plus className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        </div>

                                        <div className="p-2.5 space-y-2 flex-1">
                                          {dayItems.length === 0 ? (
                                            <div className="py-4 text-center text-[11px] text-[#64748B]">
                                              {isRest ? 'Dinlenme günü' : 'Görev yok'}
                                            </div>
                                          ) : (
                                            dayItems.map((item) => {
                                              const isSelectedCard = editingItemId === item.id;
                                              return (
                                                <button
                                                  key={item.id}
                                                  type="button"
                                                  draggable
                                                  onDragStart={() => setDraggingItemId(item.id)}
                                                  onDragOver={(e) => e.preventDefault()}
                                                  onDrop={(e) => {
                                                    e.stopPropagation();
                                                    handleDropOnItemOrDay(dayIdx, item.id);
                                                  }}
                                                  onClick={() =>
                                                    setEditingItemId(isSelectedCard ? null : item.id)
                                                  }
                                                  className={`w-full text-left p-2.5 rounded-xl border transition space-y-1 ${
                                                    isSelectedCard
                                                      ? 'bg-[#F0FDFA] border-[#0F766E] ring-1 ring-[#0F766E]'
                                                      : 'bg-[#F8FAFC] hover:bg-white border-[#E2E8F0]'
                                                  }`}
                                                >
                                                  <div className="flex items-center justify-between gap-1.5 text-[11px]">
                                                    <span className="font-bold text-[#0F766E] truncate">
                                                      {item.startTime ? `${item.startTime} · ` : ''}
                                                      {item.subject}
                                                    </span>
                                                    <span className="text-[#64748B] tabular-nums shrink-0">
                                                      {item.durationMinutes} dk
                                                      {item.targetQuestions > 0
                                                        ? ` · ${item.targetQuestions}s`
                                                        : ''}
                                                    </span>
                                                  </div>
                                                  <div className="text-xs font-bold text-[#172B3A] line-clamp-1">
                                                    {item.title}
                                                  </div>
                                                  <div className="text-[11px] text-[#64748B] line-clamp-1">
                                                    {item.topic} ·{' '}
                                                    {
                                                      PEDAGOGICAL_TYPE_LABELS[
                                                        item.pedagogicalType || 'soru_cozumu'
                                                      ]
                                                    }
                                                    {item.repetitionDate ? ` · Tekrar ${item.repetitionDate.slice(5).split('-').reverse().join('.')}` : ''}
                                                  </div>
                                                </button>
                                              );
                                            })
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Side Task Detail Editor Panel */}
                        {editingItem && (
                          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#0F766E] p-4 space-y-3 text-xs sticky top-2">
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                              <div className="font-bold text-[#172B3A] inline-flex items-center gap-1.5">
                                <Pencil className="w-3.5 h-3.5 text-[#0F766E]" />
                                Görev Düzenleyici
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleMoveDraftItemInList(editingItem.id, -1)}
                                  aria-label="Yukarı Taşı"
                                  className="p-1 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#172B3A]"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveDraftItemInList(editingItem.id, 1)}
                                  aria-label="Aşağı Taşı"
                                  className="p-1 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#172B3A]"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicateDraftItem(editingItem.id)}
                                  aria-label="Görevi Kopyala"
                                  className="p-1 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#0F766E]"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDraftItem(editingItem.id)}
                                  aria-label="Görevi Sil"
                                  className="p-1 rounded-lg border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingItemId(null)}
                                  className="p-1 rounded-lg text-[#64748B] hover:text-[#172B3A]"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="space-y-1">
                                <span className="font-semibold text-[#64748B]">Ders</span>
                                <select
                                  value={editingItem.subject}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      subject: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] font-semibold"
                                >
                                  {subjectCatalog.map((s) => (
                                    <option key={s.id} value={s.name}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="font-semibold text-[#64748B]">Görev Türü</span>
                                <select
                                  value={editingItem.pedagogicalType || 'soru_cozumu'}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      pedagogicalType: e.target.value as PedagogicalTaskType,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                >
                                  <optgroup label="9 Temel Pedagojik Kategori">
                                    {NINE_CORE_PEDAGOGICAL_CATEGORIES.map((cat) => (
                                      <option key={cat.key} value={cat.key}>
                                        {cat.label}
                                      </option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="Ek Pedagojik Yöntemler">
                                    {(Object.keys(PEDAGOGICAL_TYPE_LABELS) as PedagogicalTaskType[])
                                      .filter(
                                        (pt) =>
                                          !NINE_CORE_PEDAGOGICAL_CATEGORIES.some((c) => c.key === pt)
                                      )
                                      .map((pt) => (
                                        <option key={pt} value={pt}>
                                          {PEDAGOGICAL_TYPE_LABELS[pt]}
                                        </option>
                                      ))}
                                  </optgroup>
                                </select>
                              </label>
                            </div>

                            <label className="block space-y-1">
                              <span className="font-semibold text-[#64748B]">Görev Başlığı</span>
                              <input
                                type="text"
                                value={editingItem.title}
                                onChange={(e) =>
                                  handleUpdateDraftItem(editingItem.id, { title: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] font-semibold"
                              />
                            </label>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="block space-y-1">
                                <span className="font-semibold text-[#64748B]">Ünite</span>
                                <input
                                  type="text"
                                  value={editingItem.unit || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, { unit: e.target.value })
                                  }
                                  placeholder="Örn: Sayılar"
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="font-semibold text-[#64748B]">Konu</span>
                                <input
                                  type="text"
                                  value={editingItem.topic}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, { topic: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="block space-y-1">
                                <span className="font-semibold text-[#64748B]">Alt Konu</span>
                                <input
                                  type="text"
                                  value={editingItem.subtopic || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, { subtopic: e.target.value })
                                  }
                                  placeholder="İsteğe bağlı"
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="font-semibold text-[#64748B]">Öncelik</span>
                                <select
                                  value={editingItem.priority}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      priority: e.target.value as DraftWeeklyPlanItem['priority'],
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                >
                                  <option value="Yüksek">Yüksek</option>
                                  <option value="Orta">Orta</option>
                                  <option value="Düşük">Düşük</option>
                                </select>
                              </label>
                            </div>

                            <label className="block space-y-1">
                              <span className="font-semibold text-[#64748B]">Kazanım / Öğrenme Hedefi</span>
                              <input
                                type="text"
                                value={editingItem.learningOutcome || editingItem.objective || ''}
                                onChange={(e) =>
                                  handleUpdateDraftItem(editingItem.id, {
                                    learningOutcome: e.target.value,
                                    objective: e.target.value,
                                  })
                                }
                                placeholder="Öğrencinin elde edeceği somut kazanım"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                              />
                            </label>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                              <label className="space-y-1">
                                <span className="font-semibold text-[#64748B]">Gün</span>
                                <select
                                  value={editingItem.dayIndex}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      dayIndex: Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                >
                                  {Array.from({ length: planDurationDays }, (_, i) => (
                                    <option key={i} value={i}>
                                      {i + 1}. Gün ({WEEKDAY_CHIPS[i % 7].label})
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="font-semibold text-[#64748B]">Başlangıç</span>
                                <input
                                  type="time"
                                  value={editingItem.startTime || '16:30'}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, { startTime: e.target.value })
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="font-semibold text-[#64748B]">Süre (dk)</span>
                                <input
                                  type="number"
                                  min={10}
                                  max={240}
                                  value={editingItem.durationMinutes}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      durationMinutes: Math.max(10, Number(e.target.value) || 40),
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="font-semibold text-[#64748B]">Soru</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={300}
                                  value={editingItem.targetQuestions}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      targetQuestions: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <label className="block space-y-1">
                                <span className="font-semibold text-[#64748B]">Kaynak / Test Referansı</span>
                                <input
                                  type="text"
                                  value={editingItem.sourceReference || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      sourceReference: e.target.value,
                                    })
                                  }
                                  placeholder="Örn: MEB Kazanım Testi 4"
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="font-semibold text-[#64748B]">Tekrar Tarihi</span>
                                <input
                                  type="date"
                                  value={editingItem.repetitionDate || ''}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(editingItem.id, {
                                      repetitionDate: e.target.value || undefined,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] tabular-nums"
                                />
                              </label>
                            </div>

                            <label className="block space-y-1">
                              <span className="font-semibold text-[#64748B]">
                                Tamamlama Ölçütü (Başarı Kriteri)
                              </span>
                              <input
                                type="text"
                                value={editingItem.successCriteria || ''}
                                onChange={(e) =>
                                  handleUpdateDraftItem(editingItem.id, {
                                    successCriteria: e.target.value,
                                  })
                                }
                                placeholder="Örn: En az 40 soru + yanlış analizi notu"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                              />
                            </label>

                            <label className="block space-y-1">
                              <span className="font-semibold text-[#64748B]">Koç Notu</span>
                              <textarea
                                rows={2}
                                value={editingItem.coachNote}
                                onChange={(e) =>
                                  handleUpdateDraftItem(editingItem.id, { coachNote: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                              />
                            </label>
                          </div>
                        )}
                      </div>

                      {/* Goal Summary, Coach Assessment & Primary Assignment Bar */}
                      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-4 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Program Hedef Özeti (PDF Başlığı)
                            </span>
                            <input
                              type="text"
                              value={goalSummary}
                              onChange={(e) => setGoalSummary(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#172B3A] block">
                              Koç Değerlendirme Notu (PDF Alt Notu)
                            </span>
                            <input
                              type="text"
                              value={coachGeneralAssessment}
                              onChange={(e) => setCoachGeneralAssessment(e.target.value)}
                              placeholder="Veli ve öğrenciye yönelik kısa koç değerlendirmesi..."
                              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172B3A]"
                            />
                          </label>
                        </div>

                        {transferFeedback && (
                          <div
                            className={`p-3.5 rounded-xl border text-xs font-medium ${
                              transferFeedback.type === 'success'
                                ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                                : transferFeedback.type === 'error'
                                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                                : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                            }`}
                          >
                            {transferFeedback.text}
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={draftPlan.length === 0}
                              onClick={handleSaveDraftOnly}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                              title="Yalnızca koç taslağı olarak kaydeder, öğrencinin ekranında görünmez"
                            >
                              <Save className="w-3.5 h-3.5 text-[#0F766E]" />
                              Taslağı Kaydet
                            </button>
                            <button
                              type="button"
                              disabled={draftPlan.length === 0 || loadingPdfPreview}
                              onClick={() => void handleOpenPdfPreview()}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#0F766E]" />
                              {loadingPdfPreview ? 'Hazırlanıyor...' : 'Önizle'}
                            </button>
                            <button
                              type="button"
                              disabled={draftPlan.length === 0 || exportingPdfTab === 'plan'}
                              onClick={() => void handleExportPdf('plan', 'ai_weekly_plan')}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <FileDown className="w-3.5 h-3.5 text-[#0F766E]" />
                              {exportingPdfTab === 'plan' ? 'İndiriliyor...' : 'PDF İndir'}
                            </button>
                            <button
                              type="button"
                              disabled={draftPlan.length === 0 || loadingPrintPdf}
                              onClick={() => void handlePrintWeeklyPlanPdf()}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Printer className="w-3.5 h-3.5 text-[#0F766E]" />
                              {loadingPrintPdf ? 'Hazırlanıyor...' : 'Yazdır'}
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={
                              assigningPlan ||
                              draftPlan.length === 0 ||
                              (!qualityReport.passedCritical && !qualityExceptionNote.trim())
                            }
                            onClick={() => void handleTransferDraftsToTasks()}
                            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:bg-[#E2E8F0] disabled:text-[#64748B] text-white font-bold inline-flex items-center gap-2 whitespace-nowrap"
                          >
                            <Check className="w-4 h-4" />
                            {assigningPlan ? 'Yayınlanıyor...' : 'Öğrenciye Yayınla'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ================================================================ */}
              {/* TAB 2: NET AVCISI & DENEME RÖNTGENİ                              */}
              {/* ================================================================ */}
              {activeTab === 'xray' && (
                <div className="space-y-4">
                  {exams.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center space-y-3">
                      <FileSpreadsheet className="w-9 h-9 text-[#0F766E] mx-auto" />
                      <h4 className="text-sm font-bold text-[#172B3A]">
                        Henüz Kayıtlı Deneme Sınavı Yok
                      </h4>
                      <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
                        Net Avcısı röntgeni yalnızca öğrencinin gerçek deneme sonuçlarını analiz eder; tahmin veya sahte veri üretmez.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onJumpToAddExam();
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        Deneme Ekle
                      </button>
                    </div>
                  ) : (
                    xrayResult && (
                      <div className="space-y-4">
                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-bold text-[#172B3A]">
                              Net Avcısı & Deneme Röntgeni (Son {xrayResult.analyzedExamCount} Deneme)
                            </h4>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Kök nedenleri doğrudan haftalık programa aktarabilir veya düzenleyip PDF alabilirsiniz.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={exportingPdfTab === 'xray'}
                              onClick={() => void handleExportPdf('xray', 'ai_exam_xray')}
                              className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[40px]"
                            >
                              <FileDown className="w-3.5 h-3.5 text-[#0F766E]" />
                              {exportingPdfTab === 'xray' ? 'PDF Hazırlanıyor...' : 'Analiz PDF İndir'}
                            </button>
                            <button
                              type="button"
                              disabled={loadingXray || !quota.allowed}
                              onClick={() => void handleRunExamXray()}
                              className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:bg-[#E2E8F0] disabled:text-[#64748B] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[40px]"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${loadingXray ? 'animate-spin' : ''}`} />
                              {loadingXray ? 'Analiz Ediliyor...' : 'AI ile Derin Röntgen Çek'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="bg-white rounded-2xl border border-[#99F6E4] p-4 space-y-1">
                            <div className="text-[11px] font-semibold text-[#0F766E] inline-flex items-center gap-1">
                              <TrendingUp className="w-3.5 h-3.5" />
                              Yükselen Yıldız Ders
                            </div>
                            <div className="text-sm font-extrabold text-[#172B3A]">
                              {xrayResult.risingStarSubject}
                            </div>
                            <div className="text-xs text-[#64748B] tabular-nums">
                              {xrayResult.risingStarDetail}
                            </div>
                          </div>

                          <div className="bg-white rounded-2xl border border-[#FECACA] p-4 space-y-1">
                            <div className="text-[11px] font-semibold text-[#B91C1C] inline-flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Acil Müdahale Dersi
                            </div>
                            <div className="text-sm font-extrabold text-[#172B3A]">
                              {xrayResult.urgentSubject}
                            </div>
                            <div className="text-xs text-[#64748B] tabular-nums">
                              {xrayResult.urgentDetail}
                            </div>
                          </div>

                          <div className="bg-white rounded-2xl border border-[#FDE68A] p-4 space-y-1">
                            <div className="text-[11px] font-semibold text-[#D97706] inline-flex items-center gap-1">
                              <Target className="w-3.5 h-3.5" />
                              Net Kaybı Odağı
                            </div>
                            <div className="text-sm font-extrabold text-[#172B3A]">
                              {xrayResult.netLossSubject}
                            </div>
                            <div className="text-xs text-[#64748B] tabular-nums">
                              {xrayResult.netLossDetail}
                            </div>
                          </div>
                        </div>

                        {/* Actionable Recommendations with Direct Transfer to Weekly Plan */}
                        {xrayResult.actionPlan.length > 0 && (
                          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2.5">
                            <div className="text-xs font-bold text-[#172B3A]">
                              Doğrudan Programa Eklenebilir Aksiyon Önerileri
                            </div>
                            <div className="space-y-2">
                              {xrayResult.actionPlan.map((step, idx) => (
                                <div
                                  key={idx}
                                  className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                >
                                  <span className="text-[#172B3A] font-medium">{step}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAddTextRecommendationToPlan(
                                        step,
                                        xrayResult.urgentSubject
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-[#0F766E] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Calendar className="w-3 h-3" />
                                    Bu öneriyi haftalık programa ekle
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-4 text-xs">
                          <label className="block space-y-1.5">
                            <span className="font-bold text-[#172B3A] block">
                              Durum Özeti (Düzenlenebilir)
                            </span>
                            <textarea
                              rows={3}
                              value={xrayResult.statusSummary}
                              onChange={(e) => {
                                xrayEditedByCoachRef.current = true;
                                setXrayResult((prev) =>
                                  prev ? { ...prev, statusSummary: e.target.value } : prev
                                );
                              }}
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#172B3A] leading-relaxed focus:border-[#0F766E] focus:outline-none"
                            />
                          </label>

                          <label className="block space-y-1.5">
                            <span className="font-bold text-[#172B3A] block">
                              Kök Neden Adayları (Her satır 1 madde)
                            </span>
                            <textarea
                              rows={3}
                              value={xrayResult.rootCauses.join('\n')}
                              onChange={(e) => {
                                xrayEditedByCoachRef.current = true;
                                setXrayResult((prev) =>
                                  prev ? { ...prev, rootCauses: e.target.value.split('\n') } : prev
                                );
                              }}
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#172B3A] leading-relaxed focus:border-[#0F766E] focus:outline-none"
                            />
                          </label>

                          <label className="block space-y-1.5">
                            <span className="font-bold text-[#172B3A] block">
                              3–5 Maddelik Aksiyon Planı (Her satır 1 adım)
                            </span>
                            <textarea
                              rows={4}
                              value={xrayResult.actionPlan.join('\n')}
                              onChange={(e) => {
                                xrayEditedByCoachRef.current = true;
                                setXrayResult((prev) =>
                                  prev ? { ...prev, actionPlan: e.target.value.split('\n') } : prev
                                );
                              }}
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#172B3A] leading-relaxed font-medium focus:border-[#0F766E] focus:outline-none"
                            />
                          </label>

                          <label className="block space-y-1.5">
                            <span className="font-bold text-[#172B3A] block">
                              Koç Ek Değerlendirme Notu (PDF’e Eklenir)
                            </span>
                            <textarea
                              rows={2}
                              value={xrayCoachNotes}
                              onChange={(e) => setXrayCoachNotes(e.target.value)}
                              placeholder="Öğrenci veya veli görüşmesi için ek gözlem notu..."
                              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#172B3A] focus:border-[#0F766E] focus:outline-none"
                            />
                          </label>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              {/* ================================================================ */}
              {/* TAB 3: VELİ BÜLTENİ                                              */}
              {/* ================================================================ */}
              {activeTab === 'bulletin' && bulletins && (
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-bold text-[#172B3A]">
                          Tek Tıkla Veli Bülteni (WhatsApp & Toplantı Modu)
                        </h4>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          Taslaklar asla otomatik gönderilmez; dilediğiniz gibi düzenleyip kopyalayın, yazdırın veya PDF indirin.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={exportingPdfTab === 'bulletin'}
                          onClick={() => void handleExportPdf('bulletin', 'ai_parent_bulletin')}
                          className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[40px]"
                        >
                          <FileDown className="w-3.5 h-3.5 text-[#0F766E]" />
                          {exportingPdfTab === 'bulletin'
                            ? 'PDF Hazırlanıyor...'
                            : 'Veli Raporunu PDF İndir'}
                        </button>
                        <button
                          type="button"
                          disabled={loadingBulletins || !quota.allowed}
                          onClick={() => void handleGenerateBulletins()}
                          className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:bg-[#E2E8F0] disabled:text-[#64748B] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[40px]"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {loadingBulletins ? 'Oluşturuluyor...' : 'AI ile Bültenleri Yenile'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 tabular-nums text-xs">
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#64748B]">7 Gün Çalışma</div>
                        <div className="font-bold text-[#172B3A] mt-0.5">
                          {(bulletins.metricsSummary.weeklyMinutes / 60).toFixed(1)} sa (
                          {bulletins.metricsSummary.weeklyMinutes} dk)
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#64748B]">7 Gün Soru</div>
                        <div className="font-bold text-[#172B3A] mt-0.5">
                          {bulletins.metricsSummary.weeklyQuestions} soru
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#64748B]">Görev Disiplini</div>
                        <div className="font-bold text-[#0F766E] mt-0.5">
                          {bulletins.metricsSummary.taskCompletionRate !== null
                            ? `%${bulletins.metricsSummary.taskCompletionRate} (${bulletins.metricsSummary.completedTasksCount}/${bulletins.metricsSummary.totalActiveTasksCount})`
                            : 'Açık görev yok'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#64748B]">Son Deneme</div>
                        <div className="font-bold text-[#172B3A] mt-0.5">
                          {bulletins.metricsSummary.latestExamNet !== null
                            ? `${bulletins.metricsSummary.latestExamNet} Net`
                            : 'Deneme yok'}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-semibold text-[#64748B]">Bültene Dahil Edilecek Bölümler:</span>
                      {(
                        [
                          { key: 'studySummary', label: 'Çalışma Özeti' },
                          { key: 'taskDiscipline', label: 'Görev Disiplini' },
                          { key: 'examAnalysis', label: 'Deneme Analizi' },
                          { key: 'coachAssessment', label: 'Koç Değerlendirmesi' },
                        ] as const
                      ).map((sec) => (
                        <label
                          key={sec.key}
                          className="inline-flex items-center gap-1.5 cursor-pointer text-[#172B3A] font-medium"
                        >
                          <input
                            type="checkbox"
                            checked={bulletinSections[sec.key]}
                            onChange={(e) =>
                              setBulletinSections((prev) => ({
                                ...prev,
                                [sec.key]: e.target.checked,
                              }))
                            }
                            className="w-3.5 h-3.5 accent-[#0F766E]"
                          />
                          {sec.label}
                        </label>
                      ))}
                    </div>
                  </div>

                  {(
                    [
                      {
                        key: 'whatsappWarm',
                        title: 'Sıcak & Motive Edici WhatsApp Özeti',
                        value: bulletins.whatsappWarm,
                        rows: 6,
                      },
                      {
                        key: 'formalMeeting',
                        title: 'Resmi Veli Görüşme Tutanağı',
                        value: bulletins.formalMeeting,
                        rows: 6,
                      },
                      {
                        key: 'monthlyReport',
                        title: 'Aylık Gelişim Karnesi Notu',
                        value: bulletins.monthlyReport,
                        rows: 5,
                      },
                    ] as const
                  ).map((box) => (
                    <div
                      key={box.key}
                      className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h5 className="text-xs font-bold text-[#172B3A]">{box.title}</h5>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyDraft(box.key, box.value)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F0FDFA] border border-[#E2E8F0] text-xs font-semibold text-[#172B3A] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {copiedKey === box.key ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                                Kopyalandı
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-[#0F766E]" />
                                Kopyala
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={exportingPdfTab === 'bulletin'}
                            onClick={() =>
                              void handleExportPdf(
                                'bulletin',
                                'ai_parent_bulletin',
                                box.title,
                                box.value
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F0FDFA] border border-[#E2E8F0] text-xs font-semibold text-[#172B3A] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <FileDown className="w-3.5 h-3.5 text-[#0F766E]" />
                            PDF İndir
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              printBulletinSection(
                                box.title,
                                student.full_name,
                                composeFilteredBulletinText(box.value)
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#172B3A] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5 text-[#64748B]" />
                            Yazdır
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={box.rows}
                        value={box.value}
                        onChange={(e) => {
                          bulletinsEditedByCoachRef.current = true;
                          setBulletins((prev) =>
                            prev ? { ...prev, [box.key]: e.target.value } : prev
                          );
                        }}
                        className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#172B3A] leading-relaxed focus:border-[#0F766E] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* ================================================================ */}
              {/* TAB 4: STRATEJİ ORTAĞI (PROGRAMA EKLE / DÜZENLE / REDDET)        */}
              {/* ================================================================ */}
              {activeTab === 'chat' && (
                <div className="bg-white rounded-2xl border border-[#E2E8F0] flex flex-col h-[560px] sm:h-[620px] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap gap-1.5">
                    {QUICK_COACH_PROMPTS.map((qPrompt) => (
                      <button
                        key={qPrompt}
                        type="button"
                        disabled={loadingChat || !quota.allowed}
                        onClick={() => void handleSendCoachPrompt(qPrompt)}
                        className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#F0FDFA] border border-[#E2E8F0] hover:border-[#99F6E4] text-[11px] font-semibold text-[#172B3A] transition text-left disabled:opacity-50"
                      >
                        {qPrompt}
                      </button>
                    ))}
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {chatTurns.map((turn) => (
                      <div
                        key={turn.id}
                        className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                            turn.role === 'user'
                              ? 'bg-[#0F766E] text-white'
                              : turn.isError
                              ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                              : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B3A]'
                          }`}
                        >
                          <div>{turn.text}</div>

                          {turn.isError && turn.retryPrompt && (
                            <div className="mt-2 pt-2 border-t border-[#FECACA] flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium">Sahte yanıt üretilmedi.</span>
                              <button
                                type="button"
                                disabled={loadingChat || !quota.allowed}
                                onClick={() => void handleSendCoachPrompt(turn.retryPrompt)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Yeniden Dene
                              </button>
                            </div>
                          )}

                          {turn.suggestedTasks && turn.suggestedTasks.length > 0 && (
                            <div className="mt-2.5 pt-2.5 border-t border-[#E2E8F0] space-y-2">
                              <div className="text-[11px] font-bold text-[#0F766E]">
                                Programa Eklenebilir Görev Önerileri
                              </div>
                              {turn.suggestedTasks.map((sug, sIdx) => (
                                <div
                                  key={`${turn.id}-sug-${sIdx}`}
                                  className="p-2.5 rounded-xl bg-white border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-[#172B3A] truncate">
                                      {sug.subject} · {sug.title}
                                    </div>
                                    <div className="text-[11px] text-[#64748B]">
                                      {sug.topic} · {sug.durationMinutes} dk · {sug.targetQuestions} soru
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleAddSuggestedChatTaskToPlan(sug, false)}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D5E58] text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Calendar className="w-3 h-3" />
                                      Programa Ekle
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleAddSuggestedChatTaskToPlan(sug, true)}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-[#0F766E] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      Düzenle
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectSuggestedChatTask(turn.id, sIdx)}
                                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#E2E8F0] text-[#B91C1C] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <X className="w-3 h-3" />
                                      Reddet
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          <div
                            className={`mt-1 text-[10px] ${
                              turn.role === 'user' ? 'text-white/75' : 'text-[#64748B]'
                            }`}
                          >
                            {turn.createdAt}
                            {turn.mode === 'gemini' ? ' · Canlı Gemini AI' : ''}
                          </div>
                        </div>
                      </div>
                    ))}
                    {loadingChat && (
                      <div className="flex justify-start">
                        <div className="px-3.5 py-2.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#64748B]">
                          Canlı AI strateji yanıtı hazırlanıyor...
                        </div>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendCoachPrompt();
                    }}
                    className="p-3 border-t border-[#E2E8F0] bg-white flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      disabled={loadingChat || !quota.allowed}
                      placeholder={
                        quota.allowed
                          ? `${student.full_name} hakkında strateji sorusu yazın...`
                          : AI_QUOTA_EXCEEDED_MESSAGE
                      }
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#172B3A] focus:border-[#0F766E] focus:outline-none disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={loadingChat || !chatInput.trim() || !quota.allowed}
                      className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:bg-[#E2E8F0] disabled:text-[#64748B] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Gönder
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Verified In-Studio Canvas PDF Preview Modal */}
      <PdfPreviewModal
        isOpen={Boolean(pdfPreviewBlob)}
        onClose={() => setPdfPreviewBlob(null)}
        title={pdfPreviewTitle}
        fileName={pdfPreviewFileName}
        blob={pdfPreviewBlob}
        onFeedback={(msg) => setPdfNotice(msg)}
      />
    </div>
  );
}
