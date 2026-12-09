import { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle2,
  NotebookPen,
  Timer,
  ArrowRight,
  ClipboardCheck,
  Award,
  Sparkles,
  BookOpen,
  ListTodo,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  X,
  HelpCircle,
  PauseCircle,
  ExternalLink,
} from 'lucide-react';
import {
  StudentProfile,
  StudentScheduleFeedback,
  StudyLog,
  StudyTask,
} from '../../types';
import { ActiveTab } from '../Sidebar';
import { getDailyTargetMinutesForProfile, getExamProfileSummaryLabel } from '../../config/exams';
import { decodeQuestTagMeta } from '../../config/leagueAndXpConfig';
import { PEDAGOGICAL_TYPE_LABELS } from '../../services/aiAssistantService';

interface CalismaProgramimViewProps {
  student: StudentProfile;
  tasks: StudyTask[];
  studyLogs: StudyLog[];
  onToggleTask: (id: string) => void;
  onSubmitScheduleFeedback?: (
    taskId: string,
    feedback: StudentScheduleFeedback,
    note?: string
  ) => { ok: boolean; requiresProof?: boolean; message?: string };
  onNavigate: (tab: ActiveTab) => void;
}

type ScheduleTab = 'calendar' | 'daily' | 'subjects';

const TR_DAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

function toLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return toLocalIso(new Date());
  const jsDay = parsed.getDay();
  const offset = jsDay === 0 ? -6 : 1 - jsDay;
  parsed.setDate(parsed.getDate() + offset);
  return toLocalIso(parsed);
}

function addDaysIso(isoDate: string, delta: number): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  parsed.setDate(parsed.getDate() + delta);
  return toLocalIso(parsed);
}

function formatShortTrDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
}

function formatLongTrDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function getStatusTextClass(task: StudyTask): { label: string; className: string } {
  const effectiveStatus = task.status || (task.completed ? 'Tamamlandı' : 'Bekliyor');
  if (effectiveStatus === 'Onaylandı') {
    return {
      label: 'Koç Onaylı',
      className: 'text-[#0F766E] student-dark:text-emerald-400',
    };
  }
  if (
    effectiveStatus === 'Kanıt Gönderildi' ||
    effectiveStatus === 'Kanıt gönderildi' ||
    effectiveStatus === 'İnceleme bekliyor'
  ) {
    return {
      label: 'Kanıt Onay Bekliyor',
      className: 'text-[#D97706] student-dark:text-amber-300',
    };
  }
  if (task.completed || effectiveStatus === 'Tamamlandı') {
    return {
      label: effectiveStatus,
      className: 'text-[#0F766E] student-dark:text-sky-400',
    };
  }
  if (effectiveStatus === 'Yardım istendi') {
    return {
      label: 'Yardım istendi',
      className: 'text-[#DC2626] student-dark:text-rose-400',
    };
  }
  if (effectiveStatus === 'Ertelendi') {
    return {
      label: 'Ertelendi',
      className: 'text-[#D97706] student-dark:text-amber-300',
    };
  }
  if (effectiveStatus === 'Revizyon' || effectiveStatus === 'Revizyon istendi') {
    return {
      label: effectiveStatus,
      className: 'text-[#DC2626] student-dark:text-rose-400',
    };
  }
  return {
    label: effectiveStatus,
    className: 'text-[#6B7280] student-dark:text-slate-400',
  };
}

