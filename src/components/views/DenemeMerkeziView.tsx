import { useState, useMemo, useEffect } from 'react';
import {
  FileSpreadsheet,
  Plus,
  TrendingUp,
  Eye,
  X,
  AlertCircle,
  CheckCircle2,
  Database,
  Filter,
  UserCheck,
  Download,
  Award,
  TrendingDown,
  Trash2,
} from 'lucide-react';
import { AytField, ExamFamily, ExamResult, StudentProfile, UserRole } from '../../types';
import {
  EXAM_CONFIGS,
  BranchInputDraft,
  calculateBranchStats,
  getAllowedExamFamiliesForType,
  getBranchesForExam,
  getDefaultExamFamilyFromProfile,
  validateExamEntry,
} from '../../config/exams';
import { SafeDeleteResult } from '../../services/supabasePersistence';
import { BranchNetComparisonBarChart } from '../charts/BranchNetComparisonBarChart';

interface DenemeMerkeziViewProps {
  student: StudentProfile;
  exams: ExamResult[];
  activeRole: UserRole;
  schemaAvailable?: boolean;
  onSaveExam: (exam: ExamResult) => void;
  onDeleteExam?: (examId: string) => Promise<SafeDeleteResult>;
  onExportExamPdf?: (examId: string) => void;
}

