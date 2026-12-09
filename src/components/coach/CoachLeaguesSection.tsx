import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  ChevronRight,
  Crown,
  Flame,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  GameWorldConfig,
  LeagueSeasonConfig,
  StudentProfile,
  XpTransaction,
} from '../../types';
import {
  computeActiveSeasonScore,
  DEFAULT_LEAGUE_SEASON_CONFIG,
  getNextLeagueInfo,
  normalizeGameWorldConfig,
  sortActiveLeagues,
} from '../../config/leagueAndXpConfig';
import { getExamProfileSummaryLabel } from '../../config/exams';
import {
  createDefaultPortfolioFilterState,
  matchesPortfolioDateRange,
  matchesPortfolioStudentFilter,
  PortfolioFilterBar,
  PortfolioFilterState,
} from './PortfolioFilterBar';
import { UserAvatar } from '../UserAvatar';
import { LeagueCrestSvg } from '../common/LeagueCrests';

interface CoachLeaguesSectionProps {
  coachStudents: Partial<StudentProfile>[];
  portfolioXpTransactions?: XpTransaction[];
  leagueSeasonConfig?: LeagueSeasonConfig;
  gameWorldConfig?: GameWorldConfig;
  onSelectStudent?: (studentId: string) => void;
  onOpenStudent360?: (studentId: string) => void;
}

interface RankedCoachStudentRow {
  student: Partial<StudentProfile> & { id: string; full_name: string };
  rank: number;
  earnedXp: number;
  weeklyXp: number;
  seasonScore: number;
  verifiedSeasonTxCount: number;
  spendableXp: number;
  leagueName: string;
  leagueAccent: string;
  worldTitle: string;
  nextLeagueName: string | null;
  remainingXp: number;
  progressPercent: number;
  lastActivityAt: string | null;
  recentTransactions: XpTransaction[];
}

