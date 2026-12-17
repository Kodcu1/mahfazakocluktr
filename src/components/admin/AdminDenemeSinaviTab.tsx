import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ADMIN_SCHOLARSHIP_STATUS_LABELS,
  AdminCandidateRow,
  AdministrativeScholarshipStatus,
  AdminQuestionItem,
  buildCandidateWhatsAppHref,
  DEFAULT_ALLOW_EARLY_TEST_MODE,
  DEFAULT_EXAM_TRACK_CONFIGS,
  DEFAULT_SCHOLARSHIP_TIERS,
  DenemeExamTrack,
  EXAM_PUBLICATION_STATUS_LABELS,
  ExamDeliveryMode,
  ExamPublicationStatus,
  formatExamTrackLabel,
  OmrScannedSheetRecord,
  ScholarshipExamRecord,
  ScholarshipTierRule,
} from '../../config/denemeSinaviConfig';
import {
  adminPublishQuestionVersion,
  adminRegenerateCandidatePin,
  adminResetCandidateAttempt,
  adminUpdateScholarshipStatus,
  clearAdminTrackQuestions,
  cloneAdminExam,
  deleteAdminExam,
  deleteAdminExamSession,
  deleteAdminQuestion,
  deleteAdminQuestionsBulk,
  downloadCandidatesCsv,
  loadAdminExamDashboardData,
  QuestionVersionRecord,
  resolveExamAssetSignedUrl,
  saveAdminExamConfig,
  saveAdminExamSession,
  saveSingleAdminQuestion,
  toggleAdminExamEarlyTestMode,
  updateExamPublicationStatus,
  uploadExamAssetFile,
} from '../../services/denemeSinaviService';

// Lazy-loaded heavy tools (pdfjs-dist, mammoth, OMR worker & PDF exporters load only on demand)
const SmartBookletImporterPanel = React.lazy(() => import('./SmartBookletImporterPanel'));
const AdminOmrDrawer = React.lazy(() => import('./AdminOmrDrawer'));

type AdminDenemeTab = 'exam_sessions' | 'questions' | 'candidates';

const PAGE_SIZE = 20;

const PUBLICATION_STATUSES: ExamPublicationStatus[] = [
  'DRAFT',
  'READY',
  'SCHEDULED',
  'PUBLISHED',
  'PAUSED',
  'CLOSED',
  'ARCHIVED',
];

const ADMIN_SCHOLARSHIP_STATUSES: AdministrativeScholarshipStatus[] = [
  'PENDING_REVIEW',
  'APPROVED',
  'WAITLISTED',
  'DECLINED',
  'CONTACTED',
];

