import { useMemo } from 'react';
import {
  Calendar,
  CheckCircle2,
  Flame,
  Lock,
  Milestone,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { ExamType, PomodoroSession, StudyLog } from '../types';
import {
  getExamCycleDates,
  getRecentStudyDaysStrip,
  STUDY_STREAK_BADGES,
  computeConsecutiveStudyStreak,
} from '../services/semesterMilestones';

interface SemesterMilestonesCardProps {
  examType: ExamType;
  streakDays: number;
  achievements: string[];
  studyLogs: StudyLog[];
  pomodoroSessions: PomodoroSession[];
  compact?: boolean;
}

export function SemesterMilestonesCard({
  examType,
  streakDays,
  achievements,
  studyLogs,
  pomodoroSessions,
  compact = false,
}: SemesterMilestonesCardProps) {
  const cycle = useMemo(() => getExamCycleDates(examType), [examType]);
  const computedStreak = useMemo(
    () => computeConsecutiveStudyStreak(studyLogs, pomodoroSessions),
    [studyLogs, pomodoroSessions]
  );
  const effectiveStreak = Math.max(streakDays || 0, computedStreak);
  const recentStrip = useMemo(
    () => getRecentStudyDaysStrip(studyLogs, pomodoroSessions, 14),
    [studyLogs, pomodoroSessions]
  );

  const unlockedCount = useMemo(
    () =>
      STUDY_STREAK_BADGES.filter(
        (b) => effectiveStreak >= b.requiredDays || achievements.includes(b.title)
      ).length,
    [effectiveStreak, achievements]
  );

  const activeMilestone =
    cycle.milestones.find((m) => m.status === 'active') ||
    cycle.milestones[cycle.milestones.length - 1];

  return (
    <section className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E] student-dark:text-sky-400">
            <Milestone className="w-4 h-4" />
            <span>Dönem Kilometre Taşları · {cycle.cycleLabel}</span>
          </div>
          <h3 className="text-lg font-extrabold text-[#111827] student-dark:text-white">
            {cycle.examTitle} Yol Haritası
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Aktif aşama: <strong className="text-[#111827] student-dark:text-white">{activeMilestone.title}</strong> —{' '}
            {activeMilestone.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
          <div className="px-3.5 py-2 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 text-right">
            <div className="text-[10px] font-semibold text-[#0F766E] student-dark:text-sky-300 flex items-center justify-end gap-1">
              <Calendar className="w-3 h-3" />
              Sınava Kalan
            </div>
            <div className="text-base font-extrabold text-[#111827] student-dark:text-white">
              {cycle.daysRemaining} Gün
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-500/30 text-right">
            <div className="text-[10px] font-semibold text-[#D97706] student-dark:text-amber-300 flex items-center justify-end gap-1">
              <Flame className="w-3 h-3" />
              Çalışma Serisi
            </div>
            <div className="text-base font-extrabold text-[#111827] student-dark:text-white">
              {effectiveStreak} Gün
            </div>
          </div>
        </div>
      </div>

      {/* Semester Timeline Bar */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
          <span className="text-[#6B7280] student-dark:text-slate-400">Dönem Zaman İlerlemesi</span>
          <span className="text-[#0F766E] student-dark:text-sky-400">%{cycle.progressPercent}</span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-[#F3F4F6] student-dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#0F766E] student-dark:bg-sky-400 transition-all duration-300 motion-reduce:transition-none"
            style={{ width: `${cycle.progressPercent}%` }}
          />
        </div>

        <div className={`grid gap-2.5 pt-1 ${compact ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6'}`}>
          {cycle.milestones.map((m) => {
            const isCompleted = m.status === 'completed';
            const isActive = m.status === 'active';
            return (
              <div
                key={m.id}
                className={`p-3 rounded-xl border transition ${
                  isActive
                    ? 'bg-[#FFFBEB] student-dark:bg-amber-500/10 border-[#FDE68A] student-dark:border-amber-500/30'
                    : isCompleted
                    ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/10 border-[#99F6E4] student-dark:border-emerald-500/30'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      isActive
                        ? 'text-[#D97706] student-dark:text-amber-300'
                        : isCompleted
                        ? 'text-[#0F766E] student-dark:text-emerald-300'
                        : 'text-[#6B7280] student-dark:text-slate-400'
                    }`}
                  >
                    {m.dateLabel}
                  </span>
                  {isCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-emerald-400 shrink-0" />
                  ) : isActive ? (
                    <Sparkles className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400 shrink-0" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#D1D5DB] student-dark:bg-slate-600 shrink-0" />
                  )}
                </div>
                <div className="text-xs font-bold text-[#111827] student-dark:text-white leading-snug">
                  {m.title}
                </div>
                {!compact && (
                  <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 mt-0.5 leading-snug line-clamp-2">
                    {m.subtitle}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 14-Day Consistency Strip + Study Streak Badges */}
      <div className="pt-4 border-t border-[#E5E7EB] student-dark:border-slate-700/60 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#111827] student-dark:text-white flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-[#D97706] student-dark:text-amber-400" />
              Çalışma Serisi Rozetleri ({unlockedCount}/{STUDY_STREAK_BADGES.length})
            </h4>
            <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
              Düzenli çalışma kaydı veya odak oturumu tamamladıkça seri rozetleri ve bonus XP
              kazanırsın.
            </p>
          </div>

          <div className="flex items-center gap-1" aria-label="Son 14 günlük çalışma istikrarı">
            {recentStrip.map((day) => (
              <div
                key={day.dateIso}
                title={`${day.dateIso}: ${day.studied ? `${day.minutes} dk çalışıldı` : 'Kayıt yok'}`}
                className={`w-6 h-7 rounded-lg border flex flex-col items-center justify-center text-[10px] font-bold tabular-nums transition ${
                  day.studied
                    ? 'bg-[#0F766E] student-dark:bg-emerald-500 border-[#0F766E] student-dark:border-emerald-400 text-white student-dark:text-slate-950'
                    : day.isToday
                    ? 'bg-[#FFFBEB] student-dark:bg-amber-500/20 border-[#D97706] student-dark:border-amber-400 text-[#D97706] student-dark:text-amber-300'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60 text-[#6B7280] student-dark:text-slate-400'
                }`}
              >
                {day.shortLabel}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {STUDY_STREAK_BADGES.map((badge) => {
            const unlocked =
              effectiveStreak >= badge.requiredDays || achievements.includes(badge.title);
            const pct = Math.min(100, Math.round((effectiveStreak / badge.requiredDays) * 100));
            const remainingDays = Math.max(0, badge.requiredDays - effectiveStreak);

            return (
              <div
                key={badge.id}
                className={`p-3.5 rounded-xl border space-y-2 transition ${
                  unlocked
                    ? 'bg-[#FFFBEB] student-dark:bg-amber-500/10 border-[#FDE68A] student-dark:border-amber-500/30'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums ${
                      unlocked
                        ? 'text-[#D97706] student-dark:text-amber-300'
                        : 'text-[#6B7280] student-dark:text-slate-400'
                    }`}
                  >
                    {unlocked ? (
                      <Flame className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#9CA3AF]" />
                    )}
                    {badge.requiredDays} Gün
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums ${
                      unlocked
                        ? 'bg-white student-dark:bg-slate-900 text-[#0F766E] student-dark:text-emerald-300 border border-[#99F6E4] student-dark:border-emerald-500/30'
                        : 'bg-white student-dark:bg-slate-900 text-[#6B7280] student-dark:text-slate-400 border border-[#E5E7EB] student-dark:border-slate-700'
                    }`}
                  >
                    +{badge.xpBonus} XP
                  </span>
                </div>

                <div>
                  <div className="text-xs font-extrabold text-[#111827] student-dark:text-white">
                    {badge.title}
                  </div>
                  <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 leading-snug mt-0.5">
                    {badge.description}
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="w-full h-1.5 rounded-full bg-white student-dark:bg-slate-800 border border-[#E5E7EB] student-dark:border-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        unlocked
                          ? 'bg-[#D97706] student-dark:bg-amber-400'
                          : 'bg-[#0F766E] student-dark:bg-sky-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[10px] font-semibold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    {unlocked ? 'Rozet Kazanıldı' : `${remainingDays} gün kaldı`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