export function CoachLeaguesSection({
  coachStudents,
  portfolioXpTransactions = [],
  leagueSeasonConfig = DEFAULT_LEAGUE_SEASON_CONFIG,
  gameWorldConfig,
  onSelectStudent,
  onOpenStudent360,
}: CoachLeaguesSectionProps) {
  const [filter, setFilter] = useState<PortfolioFilterState>(() =>
    createDefaultPortfolioFilterState()
  );
  const [sortBy, setSortBy] = useState<'weekly_xp' | 'earned_xp_total' | 'xp'>('weekly_xp');
  const [inspectingStudentId, setInspectingStudentId] = useState<string | null>(null);

  const activeLeagues = useMemo(
    () => sortActiveLeagues(leagueSeasonConfig.leagues),
    [leagueSeasonConfig.leagues]
  );

  const activeSeason = useMemo(() => {
    return (
      leagueSeasonConfig.seasons.find((s) => s.id === leagueSeasonConfig.activeSeasonId) ||
      leagueSeasonConfig.seasons.find((s) => s.status === 'active') ||
      leagueSeasonConfig.seasons[0] ||
      null
    );
  }, [leagueSeasonConfig.seasons, leagueSeasonConfig.activeSeasonId]);

  const txByStudent = useMemo(() => {
    const map = new Map<string, XpTransaction[]>();
    portfolioXpTransactions.forEach((tx) => {
      const uid = tx.user_id || '';
      if (!uid) return;
      const list = map.get(uid) || [];
      list.push(tx);
      map.set(uid, list);
    });
    map.forEach((list) => {
      list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    });
    return map;
  }, [portfolioXpTransactions]);

  const rankingRules = useMemo(
    () => normalizeGameWorldConfig(gameWorldConfig).rankingRules,
    [gameWorldConfig]
  );

  const rankedAllRows: RankedCoachStudentRow[] = useMemo(() => {
    const validStudents = coachStudents.filter(
      (s): s is Partial<StudentProfile> & { id: string; full_name: string } =>
        Boolean(s.id && s.full_name)
    );

    const prepared = validStudents.map((st) => {
      const earnedXp = Number(st.earned_xp_total ?? 0);
      const weeklyXp = Number(st.weekly_xp ?? 0);
      const spendableXp = Number(st.xp ?? 0);
      const progress = getNextLeagueInfo(earnedXp, activeLeagues);
      const txs = txByStudent.get(st.id) || [];
      const seasonStats = computeActiveSeasonScore(txs, activeSeason);
      const seasonScore =
        seasonStats.verifiedTxCount > 0
          ? seasonStats.seasonScore
          : rankingRules.requireVerifiedXpOnly
          ? 0
          : activeSeason?.rankingScope === 'weekly_xp'
          ? weeklyXp
          : earnedXp;
      const lastActivityAt = txs[0]?.created_at || st.joined_at || null;
      return {
        student: { ...st, league: progress.current.name },
        rank: 0,
        earnedXp,
        weeklyXp,
        seasonScore,
        verifiedSeasonTxCount: seasonStats.verifiedTxCount,
        spendableXp,
        leagueName: progress.current.name,
        leagueAccent: progress.current.accentColor,
        worldTitle: progress.current.worldTitle,
        nextLeagueName: progress.next ? progress.next.name : null,
        remainingXp: progress.remainingXp,
        progressPercent: progress.progressPercent,
        lastActivityAt,
        recentTransactions: txs,
      };
    });

    prepared.sort((a, b) => {
      if (sortBy === 'earned_xp_total') {
        return b.earnedXp - a.earnedXp || b.seasonScore - a.seasonScore || b.weeklyXp - a.weeklyXp;
      }
      if (sortBy === 'xp') {
        return b.spendableXp - a.spendableXp || b.earnedXp - a.earnedXp;
      }
      return b.weeklyXp - a.weeklyXp || b.seasonScore - a.seasonScore || b.earnedXp - a.earnedXp;
    });

    return prepared.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [coachStudents, activeLeagues, txByStudent, sortBy, activeSeason, rankingRules.requireVerifiedXpOnly]);

  const filteredRows = useMemo(() => {
    const q = filter.searchQuery.trim().toLowerCase();
    return rankedAllRows.filter((row) => {
      if (!matchesPortfolioStudentFilter(row.student, filter)) return false;
      if (filter.dateFrom || filter.dateTo) {
        if (!row.lastActivityAt || !matchesPortfolioDateRange(row.lastActivityAt, filter)) {
          return false;
        }
      }
      if (q) {
        const hay = [
          row.student.full_name,
          row.student.username || '',
          row.leagueName,
          row.student.exam_type || '',
          row.student.target_university || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rankedAllRows, filter]);

  const kpis = useMemo(() => {
    const totalStudents = rankedAllRows.length;
    const leader = rankedAllRows[0] || null;
    const avgWeeklyXp =
      totalStudents > 0
        ? Math.round(
            rankedAllRows.reduce((acc, r) => acc + r.weeklyXp, 0) / totalStudents
          )
        : 0;
    const nearPromotionCount = rankedAllRows.filter(
      (r) => r.nextLeagueName !== null && r.remainingXp > 0 && r.remainingXp <= 350
    ).length;

    const leagueDist = activeLeagues.map((lg) => ({
      id: lg.id,
      name: lg.name,
      color: lg.accentColor,
      count: rankedAllRows.filter((r) => r.leagueName === lg.name).length,
    }));

    return {
      totalStudents,
      leader,
      avgWeeklyXp,
      nearPromotionCount,
      leagueDist,
    };
  }, [rankedAllRows, activeLeagues]);

  const inspectingRow = useMemo(
    () => rankedAllRows.find((r) => r.student.id === inspectingStudentId) || null,
    [rankedAllRows, inspectingStudentId]
  );

  const leagueOptions = useMemo(
    () => activeLeagues.map((l) => l.name),
    [activeLeagues]
  );

  const promotionTopCount = activeSeason?.promotionTopCount ?? 3;
  const demotionBottomCount = activeSeason?.demotionBottomCount ?? 2;
  const totalRankedCount = rankedAllRows.length;

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0F766E]">
            <Trophy className="w-4 h-4 text-[#D97706]" />
            <span>Koç Portföyü · Lig ve Sıralama Merkezi</span>
            {activeSeason && (
              <>
                <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                <span className="inline-flex items-center gap-1 text-[#6B7280]">
                  <Calendar className="w-3.5 h-3.5" />
                  {activeSeason.name} ({activeSeason.startDate} – {activeSeason.endDate})
                </span>
              </>
            )}
          </div>
          <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827]">
            Ligler ve Sıralamalar (Tüm Yetkili Öğrenciler)
          </h3>
          <p className="text-xs text-[#6B7280] max-w-2xl">
            Öğrencilerinizin lig kademeleri Kazanılan Toplam XP&apos;ye göre belirlenir; harcanabilir ödül XP&apos;si yalnızca ödül mağazası bakiyesini gösterir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="text-xs font-semibold text-[#6B7280]" htmlFor="coach-league-sort">
            Sıralama:
          </label>
          <select
            id="coach-league-sort"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'weekly_xp' | 'earned_xp_total' | 'xp')
            }
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827] focus:border-[#0F766E] focus:outline-none"
          >
            <option value="weekly_xp">Haftalık XP&apos;ye Göre</option>
            <option value="earned_xp_total">Toplam Lig XP&apos;sine Göre</option>
            <option value="xp">Harcanabilir XP&apos;ye Göre</option>
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#0F766E]" />
            Toplam Öğrenci
          </div>
          <div className="text-2xl font-extrabold text-[#111827] mt-1">
            {kpis.totalStudents}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Yetkili portföy</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#0F766E]" />
            Aktif Sezon
          </div>
          <div className="text-sm font-extrabold text-[#0F766E] mt-1 truncate">
            {activeSeason ? activeSeason.name : 'Aktif Dönem'}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5 truncate">
            {activeSeason
              ? activeSeason.rankingScope === 'weekly_xp'
                ? 'Haftalık XP yarışı'
                : 'Toplam Lig XP yarışı'
              : '—'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280] flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-[#D97706]" />
            Lider Öğrenci
          </div>
          <div className="text-sm font-extrabold text-[#111827] mt-1 truncate">
            {kpis.leader ? kpis.leader.student.full_name : '—'}
          </div>
          <div className="text-[11px] text-[#D97706] font-semibold mt-0.5">
            {kpis.leader
              ? `${kpis.leader.weeklyXp} Haftalık · ${kpis.leader.leagueName}`
              : 'Henüz kayıt yok'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280] flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[#0F766E]" />
            Ortalama Haftalık XP
          </div>
          <div className="text-2xl font-extrabold text-[#0F766E] mt-1">
            {kpis.avgWeeklyXp} XP
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Portföy ortalaması</div>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#D97706]" />
            Terfiye Yakın
          </div>
          <div className="text-2xl font-extrabold text-[#D97706] mt-1">
            {kpis.nearPromotionCount}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Son 350 XP içinde</div>
        </div>
      </div>

      {/* League Distribution Strip (Zero-pill clean grid) */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
        <div className="text-xs font-bold text-[#111827] mb-3 flex items-center justify-between gap-2">
          <span>Lig Dağılımı ({activeLeagues.length} Aktif Kademe)</span>
          <span className="text-[11px] font-normal text-[#6B7280]">
            Filtrelemek için bir lige tıklayabilirsiniz
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 tabular-nums">
          {kpis.leagueDist.map((d) => {
            const selected = filter.leagueName === d.name;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() =>
                  setFilter((prev) => ({
                    ...prev,
                    leagueName: prev.leagueName === d.name ? 'all' : d.name,
                  }))
                }
                className={`min-h-[46px] rounded-xl border p-2.5 text-left transition ${
                  selected
                    ? 'bg-[#F0FDFA] border-[#0F766E]'
                    : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <LeagueCrestSvg
                      leagueName={d.name}
                      accentColor={d.color}
                      size="xs"
                    />
                    <span
                      className="text-xs font-bold truncate"
                      style={{ color: d.color }}
                    >
                      {d.name}
                    </span>
                  </div>
                  <span className="text-sm font-extrabold text-[#111827] shrink-0">
                    {d.count}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified Filter Center */}
      <PortfolioFilterBar
        filter={filter}
        onChange={setFilter}
        students={coachStudents}
        leagueOptions={leagueOptions}
        searchPlaceholder="Öğrenci adı, kullanıcı adı, lig veya hedef ara..."
        resultSummary={`${filteredRows.length} / ${rankedAllRows.length} öğrenci`}
      />

      {/* Ranked Portfolio Table (Desktop) & Cards (Mobile) */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280]">
            Seçili filtrelere uyan öğrenci bulunmuyor.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280] font-semibold">
                    <th className="py-3 px-4">Sıra</th>
                    <th className="py-3 px-4">Öğrenci</th>
                    <th className="py-3 px-3">Sınav Türü</th>
                    <th className="py-3 px-3">Lig & Terfi Durumu</th>
                    <th className="py-3 px-3 text-right">Toplam XP</th>
                    <th className="py-3 px-3 text-right">Haftalık XP</th>
                    <th className="py-3 px-3 text-right">Harcanabilir XP</th>
                    <th className="py-3 px-4 text-right">Son Aktivite</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                  {filteredRows.map((row) => {
                    const examSummary = getExamProfileSummaryLabel(
                      row.student.exam_type || 'YKS',
                      row.student.ayt_field
                    );
                    return (
                      <tr
                        key={row.student.id}
                        onClick={() => setInspectingStudentId(row.student.id)}
                        className="hover:bg-[#F9FAFB] cursor-pointer transition"
                      >
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-extrabold ${
                              row.rank === 1
                                ? 'bg-[#D97706] text-white'
                                : row.rank === 2
                                ? 'bg-[#D1D5DB] text-[#111827]'
                                : row.rank === 3
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : 'bg-[#F3F4F6] text-[#6B7280]'
                            }`}
                          >
                            #{row.rank}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5 min-w-[170px]">
                            <UserAvatar
                              src={row.student.avatar_url}
                              name={row.student.full_name}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-[#111827] truncate">
                                {row.student.full_name}
                              </div>
                              <div className="text-[11px] text-[#6B7280] truncate">
                                @{row.student.username || 'ogrenci'} · {row.student.streak_days ?? 0} gün seri
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-[#111827] font-medium whitespace-nowrap">
                          {examSummary}
                        </td>
                        <td className="py-3.5 px-3 min-w-[210px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <LeagueCrestSvg
                                leagueName={row.leagueName}
                                accentColor={row.leagueAccent}
                                size="xs"
                              />
                              <span
                                className="font-bold truncate"
                                style={{ color: row.leagueAccent }}
                              >
                                {row.leagueName}
                              </span>
                            </span>
                            <span className="text-[11px] text-[#6B7280] shrink-0">
                              {row.nextLeagueName
                                ? `${row.nextLeagueName}: ${row.remainingXp} XP`
                                : 'Zirve'}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-[#F3F4F6] rounded-full overflow-hidden mt-1.5">
                            <div
                              className="h-full bg-[#0F766E] rounded-full"
                              style={{ width: `${row.progressPercent}%` }}
                            />
                          </div>
                          {rankingRules.showPromotionDemotionZones && row.rank <= promotionTopCount ? (
                            <div className="mt-1 text-[10px] font-bold text-[#0F766E]">
                              Terfi Bölgesi (İlk {promotionTopCount}) · Sezon: {row.seasonScore} Puan
                            </div>
                          ) : rankingRules.showPromotionDemotionZones &&
                            totalRankedCount > promotionTopCount + demotionBottomCount &&
                            row.rank > totalRankedCount - demotionBottomCount ? (
                            <div className="mt-1 text-[10px] font-bold text-[#DC2626]">
                              Küme Düşme Hattı (Son {demotionBottomCount}) · Sezon: {row.seasonScore} Puan
                            </div>
                          ) : (
                            <div className="mt-1 text-[10px] font-medium text-[#6B7280]">
                              Sezon Puanı: {row.seasonScore}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#111827] whitespace-nowrap">
                          {row.earnedXp} XP
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#0F766E] whitespace-nowrap">
                          {row.weeklyXp} XP
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#D97706] whitespace-nowrap">
                          {row.spendableXp} XP
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#6B7280] whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>
                              {row.lastActivityAt
                                ? new Date(row.lastActivityAt).toLocaleDateString('tr-TR')
                                : '—'}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#E5E7EB]">
              {filteredRows.map((row) => {
                const examSummary = getExamProfileSummaryLabel(
                  row.student.exam_type || 'YKS',
                  row.student.ayt_field
                );
                return (
                  <button
                    key={row.student.id}
                    type="button"
                    onClick={() => setInspectingStudentId(row.student.id)}
                    className="w-full text-left p-4 hover:bg-[#F9FAFB] space-y-3 transition"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#F3F4F6] text-xs font-extrabold text-[#111827] shrink-0">
                          #{row.rank}
                        </span>
                        <UserAvatar
                          src={row.student.avatar_url}
                          name={row.student.full_name}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-[#111827] truncate">
                            {row.student.full_name}
                          </div>
                          <div className="text-[11px] text-[#6B7280] flex items-center gap-1.5 flex-wrap">
                            <LeagueCrestSvg
                              leagueName={row.leagueName}
                              accentColor={row.leagueAccent}
                              size="xs"
                            />
                            <span>
                              {examSummary} · {row.leagueName} Ligi
                            </span>
                            {row.rank <= promotionTopCount ? (
                              <span className="text-[10px] font-bold text-[#0F766E]">
                                · Terfi Bölgesi
                              </span>
                            ) : totalRankedCount > promotionTopCount + demotionBottomCount &&
                              row.rank > totalRankedCount - demotionBottomCount ? (
                              <span className="text-[10px] font-bold text-[#DC2626]">
                                · Düşme Hattı
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#9CA3AF] shrink-0" />
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div className="bg-[#F9FAFB] rounded-xl p-2 border border-[#E5E7EB]">
                        <div className="text-[10px] text-[#6B7280]">Toplam XP</div>
                        <div className="font-bold text-[#111827]">{row.earnedXp}</div>
                      </div>
                      <div className="bg-[#F0FDFA] rounded-xl p-2 border border-[#99F6E4]">
                        <div className="text-[10px] text-[#0F766E]">Haftalık</div>
                        <div className="font-bold text-[#0F766E]">{row.weeklyXp}</div>
                      </div>
                      <div className="bg-[#FFFBEB] rounded-xl p-2 border border-[#FDE68A]">
                        <div className="text-[10px] text-[#D97706]">Harcanabilir</div>
                        <div className="font-bold text-[#D97706]">{row.spendableXp}</div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#6B7280] tabular-nums">
                        <span>{row.leagueName}</span>
                        <span>
                          {row.nextLeagueName
                            ? `${row.nextLeagueName} için ${row.remainingXp} XP`
                            : 'Zirve Ligi'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] rounded-full"
                          style={{ width: `${row.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Student League & XP Inspection Modal */}
      {inspectingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="coach-league-inspect-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[88vh] border border-[#E5E7EB] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  src={inspectingRow.student.avatar_url}
                  name={inspectingRow.student.full_name}
                  size="md"
                />
                <LeagueCrestSvg
                  leagueName={inspectingRow.leagueName}
                  accentColor={inspectingRow.leagueAccent}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#0F766E]">
                    Sezon Sırası #{inspectingRow.rank} · {inspectingRow.leagueName} Ligi
                  </div>
                  <h4
                    id="coach-league-inspect-title"
                    className="text-base font-extrabold text-[#111827] truncate"
                  >
                    {inspectingRow.student.full_name}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingStudentId(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280]"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Distinct XP Balances */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="bg-[#F9FAFB] rounded-xl p-3.5 border border-[#E5E7EB]">
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
                    Kazanılan Toplam XP (Lig)
                  </div>
                  <div className="text-xl font-extrabold text-[#111827] mt-1">
                    {inspectingRow.earnedXp} XP
                  </div>
                </div>
                <div className="bg-[#F0FDFA] rounded-xl p-3.5 border border-[#99F6E4]">
                  <div className="text-[11px] text-[#0F766E] flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    Haftalık Sezon XP
                  </div>
                  <div className="text-xl font-extrabold text-[#0F766E] mt-1">
                    {inspectingRow.weeklyXp} XP
                  </div>
                </div>
                <div className="bg-[#FFFBEB] rounded-xl p-3.5 border border-[#FDE68A]">
                  <div className="text-[11px] text-[#D97706] flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" />
                    Harcanabilir Ödül XP
                  </div>
                  <div className="text-xl font-extrabold text-[#D97706] mt-1">
                    {inspectingRow.spendableXp} XP
                  </div>
                </div>
              </div>

              {/* Next League Progress */}
              <div className="bg-[#F9FAFB] rounded-xl p-4 border border-[#E5E7EB] space-y-2 tabular-nums">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#111827]">
                    {inspectingRow.leagueName} ({inspectingRow.worldTitle})
                  </span>
                  <span className="text-[#0F766E] font-semibold">
                    {inspectingRow.nextLeagueName
                      ? `${inspectingRow.nextLeagueName} için ${inspectingRow.remainingXp} XP (%${inspectingRow.progressPercent})`
                      : 'En Üst Lig Aşaması (%100)'}
                  </span>
                </div>
                <div className="w-full h-2 bg-white border border-[#E5E7EB] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F766E] rounded-full"
                    style={{ width: `${inspectingRow.progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Recent XP Movements for this student */}
              <div className="space-y-2.5">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#111827]">
                  Son XP Hareketleri ({inspectingRow.recentTransactions.length})
                </h5>
                {inspectingRow.recentTransactions.length === 0 ? (
                  <p className="text-xs text-[#6B7280] py-4 text-center bg-[#F9FAFB] rounded-xl border border-[#E5E7EB]">
                    Bu öğrenci için henüz XP hareketi kaydedilmemiş.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl overflow-hidden">
                    {inspectingRow.recentTransactions.slice(0, 15).map((tx) => (
                      <div
                        key={tx.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111827] truncate">
                            {tx.label}
                          </div>
                          <div className="text-[11px] text-[#6B7280]">
                            {tx.actor_name ? `${tx.actor_name} · ` : ''}
                            {new Date(tx.created_at).toLocaleString('tr-TR')}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            tx.amount >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                          }`}
                        >
                          {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} XP
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F9FAFB] flex flex-wrap items-center justify-end gap-2">
              {onOpenStudent360 && (
                <button
                  type="button"
                  onClick={() => {
                    const sid = inspectingRow.student.id;
                    setInspectingStudentId(null);
                    onSelectStudent?.(sid);
                    onOpenStudent360(sid);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold transition"
                >
                  360° Öğrenci Dosyasını Aç
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspectingStudentId(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6] transition"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
