import { useState, useMemo } from 'react';
import {
  FileBarChart2,
  Calendar as CalendarIcon,
  Database,
  TrendingUp,
  Award,
  AlertCircle,
  ClipboardCheck,
  FileSpreadsheet,
  Gift,
} from 'lucide-react';
import { FileText } from 'lucide-react';
import {
  BranchTeacherEvaluation,
  CoachProfile,
  CoachStudentEvaluation,
  ExamResult,
  ParentMeeting,
  RewardItem,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
} from '../../types';
import { CoachParentReportBuilder } from './CoachParentReportBuilder';

export type CoachReportsSubView = 'reports' | 'parent_report' | 'calendar';

interface CoachReportsCalendarSectionProps {
  student: StudentProfile;
  coachProfile: CoachProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs?: StudyProof[];
  rewards: RewardItem[];
  branchEvaluations?: BranchTeacherEvaluation[];
  coachEvaluation?: CoachStudentEvaluation | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  parentMeetings?: ParentMeeting[];
  hasCalendarTable?: boolean;
  activeSubView?: CoachReportsSubView;
  onSubViewChange?: (view: CoachReportsSubView) => void;
}

export function CoachReportsCalendarSection({
  student,
  coachProfile,
  tasks,
  exams,
  studyLogs,
  proofs = [],
  rewards,
  branchEvaluations = [],
  coachEvaluation,
  studentSelfEvaluation,
  parentMeetings = [],
  hasCalendarTable = false,
  activeSubView,
  onSubViewChange,
}: CoachReportsCalendarSectionProps) {
  const [internalSubView, setInternalSubView] = useState<CoachReportsSubView>('reports');
  const subView = activeSubView ?? internalSubView;
  const setSubView = (view: CoachReportsSubView) => {
    setInternalSubView(view);
    onSubViewChange?.(view);
  };

  // Report date range & granularity
  const [periodMode, setPeriodMode] = useState<'weekly' | 'monthly'>('weekly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Calendar view state
  const [calendarGranularity, setCalendarGranularity] = useState<'day' | 'week' | 'month'>('week');
  const [anchorDate, setAnchorDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Real filtered report datasets
  const reportData = useMemo(() => {
    const logs = studyLogs.filter((l) => {
      if (startDate && l.date < startDate) return false;
      if (endDate && l.date > endDate) return false;
      return true;
    });
    const filteredExams = exams
      .filter((e) => {
        if (startDate && e.date < startDate) return false;
        if (endDate && e.date > endDate) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    const totalMinutes = logs.reduce((acc, l) => acc + l.duration_minutes, 0);
    const totalQuestions = logs.reduce((acc, l) => acc + l.solved_questions, 0);

    // Bucket by day (weekly mode) or month (monthly mode)
    const bucketMap = new Map<string, { label: string; minutes: number; questions: number }>();
    logs.forEach((l) => {
      const key = periodMode === 'monthly' ? l.date.slice(0, 7) : l.date;
      const label = periodMode === 'monthly' ? l.date.slice(0, 7) : l.date.slice(5);
      const prev = bucketMap.get(key) || { label, minutes: 0, questions: 0 };
      bucketMap.set(key, {
        label,
        minutes: prev.minutes + l.duration_minutes,
        questions: prev.questions + l.solved_questions,
      });
    });
    const series = Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => ({ key: k, ...v }));

    // Subject breakdown
    const subjectMap = new Map<string, { questions: number; minutes: number }>();
    logs.forEach((l) => {
      const prev = subjectMap.get(l.subject) || { questions: 0, minutes: 0 };
      subjectMap.set(l.subject, {
        questions: prev.questions + l.solved_questions,
        minutes: prev.minutes + l.duration_minutes,
      });
    });
    const subjectBreakdown = Array.from(subjectMap.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.questions - a.questions);

    // Task stats
    const nonCancelled = tasks.filter((t) => t.status !== 'İptal edildi');
    const completedTasks = nonCancelled.filter(
      (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
    );
    const pendingTasks = nonCancelled.filter(
      (t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'Tamamlandı'
    );
    const completionRate =
      nonCancelled.length > 0 ? Math.round((completedTasks.length / nonCancelled.length) * 100) : 0;

    // Strengths & areas to improve strictly from latest exam branches
    const latestExam = filteredExams[filteredExams.length - 1] || null;
    const sortedBranches = latestExam
      ? [...latestExam.branches].sort((a, b) => b.accuracyPercent - a.accuracyPercent)
      : [];
    const strongAreas = sortedBranches.filter((b) => b.accuracyPercent >= 70).slice(0, 3);
    const improveAreas = sortedBranches
      .filter((b) => b.accuracyPercent < 70)
      .reverse()
      .slice(0, 3);

    return {
      logs,
      filteredExams,
      totalMinutes,
      totalQuestions,
      series,
      subjectBreakdown,
      completionRate,
      completedCount: completedTasks.length,
      totalTasks: nonCancelled.length,
      pendingTasks,
      strongAreas,
      improveAreas,
    };
  }, [studyLogs, exams, tasks, startDate, endDate, periodMode]);

  // Real Calendar Events strictly from existing records (tasks due_date, exams date, rewards end_date)
  const calendarEvents = useMemo(() => {
    const events: Array<{
      id: string;
      date: string;
      kind: 'task' | 'exam' | 'reward';
      title: string;
      subtitle: string;
    }> = [];

    tasks.forEach((t) => {
      if (t.status === 'İptal edildi') return;
      events.push({
        id: `cal-task-${t.id}`,
        date: t.due_date,
        kind: 'task',
        title: t.title,
        subtitle: `Görev Teslimi · ${t.subject} · ${t.status || (t.completed ? 'Tamamlandı' : 'Atandı')}`,
      });
    });

    exams.forEach((ex) => {
      events.push({
        id: `cal-exam-${ex.id}`,
        date: ex.date,
        kind: 'exam',
        title: ex.exam_name,
        subtitle: `Deneme Sınavı · ${ex.total_net} Net`,
      });
    });

    rewards.forEach((rw) => {
      if (rw.end_date) {
        events.push({
          id: `cal-rw-${rw.id}`,
          date: rw.end_date,
          kind: 'reward',
          title: `Ödül Bitişi: ${rw.title}`,
          subtitle: `${rw.xp_cost} XP`,
        });
      }
    });

    const anchor = new Date(`${anchorDate}T00:00:00`);
    const filtered = events.filter((ev) => {
      if (calendarGranularity === 'day') {
        return ev.date === anchorDate;
      }
      if (calendarGranularity === 'week') {
        const d = new Date(`${ev.date}T00:00:00`);
        const diffDays = Math.abs((d.getTime() - anchor.getTime()) / (1000 * 60 * 60 * 24));
        return diffDays <= 6;
      }
      return ev.date.slice(0, 7) === anchorDate.slice(0, 7);
    });

    return filtered.sort((a, b) => a.date.localeCompare(b.date));
  }, [tasks, exams, rewards, calendarGranularity, anchorDate]);

  const maxBucketMinutes = Math.max(30, ...reportData.series.map((s) => s.minutes));

  return (
    <div className="space-y-6">
      {/* Sub-view Switcher */}
      <div className="bg-white p-1.5 rounded-2xl border border-[#E5E7EB] inline-flex flex-wrap gap-1.5 print-hidden">
        <button
          type="button"
          onClick={() => setSubView('reports')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            subView === 'reports' ? 'bg-[#0F766E] text-white' : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
          }`}
        >
          <FileBarChart2 className="w-4 h-4" /> Akademik Raporlama
        </button>
        <button
          type="button"
          onClick={() => setSubView('parent_report')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            subView === 'parent_report'
              ? 'bg-[#0F766E] text-white'
              : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
          }`}
        >
          <FileText className="w-4 h-4" /> Tek Tıkla PDF & Veli Raporu
        </button>
        <button
          type="button"
          onClick={() => setSubView('calendar')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            subView === 'calendar' ? 'bg-[#0F766E] text-white' : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
          }`}
        >
          <CalendarIcon className="w-4 h-4" /> Koç Takvimi
        </button>
      </div>

      {subView === 'parent_report' ? (
        <CoachParentReportBuilder
          student={student}
          coachProfile={coachProfile}
          tasks={tasks}
          exams={exams}
          studyLogs={studyLogs}
          proofs={proofs}
          branchEvaluations={branchEvaluations}
          coachEvaluation={coachEvaluation}
          studentSelfEvaluation={studentSelfEvaluation}
          parentMeetings={parentMeetings}
        />
      ) : subView === 'reports' ? (
        <div className="space-y-5">
          {/* Filters Bar */}
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#0F766E]">
                Gerçek Veri Raporu · {student.full_name}
              </div>
              <h4 className="font-bold text-base text-[#111827] mt-0.5">
                Öğrenci Akademik Performans Raporu
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex bg-[#F9FAFB] p-1 rounded-xl border border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setPeriodMode('weekly')}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    periodMode === 'weekly' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#6B7280]'
                  }`}
                >
                  Haftalık / Günlük
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('monthly')}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    periodMode === 'monthly' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#6B7280]'
                  }`}
                >
                  Aylık
                </button>
              </div>

              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Rapor Başlangıç Tarihi"
                className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="Rapor Bitiş Tarihi"
                className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                  }}
                  className="text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  Sıfırla
                </button>
              )}
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] text-[#6B7280]">Toplam Çalışma Süresi</div>
              <div className="text-2xl font-bold text-[#111827] mt-1">
                {reportData.totalMinutes} dk
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                {(reportData.totalMinutes / 60).toFixed(1)} saat ({reportData.logs.length} kayıt)
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] text-[#6B7280]">Çözülen Toplam Soru</div>
              <div className="text-2xl font-bold text-[#0F766E] mt-1">
                {reportData.totalQuestions}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Seçili tarih aralığı</div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] text-[#6B7280]">Görev Tamamlama Oranı</div>
              <div className="text-2xl font-bold text-[#0F766E] mt-1">
                %{reportData.completionRate}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                {reportData.completedCount} / {reportData.totalTasks} görev
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] text-[#6B7280]">Bekleyen Görevler</div>
              <div className="text-2xl font-bold text-[#D97706] mt-1">
                {reportData.pendingTasks.length}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Aktif açık görev</div>
            </div>
          </div>

          {/* Distribution & Subject Questions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <h5 className="font-bold text-sm text-[#111827] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0F766E]" />
                {periodMode === 'monthly' ? 'Aylık' : 'Günlük'} Çalışma Dağılımı
              </h5>
              {reportData.series.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#F9FAFB] text-center text-xs text-[#6B7280]">
                  Seçili aralıkta grafik üretilecek çalışma kaydı bulunmuyor.
                </div>
              ) : (
                <div className="space-y-3 tabular-nums">
                  {reportData.series.map((item) => (
                    <div key={item.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[#111827]">{item.label}</span>
                        <span className="text-[#6B7280]">
                          {item.minutes} dk · {item.questions} soru
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] rounded-full"
                          style={{
                            width: `${Math.max(4, Math.round((item.minutes / maxBucketMinutes) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <h5 className="font-bold text-sm text-[#111827]">Ders Bazlı Soru ve Süre Dağılımı</h5>
              {reportData.subjectBreakdown.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#F9FAFB] text-center text-xs text-[#6B7280]">
                  Seçili aralıkta ders dağılımı verisi yok.
                </div>
              ) : (
                <div className="space-y-2.5 text-xs tabular-nums">
                  {reportData.subjectBreakdown.map((sub) => (
                    <div
                      key={sub.name}
                      className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]"
                    >
                      <span className="font-semibold text-[#111827]">{sub.name}</span>
                      <span className="text-[#6B7280]">
                        <strong className="text-[#0F766E]">{sub.questions} soru</strong> ·{' '}
                        {sub.minutes} dk
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Exam Nets + Strengths & Focus */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3">
              <h5 className="font-bold text-sm text-[#111827]">Deneme Net Özeti</h5>
              {reportData.filteredExams.length === 0 ? (
                <p className="text-xs text-[#6B7280]">Seçili aralıkta deneme kaydı bulunmuyor.</p>
              ) : (
                <div className="space-y-2 text-xs tabular-nums">
                  {reportData.filteredExams.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between py-2 border-b border-[#E5E7EB] last:border-b-0"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-[#111827] truncate">{ex.exam_name}</div>
                        <div className="text-[11px] text-[#6B7280]">{ex.date}</div>
                      </div>
                      <strong className="text-[#0F766E] shrink-0">{ex.total_net} Net</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3">
              <h5 className="font-bold text-sm text-[#111827] flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#0F766E]" /> Güçlü Alanlar (%70+ Başarı)
              </h5>
              {reportData.strongAreas.length === 0 ? (
                <p className="text-xs text-[#6B7280]">
                  Veri yetersiz veya %70 üzeri branş kaydı henüz oluşmadı.
                </p>
              ) : (
                <div className="space-y-2 text-xs tabular-nums">
                  {reportData.strongAreas.map((b) => (
                    <div
                      key={b.subjectName}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4]"
                    >
                      <span className="font-semibold text-[#111827]">{b.subjectName}</span>
                      <span className="font-bold text-[#0F766E]">
                        {b.net} Net (%{b.accuracyPercent})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3">
              <h5 className="font-bold text-sm text-[#111827] flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-[#D97706]" /> Geliştirilmesi Gereken Alanlar
              </h5>
              {reportData.improveAreas.length === 0 ? (
                <p className="text-xs text-[#6B7280]">
                  Seçili denemelerde %70 altında kalan branş bulunmuyor veya veri yok.
                </p>
              ) : (
                <div className="space-y-2 text-xs tabular-nums">
                  {reportData.improveAreas.map((b) => (
                    <div
                      key={b.subjectName}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]"
                    >
                      <span className="font-semibold text-[#111827]">{b.subjectName}</span>
                      <span className="font-bold text-[#B45309]">
                        {b.net} Net (%{b.accuracyPercent})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Coach Calendar & Scheduling */
        <div className="space-y-5">
          {!hasCalendarTable && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#B45309]">
              <Database className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Koç Görüşme ve Takvim Altyapısı:</span> Supabase üzerinde{' '}
                <code className="font-mono bg-[#F3F4F6] px-1 rounded">coach_sessions</code> tablosu henüz bulunmadığından takvim yalnızca gerçek görev teslim tarihlerini, deneme tarihlerini ve ödül bitiş tarihlerini gösterir; sahte birebir görüşme veya hatırlatma üretilmez.
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h4 className="font-bold text-base text-[#111827]">Koç Takvimi ve Planlama</h4>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Görev teslim tarihleri ve deneme takvimi gerçek kayıtlar üzerinden listelenir.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex bg-[#F9FAFB] p-1 rounded-xl border border-[#E5E7EB]">
                {(
                  [
                    { id: 'day', label: 'Gün' },
                    { id: 'week', label: 'Hafta' },
                    { id: 'month', label: 'Ay' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setCalendarGranularity(g.id)}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      calendarGranularity === g.id
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <input
                type="date"
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
                aria-label="Takvim Referans Tarihi"
                className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
            {calendarEvents.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#6B7280]">
                Seçilen zaman penceresinde kayıtlı görev teslimi veya deneme tarihi bulunmuyor.
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {calendarEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-4 sm:p-5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          ev.kind === 'exam'
                            ? 'bg-[#F0FDFA] text-[#0F766E]'
                            : ev.kind === 'reward'
                            ? 'bg-[#FFFBEB] text-[#D97706]'
                            : 'bg-[#F0FDFA] text-[#0F766E]'
                        }`}
                      >
                        {ev.kind === 'exam' ? (
                          <FileSpreadsheet className="w-5 h-5" />
                        ) : ev.kind === 'reward' ? (
                          <Gift className="w-5 h-5" />
                        ) : (
                          <ClipboardCheck className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-bold text-sm text-[#111827] truncate">{ev.title}</h5>
                        <p className="text-xs text-[#6B7280] truncate">{ev.subtitle}</p>
                      </div>
                    </div>

                    <span className="text-xs font-mono font-semibold text-[#111827] tabular-nums shrink-0">
                      {ev.date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
