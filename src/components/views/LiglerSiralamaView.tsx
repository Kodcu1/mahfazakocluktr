import { useState, useEffect, useMemo } from 'react';
import {
  Lock,
  CheckCircle2,
  Award,
  Calendar,
  Database,
  ShieldCheck,
  Sparkles,
  Crown,
  X,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  History,
  Flame,
  Filter,
} from 'lucide-react';
import {
  CharacterAppearanceConfig,
  ExamType,
  GameWorldConfig,
  LeaderboardUser,
  LeagueSeasonConfig,
  StudentProfile,
  XpTransaction,
} from '../../types';
import {
  computeAcademicLevel,
  computeActiveSeasonScore,
  DEFAULT_LEAGUE_SEASON_CONFIG,
  normalizeGameWorldConfig,
  sortActiveLeagues,
} from '../../config/leagueAndXpConfig';
import { UserAvatar } from '../UserAvatar';
import { LeagueCrestSvg } from '../common/LeagueCrests';
import { fetchLeaderboardFromSupabase } from '../../services/supabaseCapabilities';
import {
  resolveEffectiveLeaderboardVisibility,
  sanitizeLeaderboardEntry,
} from '../../services/xpTopUpService';

interface LiglerSiralamaViewProps {
  student: StudentProfile;
  appearance?: CharacterAppearanceConfig;
  leagueSeasonConfig?: LeagueSeasonConfig;
  gameWorldConfig?: GameWorldConfig;
  xpTransactions?: XpTransaction[];
}

interface LeagueStage {
  id: string;
  name: string;
  worldTitle: string;
  description: string;
  promotionRule: string;
  demotionRule: string;
  minXp: number;
  maxXp: number | null;
  rewardLabel: string;
  accent: string;
  glow: string;
}

type ExamFilterKey =
  | 'ALL'
  | ExamType
  | 'YKS_sayisal'
  | 'YKS_esit_agirlik'
  | 'YKS_sozel'
  | 'YKS_dil';

const EXAM_FILTERS: Array<{ id: ExamFilterKey; label: string }> = [
  { id: 'ALL', label: 'Genel Sıralama' },
  { id: 'LGS', label: 'LGS' },
  { id: 'KPSS', label: 'KPSS' },
  { id: 'YKS', label: 'YKS (Tüm)' },
  { id: 'YKS_sayisal', label: 'YKS SAY' },
  { id: 'YKS_esit_agirlik', label: 'YKS EA' },
  { id: 'YKS_sozel', label: 'YKS SÖZ' },
  { id: 'YKS_dil', label: 'YKS DİL' },
];

function buildDesktopNodes(count: number): Array<{ x: number; y: number }> {
  if (count <= 1) return [{ x: 500, y: 170 }];
  return Array.from({ length: count }, (_, idx) => ({
    x: Math.round(70 + (860 * idx) / (count - 1)),
    y: idx % 2 === 0 ? 235 : 105,
  }));
}

function buildMobileNodes(count: number): Array<{ x: number; y: number }> {
  return Array.from({ length: count }, (_, idx) => ({
    x: idx % 2 === 0 ? 80 : 260,
    y: 62 + idx * 96,
  }));
}

function buildSmoothPath(pts: Array<{ x: number; y: number }>, vertical = false): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (vertical) {
      const midY = (p0.y + p1.y) / 2;
      d += ` C ${p0.x} ${midY}, ${p1.x} ${midY}, ${p1.x} ${p1.y}`;
    } else {
      const midX = (p0.x + p1.x) / 2;
      d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
    }
  }
  return d;
}

function getSeasonDates() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  return {
    start: fmt(monday),
    end: fmt(sunday),
    range: `${fmt(monday)} – ${fmt(sunday)}`,
  };
}

function getRemainingDaysLabel(endDate?: string): string {
  if (!endDate) return 'Aktif Hafta';
  const endMs = Date.parse(`${endDate}T23:59:59`);
  if (Number.isNaN(endMs)) return 'Aktif Sezon';
  const diffMs = endMs - Date.now();
  if (diffMs <= 0) return 'Sezon Kapanışında';
  const days = Math.ceil(diffMs / 86_400_000);
  return `${days} gün kaldı`;
}

