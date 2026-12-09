import { useState, useMemo } from 'react';
import {
  Download,
  Printer,
  FileText,
  CheckCircle2,
  Lock,
  Sparkles,
  Calendar,
  Eye,
} from 'lucide-react';
import {
  BranchTeacherEvaluation,
  CoachProfile,
  CoachStudentEvaluation,
  ExamResult,
  ParentMeeting,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import { EXAM_CONFIGS, getExamProfileSummaryLabel } from '../../config/exams';
import {
  downloadCoachPdfReport,
  generateVerifiedPdfBlob,
  MahfazaPdfReportType,
  printPdfBlobSafely,
} from '../../services/coachPdfExportService';
import { PdfPreviewModal } from '../common/PdfPreviewModal';

interface CoachParentReportBuilderProps {
  student: StudentProfile;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  branchEvaluations: BranchTeacherEvaluation[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  parentMeetings: ParentMeeting[];
}

export function CoachParentReportBuilder({
  student,
  coachProfile,
  tasks,
  exams,
  studyLogs,
  proofs,
  branchEvaluations,
  coachEvaluation,
  studentSelfEvaluation,
  parentMeetings,
}: CoachParentReportBuilderProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [includeParentMeetings, setIncludeParentMeetings] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    isOpen: boolean;
    title: string;
    fileName: string;
    blob: Blob | null;
  }>({ isOpen: false, title: '', fileName: '', blob: null });

  const reportData = useMemo(() => {
    const filteredLogs = studyLogs
      .filter((l) => {
        if (startDate && l.date < startDate) return false;
        if (endDate && l.date > endDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const filteredExams = exams
      .filter((e) => {
        if (startDate && e.date < startDate) return false;
        if (endDate && e.date > endDate) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    const totalMins = filteredLogs.reduce((acc, l) => acc + l.duration_minutes, 0);
    const totalQs = filteredLogs.reduce((acc, l) => acc + l.solved_questions, 0);
    const activeDays = new Set(filteredLogs.map((l) => l.date)).size;

    const nonCancelledTasks = tasks.filter((t) => t.status !== 'İptal edildi');
    const completedTasks = nonCancelledTasks.filter(
      (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
    );
    const taskRate =
      nonCancelledTasks.length > 0
        ? Math.round((completedTasks.length / nonCancelledTasks.length) * 100)
        : null;

    const subjectMap = new Map<string, { mins: number; qs: number; count: number }>();
    filteredLogs.forEach((l) => {
      const prev = subjectMap.get(l.subject) || { mins: 0, qs: 0, count: 0 };
      subjectMap.set(l.subject, {
        mins: prev.mins + l.duration_minutes,
        qs: prev.qs + l.solved_questions,
        count: prev.count + 1,
      });
    });

    const latestExam = filteredExams[filteredExams.length - 1] || null;
    const avgNet =
      filteredExams.length > 0
        ? (filteredExams.reduce((acc, e) => acc + e.total_net, 0) / filteredExams.length).toFixed(2)
        : null;

    const strongBranches = latestExam
      ? latestExam.branches.filter((b) => b.accuracyPercent >= 70)
      : [];
    const weakBranches = latestExam
      ? latestExam.branches.filter((b) => b.accuracyPercent < 70)
      : [];

    const sortedMeetings = [...parentMeetings].sort((a, b) =>
      b.meeting_date.localeCompare(a.meeting_date)
    );

    return {
      filteredLogs,
      filteredExams,
      totalMins,
      totalQs,
      activeDays,
      completedTasksCount: completedTasks.length,
      totalTasksCount: nonCancelledTasks.length,
      taskRate,
      subjectRows: Array.from(subjectMap.entries()).map(([name, val]) => ({ name, ...val })),
      latestExam,
      avgNet,
      strongBranches,
      weakBranches,
      latestMeeting: sortedMeetings[0] || null,
    };
  }, [studyLogs, exams, tasks, parentMeetings, startDate, endDate]);

  const buildPdfPayload = (options?: { blankBranchForm?: boolean }) => ({
    student,
    coachProfile,
    tasks,
    exams,
    studyLogs,
    proofs,
    branchEvaluations,
    coachEvaluation,
    studentSelfEvaluation,
    parentMeetings,
    includeParentMeetingsInReport: includeParentMeetings,
    blankBranchForm: options?.blankBranchForm,
    dateRange: startDate || endDate ? { startDate, endDate } : undefined,
  });

  const handleDownloadPdf = async (
    reportType: MahfazaPdfReportType,
    options?: { blankBranchForm?: boolean }
  ) => {
    setStatusMessage('PDF oluşturuluyor...');
    const res = await downloadCoachPdfReport(reportType, buildPdfPayload(options));
    if (res.ok) {
      setStatusMessage(`"${res.fileName}" başarıyla indirildi.`);
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handlePreviewPdf = async (
    reportType: MahfazaPdfReportType,
    options?: { blankBranchForm?: boolean }
  ) => {
    setStatusMessage('PDF önizleme hazırlanıyor...');
    try {
      const { blob, fileName, title } = await generateVerifiedPdfBlob(
        reportType,
        buildPdfPayload(options)
      );
      setStatusMessage(null);
      setPreviewState({ isOpen: true, title, fileName, blob });
    } catch {
      setStatusMessage('PDF önizleme oluşturulamadı; indirerek açabilirsiniz.');
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handlePrintPdf = async (reportType: MahfazaPdfReportType) => {
    setStatusMessage('Yazdırma belgesi hazırlanıyor...');
    try {
      const { blob, fileName } = await generateVerifiedPdfBlob(reportType, buildPdfPayload());
      const res = printPdfBlobSafely(blob, fileName);
      setStatusMessage(
        res.printed
          ? 'Yazdırma penceresi açıldı.'
          : `Mobil tarayıcınız doğrudan PDF yazdırmayı desteklemediği için "${fileName}" indirildi.`
      );
      setTimeout(() => setStatusMessage(null), 4000);
    } catch {
      setStatusMessage('Yazdırma başlatılamadı.');
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const generatedDate = new Date().toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const maxNetScale = Math.max(
    40,
    ...reportData.filteredExams.map((e) => Math.max(e.total_net, e.target_net || 0))
  );

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Centralized Master & Individual PDF Export Center */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4 print-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#0F766E]">
              Resmi PDF İndirme & Yazdırma Merkezi
            </div>
            <h4 className="font-bold text-base text-[#111827] mt-0.5">
              Veli Bilgilendirme Raporu & Tek Tıkla Birleşik PDF Merkezi
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Tüm PDF belgeleri UTF-8 Türkçe destekli olarak tek seferde önizlenir ve indirilir. Koçun gizli notları
              veli veya öğrenci raporuna asla dahil edilmez.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Rapor Başlangıç Tarihi"
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
              <span className="text-[#6B7280]">–</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="Rapor Bitiş Tarihi"
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handlePreviewPdf('parent_report')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#0F766E] font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Eye className="w-4 h-4" /> Veli Raporu Önizle
            </button>
            <button
              type="button"
              onClick={() => void handlePrintPdf('parent_report')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Printer className="w-4 h-4 text-[#0F766E]" /> Yazdır
            </button>
          </div>
        </div>

        {/* Primary Master Bundle CTA */}
        <div className="p-4 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-[#111827]">
              Birleşik 360° Master Rapor Paketi (17 Bölüm + Kapak + İmzalar)
            </div>
            <div className="text-[#6B7280]">
              Kapak, fotoğraf, denemeler, grafik, çalışma kayıtları, veli & branş görüşmeleri ve onay blokları tek PDF&apos;de.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handlePreviewPdf('360_profile')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#F9FAFB] border border-[#E5E7EB] text-[#0F766E] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition"
            >
              <Eye className="w-4 h-4 shrink-0" />
              360° Önizle
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf('360_profile')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition"
            >
              <Download className="w-4 h-4 shrink-0" />
              Tek PDF İndir
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => handleDownloadPdf('360_profile')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>1. Tüm Öğrenci Raporu (360°)</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('academic_report')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>2. Yalnızca Akademik Rapor</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('meetings_bundle')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>3. Yalnızca Veli ve Branş Görüşmeleri</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('exam_analysis')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>4. Yalnızca Deneme Analizi</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('study_logs')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>5. Yalnızca Çalışma Kayıtları</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('branch_teacher_form', { blankBranchForm: true })}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <FileText className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>6. Boş Branş Öğretmeni Formu</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('parent_report')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>7. Veli Bilgilendirme Raporu</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('development_tracking')}
            className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#FFFBEB] border border-[#E5E7EB] text-[#111827] font-semibold flex items-center gap-2 text-left transition"
          >
            <Download className="w-4 h-4 text-[#D97706] shrink-0" />
            <span>8. Gelişim Takip Formu</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB]">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827] cursor-pointer">
            <input
              type="checkbox"
              checked={includeParentMeetings}
              onChange={(e) => setIncludeParentMeetings(e.target.checked)}
              className="w-4 h-4 accent-[#0F766E]"
            />
            <span>Veli görüşme özetini Veli Bilgilendirme Raporuna dahil et (Koç Onaylı)</span>
          </label>
          <span className="text-[11px] text-[#6B7280] inline-flex items-center gap-1">
            <Lock className="w-3 h-3" /> Koçun gizli notları her zaman hariç tutulur.
          </span>
        </div>

        {statusMessage && (
          <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {/* 17-Section A4 Print-Ready Veli Bilgilendirme Raporu */}
      <article className="print-a4-container bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-6 sm:p-8 space-y-6 text-[#111827]">
        {/* Section 1: Mahfaza.co Header & Report Date */}
        <header className="border-b-2 border-[#111827] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xl font-extrabold tracking-tight text-[#111827]">
              MAHFAZA<span className="text-[#0F766E]">.CO</span>
            </div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
              VELİ BİLGİLENDİRME VE AKADEMİK GELİŞİM RAPORU
            </div>
          </div>
          <div className="text-xs text-[#6B7280] sm:text-right tabular-nums">
            <div>
              <strong className="text-[#111827]">Düzenlenme Tarihi:</strong> {generatedDate}
            </div>
            <div>
              <strong className="text-[#111827]">Rapor Dönemi:</strong>{' '}
              {startDate || endDate
                ? `${startDate || 'Başlangıç'} — ${endDate || 'Bugün'}`
                : 'Tüm Güncel Dönem'}
            </div>
          </div>
        </header>

        {/* Section 2: Student Identity Card & Synced Photo */}
        <section className="print-section print-avoid-break bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-4">
          <UserAvatar
            src={student.avatar_url}
            name={student.full_name}
            size="lg"
            ringClassName="border-2 border-[#0F766E]"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 text-xs flex-1">
            <div>
              <span className="text-[#6B7280]">Öğrenci: </span>
              <strong className="text-[#111827]">{student.full_name}</strong>
            </div>
            <div>
              <span className="text-[#6B7280]">Öğrenci No: </span>
              <strong>{student.student_number || student.id}</strong>
            </div>
            <div>
              <span className="text-[#6B7280]">Kullanıcı / E-posta: </span>
              <span>
                @{student.username} ({student.email})
              </span>
            </div>
            <div>
              <span className="text-[#6B7280]">Sınıf / Sınav: </span>
              <strong>
                {student.grade_level || 'Belirtilmedi'} · {student.exam_type}
              </strong>
            </div>
            <div>
              <span className="text-[#6B7280]">Akademik Koç: </span>
              <strong>{coachProfile.full_name}</strong>
            </div>
            <div>
              <span className="text-[#6B7280]">Lig / XP: </span>
              <strong>
                {student.league} ({student.xp} XP)
              </strong>
            </div>
          </div>
        </section>

        {/* Section 3: Exam Profile & Targets */}
        <section className="print-section print-avoid-break space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
            3. Sınav Profili ve Hedef Özeti
          </h5>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Aktif Sınav Programı</div>
              <div className="font-bold text-[#111827]">
                {getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Hedef Kurum & Bölüm</div>
              <div className="font-bold text-[#111827]">
                {student.target_university
                  ? `${student.target_university}${
                      student.target_department ? ` — ${student.target_department}` : ''
                    }`
                  : 'Henüz girilmedi'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Hedef Puan / Sıralama</div>
              <div className="font-bold text-[#0F766E]">
                {student.target_score || 'Belirtilmedi'}
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: General Academic Summary */}
        <section className="print-section print-avoid-break space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
            4. Akademik Genel Değerlendirme Özeti
          </h5>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Deneme Sayısı & Ort.</div>
              <div className="font-bold text-[#111827]">
                {reportData.avgNet ? `${reportData.filteredExams.length} · ${reportData.avgNet} Net` : 'Veri yok'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Toplam Çalışma</div>
              <div className="font-bold text-[#111827]">
                {(reportData.totalMins / 60).toFixed(1)} saat ({reportData.totalMins} dk)
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Çözülen Soru</div>
              <div className="font-bold text-[#0F766E]">{reportData.totalQs} soru</div>
            </div>
            <div className="p-3 rounded-lg border border-[#E5E7EB]">
              <div className="text-[#6B7280] text-[11px]">Görev Tamamlama</div>
              <div className="font-bold text-[#0F766E]">
                {reportData.taskRate !== null ? `%${reportData.taskRate}` : 'Görev yok'}
              </div>
            </div>
          </div>
        </section>

        {/* Section 5: Exam Net Progression Chart */}
        <section className="print-section print-avoid-break space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
            5. Deneme Sınavı Gelişim Grafiği
          </h5>
          {reportData.filteredExams.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Seçili aralıkta deneme kaydı bulunmuyor.</p>
          ) : (
            <div className="space-y-2 pt-1 tabular-nums">
              {reportData.filteredExams.map((ex) => {
                const pct = Math.min(100, Math.max(6, Math.round((ex.total_net / maxNetScale) * 100)));
                return (
                  <div key={ex.id} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#111827]">
                        {ex.exam_name} ({ex.date})
                      </span>
                      <span className="font-bold text-[#0F766E]">
                        {ex.total_net} Net (Hedef: {ex.target_net})
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                      <div className="h-full bg-[#0F766E] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 6: Branch Exam Analysis */}
        <section className="print-section print-avoid-break space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
            6. Branş Bazlı Deneme Analizi Tablosu
          </h5>
          {!reportData.latestExam ? (
            <p className="text-xs text-[#6B7280]">Analiz edilecek deneme sınavı bulunmuyor.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                    <th className="py-1.5 pr-2">Branş ({EXAM_CONFIGS[reportData.latestExam.exam_family]?.shortLabel})</th>
                    <th className="py-1.5 px-2 text-center">Soru</th>
                    <th className="py-1.5 px-2 text-center">D</th>
                    <th className="py-1.5 px-2 text-center">Y</th>
                    <th className="py-1.5 px-2 text-center">B</th>
                    <th className="py-1.5 px-2 text-right">Net</th>
                    <th className="py-1.5 pl-2 text-right">Başarı</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {reportData.latestExam.branches.map((b) => (
                    <tr key={b.subjectId}>
                      <td className="py-1.5 pr-2 font-semibold text-[#111827]">{b.subjectName}</td>
                      <td className="py-1.5 px-2 text-center">{b.questionCount}</td>
                      <td className="py-1.5 px-2 text-center text-[#0F766E]">{b.correct}</td>
                      <td className="py-1.5 px-2 text-center text-[#DC2626]">{b.wrong}</td>
                      <td className="py-1.5 px-2 text-center">{b.empty}</td>
                      <td className="py-1.5 px-2 text-right font-bold text-[#0F766E]">{b.net}</td>
                      <td className="py-1.5 pl-2 text-right">%{b.accuracyPercent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Sections 7 & 8: Subject Breakdown & Study Rhythm */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="print-section print-avoid-break space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
              7. Ders Bazlı Çalışma & Soru Dağılımı
            </h5>
            {reportData.subjectRows.length === 0 ? (
              <p className="text-xs text-[#6B7280]">Veri bulunmuyor.</p>
            ) : (
              <div className="space-y-1.5 text-xs tabular-nums">
                {reportData.subjectRows.map((row) => (
                  <div key={row.name} className="flex justify-between py-1 border-b border-[#E5E7EB]">
                    <span className="font-semibold text-[#111827]">{row.name}</span>
                    <span>
                      {row.mins} dk · {row.qs} soru
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="print-section print-avoid-break space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
              8. Çalışma Düzeni Özeti
            </h5>
            <div className="text-xs space-y-1.5 tabular-nums">
              <p>
                Aktif çalışma yapılan gün sayısı: <strong>{reportData.activeDays} gün</strong>
              </p>
              <p>
                Kayıtlı çalışma oturumu: <strong>{reportData.filteredLogs.length} kayıt</strong>
              </p>
              <p>
                Kesintisiz çalışma serisi: <strong>{student.streak_days} gün</strong>
              </p>
            </div>
          </section>
        </div>

        {/* Sections 9 & 10: Task Discipline & Study Proofs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="print-section print-avoid-break space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
              9. Görev Tamamlama Disiplini
            </h5>
            <p className="text-xs text-[#6B7280] tabular-nums">
              {reportData.taskRate !== null
                ? `Toplam ${reportData.totalTasksCount} aktif görevden ${reportData.completedTasksCount} tanesi tamamlandı (%${reportData.taskRate}).`
                : 'Henüz görev atanmadı.'}
            </p>
          </section>

          <section className="print-section print-avoid-break space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
              10. Çalışma Kanıtları Özeti
            </h5>
            <p className="text-xs text-[#6B7280] tabular-nums">
              {proofs.length > 0
                ? `${proofs.length} kanıt yüklendi (${proofs.filter((p) => p.status === 'Onaylandı').length} onaylı, ${proofs.filter((p) => p.status === 'İnceleniyor').length} incelemede).`
                : 'Henüz çalışma kanıtı yüklenmedi.'}
            </p>
          </section>
        </div>

        {/* Section 11: Branch Teacher Evaluations */}
        <section className="print-section print-avoid-break space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
            11. Branş Öğretmenleri Değerlendirmeleri Özeti
          </h5>
          {branchEvaluations.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Henüz branş öğretmeni değerlendirmesi girilmedi.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {branchEvaluations.map((ev) => (
                <div key={ev.id} className="p-3 rounded-lg border border-[#E5E7EB] space-y-1">
                  <div className="font-bold text-[#111827]">
                    {ev.branch_name} ({ev.exam_scope_label})
                  </div>
                  <div className="text-[11px] text-[#6B7280]">
                    Öğretmen: {ev.teacher_name || 'Belirtilmedi'} · {ev.evaluated_at}
                  </div>
                  {ev.strengths && (
                    <div>
                      <strong>Güçlü:</strong> {ev.strengths}
                    </div>
                  )}
                  {ev.recommendations && (
                    <div>
                      <strong>Öneri:</strong> {ev.recommendations}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Sections 12, 13, 14, 15: Coach Evaluation, Strengths, Improvements, Recommendations */}
        <section className="print-section print-avoid-break space-y-3">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#111827] bg-[#F9FAFB] px-3.5 py-2 rounded-lg border border-[#E5E7EB]">
            12–15. Koç Değerlendirmesi, Güçlü Yönler, Gelişim Alanları ve Sonraki Dönem Hedefleri
          </h5>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-[#E5E7EB] md:col-span-2">
              <strong className="block text-[#111827] mb-1">12. Koç Genel Değerlendirmesi</strong>
              <p className="text-[#6B7280]">
                {coachEvaluation?.visible_summary || 'Henüz değerlendirilmedi.'}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#F0FDFA] border border-[#99F6E4]">
              <strong className="block text-[#0F766E] mb-1">13. Güçlü Yönler</strong>
              <p className="text-[#111827]">
                {coachEvaluation?.strengths ||
                  (reportData.strongBranches.length > 0
                    ? reportData.strongBranches.map((b) => `${b.subjectName} (%${b.accuracyPercent})`).join(', ')
                    : 'Veri bulunmuyor.')}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A]">
              <strong className="block text-[#B45309] mb-1">14. Gelişim Alanları</strong>
              <p className="text-[#111827]">
                {coachEvaluation?.improvement_areas ||
                  (reportData.weakBranches.length > 0
                    ? reportData.weakBranches.map((b) => `${b.subjectName} (%${b.accuracyPercent})`).join(', ')
                    : 'Veri bulunmuyor.')}
              </p>
            </div>
            <div className="p-3 rounded-lg border border-[#E5E7EB] md:col-span-2">
              <strong className="block text-[#111827] mb-1">
                15. Sonraki Dönem Hedefleri & Koç Önerileri
              </strong>
              <p className="text-[#6B7280]">
                {coachEvaluation?.next_term_targets || 'Henüz belirlenmedi.'}{' '}
                {coachEvaluation?.coach_recommendations
                  ? `— Öneri: ${coachEvaluation.coach_recommendations}`
                  : ''}
              </p>
            </div>
          </div>
        </section>

        {/* Section 16: Optional Parent Meeting Summary */}
        {includeParentMeetings && (
          <section className="print-section print-avoid-break space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg px-3 py-1.5 text-[#111827]">
              16. Veli Görüşme Özeti (Koç Onayı ile Eklendi)
            </h5>
            {reportData.latestMeeting ? (
              <div className="p-3 rounded-lg border border-[#E5E7EB] text-xs space-y-1">
                <div>
                  <strong>
                    {reportData.latestMeeting.meeting_date} {reportData.latestMeeting.meeting_time}
                  </strong>{' '}
                  {reportData.latestMeeting.parent_name?.trim()
                    ? `· ${reportData.latestMeeting.parent_name}${
                        reportData.latestMeeting.parent_relation
                          ? ` (${reportData.latestMeeting.parent_relation})`
                          : ''
                      } `
                    : ''}
                  · {reportData.latestMeeting.method}
                </div>
                <div>
                  <strong>Konu:</strong> {reportData.latestMeeting.purpose}
                </div>
                {reportData.latestMeeting.agreed_decisions && (
                  <div>
                    <strong>Kararlar:</strong> {reportData.latestMeeting.agreed_decisions}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#6B7280]">Kayıtlı veli görüşmesi bulunmuyor.</p>
            )}
          </section>
        )}

        {/* Section 17: Signature Block */}
        <footer className="print-section print-avoid-break pt-4 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-[#E5E7EB] space-y-6">
            <div>
              <strong className="text-[#111827] block">Sorumlu Akademik Koç</strong>
              <span className="text-[#6B7280]">{coachProfile.full_name} · {coachProfile.title}</span>
            </div>
            <div className="pt-4 border-t border-dashed border-[#D1D5DB] text-[11px] text-[#6B7280]">
              Tarih / İmza
            </div>
          </div>
          <div className="p-4 rounded-xl border border-[#E5E7EB] space-y-6">
            <div>
              <strong className="text-[#111827] block">Veli Onay ve Bilgilendirme İmzası</strong>
              <span className="text-[#6B7280]">Öğrenci: {student.full_name}</span>
            </div>
            <div className="pt-4 border-t border-dashed border-[#D1D5DB] text-[11px] text-[#6B7280]">
              Ad Soyad / Tarih / İmza
            </div>
          </div>
        </footer>
      </article>

      <PdfPreviewModal
        isOpen={previewState.isOpen}
        onClose={() => setPreviewState((prev) => ({ ...prev, isOpen: false }))}
        title={previewState.title}
        fileName={previewState.fileName}
        blob={previewState.blob}
        onFeedback={(msg) => {
          setStatusMessage(msg);
          setTimeout(() => setStatusMessage(null), 4000);
        }}
      />
    </div>
  );
}
