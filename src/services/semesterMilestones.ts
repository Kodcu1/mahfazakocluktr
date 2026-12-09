import { ExamType, PomodoroSession, StudyLog } from '../types';

export interface SemesterMilestone {
  id: string;
  title: string;
  subtitle: string;
  targetDate: string; // YYYY-MM-DD
  dateLabel: string;
  progressMarker: number; // 0-100
  status: 'completed' | 'active' | 'upcoming';
}

export interface StudyStreakBadge {
  id: string;
  title: string;
  description: string;
  requiredDays: number;
  xpBonus: number;
  tier: 'bronze' | 'silver' | 'gold' | 'teal' | 'emerald';
}

export const STUDY_STREAK_BADGES: StudyStreakBadge[] = [
  {
    id: 'streak_3',
    title: 'İlk Kıvılcım',
    description: '3 gün kesintisiz çalışma kaydı veya odak seansı',
    requiredDays: 3,
    xpBonus: 50,
    tier: 'bronze',
  },
  {
    id: 'streak_7',
    title: 'Haftalık Ritim',
    description: '7 gün boyunca düzenli çalışma disiplini',
    requiredDays: 7,
    xpBonus: 100,
    tier: 'silver',
  },
  {
    id: 'streak_14',
    title: 'İki Haftalık İvme',
    description: '14 gün kesintisiz çalışma serisi',
    requiredDays: 14,
    xpBonus: 200,
    tier: 'gold',
  },
  {
    id: 'streak_30',
    title: 'Aylık Disiplin Ustası',
    description: '30 gün boyunca aralıksız çalışma istikrarı',
    requiredDays: 30,
    xpBonus: 400,
    tier: 'teal',
  },
  {
    id: 'streak_60',
    title: 'Dönem Efsanesi',
    description: '60 gün kesintisiz sınav hazırlık maratonu',
    requiredDays: 60,
    xpBonus: 750,
    tier: 'emerald',
  },
];

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function formatTurkishShortDate(iso: string): string {
  try {
    return parseIsoDateLocal(iso).toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return iso;
  }
}

