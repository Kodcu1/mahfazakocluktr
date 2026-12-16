import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  ADMIN_SCHOLARSHIP_STATUS_LABELS,
  AdminCandidateRow,
  AdministrativeScholarshipStatus,
  AdminQuestionItem,
  buildExamJsonImportTemplate,
  buildExamWhatsAppEvaluationHref,
  DEFAULT_EXAM_TRACK_CONFIGS,
  DEFAULT_SCHOLARSHIP_TIERS,
  DenemeExamTrack,
  EXAM_PUBLICATION_STATUS_LABELS,
  ExamDeliveryMode,
  ExamJsonImportValidationReport,
  ExamPublicationStatus,
  formatExamTrackLabel,
  OmrScannedSheetRecord,
  ScholarshipExamRecord,
  ScholarshipTierRule,
  validateExamJsonImport,
} from '../../config/denemeSinaviConfig';
import {
  adminPublishQuestionVersion,
  adminRegenerateCandidatePin,
  adminResetCandidateAttempt,
  adminScoreOmrSheet,
  adminUpdateScholarshipStatus,
  cloneAdminExam,
  computeFileSha256Hex,
  decodeUploadedScanToImageData,
  deleteAdminExamSession,
  deleteAdminQuestion,
  downloadCandidatesCsv,
  ExamAuditLogRecord,
  importExamQuestionsBulkAtomic,
  loadAdminExamDashboardData,
  persistOmrScannedSheet,
  QuestionVersionRecord,
  recordOmrManualCorrection,
  resolveExamAssetSignedUrl,
  runOmrWorkerAnalysis,
  saveAdminExamConfig,
  saveAdminExamSession,
  saveSingleAdminQuestion,
  updateExamPublicationStatus,
  uploadExamAssetFile,
} from '../../services/denemeSinaviService';
import {
  downloadBatchDeneme360PdfReports,
  downloadDeneme360PdfReport,
} from '../../services/examPdfReportService';
import { downloadCalibratedOmrSheetPdf } from '../../services/omrSheetPdfService';