export function CalismaProgramimView({
  student,
  tasks,
  studyLogs,
  onToggleTask,
  onSubmitScheduleFeedback,
  onNavigate,
}: CalismaProgramimViewProps) {
  const dailyTarget = getDailyTargetMinutesForProfile(student.exam_type);
  const profileLabel = getExamProfileSummaryLabel(student.exam_type, student.ayt_field);
  const todayIso = toLocalIso(new Date());

  const publishedTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.published_to_student !== false && t.status !== 'İptal edildi')
        .sort((a, b) => {
          const dateCmp = (a.due_date || '').localeCompare(b.due_date || '');
          if (dateCmp !== 0) return dateCmp;
          return (a.start_time || '99:99').localeCompare(b.start_time || '99:99');
        }),
    [tasks]
  );

  const [activeTab, setActiveTab] = useState<ScheduleTab>('calendar');
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [programNotice, setProgramNotice] = useState<{
    type: 'xp' | 'info' | 'warning';
    text: string;
    xpGain?: number;
    showProofCta?: boolean;
  } | null>(null);

  const selectedTask = useMemo(
    () => publishedTasks.find((t) => t.id === selectedTaskId) || null,
    [publishedTasks, selectedTaskId]
  );

  const selectedTaskMeta = useMemo(
    () => (selectedTask ? decodeQuestTagMeta(selectedTask) : null),
    [selectedTask]
  );

  const anchorMonday = useMemo(() => {
    const currentMonday = getMondayOfWeek(todayIso);
    const hasTasksThisWeek = publishedTasks.some((t) => {
      const wStart = currentMonday;
      const wEnd = addDaysIso(currentMonday, 6);
      return t.due_date >= wStart && t.due_date <= wEnd;
    });
    if (hasTasksThisWeek || publishedTasks.length === 0) {
      return addDaysIso(currentMonday, weekOffset * 7);
    }
    const upcomingTask = publishedTasks.find((t) => t.due_date >= todayIso) || publishedTasks[0];
    const baseMonday = getMondayOfWeek(upcomingTask.due_date);
    return addDaysIso(baseMonday, weekOffset * 7);
  }, [publishedTasks, todayIso, weekOffset]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const date = addDaysIso(anchorMonday, idx);
      const dayTasks = publishedTasks.filter((t) => t.due_date === date);
      const totalMins = dayTasks.reduce((acc, t) => acc + t.duration_minutes, 0);
      const totalQs = dayTasks.reduce((acc, t) => acc + (t.target_questions || 0), 0);
      return {
        idx,
        dayLabel: TR_DAYS_SHORT[idx],
        date,
        isToday: date === todayIso,
        tasks: dayTasks,
        totalMins,
        totalQs,
      };
    });
  }, [anchorMonday, publishedTasks, todayIso]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, StudyTask[]>();
    publishedTasks.forEach((t) => {
      const key = t.due_date || todayIso;
      const list = map.get(key) || [];
      list.push(t);
      map.set(key, list);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [publishedTasks, todayIso]);

  const subjectDistribution = useMemo(() => {
    const map = new Map<
      string,
      {
        subject: string;
        totalBlocks: number;
        completedBlocks: number;
        totalMinutes: number;
        totalQuestions: number;
        topics: Set<string>;
      }
    >();
    publishedTasks.forEach((t) => {
      const prev = map.get(t.subject) || {
        subject: t.subject,
        totalBlocks: 0,
        completedBlocks: 0,
        totalMinutes: 0,
        totalQuestions: 0,
        topics: new Set<string>(),
      };
      prev.totalBlocks += 1;
      if (t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı') {
        prev.completedBlocks += 1;
      }
      prev.totalMinutes += t.duration_minutes;
      prev.totalQuestions += t.target_questions || 0;
      if (t.topic) prev.topics.add(t.topic);
      map.set(t.subject, prev);
    });
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        topicList: Array.from(item.topics),
        completionPct:
          item.totalBlocks > 0
            ? Math.round((item.completedBlocks / item.totalBlocks) * 100)
            : 0,
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes);
  }, [publishedTasks]);

  const plannedTotalMinutes = useMemo(
    () => publishedTasks.reduce((acc, t) => acc + t.duration_minutes, 0),
    [publishedTasks]
  );

  const plannedTotalQuestions = useMemo(
    () => publishedTasks.reduce((acc, t) => acc + (t.target_questions || 0), 0),
    [publishedTasks]
  );

  const todayLoggedMinutes = useMemo(
    () =>
      studyLogs
        .filter((l) => l.date === todayIso)
        .reduce((acc, l) => acc + l.duration_minutes, 0),
    [studyLogs, todayIso]
  );

  const completedTasks = publishedTasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  ).length;

  const showNotice = (notice: NonNullable<typeof programNotice>) => {
    setProgramNotice(notice);
    setTimeout(() => setProgramNotice(null), 5000);
  };

  const handleToggleProgramTask = (task: StudyTask) => {
    if (task.status === 'Onaylandı' || task.status === 'İptal edildi') return;
    if (!task.completed && task.requires_proof && !task.proof_image_url) {
      showNotice({
        type: 'warning',
        text: `"${task.title}" bloğu için önce kanıt görseli yüklemeniz gerekir (XP koç onayında verilir).`,
        showProofCta: true,
      });
      return;
    }

    const reward = task.xp_reward ?? 50;
    const willAwardXp = !task.completed && !task.xpAwarded && !task.requires_proof;
    onToggleTask(task.id);

    if (willAwardXp) {
      showNotice({
        type: 'xp',
        xpGain: reward,
        text: `"${task.title}" tamamlandı! +${reward} XP eklendi · Güncel Bakiye: ${student.xp + reward} XP`,
      });
    } else if (!task.completed && task.requires_proof) {
      showNotice({
        type: 'info',
        text: `"${task.title}" koç onayına iletildi. Onaylandığında XP tanımlanır.`,
      });
    }
  };

  const handleOpenTaskDetail = (task: StudyTask) => {
    setSelectedTaskId(task.id);
    setFeedbackNote(task.student_feedback_note || '');
  };

  const handleApplyFeedback = (feedback: StudentScheduleFeedback) => {
    if (!selectedTask) return;
    if (onSubmitScheduleFeedback) {
      const res = onSubmitScheduleFeedback(selectedTask.id, feedback, feedbackNote);
      if (!res.ok) {
        showNotice({
          type: 'warning',
          text: res.message || 'Geri bildirim kaydedilemedi.',
          showProofCta: Boolean(res.requiresProof),
        });
        return;
      }
      showNotice({
        type:
          feedback === 'Tamamlandı' && !selectedTask.requires_proof
            ? 'xp'
            : 'info',
        xpGain:
          feedback === 'Tamamlandı' &&
          !selectedTask.xpAwarded &&
          !selectedTask.requires_proof
            ? selectedTask.xp_reward ?? 50
            : undefined,
        text: res.message || 'Durum güncellendi.',
      });
      setSelectedTaskId(null);
      return;
    }

    if (feedback === 'Tamamlandı') {
      handleToggleProgramTask(selectedTask);
      setSelectedTaskId(null);
    }
  };

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 sm:p-6 border border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
            {profileLabel} · Koç: {student.coach_name}
          </div>
          <h3 className="text-xl font-bold text-[#111827] student-dark:text-white mt-1">
            Haftalık ve Günlük Çalışma Programım
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1 max-w-2xl">
            Akademik koçunun yayınladığı haftalık program bloklarını takvim, günlük liste ve ders dağılımı üzerinden takip edebilir; her blok için durum bildirimi gönderebilirsin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('calisma-kaydi')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <NotebookPen className="w-4 h-4" />
            Çalışma Kaydı Gir
          </button>
          <button
            type="button"
            onClick={() => onNavigate('odak-odasi')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] hover:bg-[#E5E7EB] student-dark:hover:bg-slate-700 border border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <Timer className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
            Odak Odası
          </button>
        </div>
      </div>

      {programNotice && (
        <div
          role="status"
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-3 ${
            programNotice.type === 'xp'
              ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 border-[#99F6E4] student-dark:border-emerald-500/35 text-[#0F766E] student-dark:text-emerald-300'
              : programNotice.type === 'warning'
              ? 'bg-[#FFFBEB] student-dark:bg-amber-500/15 border-[#FDE68A] student-dark:border-amber-400/35 text-[#B45309] student-dark:text-amber-300'
              : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {programNotice.type === 'xp' ? (
              <Sparkles className="w-4 h-4 text-[#D97706] student-dark:text-amber-300 shrink-0" />
            ) : (
              <ClipboardCheck className="w-4 h-4 text-[#D97706] student-dark:text-amber-300 shrink-0" />
            )}
            <span>{programNotice.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {programNotice.xpGain && (
              <span className="text-[#D97706] student-dark:text-amber-300 font-extrabold text-xs tabular-nums">
                +{programNotice.xpGain} XP
              </span>
            )}
            {programNotice.showProofCta && (
              <button
                type="button"
                onClick={() => onNavigate('gorevlerim')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1"
              >
                Kanıt Yükle <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Program Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Günlük Hedef / Kayıtlı Çalışma
          </div>
          <div className="text-2xl font-bold text-[#111827] student-dark:text-white mt-1">
            {todayLoggedMinutes} / {dailyTarget} dk
          </div>
          <div className="w-full h-2 bg-[#F3F4F6] student-dark:bg-[#0B1020] rounded-full overflow-hidden mt-3">
            <div
              className="h-full bg-[#0F766E] student-dark:bg-sky-400 rounded-full"
              style={{
                width: `${Math.min(100, Math.round((todayLoggedMinutes / Math.max(1, dailyTarget)) * 100))}%`,
              }}
            />
          </div>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Planlanan Program Yükü
          </div>
          <div className="text-2xl font-bold text-[#0F766E] student-dark:text-sky-400 mt-1">
            {plannedTotalMinutes} dk
          </div>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-2">
            {publishedTasks.length} blok · {plannedTotalQuestions} hedef soru
          </p>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Program Tamamlama
          </div>
          <div className="text-2xl font-bold text-[#0F766E] student-dark:text-emerald-400 mt-1">
            {completedTasks} / {publishedTasks.length}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('gorevlerim')}
            className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 hover:underline mt-2 inline-flex items-center gap-1 min-h-[32px]"
          >
            Görevlerim & Kanıt Yükleme <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white student-dark:bg-[#131B2E] p-5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60">
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-300" />
            Harcanabilir Ödül XP
          </div>
          <div className="text-2xl font-bold text-[#D97706] student-dark:text-amber-300 mt-1">
            {student.xp} XP
          </div>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-2">
            Kalıcı Lig XP: {student.earned_xp_total} XP
          </p>
        </div>
      </div>

      {/* 3-Tab Schedule Navigation */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-1.5 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'calendar', label: 'Haftalık Takvim', icon: <Calendar className="w-4 h-4" /> },
            { id: 'daily', label: 'Günlük Görev Listesi', icon: <ListTodo className="w-4 h-4" /> },
            { id: 'subjects', label: 'Ders ve Konu Dağılımı', icon: <BarChart3 className="w-4 h-4" /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
              activeTab === tab.id
                ? 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950 font-bold'
                : 'text-[#6B7280] student-dark:text-slate-300 hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {publishedTasks.length === 0 ? (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-10 text-center space-y-2">
          <Calendar className="w-10 h-10 text-[#99F6E4] student-dark:text-sky-400/60 mx-auto" />
          <p className="text-sm font-bold text-[#111827] student-dark:text-white">
            Henüz yayınlanmış bir çalışma programı bulunmuyor.
          </p>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 max-w-md mx-auto">
            Koçun {student.coach_name} haftalık programını yayınladığında bloklar takvimde ve günlük görev listende görünecektir.
          </p>
        </div>
      ) : (
        <>
          {/* TAB 1: HAFTALIK TAKVİM */}
          {activeTab === 'calendar' && (
            <div className="space-y-4">
              <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-semibold text-[#111827] student-dark:text-white tabular-nums">
                  Hafta: {formatShortTrDate(weekDays[0].date)} – {formatShortTrDate(weekDays[6].date)}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWeekOffset((w) => w - 1)}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] text-xs font-semibold text-[#111827] student-dark:text-slate-100 inline-flex items-center justify-center gap-1"
                    aria-label="Önceki hafta"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Önceki</span>
                  </button>
                  {weekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setWeekOffset(0)}
                      className="min-h-[44px] px-3 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-white student-dark:bg-[#131B2E] hover:bg-[#F9FAFB] text-xs font-semibold text-[#0F766E] student-dark:text-sky-400"
                    >
                      Aktif Hafta
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWeekOffset((w) => w + 1)}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] text-xs font-semibold text-[#111827] student-dark:text-slate-100 inline-flex items-center justify-center gap-1"
                    aria-label="Sonraki hafta"
                  >
                    <span className="hidden sm:inline">Sonraki</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
                {weekDays.map((day) => (
                  <div
                    key={day.date}
                    className={`bg-white student-dark:bg-[#131B2E] rounded-2xl border flex flex-col min-w-0 ${
                      day.isToday
                        ? 'border-[#0F766E] student-dark:border-sky-400'
                        : 'border-[#E5E7EB] student-dark:border-slate-700/60'
                    }`}
                  >
                    <div
                      className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 tabular-nums rounded-t-2xl ${
                        day.isToday
                          ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 border-[#99F6E4] student-dark:border-sky-500/35'
                          : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#111827] student-dark:text-white">
                          {day.dayLabel} · {formatShortTrDate(day.date)}
                        </div>
                        {day.isToday && (
                          <div className="text-[10px] font-semibold text-[#0F766E] student-dark:text-sky-400">
                            Bugün
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-300 shrink-0">
                        {day.totalMins > 0 ? `${day.totalMins} dk` : '—'}
                      </span>
                    </div>

                    <div className="p-2.5 space-y-2 flex-1">
                      {day.tasks.length === 0 ? (
                        <div className="py-5 text-center text-[11px] text-[#9CA3AF] student-dark:text-slate-500">
                          Planlı blok yok
                        </div>
                      ) : (
                        day.tasks.map((task) => {
                          const statusMeta = getStatusTextClass(task);
                          const questMeta = decodeQuestTagMeta(task);
                          const isDone =
                            task.completed ||
                            task.status === 'Onaylandı' ||
                            task.status === 'Tamamlandı';
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => handleOpenTaskDetail(task)}
                              className={`w-full text-left p-2.5 rounded-xl border transition min-h-[44px] space-y-1 ${
                                isDone
                                  ? 'bg-[#F9FAFB] student-dark:bg-[#1D2742]/50 border-[#99F6E4] student-dark:border-emerald-500/30'
                                  : 'bg-white student-dark:bg-[#0B1020] border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#0F766E] student-dark:hover:border-sky-400'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[11px] tabular-nums">
                                <span className="font-semibold text-[#0F766E] student-dark:text-sky-400 truncate">
                                  {task.start_time ? `${task.start_time} · ` : ''}
                                  {task.subject}
                                </span>
                                {isDone && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-emerald-400 shrink-0" />
                                )}
                              </div>
                              {(questMeta.questKind !== 'standard') && (
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                    questMeta.questKind === 'boss'
                                      ? 'bg-[#FFFBEB] student-dark:bg-amber-500/20 text-[#B45309] student-dark:text-amber-300'
                                      : 'bg-[#F5F3FF] student-dark:bg-violet-500/20 text-[#6D28D9] student-dark:text-violet-300'
                                  }`}
                                >
                                  {questMeta.questKind === 'boss' ? 'Boss' : 'Etkinlik'}
                                </span>
                              )}
                              <div
                                className={`text-xs font-bold line-clamp-2 ${
                                  isDone
                                    ? 'line-through text-[#6B7280] student-dark:text-slate-500'
                                    : 'text-[#111827] student-dark:text-white'
                                }`}
                              >
                                {task.title}
                              </div>
                              {task.topic && (
                                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                                  {task.topic}
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-1 text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums pt-0.5">
                                <span>
                                  {task.duration_minutes} dk
                                  {task.target_questions ? ` · ${task.target_questions} soru` : ''}
                                </span>
                                <span className={`font-semibold ${statusMeta.className}`}>
                                  {statusMeta.label}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: GÜNLÜK GÖREV LİSTESİ */}
          {activeTab === 'daily' && (
            <div className="space-y-4">
              {groupedByDate.map(([dateKey, dayTasks]) => {
                const dayMins = dayTasks.reduce((a, t) => a + t.duration_minutes, 0);
                const dayQs = dayTasks.reduce((a, t) => a + (t.target_questions || 0), 0);
                return (
                  <div
                    key={dateKey}
                    className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden"
                  >
                    <div className="px-5 py-3.5 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Calendar className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400 shrink-0" />
                        <h4 className="font-bold text-sm text-[#111827] student-dark:text-white capitalize">
                          {formatLongTrDate(dateKey)}
                          {dateKey === todayIso ? ' (Bugün)' : ''}
                        </h4>
                      </div>
                      <span className="text-xs font-semibold text-[#6B7280] student-dark:text-slate-300 tabular-nums">
                        {dayTasks.length} blok · {dayMins} dk
                        {dayQs > 0 ? ` · ${dayQs} soru` : ''}
                      </span>
                    </div>

                    <div className="divide-y divide-[#E5E7EB] student-dark:divide-slate-700/60">
                      {dayTasks.map((task) => {
                        const statusMeta = getStatusTextClass(task);
                        const questMeta = decodeQuestTagMeta(task);
                        const isDone =
                          task.completed ||
                          task.status === 'Onaylandı' ||
                          task.status === 'Tamamlandı';
                        return (
                          <div
                            key={task.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FAFB] student-dark:hover:bg-[#1D2742]/60 transition"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => handleToggleProgramTask(task)}
                                aria-label={
                                  isDone ? 'Program bloğu tamamlandı' : 'Program bloğunu tamamla'
                                }
                                className="min-w-[44px] min-h-[44px] -m-1.5 flex items-center justify-center shrink-0"
                              >
                                <span
                                  className={`w-6 h-6 rounded-lg border flex items-center justify-center transition ${
                                    isDone
                                      ? 'bg-[#0F766E] student-dark:bg-emerald-500 border-[#0F766E] student-dark:border-emerald-500 text-white'
                                      : 'bg-white student-dark:bg-[#0B1020] border-[#D1D5DB] student-dark:border-slate-600 hover:border-[#0F766E] student-dark:hover:border-sky-400'
                                  }`}
                                >
                                  {isDone && <CheckCircle2 className="w-4 h-4" />}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenTaskDetail(task)}
                                className="text-left min-w-0 flex-1 space-y-1"
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                                  {task.start_time && (
                                    <span className="font-bold text-[#111827] student-dark:text-white">
                                      {task.start_time}
                                    </span>
                                  )}
                                  <span className="font-semibold text-[#0F766E] student-dark:text-sky-400">
                                    {task.subject}
                                  </span>
                                  {task.topic && (
                                    <>
                                      <span>·</span>
                                      <span className="text-[#111827] student-dark:text-slate-200">
                                        {task.topic}
                                      </span>
                                    </>
                                  )}
                                  {task.pedagogical_type && (
                                    <>
                                      <span>·</span>
                                      <span>
                                        {PEDAGOGICAL_TYPE_LABELS[task.pedagogical_type] ||
                                          task.pedagogical_type}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <div
                                  className={`font-bold text-sm ${
                                    isDone
                                      ? 'line-through text-[#6B7280] student-dark:text-slate-500'
                                      : 'text-[#111827] student-dark:text-white'
                                  }`}
                                >
                                  {task.title}
                                </div>
                                {questMeta.completionCriteria && (
                                  <div className="text-[11px] text-[#0F766E] student-dark:text-sky-300">
                                    Ölçüt: {questMeta.completionCriteria}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5" /> {task.duration_minutes} dk
                                  </span>
                                  {task.target_questions ? (
                                    <span>· {task.target_questions} soru</span>
                                  ) : null}
                                  <span>·</span>
                                  <span className="font-bold text-[#D97706] student-dark:text-amber-300">
                                    +{task.xp_reward ?? 50} XP
                                  </span>
                                  <span>·</span>
                                  <span className={`font-semibold ${statusMeta.className}`}>
                                    {statusMeta.label}
                                  </span>
                                </div>
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleOpenTaskDetail(task)}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white student-dark:bg-[#1D2742] hover:bg-[#F0FDFA] student-dark:hover:bg-slate-700 border border-[#E5E7EB] student-dark:border-slate-700 text-xs font-semibold text-[#0F766E] student-dark:text-sky-300 shrink-0 inline-flex items-center justify-center gap-1.5 transition"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Detay & Durum
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: DERS VE KONU DAĞILIMI */}
          {activeTab === 'subjects' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
              {subjectDistribution.map((subj) => (
                <div
                  key={subj.subject}
                  className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
                        {subj.subject}
                      </h4>
                      <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                        {subj.totalBlocks} blok · {subj.totalMinutes} dk ·{' '}
                        {subj.totalQuestions} hedef soru
                      </p>
                    </div>
                    <span className="text-sm font-extrabold text-[#0F766E] student-dark:text-sky-400">
                      %{subj.completionPct}
                    </span>
                  </div>

                  <div className="w-full h-2 bg-[#F3F4F6] student-dark:bg-[#0B1020] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] student-dark:bg-sky-400 rounded-full"
                      style={{ width: `${subj.completionPct}%` }}
                    />
                  </div>

                  <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
                    <span className="font-semibold text-[#111827] student-dark:text-slate-200">
                      Planlanan Konular:{' '}
                    </span>
                    {subj.topicList.length > 0 ? subj.topicList.join(' · ') : 'Genel çalışma bloğu'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Task Detail & Student Feedback Modal */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-task-detail-title"
        >
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700 w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-4 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
                  {selectedTask.subject}
                  {selectedTask.pedagogical_type
                    ? ` · ${
                        PEDAGOGICAL_TYPE_LABELS[selectedTask.pedagogical_type] ||
                        selectedTask.pedagogical_type
                      }`
                    : ''}
                </div>
                <h4
                  id="schedule-task-detail-title"
                  className="text-base font-extrabold text-[#111827] student-dark:text-white mt-0.5"
                >
                  {selectedTask.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskId(null)}
                aria-label="Kapat"
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl flex items-center justify-center text-[#6B7280] student-dark:text-slate-300 hover:bg-[#E5E7EB] student-dark:hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700 rounded-xl p-3.5 tabular-nums">
                <div>
                  <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                    Tarih & Saat
                  </span>
                  <strong className="text-[#111827] student-dark:text-white">
                    {selectedTask.due_date}
                    {selectedTask.start_time ? ` · ${selectedTask.start_time}` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                    Süre & Hedef Soru
                  </span>
                  <strong className="text-[#111827] student-dark:text-white">
                    {selectedTask.duration_minutes} dk
                    {selectedTask.target_questions
                      ? ` · ${selectedTask.target_questions} soru`
                      : ''}
                  </strong>
                </div>
                {selectedTask.unit && (
                  <div>
                    <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                      Ünite
                    </span>
                    <strong className="text-[#111827] student-dark:text-white">
                      {selectedTask.unit}
                    </strong>
                  </div>
                )}
                {selectedTask.topic && (
                  <div>
                    <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                      Konu
                    </span>
                    <strong className="text-[#111827] student-dark:text-white">
                      {selectedTask.topic}
                    </strong>
                  </div>
                )}
                {selectedTask.subtopic && (
                  <div>
                    <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                      Alt Konu
                    </span>
                    <strong className="text-[#111827] student-dark:text-white">
                      {selectedTask.subtopic}
                    </strong>
                  </div>
                )}
                {selectedTask.source_reference && (
                  <div>
                    <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                      Kaynak Önerisi
                    </span>
                    <strong className="text-[#111827] student-dark:text-white">
                      {selectedTask.source_reference}
                    </strong>
                  </div>
                )}
                {selectedTask.repetition_date && (
                  <div>
                    <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                      Aralıklı Tekrar Tarihi
                    </span>
                    <strong className="text-[#0F766E] student-dark:text-sky-400">
                      {selectedTask.repetition_date}
                    </strong>
                  </div>
                )}
                <div>
                  <span className="text-[#6B7280] student-dark:text-slate-400 block text-[11px]">
                    Mevcut Durum
                  </span>
                  <strong className={getStatusTextClass(selectedTask).className}>
                    {getStatusTextClass(selectedTask).label}
                  </strong>
                </div>
              </div>

              {selectedTaskMeta?.completionCriteria && (
                <div className="p-3.5 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 space-y-1">
                  <div className="font-bold text-[#0F766E] student-dark:text-sky-300">
                    Tamamlama Ölçütü
                  </div>
                  <p className="text-[#111827] student-dark:text-slate-100 leading-relaxed">
                    {selectedTaskMeta.completionCriteria}
                  </p>
                </div>
              )}

              {selectedTask.learning_outcome && (
                <div className="p-3.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 space-y-1">
                  <div className="font-bold text-[#111827] student-dark:text-white">Hedef Kazanım</div>
                  <p className="text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                    {selectedTask.learning_outcome}
                  </p>
                </div>
              )}

              {selectedTaskMeta?.cleanCoachNote && (
                <div className="p-3.5 rounded-xl bg-[#F0FDFA] student-dark:bg-[#1D2742] border border-[#99F6E4] student-dark:border-sky-500/30 space-y-1">
                  <div className="font-bold text-[#0F766E] student-dark:text-sky-400">
                    Koç Notu ({selectedTask.assigned_by || student.coach_name})
                  </div>
                  <p className="text-[#111827] student-dark:text-slate-100 leading-relaxed">
                    {selectedTaskMeta.cleanCoachNote}
                  </p>
                </div>
              )}

              {selectedTask.requires_proof && !selectedTask.proof_image_url && (
                <div className="p-3 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/15 border border-[#FDE68A] student-dark:border-amber-400/35 text-[#B45309] student-dark:text-amber-300 flex items-center justify-between gap-2">
                  <span>Bu blok tamamlama kanıtı gerektiriyor (XP koç onayında verilir).</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTaskId(null);
                      onNavigate('gorevlerim');
                    }}
                    className="font-bold underline shrink-0"
                  >
                    Kanıt Yükle
                  </button>
                </div>
              )}

              {/* Student Feedback Controls */}
              {selectedTask.status !== 'Onaylandı' && (
                <div className="space-y-3 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700">
                  <div>
                    <label
                      htmlFor="student-schedule-feedback-note"
                      className="block font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5"
                    >
                      Koçuna Notun (İsteğe Bağlı)
                    </label>
                    <textarea
                      id="student-schedule-feedback-note"
                      rows={2}
                      value={feedbackNote}
                      onChange={(e) => setFeedbackNote(e.target.value)}
                      placeholder="Zorlandığın nokta veya erteleme nedenini kısaca yazabilirsin..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-[#0B1020] text-xs text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyFeedback('Tamamlandı')}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-bold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Tamamlandı
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyFeedback('Ertelendi')}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/15 hover:bg-[#FEF3C7] border border-[#FDE68A] student-dark:border-amber-400/35 text-[#B45309] student-dark:text-amber-300 font-semibold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <PauseCircle className="w-4 h-4" />
                      Ertelendi
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyFeedback('Yardım istiyorum')}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FEF2F2] student-dark:bg-rose-500/15 hover:bg-[#FEE2E2] border border-[#FECACA] student-dark:border-rose-500/35 text-[#DC2626] student-dark:text-rose-300 font-semibold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <HelpCircle className="w-4 h-4" />
                      Yardım İstiyorum
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
