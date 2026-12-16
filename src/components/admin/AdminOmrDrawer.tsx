import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Download,
  Loader2,
  Printer,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  AdminCandidateRow,
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  OmrScannedSheetRecord,
  ScholarshipExamRecord,
} from '../../config/denemeSinaviConfig';
import {
  adminScoreOmrSheet,
  computeFileSha256Hex,
  decodeUploadedScanToImageData,
  persistOmrScannedSheet,
  recordOmrManualCorrection,
  resolveExamAssetSignedUrl,
  runOmrWorkerAnalysis,
  uploadExamAssetFile,
} from '../../services/denemeSinaviService';

interface AdminOmrDrawerProps {
  activeExam: ScholarshipExamRecord | null;
  candidates: AdminCandidateRow[];
  omrSheets: OmrScannedSheetRecord[];
  onOmrSheetsChange: React.Dispatch<React.SetStateAction<OmrScannedSheetRecord[]>>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}

export const AdminOmrDrawer: React.FC<AdminOmrDrawerProps> = ({
  activeExam,
  candidates,
  omrSheets,
  onOmrSheetsChange,
  onFeedback,
  onRefresh,
  onClose,
}) => {
  const [omrDesignTrack, setOmrDesignTrack] = useState<DenemeExamTrack>('YKS_TYT');
  const [omrDesignCandidateId, setOmrDesignCandidateId] = useState<string>('');
  const [omrScanTrack, setOmrScanTrack] = useState<DenemeExamTrack>('YKS_TYT');
  const [omrProcessing, setOmrProcessing] = useState<{
    current: number;
    total: number;
    file: string;
  } | null>(null);
  const [activeOmrSheetId, setActiveOmrSheetId] = useState<string | null>(
    omrSheets[0]?.id || null
  );
  const [activeOmrPreviewUrl, setActiveOmrPreviewUrl] = useState<string | null>(null);
  const [omrMatchRegId, setOmrMatchRegId] = useState<string>('');
  const [scoringOmr, setScoringOmr] = useState(false);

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

  const handleDownloadOmrSheet = async (isBlankMaster: boolean) => {
    if (!activeExam) return;
    const cand = candidates.find((c) => c.registration_id === omrDesignCandidateId);
    const track = isBlankMaster ? omrDesignTrack : cand?.exam_track || omrDesignTrack;
    const sheetUid = isBlankMaster
      ? `OMR-MASTER-${track}-${Date.now().toString(36).toUpperCase()}`
      : `OMR-${cand?.exam_code || Date.now().toString(36).toUpperCase()}`;

    const { downloadCalibratedOmrSheetPdf } = await import('../../services/omrSheetPdfService');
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
        const qrExamCode = analysis.qrPayload?.c
          ? String(analysis.qrPayload.c).trim().toUpperCase()
          : '';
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
    onFeedback({
      type: errors > 0 ? 'err' : 'ok',
      text: `Optik tarama tamamlandı: ${processedOk} işlendi, ${duplicates} mükerrer atlandı, ${errors} hata.`,
    });
    await onRefresh();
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
      onFeedback({ type: 'err', text: res.error || 'Düzeltme kaydedilemedi.' });
      return;
    }
    onOmrSheetsChange((prev) =>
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
      onFeedback({
        type: 'err',
        text: 'Puanlamadan önce bu optik formu bir adayla eşleştiriniz.',
      });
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
      onFeedback({ type: 'err', text: res.error || 'Optik form puanlanamadı.' });
      return;
    }
    onFeedback({
      type: 'ok',
      text: `Optik form başarıyla puanlandı! Net: ${Number(res.total_net || 0).toFixed(2)} (${res.correct_count}D / ${res.incorrect_count}Y / ${res.blank_count}B).`,
    });
    await onRefresh();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
      <div className="bg-slate-50 w-full max-w-5xl h-full flex flex-col shadow-2xl border-l border-slate-200 overflow-hidden">
        {/* Drawer Header */}
        <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-teal-50 text-teal-700">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Optik Okuyucu (OMR) & Form</h3>
              <p className="text-xs text-slate-500">
                Kalibre A4 optik form indirin, taramaları yükleyin ve adaylarla eşleştirip puanlayın.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-600"
            title="Çekmeceyi kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Sheet Designer */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <div className="font-extrabold text-slate-900 text-sm">1. Optik Form İndir (PDF)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={omrDesignTrack}
                  onChange={(e) => setOmrDesignTrack(e.target.value as DenemeExamTrack)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="LGS">LGS (4 Şık)</option>
                  <option value="YKS_TYT">YKS-TYT (5 Şık)</option>
                  <option value="KPSS">KPSS (5 Şık)</option>
                </select>
                <select
                  value={omrDesignCandidateId}
                  onChange={(e) => setOmrDesignCandidateId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">Aday Seç (Opsiyonel)...</option>
                  {candidates.map((c) => (
                    <option key={c.registration_id} value={c.registration_id}>
                      {c.full_name} ({c.exam_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadOmrSheet(true)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Boş Master Form</span>
                </button>
                <button
                  type="button"
                  disabled={!omrDesignCandidateId}
                  onClick={() => void handleDownloadOmrSheet(false)}
                  className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Adaya Özel Form</span>
                </button>
              </div>
            </div>

            {/* Batch Scanner */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <div className="font-extrabold text-slate-900 text-sm">2. Optik Tarama Yükle</div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={omrScanTrack}
                  onChange={(e) => setOmrScanTrack(e.target.value as DenemeExamTrack)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  <option value="LGS">LGS</option>
                  <option value="YKS_TYT">YKS-TYT</option>
                  <option value="KPSS">KPSS</option>
                </select>
                <label className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Taranmış Formları Seç (JPG/PNG/PDF)</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      void handleOmrBatchUpload(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {omrProcessing && (
                <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>
                    Taranıyor ({omrProcessing.current}/{omrProcessing.total}): {omrProcessing.file}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Scanned Queue + Side-by-Side Review */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900">
                Taranan Formlar ({omrSheets.length})
              </div>
              <div className="max-h-[420px] overflow-y-auto space-y-1.5">
                {omrSheets.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => setActiveOmrSheetId(sh.id)}
                    className={`w-full text-left p-2.5 rounded-xl border text-xs transition ${
                      activeOmrSheetId === sh.id
                        ? 'border-teal-600 bg-teal-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{sh.file_name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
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
                    <div className="text-[11px] text-slate-500 mt-0.5">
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

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
              {!activeOmrSheet ? (
                <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                  <Sparkles className="w-6 h-6 text-slate-300 mx-auto" />
                  <p>İnceleme ve puanlama için soldan bir optik form seçiniz.</p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {activeOmrSheet.file_name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        UID: {activeOmrSheet.sheet_uid} · {activeOmrSheet.exam_track} ·{' '}
                        <strong>{activeOmrSheet.status}</strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={omrMatchRegId}
                        onChange={(e) => setOmrMatchRegId(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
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
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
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

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-center min-h-[260px]">
                      {activeOmrPreviewUrl ? (
                        <img
                          src={activeOmrPreviewUrl}
                          alt="Orijinal Optik Tarama"
                          className="max-h-[380px] w-auto object-contain rounded-lg"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Önizleme bulunmuyor.</span>
                      )}
                    </div>

                    <div className="max-h-[380px] overflow-y-auto space-y-1.5 pr-1">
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
                              <span className="font-mono font-bold w-6">#{row.question_order}</span>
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
      </div>
    </div>
  );
};

export default AdminOmrDrawer;
