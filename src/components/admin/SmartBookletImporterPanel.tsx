import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  FileCheck2,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  ScholarshipExamRecord,
} from '../../config/denemeSinaviConfig';
import {
  applyImportCountModeAndBuildTrackConfig,
  ExtractedQuestionDraft,
  IMPORT_FILE_ROLE_LABELS,
  ImportCountMode,
  ImportFileRole,
  mergeBookletQuestionsWithAnswerKeys,
  OptionLetter,
  parseTurkishAnswerKeyText,
  selectBalancedSubsetIds,
} from '../../config/bookletImportConfig';
import {
  buildQueuedImportFiles,
  cropNormalizedRegionFromDataUrl,
  processMultiFileExamImportBatch,
  publishSmartImportedBooklet,
  QueuedImportFile,
  RenderedBookletPage,
  renderSinglePdfPageOnDemand,
  SmartBatchImportProgress,
} from '../../services/smartQuestionImportService';

interface SmartBookletImporterPanelProps {
  activeExam: ScholarshipExamRecord | null;
  targetTrack: DenemeExamTrack;
  initialFiles?: File[] | null;
  onInitialFilesConsumed?: () => void;
  onClose?: () => void;
  onPublished: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

type PreviewQuickFilter = 'ALL' | 'MISSING_ANSWER' | 'VISUALS' | 'SELECTED';

const DRAFT_PAGE_SIZE = 20;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SmartBookletImporterPanel: React.FC<SmartBookletImporterPanelProps> = ({
  activeExam,
  targetTrack,
  initialFiles,
  onInitialFilesConsumed,
  onClose,
  onPublished,
  onError,
}) => {
  const [importMode, setImportMode] = useState<ImportCountMode>('FULL_BOOKLET');
  const [curatedTargetCount, setCuratedTargetCount] = useState<30 | 40>(
    targetTrack === 'LGS' ? 30 : 40
  );
  const [queuedFiles, setQueuedFiles] = useState<QueuedImportFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState<SmartBatchImportProgress | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [drafts, setDrafts] = useState<ExtractedQuestionDraft[]>([]);
  const [renderedPages, setRenderedPages] = useState<RenderedBookletPage[]>([]);
  const [versionNote, setVersionNote] = useState('Akıllı Kitapçık İçe Aktarımı');
  const [publishNow, setPublishNow] = useState(true);
  const [overwriteExistingTrack, setOverwriteExistingTrack] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<string | null>(null);

  // Preview filters + pagination (20 items/page)
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [quickFilter, setQuickFilter] = useState<PreviewQuickFilter>('ALL');
  const [draftPage, setDraftPage] = useState(1);

  // Quick answer-key paste drawer
  const [showKeyPaste, setShowKeyPaste] = useState(false);
  const [pastedKeyText, setPastedKeyText] = useState('');

  // Source File handles kept strictly for on-demand single-page PDF rendering
  const sourceFilesByIdRef = useRef<Map<string, File>>(new Map());

  // On-demand single-page Diagram Cropper Modal state
  const [cropTargetQuestionId, setCropTargetQuestionId] = useState<string | null>(null);
  const [cropPageId, setCropPageId] = useState<string>('');
  const [renderingCropPage, setRenderingCropPage] = useState(false);
  const [cropRenderError, setCropRenderError] = useState<string | null>(null);
  const [cropDragStart, setCropDragStart] = useState<{ x: number; y: number } | null>(null);
  const [cropRectPct, setCropRectPct] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const cropImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setCuratedTargetCount(targetTrack === 'LGS' ? 30 : 40);
  }, [targetTrack]);

  // Accept files picked directly from the parent toolbar button
  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0) return;
    const added = buildQueuedImportFiles(initialFiles);
    if (added.length > 0) {
      for (const item of added) {
        sourceFilesByIdRef.current.set(item.id, item.file);
      }
      setQueuedFiles((prev) => [...prev, ...added]);
    } else {
      onError('Desteklenen dosya bulunamadı. PDF, DOCX, PNG, JPEG, WebP veya JSON yükleyiniz.');
    }
    onInitialFilesConsumed?.();
  }, [initialFiles, onError, onInitialFilesConsumed]);

  const optionLabels: OptionLetter[] =
    DEFAULT_EXAM_TRACK_CONFIGS[targetTrack].optionCount === 4
      ? ['A', 'B', 'C', 'D']
      : ['A', 'B', 'C', 'D', 'E'];

  const handleAddFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added = buildQueuedImportFiles(fileList);
    if (added.length === 0) {
      onError('Desteklenen dosya bulunamadı. PDF, DOCX, PNG, JPEG, WebP veya JSON yükleyiniz.');
      return;
    }
    for (const item of added) {
      sourceFilesByIdRef.current.set(item.id, item.file);
    }
    setQueuedFiles((prev) => [...prev, ...added]);
  };

  const handleRunExtraction = async () => {
    if (queuedFiles.length === 0) {
      onError('Önce en az bir kitapçık veya cevap anahtarı dosyası ekleyiniz.');
      return;
    }
    setExtracting(true);
    setWarnings([]);
    setProgress({
      currentFileIndex: 1,
      totalFiles: queuedFiles.length,
      fileName: queuedFiles[0].fileName,
      phaseLabel: 'Dosyalar hızlı metin modunda ayrıştırılıyor...',
    });

    try {
      const result = await processMultiFileExamImportBatch({
        files: queuedFiles,
        examTrack: targetTrack,
        onProgress: setProgress,
      });

      setDrafts(result.questions);
      setRenderedPages(result.renderedPages);
      setWarnings(result.warnings);
      setSubjectFilter('ALL');
      setQuickFilter('ALL');
      setDraftPage(1);
      setVersionNote(`Kitapçık (${targetTrack} · ${result.questions.length} Soru)`);

      if (result.questions.length === 0) {
        onError(
          'Yüklenen dosyalardan soru çıkarılamadı. Dosya rollerini kontrol edip tekrar deneyiniz.'
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Kitapçık ayrıştırma sırasında hata oluştu.');
    } finally {
      setExtracting(false);
      setProgress(null);
    }
  };

  const handleApplyPastedAnswerKeys = () => {
    if (!pastedKeyText.trim() || drafts.length === 0) return;
    const parsed = parseTurkishAnswerKeyText(pastedKeyText, targetTrack);
    if (parsed.length === 0) {
      onError('Yapıştırılan metinden geçerli cevap anahtarı okunamadı (Örn: 1-B 2-D 3-A).');
      return;
    }
    const merged = mergeBookletQuestionsWithAnswerKeys(drafts, parsed, targetTrack);
    setDrafts(merged.questions);
    setShowKeyPaste(false);
    setPastedKeyText('');
  };

  const handleAutoBalanceSelection = (count: 30 | 40) => {
    setImportMode('CURATED_30_40');
    setCuratedTargetCount(count);
    const keepIds = selectBalancedSubsetIds(drafts, count);
    setDrafts((prev) => prev.map((q) => ({ ...q, selected: keepIds.has(q.id) })));
  };

  const updateDraft = (id: string, patch: Partial<ExtractedQuestionDraft>) => {
    setDrafts((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const updateDraftOption = (id: string, label: OptionLetter, nextText: string) => {
    setDrafts((prev) =>
      prev.map((q) =>
        q.id !== id
          ? q
          : {
              ...q,
              options: q.options.map((o) =>
                o.option_label === label ? { ...o, option_text: nextText } : o
              ),
            }
      )
    );
  };

  const handleAttachManualImage = (questionId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:image/')) {
        updateDraft(questionId, {
          cropped_image_data_url: dataUrl,
          asset_storage_path: null,
          needs_visual: true,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // On-demand render of ONLY the single requested PDF page
  const ensurePageRenderedOnDemand = async (pageId: string) => {
    const target = renderedPages.find((p) => p.id === pageId);
    if (!target || target.dataUrl) {
      setCropRenderError(null);
      return;
    }
    const file = sourceFilesByIdRef.current.get(target.fileId);
    if (!file) {
      setCropRenderError('Kaynak PDF dosyası bulunamadı. Lütfen dosyayı tekrar seçin.');
      return;
    }
    setRenderingCropPage(true);
    setCropRenderError(null);
    try {
      const rendered = await renderSinglePdfPageOnDemand(
        file,
        target.pageNumber,
        target.marginRatio
      );
      setRenderedPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? { ...p, dataUrl: rendered.dataUrl, width: rendered.width, height: rendered.height }
            : p
        )
      );
    } catch (err) {
      setCropRenderError(
        err instanceof Error ? err.message : 'PDF sayfası görselleştirilemedi.'
      );
    } finally {
      setRenderingCropPage(false);
    }
  };

  const openCropperForQuestion = (q: ExtractedQuestionDraft) => {
    setCropTargetQuestionId(q.id);
    setCropRectPct(null);
    setCropRenderError(null);
    const exactPage =
      renderedPages.find(
        (p) =>
          (q.sourceFileId && p.fileId === q.sourceFileId && p.pageNumber === q.pageNumber) ||
          (p.fileName === q.sourceFileName && p.pageNumber === q.pageNumber)
      ) || renderedPages[0];
    const nextPageId = exactPage?.id || '';
    setCropPageId(nextPageId);
    if (nextPageId) {
      void ensurePageRenderedOnDemand(nextPageId);
    }
  };

  const activeCropPage = useMemo(
    () => renderedPages.find((p) => p.id === cropPageId) || renderedPages[0] || null,
    [cropPageId, renderedPages]
  );

  const getRelativePercentPoint = (ev: React.MouseEvent<HTMLDivElement>) => {
    const imgEl = cropImgRef.current;
    if (!imgEl) return null;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handleConfirmManualCrop = async () => {
    if (!cropTargetQuestionId || !activeCropPage?.dataUrl || !cropRectPct) return;
    if (cropRectPct.w < 2 || cropRectPct.h < 2) return;
    const bbox: [number, number, number, number] = [
      Math.round(cropRectPct.y * 10),
      Math.round(cropRectPct.x * 10),
      Math.round((cropRectPct.y + cropRectPct.h) * 10),
      Math.round((cropRectPct.x + cropRectPct.w) * 10),
    ];
    const croppedUrl = await cropNormalizedRegionFromDataUrl(activeCropPage.dataUrl, bbox);
    if (croppedUrl) {
      updateDraft(cropTargetQuestionId, {
        cropped_image_data_url: croppedUrl,
        asset_storage_path: null,
        diagram_bbox: bbox,
        needs_visual: true,
      });
    }
    setCropTargetQuestionId(null);
    setCropRectPct(null);
  };

  const distinctDraftTracks = useMemo(
    () => Array.from(new Set(drafts.map((d) => d.exam_track))) as DenemeExamTrack[],
    [drafts]
  );
  const isMultiTrackBatch = distinctDraftTracks.length > 1;

  const activePublishPreview = useMemo(() => {
    if (isMultiTrackBatch) {
      return {
        finalQuestions: drafts,
        updatedTrackConfig:
          activeExam?.exam_tracks?.[targetTrack] || DEFAULT_EXAM_TRACK_CONFIGS[targetTrack],
      };
    }
    return applyImportCountModeAndBuildTrackConfig({
      questions: drafts,
      examTrack: distinctDraftTracks[0] || targetTrack,
      mode: importMode,
      curatedTargetCount,
      existingTrackConfig: activeExam?.exam_tracks?.[distinctDraftTracks[0] || targetTrack],
    });
  }, [activeExam, curatedTargetCount, distinctDraftTracks, drafts, importMode, isMultiTrackBatch, targetTrack]);

  const activeMissingAnswerCount = useMemo(
    () => activePublishPreview.finalQuestions.filter((q) => !q.correct_option).length,
    [activePublishPreview.finalQuestions]
  );

  const subjectSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of drafts) {
      counts.set(q.subject, (counts.get(q.subject) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return drafts.filter((q) => {
      if (subjectFilter !== 'ALL' && q.subject !== subjectFilter) return false;
      if (quickFilter === 'MISSING_ANSWER' && q.correct_option) return false;
      if (
        quickFilter === 'VISUALS' &&
        !q.needs_visual &&
        !q.cropped_image_data_url &&
        !q.asset_storage_path
      ) {
        return false;
      }
      if (quickFilter === 'SELECTED' && !q.selected) return false;
      if (!query) return true;
      return (
        q.question_text.toLowerCase().includes(query) ||
        q.subject.toLowerCase().includes(query) ||
        q.topic.toLowerCase().includes(query) ||
        String(q.question_order).includes(query)
      );
    });
  }, [drafts, quickFilter, searchQuery, subjectFilter]);

  useEffect(() => {
    setDraftPage(1);
  }, [searchQuery, subjectFilter, quickFilter, drafts.length]);

  const totalDraftPages = Math.max(1, Math.ceil(filteredDrafts.length / DRAFT_PAGE_SIZE));
  const paginatedDrafts = useMemo(() => {
    const start = (draftPage - 1) * DRAFT_PAGE_SIZE;
    return filteredDrafts.slice(start, start + DRAFT_PAGE_SIZE);
  }, [draftPage, filteredDrafts]);

  const handlePublishToVersion = async () => {
    if (!activeExam) {
      onError('Aktif sınav seçilmedi.');
      return;
    }
    if (activeMissingAnswerCount > 0) {
      onError(
        `Yayınlamadan önce cevabı eksik olan ${activeMissingAnswerCount} sorunun doğru şıkkını seçiniz.`
      );
      setQuickFilter('MISSING_ANSWER');
      return;
    }

    setPublishing(true);
    setPublishStatus('Hazırlanıyor...');
    const res = await publishSmartImportedBooklet({
      examId: activeExam.id,
      examTrack: targetTrack,
      existingExamTracks: activeExam.exam_tracks,
      drafts,
      importMode,
      curatedTargetCount,
      versionNote,
      publishImmediately: publishNow,
      overwriteExistingTrack,
      onStatus: setPublishStatus,
    });
    setPublishing(false);
    setPublishStatus(null);

    if (!res.ok) {
      onError(res.error || 'Kitapçık sürüme aktarılamadı.');
      return;
    }

    const summaryMsg = `${res.importedCount} soru (${targetTrack} · ${
      res.updatedTrackConfig?.durationMinutes || ''
    } dk) ${
      overwriteExistingTrack ? 'mevcut alan temizlenerek' : 'mevcut soruların devamına eklenerek'
    } v${res.versionNumber} olarak aktarıldı${publishNow ? ' ve yayımlandı' : ''}.${
      res.error ? ` Uyarı: ${res.error}` : ''
    }`;
    await onPublished(summaryMsg);
  };

  const handleDownloadPreviewPdf = async (kind: 'student' | 'admin') => {
    const items = activePublishPreview.finalQuestions;
    if (items.length === 0) {
      onError('PDF üretmek için önce kitapçık sorularını ayrıştırınız.');
      return;
    }
    // Dynamic import keeps pdfmake out of initial render
    const pdfService = await import('../../services/brandedBookletPdfService');
    const payload = {
      examTitle: activeExam?.title || 'Mahfaza Türkiye Geneli Deneme Sınavı',
      examTrack: targetTrack,
      trackConfig: activePublishPreview.updatedTrackConfig,
      layoutColumns: 2 as const,
      questions: items.map((q) => ({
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
        image_data_url: q.cropped_image_data_url || null,
      })),
    };
    if (kind === 'student') {
      pdfService.downloadMahfazaStudentBookletPdf(payload);
    } else {
      pdfService.downloadMahfazaAdminAnswerKeyPdf(payload);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Upload & Parse Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="w-4 h-4 text-teal-700" />
            <span className="font-black text-slate-900">
              Dosya İçe Aktarıcı ({targetTrack} · {optionLabels.length} Şık)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-bold">
              <button
                type="button"
                onClick={() => setImportMode('FULL_BOOKLET')}
                className={`px-2.5 py-1 rounded-md transition ${
                  importMode === 'FULL_BOOKLET'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tam Kitapçık
              </button>
              <button
                type="button"
                onClick={() => setImportMode('CURATED_30_40')}
                className={`px-2.5 py-1 rounded-md transition ${
                  importMode === 'CURATED_30_40'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Seçki ({curatedTargetCount} Soru)
              </button>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                title="Yükleyiciyi kapat"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Turkish Upload Grouping Note */}
        <div className="p-2.5 rounded-xl bg-teal-50/80 border border-teal-200 text-xs text-teal-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-extrabold">Not:</span> LGS (4 şık) ve YKS-TYT / KPSS (5 şık)
            kitapçıklarını ayrı gruplar hâlinde, varsa Cevap Anahtarı dosyasıyla birlikte yükleyiniz.
          </p>
        </div>

        {/* Overwrite Existing Track Questions Toggle */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-50 cursor-pointer select-none text-xs transition">
          <input
            type="checkbox"
            checked={overwriteExistingTrack}
            onChange={(e) => setOverwriteExistingTrack(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer shrink-0"
          />
          <div className="space-y-0.5">
            <div className="font-extrabold text-slate-900">
              Yüklemeden önce bu alandaki mevcut soruları temizle
            </div>
            <div className="text-[11px] text-slate-600 leading-relaxed">
              {overwriteExistingTrack
                ? `İşaretli: Yeni yüklenen sorular yalnızca ${targetTrack} alanındaki eski soruların üzerine temiz şekilde yazılır; diğer sınav alanları korunur.`
                : `İşaretli değil: ${targetTrack} alanındaki mevcut sorular korunur ve yeni yüklenen sorular devamına sırayla eklenir.`}
            </div>
          </div>
        </label>

        {/* Compact Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleAddFiles(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed p-4 text-center transition ${
            isDragging
              ? 'border-teal-600 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-teal-500'
          }`}
        >
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
            <Upload className="w-5 h-5 text-teal-700" />
            <span className="font-bold text-slate-800">
              PDF, Word (.docx), PNG/JPEG veya JSON dosyalarını bırakın
            </span>
            <label className="px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              <span>Dosya Seç</span>
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.json,application/pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Queued Files */}
        {queuedFiles.length > 0 && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {queuedFiles.map((qf) => (
                <div
                  key={qf.id}
                  className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black shrink-0 ${
                          qf.role === 'ANSWER_KEY'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {qf.kind}
                      </span>
                      <span className="truncate">{qf.fileName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{formatBytes(qf.sizeBytes)}</div>
                  </div>
                  <select
                    value={qf.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as ImportFileRole;
                      setQueuedFiles((prev) =>
                        prev.map((x) => (x.id === qf.id ? { ...x, role: nextRole } : x))
                      );
                    }}
                    className="px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 text-[11px] font-semibold"
                  >
                    {(Object.keys(IMPORT_FILE_ROLE_LABELS) as ImportFileRole[]).map((roleKey) => (
                      <option key={roleKey} value={roleKey}>
                        {IMPORT_FILE_ROLE_LABELS[roleKey]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      sourceFilesByIdRef.current.delete(qf.id);
                      setQueuedFiles((prev) => prev.filter((x) => x.id !== qf.id));
                    }}
                    className="p-1 rounded-lg text-rose-500 hover:bg-rose-50"
                    title="Dosyayı kaldır"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  sourceFilesByIdRef.current.clear();
                  setQueuedFiles([]);
                }}
                className="text-xs font-bold text-rose-600 hover:underline"
              >
                Kuyruğu Temizle ({queuedFiles.length})
              </button>
              <button
                type="button"
                disabled={extracting}
                onClick={() => void handleRunExtraction()}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {extracting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Ayrıştırılıyor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Hızlı Ayrıştır ve Önizle</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {extracting && progress && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs flex items-center justify-between gap-2">
            <span className="font-bold text-teal-900 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                Dosya {progress.currentFileIndex}/{progress.totalFiles}: {progress.fileName} —{' '}
                {progress.phaseLabel}
              </span>
            </span>
            {progress.currentPage && progress.totalPages && (
              <span className="font-mono font-bold text-teal-800 shrink-0">
                {progress.currentPage}/{progress.totalPages}
              </span>
            )}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Bilgilendirme</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Extracted Drafts Review & Publish Studio (Paginated 20/page) */}
      {drafts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
            <div className="text-xs">
              <div className="font-black text-slate-900 text-sm">
                {isMultiTrackBatch
                  ? `Önizleme: ${activePublishPreview.finalQuestions.length} Soru (${distinctDraftTracks.join(' + ')} Çoklu Paket)`
                  : `Önizleme: ${activePublishPreview.finalQuestions.length} Soru · ${activePublishPreview.updatedTrackConfig.durationMinutes} dk (${distinctDraftTracks[0] || targetTrack})`}
              </div>
              <div className="text-slate-500 mt-0.5">
                Eşleşen Cevap: {drafts.filter((q) => Boolean(q.correct_option)).length} · Eksik:{' '}
                <strong className={activeMissingAnswerCount > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                  {activeMissingAnswerCount}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {importMode === 'CURATED_30_40' && (
                <button
                  type="button"
                  onClick={() => handleAutoBalanceSelection(curatedTargetCount)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold"
                >
                  {curatedTargetCount} Soru Dengeli Seç
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowKeyPaste((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 inline-flex items-center gap-1"
              >
                <KeyRound className="w-3.5 h-3.5 text-emerald-700" />
                <span>Cevap Yapıştır</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPreviewPdf('student')}
                className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold inline-flex items-center gap-1"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Öğrenci PDF</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPreviewPdf('admin')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Cevap Föyü</span>
              </button>
            </div>
          </div>

          {showKeyPaste && (
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-xs">
              <textarea
                rows={3}
                value={pastedKeyText}
                onChange={(e) => setPastedKeyText(e.target.value)}
                placeholder="TÜRKÇE: 1-B 2-D 3-A ... MATEMATİK: 1-C 2-A ..."
                className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white font-mono text-xs"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyPastedAnswerKeys}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  Eşleştir
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeyPaste(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  Kapat
                </button>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Soru ara..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 w-44"
                />
              </div>
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="ALL">Tüm Dersler ({drafts.length})</option>
                {subjectSummary.map(([subj, cnt]) => (
                  <option key={subj} value={subj}>
                    {subj} ({cnt})
                  </option>
                ))}
              </select>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 font-bold">
              {(
                [
                  { id: 'ALL', label: 'Tümü' },
                  {
                    id: 'MISSING_ANSWER',
                    label: `Eksik (${drafts.filter((q) => !q.correct_option).length})`,
                  },
                  { id: 'VISUALS', label: 'Görselli' },
                  ...(importMode === 'CURATED_30_40'
                    ? [
                        {
                          id: 'SELECTED' as const,
                          label: `Seçili (${drafts.filter((q) => q.selected).length})`,
                        },
                      ]
                    : []),
                ] as Array<{ id: PreviewQuickFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQuickFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md transition ${
                    quickFilter === tab.id
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Paginated Draft Cards (20 per page) */}
          <div className="space-y-2.5">
            {paginatedDrafts.map((q) => {
              const isMissingAnswer = !q.correct_option;
              return (
                <div
                  key={q.id}
                  className={`p-3.5 rounded-xl border space-y-2.5 ${
                    isMissingAnswer
                      ? 'border-amber-300 bg-amber-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {importMode === 'CURATED_30_40' && (
                        <input
                          type="checkbox"
                          checked={q.selected}
                          onChange={(e) => updateDraft(q.id, { selected: e.target.checked })}
                          className="w-4 h-4 rounded border-slate-300 text-teal-600"
                        />
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono font-bold">
                        #{q.original_question_order}
                      </span>
                      <input
                        type="text"
                        value={q.subject}
                        onChange={(e) => updateDraft(q.id, { subject: e.target.value })}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-teal-800 w-36"
                      />
                      <span className="text-[11px] text-slate-400">
                        {q.sourceFileName} · S.{q.pageNumber}
                      </span>
                      {isMissingAnswer && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 font-extrabold text-[10px]">
                          CEVAP EKSİK
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {(DEFAULT_EXAM_TRACK_CONFIGS[q.exam_track || targetTrack].optionCount === 4
                        ? (['A', 'B', 'C', 'D'] as OptionLetter[])
                        : (['A', 'B', 'C', 'D', 'E'] as OptionLetter[])
                      ).map((lbl) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => updateDraft(q.id, { correct_option: lbl })}
                          className={`w-6 h-6 rounded text-xs font-black border transition ${
                            q.correct_option === lbl
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setDrafts((prev) => prev.filter((x) => x.id !== q.id))}
                        className="ml-1.5 p-1 rounded text-rose-500 hover:bg-rose-50"
                        title="Soruyu sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                    <div
                      className={
                        q.cropped_image_data_url
                          ? 'lg:col-span-8 space-y-2'
                          : 'lg:col-span-12 space-y-2'
                      }
                    >
                      <textarea
                        rows={2}
                        value={q.question_text}
                        onChange={(e) => updateDraft(q.id, { question_text: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs leading-relaxed"
                        placeholder="Soru metni..."
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {q.options.map((opt) => (
                          <div key={opt.option_label} className="flex items-center gap-1.5 text-xs">
                            <span
                              className={`w-5 h-5 rounded flex items-center justify-center font-black text-[11px] shrink-0 ${
                                q.correct_option === opt.option_label
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {opt.option_label}
                            </span>
                            <input
                              type="text"
                              value={opt.option_text}
                              onChange={(e) =>
                                updateDraftOption(q.id, opt.option_label, e.target.value)
                              }
                              className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs"
                              placeholder={`${opt.option_label} şıkkı...`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {q.cropped_image_data_url && (
                      <div className="lg:col-span-4 p-2 rounded-lg bg-slate-50 border border-slate-200 flex flex-col items-center justify-between gap-1.5">
                        <img
                          src={q.cropped_image_data_url}
                          alt={`Soru ${q.original_question_order}`}
                          className="max-h-32 object-contain rounded border border-slate-200 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(q.id, {
                              cropped_image_data_url: null,
                              asset_storage_path: null,
                            })
                          }
                          className="text-[11px] font-bold text-rose-600 hover:underline"
                        >
                          Görseli Kaldır
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-100 text-xs">
                    {renderedPages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openCropperForQuestion(q)}
                        className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 ${
                          q.needs_visual && !q.cropped_image_data_url
                            ? 'bg-amber-100 border-amber-300 text-amber-950 hover:bg-amber-200'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>{q.cropped_image_data_url ? 'Görseli Değiştir' : 'Görsel Ekle'}</span>
                      </button>
                    )}
                    <label className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5 text-teal-700" />
                      <span>Dosyadan Görsel</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleAttachManualImage(q.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
            {paginatedDrafts.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-500">
                Seçili filtreye uygun soru bulunamadı.
              </div>
            )}
          </div>

          {/* 20-Item Pagination Bar */}
          {filteredDrafts.length > DRAFT_PAGE_SIZE && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 font-semibold">
                Sayfa {draftPage} / {totalDraftPages} · Toplam {filteredDrafts.length} soru
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={draftPage <= 1}
                  onClick={() => setDraftPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Önceki</span>
                </button>
                <button
                  type="button"
                  disabled={draftPage >= totalDraftPages}
                  onClick={() => setDraftPage((p) => Math.min(totalDraftPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Atomic Final Publish Bar */}
          <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              <span>
                {activePublishPreview.finalQuestions.length} Soru ({targetTrack}) Aktarıma Hazır
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                placeholder="Sürüm notu..."
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white w-48"
              />
              <label className="flex items-center gap-1.5 font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteExistingTrack}
                  onChange={(e) => setOverwriteExistingTrack(e.target.checked)}
                />
                <span>Mevcut alanı temizle</span>
              </label>
              <label className="flex items-center gap-1.5 font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                />
                <span>Yayımla</span>
              </label>
              <button
                type="button"
                disabled={
                  publishing ||
                  !activeExam ||
                  activePublishPreview.finalQuestions.length === 0 ||
                  activeMissingAnswerCount > 0
                }
                onClick={() => void handlePublishToVersion()}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{publishStatus || 'Aktarılıyor...'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Onayla ve Sürüme Aktar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* On-Demand Single-Page Diagram Cropper Modal */}
      {cropTargetQuestionId && activeCropPage && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Crop className="w-4 h-4 text-teal-700" />
                  <span>Sayfadan Görsel Kırp (Tek Sayfa Çizimi)</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Fare ile eklemek istediğiniz şekil, grafik veya tabloyu seçiniz.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={activeCropPage.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCropPageId(nextId);
                    setCropRectPct(null);
                    void ensurePageRenderedOnDemand(nextId);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                >
                  {renderedPages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fileName} — Sayfa {p.pageNumber}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setCropTargetQuestionId(null);
                    setCropRectPct(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-100 flex items-center justify-center min-h-[320px]">
              {renderingCropPage ? (
                <div className="flex flex-col items-center gap-2 text-xs text-slate-600 font-semibold">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
                  <span>Sayfa {activeCropPage.pageNumber} yüksek çözünürlükte çiziliyor...</span>
                </div>
              ) : cropRenderError ? (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4 font-semibold">
                  {cropRenderError}
                </div>
              ) : activeCropPage.dataUrl ? (
                <div
                  className="relative inline-block select-none cursor-crosshair shadow-md bg-white"
                  onMouseDown={(ev) => {
                    const pt = getRelativePercentPoint(ev);
                    if (!pt) return;
                    setCropDragStart(pt);
                    setCropRectPct({ x: pt.x, y: pt.y, w: 0, h: 0 });
                  }}
                  onMouseMove={(ev) => {
                    if (!cropDragStart) return;
                    const pt = getRelativePercentPoint(ev);
                    if (!pt) return;
                    setCropRectPct({
                      x: Math.min(cropDragStart.x, pt.x),
                      y: Math.min(cropDragStart.y, pt.y),
                      w: Math.abs(pt.x - cropDragStart.x),
                      h: Math.abs(pt.y - cropDragStart.y),
                    });
                  }}
                  onMouseUp={() => setCropDragStart(null)}
                  onMouseLeave={() => setCropDragStart(null)}
                >
                  <img
                    ref={cropImgRef}
                    src={activeCropPage.dataUrl}
                    alt={activeCropPage.fileName}
                    draggable={false}
                    className="max-w-full max-h-[65vh] block"
                  />
                  {cropRectPct && cropRectPct.w > 0.5 && cropRectPct.h > 0.5 && (
                    <div
                      className="absolute border-2 border-emerald-500 bg-emerald-400/20 pointer-events-none"
                      style={{
                        left: `${cropRectPct.x}%`,
                        top: `${cropRectPct.y}%`,
                        width: `${cropRectPct.w}%`,
                        height: `${cropRectPct.h}%`,
                      }}
                    />
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500">Sayfa hazırlanıyor...</div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 flex items-center justify-between gap-2 bg-white text-xs">
              <span className="text-slate-500">
                {cropRectPct && cropRectPct.w >= 2 && cropRectPct.h >= 2
                  ? `Seçili Alan: %${Math.round(cropRectPct.w)} × %${Math.round(cropRectPct.h)}`
                  : 'Kırpmak için sayfa üzerinde sürükleyerek alan seçin.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCropTargetQuestionId(null);
                    setCropRectPct(null);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 font-bold text-slate-700"
                >
                  İptal
                </button>
                <button
                  type="button"
                  disabled={
                    renderingCropPage ||
                    !activeCropPage.dataUrl ||
                    !cropRectPct ||
                    cropRectPct.w < 2 ||
                    cropRectPct.h < 2
                  }
                  onClick={() => void handleConfirmManualCrop()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Kırp ve Soruya Ekle</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SmartBookletImporterPanel;
