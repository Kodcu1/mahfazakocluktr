import { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Target,
  Award,
  Clock,
  CheckCircle2,
  GraduationCap,
  ShieldCheck,
  Save,
  Database,
  Sparkles,
  LineChart as LineChartIcon,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  BranchTeacherEvaluation,
  CoachStudentEvaluation,
  ExamFamily,
  ExamResult,
  FeatureKey,
  PomodoroSession,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
  XpTransaction,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import { getExamProfileSummaryLabel } from '../../config/exams';
import { SemesterMilestonesCard } from '../SemesterMilestonesCard';
import { computeAcademicLevel } from '../../config/leagueAndXpConfig';

interface StudentDevelopmentOverviewProps {
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs?: StudyProof[];
  pomodoroSessions: PomodoroSession[];
  xpTransactions?: XpTransaction[];
  branchEvaluations: BranchTeacherEvaluation[];
  sharedCoachEvaluation?: Omit<CoachStudentEvaluation, 'private_note'> | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  hasSelfEvalTable?: boolean;
  onGuardFeature?: (featureKey: FeatureKey, currentUsage?: number) => boolean;
  onSaveSelfEvaluation: (selfEval: StudentSelfEvaluation) => void;
}

export function StudentDevelopmentOverview({
  student,
  tasks,
  exams,
  studyLogs,
  proofs = [],
  pomodoroSessions,
  xpTransactions = [],
  branchEvaluations,
  sharedCoachEvaluation,
  studentSelfEvaluation,
  hasSelfEvalTable = false,
  onGuardFeature,
  onSaveSelfEvaluation,
}: StudentDevelopmentOverviewProps) {
  const [satisfaction, setSatisfaction] = useState<1 | 2 | 3 | 4 | 5 | null>(
    studentSelfEvaluation?.study_satisfaction ?? null
  );
  const [strongFeelings, setStrongFeelings] = useState(
    studentSelfEvaluation?.strong_feelings || ''
  );
  const [struggleAreas, setStruggleAreas] = useState(
    studentSelfEvaluation?.struggle_areas || ''
  );
  const [weeklyGoal, setWeeklyGoal] = useState(studentSelfEvaluation?.weekly_goal || '');
  const [reflectionNote, setReflectionNote] = useState(
    studentSelfEvaluation?.reflection_note || ''
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [selectedFamily, setSelectedFamily] = useState<'all' | ExamFamily>('all');
  const [recentWindow, setRecentWindow] = useState<'5' | '10' | 'all'>('10');

  useEffect(() => {
    if (studentSelfEvaluation) {
      setSatisfaction(studentSelfEvaluation.study_satisfaction ?? null);
      setStrongFeelings(studentSelfEvaluation.strong_feelings || '');
      setStruggleAreas(studentSelfEvaluation.struggle_areas || '');
      setWeeklyGoal(studentSelfEvaluation.weekly_goal || '');
      setReflectionNote(studentSelfEvaluation.reflection_note || '');
    }
  }, [studentSelfEvaluation]);

  const availableFamilies = useMemo(() => {
    const set = new Set<ExamFamily>();
    exams.forEach((ex) => {
      if (ex.exam_family) set.add(ex.exam_family);
    });
    return Array.from(set);
  }, [exams]);

  useEffect(() => {
    if (selectedFamily !== 'all' && !availableFamilies.includes(selectedFamily)) {
      setSelectedFamily('all');
    }
  }, [availableFamilies, selectedFamily]);

  const formatNetVal = (value: number) => {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2);
  };

  const recentTrendData = useMemo(() => {
    const filtered =
      selectedFamily === 'all'
        ? exams
        : exams.filter((e) => e.exam_family === selectedFamily);
    if (filtered.length === 0) return [];

    const chronological = [...filtered].sort((a, b) => {
      const dDiff = a.date.localeCompare(b.date);
      if (dDiff !== 0) return dDiff;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    const sliced =
      recentWindow === '5'
        ? chronological.slice(-5)
        : recentWindow === '10'
        ? chronological.slice(-10)
        : chronological;

    const months = [
      'Oca',
      'Şub',
      'Mar',
      'Nis',
      'May',
      'Haz',
      'Tem',
      'Ağu',
      'Eyl',
      'Eki',
      'Kas',
      'Ara',
    ];
    const dateCounts = new Map<string, number>();
    sliced.forEach((ex) => {
      const k = ex.date || '';
      dateCounts.set(k, (dateCounts.get(k) || 0) + 1);
    });
    const dateSeen = new Map<string, number>();

    return sliced.map((exam, idx) => {
      let baseDateLabel = exam.date;
      if (exam.date) {
        const parts = exam.date.split('-');
        if (parts.length === 3) {
          const day = parseInt(parts[2], 10);
          const monthIdx = parseInt(parts[1], 10) - 1;
          if (!Number.isNaN(day) && monthIdx >= 0 && monthIdx < 12) {
            baseDateLabel = `${day} ${months[monthIdx]}`;
          }
        }
      }
      const dateKey = exam.date || '';
      const totalForDate = dateCounts.get(dateKey) || 1;
      const seenIdx = (dateSeen.get(dateKey) || 0) + 1;
      dateSeen.set(dateKey, seenIdx);
      const dateLabel = totalForDate > 1 ? `${baseDateLabel} #${seenIdx}` : baseDateLabel;

      const net = Math.round(Number(exam.total_net || 0) * 100) / 100;
      const target = Math.round(Number(exam.target_net || 0) * 100) / 100;
      const prevNet = idx > 0 ? Math.round(Number(sliced[idx - 1].total_net || 0) * 100) / 100 : null;
      const stepDelta = prevNet !== null ? Math.round((net - prevNet) * 100) / 100 : null;

      return {
        id: exam.id,
        name: exam.exam_name,
        session: exam.session_label || exam.exam_family,
        date: exam.date,
        dateLabel,
        net,
        target: target > 0 ? target : null,
        correct: Number(exam.total_correct || 0),
        wrong: Number(exam.total_wrong || 0),
        empty: Number(exam.total_empty || 0),
        stepDelta,
        rawExam: exam,
      };
    });
  }, [exams, selectedFamily, recentWindow]);

  const trendSummary = useMemo(() => {
    if (recentTrendData.length === 0) return null;
    const nets = recentTrendData.map((d) => d.net);
    const avg = Math.round((nets.reduce((a, b) => a + b, 0) / nets.length) * 100) / 100;
    const peak = Math.max(...nets);
    const latest = nets[nets.length - 1];
    const previous = nets.length > 1 ? nets[nets.length - 2] : null;
    const recentDelta =
      previous !== null ? Math.round((latest - previous) * 100) / 100 : null;
    const hasTargets = recentTrendData.some((d) => d.target !== null && d.target > 0);
    const latestExamObj = recentTrendData[recentTrendData.length - 1].rawExam;
    const branchBars = (latestExamObj.branches || []).map((b) => ({
      subject:
        b.subjectName.length > 11 ? `${b.subjectName.slice(0, 10)}.` : b.subjectName,
      fullSubject: b.subjectName,
      net: Math.round(Number(b.net || 0) * 100) / 100,
      accuracy: Math.round(Number(b.accuracyPercent || 0)),
      questionCount: Number(b.questionCount || 0),
    }));

    return {
      count: recentTrendData.length,
      avg,
      peak,
      latest,
      recentDelta,
      hasTargets,
      latestExamName: latestExamObj.exam_name,
      latestExamDate: latestExamObj.date,
      branchBars,
    };
  }, [recentTrendData]);

  const stats = useMemo(() => {
    const totalStudyMins = studyLogs.reduce((acc, l) => acc + l.duration_minutes, 0);
    const totalPomoMins = pomodoroSessions
      .filter((s) => s.completed)
      .reduce((acc, s) => acc + s.actual_minutes, 0);
    const totalQs = studyLogs.reduce((acc, l) => acc + l.solved_questions, 0);

    const nonCancelled = tasks.filter((t) => t.status !== 'İptal edildi');
    const completed = nonCancelled.filter(
      (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
    );
    const taskRate =
      nonCancelled.length > 0 ? Math.round((completed.length / nonCancelled.length) * 100) : null;

    const sortedExams = [...exams].sort((a, b) => a.date.localeCompare(b.date));
    const latestExam = sortedExams[sortedExams.length - 1] || null;
    const avgNet =
      sortedExams.length > 0
        ? (sortedExams.reduce((acc, e) => acc + e.total_net, 0) / sortedExams.length).toFixed(2)
        : null;

    return {
      totalHours: ((totalStudyMins + totalPomoMins) / 60).toFixed(1),
      totalQs,
      taskRate,
      completedCount: completed.length,
      totalTasks: nonCancelled.length,
      latestExam,
      avgNet,
    };
  }, [studyLogs, pomodoroSessions, tasks, exams]);

  const handleSubmitSelfEval = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSelfEvaluation({
      student_id: student.id,
      study_satisfaction: satisfaction,
      strong_feelings: strongFeelings.trim(),
      struggle_areas: struggleAreas.trim(),
      weekly_goal: weeklyGoal.trim(),
      reflection_note: reflectionNote.trim(),
      updated_at: new Date().toISOString().split('T')[0],
    });
    setSaveNotice('Öz değerlendirmeniz kaydedildi ve koçunuzun 360° gelişim dosyanıza yansıtıldı.');
    setTimeout(() => setSaveNotice(null), 4000);
  };

  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );
  const approvedProofsCount = useMemo(
    () => proofs.filter((p) => p.status === 'Onaylandı').length,
    [proofs]
  );
  const positiveXpTxCount = useMemo(
    () => xpTransactions.filter((t) => t.amount > 0).length,
    [xpTransactions]
  );

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Synced Student 360° Header */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <UserAvatar
            src={student.avatar_url}
            name={student.full_name}
            size="xl"
            ringClassName="border-2 border-[#0F766E]/30 student-dark:border-sky-400/50"
          />
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-[#0F766E] student-dark:text-sky-400">
              360° Akademik Gelişim Raporum · Seviye {levelInfo.level} ({student.league})
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#111827] student-dark:text-white truncate">
              {student.full_name}
            </h2>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400 truncate">
              {getExamProfileSummaryLabel(student.exam_type, student.ayt_field)} ·{' '}
              {student.target_university
                ? `${student.target_university}${
                    student.target_department ? ` (${student.target_department})` : ''
                  }`
                : 'Hedefini profilinden belirleyebilirsin'}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (onGuardFeature && !onGuardFeature('student.pdf_reports')) {
                    return;
                  }
                  window.print();
                }}
                className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] student-dark:bg-sky-500 student-dark:hover:bg-sky-400 student-dark:text-slate-950 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                360° PDF Rapor İndir
              </button>
              <span className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                {approvedProofsCount} onaylı kanıt · {positiveXpTxCount} doğrulanmış XP işlemi
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums shrink-0">
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[10px] font-medium text-[#6B7280] student-dark:text-slate-400">
              Son Deneme
            </div>
            <div className="font-bold text-base text-[#111827] student-dark:text-white">
              {stats.latestExam ? `${stats.latestExam.total_net} Net` : 'Yok'}
            </div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[10px] font-medium text-[#6B7280] student-dark:text-slate-400">
              Toplam Çalışma
            </div>
            <div className="font-bold text-base text-[#111827] student-dark:text-white">
              {stats.totalHours} saat
            </div>
          </div>
          <div className="bg-[#F0FDFA] student-dark:bg-emerald-500/10 px-3.5 py-2.5 rounded-xl border border-[#99F6E4] student-dark:border-emerald-500/30">
            <div className="text-[10px] font-medium text-[#0F766E] student-dark:text-emerald-300">
              Çözülen Soru
            </div>
            <div className="font-bold text-base text-[#0F766E] student-dark:text-emerald-300">
              {stats.totalQs}
            </div>
          </div>
          <div className="bg-[#FFFBEB] student-dark:bg-amber-500/10 px-3.5 py-2.5 rounded-xl border border-[#FDE68A] student-dark:border-amber-500/30">
            <div className="text-[10px] font-medium text-[#D97706] student-dark:text-amber-300">
              Görev Disiplini
            </div>
            <div className="font-bold text-base text-[#D97706] student-dark:text-amber-300">
              {stats.taskRate !== null ? `%${stats.taskRate}` : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Real Academic Progress Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 space-y-1.5">
          <div className="text-xs font-bold text-[#0F766E] student-dark:text-sky-400 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4" /> Deneme Ortalaması
          </div>
          <div className="text-xl font-extrabold text-[#111827] student-dark:text-white">
            {stats.avgNet ? `${stats.avgNet} Net` : 'Henüz deneme yok'}
          </div>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            {exams.length} deneme sınavı üzerinden gerçek ortalama
          </p>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 space-y-1.5">
          <div className="text-xs font-bold text-[#111827] student-dark:text-white flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#0F766E] student-dark:text-emerald-400" /> Çalışma Disiplini
          </div>
          <div className="text-xl font-extrabold text-[#111827] student-dark:text-white">
            {student.streak_days} Gün Seri
          </div>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            {stats.completedCount} / {stats.totalTasks} koç görevi tamamlandı
          </p>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 space-y-1.5">
          <div className="text-xs font-bold text-[#D97706] student-dark:text-amber-400 flex items-center gap-1.5">
            <Target className="w-4 h-4" /> Hedef Takibi
          </div>
          <div className="text-sm font-bold text-[#111827] student-dark:text-white truncate">
            {student.target_university || 'Hedef belirtilmedi'}
          </div>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Hedef Puan/Sıralama: {student.target_score || 'Girilmedi'}
          </p>
        </div>
      </div>

      {/* Son Denemeler Net Performans Trendi (Recharts Data Visualization) */}
      <section className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-5 print-avoid-break">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/15 border border-[#99F6E4] student-dark:border-sky-500/30 flex items-center justify-center text-[#0F766E] student-dark:text-sky-400 shrink-0">
              <LineChartIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#111827] student-dark:text-white">
                Son Denemeler Net Performans Trendi
              </h3>
              {trendSummary ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5 tabular-nums">
                  <span>{trendSummary.count} deneme inceleniyor</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Ortalama:{' '}
                    <strong className="text-[#111827] student-dark:text-white">
                      {formatNetVal(trendSummary.avg)} Net
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Zirve:{' '}
                    <strong className="text-[#0F766E] student-dark:text-emerald-400">
                      {formatNetVal(trendSummary.peak)} Net
                    </strong>
                  </span>
                  {trendSummary.recentDelta !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          trendSummary.recentDelta >= 0
                            ? 'text-[#0F766E] student-dark:text-emerald-400'
                            : 'text-[#DC2626] student-dark:text-rose-400'
                        }`}
                      >
                        {trendSummary.recentDelta >= 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                        Son değişim:{' '}
                        {trendSummary.recentDelta >= 0
                          ? `+${formatNetVal(trendSummary.recentDelta)}`
                          : formatNetVal(trendSummary.recentDelta)}{' '}
                        Net
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                  Son denemelerdeki net gelişim eğriniz ve branş bazlı net dağılımınız.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {availableFamilies.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-[#F3F4F6] student-dark:bg-[#1D2742] rounded-xl">
                <button
                  type="button"
                  onClick={() => setSelectedFamily('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    selectedFamily === 'all'
                      ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-sm'
                      : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
                  }`}
                >
                  Tümü
                </button>
                {availableFamilies.map((fam) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => setSelectedFamily(fam)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                      selectedFamily === fam
                        ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-sm'
                        : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
                    }`}
                  >
                    {fam.replace('_', ' ')}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 p-1 bg-[#F3F4F6] student-dark:bg-[#1D2742] rounded-xl">
              {(
                [
                  { id: '5', label: 'Son 5' },
                  { id: '10', label: 'Son 10' },
                  { id: 'all', label: 'Tümü' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRecentWindow(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    recentWindow === opt.id
                      ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-sm'
                      : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {recentTrendData.length === 0 ? (
          <div className="h-[220px] rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-dashed border-[#E5E7EB] student-dark:border-slate-700 flex flex-col items-center justify-center text-center p-6 space-y-2">
            <LineChartIcon className="w-8 h-8 text-[#9CA3AF]" />
            <p className="text-xs font-semibold text-[#111827] student-dark:text-white">
              Seçili filtre için deneme sonucu bulunmuyor
            </p>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400 max-w-md">
              Deneme girişi yapıldığında son sınavlarınızdaki net performans eğrisi, ortalama çizgisi ve ders bazlı net kırılımı burada görselleştirilir.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
            <div className="xl:col-span-2 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] student-dark:text-slate-400">
                <span className="font-semibold text-[#111827] student-dark:text-white">
                  Kronolojik Net Performans Eğrisi
                </span>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-[#111827] student-dark:text-slate-200 font-medium">
                    <span className="w-3 h-0.5 bg-[#0F766E] rounded-full" />
                    Toplam Net
                  </span>
                  {trendSummary?.hasTargets && (
                    <span className="inline-flex items-center gap-1.5 text-[#D97706] student-dark:text-amber-400 font-medium">
                      <span className="w-3 border-t-2 border-dashed border-[#D97706]" />
                      Hedef Net
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-[#6B7280] student-dark:text-slate-400 font-medium">
                    <span className="w-3 border-t border-dashed border-[#6B7280]" />
                    Ortalama
                  </span>
                </div>
              </div>

              <div className="h-[270px] sm:h-[290px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <ComposedChart
                    data={recentTrendData}
                    margin={{ top: 14, right: 14, left: -16, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="devReportNetGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0F766E" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="#0F766E" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                    />
                    {trendSummary && (
                      <ReferenceLine
                        y={trendSummary.avg}
                        stroke="#6B7280"
                        strokeDasharray="3 3"
                        strokeOpacity={0.65}
                      />
                    )}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const row = payload[0]?.payload;
                        if (!row) return null;
                        return (
                          <div className="bg-[#111827] text-white p-3.5 rounded-xl shadow-xl border border-white/10 text-xs space-y-2 min-w-[210px]">
                            <div className="border-b border-white/10 pb-1.5">
                              <div className="font-bold text-white truncate max-w-[230px]">
                                {row.name}
                              </div>
                              <div className="text-[11px] text-gray-400">
                                {row.date} · {row.session}
                              </div>
                            </div>
                            <div className="space-y-1 tabular-nums">
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-[#5EEAD4]">Toplam Net:</span>
                                <span className="font-bold text-white">
                                  {formatNetVal(row.net)} Net
                                </span>
                              </div>
                              {row.target !== null && (
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-[#FCD34D]">Hedef Net:</span>
                                  <span className="font-semibold text-gray-200">
                                    {formatNetVal(row.target)} Net
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-4 text-[11px] text-gray-300">
                                <span>D / Y / B:</span>
                                <span>
                                  {row.correct}D · {row.wrong}Y · {row.empty}B
                                </span>
                              </div>
                              {row.stepDelta !== null && (
                                <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/10 text-[11px]">
                                  <span className="text-gray-400">Önceki sınava göre:</span>
                                  <span
                                    className={`font-bold ${
                                      row.stepDelta >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                                    }`}
                                  >
                                    {row.stepDelta >= 0
                                      ? `+${formatNetVal(row.stepDelta)}`
                                      : formatNetVal(row.stepDelta)}{' '}
                                    Net
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="net"
                      name="Toplam Net"
                      stroke="#0F766E"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#devReportNetGrad)"
                      dot={{ r: 4, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      activeDot={{ r: 6, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                    {trendSummary?.hasTargets && (
                      <Line
                        type="monotone"
                        dataKey="target"
                        name="Hedef Net"
                        stroke="#D97706"
                        strokeWidth={2}
                        strokeDasharray="4 4"
                        dot={false}
                        connectNulls
                        activeDot={{ r: 5, fill: '#D97706', stroke: '#FFFFFF', strokeWidth: 2 }}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              {recentTrendData.length === 1 && (
                <p className="text-[11px] text-[#6B7280] text-center">
                  Çoklu sınav trend eğrisi için en az 2 deneme kaydı gereklidir.
                </p>
              )}
            </div>

            <div className="xl:col-span-1 space-y-2.5 xl:border-l xl:border-[#E5E7EB] student-dark:xl:border-slate-700/60 xl:pl-6">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#111827] student-dark:text-white inline-flex items-center gap-1.5 truncate">
                  <BarChart3 className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400 shrink-0" />
                  Son Deneme Ders Netleri
                </span>
                {trendSummary && (
                  <span className="text-[#6B7280] student-dark:text-slate-400 tabular-nums shrink-0">
                    {trendSummary.latestExamDate}
                  </span>
                )}
              </div>

              {trendSummary && trendSummary.branchBars.length > 0 ? (
                <div className="h-[270px] sm:h-[290px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={trendSummary.branchBars}
                      layout="vertical"
                      margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: '#94A3B8', fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="subject"
                        width={76}
                        tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 600 }}
                        tickLine={false}
                        axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148,163,184,0.1)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const item = payload[0]?.payload;
                          if (!item) return null;
                          return (
                            <div className="bg-[#111827] text-white p-3 rounded-xl shadow-xl border border-white/10 text-xs space-y-1 tabular-nums">
                              <div className="font-bold text-white">{item.fullSubject}</div>
                              <div className="text-[#5EEAD4] font-semibold">
                                {formatNetVal(item.net)} Net / {item.questionCount} Soru
                              </div>
                              <div className="text-gray-300 text-[11px]">
                                Doğruluk: %{item.accuracy}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="net" radius={[0, 6, 6, 0]} maxBarSize={24}>
                        {trendSummary.branchBars.map((entry, idx) => (
                          <Cell
                            key={`${entry.fullSubject}-${idx}`}
                            fill={entry.accuracy >= 70 ? '#0F766E' : entry.accuracy >= 45 ? '#38BDF8' : '#D97706'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[220px] rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-dashed border-[#E5E7EB] student-dark:border-slate-700 flex items-center justify-center text-center p-4">
                  <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
                    Son deneme için ders bazlı branş net detayı girildiğinde burada görüntülenecektir.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Semester Milestones & Study Streak Badges */}
      <SemesterMilestonesCard
        examType={student.exam_type}
        streakDays={student.streak_days}
        achievements={student.achievements}
        studyLogs={studyLogs}
        pomodoroSessions={pomodoroSessions}
        compact
      />

      {/* Coach Evaluation */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-[#0F766E] student-dark:text-sky-400" />
            Koçumun Akademik Değerlendirmesi ({student.coach_name})
          </h3>
          {sharedCoachEvaluation?.shared_with_student && (
            <span className="text-[11px] font-semibold text-[#0F766E] student-dark:text-emerald-300 bg-[#F0FDFA] student-dark:bg-emerald-500/15 border border-[#99F6E4] student-dark:border-emerald-500/30 px-2.5 py-1 rounded-lg">
              Koç Tarafından Paylaşıldı
            </span>
          )}
        </div>

        {!sharedCoachEvaluation || !sharedCoachEvaluation.shared_with_student ? (
          <div className="p-4 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs text-[#6B7280] student-dark:text-slate-400 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400 shrink-0" />
            <span>
              Koçunuz henüz paylaşıma açık dönem değerlendirmesi yayınlamadı.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-4 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 md:col-span-2">
              <div className="font-bold text-[#111827] student-dark:text-white mb-1">
                Genel Koç Değerlendirmesi
              </div>
              <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                {sharedCoachEvaluation.visible_summary || 'Henüz özet girilmedi.'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F0FDFA] student-dark:bg-emerald-500/10 border border-[#99F6E4] student-dark:border-emerald-500/30">
              <div className="font-bold text-[#0F766E] student-dark:text-emerald-300 mb-1">
                Güçlü Yönlerin
              </div>
              <p className="text-[#111827] student-dark:text-slate-200">
                {sharedCoachEvaluation.strengths || 'Belirtilmedi.'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-500/30">
              <div className="font-bold text-[#D97706] student-dark:text-amber-300 mb-1">
                Gelişim Alanların
              </div>
              <p className="text-[#111827] student-dark:text-slate-200">
                {sharedCoachEvaluation.improvement_areas || 'Belirtilmedi.'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60">
              <div className="font-bold text-[#111827] student-dark:text-white mb-1">
                Sonraki Dönem Hedeflerin
              </div>
              <p className="text-[#6B7280] student-dark:text-slate-300">
                {sharedCoachEvaluation.next_term_targets || 'Belirtilmedi.'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60">
              <div className="font-bold text-[#111827] student-dark:text-white mb-1">
                Koç Önerileri
              </div>
              <p className="text-[#6B7280] student-dark:text-slate-300">
                {sharedCoachEvaluation.coach_recommendations || 'Belirtilmedi.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Branch Teacher Evaluations Summary */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-3">
        <h3 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-[#0F766E] student-dark:text-sky-400" />
          Branş Öğretmenleri Değerlendirmeleri
        </h3>
        {branchEvaluations.length === 0 ? (
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Henüz branş öğretmeni değerlendirmesi girilmedi.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {branchEvaluations.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#111827] student-dark:text-white">
                    {ev.branch_name}
                  </span>
                  <span className="text-[11px] font-semibold text-[#0F766E] student-dark:text-sky-400">
                    {ev.exam_scope_label}
                  </span>
                </div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                  Öğretmen: {ev.teacher_name || 'Belirtilmedi'} · {ev.evaluated_at}
                </div>
                {ev.strengths && (
                  <p className="text-[#111827] student-dark:text-slate-200">
                    <strong>Güçlü:</strong> {ev.strengths}
                  </p>
                )}
                {ev.recommendations && (
                  <p className="text-[#111827] student-dark:text-slate-200">
                    <strong>Öneri:</strong> {ev.recommendations}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Student Self-Evaluation Form */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#D97706] student-dark:text-amber-400" />
              Öğrenci Öz Değerlendirme Formum
            </h3>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
              Haftalık çalışma verimini ve zorlandığın alanları değerlendir; koçun 360° gelişim
              dosyandan anlık olarak görebilsin.
            </p>
          </div>
          {studentSelfEvaluation?.updated_at && (
            <span className="text-[11px] font-mono text-[#6B7280] student-dark:text-slate-400">
              Son kayıt: {studentSelfEvaluation.updated_at}
            </span>
          )}
        </div>

        {!hasSelfEvalTable && (
          <div className="bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-500/30 rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#D97706] student-dark:text-amber-300">
            <Database className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Bilgi:</strong> Supabase üzerinde{' '}
              <code className="font-mono bg-white/80 student-dark:bg-slate-900 px-1 rounded">
                student_self_evaluations
              </code>{' '}
              tablosu henüz oluşturulmadığından öz değerlendirmeniz oturum boyunca koçunuzla anlık
              senkronize çalışır.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmitSelfEval} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#111827] student-dark:text-slate-200 block">
              Bu Haftaki Çalışma Veriminden Memnuniyetin (1–5)
            </label>
            <div className="flex flex-wrap gap-2">
              {([1, 2, 3, 4, 5] as const).map((score) => (
                <button
                  key={score}
                  type="button"
                  onClick={() => setSatisfaction(score)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                    satisfaction === score
                      ? 'bg-[#0F766E] student-dark:bg-sky-500 border-[#0F766E] student-dark:border-sky-400 text-white student-dark:text-slate-950'
                      : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-slate-200 hover:border-[#0F766E]'
                  }`}
                >
                  {score} / 5
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827] student-dark:text-slate-200">
                Kendini En Güçlü Hissettiğin Dersler / Konular
              </label>
              <textarea
                rows={2}
                value={strongFeelings}
                onChange={(e) => setStrongFeelings(e.target.value)}
                placeholder="Örn. Türev ve paragraf hızımda kendimi çok iyi hissediyorum..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs text-[#111827] student-dark:text-white focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827] student-dark:text-slate-200">
                En Çok Zorlandığın veya Destek İstediğin Alanlar
              </label>
              <textarea
                rows={2}
                value={struggleAreas}
                onChange={(e) => setStruggleAreas(e.target.value)}
                placeholder="Örn. Optik prizma sorularında süre kaybediyorum..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs text-[#111827] student-dark:text-white focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827] student-dark:text-slate-200">
                Önümüzdeki Hafta İçin Kişisel Hedefim
              </label>
              <input
                type="text"
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(e.target.value)}
                placeholder="Örn. Günde en az 180 soru + 1 TYT denemesi"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs text-[#111827] student-dark:text-white focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827] student-dark:text-slate-200">
                Koçuma Notum (Opsiyonel)
              </label>
              <input
                type="text"
                value={reflectionNote}
                onChange={(e) => setReflectionNote(e.target.value)}
                placeholder="Örn. Haftalık tekrar saatlerimi biraz artırmak istiyorum"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs text-[#111827] student-dark:text-white focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] student-dark:bg-sky-500 student-dark:hover:bg-sky-400 student-dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Save className="w-4 h-4" /> Öz Değerlendirmemi Kaydet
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
    </div>
  );
}