export function getExamCycleDates(
  examType: ExamType,
  referenceDate = new Date()
): {
  cycleLabel: string;
  examTitle: string;
  seasonStartIso: string;
  examDateIso: string;
  daysRemaining: number;
  milestones: SemesterMilestone[];
  progressPercent: number;
} {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );

  const month = today.getMonth() + 1;
  const currentYear = today.getFullYear();

  const examMonthDay =
    examType === 'LGS'
      ? { month: 6, day: 14, title: 'LGS Merkezi Sınavı' }
      : examType === 'KPSS'
      ? { month: 7, day: 19, title: 'KPSS Genel Yetenek / Kültür' }
      : { month: 6, day: 20, title: 'YKS (TYT · AYT) Sınavı' };

  const thisYearExam = new Date(currentYear, examMonthDay.month - 1, examMonthDay.day, 12, 0, 0);
  const examYear =
    today.getTime() <= thisYearExam.getTime() ? currentYear : currentYear + 1;
  const startYear = examYear - 1;

  const seasonStart = new Date(startYear, 8, 1, 12, 0, 0); // Sept 1
  const examDate = new Date(examYear, examMonthDay.month - 1, examMonthDay.day, 12, 0, 0);

  const totalSpanMs = Math.max(1, examDate.getTime() - seasonStart.getTime());
  const elapsedMs = Math.max(0, Math.min(totalSpanMs, today.getTime() - seasonStart.getTime()));
  const progressPercent = Math.round((elapsedMs / totalSpanMs) * 100);
  const daysRemaining = Math.max(
    0,
    Math.ceil((examDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  );

  const rawMilestones: Array<{
    id: string;
    title: string;
    subtitle: string;
    date: Date;
    progressMarker: number;
  }> = [
    {
      id: 'm-start',
      title: 'Dönem Başlangıcı',
      subtitle: 'Temel ders programı ve hedef belirleme',
      date: seasonStart,
      progressMarker: 0,
    },
    {
      id: 'm-nov',
      title: '1. Ara Tarama',
      subtitle: 'İlk ünite bitişi ve hız denemesi',
      date: new Date(startYear, 10, 15, 12, 0, 0),
      progressMarker: 25,
    },
    {
      id: 'm-jan',
      title: 'Yarıyıl Kampı',
      subtitle: 'Kapsamlı konu tekrarı ve ara dönem analizi',
      date: new Date(examYear, 0, 25, 12, 0, 0),
      progressMarker: 50,
    },
    {
      id: 'm-apr',
      title: 'Bahar Seri Denemeleri',
      subtitle: 'Branş net optimizasyonu ve süre yönetimi',
      date: new Date(examYear, 3, 10, 12, 0, 0),
      progressMarker: 75,
    },
    {
      id: 'm-may',
      title: 'Son Düzlük Provaları',
      subtitle: 'Çıkmış sorular ve genel tekrar kampı',
      date: new Date(examYear, 4, 20, 12, 0, 0),
      progressMarker: 90,
    },
    {
      id: 'm-exam',
      title: examMonthDay.title,
      subtitle: 'Büyük sınav günü ve hedefe varış',
      date: examDate,
      progressMarker: 100,
    },
  ];

  let activeAssigned = false;
  const milestones: SemesterMilestone[] = rawMilestones.map((m, idx) => {
    const targetIso = toIsoDate(m.date);
    let status: SemesterMilestone['status'];
    if (today.getTime() >= m.date.getTime()) {
      const next = rawMilestones[idx + 1];
      if (!activeAssigned && (!next || today.getTime() < next.date.getTime())) {
        status = 'active';
        activeAssigned = true;
      } else {
        status = 'completed';
      }
    } else if (!activeAssigned && month >= 1 && idx === 0) {
      status = 'active';
      activeAssigned = true;
    } else {
      status = 'upcoming';
    }

    return {
      id: m.id,
      title: m.title,
      subtitle: m.subtitle,
      targetDate: targetIso,
      dateLabel: formatTurkishShortDate(targetIso),
      progressMarker: m.progressMarker,
      status,
    };
  });

  return {
    cycleLabel: `${startYear}–${examYear} Akademik Dönemi`,
    examTitle: examMonthDay.title,
    seasonStartIso: toIsoDate(seasonStart),
    examDateIso: toIsoDate(examDate),
    daysRemaining,
    milestones,
    progressPercent,
  };
}

export function collectStudiedDatesMap(
  studyLogs: StudyLog[],
  pomodoroSessions: PomodoroSession[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const log of studyLogs) {
    const iso = (log.date || '').slice(0, 10);
    if (!iso) continue;
    map.set(iso, (map.get(iso) || 0) + Math.max(0, Number(log.duration_minutes) || 0));
  }
  for (const session of pomodoroSessions) {
    if (!session.completed) continue;
    const iso = (session.ended_at || session.started_at || '').slice(0, 10);
    if (!iso) continue;
    map.set(iso, (map.get(iso) || 0) + Math.max(0, Number(session.actual_minutes) || 0));
  }
  return map;
}

export function computeConsecutiveStudyStreak(
  studyLogs: StudyLog[],
  pomodoroSessions: PomodoroSession[],
  referenceDate = new Date()
): number {
  const studiedMap = collectStudiedDatesMap(studyLogs, pomodoroSessions);
  if (studiedMap.size === 0) return 0;

  const cursor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  const todayIso = toIsoDate(cursor);

  // If today hasn't been logged yet, check whether yesterday continues an active streak
  if (!studiedMap.has(todayIso)) {
    cursor.setDate(cursor.getDate() - 1);
    if (!studiedMap.has(toIsoDate(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (studiedMap.has(toIsoDate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export interface RecentStudyDay {
  dateIso: string;
  shortLabel: string;
  studied: boolean;
  minutes: number;
  isToday: boolean;
}

export function getRecentStudyDaysStrip(
  studyLogs: StudyLog[],
  pomodoroSessions: PomodoroSession[],
  days = 14,
  referenceDate = new Date()
): RecentStudyDay[] {
  const studiedMap = collectStudiedDatesMap(studyLogs, pomodoroSessions);
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  const todayIso = toIsoDate(today);
  const list: RecentStudyDay[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const iso = toIsoDate(d);
    const minutes = studiedMap.get(iso) || 0;
    list.push({
      dateIso: iso,
      shortLabel: d.toLocaleDateString('tr-TR', { weekday: 'narrow' }),
      studied: studiedMap.has(iso),
      minutes,
      isToday: iso === todayIso,
    });
  }
  return list;
}

export function evaluateStudyStreakRewards(params: {
  currentStreakDays: number;
  studyLogs: StudyLog[];
  pomodoroSessions: PomodoroSession[];
  currentAchievements: string[];
}): {
  effectiveStreak: number;
  newlyUnlockedBadges: StudyStreakBadge[];
  mergedAchievements: string[];
} {
  const { currentStreakDays, studyLogs, pomodoroSessions, currentAchievements } = params;
  const computedStreak = computeConsecutiveStudyStreak(studyLogs, pomodoroSessions);
  const effectiveStreak = Math.max(currentStreakDays || 0, computedStreak);

  const existingSet = new Set(currentAchievements);
  const newlyUnlockedBadges: StudyStreakBadge[] = [];

  for (const badge of STUDY_STREAK_BADGES) {
    if (effectiveStreak >= badge.requiredDays) {
      if (!existingSet.has(badge.title)) {
        newlyUnlockedBadges.push(badge);
        existingSet.add(badge.title);
      }
    }
  }

  return {
    effectiveStreak,
    newlyUnlockedBadges,
    mergedAchievements: Array.from(existingSet),
  };
}