export const AdminDenemeSinaviTab: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AdminDenemeTab>('exam_sessions');
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [exams, setExams] = useState<ScholarshipExamRecord[]>([]);
  const [versions, setVersions] = useState<QuestionVersionRecord[]>([]);
  const [questions, setQuestions] = useState<AdminQuestionItem[]>([]);
  const [candidates, setCandidates] = useState<AdminCandidateRow[]>([]);
  const [omrSheets, setOmrSheets] = useState<OmrScannedSheetRecord[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  // Tab 1: Exam & Sessions state
  const [examTitle, setExamTitle] = useState('');
  const [examSlug, setExamSlug] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examDeliveryMode, setExamDeliveryMode] = useState<ExamDeliveryMode>('MIXED');
  const [examEarlyTestMode, setExamEarlyTestMode] = useState<boolean>(
    DEFAULT_ALLOW_EARLY_TEST_MODE
  );
  const [togglingEarlyMode, setTogglingEarlyMode] = useState(false);
  const [examWhatsapp, setExamWhatsapp] = useState('905539879931');
  const [examTiers, setExamTiers] = useState<ScholarshipTierRule[]>(DEFAULT_SCHOLARSHIP_TIERS);
  const [savingExam, setSavingExam] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  const [newSessDate, setNewSessDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [newSessTime, setNewSessTime] = useState('10:00');
  const [newSessCap, setNewSessCap] = useState(100);

  // Tab 2: Questions & Booklet state
  const [qTrackFilter, setQTrackFilter] = useState<DenemeExamTrack>('LGS');
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [qSearch, setQSearch] = useState('');
  const [qPage, setQPage] = useState(1);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [showImporter, setShowImporter] = useState(false);
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[] | null>(null);
  const toolbarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [showPdfMenu, setShowPdfMenu] = useState(false);
  const [exportingBookletPdf, setExportingBookletPdf] = useState(false);

  // Single Question Editor Modal
  const [showSingleEditor, setShowSingleEditor] = useState(false);
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qOrder, setQOrder] = useState(1);
  const [qSubject, setQSubject] = useState('Türkçe');
  const [qTopic, setQTopic] = useState('');
  const [qOutcome, setQOutcome] = useState('');
  const [qText, setQText] = useState('');
  const [qDifficulty, setQDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [qImagePath, setQImagePath] = useState<string | null>(null);
  const [qImagePreviewUrl, setQImagePreviewUrl] = useState<string | null>(null);
  const [qCorrectOpt, setQCorrectOpt] = useState<'A' | 'B' | 'C' | 'D' | 'E'>('A');
  const [qExplanation, setQExplanation] = useState('');
  const [qOptions, setQOptions] = useState<
    Array<{
      option_label: 'A' | 'B' | 'C' | 'D' | 'E';
      option_text: string;
      option_asset_path: string | null;
      preview_url?: string | null;
    }>
  >([
    { option_label: 'A', option_text: '', option_asset_path: null },
    { option_label: 'B', option_text: '', option_asset_path: null },
    { option_label: 'C', option_text: '', option_asset_path: null },
    { option_label: 'D', option_text: '', option_asset_path: null },
  ]);
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // Tab 3: Candidates & Results + Optional OMR Drawer state
  const [candSearch, setCandSearch] = useState('');
  const [candTrackFilter, setCandTrackFilter] = useState<string>('ALL');
  const [candSourceFilter, setCandSourceFilter] = useState<string>('ALL');
  const [candRecordScope, setCandRecordScope] = useState<'ALL' | 'LIVE' | 'TEST'>('ALL');
  const [candPage, setCandPage] = useState(1);
  const [showOmrDrawer, setShowOmrDrawer] = useState(false);
  const [batchPdfProgress, setBatchPdfProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [resetTarget, setResetTarget] = useState<AdminCandidateRow | null>(null);
  const [resetReason, setResetReason] = useState('');
  const [generatedPinInfo, setGeneratedPinInfo] = useState<{
    name: string;
    examCode: string;
    pin: string;
  } | null>(null);
  const [deleteConfirmAction, setDeleteConfirmAction] = useState<
    | { kind: 'exam'; examId: string; title: string }
    | {
        kind: 'track_questions';
        versionId: string;
        track: DenemeExamTrack;
        count: number;
        versionLabel: string;
        isPublished: boolean;
      }
    | {
        kind: 'bulk_questions';
        versionId: string;
        track: DenemeExamTrack;
        questionIds: string[];
        versionLabel: string;
        isPublished: boolean;
      }
    | null
  >(null);
  const [executingDelete, setExecutingDelete] = useState(false);

  const refreshData = useCallback(async () => {
    setLoading(true);
    const res = await loadAdminExamDashboardData();
    setSchemaReady(res.schemaReady);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Deneme sınavı verileri yüklenemedi.' });
    } else {
      setExams(res.exams);
      setVersions(res.versions);
      setQuestions(res.questions);
      setCandidates(res.candidates);
      setOmrSheets(res.omrSheets);
      if (res.exams.length > 0) {
        setSelectedExamId((prev) => prev || res.exams[0].id);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) || exams[0] || null,
    [exams, selectedExamId]
  );

  useEffect(() => {
    if (!activeExam) return;
    setExamTitle(activeExam.title);
    setExamSlug(activeExam.slug);
    setExamDesc(activeExam.description || '');
    setExamDeliveryMode(activeExam.delivery_mode);
    setExamEarlyTestMode(activeExam.allow_early_test_mode);
    setExamWhatsapp(activeExam.whatsapp_number || '905539879931');
    setExamTiers(
      activeExam.scholarship_tiers?.length > 0
        ? activeExam.scholarship_tiers
        : DEFAULT_SCHOLARSHIP_TIERS
    );
    const examVersions = versions.filter((v) => v.exam_id === activeExam.id);
    if (examVersions.length > 0) {
      const published = examVersions.find((v) => v.version_status === 'PUBLISHED');
      setSelectedVersionId((prev) =>
        examVersions.some((v) => v.id === prev) ? prev : (published || examVersions[0]).id
      );
    }
  }, [activeExam, versions]);

  useEffect(() => {
    const needed = DEFAULT_EXAM_TRACK_CONFIGS[qTrackFilter].optionCount;
    const labels: Array<'A' | 'B' | 'C' | 'D' | 'E'> =
      needed === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
    setQOptions((prev) =>
      labels.map((lbl) => {
        const found = prev.find((o) => o.option_label === lbl);
        return found || { option_label: lbl, option_text: '', option_asset_path: null };
      })
    );
    if (needed === 4 && qCorrectOpt === 'E') {
      setQCorrectOpt('A');
    }
  }, [qTrackFilter, qCorrectOpt]);

  // Active version & track totals
  const activeVersionRecord = useMemo(
    () => versions.find((v) => v.id === selectedVersionId) || null,
    [versions, selectedVersionId]
  );
  const activeVersionLabel = activeVersionRecord
    ? `v${activeVersionRecord.version_number} (${activeVersionRecord.version_status})`
    : 'Aktif Sürüm';
  const isActiveVersionPublished = activeVersionRecord?.version_status === 'PUBLISHED';

  const trackVersionQuestionCount = useMemo(
    () =>
      questions.filter(
        (q) =>
          (!selectedVersionId || q.question_version_id === selectedVersionId) &&
          q.exam_track === qTrackFilter
      ).length,
    [questions, selectedVersionId, qTrackFilter]
  );

  // Filtered & paginated questions (20/page)
  const filteredQuestions = useMemo(() => {
    const term = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (selectedVersionId && q.question_version_id !== selectedVersionId) return false;
      if (q.exam_track !== qTrackFilter) return false;
      if (!term) return true;
      return (
        q.subject.toLowerCase().includes(term) ||
        q.topic.toLowerCase().includes(term) ||
        q.question_text.toLowerCase().includes(term) ||
        String(q.question_order).includes(term)
      );
    });
  }, [questions, selectedVersionId, qTrackFilter, qSearch]);

  useEffect(() => {
    setQPage(1);
  }, [qTrackFilter, selectedVersionId, qSearch]);

  useEffect(() => {
    setSelectedQuestionIds([]);
  }, [selectedExamId, selectedVersionId, qTrackFilter]);

  const filteredQuestionIdSet = useMemo(
    () => new Set(filteredQuestions.map((q) => q.id)),
    [filteredQuestions]
  );
  const selectedQuestionIdSet = useMemo(
    () => new Set(selectedQuestionIds),
    [selectedQuestionIds]
  );
  const selectedFilteredIds = useMemo(
    () => selectedQuestionIds.filter((id) => filteredQuestionIdSet.has(id)),
    [selectedQuestionIds, filteredQuestionIdSet]
  );
  const allFilteredSelected =
    filteredQuestions.length > 0 && selectedFilteredIds.length === filteredQuestions.length;
  const someFilteredSelected =
    selectedFilteredIds.length > 0 && selectedFilteredIds.length < filteredQuestions.length;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const handleToggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedQuestionIds((prev) => prev.filter((id) => !filteredQuestionIdSet.has(id)));
    } else {
      setSelectedQuestionIds(filteredQuestions.map((q) => q.id));
    }
  };

  const handleToggleQuestionSelection = (questionId: string) => {
    setSelectedQuestionIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId]
    );
  };

  const totalQPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const paginatedQuestions = useMemo(() => {
    const start = (qPage - 1) * PAGE_SIZE;
    return filteredQuestions.slice(start, start + PAGE_SIZE);
  }, [filteredQuestions, qPage]);

  // Live candidate stats + filtered & paginated candidates (20/page)
  const candidateStats = useMemo(() => {
    const scoped = candidates.filter((c) => !activeExam || c.exam_id === activeExam.id);
    const live = scoped.filter((c) => !c.is_test);
    const completed = live.filter((c) => c.result_id !== null);
    const avgNet =
      completed.length > 0
        ? completed.reduce((acc, c) => acc + Number(c.total_net || 0), 0) / completed.length
        : 0;
    const omrPending = omrSheets.filter((s) => s.status === 'NEEDS_REVIEW').length;
    const totalSeats = (activeExam?.sessions || []).reduce((s, x) => s + x.total_capacity, 0);
    const reservedSeats = (activeExam?.sessions || []).reduce((s, x) => s + x.reserved_count, 0);
    return {
      all: scoped.length,
      live: live.length,
      test: scoped.length - live.length,
      completed: completed.length,
      avgNet,
      omrPending,
      totalSeats,
      reservedSeats,
    };
  }, [activeExam, candidates, omrSheets]);

  const filteredCandidates = useMemo(() => {
    const q = candSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (activeExam && c.exam_id !== activeExam.id) return false;
      if (candRecordScope === 'LIVE' && c.is_test) return false;
      if (candRecordScope === 'TEST' && !c.is_test) return false;
      if (candTrackFilter !== 'ALL' && c.exam_track !== candTrackFilter) return false;
      if (
        candSourceFilter !== 'ALL' &&
        (c.attempt_source || c.exam_delivery_mode) !== candSourceFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.exam_code.toLowerCase().includes(q) ||
        c.phone_normalized.includes(q) ||
        (c.parent_phone || '').toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [activeExam, candRecordScope, candSearch, candSourceFilter, candTrackFilter, candidates]);

  useEffect(() => {
    setCandPage(1);
  }, [candSearch, candTrackFilter, candSourceFilter, candRecordScope, selectedExamId]);

  const totalCandPages = Math.max(1, Math.ceil(filteredCandidates.length / PAGE_SIZE));
  const paginatedCandidates = useMemo(() => {
    const start = (candPage - 1) * PAGE_SIZE;
    return filteredCandidates.slice(start, start + PAGE_SIZE);
  }, [filteredCandidates, candPage]);

  // Handlers — Exam & Sessions
  const handleSaveExam = async (createNew = false) => {
    if (!examTitle.trim()) {
      setFeedback({ type: 'err', text: 'Sınav başlığı boş olamaz.' });
      return;
    }
    setSavingExam(true);
    const res = await saveAdminExamConfig({
      id: createNew ? undefined : activeExam?.id,
      slug: createNew ? `mahfaza-deneme-${String(Date.now()).slice(-5)}` : examSlug,
      title: examTitle,
      description: examDesc,
      delivery_mode: examDeliveryMode,
      allow_early_test_mode: examEarlyTestMode,
      whatsapp_number: examWhatsapp,
      scholarship_tiers: examTiers,
    });
    setSavingExam(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Sınav kaydedilemedi.' });
      return;
    }
    if (res.examId) setSelectedExamId(res.examId);
    setFeedback({
      type: 'ok',
      text: createNew ? 'Yeni deneme sınavı oluşturuldu.' : 'Sınav ayarları kaydedildi.',
    });
    await refreshData();
  };

  const handleCloneExam = async () => {
    if (!activeExam) return;
    setSavingExam(true);
    const res = await cloneAdminExam(activeExam);
    setSavingExam(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Sınav kopyalanamadı.' });
      return;
    }
    if (res.examId) setSelectedExamId(res.examId);
    setFeedback({ type: 'ok', text: 'Sınav taslak olarak kopyalandı.' });
    await refreshData();
  };

  const handleConfirmDeleteAction = async () => {
    if (!deleteConfirmAction || executingDelete) return;
    setExecutingDelete(true);
    if (deleteConfirmAction.kind === 'exam') {
      const res = await deleteAdminExam(deleteConfirmAction.examId);
      setExecutingDelete(false);
      setDeleteConfirmAction(null);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error || 'Deneme sınavı silinemedi.' });
        return;
      }
      setSelectedExamId('');
      setFeedback({
        type: 'ok',
        text: `"${deleteConfirmAction.title}" deneme sınavı ve bağlı tüm kayıtlar güvenli şekilde silindi.`,
      });
      await refreshData();
      return;
    }

    if (deleteConfirmAction.kind === 'bulk_questions') {
      const res = await deleteAdminQuestionsBulk({
        questionIds: deleteConfirmAction.questionIds,
        versionId: deleteConfirmAction.versionId,
        examTrack: deleteConfirmAction.track,
      });
      setExecutingDelete(false);
      setDeleteConfirmAction(null);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error || 'Seçilen sorular silinemedi.' });
        return;
      }
      setSelectedQuestionIds([]);
      setFeedback({
        type: 'ok',
        text: `${formatExamTrackLabel(deleteConfirmAction.track)} alanında seçili ${
          res.deletedCount ?? deleteConfirmAction.questionIds.length
        } soru silindi ve kalan soru numaraları yeniden sıralandı.`,
      });
      await refreshData();
      return;
    }

    const res = await clearAdminTrackQuestions(
      deleteConfirmAction.versionId,
      deleteConfirmAction.track
    );
    setExecutingDelete(false);
    setDeleteConfirmAction(null);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Alan soruları temizlenemedi.' });
      return;
    }
    setSelectedQuestionIds([]);
    setFeedback({
      type: 'ok',
      text: `${formatExamTrackLabel(deleteConfirmAction.track)} alanındaki ${
        res.deletedCount ?? deleteConfirmAction.count
      } soru temizlendi.`,
    });
    await refreshData();
  };

  const handleAddSession = async () => {
    if (!activeExam) return;
    const res = await saveAdminExamSession({
      exam_id: activeExam.id,
      session_date: newSessDate,
      session_time: newSessTime,
      total_capacity: newSessCap,
      registration_open: true,
      available_tracks: ['LGS', 'YKS_TYT', 'KPSS'],
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Seans eklenemedi.' });
      return;
    }
    setFeedback({ type: 'ok', text: 'Yeni sınav seansı eklendi.' });
    await refreshData();
  };

  const handleStatusChange = async (nextStatus: ExamPublicationStatus) => {
    if (!activeExam) return;
    const res = await updateExamPublicationStatus(
      activeExam.id,
      nextStatus,
      `Yönetici durum güncellemesi: ${nextStatus}`
    );
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Yayın durumu güncellenemedi.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Sınav durumu "${EXAM_PUBLICATION_STATUS_LABELS[nextStatus]}" olarak güncellendi.`,
    });
    await refreshData();
  };

  const handleQuickToggleEarlyTestMode = async () => {
    if (!activeExam || togglingEarlyMode) return;
    const nextValue = !activeExam.allow_early_test_mode;
    setTogglingEarlyMode(true);
    const res = await toggleAdminExamEarlyTestMode(activeExam.id, nextValue);
    setTogglingEarlyMode(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Erken Test Modu güncellenemedi.' });
      return;
    }
    setExamEarlyTestMode(nextValue);
    setFeedback({
      type: 'ok',
      text: nextValue
        ? 'Erken Test Modu AÇIK (Test Modu) — oturum saat kilidi test amacıyla devre dışı.'
        : 'Erken Test Modu KAPALI (Canlı Mod) — oturum saat kilidi aktif.',
    });
    await refreshData();
  };

  // Handlers — Single Question Modal
  const openNewQuestionModal = () => {
    setEditingQId(null);
    setQOrder(filteredQuestions.length + 1);
    setQSubject(DEFAULT_EXAM_TRACK_CONFIGS[qTrackFilter].subjects[0]?.name || 'Türkçe');
    setQText('');
    setQTopic('');
    setQOutcome('');
    setQDifficulty('MEDIUM');
    setQCorrectOpt('A');
    setQImagePath(null);
    setQImagePreviewUrl(null);
    setQExplanation('');
    const needed = DEFAULT_EXAM_TRACK_CONFIGS[qTrackFilter].optionCount;
    const labels: Array<'A' | 'B' | 'C' | 'D' | 'E'> =
      needed === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
    setQOptions(labels.map((lbl) => ({ option_label: lbl, option_text: '', option_asset_path: null })));
    setShowSingleEditor(true);
  };

  const openEditQuestionModal = async (q: AdminQuestionItem) => {
    setEditingQId(q.id);
    setQTrackFilter(q.exam_track);
    setQOrder(q.question_order);
    setQSubject(q.subject);
    setQTopic(q.topic);
    setQOutcome(q.learning_outcome);
    setQText(q.question_text);
    setQDifficulty(q.difficulty);
    setQCorrectOpt(q.correct_option);
    setQExplanation(q.explanation);
    const imgPath = q.asset_metadata?.image_path || null;
    setQImagePath(imgPath);
    setShowSingleEditor(true);

    setQImagePreviewUrl(imgPath ? await resolveExamAssetSignedUrl(imgPath) : null);
    const hydratedOpts = await Promise.all(
      q.options.map(async (o) => ({
        option_label: o.option_label,
        option_text: o.option_text,
        option_asset_path: o.option_asset_path || null,
        preview_url: o.option_asset_path ? await resolveExamAssetSignedUrl(o.option_asset_path) : null,
      }))
    );
    setQOptions(hydratedOpts);
  };

  const handleUploadQuestionImage = async (file: File) => {
    setUploadingAsset(true);
    const res = await uploadExamAssetFile(file, 'questions');
    setUploadingAsset(false);
    if (!res.ok || !res.storagePath) {
      setFeedback({ type: 'err', text: res.error || 'Görsel yüklenemedi.' });
      return;
    }
    setQImagePath(res.storagePath);
    setQImagePreviewUrl(res.signedUrl || null);
  };

  const handleSaveQuestion = async () => {
    if (!activeExam || !selectedVersionId) {
      setFeedback({ type: 'err', text: 'Önce aktif bir sınav ve soru sürümü seçiniz.' });
      return;
    }
    const res = await saveSingleAdminQuestion({
      id: editingQId || undefined,
      exam_id: activeExam.id,
      question_version_id: selectedVersionId,
      exam_track: qTrackFilter,
      subject: qSubject,
      topic: qTopic,
      learning_outcome: qOutcome,
      question_order: qOrder,
      question_text: qText,
      difficulty: qDifficulty,
      active: true,
      asset_metadata: { image_path: qImagePath },
      options: qOptions.map((o, i) => ({
        option_label: o.option_label,
        option_text: o.option_text,
        option_asset_path: o.option_asset_path,
        display_order: i + 1,
      })),
      correct_option: qCorrectOpt,
      explanation: qExplanation,
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Soru kaydedilemedi.' });
      return;
    }
    setShowSingleEditor(false);
    setFeedback({ type: 'ok', text: `Soru #${qOrder} başarıyla kaydedildi.` });
    await refreshData();
  };

  // Dynamic PDF export for published questions (loads pdfmake only on click)
  const handleDownloadMahfazaPdf = async (kind: 'student' | 'admin') => {
    if (!activeExam || filteredQuestions.length === 0) return;
    setShowPdfMenu(false);
    setExportingBookletPdf(true);
    try {
      const pdfService = await import('../../services/brandedBookletPdfService');
      if (kind === 'student') {
        const hydrated = await Promise.all(
          filteredQuestions.map(async (q) => {
            let imgDataUrl: string | null = null;
            if (q.asset_metadata?.image_path) {
              const signed = await resolveExamAssetSignedUrl(q.asset_metadata.image_path);
              if (signed) imgDataUrl = await pdfService.fetchImageUrlAsDataUrl(signed);
            }
            return {
              question_order: q.question_order,
              subject: q.subject,
              topic: q.topic,
              question_text: q.question_text,
              options: q.options.map((o) => ({
                option_label: o.option_label,
                option_text: o.option_text,
              })),
              correct_option: q.correct_option,
              explanation: q.explanation,
              image_data_url: imgDataUrl,
            };
          })
        );
        pdfService.downloadMahfazaStudentBookletPdf({
          examTitle: activeExam.title,
          examTrack: qTrackFilter,
          trackConfig: activeExam.exam_tracks?.[qTrackFilter],
          layoutColumns: 2,
          questions: hydrated,
        });
      } else {
        pdfService.downloadMahfazaAdminAnswerKeyPdf({
          examTitle: activeExam.title,
          examTrack: qTrackFilter,
          trackConfig: activeExam.exam_tracks?.[qTrackFilter],
          questions: filteredQuestions.map((q) => ({
            question_order: q.question_order,
            subject: q.subject,
            topic: q.topic,
            question_text: q.question_text,
            options: q.options.map((o) => ({
              option_label: o.option_label,
              option_text: o.option_text,
            })),
            correct_option: q.correct_option,
            explanation: q.explanation,
          })),
        });
      }
    } finally {
      setExportingBookletPdf(false);
    }
  };

  const handleDownloadSingle360Pdf = async (c: AdminCandidateRow) => {
    if (!c.result_payload) return;
    const { downloadDeneme360PdfReport } = await import('../../services/examPdfReportService');
    downloadDeneme360PdfReport(c.result_payload);
  };

  const handleDownloadBatch360Pdf = async () => {
    const readyResults = filteredCandidates
      .map((c) => c.result_payload)
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (readyResults.length === 0) {
      setFeedback({ type: 'err', text: 'Toplu PDF için tamamlanmış sonuç bulunamadı.' });
      return;
    }
    setBatchPdfProgress({ done: 0, total: readyResults.length });
    const { downloadBatchDeneme360PdfReports } = await import('../../services/examPdfReportService');
    await downloadBatchDeneme360PdfReports(readyResults, (done, total) => {
      setBatchPdfProgress({ done, total });
    });
    setBatchPdfProgress(null);
  };

  return (
    <div className="space-y-5">
      {/* Compact Header + 3 Clean Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
              Mahfaza Deneme Sınavı Yönetimi
            </div>
            <h2 className="text-lg font-black text-slate-900">Deneme Sınavı Komuta Merkezi</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exams.length > 0 && (
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white max-w-xs"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({EXAM_PUBLICATION_STATUS_LABELS[ex.publication_status]})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void refreshData()}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>
          </div>
        </div>

        {/* Exactly 3 Clean Tabs */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {(
            [
              { id: 'exam_sessions', label: 'Sınav & Seanslar', icon: Calendar },
              { id: 'questions', label: 'Sorular & Kitapçık', icon: BookOpen },
              { id: 'candidates', label: 'Başvurular & Sonuçlar', icon: Users },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 border transition ${
                  activeTab === t.id
                    ? 'bg-teal-700 border-teal-700 text-white shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Schema Missing Warning Banner */}
      {!schemaReady && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900">
            <strong className="block mb-0.5">Supabase SQL Kurulumu Gerekli</strong>
            Proje kök dizinindeki{' '}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
              supabase_deneme_sinavi_ecosystem_migration.sql
            </code>{' '}
            dosyasını Supabase SQL Editor üzerinden çalıştırdıktan sonra Yenile butonuna tıklayınız.
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline">
            Kapat
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: SINAV & SEANSLAR                                           */}
      {/* ================================================================= */}
      {activeTab === 'exam_sessions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Exam Status, Early Test Mode, Title & Settings */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            {/* Quick Publication Status + Early Test Mode Row */}
            {activeExam && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-600">Yayın Durumu</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-black ${
                        activeExam.publication_status === 'PUBLISHED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {EXAM_PUBLICATION_STATUS_LABELS[activeExam.publication_status]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleStatusChange(
                          activeExam.publication_status === 'PUBLISHED' ? 'PAUSED' : 'PUBLISHED'
                        )
                      }
                      className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                        activeExam.publication_status === 'PUBLISHED'
                          ? 'bg-amber-100 hover:bg-amber-200 text-amber-950'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {activeExam.publication_status === 'PUBLISHED' ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>Duraklat</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>Yayına Al</span>
                        </>
                      )}
                    </button>
                    <select
                      value={activeExam.publication_status}
                      onChange={(e) =>
                        void handleStatusChange(e.target.value as ExamPublicationStatus)
                      }
                      className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                    >
                      {PUBLICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {EXAM_PUBLICATION_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-xl border space-y-2 ${
                    activeExam.allow_early_test_mode
                      ? 'bg-amber-50 border-amber-300'
                      : 'bg-emerald-50/70 border-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">Erken Test Modu</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-black ${
                        activeExam.allow_early_test_mode
                          ? 'bg-amber-200 text-amber-950'
                          : 'bg-emerald-700 text-white'
                      }`}
                    >
                      {activeExam.allow_early_test_mode ? 'AÇIK (Test)' : 'KAPALI (Canlı)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={togglingEarlyMode}
                    onClick={() => void handleQuickToggleEarlyTestMode()}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {togglingEarlyMode ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : activeExam.allow_early_test_mode ? (
                      <Lock className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5 text-amber-700" />
                    )}
                    <span>
                      {activeExam.allow_early_test_mode
                        ? 'Canlı Moda Geç (Saat Kilidini Aç)'
                        : 'Erken Test Modunu Aç'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Core Exam Fields */}
            <div className="space-y-3 text-xs pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">Sınav Bilgileri</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {activeExam && (
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteConfirmAction({
                          kind: 'exam',
                          examId: activeExam.id,
                          title: activeExam.title,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 font-bold text-rose-700 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Denemeyi Sil</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCloneExam()}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Kopyala
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveExam(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Yeni Sınav</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="font-bold text-slate-700 block mb-1">Sınav Başlığı</label>
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Uygulama Kanalı</label>
                  <select
                    value={examDeliveryMode}
                    onChange={(e) => setExamDeliveryMode(e.target.value as ExamDeliveryMode)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="MIXED">Karma (Online + Optik OMR)</option>
                    <option value="ONLINE">Sadece Online</option>
                    <option value="OMR">Sadece Optik (OMR)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">WhatsApp Destek No</label>
                  <input
                    type="text"
                    value={examWhatsapp}
                    onChange={(e) => setExamWhatsapp(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedSettings((v) => !v)}
                className="text-xs font-bold text-teal-700 hover:underline"
              >
                {showAdvancedSettings
                  ? 'Gelişmiş Ayarları Gizle (Açıklama, Slug, Burs Eşikleri)'
                  : 'Gelişmiş Ayarlar (Açıklama, Slug, Burs Eşikleri)'}
              </button>

              {showAdvancedSettings && (
                <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Slug</label>
                    <input
                      type="text"
                      value={examSlug}
                      onChange={(e) => setExamSlug(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Açıklama</label>
                    <textarea
                      rows={2}
                      value={examDesc}
                      onChange={(e) => setExamDesc(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">Burs Net Eşikleri</span>
                      <button
                        type="button"
                        onClick={() =>
                          setExamTiers((prev) => [
                            ...prev,
                            { track: 'YKS_TYT', min_net: 20, label: '%20 Teşvik Bursu Adayı' },
                          ])
                        }
                        className="font-bold text-teal-700 hover:underline"
                      >
                        + Kural Ekle
                      </button>
                    </div>
                    {examTiers.map((tier, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <select
                          value={tier.track}
                          onChange={(e) =>
                            setExamTiers((prev) =>
                              prev.map((t, i) =>
                                i === idx ? { ...t, track: e.target.value as DenemeExamTrack } : t
                              )
                            )
                          }
                          className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="LGS">LGS</option>
                          <option value="YKS_TYT">YKS_TYT</option>
                          <option value="KPSS">KPSS</option>
                        </select>
                        <input
                          type="number"
                          step="0.5"
                          value={tier.min_net}
                          onChange={(e) =>
                            setExamTiers((prev) =>
                              prev.map((t, i) =>
                                i === idx ? { ...t, min_net: Number(e.target.value) } : t
                              )
                            )
                          }
                          className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                        />
                        <input
                          type="text"
                          value={tier.label}
                          onChange={(e) =>
                            setExamTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, label: e.target.value } : t))
                            )
                          }
                          className="col-span-6 px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setExamTiers((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-1 text-rose-500 hover:text-rose-700 flex justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={savingExam}
                onClick={() => void handleSaveExam(false)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
              >
                {savingExam ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Sınav Ayarlarını Kaydet</span>
              </button>
            </div>
          </div>

          {/* Right: Session Schedule & Atomic Seat Quotas */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">Tarih & Seans Kontenjanları</h3>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-1">Tarih</label>
                <input
                  type="date"
                  value={newSessDate}
                  onChange={(e) => setNewSessDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Saat</label>
                <input
                  type="time"
                  value={newSessTime}
                  onChange={(e) => setNewSessTime(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Kontenjan</label>
                <input
                  type="number"
                  min={1}
                  value={newSessCap}
                  onChange={(e) => setNewSessCap(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleAddSession()}
              className="w-full py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Yeni Seans Ekle</span>
            </button>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              {(activeExam?.sessions || []).map((s) => {
                const pct = Math.min(
                  100,
                  Math.round((s.reserved_count / Math.max(1, s.total_capacity)) * 100)
                );
                return (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">
                          {s.session_date} · {s.session_time}
                        </div>
                        <div className="text-slate-500">
                          {s.reserved_count}/{s.total_capacity} ({s.remaining_seats} kalan) ·{' '}
                          {s.registration_open ? 'Kayıt Açık' : 'Kapalı'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await saveAdminExamSession({
                              id: s.id,
                              exam_id: s.exam_id,
                              session_date: s.session_date,
                              session_time: s.session_time,
                              total_capacity: s.total_capacity,
                              registration_open: !s.registration_open,
                              available_tracks: s.available_tracks,
                            });
                            await refreshData();
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-semibold"
                        >
                          {s.registration_open ? 'Kapat' : 'Aç'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteAdminExamSession(s.id);
                            await refreshData();
                          }}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          title="Seansı pasife al"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 90 ? 'bg-rose-500' : 'bg-teal-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {(activeExam?.sessions || []).length === 0 && (
                <p className="text-xs text-slate-500 text-center py-4">
                  Henüz seans eklenmemiş.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: SORULAR & KİTAPÇIK                                         */}
      {/* ================================================================= */}
      {activeTab === 'questions' && (
        <div className="space-y-4">
          {/* Single Clean Toolbar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            {/* Left: Track Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-500">Alan:</span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 font-bold">
                {(
                  [
                    { id: 'LGS', label: 'LGS' },
                    { id: 'YKS_TYT', label: 'YKS-TYT' },
                    { id: 'KPSS', label: 'KPSS' },
                  ] as const
                ).map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setQTrackFilter(tr.id)}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      qTrackFilter === tr.id
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>

              {activeExam && versions.filter((v) => v.exam_id === activeExam.id).length > 0 && (
                <div className="flex items-center gap-1.5 ml-1">
                  <select
                    value={selectedVersionId}
                    onChange={(e) => setSelectedVersionId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold max-w-[190px]"
                  >
                    {versions
                      .filter((v) => v.exam_id === activeExam.id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.version_number} ({v.version_status})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!selectedVersionId) return;
                      const res = await adminPublishQuestionVersion(
                        activeExam.id,
                        selectedVersionId
                      );
                      setFeedback({
                        type: res.ok ? 'ok' : 'err',
                        text: res.ok
                          ? 'Seçili soru sürümü yayına alındı.'
                          : res.error || 'Sürüm yayımlanamadı.',
                      });
                      await refreshData();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 font-bold"
                  >
                    Yayımla
                  </button>
                </div>
              )}
            </div>

            {/* Right: 3 Primary Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={toolbarFileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.json,application/pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) {
                    setPendingUploadFiles(files);
                    setShowImporter(true);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (!showImporter) {
                    setShowImporter(true);
                  } else {
                    toolbarFileInputRef.current?.click();
                  }
                }}
                className={`px-3.5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 transition ${
                  showImporter
                    ? 'bg-emerald-700 text-white'
                    : 'bg-teal-700 hover:bg-teal-800 text-white'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Dosya Yükle (PDF/Word/Görsel/JSON)</span>
              </button>

              <button
                type="button"
                onClick={openNewQuestionModal}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Tek Soru Ekle</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  disabled={exportingBookletPdf || filteredQuestions.length === 0}
                  onClick={() => setShowPdfMenu((v) => !v)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {exportingBookletPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Printer className="w-3.5 h-3.5" />
                  )}
                  <span>Mahfaza PDF İndir</span>
                </button>
                {showPdfMenu && (
                  <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-30">
                    <button
                      type="button"
                      onClick={() => void handleDownloadMahfazaPdf('student')}
                      className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-bold text-slate-800 flex items-center gap-2"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-teal-700" />
                      <span>Öğrenci Kitapçığı ({filteredQuestions.length} Soru)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadMahfazaPdf('admin')}
                      className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-bold text-slate-800 flex items-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Yönetici Cevap Anahtarı Föyü</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!selectedVersionId || trackVersionQuestionCount === 0}
                onClick={() => {
                  if (!selectedVersionId || trackVersionQuestionCount === 0) return;
                  setDeleteConfirmAction({
                    kind: 'track_questions',
                    versionId: selectedVersionId,
                    track: qTrackFilter,
                    count: trackVersionQuestionCount,
                    versionLabel: activeVersionLabel,
                    isPublished: isActiveVersionPublished,
                  });
                }}
                className="px-3.5 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed"
                title={`Yalnızca ${formatExamTrackLabel(qTrackFilter)} alanındaki (${activeVersionLabel}) tüm soruları temizler`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Alanı Temizle (Tümünü Sil)</span>
              </button>
            </div>
          </div>

          {/* Lazy-Loaded Smart Importer (only mounts when user clicks Dosya Yükle) */}
          {showImporter && (
            <Suspense
              fallback={
                <div className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center justify-center gap-2 text-xs text-slate-600 font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                  <span>Kitapçık içe aktarıcı hazırlanıyor...</span>
                </div>
              }
            >
              <SmartBookletImporterPanel
                activeExam={activeExam}
                targetTrack={qTrackFilter}
                initialFiles={pendingUploadFiles}
                onInitialFilesConsumed={() => setPendingUploadFiles(null)}
                onClose={() => setShowImporter(false)}
                onPublished={async (msg) => {
                  setFeedback({ type: 'ok', text: msg });
                  setShowImporter(false);
                  await refreshData();
                }}
                onError={(msg) => setFeedback({ type: 'err', text: msg })}
              />
            </Suspense>
          )}

          {/* Clean Paginated Existing Questions List (20 per page) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-extrabold text-slate-900">
                Mevcut Sorular — {formatExamTrackLabel(qTrackFilter)} ({filteredQuestions.length}{' '}
                soru)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                    placeholder="Soru, ders veya konu ara..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 w-56"
                  />
                </div>
              </div>
            </div>

            {/* Bulk Selection & Action Bar */}
            {filteredQuestions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none font-bold text-slate-700">
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={handleToggleSelectAllFiltered}
                    className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer"
                  />
                  <span>Tümünü Seç</span>
                  <span className="font-semibold text-slate-500">
                    ({filteredQuestions.length} soru)
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  {selectedFilteredIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedQuestionIds([])}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold"
                    >
                      Seçimi Temizle
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selectedFilteredIds.length === 0 || !selectedVersionId}
                    onClick={() => {
                      if (selectedFilteredIds.length === 0 || !selectedVersionId) return;
                      setDeleteConfirmAction({
                        kind: 'bulk_questions',
                        versionId: selectedVersionId,
                        track: qTrackFilter,
                        questionIds: selectedFilteredIds,
                        versionLabel: activeVersionLabel,
                        isPublished: isActiveVersionPublished,
                      });
                    }}
                    className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 transition ${
                      selectedFilteredIds.length > 0
                        ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Seçilenleri Sil ({selectedFilteredIds.length})</span>
                  </button>
                </div>
              </div>
            )}

            {paginatedQuestions.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Bu alan ve sürümde henüz soru yok. Üstteki{' '}
                <strong>Dosya Yükle</strong> veya <strong>+ Tek Soru Ekle</strong> butonunu
                kullanabilirsiniz.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
                {paginatedQuestions.map((q) => {
                  const isSelected = selectedQuestionIdSet.has(q.id);
                  return (
                    <div
                      key={q.id}
                      className={`p-3 flex items-center justify-between gap-3 text-xs transition ${
                        isSelected ? 'bg-rose-50/50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleQuestionSelection(q.id)}
                          aria-label={`Soru #${q.question_order} seç`}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[11px]">
                              #{q.question_order}
                            </span>
                            <span className="font-bold text-teal-800">{q.subject}</span>
                            {q.topic && <span className="text-slate-400">· {q.topic}</span>}
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-black text-[11px]">
                              Cevap: {q.correct_option}
                            </span>
                            {q.asset_metadata?.image_path && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-semibold text-[10px] inline-flex items-center gap-1">
                                <ImageIcon className="w-3 h-3" />
                                Görselli
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600 truncate mt-1">
                            {q.question_text || '(Görsel tabanlı soru)'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openEditQuestionModal(q)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Düzenle</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await deleteAdminQuestion(
                              q.id,
                              selectedVersionId
                                ? { versionId: selectedVersionId, examTrack: qTrackFilter }
                                : undefined
                            );
                            if (res.ok) {
                              setSelectedQuestionIds((prev) => prev.filter((id) => id !== q.id));
                            }
                            setFeedback({
                              type: res.ok ? 'ok' : 'err',
                              text: res.ok
                                ? `Soru #${q.question_order} silindi ve kalan sorular yeniden sıralandı.`
                                : res.error || 'Soru silinemedi.',
                            });
                            await refreshData();
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                          title="Soruyu sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 20-Item Pagination Bar */}
            {filteredQuestions.length > PAGE_SIZE && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500 font-semibold">
                  Sayfa {qPage} / {totalQPages} · Toplam {filteredQuestions.length} soru
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={qPage <= 1}
                    onClick={() => setQPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Önceki</span>
                  </button>
                  <button
                    type="button"
                    disabled={qPage >= totalQPages}
                    onClick={() => setQPage((p) => Math.min(totalQPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <span>Sonraki</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: BAŞVURULAR & SONUÇLAR (+ Optional OMR Drawer)              */}
      {/* ================================================================= */}
      {activeTab === 'candidates' && (
        <div className="space-y-4">
          {/* Compact Quota & Summary Strip + Top-Right OMR Drawer Button */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Kontenjan</div>
              <div className="text-lg font-black text-slate-900 mt-0.5">
                {candidateStats.reservedSeats} / {candidateStats.totalSeats || 0}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Canlı Başvuru</div>
              <div className="text-lg font-black text-teal-700 mt-0.5">
                {candidateStats.live}
                <span className="text-[11px] font-semibold text-slate-400 ml-1">
                  (+{candidateStats.test} test)
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Tamamlanan</div>
              <div className="text-lg font-black text-emerald-700 mt-0.5">
                {candidateStats.completed}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Ortalama Net</div>
              <div className="text-lg font-black text-slate-900 mt-0.5">
                {candidateStats.avgNet.toFixed(2)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowOmrDrawer(true)}
              className="col-span-2 lg:col-span-1 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl p-3.5 text-left flex items-center justify-between gap-2 transition"
            >
              <div>
                <div className="text-[10px] font-bold uppercase text-emerald-300">İsteğe Bağlı</div>
                <div className="text-xs font-black mt-0.5 flex items-center gap-1.5">
                  <ScanLine className="w-4 h-4 text-emerald-400" />
                  <span>Optik Okuyucu (OMR)</span>
                </div>
              </div>
              {candidateStats.omrPending > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black">
                  {candidateStats.omrPending}
                </span>
              )}
            </button>
          </div>

          {/* Candidate Filters + Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={candSearch}
                    onChange={(e) => setCandSearch(e.target.value)}
                    placeholder="Ad, sınav kodu, tel, şehir..."
                    className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-52"
                  />
                </div>
                <select
                  value={candTrackFilter}
                  onChange={(e) => setCandTrackFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="ALL">Tüm Alanlar</option>
                  <option value="LGS">LGS</option>
                  <option value="YKS_TYT">YKS-TYT</option>
                  <option value="KPSS">KPSS</option>
                </select>
                <select
                  value={candSourceFilter}
                  onChange={(e) => setCandSourceFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="ALL">Tüm Kanallar</option>
                  <option value="ONLINE">Online</option>
                  <option value="OMR">Optik (OMR)</option>
                </select>
                <div className="inline-flex rounded-xl border border-slate-300 bg-slate-50 p-0.5 text-xs font-bold">
                  {(
                    [
                      { id: 'ALL', label: `Tümü (${candidateStats.all})` },
                      { id: 'LIVE', label: `Canlı (${candidateStats.live})` },
                      { id: 'TEST', label: `Test (${candidateStats.test})` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCandRecordScope(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg transition ${
                        candRecordScope === opt.id
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(batchPdfProgress)}
                  onClick={() => void handleDownloadBatch360Pdf()}
                  className="px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {batchPdfProgress
                      ? `PDF (${batchPdfProgress.done}/${batchPdfProgress.total})`
                      : 'Toplu 360° PDF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadCandidatesCsv(filteredCandidates)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {generatedPinInfo && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <strong>{generatedPinInfo.name}</strong> ({generatedPinInfo.examCode}) için yeni 6
                  haneli PIN:{' '}
                  <span className="font-mono font-black text-base text-slate-900 ml-1">
                    {generatedPinInfo.pin}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard.writeText(
                        `Sınav Kodu: ${generatedPinInfo.examCode} | Erişim PIN: ${generatedPinInfo.pin}`
                      )
                    }
                    className="px-3 py-1 rounded-lg bg-white border border-amber-300 font-bold inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Kopyala</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGeneratedPinInfo(null)}
                    className="underline font-bold"
                  >
                    Kapat
                  </button>
                </div>
              </div>
            )}

            {/* Paginated Candidates Table (20 rows/page) */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-2.5 pr-3">Aday & Kod</th>
                    <th className="py-2.5 pr-3">Öğrenci & Veli (Anne/Baba) Tel</th>
                    <th className="py-2.5 pr-3">Alan / Seans</th>
                    <th className="py-2.5 pr-3">Durum</th>
                    <th className="py-2.5 pr-3">Net & D/Y/B</th>
                    <th className="py-2.5 pr-3">Burs Onayı</th>
                    <th className="py-2.5 text-right">İşlemler & WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedCandidates.map((c) => {
                    const studentWaHref = c.phone_normalized
                      ? buildCandidateWhatsAppHref({
                          targetPhone: c.phone_normalized,
                          recipientRole: 'student',
                          fullName: c.full_name,
                          examTrack: c.exam_track,
                          examCode: c.exam_code,
                          sessionDate: c.session_date,
                          sessionTime: c.session_time,
                          totalNet: c.total_net,
                          scholarshipTier: c.scholarship_candidate_tier,
                        })
                      : null;
                    const parentWaHref = c.parent_phone
                      ? buildCandidateWhatsAppHref({
                          targetPhone: c.parent_phone,
                          recipientRole: 'parent',
                          fullName: c.full_name,
                          examTrack: c.exam_track,
                          examCode: c.exam_code,
                          sessionDate: c.session_date,
                          sessionTime: c.session_time,
                          totalNet: c.total_net,
                          scholarshipTier: c.scholarship_candidate_tier,
                        })
                      : null;

                    return (
                      <tr key={c.registration_id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-slate-900">
                            {c.full_name}
                            {c.is_test && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                                TEST
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-teal-700">{c.exam_code}</div>
                          <div className="text-[11px] text-slate-500">
                            {c.grade_level} · {c.city}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="space-y-1 text-[11px]">
                            <div className="flex items-center gap-1.5 text-slate-800">
                              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="text-slate-500">Öğrenci:</span>
                              <span className="font-mono font-bold text-slate-900">
                                {c.phone_normalized || '—'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-teal-900">
                              <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span className="font-semibold text-emerald-800">Veli:</span>
                              <span className="font-mono font-bold">{c.parent_phone || '—'}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-800">
                            {formatExamTrackLabel(c.exam_track)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.session_date} · {c.session_time}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold">
                            {c.attempt_source || c.exam_delivery_mode}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.attempt_status || 'Başlamadı'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          {c.total_net !== null ? (
                            <div>
                              <div className="font-black text-teal-800">
                                {c.total_net.toFixed(2)} Net
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {c.correct_count}D / {c.incorrect_count}Y / {c.blank_count}B
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          {c.result_id ? (
                            <select
                              value={c.administrative_status || 'PENDING_REVIEW'}
                              onChange={async (e) => {
                                const next = e.target.value as AdministrativeScholarshipStatus;
                                const res = await adminUpdateScholarshipStatus(c.result_id!, next);
                                if (res.ok) await refreshData();
                                else
                                  setFeedback({
                                    type: 'err',
                                    text: res.error || 'Güncellenemedi.',
                                  });
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                            >
                              {ADMIN_SCHOLARSHIP_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {ADMIN_SCHOLARSHIP_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Bekleniyor</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {parentWaHref && (
                              <a
                                href={parentWaHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Veli WhatsApp: ${c.parent_phone}`}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>Veli WA</span>
                              </a>
                            )}
                            {studentWaHref && (
                              <a
                                href={studentWaHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Öğrenci WhatsApp: ${c.phone_normalized}`}
                                className="px-2 py-1 rounded-lg bg-teal-50 border border-teal-200 hover:bg-teal-100 text-teal-800 font-bold text-[11px] inline-flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>Öğrenci</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await adminRegenerateCandidatePin(c.registration_id);
                                if (res.ok && res.new_pin) {
                                  setGeneratedPinInfo({
                                    name: c.full_name,
                                    examCode: res.exam_code || c.exam_code,
                                    pin: res.new_pin,
                                  });
                                } else {
                                  setFeedback({
                                    type: 'err',
                                    text: res.error || 'PIN üretilemedi.',
                                  });
                                }
                              }}
                              title="Yeni PIN Üret"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(c);
                                setResetReason('');
                              }}
                              title="Sınav Hakkını Sıfırla"
                              className="p-1.5 rounded-lg border border-amber-200 hover:bg-amber-50 text-amber-800"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            {c.result_payload && (
                              <button
                                type="button"
                                onClick={() => void handleDownloadSingle360Pdf(c)}
                                title="360° PDF İndir"
                                className="p-1.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {paginatedCandidates.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        Kriterlere uygun aday kaydı bulunamadı.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* 20-Item Candidate Pagination */}
            {filteredCandidates.length > PAGE_SIZE && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500 font-semibold">
                  Sayfa {candPage} / {totalCandPages} · Toplam {filteredCandidates.length} aday
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={candPage <= 1}
                    onClick={() => setCandPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Önceki</span>
                  </button>
                  <button
                    type="button"
                    disabled={candPage >= totalCandPages}
                    onClick={() => setCandPage((p) => Math.min(totalCandPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <span>Sonraki</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lazy-Loaded Optional OMR Slide-Over Drawer */}
      {showOmrDrawer && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center">
              <div className="bg-white rounded-2xl px-5 py-4 text-xs font-bold text-slate-700 flex items-center gap-2 shadow-xl">
                <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                <span>Optik Okuyucu (OMR) yükleniyor...</span>
              </div>
            </div>
          }
        >
          <AdminOmrDrawer
            activeExam={activeExam}
            candidates={candidates}
            omrSheets={omrSheets}
            onOmrSheetsChange={setOmrSheets}
            onFeedback={setFeedback}
            onRefresh={refreshData}
            onClose={() => setShowOmrDrawer(false)}
          />
        </Suspense>
      )}

      {/* Clean Single Question Add/Edit Modal */}
      {showSingleEditor && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                {editingQId
                  ? `Soru #${qOrder} Düzenle (${qTrackFilter})`
                  : `Yeni Soru Ekle (${qTrackFilter})`}
              </h3>
              <button
                type="button"
                onClick={() => setShowSingleEditor(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Soru No</label>
                  <input
                    type="number"
                    min={1}
                    value={qOrder}
                    onChange={(e) => setQOrder(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Branş</label>
                  <input
                    type="text"
                    value={qSubject}
                    onChange={(e) => setQSubject(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Konu</label>
                  <input
                    type="text"
                    value={qTopic}
                    onChange={(e) => setQTopic(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Doğru Şık</label>
                  <select
                    value={qCorrectOpt}
                    onChange={(e) =>
                      setQCorrectOpt(e.target.value as 'A' | 'B' | 'C' | 'D' | 'E')
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-emerald-400 bg-emerald-50 font-bold"
                  >
                    {qOptions.map((o) => (
                      <option key={o.option_label} value={o.option_label}>
                        {o.option_label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-teal-700" />
                  <span>{qImagePath ? 'Görsel eklendi' : 'Soru Görseli / Şekil (Opsiyonel)'}</span>
                </span>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1 rounded-lg bg-white border border-slate-300 font-bold cursor-pointer hover:bg-slate-100">
                    {uploadingAsset ? 'Yükleniyor...' : 'Görsel Seç'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadQuestionImage(f);
                      }}
                    />
                  </label>
                  {qImagePath && (
                    <button
                      type="button"
                      onClick={() => {
                        setQImagePath(null);
                        setQImagePreviewUrl(null);
                      }}
                      className="text-rose-600 font-bold"
                    >
                      Kaldır
                    </button>
                  )}
                </div>
              </div>

              {qImagePreviewUrl && (
                <img
                  src={qImagePreviewUrl}
                  alt="Soru görseli"
                  className="max-h-36 rounded-lg border border-slate-200 bg-white p-1"
                />
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Soru Metni</label>
                <textarea
                  rows={3}
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-slate-700">Seçenekler ({qOptions.length} şık)</div>
                {qOptions.map((o) => (
                  <div key={o.option_label} className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-slate-900 text-white font-bold flex items-center justify-center shrink-0">
                      {o.option_label}
                    </span>
                    <input
                      type="text"
                      value={o.option_text}
                      onChange={(e) =>
                        setQOptions((prev) =>
                          prev.map((item) =>
                            item.option_label === o.option_label
                              ? { ...item, option_text: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={`${o.option_label} şıkkı...`}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Çözüm Notu (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowSingleEditor(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => void handleSaveQuestion()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Soruyu Kaydet</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Reason Modal for Candidate Attempt Reset */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900">
              Sınav Hakkını Sıfırla: {resetTarget.full_name}
            </h3>
            <p className="text-xs text-slate-600">
              Bu işlem adayın mevcut oturumunu ve varsa sonucunu temizleyerek yeniden sınava
              girmesine izin verir.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sıfırlama Sebebi (Zorunlu) *
              </label>
              <input
                type="text"
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="Örn: Elektrik kesintisi nedeniyle yeniden sınav hakkı"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={resetReason.trim().length < 3}
                onClick={async () => {
                  const res = await adminResetCandidateAttempt(
                    resetTarget.registration_id,
                    resetReason
                  );
                  setResetTarget(null);
                  setFeedback({
                    type: res.ok ? 'ok' : 'err',
                    text: res.ok
                      ? 'Adayın sınav hakkı sıfırlandı.'
                      : res.error || 'Sıfırlama başarısız.',
                  });
                  await refreshData();
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Onayla & Sıfırla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Deleting an Exam, Bulk Questions, or Clearing Track Questions */}
      {deleteConfirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-slate-900">
                  {deleteConfirmAction.kind === 'exam'
                    ? 'Deneme Sınavını Sil'
                    : deleteConfirmAction.kind === 'bulk_questions'
                      ? `Seçili ${deleteConfirmAction.questionIds.length} Soruyu Sil`
                      : 'Alanı Temizle (Tümünü Sil)'}
                </h3>

                {deleteConfirmAction.kind !== 'exam' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                      Alan: {formatExamTrackLabel(deleteConfirmAction.track)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded ${
                        deleteConfirmAction.isPublished
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-teal-50 text-teal-800'
                      }`}
                    >
                      Sürüm: {deleteConfirmAction.versionLabel}
                    </span>
                  </div>
                )}

                <p className="text-xs text-slate-600 leading-relaxed">
                  {deleteConfirmAction.kind === 'exam' ? (
                    <>
                      <strong>&ldquo;{deleteConfirmAction.title}&rdquo;</strong> deneme sınavı ve
                      ona bağlı tüm seans, soru, cevap anahtarı, başvuru ve sonuç kayıtları kalıcı
                      olarak silinecektir. Bu işlem geri alınamaz.
                    </>
                  ) : deleteConfirmAction.kind === 'bulk_questions' ? (
                    <>
                      <strong>{formatExamTrackLabel(deleteConfirmAction.track)}</strong> alanındaki
                      seçili <strong>{deleteConfirmAction.questionIds.length} soru</strong>, şıkları
                      ve cevap anahtarları kalıcı olarak silinecektir. Kalan sorular 1&apos;den
                      başlayarak otomatik yeniden numaralandırılır.
                    </>
                  ) : (
                    <>
                      <strong>{formatExamTrackLabel(deleteConfirmAction.track)}</strong> alanına ait
                      aktif sürümdeki tüm <strong>{deleteConfirmAction.count} soru</strong>, şıkları
                      ve cevap anahtarı kalıcı olarak temizlenecektir. Diğer sınav alanlarının
                      sorularına dokunulmaz.
                    </>
                  )}
                </p>
              </div>
            </div>

            {deleteConfirmAction.kind !== 'exam' && deleteConfirmAction.isPublished && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Dikkat — Yayındaki Sürüm (PUBLISHED):</strong> Seçili sürüm şu anda
                  öğrencilere açık durumdadır. Bu silme işlemi canlı sınav kitapçığını doğrudan
                  etkiler ve geri alınamaz.
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={executingDelete}
                onClick={() => setDeleteConfirmAction(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={executingDelete}
                onClick={() => void handleConfirmDeleteAction()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {executingDelete ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {deleteConfirmAction.kind === 'exam'
                    ? 'Evet, Denemeyi Sil'
                    : deleteConfirmAction.kind === 'bulk_questions'
                      ? `Evet, ${deleteConfirmAction.questionIds.length} Soruyu Sil`
                      : `Evet, ${deleteConfirmAction.count} Soruyu Temizle`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
