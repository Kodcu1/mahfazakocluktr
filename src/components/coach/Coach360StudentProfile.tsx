import { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Lock,
  Eye,
  Database,
  CheckCircle2,
  GraduationCap,
  Users,
  Sparkles,
  Target,
  Clock,
  BookOpen,
  ClipboardCheck,
  FileCheck2,
  TrendingUp,
  Award,
  Save,
  ChevronDown,
  FileText,
  Printer,
} from 'lucide-react';
import {
  BranchTeacherEvaluation,
  CoachProfile,
  CoachStudentEvaluation,
  ExamResult,
  ParentMeeting,
  PomodoroSession,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import { getExamProfileSummaryLabel } from '../../config/exams';
import {
  downloadCoachPdfReport,
  generateVerifiedPdfBlob,
  MahfazaPdfReportType,
  printPdfBlobSafely,
} from '../../services/coachPdfExportService';
import { PdfPreviewModal } from '../common/PdfPreviewModal';
import type { MeetingsCenterTab } from './CoachMeetingsEvaluationCenter';

interface Coach360StudentProfileProps {
  student: StudentProfile;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions?: PomodoroSession[];
  branchEvaluations: BranchTeacherEvaluation[];
  parentMeetings: ParentMeeting[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  hasCoachEvalTable?: boolean;
  onSaveCoachEvaluation?: (evalData: CoachStudentEvaluation) => void;
  onJumpToCoachSection?: (
    section: 'gorusmeler' | 'raporlar' | 'denemeler' | 'calismalar',
    subTab?: MeetingsCenterTab
  ) => void;
}

export function Coach360StudentProfile({
  student,
  coachProfile,
  tasks,
  exams,
  studyLogs,
  proofs,
  pomodoroSessions = [],
  branchEvaluations,
  parentMeetings,
  coachEvaluation,
  studentSelfEvaluation,
  hasCoachEvalTable = false,
  onSaveCoachEvaluation,
  onJumpToCoachSection,
}: Coach360StudentProfileProps) {
  const [privateNote, setPrivateNote] = useState(coachEvaluation?.private_note || '');
  const [visibleSummary, setVisibleSummary] = useState(coachEvaluation?.visible_summary || '');
  const [strengths, setStrengths] = useState(coachEvaluation?.strengths || '');
  const [improvementAreas, setImprovementAreas] = useState(coachEvaluation?.improvement_areas || '');
  const [nextTermTargets, setNextTermTargets] = useState(coachEvaluation?.next_term_targets || '');
  const [coachRecommendations, setCoachRecommendations] = useState(
    coachEvaluation?.coach_recommendations || ''
  );
  const [sharedWithStudent, setSharedWithStudent] = useState(
    Boolean(coachEvaluation?.shared_with_student)
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [showPdfMenu, setShowPdfMenu] = useState(false);
  const [previewState, setPreviewState] = useState<{
    isOpen: boolean;
    title: string;
    fileName: string;
    blob: Blob | null;
  }>({ isOpen: false, title: '', fileName: '', blob: null });

  useEffect(() => {
    if (coachEvaluation) {
      setPrivateNote(coachEvaluation.private_note || '');
      setVisibleSummary(coachEvaluation.visible_summary || '');
      setStrengths(coachEvaluation.strengths || '');
      setImprovementAreas(coachEvaluation.improvement_areas || '');
      setNextTermTargets(coachEvaluation.next_term_targets || '');
      setCoachRecommendations(coachEvaluation.coach_recommendations || '');
      setSharedWithStudent(Boolean(coachEvaluation.shared_with_student));
    }
  }, [coachEvaluation]);

  const metrics = useMemo(() => {
    const sortedExams = [...exams].sort((a, b) => a.date.localeCompare(b.date));
    const latestExam = sortedExams[sortedExams.length - 1] || null;
    const prevExam = sortedExams.length >= 2 ? sortedExams[sortedExams.length - 2] : null;
    const examDelta =
      latestExam && prevExam
        ? Math.round((latestExam.total_net - prevExam.total_net) * 100) / 100
        : null;
    const avgNet =
      sortedExams.length > 0
        ? (sortedExams.reduce((acc, e) => acc + e.total_net, 0) / sortedExams.length).toFixed(2)
        : null;

    const totalStudyMins = studyLogs.reduce((acc, l) => acc + l.duration_minutes, 0);
    const totalQuestions = studyLogs.reduce((acc, l) => acc + l.solved_questions, 0);
    const totalCorrect = studyLogs.reduce((acc, l) => acc + (l.correct_count || 0), 0);
    const totalWrong = studyLogs.reduce((acc, l) => acc + (l.wrong_count || 0), 0);
    const totalEmpty = studyLogs.reduce((acc, l) => acc + (l.empty_count || 0), 0);
    const hasDybData = studyLogs.some(
      (l) => typeof l.correct_count === 'number' || typeof l.wrong_count === 'number'
    );

    const activeDays = new Set(studyLogs.map((l) => l.date)).size;
    const approvedLogs = studyLogs.filter((l) => l.review_status === 'Onaylandı').length;

    const nonCancelledTasks = tasks.filter((t) => t.status !== 'İptal edildi');
    const completedTasks = nonCancelledTasks.filter(
      (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
    );
    const taskPct =
      nonCancelledTasks.length > 0
        ? Math.round((completedTasks.length / nonCancelledTasks.length) * 100)
        : null;

    const approvedProofs = proofs.filter((p) => p.status === 'Onaylandı').length;
    const pendingProofs = proofs.filter((p) => p.status === 'İnceleniyor').length;

    const completedPomodoros = pomodoroSessions.filter((p) => p.completed);
    const pomoMinutes = completedPomodoros.reduce((acc, p) => acc + p.actual_minutes, 0);

    const subjectMap = new Map<string, { mins: number; qs: number; count: number }>();
    studyLogs.forEach((l) => {
      const prev = subjectMap.get(l.subject) || { mins: 0, qs: 0, count: 0 };
      subjectMap.set(l.subject, {
        mins: prev.mins + l.duration_minutes,
        qs: prev.qs + l.solved_questions,
        count: prev.count + 1,
      });
    });

    return {
      sortedExams,
      latestExam,
      examDelta,
      avgNet,
      totalStudyMins,
      totalQuestions,
      totalCorrect,
      totalWrong,
      totalEmpty,
      hasDybData,
      activeDays,
      approvedLogs,
      completedTasksCount: completedTasks.length,
      totalTasksCount: nonCancelledTasks.length,
      taskPct,
      approvedProofs,
      pendingProofs,
      completedPomodoroCount: completedPomodoros.length,
      pomoMinutes,
      subjectEntries: Array.from(subjectMap.entries()).slice(0, 4),
    };
  }, [exams, studyLogs, tasks, proofs, pomodoroSessions]);

  const buildPdfPayload = (
    reportType: MahfazaPdfReportType,
    opts?: { blankBranchForm?: boolean }
  ) => ({
    student,
    coachProfile,
    tasks,
    exams,
    studyLogs,
    proofs,
    pomodoroSessions,
    branchEvaluations,
    coachEvaluation,
    studentSelfEvaluation,
    parentMeetings,
    includeParentMeetingsInReport: reportType === '360_profile',
    blankBranchForm: opts?.blankBranchForm,
  });

  const handleDownloadPdf = async (
    reportType: MahfazaPdfReportType,
    opts?: { blankBranchForm?: boolean }
  ) => {
    setShowPdfMenu(false);
    setPdfNotice('Birleşik PDF hazırlanıyor...');
    const res = await downloadCoachPdfReport(reportType, buildPdfPayload(reportType, opts));
    if (res.ok) {
      setPdfNotice(`"${res.fileName}" başarıyla indirildi.`);
      setTimeout(() => setPdfNotice(null), 4000);
    }
  };

  const handlePreviewPdf = async (
    reportType: MahfazaPdfReportType,
    opts?: { blankBranchForm?: boolean }
  ) => {
    setShowPdfMenu(false);
    setPdfNotice('PDF önizleme hazırlanıyor...');
    try {
      const { blob, fileName, title } = await generateVerifiedPdfBlob(
        reportType,
        buildPdfPayload(reportType, opts)
      );
      setPdfNotice(null);
      setPreviewState({ isOpen: true, title, fileName, blob });
    } catch {
      setPdfNotice('PDF önizleme oluşturulamadı; lütfen indirerek görüntüleyin.');
      setTimeout(() => setPdfNotice(null), 4000);
    }
  };

  const handlePrintPdf = async (reportType: MahfazaPdfReportType) => {
    setShowPdfMenu(false);
    setPdfNotice('Yazdırma belgesi hazırlanıyor...');
    try {
      const { blob, fileName } = await generateVerifiedPdfBlob(
        reportType,
        buildPdfPayload(reportType)
      );
      const printRes = printPdfBlobSafely(blob, fileName);
      setPdfNotice(
        printRes.printed
          ? 'Yazdırma penceresi açıldı.'
          : `Mobil tarayıcınızda yazdırma yerine "${fileName}" indirildi.`
      );
      setTimeout(() => setPdfNotice(null), 4000);
    } catch {
      setPdfNotice('Yazdırma başlatılamadı.');
      setTimeout(() => setPdfNotice(null), 4000);
    }
  };

  const handleSaveEvaluation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCoachEvaluation) return;
    const payload: CoachStudentEvaluation = {
      student_id: student.id,
      private_note: privateNote.trim(),
      visible_summary: visibleSummary.trim(),
      strengths: strengths.trim(),
      improvement_areas: improvementAreas.trim(),
      next_term_targets: nextTermTargets.trim(),
      coach_recommendations: coachRecommendations.trim(),
      shared_with_student: sharedWithStudent,
      updated_at: new Date().toISOString().split('T')[0],
      updated_by: coachProfile.full_name,
    };
    onSaveCoachEvaluation(payload);
    setSaveNotice(
      sharedWithStudent
        ? 'Koç değerlendirmesi kaydedildi ve öğrenci paneline paylaşıldı (özel not gizli tutuldu).'
        : 'Koç değerlendirmesi kaydedildi (öğrenciye paylaşım kapalı).'
    );
    setTimeout(() => setSaveNotice(null), 4500);
  };

  const sortedMeetings = useMemo(
    () => [...parentMeetings].sort((a, b) => b.meeting_date.localeCompare(a.meeting_date)),
    [parentMeetings]
  );

  const pdfMenuOptions: Array<{
    id: string;
    label: string;
    desc: string;
    type: MahfazaPdfReportType;
    blank?: boolean;
  }> = [
    {
      id: 'all',
      label: '1. Tüm Öğrenci Raporu (Birleşik 360° PDF)',
      desc: 'Kapak + Akademik + Denemeler + Çalışmalar + Veli & Branş Görüşmeleri + İmzalar',
      type: '360_profile',
    },
    {
      id: 'academic',
      label: '2. Yalnızca Akademik Rapor',
      desc: 'Akademik özet, denemeler, branşlar, çalışma kayıtları ve koç değerlendirmesi',
      type: 'academic_report',
    },
    {
      id: 'meetings',
      label: '3. Yalnızca Veli ve Branş Görüşmeleri',
      desc: 'Veli görüşme kayıtları + branş öğretmeni değerlendirmeleri birleşik PDF',
      type: 'meetings_bundle',
    },
    {
      id: 'exams',
      label: '4. Yalnızca Deneme Analizi',
      desc: 'Net gelişim grafiği ve branş bazlı doğruluk tablosu',
      type: 'exam_analysis',
    },
    {
      id: 'logs',
      label: '5. Yalnızca Çalışma Kayıtları',
      desc: 'Tarih, konu, soru ve koç inceleme dökümü',
      type: 'study_logs',
    },
    {
      id: 'blank_branch',
      label: '6. Boş Branş Öğretmeni Değerlendirme Formu',
      desc: 'El ile doldurulabilir yazdırılabilir değerlendirme formu',
      type: 'branch_teacher_form',
      blank: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Warm Editorial 360° Student Dossier Header */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <UserAvatar
              src={student.avatar_url}
              name={student.full_name}
              size="xl"
              ringClassName="border-2 border-[#99F6E4]"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#0F766E] font-semibold">
                <span>360° ÖĞRENCİ GELİŞİM DOSYASI</span>
                <span className="text-[#D1D5DB]">·</span>
                <span className="text-[#6B7280] font-mono">
                  No: {student.student_number || student.id}
                </span>
                <span className="text-[#D1D5DB]">·</span>
                <span className="text-[#6B7280]">@{student.username}</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold text-[#111827] truncate">
                {student.full_name}
              </h3>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280]">
                <span className="font-semibold text-[#111827]">
                  {getExamProfileSummaryLabel(student.exam_type, student.ayt_field)}
                </span>
                {student.grade_level && <span>· {student.grade_level}</span>}
                <span>· {student.email}</span>
                {student.joined_at && <span>· Kayıt: {student.joined_at}</span>}
              </div>
              <p className="text-xs text-[#6B7280] truncate">
                Hedef:{' '}
                <strong className="text-[#111827]">
                  {student.target_university
                    ? `${student.target_university}${
                        student.target_department ? ` — ${student.target_department}` : ''
                      }`
                    : 'Henüz belirtilmedi'}
                </strong>{' '}
                · Koç: {coachProfile.full_name} · {student.league} Lig ({student.xp} XP)
              </p>
            </div>
          </div>

          {/* Unified Single Master PDF CTA + Preview + Print + 6-Option Selector */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => void handleDownloadPdf('360_profile')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shadow-2xs"
            >
              <Download className="w-4 h-4 shrink-0" />
              360° PDF İndir
            </button>

            <button
              type="button"
              onClick={() => void handlePreviewPdf('360_profile')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#F0FDFA] border border-[#E5E7EB] text-[#0F766E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Eye className="w-4 h-4 shrink-0" />
              Önizle
            </button>

            <button
              type="button"
              onClick={() => void handlePrintPdf('360_profile')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-4 h-4 text-[#0F766E] shrink-0" />
              Yazdır
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowPdfMenu((prev) => !prev)}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileText className="w-4 h-4 text-[#0F766E]" />
                Diğer PDF Seçenekleri
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />
              </button>

              {showPdfMenu && (
                <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] sm:w-96 bg-white rounded-2xl border border-[#E5E7EB] shadow-xl z-30 p-2 space-y-1">
                  {pdfMenuOptions.map((opt) => (
                    <div
                      key={opt.id}
                      className="px-3 py-2.5 rounded-xl hover:bg-[#F9FAFB] transition space-y-1.5"
                    >
                      <div className="text-xs font-semibold text-[#111827]">{opt.label}</div>
                      <div className="text-[11px] text-[#6B7280]">{opt.desc}</div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePreviewPdf(opt.type, { blankBranchForm: opt.blank })
                          }
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-[11px] font-semibold text-[#0F766E] inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> Önizle
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadPdf(opt.type, { blankBranchForm: opt.blank })
                          }
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> İndir
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {pdfNotice && (
          <div className="px-4 py-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{pdfNotice}</span>
          </div>
        )}
      </div>

      {/* Zero Fabricated Composite Score Notice */}
      <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-2xl px-4 py-3 text-xs text-[#111827] flex items-center gap-2.5">
        <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0" />
        <span>
          <strong>Şeffaf Veri İlkesi:</strong> Aşağıdaki 14 gelişim boyutu yalnızca gerçek kayıtlardan
          hesaplanır; sahte bileşik puan üretilmez. Kaydı bulunmayan alanlar açıkça{' '}
          <em>"Veri bulunmuyor"</em> veya <em>"Henüz değerlendirilmedi"</em> olarak gösterilir.
        </span>
      </div>

      {/* 14-Dimension Compact Equal-Height Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 tabular-nums">
        {/* 1. Akademik Başarı */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#0F766E]">
            <span className="flex items-center gap-1.5">
              <Award className="w-4 h-4" /> 1. Akademik Başarı
            </span>
            {onJumpToCoachSection && (
              <button
                type="button"
                onClick={() => onJumpToCoachSection('denemeler')}
                className="text-[11px] hover:underline"
              >
                Detay
              </button>
            )}
          </div>
          {metrics.latestExam ? (
            <div>
              <div className="text-xl font-extrabold text-[#111827]">
                {metrics.latestExam.total_net} Net
              </div>
              <p className="text-xs text-[#6B7280] mt-1">
                Son deneme: {metrics.latestExam.exam_name} · Ort: {metrics.avgNet} Net (
                {metrics.sortedExams.length} deneme)
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Veri bulunmuyor (henüz deneme kaydı yok).</p>
          )}
        </div>

        {/* 2. Branş Bazlı Performans */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
            <span className="flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#0F766E]" /> 2. Branş Bazlı Performans
            </span>
          </div>
          {metrics.subjectEntries.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Veri bulunmuyor (çalışma kaydı girilmedi).</p>
          ) : (
            <div className="space-y-1 text-xs">
              {metrics.subjectEntries.map(([subj, v]) => (
                <div key={subj} className="flex justify-between">
                  <span className="font-semibold text-[#111827]">{subj}</span>
                  <span className="text-[#6B7280]">
                    {v.mins} dk · {v.qs} soru
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Deneme Gelişimi */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#0F766E]">
            <span className="flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" /> 3. Deneme Gelişimi
            </span>
          </div>
          {metrics.sortedExams.length >= 2 && metrics.examDelta !== null ? (
            <div>
              <div
                className={`text-xl font-extrabold ${
                  metrics.examDelta >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                }`}
              >
                {metrics.examDelta >= 0 ? `+${metrics.examDelta}` : metrics.examDelta} Net Fark
              </div>
              <p className="text-xs text-[#6B7280] mt-1">Son iki deneme arasındaki net değişimi</p>
            </div>
          ) : metrics.sortedExams.length === 1 ? (
            <p className="text-xs text-[#6B7280]">
              1 deneme kayıtlı ({metrics.sortedExams[0].total_net} Net). Gelişim farkı için 2.
              deneme bekleniyor.
            </p>
          ) : (
            <p className="text-xs text-[#6B7280]">Veri bulunmuyor.</p>
          )}
        </div>

        {/* 4. Çalışma Disiplini */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="text-xs font-bold text-[#111827]">4. Çalışma Disiplini</div>
          <div>
            <div className="text-xl font-extrabold text-[#111827]">{student.streak_days} Gün Seri</div>
            <p className="text-xs text-[#6B7280] mt-1">
              {studyLogs.length > 0
                ? `${metrics.approvedLogs} / ${studyLogs.length} çalışma kaydı koç onaylı`
                : 'Çalışma kaydı henüz bulunmuyor'}
            </p>
          </div>
        </div>

        {/* 5. Günlük/Haftalık Çalışma Düzeni */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
            <span>5. Günlük / Haftalık Çalışma Düzeni</span>
            {onJumpToCoachSection && (
              <button
                type="button"
                onClick={() => onJumpToCoachSection('calismalar')}
                className="text-[11px] text-[#0F766E] hover:underline"
              >
                İncele
              </button>
            )}
          </div>
          {studyLogs.length > 0 ? (
            <div>
              <div className="text-xl font-extrabold text-[#0F766E]">
                {(metrics.totalStudyMins / 60).toFixed(1)} Saat
              </div>
              <p className="text-xs text-[#6B7280] mt-1">
                {metrics.activeDays} aktif gün · {metrics.totalStudyMins} dk toplam çalışma
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Veri bulunmuyor.</p>
          )}
        </div>

        {/* 6. Soru Çözüm Performansı */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="text-xs font-bold text-[#111827]">6. Soru Çözüm Performansı</div>
          {metrics.totalQuestions > 0 ? (
            <div>
              <div className="text-xl font-extrabold text-[#111827]">
                {metrics.totalQuestions} Soru
              </div>
              <p className="text-xs text-[#6B7280] mt-1">
                {metrics.hasDybData
                  ? `${metrics.totalCorrect}D / ${metrics.totalWrong}Y / ${metrics.totalEmpty}B`
                  : 'Detaylı D/Y/B dağılımı henüz girilmedi'}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Veri bulunmuyor.</p>
          )}
        </div>

        {/* 7. Görev Tamamlama */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
            <ClipboardCheck className="w-4 h-4" /> 7. Görev Tamamlama
          </div>
          {metrics.taskPct !== null ? (
            <div>
              <div className="text-xl font-extrabold text-[#0F766E]">%{metrics.taskPct}</div>
              <p className="text-xs text-[#6B7280] mt-1">
                {metrics.completedTasksCount} / {metrics.totalTasksCount} aktif görev tamamlandı
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Henüz görev atanmadı.</p>
          )}
        </div>

        {/* 8. Çalışma Kanıtları */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#111827]">
            <FileCheck2 className="w-4 h-4 text-[#0F766E]" /> 8. Çalışma Kanıtları
          </div>
          {proofs.length > 0 ? (
            <div>
              <div className="text-xl font-extrabold text-[#111827]">{proofs.length} Kanıt</div>
              <p className="text-xs text-[#6B7280] mt-1">
                {metrics.approvedProofs} onaylı · {metrics.pendingProofs} incelemede
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Henüz çalışma kanıtı yüklenmedi.</p>
          )}
        </div>

        {/* 9. Hedef Takibi */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#D97706]">
            <Target className="w-4 h-4" /> 9. Hedef Takibi
          </div>
          <div>
            <div className="text-sm font-bold text-[#111827] truncate">
              {student.target_university || 'Hedef kurum belirtilmedi'}
            </div>
            <p className="text-xs text-[#6B7280] mt-1">
              {student.target_department || 'Bölüm belirtilmedi'} · Hedef Puan:{' '}
              {student.target_score || '—'}
            </p>
          </div>
        </div>

        {/* 10. Zaman Yönetimi (Odak Oturumları) */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
            <Clock className="w-4 h-4" /> 10. Zaman Yönetimi (Odak Odası)
          </div>
          {metrics.completedPomodoroCount > 0 ? (
            <div>
              <div className="text-xl font-extrabold text-[#111827]">{metrics.pomoMinutes} dk</div>
              <p className="text-xs text-[#6B7280] mt-1">
                {metrics.completedPomodoroCount} tamamlanmış Pomodoro odak oturumu
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Henüz Odak Odası oturumu kaydedilmedi.</p>
          )}
        </div>

        {/* 12. Branş Öğretmeni Görüşmeleri Özeti */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
            <span className="flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-[#0F766E]" /> 12. Branş Öğretmenleri
            </span>
            {onJumpToCoachSection && (
              <button
                type="button"
                onClick={() => onJumpToCoachSection('gorusmeler', 'branch')}
                className="text-[11px] font-semibold text-[#0F766E] hover:underline"
              >
                Görüşmeleri Aç
              </button>
            )}
          </div>
          {branchEvaluations.length > 0 ? (
            <div>
              <div className="text-xl font-extrabold text-[#0F766E]">
                {branchEvaluations.length} Değerlendirme
              </div>
              <p className="text-xs text-[#6B7280] truncate mt-1">
                Son: {branchEvaluations[0].branch_name} ({branchEvaluations[0].teacher_name || 'Öğretmen'})
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Henüz değerlendirilmedi.</p>
          )}
        </div>

        {/* 13. Veli Görüşme Geçmişi Özeti (STRICTLY COACH-ONLY) */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 h-full flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
            <span className="flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#0F766E]" /> 13. Veli Görüşme Geçmişi
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7280]">
              <Lock className="w-3 h-3 text-[#0F766E]" /> Koç Özel
            </span>
          </div>
          {sortedMeetings.length > 0 ? (
            <div>
              <div className="text-xl font-extrabold text-[#111827]">
                {sortedMeetings.length} Görüşme
              </div>
              <p className="text-xs text-[#6B7280] truncate mt-1">
                Son: {sortedMeetings[0].meeting_date} ·{' '}
                {sortedMeetings[0].parent_name?.trim() || sortedMeetings[0].purpose || 'Görüşme'} (
                {sortedMeetings[0].status})
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">Henüz veli görüşme kaydı bulunmuyor.</p>
          )}
          {onJumpToCoachSection && (
            <button
              type="button"
              onClick={() => onJumpToCoachSection('gorusmeler', 'parent')}
              className="text-[11px] font-semibold text-[#0F766E] hover:underline self-start"
            >
              Görüşme ve Değerlendirme Merkezi →
            </button>
          )}
        </div>
      </div>

      {/* Dimension 11: Coach Evaluation Form (Private vs Shared Split) */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-base text-[#111827]">
              11. Koç Akademik Değerlendirmesi ve Dönem Hedefleri
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Özel koç notu yalnızca size görünür; öğrenci ile paylaşım anahtarı açık olduğunda yalnızca
              paylaşılabilir özet ve öneriler öğrenci paneline yansır.
            </p>
          </div>
          {coachEvaluation?.updated_at && (
            <span className="text-[11px] font-mono text-[#6B7280]">
              Son güncelleme: {coachEvaluation.updated_at}
            </span>
          )}
        </div>

        {!hasCoachEvalTable && (
          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#111827]">
            <Database className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <span>
              <strong>Veritabanı Durumu:</strong> Supabase üzerinde{' '}
              <code className="font-mono bg-[#F3F4F6] px-1 rounded">coach_evaluations</code> tablosu
              henüz bulunmadığından değerlendirmeler oturum içi senkronize edilir ve anlık PDF çıktısına
              yansıtılır.
            </span>
          </div>
        )}

        <form onSubmit={handleSaveEvaluation} className="space-y-4">
          <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2">
            <label className="text-xs font-bold text-[#D97706] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Koçun Özel Notu (Yalnızca Koç Görür — Öğrenci ve Veli Raporuna ASLA Aktarılmaz)
            </label>
            <textarea
              rows={2}
              value={privateNote}
              onChange={(e) => setPrivateNote(e.target.value)}
              placeholder="Sadece koç takibi için gizli gözlemler, risk sinyalleri veya iç notlar..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#FDE68A] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-[#111827] flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-[#0F766E]" /> Öğrenci / Veli İle Paylaşılabilir Genel
                Özet
              </label>
              <textarea
                rows={2}
                value={visibleSummary}
                onChange={(e) => setVisibleSummary(e.target.value)}
                placeholder="Öğrencinin mevcut dönemdeki akademik gidişatı hakkında genel koç yorumu..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827]">Güçlü Yönler</label>
              <textarea
                rows={2}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Öğrencinin öne çıkan güçlü yönleri..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827]">Geliştirilmesi Gereken Alanlar</label>
              <textarea
                rows={2}
                value={improvementAreas}
                onChange={(e) => setImprovementAreas(e.target.value)}
                placeholder="Odaklanılması gereken konu/beceri eksikleri..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827]">Sonraki Dönem Hedefleri</label>
              <textarea
                rows={2}
                value={nextTermTargets}
                onChange={(e) => setNextTermTargets(e.target.value)}
                placeholder="Önümüzdeki 2–4 hafta için net/konu hedefleri..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827]">Koç Önerileri</label>
              <textarea
                rows={2}
                value={coachRecommendations}
                onChange={(e) => setCoachRecommendations(e.target.value)}
                placeholder="Kaynak, soru çözüm hızı ve tekrar önerileri..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#E5E7EB]">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827] cursor-pointer">
              <input
                type="checkbox"
                checked={sharedWithStudent}
                onChange={(e) => setSharedWithStudent(e.target.checked)}
                className="w-4 h-4 accent-[#0F766E] rounded"
              />
              <span>Paylaşılabilir özeti ve önerileri öğrenci panelinde göster</span>
            </label>

            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Save className="w-4 h-4" /> Koç Değerlendirmesini Kaydet
            </button>
          </div>

          {saveNotice && (
            <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}
        </form>
      </div>

      {/* Dimension 14: Student Self-Evaluation View (Read-only for Coach) */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-bold text-base text-[#111827]">
            14. Öğrencinin Kendi Öz Değerlendirmesi
          </h4>
          {studentSelfEvaluation?.updated_at && (
            <span className="text-[11px] font-mono text-[#6B7280]">
              {studentSelfEvaluation.updated_at}
            </span>
          )}
        </div>

        {!studentSelfEvaluation ||
        (!studentSelfEvaluation.study_satisfaction &&
          !studentSelfEvaluation.strong_feelings &&
          !studentSelfEvaluation.struggle_areas &&
          !studentSelfEvaluation.weekly_goal) ? (
          <p className="text-xs text-[#6B7280]">
            Henüz değerlendirilmedi — öğrenci henüz panelinden öz değerlendirme girişi yapmadı.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
              <div className="text-[11px] text-[#6B7280]">Çalışma Memnuniyeti</div>
              <div className="font-bold text-sm text-[#0F766E] mt-0.5">
                {studentSelfEvaluation.study_satisfaction
                  ? `${studentSelfEvaluation.study_satisfaction} / 5`
                  : 'Henüz puanlanmadı'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
              <div className="text-[11px] text-[#6B7280]">Öğrencinin Haftalık Hedefi</div>
              <div className="font-semibold text-[#111827] mt-0.5">
                {studentSelfEvaluation.weekly_goal || 'Belirtilmedi'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4]">
              <div className="text-[11px] font-semibold text-[#0F766E]">Güçlü Hissettiği Alanlar</div>
              <div className="text-[#111827] mt-0.5">
                {studentSelfEvaluation.strong_feelings || 'Belirtilmedi'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
              <div className="text-[11px] font-semibold text-[#D97706]">Zorlandığı Alanlar</div>
              <div className="text-[#111827] mt-0.5">
                {studentSelfEvaluation.struggle_areas || 'Belirtilmedi'}
              </div>
            </div>
            {studentSelfEvaluation.reflection_note && (
              <div className="sm:col-span-2 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[11px] text-[#6B7280]">Öğrenci Notu</div>
                <div className="text-[#111827] mt-0.5">{studentSelfEvaluation.reflection_note}</div>
              </div>
            )}
          </div>
        )}
      </div>

      <PdfPreviewModal
        isOpen={previewState.isOpen}
        onClose={() => setPreviewState((prev) => ({ ...prev, isOpen: false }))}
        title={previewState.title}
        fileName={previewState.fileName}
        blob={previewState.blob}
        onFeedback={(msg) => {
          setPdfNotice(msg);
          setTimeout(() => setPdfNotice(null), 4000);
        }}
      />
    </div>
  );
}
