import { useMemo } from 'react';
import { Award, CheckCircle2 } from 'lucide-react';
import { StudentProfile, StudyTask } from '../types';

interface WeeklyGoalInsightProps {
  student: StudentProfile;
  tasks: StudyTask[];
  weeklyXpTarget?: number;
  onOpenTasks?: () => void;
}

export function WeeklyGoalInsight({
  student,
  tasks,
  weeklyXpTarget,
  onOpenTasks,
}: WeeklyGoalInsightProps) {
  const insight = useMemo(() => {
    const activeTasks = tasks.filter((t) => t.status !== 'İptal edildi');
    const completedTasks = activeTasks.filter(
      (t) => t.completed || t.status === 'Tamamlandı' || t.status === 'Onaylandı'
    );

    const assignedPotentialXp = activeTasks.reduce((sum, t) => sum + (t.xp_reward ?? 50), 0);
    const completedTaskXp = completedTasks.reduce((sum, t) => sum + (t.xp_reward ?? 50), 0);

    const targetXp = Math.max(
      100,
      weeklyXpTarget ?? Math.max(assignedPotentialXp, 500)
    );
    const earnedWeeklyXp = Math.max(student.weekly_xp || 0, completedTaskXp);
    const xpPercent = Math.min(100, Math.round((earnedWeeklyXp / targetXp) * 100));

    const taskPercent =
      activeTasks.length > 0
        ? Math.round((completedTasks.length / activeTasks.length) * 100)
        : 0;

    return {
      totalTasks: activeTasks.length,
      completedCount: completedTasks.length,
      taskPercent,
      targetXp,
      earnedWeeklyXp,
      xpPercent,
    };
  }, [tasks, student.weekly_xp, weeklyXpTarget]);

  const size = 68;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (insight.xpPercent / 100) * circumference;

  return (
    <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 flex items-center gap-4 transition-colors">
      <div
        className="relative shrink-0 flex items-center justify-center"
        style={{ width: size, height: size }}
        role="progressbar"
        aria-valuenow={insight.xpPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Haftalık XP hedef tamamlama yüzdesi %${insight.xpPercent}`}
      >
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-[#F3F4F6] student-dark:text-slate-700/70"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-[#0F766E] student-dark:text-sky-400 transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <span className="absolute text-xs font-extrabold text-[#111827] student-dark:text-white tabular-nums">
          %{insight.xpPercent}
        </span>
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#111827] student-dark:text-slate-100 truncate">
            Haftalık Hedef Özeti
          </span>
          <span className="text-[11px] font-bold text-[#D97706] student-dark:text-amber-300 tabular-nums inline-flex items-center gap-1 shrink-0">
            <Award className="w-3.5 h-3.5" />
            {insight.earnedWeeklyXp} / {insight.targetXp} XP
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400 tabular-nums">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-emerald-400 shrink-0" />
          <span className="truncate">
            {insight.totalTasks > 0
              ? `${insight.completedCount} / ${insight.totalTasks} atanan görev (%${insight.taskPercent})`
              : 'Henüz atanan görev bulunmuyor'}
          </span>
        </div>

        {onOpenTasks && (
          <button
            type="button"
            onClick={onOpenTasks}
            className="text-[11px] font-semibold text-[#0F766E] student-dark:text-sky-400 hover:underline whitespace-nowrap"
          >
            Görev İlerlemesini Gör
          </button>
        )}
      </div>
    </div>
  );
}