export function DenemeMerkeziView({
  student,
  exams,
  activeRole,
  schemaAvailable = false,
  onSaveExam,
  onDeleteExam,
  onExportExamPdf,
}: DenemeMerkeziViewProps) {
  const defaultFamily = getDefaultExamFamilyFromProfile(student.exam_type);
  const allowedFamilies = getAllowedExamFamiliesForType(student.exam_type);

  const [filterFamily, setFilterFamily] = useState<'ALL' | ExamFamily>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedDetailExam, setSelectedDetailExam] = useState<ExamResult | null>(null);
  const [coachNoteDraft, setCoachNoteDraft] = useState('');
  const [coachNoteSaved, setCoachNoteSaved] = useState(false);

  // Form states
  const [examName, setExamName] = useState('');
  const [examDate, setExamDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [examFamily, setExamFamily] = useState<ExamFamily>(defaultFamily);
  const [aytField, setAytField] = useState<AytField>(student.ayt_field || 'sayisal');
  const [sessionLabel, setSessionLabel] = useState(EXAM_CONFIGS[defaultFamily].sessionLabel);
  const [publisher, setPublisher] = useState('');
  const [notes, setNotes] = useState('');
  const [targetNet, setTargetNet] = useState('100');
  const [branchDrafts, setBranchDrafts] = useState<BranchInputDraft[]>([]);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [deleteErrorMsg, setDeleteErrorMsg] = useState<string | null>(null);
  const [confirmDeleteExam, setConfirmDeleteExam] = useState<ExamResult | null>(null);
  const [deletingExam, setDeletingExam] = useState(false);

  useEffect(() => {
    if (selectedDetailExam) {
      setCoachNoteDraft(selectedDetailExam.coach_note || '');
      setCoachNoteSaved(false);
    }
  }, [selectedDetailExam]);

  useEffect(() => {
    const nextDefault = getDefaultExamFamilyFromProfile(student.exam_type);
    setExamFamily(nextDefault);
    setSessionLabel(EXAM_CONFIGS[nextDefault].sessionLabel);
  }, [student.exam_type]);

  useEffect(() => {
    const defs = getBranchesForExam(examFamily, aytField);
    setBranchDrafts(
      defs.map((d) => ({
        subjectId: d.id,
        subjectName: d.name,
        questionCount: d.questionCount,
        correctRaw: '',
        wrongRaw: '',
      }))
    );
    setSessionLabel(EXAM_CONFIGS[examFamily].sessionLabel);
  }, [examFamily, aytField]);

  const currentConfig = EXAM_CONFIGS[examFamily];

  const validation = useMemo(
    () =>
      validateExamEntry({
        examName,
        date: examDate,
        family: examFamily,
        sessionLabel,
        branchDrafts,
        existingExams: exams,
      }),
    [examName, examDate, examFamily, sessionLabel, branchDrafts, exams]
  );

  const filteredExams = useMemo(() => {
    if (filterFamily === 'ALL') return exams;
    return exams.filter((ex) => ex.exam_family === filterFamily);
  }, [exams, filterFamily]);

  const latestPrimaryExam = useMemo(() => {
    return (
      exams.find((e) => e.exam_family === defaultFamily) ||
      exams[0] ||
      null
    );
  }, [exams, defaultFamily]);

  const averageNet = useMemo(() => {
    if (filteredExams.length === 0) return 0;
    const sum = filteredExams.reduce((acc, e) => acc + e.total_net, 0);
    return Math.round((sum / filteredExams.length) * 100) / 100;
  }, [filteredExams]);

  const handleOpenCreateModal = () => {
    const nextDefault = getDefaultExamFamilyFromProfile(student.exam_type);
    setExamFamily(nextDefault);
    setAytField(student.ayt_field || 'sayisal');
    setExamName('');
    setExamDate(new Date().toISOString().split('T')[0]);
    setPublisher('');
    setNotes('');
    setSubmitAttempted(false);
    setShowAddModal(true);
  };

  const updateBranchDraft = (subjectId: string, field: 'correctRaw' | 'wrongRaw', value: string) => {
    setBranchDrafts((prev) =>
      prev.map((b) => (b.subjectId === subjectId ? { ...b, [field]: value } : b))
    );
  };

  const handleSubmitExam = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    if (!validation.valid) return;

    const subjectsNetMap: Record<string, number> = {};
    validation.computedBranches.forEach((b) => {
      subjectsNetMap[b.subjectName] = b.net;
    });

    const newExam: ExamResult = {
      id: `ex-${Date.now()}`,
      student_id: student.id,
      exam_name: examName.trim(),
      date: examDate,
      exam_family: examFamily,
      session_label: sessionLabel.trim() || currentConfig.sessionLabel,
      ayt_field: examFamily === 'YKS_AYT' ? aytField : undefined,
      publisher: publisher.trim() || undefined,
      notes: notes.trim() || undefined,
      total_questions: validation.totals.questions,
      total_correct: validation.totals.correct,
      total_wrong: validation.totals.wrong,
      total_empty: validation.totals.empty,
      total_net: validation.totals.net,
      target_net: parseFloat(targetNet) || validation.totals.questions * 0.85,
      branches: validation.computedBranches,
      subjects_net: subjectsNetMap,
      created_by_role: activeRole,
      created_by_name: activeRole === 'coach' ? student.coach_name : student.full_name,
      created_at: new Date().toISOString(),
    };

    onSaveExam(newExam);
    setShowAddModal(false);
    setSaveSuccessMsg(
      `"${newExam.exam_name}" (${newExam.total_net} Net) kaydedildi ve ${
        activeRole === 'coach' ? 'öğrenci ekranıyla' : 'koç paneliyle'
      } senkronize edildi.`
    );
    setTimeout(() => setSaveSuccessMsg(null), 5000);
  };

  const handleConfirmDeleteExam = async () => {
    if (!confirmDeleteExam || !onDeleteExam || deletingExam) return;
    setDeletingExam(true);
    setDeleteErrorMsg(null);
    const res = await onDeleteExam(confirmDeleteExam.id);
    setDeletingExam(false);
    const deletedName = confirmDeleteExam.exam_name;
    const deletedId = confirmDeleteExam.id;
    setConfirmDeleteExam(null);

    if (!res.ok) {
      setDeleteErrorMsg(res.error || 'Deneme sonucu silinemedi. Lütfen tekrar deneyin.');
      setTimeout(() => setDeleteErrorMsg(null), 6500);
      return;
    }

    if (selectedDetailExam?.id === deletedId) {
      setSelectedDetailExam(null);
    }
    setSaveSuccessMsg(`"${deletedName}" deneme kaydı kalıcı olarak silindi.`);
    setTimeout(() => setSaveSuccessMsg(null), 5000);
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Schema Transparency Notice */}
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#D97706]">
          <Database className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Veritabanı Senkronizasyon Durumu:</span> Supabase üzerinde{' '}
            <code className="font-mono bg-white/80 px-1 rounded">exam_results</code> ve{' '}
            <code className="font-mono bg-white/80 px-1 rounded">exam_branch_scores</code> tabloları henüz oluşturulmadığı için
            kayıtlar aktif oturum belleğinde öğrenci ve koç görünümleri arasında senkronize tutulmaktadır. Kalıcı veritabanı kaydı için onaylı SQL migration gereklidir.
          </div>
        </div>
      )}

      {deleteErrorMsg && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#DC2626] font-medium">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{deleteErrorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setDeleteErrorMsg(null)}
            className="text-[#DC2626] hover:text-[#B91C1C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {saveSuccessMsg && (
        <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-2xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#0F766E] font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveSuccessMsg(null)}
            className="text-[#0F766E] hover:text-[#115E59]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 sm:p-6 border border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400 font-medium">
            <span>Aktif Sınav Profili: {student.exam_type}</span>
            <span aria-hidden="true">·</span>
            <span>Varsayılan: {EXAM_CONFIGS[defaultFamily].shortLabel}</span>
          </div>
          <h3 className="text-xl font-bold text-[#111827] student-dark:text-white mt-1">
            Branş Bazlı Deneme Merkezi
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
            Sınav kuralına göre otomatik net ve boş hesaplaması, branş başarı analizi ve öğrenci–koç senkronizasyonu.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Yeni Deneme Ekle
        </button>
      </div>

      {/* Overview KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs font-medium text-[#6B7280] student-dark:text-slate-400">
            Son {latestPrimaryExam ? EXAM_CONFIGS[latestPrimaryExam.exam_family].shortLabel : student.exam_type} Neti
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#111827] student-dark:text-white mt-1 tabular-nums">
            {latestPrimaryExam ? `${latestPrimaryExam.total_net} Net` : '—'}
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1.5 truncate">
            {latestPrimaryExam ? latestPrimaryExam.exam_name : 'Henüz deneme kaydı yok'}
          </div>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs font-medium text-[#6B7280] student-dark:text-slate-400">Seçili Filtre Ortalaması</div>
          <div className="text-2xl sm:text-3xl font-bold text-[#0F766E] student-dark:text-sky-400 mt-1 tabular-nums">
            {filteredExams.length > 0 ? `${averageNet} Net` : '—'}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#0F766E] student-dark:text-sky-400 font-medium mt-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            <span className="tabular-nums">{filteredExams.length} deneme analiz edildi</span>
          </div>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs font-medium text-[#6B7280] student-dark:text-slate-400">Son Doğru / Yanlış / Boş</div>
          <div className="text-xl sm:text-2xl font-bold text-[#111827] student-dark:text-white mt-1 tabular-nums">
            {latestPrimaryExam
              ? `${latestPrimaryExam.total_correct}D · ${latestPrimaryExam.total_wrong}Y · ${latestPrimaryExam.total_empty}B`
              : '0D · 0Y · 0B'}
          </div>
          <div className="text-xs text-[#0F766E] student-dark:text-sky-400 font-semibold mt-1.5">
            {latestPrimaryExam
              ? `Hedef Net: ${latestPrimaryExam.target_net} (${
                  latestPrimaryExam.total_net >= latestPrimaryExam.target_net
                    ? 'Hedef aşıldı'
                    : `${(latestPrimaryExam.target_net - latestPrimaryExam.total_net).toFixed(2)} net kaldı`
                })`
              : 'Hedef karşılaştırması bekleniyor'}
          </div>
        </div>
      </div>

      {/* Net Progression & Target Comparison Chart */}
      {filteredExams.length > 0 && (() => {
        const chronological = [...filteredExams].sort((a, b) => a.date.localeCompare(b.date));
        const maxVal = Math.max(
          40,
          ...chronological.map((e) => Math.max(e.total_net, e.target_net))
        );
        const minVal = 0;
        const chartW = 720;
        const chartH = 190;
        const padX = 44;
        const padY = 24;
        const usableW = chartW - padX * 2;
        const usableH = chartH - padY * 2;

        const points = chronological.map((ex, i) => {
          const x =
            chronological.length === 1
              ? chartW / 2
              : padX + (i / (chronological.length - 1)) * usableW;
          const y =
            padY + usableH - ((ex.total_net - minVal) / (maxVal - minVal)) * usableH;
          const ty =
            padY + usableH - ((ex.target_net - minVal) / (maxVal - minVal)) * usableH;
          return { ex, x, y, ty };
        });

        const netLinePath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        const targetLinePath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.ty}`).join(' ');

        return (
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
                  Net Gelişim Grafiği ve Hedef Net Karşılaştırması
                </h4>
                <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
                  Zümrüt yeşili çizgi gerçek deneme netini, kesikli altın çizgi hedef neti gösterir.
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#0F766E]" /> Gerçek Net
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-[#D97706]" /> Hedef Net
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[460px] h-48"
                role="img"
                aria-label="Deneme net gelişim grafiği"
              >
                {[0.25, 0.5, 0.75, 1].map((ratio) => {
                  const yPos = padY + usableH * (1 - ratio);
                  const val = Math.round(maxVal * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={padX}
                        y1={yPos}
                        x2={chartW - padX}
                        y2={yPos}
                        stroke="#E5E7EB"
                        strokeWidth="1"
                      />
                      <text
                        x={padX - 8}
                        y={yPos + 4}
                        textAnchor="end"
                        fontSize="10"
                        fill="#6B7280"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {points.length > 1 && (
                  <>
                    <path
                      d={targetLinePath}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                    />
                    <path
                      d={netLinePath}
                      fill="none"
                      stroke="#0F766E"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {points.map(({ ex, x, y, ty }) => (
                  <g key={ex.id}>
                    <circle cx={x} cy={ty} r="4" fill="#D97706" />
                    <circle cx={x} cy={y} r="5.5" fill="#0F766E" stroke="#FFFFFF" strokeWidth="2" />
                    <text
                      x={x}
                      y={y - 11}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="#111827"
                    >
                      {ex.total_net}
                    </text>
                    <text
                      x={x}
                      y={chartH - 5}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#6B7280"
                    >
                      {ex.date.slice(5)}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        );
      })()}

      {/* Branch-Based Last 5 Exams Net Comparison Bar Chart */}
      <BranchNetComparisonBarChart exams={exams} examType={student.exam_type} />

      {/* Filter Bar & Table */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
            <h4 className="font-bold text-base text-[#111827] student-dark:text-white">Deneme Geçmişi</h4>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <Filter className="w-3.5 h-3.5 text-[#6B7280] student-dark:text-slate-400 shrink-0 mr-1" />
            <button
              type="button"
              onClick={() => setFilterFamily('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                filterFamily === 'ALL'
                  ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950'
                  : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#6B7280] student-dark:text-slate-300 hover:bg-[#F3F4F6] student-dark:hover:bg-slate-800'
              }`}
            >
              Tümü ({exams.length})
            </button>
            {allowedFamilies.map((fam) => (
              <button
                key={fam}
                type="button"
                onClick={() => setFilterFamily(fam)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  filterFamily === fam
                    ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#6B7280] student-dark:text-slate-300 hover:bg-[#F3F4F6] student-dark:hover:bg-slate-800'
                }`}
              >
                {EXAM_CONFIGS[fam].shortLabel}
              </button>
            ))}
          </div>
        </div>

        {filteredExams.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <FileSpreadsheet className="w-10 h-10 text-[#99F6E4] student-dark:text-sky-400/60 mx-auto" />
            <p className="text-sm font-semibold text-[#111827] student-dark:text-white">
              Bu sınav türünde henüz deneme kaydı bulunmuyor.
            </p>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
              Branş bazlı netlerinizi hesaplamak için ilk denemenizi ekleyin.
            </p>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="px-4 py-2 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 text-xs font-semibold hover:bg-[#115E59] student-dark:hover:bg-sky-400 transition"
            >
              İlk Denemeyi Ekle
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB] student-dark:divide-slate-700/60">
            {filteredExams.map((ex) => (
              <div
                key={ex.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F9FAFB] student-dark:hover:bg-[#1D2742]/50 transition"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400">
                    <span className="font-semibold text-[#0F766E] student-dark:text-sky-400">
                      {EXAM_CONFIGS[ex.exam_family]?.shortLabel || ex.exam_family}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ex.date}</span>
                    {ex.publisher && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{ex.publisher}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-[#6B7280] student-dark:text-slate-400">
                      <UserCheck className="w-3 h-3" />
                      {ex.created_by_role === 'coach'
                        ? ex.created_by_name
                          ? `Koç (${ex.created_by_name})`
                          : 'Koç girişi'
                        : ex.created_by_role === 'student'
                        ? `Öğrenci (${ex.created_by_name || student.full_name})`
                        : 'Kaynak bilgisi doğrulanamadı'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                      Kayıt: {new Date(ex.created_at).toLocaleDateString('tr-TR')}
                      {ex.updated_at
                        ? ` · Güncelleme: ${new Date(ex.updated_at).toLocaleDateString('tr-TR')}`
                        : ''}
                    </span>
                  </div>
                  <h5 className="font-bold text-base text-[#111827] student-dark:text-white truncate">{ex.exam_name}</h5>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    {ex.branches.map((b) => (
                      <span key={b.subjectId}>
                        <span className="text-[#6B7280] student-dark:text-slate-400">{b.subjectName}:</span>{' '}
                        <strong className="text-[#111827] student-dark:text-white">{b.net}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#E5E7EB] student-dark:border-slate-700/60">
                  <div className="text-left lg:text-right tabular-nums">
                    <div className="text-xl font-bold text-[#0F766E] student-dark:text-sky-400">{ex.total_net} Net</div>
                    <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                      {ex.total_correct}D / {ex.total_wrong}Y / {ex.total_empty}B
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDetailExam(ex)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F0FDFA] student-dark:hover:bg-slate-800 border border-[#E5E7EB] student-dark:border-slate-700/70 text-[#111827] student-dark:text-white font-semibold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
                      Branş Detaylarını Gör
                    </button>
                    {onDeleteExam && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExam(ex)}
                        aria-label={`"${ex.exam_name}" denemesini sil`}
                        title="Denemeyi Sil"
                        className="min-h-[40px] p-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#FEF2F2] student-dark:hover:bg-rose-500/20 text-[#6B7280] student-dark:text-slate-300 hover:text-[#DC2626] student-dark:hover:text-rose-300 border border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#FECACA] transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Branch-Based Exam Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-[#E5E7EB] overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-lg font-bold">Branş Bazlı Deneme Girişi</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">{currentConfig.ruleNote}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-2 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitExam} className="p-5 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Deneme Adı *
                  </label>
                  <input
                    type="text"
                    required
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    placeholder="Örn: Özdebir TYT Türkiye Geneli #02"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Deneme Tarihi *
                  </label>
                  <input
                    type="date"
                    required
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Sınav Türü *
                  </label>
                  <select
                    value={examFamily}
                    onChange={(e) => setExamFamily(e.target.value as ExamFamily)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm bg-white text-[#111827]"
                  >
                    {allowedFamilies.map((fam) => (
                      <option key={fam} value={fam}>
                        {EXAM_CONFIGS[fam].label}
                      </option>
                    ))}
                  </select>
                </div>

                {examFamily === 'YKS_AYT' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#111827] mb-1">
                      AYT Alanı *
                    </label>
                    <select
                      value={aytField}
                      onChange={(e) => setAytField(e.target.value as AytField)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm bg-white text-[#111827]"
                    >
                      {EXAM_CONFIGS.YKS_AYT.aytFieldOptions?.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#111827] mb-1">
                      Oturum
                    </label>
                    <input
                      type="text"
                      value={sessionLabel}
                      onChange={(e) => setSessionLabel(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Yayın / Kurum Adı (İsteğe Bağlı)
                  </label>
                  <input
                    type="text"
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                    placeholder="Örn: 3D Yayınları, Töder"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Hedef Net
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={targetNet}
                    onChange={(e) => setTargetNet(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm tabular-nums text-[#111827]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Açıklama / Sınav Değerlendirmesi
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Zaman yönetimi veya dikkat hataları hakkında notunuz..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                />
              </div>

              {/* Branch Table */}
              <div className="border border-[#E5E7EB] rounded-2xl overflow-hidden">
                <div className="bg-[#F9FAFB] px-4 py-2.5 border-b border-[#E5E7EB] flex items-center justify-between text-xs text-[#6B7280]">
                  <span className="font-semibold text-[#111827]">Ders / Branş Tablosu</span>
                  <span>Boş bırakılan alanlar 0 kabul edilir</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[540px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] bg-white">
                        <th className="py-2.5 px-3">Ders</th>
                        <th className="py-2.5 px-2 text-center">Soru</th>
                        <th className="py-2.5 px-2 text-center">Doğru</th>
                        <th className="py-2.5 px-2 text-center">Yanlış</th>
                        <th className="py-2.5 px-2 text-center">Boş</th>
                        <th className="py-2.5 px-3 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB] text-sm">
                      {branchDrafts.map((b) => {
                        const cNum = /^\d+$/.test(b.correctRaw.trim())
                          ? parseInt(b.correctRaw.trim(), 10)
                          : 0;
                        const wNum = /^\d+$/.test(b.wrongRaw.trim())
                          ? parseInt(b.wrongRaw.trim(), 10)
                          : 0;
                        const rowError = validation.branchErrors[b.subjectId];
                        const stats = calculateBranchStats(
                          b.questionCount,
                          cNum,
                          wNum,
                          currentConfig.penaltyDivisor
                        );

                        return (
                          <tr key={b.subjectId} className={rowError ? 'bg-[#FEF2F2]' : ''}>
                            <td className="py-2.5 px-3 font-medium text-[#111827]">
                              <div>{b.subjectName}</div>
                              {rowError && (
                                <div className="text-[11px] text-[#DC2626] mt-0.5">{rowError}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center text-[#6B7280] font-mono tabular-nums">
                              {b.questionCount}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="number"
                                min={0}
                                max={b.questionCount}
                                step={1}
                                value={b.correctRaw}
                                onChange={(e) =>
                                  updateBranchDraft(b.subjectId, 'correctRaw', e.target.value)
                                }
                                placeholder="0"
                                className="w-16 px-2 py-1.5 rounded-lg border border-[#E5E7EB] text-center font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="number"
                                min={0}
                                max={b.questionCount}
                                step={1}
                                value={b.wrongRaw}
                                onChange={(e) =>
                                  updateBranchDraft(b.subjectId, 'wrongRaw', e.target.value)
                                }
                                placeholder="0"
                                className="w-16 px-2 py-1.5 rounded-lg border border-[#E5E7EB] text-center font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono tabular-nums text-[#6B7280]">
                              {rowError ? '—' : stats.empty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold font-mono tabular-nums text-[#0F766E]">
                              {rowError ? '—' : stats.net.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Pre-Save Result Summary */}
              <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#6B7280]">
                  <div className="font-semibold text-[#111827]">Kaydetme Öncesi Sonuç Özeti</div>
                  <div className="mt-0.5 tabular-nums">
                    Toplam {validation.totals.questions} soru ·{' '}
                    <span className="text-[#0F766E] font-semibold">
                      {validation.totals.correct} Doğru
                    </span>{' '}
                    ·{' '}
                    <span className="text-[#DC2626] font-semibold">
                      {validation.totals.wrong} Yanlış
                    </span>{' '}
                    · <span>{validation.totals.empty} Boş</span>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-[11px] text-[#6B7280]">Hesaplanan Toplam Net</div>
                  <div className="text-2xl font-extrabold text-[#0F766E] tabular-nums">
                    {validation.totals.net.toFixed(2)} Net
                  </div>
                </div>
              </div>

              {submitAttempted && !validation.valid && (
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Kayıt gönderilemedi — lütfen aşağıdaki kuralları kontrol edin:
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {validation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 min-h-[44px] py-3 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] font-semibold text-sm transition"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm transition"
                >
                  Denemeyi Kaydet ve Senkronize Et
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Branch Detail Modal with Previous Exam Comparison */}
      {selectedDetailExam && (() => {
        const sameFamilyChrono = exams
          .filter((e) => e.exam_family === selectedDetailExam.exam_family)
          .sort((a, b) => a.date.localeCompare(b.date));
        const curIdx = sameFamilyChrono.findIndex((e) => e.id === selectedDetailExam.id);
        const prevExam = curIdx > 0 ? sameFamilyChrono[curIdx - 1] : null;
        const totalDelta = prevExam
          ? Math.round((selectedDetailExam.total_net - prevExam.total_net) * 100) / 100
          : null;
        const sortedByAcc = [...selectedDetailExam.branches].sort(
          (a, b) => b.accuracyPercent - a.accuracyPercent
        );
        const strongest = sortedByAcc[0] || null;
        const weakest = sortedByAcc[sortedByAcc.length - 1] || null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-[#E5E7EB] overflow-hidden my-auto max-h-[90vh] flex flex-col">
              <div className="px-5 py-4 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="text-xs text-[#0F766E] font-semibold">
                    {EXAM_CONFIGS[selectedDetailExam.exam_family]?.label} · {selectedDetailExam.date}
                  </div>
                  <h3 className="text-lg font-bold mt-0.5 truncate">{selectedDetailExam.exam_name}</h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onExportExamPdf && (
                    <button
                      type="button"
                      onClick={() => onExportExamPdf(selectedDetailExam.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF İndir
                    </button>
                  )}
                  {onDeleteExam && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteExam(selectedDetailExam)}
                      aria-label="Denemeyi Sil"
                      title="Denemeyi Sil"
                      className="p-2 rounded-lg bg-[#FEF2F2] hover:bg-[#FECACA] text-[#DC2626] border border-[#FECACA] transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedDetailExam(null)}
                    className="p-2 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 overflow-y-auto space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="text-[11px] text-[#6B7280]">Toplam Doğru</div>
                    <div className="text-lg font-bold text-[#0F766E] tabular-nums">
                      {selectedDetailExam.total_correct}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="text-[11px] text-[#6B7280]">Toplam Yanlış</div>
                    <div className="text-lg font-bold text-[#DC2626] tabular-nums">
                      {selectedDetailExam.total_wrong}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="text-[11px] text-[#6B7280]">Toplam Boş</div>
                    <div className="text-lg font-bold text-[#111827] tabular-nums">
                      {selectedDetailExam.total_empty}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4]">
                    <div className="text-[11px] text-[#0F766E]">Toplam Net</div>
                    <div className="text-lg font-extrabold text-[#0F766E] tabular-nums">
                      {selectedDetailExam.total_net}
                    </div>
                  </div>
                </div>

                {/* Comparison & Highlights Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="text-[11px] text-[#6B7280]">Önceki Deneme Farkı</div>
                    <div className="font-bold text-sm mt-0.5 flex items-center gap-1">
                      {totalDelta === null ? (
                        <span className="text-[#6B7280] font-medium text-xs">
                          Karşılaştırma için önceki deneme yok
                        </span>
                      ) : (
                        <>
                          {totalDelta >= 0 ? (
                            <TrendingUp className="w-4 h-4 text-[#0F766E]" />
                          ) : (
                            <TrendingDown className="w-4 h-4 text-[#DC2626]" />
                          )}
                          <span className={totalDelta >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'}>
                            {totalDelta >= 0 ? '+' : ''}
                            {totalDelta} Net
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">
                      Hedef: {selectedDetailExam.target_net} Net
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4]">
                    <div className="text-[11px] text-[#0F766E] flex items-center gap-1">
                      <Award className="w-3.5 h-3.5" /> En Güçlü Branş
                    </div>
                    <div className="font-bold text-sm text-[#111827] mt-0.5 truncate">
                      {strongest ? `${strongest.subjectName} (${strongest.net} Net)` : '—'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
                    <div className="text-[11px] text-[#D97706]">En Zayıf / Destek Branşı</div>
                    <div className="font-bold text-sm text-[#111827] mt-0.5 truncate">
                      {weakest ? `${weakest.subjectName} (${weakest.net} Net)` : '—'}
                    </div>
                  </div>
                </div>

                <div className="border border-[#E5E7EB] rounded-2xl overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[520px]">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280]">
                        <th className="py-2.5 px-4">Branş</th>
                        <th className="py-2.5 px-2 text-center">Soru</th>
                        <th className="py-2.5 px-2 text-center">Doğru</th>
                        <th className="py-2.5 px-2 text-center">Yanlış</th>
                        <th className="py-2.5 px-2 text-center">Boş</th>
                        <th className="py-2.5 px-3 text-right">Net</th>
                        <th className="py-2.5 px-3 text-right">Fark</th>
                        <th className="py-2.5 px-4 text-right">Başarı</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB] text-sm tabular-nums">
                      {selectedDetailExam.branches.map((b) => {
                        const prevB = prevExam?.branches.find((pb) => pb.subjectName === b.subjectName);
                        const bDelta = prevB ? Math.round((b.net - prevB.net) * 100) / 100 : null;
                        return (
                          <tr key={b.subjectId} className="hover:bg-[#F9FAFB]">
                            <td className="py-3 px-4 font-semibold text-[#111827]">{b.subjectName}</td>
                            <td className="py-3 px-2 text-center text-[#6B7280]">{b.questionCount}</td>
                            <td className="py-3 px-2 text-center text-[#0F766E] font-semibold">{b.correct}</td>
                            <td className="py-3 px-2 text-center text-[#DC2626] font-semibold">{b.wrong}</td>
                            <td className="py-3 px-2 text-center text-[#6B7280]">{b.empty}</td>
                            <td className="py-3 px-3 text-right font-bold text-[#0F766E]">{b.net}</td>
                            <td
                              className={`py-3 px-3 text-right text-xs font-bold ${
                                bDelta === null
                                  ? 'text-[#6B7280]'
                                  : bDelta >= 0
                                  ? 'text-[#0F766E]'
                                  : 'text-[#DC2626]'
                              }`}
                            >
                              {bDelta === null ? '—' : `${bDelta >= 0 ? '+' : ''}${bDelta}`}
                            </td>
                            <td className="py-3 px-4 text-right text-xs font-semibold text-[#6B7280]">
                              %{b.accuracyPercent}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Visual D / Y / B Distribution Chart per Branch */}
                <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#111827]">
                      Branş Bazlı Doğru / Yanlış / Boş Dağılımı
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E]" /> Doğru
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" /> Yanlış
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#D1D5DB]" /> Boş
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2.5 tabular-nums">
                    {selectedDetailExam.branches.map((b) => {
                      const qTotal = Math.max(1, b.questionCount);
                      const cPct = Math.round((b.correct / qTotal) * 100);
                      const wPct = Math.round((b.wrong / qTotal) * 100);
                      const ePct = Math.max(0, 100 - cPct - wPct);
                      return (
                        <div key={`bar-${b.subjectId}`} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#111827]">{b.subjectName}</span>
                            <span className="text-[#6B7280]">
                              {b.correct}D / {b.wrong}Y / {b.empty}B ·{' '}
                              <strong className="text-[#0F766E]">{b.net} Net</strong>
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full overflow-hidden bg-[#E5E7EB] flex">
                            {cPct > 0 && (
                              <div
                                className="h-full bg-[#0F766E]"
                                style={{ width: `${cPct}%` }}
                                title={`Doğru: ${b.correct}`}
                              />
                            )}
                            {wPct > 0 && (
                              <div
                                className="h-full bg-[#DC2626]"
                                style={{ width: `${wPct}%` }}
                                title={`Yanlış: ${b.wrong}`}
                              />
                            )}
                            {ePct > 0 && (
                              <div
                                className="h-full bg-[#D1D5DB]"
                                style={{ width: `${ePct}%` }}
                                title={`Boş: ${b.empty}`}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Target Net Comparison Bar */}
                <div className="p-4 rounded-xl bg-white border border-[#E5E7EB] space-y-2 tabular-nums">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#111827]">Hedef Net Karşılaştırması</span>
                    <span className="font-semibold text-[#0F766E]">
                      {selectedDetailExam.total_net} / {selectedDetailExam.target_net} Hedef Net
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        selectedDetailExam.total_net >= selectedDetailExam.target_net
                          ? 'bg-[#0F766E]'
                          : 'bg-[#0F766E]'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            4,
                            Math.round(
                              (selectedDetailExam.total_net /
                                Math.max(1, selectedDetailExam.target_net)) *
                                100
                            )
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Metadata, Student Notes & Coach Evaluation */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="bg-[#F9FAFB] p-4 rounded-xl border border-[#E5E7EB] space-y-1.5 text-[#6B7280]">
                    <div className="font-bold text-[#111827] mb-1">Kayıt ve Kaynak Bilgileri</div>
                    <div>
                      <span className="font-semibold text-[#111827]">Oturum:</span>{' '}
                      {selectedDetailExam.session_label}
                    </div>
                    <div>
                      <span className="font-semibold text-[#111827]">Yayın / Kurum:</span>{' '}
                      {selectedDetailExam.publisher || 'Belirtilmedi'}
                    </div>
                    <div>
                      <span className="font-semibold text-[#111827]">Kaydı Giren:</span>{' '}
                      {selectedDetailExam.created_by_name || student.full_name} (
                      {selectedDetailExam.created_by_role === 'coach' ? 'Koç' : 'Öğrenci'})
                    </div>
                    <div className="tabular-nums">
                      <span className="font-semibold text-[#111827]">Oluşturulma:</span>{' '}
                      {new Date(selectedDetailExam.created_at).toLocaleString('tr-TR')}
                    </div>
                    {selectedDetailExam.updated_at && (
                      <div className="tabular-nums">
                        <span className="font-semibold text-[#111827]">Son Güncelleme:</span>{' '}
                        {new Date(selectedDetailExam.updated_at).toLocaleString('tr-TR')}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#F9FAFB] p-4 rounded-xl border border-[#E5E7EB] space-y-2 text-[#6B7280]">
                    <div>
                      <div className="font-bold text-[#111827] mb-0.5">Çözüm / Öğrenci Notları</div>
                      <p>{selectedDetailExam.notes || 'Henüz çözüm notu girilmedi.'}</p>
                    </div>
                    <div className="pt-2 border-t border-[#E5E7EB]">
                      <div className="font-bold text-[#111827] mb-1">Koç Değerlendirmesi</div>
                      {activeRole === 'coach' ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={coachNoteDraft}
                            onChange={(e) => {
                              setCoachNoteDraft(e.target.value);
                              setCoachNoteSaved(false);
                            }}
                            placeholder="Bu deneme için branş bazlı koç değerlendirmesi yazın..."
                            className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-xs text-[#111827] resize-none focus:outline-none focus:border-[#0F766E]"
                          />
                          <div className="flex items-center justify-between gap-2">
                            {coachNoteSaved ? (
                              <span className="text-[11px] font-semibold text-[#0F766E]">
                                Kaydedildi ve öğrenciyle senkronize edildi
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#6B7280]">
                                Öğrenci detay ekranında görünür
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const updatedExam: ExamResult = {
                                  ...selectedDetailExam,
                                  coach_note: coachNoteDraft.trim() || undefined,
                                  updated_at: new Date().toISOString(),
                                };
                                onSaveExam(updatedExam);
                                setSelectedDetailExam(updatedExam);
                                setCoachNoteSaved(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-semibold transition"
                            >
                              Değerlendirmeyi Kaydet
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p>
                          {selectedDetailExam.coach_note ||
                            'Henüz koç değerlendirmesi girilmedi.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Controlled Delete Confirmation Modal */}
      {confirmDeleteExam && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-delete-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#E5E7EB] shadow-2xl overflow-hidden p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 id="exam-delete-title" className="font-bold text-base text-[#111827]">
                  Deneme Sonucunu Silmek İstiyor musunuz?
                </h4>
                <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                  <strong>{confirmDeleteExam.exam_name}</strong> ({confirmDeleteExam.date}) ve bağlı branş skorları kalıcı olarak silinecektir. Kazanılmış XP bakiyeniz değişmez.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E5E7EB]">
              <button
                type="button"
                disabled={deletingExam}
                onClick={() => setConfirmDeleteExam(null)}
                className="px-4 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition disabled:opacity-60"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deletingExam}
                onClick={() => void handleConfirmDeleteExam()}
                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
              >
                {deletingExam ? 'Siliniyor...' : 'Evet, Kalıcı Olarak Sil'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