export function LiglerSiralamaView({
  student,
  appearance,
  leagueSeasonConfig = DEFAULT_LEAGUE_SEASON_CONFIG,
  gameWorldConfig,
  xpTransactions = [],
}: LiglerSiralamaViewProps) {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const rankingRules = gw.rankingRules;
  const availableExamFilters = useMemo(() => {
    const filtered = EXAM_FILTERS.filter((f) => rankingRules.enabledGroups.includes(f.id));
    return filtered.length > 0 ? filtered : EXAM_FILTERS;
  }, [rankingRules.enabledGroups]);

  const [dbAvailable, setDbAvailable] = useState<boolean | null>(null);
  const [dbRows, setDbRows] = useState<LeaderboardUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStageIdx, setSelectedStageIdx] = useState<number | null>(null);
  const [showRankUpScene, setShowRankUpScene] = useState(false);
  const [examFilter, setExamFilter] = useState<ExamFilterKey>('ALL');

  useEffect(() => {
    if (!availableExamFilters.some((f) => f.id === examFilter)) {
      setExamFilter(availableExamFilters[0]?.id || 'ALL');
    }
  }, [availableExamFilters, examFilter]);

  const stages: LeagueStage[] = useMemo(() => {
    const active = sortActiveLeagues(leagueSeasonConfig.leagues);
    const source = active.length > 0 ? active : DEFAULT_LEAGUE_SEASON_CONFIG.leagues;
    return source.map((s) => ({
      id: s.id,
      name: s.name,
      worldTitle: s.worldTitle,
      description: s.description,
      promotionRule: s.promotionRule,
      demotionRule: s.demotionRule,
      minXp: s.minXp,
      maxXp: s.maxXp,
      rewardLabel: s.rewardLabel,
      accent: s.accentColor || '#0F766E',
      glow: 'rgba(15, 118, 110, 0.14)',
    }));
  }, [leagueSeasonConfig.leagues]);

  const activeSeason = useMemo(() => {
    return (
      leagueSeasonConfig.seasons.find((s) => s.id === leagueSeasonConfig.activeSeasonId) ||
      leagueSeasonConfig.seasons.find((s) => s.status === 'active') ||
      leagueSeasonConfig.seasons[0] ||
      null
    );
  }, [leagueSeasonConfig.seasons, leagueSeasonConfig.activeSeasonId]);

  const totalXp = student.earned_xp_total;
  const levelInfo = useMemo(() => computeAcademicLevel(totalXp), [totalXp]);
  const seasonScoreInfo = useMemo(
    () => computeActiveSeasonScore(xpTransactions, activeSeason),
    [xpTransactions, activeSeason]
  );
  const effectiveMySeasonScore =
    seasonScoreInfo.verifiedTxCount > 0 ? seasonScoreInfo.seasonScore : student.weekly_xp;

  const currentStageIndex = useMemo(() => {
    let matchedIdx = 0;
    for (let i = 0; i < stages.length; i++) {
      if (totalXp >= stages[i].minXp) {
        matchedIdx = i;
      }
    }
    return matchedIdx;
  }, [stages, totalXp]);

  const currentStage = stages[currentStageIndex] || stages[0];
  const nextStage = stages[currentStageIndex + 1] || null;
  const xpToNext = nextStage ? Math.max(0, nextStage.minXp - totalXp) : 0;

  const stageProgress = nextStage
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((totalXp - currentStage.minXp) /
              Math.max(1, nextStage.minXp - currentStage.minXp)) *
              100
          )
        )
      )
    : 100;

  const journeyRatio = useMemo(() => {
    if (stages.length <= 1) return 1;
    const segFraction = nextStage
      ? (totalXp - currentStage.minXp) / Math.max(1, nextStage.minXp - currentStage.minXp)
      : 0;
    const raw =
      (currentStageIndex + Math.min(0.95, Math.max(0, segFraction))) / (stages.length - 1);
    return Math.min(1, Math.max(0.03, raw));
  }, [currentStageIndex, nextStage, totalXp, currentStage.minXp, stages.length]);

  const inspectedStageIdx = Math.min(
    selectedStageIdx ?? currentStageIndex,
    Math.max(0, stages.length - 1)
  );
  const inspectedStage = stages[inspectedStageIdx] || currentStage;

  const effectiveSelfPrivacy = useMemo(
    () =>
      resolveEffectiveLeaderboardVisibility({
        leaderboard_visibility: student.leaderboard_visibility,
        visibility: student.visibility,
      }),
    [student.leaderboard_visibility, student.visibility]
  );

  const selfHeroName = useMemo(
    () => (appearance?.heroName || student.hero_name || '').trim() || undefined,
    [appearance?.heroName, student.hero_name]
  );

  const selfHeroAvatar = useMemo(
    () => appearance || student.hero_avatar || null,
    [appearance, student.hero_avatar]
  );

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetchLeaderboardFromSupabase(student.id, activeSeason?.id || 'active-season').then((res) => {
      if (!mounted) return;
      setDbAvailable(res.available);
      if (res.available && res.rows.length > 0) {
        const mapped: LeaderboardUser[] = res.rows.map((r, idx) => {
          const isMe = r.is_current_user || r.id === student.id;
          if (!isMe) {
            return { ...r, rank: idx + 1 };
          }
          const selfSanitized = sanitizeLeaderboardEntry({
            row: {
              id: student.id,
              full_name: student.full_name,
              username: student.username,
              hero_name: selfHeroName,
              hero_avatar: selfHeroAvatar,
              leaderboard_visibility: effectiveSelfPrivacy,
              visibility: student.visibility,
              earned_xp_total: student.earned_xp_total,
              weekly_xp: effectiveMySeasonScore,
              league: currentStage.name,
              character_level: levelInfo.level,
              exam_type: student.exam_type,
              ayt_field: student.ayt_field,
              season_id: activeSeason?.id || 'active-season',
              is_self: true,
            },
            rank: idx + 1,
            currentUserId: student.id,
            activeSeasonId: activeSeason?.id || 'active-season',
          });
          return (
            selfSanitized || {
              ...r,
              rank: idx + 1,
              weekly_xp: student.weekly_xp,
              season_score: effectiveMySeasonScore,
              league: currentStage.name,
              character_level: levelInfo.level,
              is_current_user: true,
            }
          );
        });
        setDbRows(mapped);
      } else {
        setDbRows([]);
      }
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [
    student.id,
    student.full_name,
    student.username,
    student.weekly_xp,
    student.earned_xp_total,
    student.exam_type,
    student.ayt_field,
    student.visibility,
    selfHeroName,
    selfHeroAvatar,
    effectiveSelfPrivacy,
    effectiveMySeasonScore,
    currentStage.name,
    levelInfo.level,
    activeSeason?.id,
  ]);

  const allLeaderboardRows: LeaderboardUser[] = useMemo(() => {
    if (dbAvailable && dbRows.length > 0) {
      return [...dbRows]
        .sort((a, b) => (b.season_score ?? b.weekly_xp) - (a.season_score ?? a.weekly_xp))
        .map((r, idx) => ({ ...r, rank: idx + 1 }));
    }
    const selfFallback = sanitizeLeaderboardEntry({
      row: {
        id: student.id,
        full_name: student.full_name,
        username: student.username,
        hero_name: selfHeroName,
        hero_avatar: selfHeroAvatar,
        leaderboard_visibility: effectiveSelfPrivacy,
        visibility: student.visibility,
        earned_xp_total: student.earned_xp_total,
        weekly_xp: effectiveMySeasonScore,
        league: currentStage.name,
        character_level: levelInfo.level,
        exam_type: student.exam_type,
        ayt_field: student.ayt_field,
        season_id: activeSeason?.id || 'active-season',
        is_self: true,
      },
      rank: 1,
      currentUserId: student.id,
      activeSeasonId: activeSeason?.id || 'active-season',
    });
    return selfFallback ? [selfFallback] : [];
  }, [
    dbAvailable,
    dbRows,
    student,
    selfHeroName,
    selfHeroAvatar,
    effectiveSelfPrivacy,
    effectiveMySeasonScore,
    currentStage.name,
    levelInfo.level,
    activeSeason?.id,
  ]);

  const filteredRows = useMemo(() => {
    const base = allLeaderboardRows.filter((row) => {
      if (examFilter === 'ALL') return true;
      if (examFilter === 'LGS' || examFilter === 'KPSS' || examFilter === 'YKS') {
        return row.exam === examFilter;
      }
      const wantedField = examFilter.replace('YKS_', '');
      return row.exam === 'YKS' && row.ayt_field === wantedField;
    });
    return base.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [allLeaderboardRows, examFilter]);

  const promotionTopCount = activeSeason?.promotionTopCount ?? 3;
  const demotionBottomCount = activeSeason?.demotionBottomCount ?? 2;

  const weeklyChampions = useMemo(
    () =>
      [...filteredRows]
        .filter((r) => (r.weekly_xp || 0) > 0 || (r.season_score || 0) > 0)
        .sort((a, b) => b.weekly_xp - a.weekly_xp)
        .slice(0, 3),
    [filteredRows]
  );

  const season = useMemo(() => getSeasonDates(), []);
  const remainingSeasonLabel = useMemo(
    () => getRemainingDaysLabel(activeSeason?.endDate),
    [activeSeason?.endDate]
  );
  const desktopNodes = useMemo(() => buildDesktopNodes(stages.length), [stages.length]);
  const mobileNodes = useMemo(() => buildMobileNodes(stages.length), [stages.length]);
  const mobileSvgHeight = Math.max(400, stages.length * 96 + 40);
  const desktopPathD = useMemo(() => buildSmoothPath(desktopNodes, false), [desktopNodes]);
  const mobilePathD = useMemo(() => buildSmoothPath(mobileNodes, true), [mobileNodes]);

  const topThree = filteredRows.slice(0, 3);
  const seasonArchive = leagueSeasonConfig.seasonArchive || [];

  const personalRankSummary = useMemo(() => {
    const myIdx = filteredRows.findIndex((r) => r.is_current_user);
    const myRow = myIdx >= 0 ? filteredRows[myIdx] : null;
    const aboveRow = myIdx > 0 ? filteredRows[myIdx - 1] : null;
    const myScore = myRow ? (myRow.season_score ?? myRow.weekly_xp) : effectiveMySeasonScore;
    const aboveScore = aboveRow ? (aboveRow.season_score ?? aboveRow.weekly_xp) : null;
    const pointsToAbove =
      aboveScore !== null ? Math.max(0, aboveScore - myScore + 1) : 0;
    return {
      rank: myRow?.rank ?? student.rank ?? 1,
      totalInCohort: filteredRows.length,
      myScore,
      pointsToAbove,
      isLeader: myIdx === 0 && filteredRows.length > 0,
    };
  }, [filteredRows, effectiveMySeasonScore, student.rank]);

  const showCohortThresholdNotice =
    !loading &&
    examFilter !== 'ALL' &&
    filteredRows.length > 0 &&
    filteredRows.length < rankingRules.minCohortSizeForFairSplit;

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Top Progress Strip & Season 1 Banner */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4 max-w-2xl">
            <div className="p-2 rounded-2xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 shrink-0">
              <LeagueCrestSvg
                leagueName={currentStage.name}
                accentColor={currentStage.accent}
                size="lg"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#0F766E] student-dark:text-sky-400 font-semibold">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {activeSeason
                    ? `${activeSeason.name} (${activeSeason.startDate} – ${activeSeason.endDate})`
                    : `Haftalık Sezon: ${season.start} – ${season.end}`}
                </span>
                <span aria-hidden="true">·</span>
                <span className="px-2 py-0.5 rounded-md bg-[#FFFBEB] student-dark:bg-amber-500/15 text-[#D97706] student-dark:text-amber-300 border border-[#FDE68A] student-dark:border-amber-500/30 font-bold">
                  {remainingSeasonLabel}
                </span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827] student-dark:text-white">
                {currentStage.name} Ligi · Seviye {levelInfo.level}
              </h3>
              <p className="text-[#6B7280] student-dark:text-slate-400 text-xs sm:text-sm leading-relaxed">
                {currentStage.worldTitle} — Kalıcı XP’n {stages.length} kademeli lig konumunu belirlerken, aktif sezon puanın {activeSeason?.name || 'Sezon 1'} terfi ve düşme sıralamasına yansır.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowRankUpScene(true)}
            className="self-start lg:self-auto min-h-[42px] px-4 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] student-dark:bg-amber-500 student-dark:hover:bg-amber-400 student-dark:text-slate-950 text-white font-bold text-xs flex items-center gap-2 shrink-0 transition"
          >
            <Crown className="w-4 h-4" />
            Lig Armamı İncele
          </button>
        </div>

        {/* 5-Metric Progress Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-5 border-t border-[#E5E7EB] student-dark:border-slate-700/60 tabular-nums">
          <div className="bg-[#F0FDFA] student-dark:bg-sky-500/10 rounded-xl p-3 border border-[#99F6E4] student-dark:border-sky-500/30">
            <div className="text-[10px] text-[#0F766E] student-dark:text-sky-300 font-medium">
              Mevcut Lig
            </div>
            <div className="text-base sm:text-lg font-extrabold text-[#0F766E] student-dark:text-sky-300 mt-0.5">
              {currentStage.name}
            </div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">
              Kalıcı Toplam XP
            </div>
            <div className="text-base sm:text-lg font-extrabold text-[#111827] student-dark:text-white mt-0.5">
              {student.earned_xp_total.toLocaleString('tr-TR')} XP
            </div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">
              Aktif Sezon Puanı
            </div>
            <div className="text-base sm:text-lg font-extrabold text-[#0F766E] student-dark:text-emerald-400 mt-0.5">
              {effectiveMySeasonScore.toLocaleString('tr-TR')} XP
            </div>
          </div>
          <div className="bg-[#FFFBEB] student-dark:bg-amber-500/10 rounded-xl p-3 border border-[#FDE68A] student-dark:border-amber-500/30">
            <div className="text-[10px] text-[#D97706] student-dark:text-amber-300">
              Harcanabilir XP
            </div>
            <div className="text-base sm:text-lg font-extrabold text-[#D97706] student-dark:text-amber-300 mt-0.5">
              {student.xp.toLocaleString('tr-TR')} XP
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">
              Sonraki Lige Kalan
            </div>
            <div className="text-base sm:text-lg font-extrabold text-[#111827] student-dark:text-white mt-0.5">
              {nextStage ? `${xpToNext.toLocaleString('tr-TR')} XP` : 'Zirve'}
            </div>
          </div>
        </div>

        {/* Stage Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
            <span>
              {currentStage.name} ({currentStage.minXp.toLocaleString('tr-TR')} XP)
            </span>
            <span>
              {nextStage
                ? `${nextStage.name} (${nextStage.minXp.toLocaleString('tr-TR')} XP) · %${stageProgress}`
                : 'Maksimum Lig Aşaması (%100)'}
            </span>
          </div>
          <div className="w-full h-2.5 bg-[#F3F4F6] student-dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full mhfz-accent-bg student-dark:bg-gradient-to-r student-dark:from-sky-500 student-dark:to-amber-400 rounded-full transition-all duration-700 motion-reduce:transition-none"
              style={{ width: `${stageProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* WINDING 10-TIER SVG ACADEMIC MAP */}
      <div className="bg-[#F3F4F6] student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 sm:p-6 space-y-5 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-base sm:text-lg text-[#111827] student-dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D97706] student-dark:text-amber-400" />
              {stages.length} Kademeli Lig Haritası
            </h4>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
              İstasyonlara veya aşağıdaki arma kartlarına tıklayarak her ligin terfi, düşme ve ödül detayını incele.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 tabular-nums">
            Aşama {currentStageIndex + 1} / {stages.length}
          </span>
        </div>

        {/* 10-Tier Interactive Crest Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
          {stages.map((stage, idx) => {
            const isCompleted = idx < currentStageIndex;
            const isCurrent = idx === currentStageIndex;
            const isSelected = inspectedStageIdx === idx;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setSelectedStageIdx(idx)}
                className={`p-2 rounded-xl border text-center flex flex-col items-center gap-1 transition ${
                  isSelected
                    ? 'bg-white student-dark:bg-[#1D2742] border-[#0F766E] student-dark:border-sky-400 ring-2 ring-[#0F766E]/20 student-dark:ring-sky-400/20'
                    : isCurrent
                    ? 'bg-[#F0FDFA] student-dark:bg-sky-500/10 border-[#99F6E4] student-dark:border-sky-500/40'
                    : isCompleted
                    ? 'bg-white/90 student-dark:bg-[#162038] border-[#E5E7EB] student-dark:border-slate-700/60'
                    : 'bg-white/60 student-dark:bg-[#0F1629] border-[#E5E7EB] student-dark:border-slate-800 opacity-75 hover:opacity-100'
                }`}
              >
                <LeagueCrestSvg
                  leagueName={stage.name}
                  accentColor={stage.accent}
                  size="sm"
                />
                <div className="text-[11px] font-bold text-[#111827] student-dark:text-slate-100 truncate w-full">
                  {stage.name}
                </div>
                <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                  {stage.minXp.toLocaleString('tr-TR')}+
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop Winding Horizontal SVG Map */}
        <div className="hidden md:block relative rounded-2xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700/60 p-3">
          <svg
            viewBox="0 0 1000 320"
            className="w-full h-auto select-none"
            role="img"
            aria-label={`${stages.length} aşamalı kıvrımlı lig yolculuk haritası`}
          >
            <defs>
              <linearGradient id="mahfazaTrail" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#0F766E" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
              <radialGradient id="beaconGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
              </radialGradient>
            </defs>

            <path
              d={desktopPathD}
              fill="none"
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d={desktopPathD}
              fill="none"
              stroke="rgba(148, 163, 184, 0.2)"
              strokeWidth="2"
              strokeDasharray="7 9"
              strokeLinecap="round"
            />
            <path
              d={desktopPathD}
              fill="none"
              stroke="url(#mahfazaTrail)"
              strokeWidth="9"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={100}
              strokeDashoffset={Math.max(0, 100 - journeyRatio * 100)}
              className="transition-all duration-700 motion-reduce:transition-none"
            />

            {stages.map((stage, idx) => {
              const pt = desktopNodes[idx];
              const isCompleted = idx < currentStageIndex;
              const isCurrent = idx === currentStageIndex;
              const isSelected = inspectedStageIdx === idx;
              const labelAbove = pt.y > 160;

              return (
                <g
                  key={stage.id}
                  onClick={() => setSelectedStageIdx(idx)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`${stage.name} Ligi - ${stage.minXp} XP`}
                >
                  {isCurrent && (
                    <circle cx={pt.x} cy={pt.y} r="40" fill="url(#beaconGlow)" />
                  )}

                  {isSelected && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="28"
                      fill="none"
                      stroke="#0EA5E9"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                  )}

                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="21"
                    fill={
                      isCurrent
                        ? '#0F766E'
                        : isCompleted
                        ? '#1E293B'
                        : '#FFFFFF'
                    }
                    stroke={
                      isCurrent
                        ? '#F59E0B'
                        : isCompleted
                        ? '#38BDF8'
                        : '#94A3B8'
                    }
                    strokeWidth={isCurrent ? '3.5' : '2'}
                  />

                  <text
                    x={pt.x}
                    y={pt.y + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="800"
                    fill={isCurrent || isCompleted ? '#FFFFFF' : '#475569'}
                  >
                    {isCompleted ? '✓' : isCurrent ? '★' : `${idx + 1}`}
                  </text>

                  <text
                    x={pt.x}
                    y={labelAbove ? pt.y - 34 : pt.y + 40}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="700"
                    fill={isCurrent ? '#F59E0B' : '#64748B'}
                  >
                    {stage.name}
                  </text>
                  <text
                    x={pt.x}
                    y={labelAbove ? pt.y - 49 : pt.y + 54}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#94A3B8"
                  >
                    {stage.minXp.toLocaleString('tr-TR')}+
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Mobile Vertical Winding SVG Map */}
        <div className="md:hidden relative rounded-2xl bg-[#F9FAFB] student-dark:bg-[#0B1020] border border-[#E5E7EB] student-dark:border-slate-700/60 p-3">
          <svg
            viewBox={`0 0 340 ${mobileSvgHeight}`}
            className="w-full h-auto select-none"
            role="img"
            aria-label="Mobil dikey lig yolculuk haritası"
          >
            <defs>
              <linearGradient id="mahfazaMobileTrail" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#0F766E" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
            </defs>

            <path
              d={mobilePathD}
              fill="none"
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d={mobilePathD}
              fill="none"
              stroke="url(#mahfazaMobileTrail)"
              strokeWidth="8"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={100}
              strokeDashoffset={Math.max(0, 100 - journeyRatio * 100)}
              className="transition-all duration-700 motion-reduce:transition-none"
            />

            {stages.map((stage, idx) => {
              const pt = mobileNodes[idx];
              const isCompleted = idx < currentStageIndex;
              const isCurrent = idx === currentStageIndex;
              const isRight = pt.x > 170;

              return (
                <g
                  key={stage.id}
                  onClick={() => setSelectedStageIdx(idx)}
                  className="cursor-pointer"
                >
                  {isCurrent && (
                    <circle cx={pt.x} cy={pt.y} r="34" fill="rgba(14, 165, 233, 0.16)" />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="21"
                    fill={isCurrent ? '#0F766E' : isCompleted ? '#1E293B' : '#FFFFFF'}
                    stroke={isCurrent ? '#F59E0B' : isCompleted ? '#38BDF8' : '#94A3B8'}
                    strokeWidth={isCurrent ? '3.5' : '2'}
                  />
                  <text
                    x={pt.x}
                    y={pt.y + 4}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="800"
                    fill={isCurrent || isCompleted ? '#FFFFFF' : '#475569'}
                  >
                    {isCompleted ? '✓' : isCurrent ? '★' : `${idx + 1}`}
                  </text>

                  <text
                    x={isRight ? pt.x - 32 : pt.x + 32}
                    y={pt.y - 2}
                    textAnchor={isRight ? 'end' : 'start'}
                    fontSize="13"
                    fontWeight="700"
                    fill={isCurrent ? '#F59E0B' : '#64748B'}
                  >
                    {stage.name}
                  </text>
                  <text
                    x={isRight ? pt.x - 32 : pt.x + 32}
                    y={pt.y + 14}
                    textAnchor={isRight ? 'end' : 'start'}
                    fontSize="10"
                    fill="#94A3B8"
                  >
                    {stage.minXp.toLocaleString('tr-TR')}+ XP
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Station Detail Card */}
        <div className="bg-white student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2 rounded-2xl bg-[#F9FAFB] student-dark:bg-[#131B2E] border border-[#E5E7EB] student-dark:border-slate-700/60 shrink-0">
              <LeagueCrestSvg
                leagueName={inspectedStage.name}
                accentColor={inspectedStage.accent}
                size="md"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-[#0F766E] student-dark:text-sky-400">
                  {inspectedStage.worldTitle}
                </span>
                <span className="text-[#6B7280] student-dark:text-slate-500">·</span>
                <span className="text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                  {inspectedStage.minXp.toLocaleString('tr-TR')}
                  {inspectedStage.maxXp ? ` – ${inspectedStage.maxXp.toLocaleString('tr-TR')} XP` : '+ XP'}
                </span>
              </div>
              <h5 className="text-lg font-bold text-[#111827] student-dark:text-white mt-0.5">
                {inspectedStage.name} Ligi
              </h5>
              {inspectedStage.description && (
                <p className="text-xs text-[#6B7280] student-dark:text-slate-300 mt-0.5">
                  {inspectedStage.description}
                </p>
              )}
              <div className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1.5 space-y-0.5">
                <p>
                  Ödül: <strong className="text-[#D97706] student-dark:text-amber-400">{inspectedStage.rewardLabel}</strong>
                  {inspectedStage.promotionRule && <> · Terfi: {inspectedStage.promotionRule}</>}
                </p>
                {inspectedStage.demotionRule && (
                  <p>Düşme Kuralı: {inspectedStage.demotionRule}</p>
                )}
              </div>
            </div>
          </div>

          <div className="text-xs font-semibold shrink-0 tabular-nums">
            {inspectedStageIdx < currentStageIndex ? (
              <span className="px-3.5 py-2 rounded-xl bg-[#F0FDFA] student-dark:bg-emerald-500/15 text-[#0F766E] student-dark:text-emerald-300 border border-[#99F6E4] student-dark:border-emerald-500/30 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Tamamlandı
              </span>
            ) : inspectedStageIdx === currentStageIndex ? (
              <span className="px-3.5 py-2 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-300 border border-[#0F766E]/30 student-dark:border-sky-400/40 inline-block font-bold">
                Aktif Konumun
              </span>
            ) : (
              <span className="px-3.5 py-2 rounded-xl bg-[#F9FAFB] student-dark:bg-[#131B2E] text-[#6B7280] student-dark:text-slate-400 border border-[#E5E7EB] student-dark:border-slate-700/60 inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                {(inspectedStage.minXp - totalXp).toLocaleString('tr-TR')} XP kaldı
              </span>
            )}
          </div>
        </div>
      </div>

      {/* HAFTANIN ŞAMPİYONLARI */}
      {!loading && weeklyChampions.length > 0 && (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="font-bold text-sm sm:text-base text-[#111827] student-dark:text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#D97706] student-dark:text-amber-400" />
              Haftanın Şampiyonları ({EXAM_FILTERS.find((f) => f.id === examFilter)?.label})
            </h4>
            <span className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
              Yalnızca bu hafta doğrulanmış XP üreten gerçek öğrenciler listelenir
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {weeklyChampions.map((champ, idx) => (
              <div
                key={champ.id}
                className="rounded-xl p-3.5 border border-[#FDE68A] student-dark:border-amber-500/30 bg-[#FFFBEB]/60 student-dark:bg-amber-500/10 flex items-center gap-3"
              >
                <div className="w-8 h-8 rounded-lg bg-[#D97706] student-dark:bg-amber-500 text-white student-dark:text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0">
                  #{idx + 1}
                </div>
                <UserAvatar
                  src={champ.is_current_user || champ.id === student.id ? student.avatar_url : champ.avatar}
                  name={champ.name}
                  size="sm"
                  ringClassName="border-2 border-amber-400 rounded-full"
                  className="rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs text-[#111827] student-dark:text-white truncate">
                    {champ.name} {champ.is_current_user ? '(Sen)' : ''}
                  </div>
                  <div className="text-[11px] text-[#6B7280] student-dark:text-slate-300 tabular-nums">
                    Sv.{champ.character_level || 1} · {champ.weekly_xp} XP · {champ.league}
                  </div>
                </div>
                <LeagueCrestSvg leagueName={champ.league} size="xs" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SEASONAL LEADERBOARD + EXAM FILTERS + ZONES */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden">
        <div className="p-5 border-b border-[#E5E7EB] student-dark:border-slate-700/60 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
                {activeSeason?.name || 'Sezon'} Sıralaması{rankingRules.showPromotionDemotionZones ? ' ve Terfi / Düşme Bölgeleri' : ''}
              </h4>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                {rankingRules.showPromotionDemotionZones
                  ? `İlk ${promotionTopCount} terfi bölgesinde · Son ${demotionBottomCount} düşme uyarı bölgesinde · `
                  : ''}
                {rankingRules.requireVerifiedXpOnly
                  ? 'Yalnızca doğrulanmış XP üreten gerçek kullanıcılar listelenir.'
                  : 'Yalnızca gerçek kayıtlı kullanıcılar gösterilir.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] student-dark:text-emerald-400 shrink-0">
              <ShieldCheck className="w-4 h-4" />
              Gerçek Veri Modu (Bot Yok)
            </span>
          </div>

          {/* Personal Rank Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
            <div className="p-3 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30">
              <div className="text-[10px] font-semibold text-[#0F766E] student-dark:text-sky-300">
                Mevcut Sıran
              </div>
              <div className="text-base font-extrabold text-[#111827] student-dark:text-white mt-0.5">
                #{personalRankSummary.rank} / {Math.max(1, personalRankSummary.totalInCohort)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60">
              <div className="text-[10px] font-semibold text-[#6B7280] student-dark:text-slate-400">
                Bir Üst Sıraya Kalan
              </div>
              <div className="text-base font-extrabold text-[#111827] student-dark:text-white mt-0.5">
                {personalRankSummary.isLeader
                  ? 'Zirvedesin'
                  : `${personalRankSummary.pointsToAbove.toLocaleString('tr-TR')} Puan`}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60">
              <div className="text-[10px] font-semibold text-[#6B7280] student-dark:text-slate-400">
                Sonraki Lig Hedefi
              </div>
              <div className="text-base font-extrabold text-[#D97706] student-dark:text-amber-300 mt-0.5">
                {nextStage ? `${xpToNext.toLocaleString('tr-TR')} XP` : 'Maksimum Lig'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60">
              <div className="text-[10px] font-semibold text-[#6B7280] student-dark:text-slate-400">
                Sezon Kalan Süre
              </div>
              <div className="text-base font-extrabold text-[#0F766E] student-dark:text-emerald-300 mt-0.5">
                {remainingSeasonLabel}
              </div>
            </div>
          </div>

          {/* Exam Group Filters */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 mr-1 shrink-0">
              <Filter className="w-3.5 h-3.5" /> Grup:
            </span>
            {availableExamFilters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setExamFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition border ${
                  examFilter === f.id
                    ? 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950 border-[#111827] student-dark:border-sky-400'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#6B7280] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60 hover:text-[#111827] student-dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {effectiveSelfPrivacy !== 'hero_and_name' && (
          <div className="mx-4 mt-4 p-3 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-500/30 text-xs text-[#92400E] student-dark:text-amber-300">
            <strong>Gizlilik Tercihi Aktif:</strong>{' '}
            {effectiveSelfPrivacy === 'hidden'
              ? 'Sıralamada gizli moddasın; diğer öğrenciler seni göremez, kendi sıranı yalnızca sen görebilirsin.'
              : effectiveSelfPrivacy === 'anonymous'
              ? 'Sıralamada anonim kahraman kimliğiyle (maskeli portre) görünüyorsun.'
              : 'Sıralamada yalnızca takma adın ve kahraman avatarın gösteriliyor.'}
          </div>
        )}

        {showCohortThresholdNotice && (
          <div className="mx-4 mt-4 p-3 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0F766E] student-dark:text-sky-200">
            <span>
              Bu sınav grubundaki katılımcı sayısı ({filteredRows.length}) adil havuz eşiğinin ({rankingRules.minCohortSizeForFairSplit}) altında. Daha geniş rekabet için <strong>{rankingRules.fallbackGroupLabel}</strong> havuzunu inceleyebilirsin.
            </span>
            <button
              type="button"
              onClick={() => setExamFilter('ALL')}
              className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-bold text-[11px] shrink-0"
            >
              {rankingRules.fallbackGroupLabel}
            </button>
          </div>
        )}

        {dbAvailable === false && (
          <div className="m-4 p-4 rounded-xl bg-[#FFFBEB] student-dark:bg-amber-500/10 border border-[#FDE68A] student-dark:border-amber-500/30 flex items-start gap-3 text-xs text-[#D97706] student-dark:text-amber-300">
            <Database className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Çok Kullanıcılı Lig Verisi Durumu:</span> Supabase üzerinde{' '}
              <code className="font-mono bg-white/80 student-dark:bg-slate-900/70 px-1 rounded">
                profiles
              </code>{' '}
              tablosu veya erişim izni bulunmadığı için diğer öğrenciler listelenemiyor. Sahte rakip üretilmemiştir; kendi gerçek oturum veriniz gösterilmektedir.
            </div>
          </div>
        )}

        {dbAvailable && examFilter.startsWith('YKS_') && (
          <div className="mx-4 mt-4 p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[11px] text-[#6B7280] student-dark:text-slate-400">
            Not: Diğer öğrencilerin YKS alan bilgisi (<code className="font-mono">ayt_field</code>) ve işlem bazlı sezon defteri RLS politikaları nedeniyle yalnızca kendi profilinizde tam olarak doğrulanabilir; tüm YKS adaylarını görmek için <strong>YKS (Tüm)</strong> filtresini kullanabilirsiniz.
          </div>
        )}

        {/* Top 3 Podium Cards */}
        {!loading && topThree.length > 0 && (
          <div className="p-5 pb-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {topThree.map((u) => (
              <div
                key={u.id}
                className={`rounded-2xl p-4 border flex items-center gap-3.5 ${
                  u.rank === 1
                    ? 'bg-[#F0FDFA] student-dark:bg-amber-500/10 text-[#111827] student-dark:text-white border-[#0F766E] student-dark:border-amber-400/50'
                    : 'bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-white border-[#E5E7EB] student-dark:border-slate-700/60'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl font-extrabold text-sm flex items-center justify-center shrink-0 ${
                    u.rank === 1
                      ? 'bg-[#D97706] text-white'
                      : u.rank === 2
                      ? 'bg-[#D1D5DB] student-dark:bg-slate-400 text-[#111827]'
                      : 'bg-[#FEF2F2] student-dark:bg-rose-500/20 text-[#DC2626] student-dark:text-rose-300'
                  }`}
                >
                  #{u.rank}
                </div>
                <UserAvatar
                  src={u.is_current_user || u.id === student.id ? student.avatar_url : u.avatar}
                  name={u.name}
                  size="md"
                  ringClassName={u.rank === 1 ? 'border-2 border-amber-400 rounded-full' : 'border-2 border-teal-500 rounded-full'}
                  className="rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">
                    {u.name} {u.is_current_user ? '(Sen)' : ''}
                  </div>
                  <div className="text-xs truncate tabular-nums text-[#6B7280] student-dark:text-slate-300">
                    Sv.{u.character_level || 1} · {u.exam} · {u.league} · {u.season_score ?? u.weekly_xp} XP
                  </div>
                </div>
                <LeagueCrestSvg leagueName={u.league} size="sm" />
              </div>
            ))}
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
            Sıralama verileri kontrol ediliyor...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
            Seçili sınav grubunda henüz doğrulanmış öğrenci kaydı bulunamadı.
          </div>
        ) : (
          <div className="overflow-x-auto p-2 sm:p-4">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700/60 text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400">
                  <th className="py-3 px-4">Sıra</th>
                  <th className="py-3 px-4">Öğrenci</th>
                  <th className="py-3 px-3">Sınav</th>
                  <th className="py-3 px-3">Lig</th>
                  {rankingRules.showPromotionDemotionZones && (
                    <th className="py-3 px-3 text-center">Sezon Bölgesi</th>
                  )}
                  <th className="py-3 px-4 text-right">Sezon / Haftalık XP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] student-dark:divide-slate-800 text-sm tabular-nums">
                {filteredRows.map((u) => {
                  const totalCount = filteredRows.length;
                  const isPromo = u.rank <= promotionTopCount;
                  const isDemoZone =
                    totalCount > promotionTopCount + demotionBottomCount &&
                    u.rank > totalCount - demotionBottomCount;

                  return (
                    <tr
                      key={u.id}
                      className={
                        u.is_current_user
                          ? 'bg-[#F0FDFA]/70 student-dark:bg-sky-500/10 font-semibold'
                          : 'hover:bg-[#F9FAFB] student-dark:hover:bg-[#1D2742]/60'
                      }
                    >
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold ${
                            u.rank === 1
                              ? 'bg-[#D97706] text-white'
                              : u.rank === 2
                              ? 'bg-[#D1D5DB] student-dark:bg-slate-400 text-[#111827]'
                              : u.rank === 3
                              ? 'bg-[#FEF2F2] student-dark:bg-rose-500/20 text-[#DC2626] student-dark:text-rose-300'
                              : 'bg-[#F3F4F6] student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-300'
                          }`}
                        >
                          #{u.rank}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            src={u.is_current_user || u.id === student.id ? student.avatar_url : u.avatar}
                            name={u.name}
                            size="sm"
                            ringClassName="border-2 border-slate-300 dark:border-slate-700 rounded-full"
                            className="rounded-full"
                          />
                          <div>
                            <div className="text-[#111827] student-dark:text-white font-semibold flex flex-wrap items-center gap-1.5">
                              <span>{u.name}</span>
                              {u.is_current_user && (
                                <span className="text-xs text-[#0F766E] student-dark:text-sky-400">
                                  (Sen)
                                </span>
                              )}
                              {u.is_current_user && u.privacy_mode === 'hidden' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 student-dark:text-amber-300 text-[10px] font-bold">
                                  Gizli
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                              Seviye {u.character_level || 1}
                              {u.username ? ` · @${u.username}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#6B7280] student-dark:text-slate-400">
                        {u.exam}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-semibold text-[#0F766E] student-dark:text-sky-300">
                        <div className="inline-flex items-center gap-1.5">
                          <LeagueCrestSvg leagueName={u.league} size="xs" />
                          <span>{u.league}</span>
                        </div>
                      </td>
                      {rankingRules.showPromotionDemotionZones && (
                        <td className="py-3.5 px-3 text-center text-xs">
                          {isPromo ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F0FDFA] student-dark:bg-emerald-500/15 text-[#0F766E] student-dark:text-emerald-300 border border-[#99F6E4] student-dark:border-emerald-500/30 font-semibold text-[11px]">
                              <ArrowUpRight className="w-3 h-3" /> Terfi
                            </span>
                          ) : isDemoZone ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF2F2] student-dark:bg-rose-500/15 text-[#DC2626] student-dark:text-rose-300 border border-[#FECACA] student-dark:border-rose-500/30 font-semibold text-[11px]">
                              <ArrowDownRight className="w-3 h-3" /> Düşme Riski
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F3F4F6] student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-400 font-medium text-[11px]">
                              <Minus className="w-3 h-3" /> Güvende
                            </span>
                          )}
                        </td>
                      )}
                      <td className="py-3.5 px-4 text-right font-bold text-[#111827] student-dark:text-white">
                        <span className="inline-flex items-center gap-1">
                          <Award className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400" />
                          {(u.season_score ?? u.weekly_xp).toLocaleString('tr-TR')} XP
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SEASON ARCHIVE VIEWER */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
              Geçmiş Sezon Arşivi
            </h4>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
              Tamamlanan sezonların resmî şampiyonluk anlık görüntüleri yönetici tarafından arşivlendiğinde burada kalıcı olarak saklanır.
            </p>
          </div>
        </div>

        {seasonArchive.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs text-[#6B7280] student-dark:text-slate-400">
            Şu an aktif olan <strong className="text-[#111827] student-dark:text-white">{activeSeason?.name || 'Sezon 1'}</strong> devam etmektedir. Henüz arşivlenmiş geçmiş sezon bulunmamaktadır.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {seasonArchive.map((snap) => (
              <div
                key={snap.seasonId}
                className="p-4 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-sm text-[#111827] student-dark:text-white">
                    {snap.seasonName}
                  </div>
                  <span className="text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    {snap.startDate} – {snap.endDate}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {snap.topStudents.slice(0, 3).map((st) => (
                    <div
                      key={st.studentId}
                      className="flex items-center justify-between text-xs bg-white student-dark:bg-[#131B2E] px-3 py-2 rounded-lg border border-[#E5E7EB] student-dark:border-slate-700/60 tabular-nums"
                    >
                      <span className="font-semibold text-[#111827] student-dark:text-white truncate">
                        #{st.rank} {st.fullName} ({st.examSummary})
                      </span>
                      <span className="font-bold text-[#0F766E] student-dark:text-amber-300 shrink-0">
                        {st.seasonScore.toLocaleString('tr-TR')} XP
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rank Celebration Scene Modal */}
      {showRankUpScene && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4">
          <div className="bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white rounded-2xl max-w-md w-full border border-[#E5E7EB] student-dark:border-slate-700/60 shadow-2xl p-6 text-center space-y-5 relative">
            <button
              type="button"
              onClick={() => setShowRankUpScene(false)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] hover:bg-[#E5E7EB] text-[#6B7280] student-dark:text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-24 h-24 rounded-2xl bg-[#FFFBEB] student-dark:bg-[#1D2742] border-2 border-[#D97706] student-dark:border-amber-400/60 flex items-center justify-center mx-auto shadow-lg">
              <LeagueCrestSvg
                leagueName={currentStage.name}
                accentColor={currentStage.accent}
                size="xl"
              />
            </div>

            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0F766E] student-dark:text-sky-400">
                Akademik Lig Arman · Seviye {levelInfo.level}
              </div>
              <h4 className="text-2xl font-extrabold text-[#111827] student-dark:text-white">
                {currentStage.name} Ligi
              </h4>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
                {currentStage.worldTitle}
              </p>
            </div>

            <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-2xl p-4 border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs space-y-2 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#6B7280] student-dark:text-slate-400">Kalıcı Toplam XP</span>
                <strong className="text-[#111827] student-dark:text-white">
                  {student.earned_xp_total.toLocaleString('tr-TR')} XP
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280] student-dark:text-slate-400">Aktif Sezon Puanı</span>
                <strong className="text-[#0F766E] student-dark:text-emerald-300">
                  {effectiveMySeasonScore.toLocaleString('tr-TR')} XP
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280] student-dark:text-slate-400">Aşama Ödülü</span>
                <strong className="text-[#D97706] student-dark:text-amber-300">
                  {currentStage.rewardLabel}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280] student-dark:text-slate-400">Sonraki Hedef</span>
                <strong className="text-[#111827] student-dark:text-white">
                  {nextStage ? `${nextStage.name} (${xpToNext.toLocaleString('tr-TR')} XP)` : 'Efsane Zirvesi'}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowRankUpScene(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] student-dark:bg-sky-500 student-dark:hover:bg-sky-400 student-dark:text-slate-950 text-white font-bold text-sm transition"
            >
              Haritaya Dön
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