type AdminDenemeSubTab = 'overview' | 'builder' | 'questions' | 'candidates' | 'omr';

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
  const [subTab, setSubTab] = useState<AdminDenemeSubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [exams, setExams] = useState<ScholarshipExamRecord[]>([]);
  const [versions, setVersions] = useState<QuestionVersionRecord[]>([]);
  const [questions, setQuestions] = useState<AdminQuestionItem[]>([]);
  const [candidates, setCandidates] = useState<AdminCandidateRow[]>([]);
  const [omrSheets, setOmrSheets] = useState<OmrScannedSheetRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<ExamAuditLogRecord[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  // Builder form state
  const [examTitle, setExamTitle] = useState('');
  const [examSlug, setExamSlug] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examDeliveryMode, setExamDeliveryMode] = useState<ExamDeliveryMode>('MIXED');
  const [examEarlyTestMode, setExamEarlyTestMode] = useState(true);
  const [examWhatsapp, setExamWhatsapp] = useState('905539879931');
  const [examTiers, setExamTiers] = useState<ScholarshipTierRule[]>(DEFAULT_SCHOLARSHIP_TIERS);
  const [savingExam, setSavingExam] = useState(false);

  // New session form
  const [newSessDate, setNewSessDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [newSessTime, setNewSessTime] = useState('10:00');
  const [newSessCap, setNewSessCap] = useState(100);

  // Question studio state
  const [qStudioMode, setQStudioMode] = useState<'editor' | 'json'>('editor');
  const [qTrackFilter, setQTrackFilter] = useState<DenemeExamTrack>('LGS');
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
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
  const [qPreviewMobile, setQPreviewMobile] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // JSON bulk importer state
  const [jsonRawInput, setJsonRawInput] = useState('');
  const [requireFull110, setRequireFull110] = useState(false);
  const [jsonVersionNote, setJsonVersionNote] = useState('Toplu JSON Soru Paketi');
  const [jsonPublishNow, setJsonPublishNow] = useState(true);
  const [jsonValidation, setJsonValidation] = useState<ExamJsonImportValidationReport | null>(null);
  const [importingJson, setImportingJson] = useState(false);

  // Candidates CRM state
  const [candSearch, setCandSearch] = useState('');
  const [candTrackFilter, setCandTrackFilter] = useState<string>('ALL');
  const [candSourceFilter, setCandSourceFilter] = useState<string>('ALL');
  const [showTestRecords, setShowTestRecords] = useState(false);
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

  // OMR Designer & Reader state
  const [omrDesignTrack, setOmrDesignTrack] = useState<DenemeExamTrack>('YKS_TYT');
  const [omrDesignCandidateId, setOmrDesignCandidateId] = useState<string>('');
  const [omrScanTrack, setOmrScanTrack] = useState<DenemeExamTrack>('YKS_TYT');
  const [omrProcessing, setOmrProcessing] = useState<{ current: number; total: number; file: string } | null>(
    null
  );
  const [activeOmrSheetId, setActiveOmrSheetId] = useState<string | null>(null);
  const [activeOmrPreviewUrl, setActiveOmrPreviewUrl] = useState<string | null>(null);
  const [omrMatchRegId, setOmrMatchRegId] = useState<string>('');
  const [scoringOmr, setScoringOmr] = useState(false);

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
      setAuditLogs(res.auditLogs);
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

  // Sync builder fields when activeExam changes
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

  // Keep options count synced with selected track in editor (4 for LGS, 5 for YKS_TYT/KPSS)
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

  // Live Overview Stats (excluding is_test from live KPIs)
  const liveOverviewStats = useMemo(() => {
    const realCandidates = candidates.filter(
      (c) => (!activeExam || c.exam_id === activeExam.id) && !c.is_test
    );
    const completed = realCandidates.filter((c) => c.result_id !== null);
    const activeAttempts = realCandidates.filter((c) => c.attempt_status === 'IN_PROGRESS').length;
    const avgNet =
      completed.length > 0
        ? completed.reduce((acc, c) => acc + Number(c.total_net || 0), 0) / completed.length
        : 0;
    const byTrack: Record<DenemeExamTrack, number> = { LGS: 0, YKS_TYT: 0, KPSS: 0 };
    realCandidates.forEach((c) => {
      byTrack[c.exam_track] = (byTrack[c.exam_track] || 0) + 1;
    });
    const omrPending = omrSheets.filter((s) => s.status === 'NEEDS_REVIEW').length;
    return {
      totalApplicants: realCandidates.length,
      completedCount: completed.length,
      activeAttempts,
      avgNet,
      byTrack,
      omrPending,
      testCount: candidates.filter((c) => c.is_test).length,
    };
  }, [activeExam, candidates, omrSheets]);

  const filteredQuestions = useMemo(
    () =>
      questions.filter(
        (q) =>
          (!selectedVersionId || q.question_version_id === selectedVersionId) &&
          q.exam_track === qTrackFilter
      ),
    [questions, selectedVersionId, qTrackFilter]
  );

  const filteredCandidates = useMemo(() => {
    const q = candSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (activeExam && c.exam_id !== activeExam.id) return false;
      if (!showTestRecords && c.is_test) return false;
      if (candTrackFilter !== 'ALL' && c.exam_track !== candTrackFilter) return false;
      if (candSourceFilter !== 'ALL' && (c.attempt_source || c.exam_delivery_mode) !== candSourceFilter)
        return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.exam_code.toLowerCase().includes(q) ||
        c.phone_normalized.includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [activeExam, candSearch, candSourceFilter, candTrackFilter, candidates, showTestRecords]);

  const activeOmrSheet = useMemo(
    () => omrSheets.find((s) => s.id === activeOmrSheetId) || null,
    [omrSheets, activeOmrSheetId]
  );

  useEffect(() => {
    if (!activeOmrSheet) {
      setActiveOmrPreviewUrl(null);
      setOmrMatchRegId('');
      return;
    }
    setOmrMatchRegId(activeOmrSheet.registration_id || '');
    if (activeOmrSheet.preview_data_url) {
      setActiveOmrPreviewUrl(activeOmrSheet.preview_data_url);
    } else if (activeOmrSheet.storage_path) {
      void resolveExamAssetSignedUrl(activeOmrSheet.storage_path).then((url) =>
        setActiveOmrPreviewUrl(url)
      );
    } else {
      setActiveOmrPreviewUrl(null);
    }
  }, [activeOmrSheet]);

  // Handlers — Builder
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
    setFeedback({ type: 'ok', text: createNew ? 'Yeni deneme sınavı oluşturuldu.' : 'Sınav ayarları kaydedildi.' });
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

  // Handlers — Question Studio & JSON Bulk Import
  const handleLoadQuestionToEditor = async (q: AdminQuestionItem) => {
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

  const handleResetQuestionEditor = () => {
    setEditingQId(null);
    setQOrder(filteredQuestions.length + 1);
    setQText('');
    setQTopic('');
    setQOutcome('');
    setQImagePath(null);
    setQImagePreviewUrl(null);
    setQExplanation('');
    setQOptions((prev) =>
      prev.map((o) => ({ ...o, option_text: '', option_asset_path: null, preview_url: null }))
    );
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
    setFeedback({ type: 'ok', text: 'Soru görseli özel depolama alanına yüklendi.' });
  };

  const handleUploadOptionImage = async (optLabel: string, file: File) => {
    setUploadingAsset(true);
    const res = await uploadExamAssetFile(file, 'options');
    setUploadingAsset(false);
    if (!res.ok || !res.storagePath) {
      setFeedback({ type: 'err', text: res.error || 'Şık görseli yüklenemedi.' });
      return;
    }
    setQOptions((prev) =>
      prev.map((o) =>
        o.option_label === optLabel
          ? { ...o, option_asset_path: res.storagePath!, preview_url: res.signedUrl || null }
          : o
      )
    );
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
    setFeedback({ type: 'ok', text: `Soru #${qOrder} başarıyla kaydedildi.` });
    await refreshData();
  };

  const handleDownloadJsonTemplate = () => {
    const tpl = buildExamJsonImportTemplate();
    const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mahfaza_bursluluk_2027_110_soru_sablon.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleValidateJson = (rawText = jsonRawInput, full110 = requireFull110) => {
    const report = validateExamJsonImport(rawText, { requireFull110Bundle: full110 });
    setJsonValidation(report);
  };

  const handleRunAtomicJsonImport = async () => {
    if (!activeExam || !jsonValidation?.valid) return;
    setImportingJson(true);
    const res = await importExamQuestionsBulkAtomic({
      examId: activeExam.id,
      questions: jsonValidation.normalizedQuestions,
      versionNote: jsonVersionNote,
      publishImmediately: jsonPublishNow,
    });
    setImportingJson(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Toplu yükleme başarısız oldu.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `${res.importedCount} soru v${res.versionNumber} olarak atomik biçimde yüklendi${
        jsonPublishNow ? ' ve yayımlandı' : ''
      }.`,
    });
    setJsonRawInput('');
    setJsonValidation(null);
    await refreshData();
  };

  // Handlers — OMR Designer & Reader
  const handleDownloadOmrSheet = async (isBlankMaster: boolean) => {
    if (!activeExam) return;
    const cand = candidates.find((c) => c.registration_id === omrDesignCandidateId);
    const track = isBlankMaster ? omrDesignTrack : cand?.exam_track || omrDesignTrack;
    const sheetUid = isBlankMaster
      ? `OMR-MASTER-${track}-${Date.now().toString(36).toUpperCase()}`
      : `OMR-${cand?.exam_code || Date.now().toString(36).toUpperCase()}`;

    await downloadCalibratedOmrSheetPdf({
      examId: activeExam.id,
      examTitle: activeExam.title,
      examTrack: track,
      templateVersion: 1,
      sheetUid,
      candidateName: cand?.full_name,
      examCode: cand?.exam_code,
      sessionLabel: cand ? `${cand.session_date} · ${cand.session_time}` : 'Genel Oturum',
      isBlankMaster,
    });
  };

  const handleOmrBatchUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !activeExam) return;
    const fileList = Array.from(files);
    let processedOk = 0;
    let duplicates = 0;
    let errors = 0;

    for (let i = 0; i < fileList.length; i += 1) {
      const file = fileList[i];
      setOmrProcessing({ current: i + 1, total: fileList.length, file: file.name });
      try {
        const [fileHash, decoded, uploadRes] = await Promise.all([
          computeFileSha256Hex(file),
          decodeUploadedScanToImageData(file),
          uploadExamAssetFile(file, 'omr-scans'),
        ]);

        const analysis = await runOmrWorkerAnalysis(decoded.imageData, omrScanTrack);
        const qrExamCode = analysis.qrPayload?.c ? String(analysis.qrPayload.c).trim().toUpperCase() : '';
        const matchedCandidate = qrExamCode
          ? candidates.find((c) => c.exam_code.toUpperCase() === qrExamCode)
          : undefined;
        const sheetUid =
          analysis.qrPayload?.s || `SCAN-${fileHash.slice(0, 12).toUpperCase()}`;

        const saveRes = await persistOmrScannedSheet({
          examId: activeExam.id,
          registrationId: matchedCandidate?.registration_id || null,
          examTrack: analysis.detectedTrack,
          sheetUid,
          fileHash,
          fileName: file.name,
          storagePath: uploadRes.ok ? uploadRes.storagePath || null : null,
          analysis,
        });

        if (saveRes.duplicate) {
          duplicates += 1;
        } else if (saveRes.ok) {
          processedOk += 1;
          if (saveRes.sheetId) setActiveOmrSheetId(saveRes.sheetId);
        } else {
          errors += 1;
        }
      } catch {
        errors += 1;
      }
    }

    setOmrProcessing(null);
    setFeedback({
      type: errors > 0 ? 'err' : 'ok',
      text: `Optik tarama tamamlandı: ${processedOk} işlendi, ${duplicates} mükerrer atlandı, ${errors} hata.`,
    });
    await refreshData();
  };

  const handleOmrAnswerOverride = async (
    sheet: OmrScannedSheetRecord,
    questionOrder: number,
    newOption: 'A' | 'B' | 'C' | 'D' | 'E' | null
  ) => {
    const prevRow = sheet.answers.find((a) => a.question_order === questionOrder);
    const res = await recordOmrManualCorrection({
      sheetId: sheet.id,
      questionOrder,
      previousOption: prevRow?.final_option ?? null,
      newOption,
      reason: 'Süper Yönetici manuel optik doğrulama',
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Düzeltme kaydedilemedi.' });
      return;
    }
    setOmrSheets((prev) =>
      prev.map((sh) =>
        sh.id !== sheet.id
          ? sh
          : {
              ...sh,
              answers: sh.answers.map((a) =>
                a.question_order === questionOrder
                  ? { ...a, final_option: newOption, reviewed: true }
                  : a
              ),
            }
      )
    );
  };

  const handleVerifyAndScoreOmr = async () => {
    if (!activeOmrSheet) return;
    if (!omrMatchRegId) {
      setFeedback({ type: 'err', text: 'Puanlamadan önce bu optik formu bir adayla eşleştiriniz.' });
      return;
    }
    setScoringOmr(true);
    const res = await adminScoreOmrSheet({
      sheetId: activeOmrSheet.id,
      registrationId: omrMatchRegId,
      answers: activeOmrSheet.answers.map((a) => ({
        question_order: a.question_order,
        selected_option: a.final_option,
      })),
    });
    setScoringOmr(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Optik form puanlanamadı.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Optik form başarıyla puanlandı! Net: ${Number(res.total_net || 0).toFixed(2)} (${res.correct_count}D / ${res.incorrect_count}Y / ${res.blank_count}B).`,
    });
    await refreshData();
  };

  return (
    <div className="space-y-6">
      {/* Command Center Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-teal-700">
              Mahfaza Deneme Sınavı & Optik Okuyucu Ekosistemi
            </div>
            <h2 className="text-xl font-black text-slate-900">
              Deneme Sınavı Komuta Merkezi
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {exams.length > 0 && (
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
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

        {/* 5 Sub-Tabs */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {(
            [
              { id: 'overview', label: 'Genel Bakış & Canlı İzleme', icon: BarChart3 },
              { id: 'builder', label: 'Sınav Oluşturucu & Takvim', icon: Calendar },
              { id: 'questions', label: 'Soru & Görsel Stüdyosu + JSON', icon: ImageIcon },
              { id: 'candidates', label: 'Adaylar, Sonuçlar & CRM', icon: Users },
              { id: 'omr', label: 'Optik Form & OMR Okuyucu', icon: ScanLine },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
                  subTab === t.id
                    ? 'bg-teal-700 border-teal-700 text-white'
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
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 space-y-1">
            <div className="font-bold">Supabase SQL Kurulumu Gerekli</div>
            <p>
              Deneme Sınavı ve OMR tabloları henüz veritabanında bulunamadı. Proje kök dizinindeki{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
                supabase_deneme_sinavi_ecosystem_migration.sql
              </code>{' '}
              dosyasını Supabase SQL Editor üzerinden bir kez çalıştırdıktan sonra Yenile butonuna
              tıklayınız.
            </p>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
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
      {/* SUB-TAB 1: GENEL BAKIŞ & CANLI İZLEME                             */}
      {/* ================================================================= */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Canlı Başvuru</div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {liveOverviewStats.totalApplicants}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                +{liveOverviewStats.testCount} erken test hariç
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Devam Eden</div>
              <div className="text-2xl font-black text-sky-700 mt-1">
                {liveOverviewStats.activeAttempts}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Aktif online oturum</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Tamamlanan / PDF</div>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                {liveOverviewStats.completedCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">360° rapor hazır</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Ortalama Net</div>
              <div className="text-2xl font-black text-teal-700 mt-1">
                {liveOverviewStats.avgNet.toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Canlı tamamlananlar</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">OMR İnceleme</div>
              <div className="text-2xl font-black text-amber-700 mt-1">
                {liveOverviewStats.omrPending}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Manuel doğrulama bekleyen</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Per-Session Occupancy */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                Seans Bazlı Kontenjan Doluluğu
              </h3>
              {(activeExam?.sessions || []).length === 0 ? (
                <p className="text-xs text-slate-500">Seçili sınava ait aktif seans bulunmuyor.</p>
              ) : (
                <div className="space-y-3">
                  {activeExam!.sessions.map((s) => {
                    const pct = Math.min(
                      100,
                      Math.round((s.reserved_count / Math.max(1, s.total_capacity)) * 100)
                    );
                    return (
                      <div key={s.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="flex justify-between text-xs font-bold text-slate-800">
                          <span>
                            {s.session_date} · {s.session_time}
                          </span>
                          <span className="text-teal-700">
                            {s.reserved_count} / {s.total_capacity} ({s.remaining_seats} kalan)
                          </span>
                        </div>
                        <div className="mt-2 h-2 bg-slate-200 rounded-full overflow-hidden">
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
                </div>
              )}
            </div>

            {/* Track Split + Audit Trail */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-slate-900">Sınav Türü Dağılımı</h3>
              <div className="grid grid-cols-3 gap-3 text-center">
                {(['LGS', 'YKS_TYT', 'KPSS'] as DenemeExamTrack[]).map((tr) => (
                  <div key={tr} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs font-bold text-slate-500">{tr}</div>
                    <div className="text-xl font-black text-slate-900 mt-0.5">
                      {liveOverviewStats.byTrack[tr]}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-bold text-slate-700">Son Yönetici İşlem Kayıtları</div>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="text-[11px] p-2 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-slate-800 truncate">
                        {log.action} · {log.reason || log.target_type}
                      </span>
                      <span className="text-slate-400 shrink-0">
                        {new Date(log.created_at).toLocaleDateString('tr-TR')}
                      </span>
                    </div>
                  ))}
                  {auditLogs.length === 0 && (
                    <p className="text-xs text-slate-400">Henüz denetim kaydı oluşmadı.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: SINAV OLUŞTURUCU, TAKVİM & BURS KURALLARI              */}
      {/* ================================================================= */}
      {subTab === 'builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">Sınav Yapılandırması</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCloneExam()}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Kopyala
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveExam(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Sınav</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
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
                <label className="font-bold text-slate-700 block mb-1">Slug</label>
                <input
                  type="text"
                  value={examSlug}
                  onChange={(e) => setExamSlug(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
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
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1">Açıklama</label>
                <textarea
                  rows={2}
                  value={examDesc}
                  onChange={(e) => setExamDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">WhatsApp Numarası</label>
                <input
                  type="text"
                  value={examWhatsapp}
                  onChange={(e) => setExamWhatsapp(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 w-full cursor-pointer">
                  <input
                    type="checkbox"
                    checked={examEarlyTestMode}
                    onChange={(e) => setExamEarlyTestMode(e.target.checked)}
                  />
                  <span className="font-bold text-amber-900">
                    Erken Test Modu (Canlı istatistiklerden hariç tutulur)
                  </span>
                </label>
              </div>
            </div>

            {/* Publication Lifecycle Bar */}
            {activeExam && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-bold text-slate-700">Yayın Yaşam Döngüsü Durumu</div>
                <div className="flex flex-wrap gap-1.5">
                  {PUBLICATION_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void handleStatusChange(st)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                        activeExam.publication_status === st
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {EXAM_PUBLICATION_STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Scholarship Net Threshold Rules */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-slate-700">
                  Burs Ön Değerlendirme Net Eşikleri
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setExamTiers((prev) => [
                      ...prev,
                      { track: 'YKS_TYT', min_net: 20, label: '%20 Teşvik Bursu Adayı' },
                    ])
                  }
                  className="text-xs font-bold text-teal-700 hover:underline"
                >
                  + Kural Ekle
                </button>
              </div>
              <div className="space-y-2">
                {examTiers.map((tier, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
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
                      className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300"
                    />
                    <input
                      type="text"
                      value={tier.label}
                      onChange={(e) =>
                        setExamTiers((prev) =>
                          prev.map((t, i) => (i === idx ? { ...t, label: e.target.value } : t))
                        )
                      }
                      className="col-span-6 px-2 py-1.5 rounded-lg border border-slate-300"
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

            <button
              type="button"
              disabled={savingExam}
              onClick={() => void handleSaveExam(false)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              {savingExam ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Sınav Ayarlarını Kaydet</span>
            </button>
          </div>

          {/* Right: Sessions Manager */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">
              Seans Takvimi & 100 Kişilik Atomik Kontenjan
            </h3>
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
              className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Yeni Seans Ekle</span>
            </button>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              {(activeExam?.sessions || []).map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {s.session_date} · {s.session_time}
                    </div>
                    <div className="text-slate-500">
                      Doluluk: {s.reserved_count}/{s.total_capacity} ·{' '}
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
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: SORU & GÖRSEL STÜDYOSU + ATOMİK JSON TOPLU YÜKLEME     */}
      {/* ================================================================= */}
      {subTab === 'questions' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQStudioMode('editor')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  qStudioMode === 'editor'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                Soru & Görsel Stüdyosu
              </button>
              <button
                type="button"
                onClick={() => setQStudioMode('json')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 ${
                  qStudioMode === 'json'
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>JSON Toplu Yükleme (110 Soru Paketi)</span>
              </button>
            </div>

            {activeExam && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={selectedVersionId}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  {versions
                    .filter((v) => v.exam_id === activeExam.id)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.version_number} ({v.version_status}) — {v.notes}
                      </option>
                    ))}
                </select>
                {selectedVersionId && (
                  <button
                    type="button"
                    onClick={async () => {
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
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                  >
                    Sürümü Yayımla
                  </button>
                )}
              </div>
            )}
          </div>

          {qStudioMode === 'editor' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Question List */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    {(['LGS', 'YKS_TYT', 'KPSS'] as DenemeExamTrack[]).map((tr) => (
                      <button
                        key={tr}
                        type="button"
                        onClick={() => setQTrackFilter(tr)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          qTrackFilter === tr
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tr}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleResetQuestionEditor}
                    className="text-xs font-bold text-teal-700 hover:underline"
                  >
                    + Yeni Soru
                  </button>
                </div>

                <div className="max-h-[540px] overflow-y-auto space-y-1.5">
                  {filteredQuestions.map((q) => (
                    <div
                      key={q.id}
                      onClick={() => void handleLoadQuestionToEditor(q)}
                      className={`p-2.5 rounded-xl border cursor-pointer text-xs transition flex items-start justify-between gap-2 ${
                        editingQId === q.id
                          ? 'border-teal-600 bg-teal-50/60'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">
                          #{q.question_order} · {q.subject}{' '}
                          <span className="text-emerald-700 font-mono">[{q.correct_option}]</span>
                        </div>
                        <div className="text-slate-500 truncate mt-0.5">
                          {q.question_text || '(Görsel soru)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async (ev) => {
                          ev.stopPropagation();
                          await deleteAdminQuestion(q.id);
                          await refreshData();
                        }}
                        className="text-rose-500 hover:text-rose-700 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {filteredQuestions.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      Bu sürüm ve alanda henüz soru yok.
                    </p>
                  )}
                </div>
              </div>

              {/* Editor + Live Preview */}
              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {editingQId ? `Soru #${qOrder} Düzenleniyor` : 'Yeni Soru & Görsel Ekle'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setQPreviewMobile((v) => !v)}
                    className="text-xs font-semibold text-slate-600 underline"
                  >
                    Önizleme: {qPreviewMobile ? 'Mobil' : 'Masaüstü'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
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
                    <label className="font-bold text-slate-700 block mb-1">Doğru Cevap (Gizli)</label>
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

                {/* Question Image Upload */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-teal-700" />
                    <span className="font-semibold text-slate-700">
                      {qImagePath ? `Görsel yüklü: ${qImagePath}` : 'Soru Görseli / Grafik / Diyagram Yükle (JPG/PNG/WebP)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold cursor-pointer hover:bg-slate-100">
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

                <div className="text-xs">
                  <label className="font-bold text-slate-700 block mb-1">Soru Metni</label>
                  <textarea
                    rows={3}
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    placeholder="Soru kökünü buraya yazınız (görsel tabanlı sorularda opsiyoneldir)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                {/* Options */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Seçenekler ({qOptions.length} şık — metin ve/veya görsel)
                  </div>
                  {qOptions.map((o) => (
                    <div key={o.option_label} className="flex items-center gap-2 text-xs">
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
                        placeholder={`${o.option_label} seçeneği metni`}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300"
                      />
                      <label className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 font-semibold cursor-pointer hover:bg-slate-100 shrink-0">
                        {o.option_asset_path ? 'Görsel ✓' : '+ Görsel'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadOptionImage(o.option_label, f);
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>

                <div className="text-xs">
                  <label className="font-bold text-slate-700 block mb-1">
                    Çözüm Açıklaması (Yalnızca Sınav Sonrası Gösterilir)
                  </label>
                  <input
                    type="text"
                    value={qExplanation}
                    onChange={(e) => setQExplanation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                {/* Compact Live Preview */}
                <div
                  className={`p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 ${
                    qPreviewMobile ? 'max-w-sm mx-auto' : 'w-full'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-teal-700">
                    Canlı Aday Önizleme ({qTrackFilter} · {qSubject})
                  </div>
                  {qImagePreviewUrl && (
                    <img
                      src={qImagePreviewUrl}
                      alt="Önizleme"
                      className="max-h-40 rounded-lg border border-slate-200 bg-white p-1"
                    />
                  )}
                  <div className="text-xs text-slate-800 whitespace-pre-line font-medium">
                    {qText || 'Soru metni önizlemesi burada görünür.'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSaveQuestion()}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Soruyu & Cevap Anahtarını Kaydet</span>
                </button>
              </div>
            </div>
          ) : (
            /* Atomic JSON Bulk Importer */
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Atomik JSON Toplu Soru Yükleyici (mahfaza_bursluluk_2027_110_soru.json Hazır)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    LGS (30 soru / 4 şık) + YKS-TYT (40 soru / 5 şık) + KPSS (40 soru / 5 şık)
                    toplu paketlerini doğrulayıp tek seferde yeni sürüm olarak yayımlar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadJsonTemplate}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Örnek JSON Şablonu İndir</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="px-4 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>JSON Dosyası Seç (.json)</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      f.text().then((txt) => {
                        setJsonRawInput(txt);
                        handleValidateJson(txt, requireFull110);
                      });
                    }}
                  />
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={requireFull110}
                    onChange={(e) => {
                      setRequireFull110(e.target.checked);
                      if (jsonRawInput.trim()) handleValidateJson(jsonRawInput, e.target.checked);
                    }}
                  />
                  <span>Tam 110 soru paketi zorunlu (30 LGS + 40 YKS + 40 KPSS)</span>
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={jsonPublishNow}
                    onChange={(e) => setJsonPublishNow(e.target.checked)}
                  />
                  <span>Yükleme sonrası anında yayımla</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input
                  type="text"
                  value={jsonVersionNote}
                  onChange={(e) => setJsonVersionNote(e.target.value)}
                  placeholder="Sürüm notu (Örn: 2027 Bursluluk Final 110 Soru)"
                  className="px-3 py-2 rounded-xl border border-slate-300"
                />
                <button
                  type="button"
                  onClick={() => handleValidateJson()}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold"
                >
                  Ön Doğrulama (Dry-Run) Çalıştır
                </button>
              </div>

              <textarea
                rows={7}
                value={jsonRawInput}
                onChange={(e) => setJsonRawInput(e.target.value)}
                placeholder='{"bundle_name":"mahfaza_bursluluk_2027_110_soru","questions":[...]}'
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-xs"
              />

              {jsonValidation && (
                <div className="p-4 rounded-xl border bg-slate-50 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold flex items-center gap-1.5">
                      {jsonValidation.valid ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600" />
                      )}
                      <span>
                        {jsonValidation.valid
                          ? `Doğrulama Başarılı — ${jsonValidation.totalQuestions} soru yüklenmeye hazır`
                          : `Doğrulama Hatası (${jsonValidation.errors.length} hata)`}
                      </span>
                    </div>
                    <div className="font-mono text-slate-600">
                      LGS: {jsonValidation.countsByTrack.LGS} · YKS-TYT:{' '}
                      {jsonValidation.countsByTrack.YKS_TYT} · KPSS:{' '}
                      {jsonValidation.countsByTrack.KPSS}
                    </div>
                  </div>

                  {jsonValidation.errors.length > 0 && (
                    <ul className="list-disc pl-5 text-rose-700 space-y-1 max-h-40 overflow-y-auto">
                      {jsonValidation.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}

                  {jsonValidation.warnings.length > 0 && (
                    <ul className="list-disc pl-5 text-amber-800 space-y-1">
                      {jsonValidation.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}

                  {jsonValidation.valid && (
                    <button
                      type="button"
                      disabled={importingJson}
                      onClick={() => void handleRunAtomicJsonImport()}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-2"
                    >
                      {importingJson && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Atomik Yeni Sürüm Olarak Yükle</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 4: ADAYLAR, SONUÇLAR & CRM                                */}
      {/* ================================================================= */}
      {subTab === 'candidates' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={candSearch}
                  onChange={(e) => setCandSearch(e.target.value)}
                  placeholder="Ad, sınav kodu, tel, şehir..."
                  className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56"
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
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 px-2">
                <input
                  type="checkbox"
                  checked={showTestRecords}
                  onChange={(e) => setShowTestRecords(e.target.checked)}
                />
                <span>Erken Test Kayıtlarını Göster</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(batchPdfProgress)}
                onClick={async () => {
                  const readyResults = filteredCandidates
                    .map((c) => c.result_payload)
                    .filter((r): r is NonNullable<typeof r> => Boolean(r));
                  if (readyResults.length === 0) {
                    setFeedback({ type: 'err', text: 'Toplu PDF için tamamlanmış sonuç bulunamadı.' });
                    return;
                  }
                  setBatchPdfProgress({ done: 0, total: readyResults.length });
                  await downloadBatchDeneme360PdfReports(readyResults, (done, total) => {
                    setBatchPdfProgress({ done, total });
                  });
                  setBatchPdfProgress(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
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
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>CSV Dışa Aktar</span>
              </button>
            </div>
          </div>

          {/* Generated PIN One-Time Reveal Banner */}
          {generatedPinInfo && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <strong>{generatedPinInfo.name}</strong> ({generatedPinInfo.examCode}) için yeni 6
                haneli PIN üretildi:{' '}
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
                  className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-bold inline-flex items-center gap-1"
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

          {/* Candidates Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2.5 pr-3">Aday & Kod</th>
                  <th className="py-2.5 pr-3">Alan / Seans</th>
                  <th className="py-2.5 pr-3">Kanal / Durum</th>
                  <th className="py-2.5 pr-3">Net & D/Y/B</th>
                  <th className="py-2.5 pr-3">Burs Onay Durumu</th>
                  <th className="py-2.5 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCandidates.map((c) => (
                  <tr key={c.registration_id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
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
                        {c.phone_normalized} · {c.city}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-800">
                        {formatExamTrackLabel(c.exam_track)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.session_date} · {c.session_time}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold">
                        {c.attempt_source || c.exam_delivery_mode}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.attempt_status || 'Başlamadı'}
                        {c.tab_switch_count > 0 && (
                          <span className="text-amber-700 font-bold">
                            {' '}
                            · {c.tab_switch_count} sekme
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      {c.total_net !== null ? (
                        <div>
                          <div className="font-black text-teal-800">
                            {c.total_net.toFixed(2)} Net
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.correct_count}D / {c.incorrect_count}Y / {c.blank_count}B
                          </div>
                          <div className="text-[10px] font-semibold text-emerald-700">
                            {c.scholarship_candidate_tier}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      {c.result_id ? (
                        <select
                          value={c.administrative_status || 'PENDING_REVIEW'}
                          onChange={async (e) => {
                            const next = e.target.value as AdministrativeScholarshipStatus;
                            const res = await adminUpdateScholarshipStatus(c.result_id!, next);
                            if (res.ok) await refreshData();
                            else setFeedback({ type: 'err', text: res.error || 'Güncellenemedi.' });
                          }}
                          className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                        >
                          {ADMIN_SCHOLARSHIP_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {ADMIN_SCHOLARSHIP_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-400 text-[11px]">Sonuç bekleniyor</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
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
                              setFeedback({ type: 'err', text: res.error || 'PIN üretilemedi.' });
                            }
                          }}
                          title="Yeni PIN Üret & Kopyala"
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
                          <>
                            <button
                              type="button"
                              onClick={() => downloadDeneme360PdfReport(c.result_payload!)}
                              title="360° PDF İndir"
                              className="p-1.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={buildExamWhatsAppEvaluationHref({
                                whatsappNumber: c.phone_normalized.startsWith('90')
                                  ? c.phone_normalized
                                  : `90${c.phone_normalized}`,
                                fullName: c.full_name,
                                examTrack: c.exam_track,
                                totalNet: c.total_net || 0,
                                scholarshipTier: c.scholarship_candidate_tier || '',
                                examCode: c.exam_code,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px]"
                            >
                              WA
                            </a>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredCandidates.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Kriterlere uygun aday kaydı bulunamadı.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 5: OPTİK FORM TASARIMCISI & OPTİK OKUYUCU (OMR)           */}
      {/* ================================================================= */}
      {subTab === 'omr' && (
        <div className="space-y-5">
          {/* Top Row: Sheet Designer + Batch Scanner */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Designer */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  1. Kalibre A4 Optik Cevap Formu Tasarımcısı (PDF)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  4 köşe hizalama karesi, opak QR kodu ve Mahfaza.co amblemli baskıya hazır optik
                  form üretir.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Sınav Türü</label>
                  <select
                    value={omrDesignTrack}
                    onChange={(e) => setOmrDesignTrack(e.target.value as DenemeExamTrack)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="LGS">LGS (30 Soru · A–D)</option>
                    <option value="YKS_TYT">YKS-TYT (40 Soru · A–E)</option>
                    <option value="KPSS">KPSS (40 Soru · A–E)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Bireysel Aday (Opsiyonel)
                  </label>
                  <select
                    value={omrDesignCandidateId}
                    onChange={(e) => setOmrDesignCandidateId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">Aday Seçiniz...</option>
                    {candidates.map((c) => (
                      <option key={c.registration_id} value={c.registration_id}>
                        {c.full_name} ({c.exam_code} · {c.exam_track})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleDownloadOmrSheet(true)}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Boş Master Optik Form İndir</span>
                </button>
                <button
                  type="button"
                  disabled={!omrDesignCandidateId}
                  onClick={() => void handleDownloadOmrSheet(false)}
                  className="px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Download className="w-4 h-4" />
                  <span>Adaya Özel Optik Form İndir</span>
                </button>
              </div>
            </div>

            {/* Batch Web Worker Scanner */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  2. Toplu Optik Okuyucu (Web Worker + QR & Çift İşaret Tespiti)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Taranmış JPG/PNG/PDF optik formları tarayıcı Web Worker üzerinde arayüzü
                  dondurmadan analiz eder.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <select
                  value={omrScanTrack}
                  onChange={(e) => setOmrScanTrack(e.target.value as DenemeExamTrack)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="LGS">Varsayılan Alan: LGS (30 Soru)</option>
                  <option value="YKS_TYT">Varsayılan Alan: YKS-TYT (40 Soru)</option>
                  <option value="KPSS">Varsayılan Alan: KPSS (40 Soru)</option>
                </select>
                <label className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-4 h-4" />
                  <span>Optik Tarama Yükle (Çoklu JPG/PNG/PDF)</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => void handleOmrBatchUpload(e.target.files)}
                  />
                </label>
              </div>

              {omrProcessing && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>
                    Taranıyor ({omrProcessing.current}/{omrProcessing.total}): {omrProcessing.file}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Scanned Sheets Queue + Side-by-Side Manual Review UI */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                Taranan Formlar ({omrSheets.length})
              </h3>
              <div className="max-h-[480px] overflow-y-auto space-y-2">
                {omrSheets.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => setActiveOmrSheetId(sh.id)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition ${
                      activeOmrSheetId === sh.id
                        ? 'border-teal-600 bg-teal-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{sh.file_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          sh.status === 'SCORED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : sh.status === 'NEEDS_REVIEW'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {sh.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {sh.exam_track} · Güven: %{Math.round(sh.confidence_score * 100)} ·{' '}
                      {sh.flagged_questions.length} şüpheli
                    </div>
                  </button>
                ))}
                {omrSheets.length === 0 && (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Henüz taranmış optik form yok.
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              {!activeOmrSheet ? (
                <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                  <Sparkles className="w-7 h-7 text-slate-300 mx-auto" />
                  <p>
                    Yan yana inceleme, düşük güvenli işaretleme düzeltmesi ve puanlama için soldan
                    bir optik form seçiniz.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Manuel Optik İnceleme & Puanlama: {activeOmrSheet.file_name}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Form UID: {activeOmrSheet.sheet_uid} · Alan: {activeOmrSheet.exam_track} ·
                        Durum: <strong>{activeOmrSheet.status}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={omrMatchRegId}
                        onChange={(e) => setOmrMatchRegId(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="">Aday Eşleştir...</option>
                        {candidates
                          .filter((c) => c.exam_track === activeOmrSheet.exam_track)
                          .map((c) => (
                            <option key={c.registration_id} value={c.registration_id}>
                              {c.full_name} ({c.exam_code})
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={scoringOmr || activeOmrSheet.status === 'SCORED'}
                        onClick={() => void handleVerifyAndScoreOmr()}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {scoringOmr ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ClipboardCheck className="w-3.5 h-3.5" />
                        )}
                        <span>Doğrula & Puanla</span>
                      </button>
                    </div>
                  </div>

                  {/* Side-by-Side Original Scan + Recognized Bubble Grid */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-center min-h-[300px]">
                      {activeOmrPreviewUrl ? (
                        <img
                          src={activeOmrPreviewUrl}
                          alt="Orijinal Optik Tarama"
                          className="max-h-[460px] w-auto object-contain rounded-lg"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">
                          Orijinal tarama önizlemesi mevcut değil.
                        </span>
                      )}
                    </div>

                    <div className="max-h-[460px] overflow-y-auto space-y-1.5 pr-1">
                      {activeOmrSheet.answers.map((row) => {
                        const isFlagged =
                          row.mark_status === 'MULTI_MARK' || row.mark_status === 'LOW_CONFIDENCE';
                        const allowedOpts: Array<'A' | 'B' | 'C' | 'D' | 'E'> =
                          DEFAULT_EXAM_TRACK_CONFIGS[activeOmrSheet.exam_track].optionCount === 4
                            ? ['A', 'B', 'C', 'D']
                            : ['A', 'B', 'C', 'D', 'E'];

                        return (
                          <div
                            key={row.question_order}
                            className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                              isFlagged && !row.reviewed
                                ? 'bg-amber-50 border-amber-300'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold w-6">
                                #{row.question_order}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {row.mark_status} (%{Math.round(row.confidence * 100)})
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              {allowedOpts.map((opt) => {
                                const selected = row.final_option === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    disabled={activeOmrSheet.status === 'SCORED'}
                                    onClick={() =>
                                      void handleOmrAnswerOverride(
                                        activeOmrSheet,
                                        row.question_order,
                                        selected ? null : opt
                                      )
                                    }
                                    className={`w-6 h-6 rounded text-[11px] font-bold transition ${
                                      selected
                                        ? 'bg-teal-700 text-white'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Reason Modal for Candidate Attempt Reset */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900">
              Sınav Hakkını Sıfırla: {resetTarget.full_name}
            </h3>
            <p className="text-xs text-slate-600">
              Bu işlem adayın mevcut oturumunu ve varsa sonucunu temizleyerek yeniden sınava
              girmesine izin verir. İşlem denetim kaydına yazılır.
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
    </div>
  );
};
