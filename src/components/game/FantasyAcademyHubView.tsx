import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Gift,
  Palette,
  Shield,
  Sparkles,
  Swords,
  Timer,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  CharacterAnimationState,
  CharacterAppearanceConfig,
  ExamResult,
  GameWorldConfig,
  LeagueSeasonConfig,
  PomodoroSession,
  StudentProfile,
  StudyLog,
  StudyProof,
  StudyTask,
  XpTransaction,
} from '../../types';
import {
  computeAcademicLevel,
  computeActiveSeasonScore,
  evaluateAcademicBadges,
  evaluateWorldRegionsProgress,
  normalizeGameWorldConfig,
  resolveLeagueForXp,
} from '../../config/leagueAndXpConfig';
import {
  computeCharacterEvolutionRank,
  computeVerifiedGearProgress,
  extractOwnedCharacterItemIds,
  mergeCharacterCatalog,
  resolveHeroDisplayName,
} from '../../config/fantasyAcademyCatalog';
import type { ActiveTab } from '../Sidebar';
import { AcademyCharacter3DStage } from './AcademyCharacter3DStage';
import { KingdomMapScene } from './KingdomMapScene';

interface FantasyAcademyHubViewProps {
  student: StudentProfile;
  appearance: CharacterAppearanceConfig;
  tasks: StudyTask[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  exams: ExamResult[];
  pomodoroSessions: PomodoroSession[];
  xpTransactions: XpTransaction[];
  gameWorldConfig?: GameWorldConfig;
  leagueSeasonConfig?: LeagueSeasonConfig;
  onNavigate: (tab: ActiveTab) => void;
  onTalkToHero?: () => void;
}

export const FantasyAcademyHubView: React.FC<FantasyAcademyHubViewProps> = ({
  student,
  appearance,
  tasks,
  studyLogs,
  proofs,
  exams,
  pomodoroSessions,
  xpTransactions,
  gameWorldConfig,
  leagueSeasonConfig,
  onNavigate,
  onTalkToHero,
}) => {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const catalog = useMemo(
    () => mergeCharacterCatalog(gw.characterCatalog, gw.deletedEquipmentIds),
    [gw.characterCatalog, gw.deletedEquipmentIds]
  );
  const manualGrantedIds = useMemo(
    () => gw.manualEquipmentGrants?.[student.id] || [],
    [gw.manualEquipmentGrants, student.id]
  );
  const [heroAnim, setHeroAnim] = useState<CharacterAnimationState>('idle');

  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );

  const gearProgress = useMemo(
    () => computeVerifiedGearProgress(studyLogs, exams),
    [studyLogs, exams]
  );

  const ownedItemIds = useMemo(
    () =>
      extractOwnedCharacterItemIds({
        catalog,
        xpTransactions,
        academicLevel: levelInfo.level,
        totalSolvedQuestions: gearProgress.totalSolvedQuestions,
        completedExamsCount: gearProgress.completedExamsCount,
        manualGrantedItemIds: manualGrantedIds,
      }),
    [
      catalog,
      xpTransactions,
      levelInfo.level,
      gearProgress.totalSolvedQuestions,
      gearProgress.completedExamsCount,
      manualGrantedIds,
    ]
  );

  const ownedSpecialCount = useMemo(
    () => catalog.filter((i) => i.unlockType !== 'free' && ownedItemIds.has(i.id)).length,
    [catalog, ownedItemIds]
  );

  const evolution = useMemo(
    () =>
      computeCharacterEvolutionRank({
        earnedXpTotal: student.earned_xp_total,
        ownedPaidOrMilestoneCount: ownedSpecialCount,
      }),
    [student.earned_xp_total, ownedSpecialCount]
  );

  const activeLeague = useMemo(
    () => resolveLeagueForXp(student.earned_xp_total, leagueSeasonConfig?.leagues),
    [student.earned_xp_total, leagueSeasonConfig?.leagues]
  );

  const activeSeason = useMemo(
    () =>
      leagueSeasonConfig?.seasons?.find((s) => s.id === leagueSeasonConfig.activeSeasonId) ||
      leagueSeasonConfig?.seasons?.find((s) => s.status === 'active') ||
      null,
    [leagueSeasonConfig]
  );

  const seasonScore = useMemo(
    () => computeActiveSeasonScore(xpTransactions, activeSeason),
    [xpTransactions, activeSeason]
  );

  const evaluatedRegions = useMemo(
    () =>
      evaluateWorldRegionsProgress({
        examType: student.exam_type,
        aytField: student.ayt_field,
        regions: gw.regions,
        studyLogs,
        exams,
        pomodoroSessions,
        tasks,
        streakDays: student.streak_days,
      }),
    [
      student.exam_type,
      student.ayt_field,
      gw.regions,
      studyLogs,
      exams,
      pomodoroSessions,
      tasks,
      student.streak_days,
    ]
  );

  const badges = useMemo(
    () =>
      evaluateAcademicBadges({
        earnedXpTotal: student.earned_xp_total,
        streakDays: student.streak_days,
        studyLogs,
        proofs,
        exams,
        pomodoroSessions,
        tasks,
        badgeCatalog: gw.badges,
      }),
    [
      student.earned_xp_total,
      student.streak_days,
      studyLogs,
      proofs,
      exams,
      pomodoroSessions,
      tasks,
      gw.badges,
    ]
  );

  const unlockedBadgesCount = badges.filter((b) => b.status === 'earned').length;
  const activeQuests = useMemo(
    () => gw.globalQuests.filter((q) => q.active && q.examTypes.includes(student.exam_type)),
    [gw.globalQuests, student.exam_type]
  );
  const pendingTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);
  const todaysMission = pendingTasks[0] || null;
  const fallbackDailyQuest = activeQuests[0] || null;

  // Latest real earned reward / positive XP transaction or unlocked badge
  const latestReward = useMemo(() => {
    const sortedPositive = [...xpTransactions]
      .filter((tx) => tx.amount > 0)
      .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
    if (sortedPositive[0]) {
      return {
        title: sortedPositive[0].label,
        meta: `+${sortedPositive[0].amount} XP`,
      };
    }
    const earnedBadge = badges.find((b) => b.status === 'earned');
    if (earnedBadge) {
      return {
        title: earnedBadge.title,
        meta: 'Rozet Kazanıldı',
      };
    }
    return null;
  }, [xpTransactions, badges]);

  // Next unlockable or lowest mastery region
  const nextRegion = useMemo(() => {
    const locked = evaluatedRegions.find((r) => r.status === 'locked');
    if (locked) return locked;
    return (
      evaluatedRegions.find((r) => r.status === 'unlocked' && r.masteryPercent < 100) ||
      evaluatedRegions[0] ||
      null
    );
  }, [evaluatedRegions]);

  const approvedStudyCount = useMemo(
    () =>
      studyLogs.filter((l) => l.review_status === 'Onaylandı').length +
      proofs.filter((p) => p.status === 'Onaylandı').length,
    [studyLogs, proofs]
  );
  const totalSolvedQuestions = useMemo(
    () => studyLogs.reduce((acc, l) => acc + (l.solved_questions || 0), 0),
    [studyLogs]
  );
  const completedPomodoros = useMemo(
    () => pomodoroSessions.filter((p) => p.completed).length,
    [pomodoroSessions]
  );

  const equippedTitleItem = catalog.find((i) => i.id === appearance.titleId);
  const heroDisplayName = resolveHeroDisplayName(appearance, student.full_name);

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Super Admin World Announcement */}
      {gw.themeAndMotion.worldAnnouncementBanner && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm font-semibold text-[#92400E] student-dark:text-amber-200">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{gw.themeAndMotion.worldAnnouncementBanner}</span>
        </div>
      )}

      {/* CENTRAL RPG HERO STAGE */}
      <div className="rounded-3xl border border-slate-700/80 bg-gradient-to-br from-[#080D1B] via-[#0F1930] to-[#0A1426] p-4 sm:p-6 text-white shadow-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(320px,440px)_1fr] gap-6 items-center">
          {/* Interactive 3D Character Stage */}
          <div className="space-y-3">
            <AcademyCharacter3DStage
              appearance={appearance}
              catalog={catalog}
              evolutionRank={evolution.current}
              academicLevel={levelInfo.level}
              equippedTitle={equippedTitleItem?.name || 'Akademi Yolcusu'}
              heroDisplayName={heroDisplayName}
              animationState={heroAnim}
              onAnimationStateChange={setHeroAnim}
              animationIntensity={gw.themeAndMotion.animationIntensity}
              showAnimationBar
              showControlsOverlay
              onTalkToHero={onTalkToHero}
              heightClass="h-[340px] sm:h-[410px]"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('kahraman-merkezi')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition"
              >
                <Palette className="w-4 h-4" />
                Karakteri Özelleştir
              </button>
              <button
                type="button"
                onClick={() => onNavigate('odul-magazasi')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition"
              >
                <Gift className="w-4 h-4 text-amber-300" />
                Kostüm Mağazası
              </button>
            </div>
          </div>

          {/* Hero Identity, League & Focused RPG Cards */}
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-300 uppercase tracking-wider">
                    {gw.general.worldName}
                  </span>
                  {activeSeason && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-300">
                      {activeSeason.name}
                    </span>
                  )}
                </div>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  {heroDisplayName}
                </h2>
                <p className="text-xs text-slate-300">
                  {equippedTitleItem?.name || 'Akademi Yolcusu'} · {evolution.current.title}
                  {appearance.heroName && appearance.heroName !== student.full_name
                    ? ` · ${student.full_name}`
                    : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('xp-cuzdanim')}
                className="px-3.5 py-2 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-left tabular-nums transition"
              >
                <div className="text-[10px] font-bold uppercase text-amber-300 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5" /> Harcanabilir XP
                </div>
                <div className="text-lg font-black text-white">{student.xp} XP</div>
              </button>
            </div>

            {/* Dual Progression Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                  <span className="inline-flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" /> {activeLeague.name} Ligi
                  </span>
                  <span className="tabular-nums">Sv. {levelInfo.level}</span>
                </div>
                <div className="text-sm font-extrabold text-white tabular-nums">
                  {student.earned_xp_total} Kalıcı XP · Sezon: {seasonScore.seasonScore}
                </div>
                <div className="h-1.5 rounded-full bg-slate-900/90 overflow-hidden mt-1">
                  <div
                    className="h-full bg-emerald-400 rounded-full"
                    style={{ width: `${levelInfo.progressPercent}%` }}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-violet-400/30 bg-violet-500/10 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-violet-300">
                  <span className="inline-flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5" /> {evolution.current.title}
                  </span>
                  <span className="tabular-nums">{ownedSpecialCount} Özel Eşya</span>
                </div>
                <div className="text-sm font-extrabold text-white tabular-nums">
                  {evolution.next
                    ? `Sonraki: ${evolution.next.title} (%${evolution.progressPercent})`
                    : 'Zirve Evrim Kademesi'}
                </div>
                <div className="h-1.5 rounded-full bg-slate-900/90 overflow-hidden mt-1">
                  <div
                    className="h-full bg-violet-400 rounded-full"
                    style={{ width: `${evolution.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 4 Focused Game Cards (Today's Mission, Latest Reward, Next Region, Progress) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Günün Görevi */}
              <div className="rounded-2xl bg-slate-900/85 border border-slate-700/70 p-3.5 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
                  <span className="inline-flex items-center gap-1">
                    <Swords className="w-3.5 h-3.5" /> Günün Görevi
                  </span>
                  <span className="tabular-nums text-amber-300">
                    +{todaysMission ? todaysMission.xp_reward : fallbackDailyQuest?.xpReward || 25} XP
                  </span>
                </div>
                <div className="text-xs font-extrabold text-white truncate">
                  {todaysMission
                    ? todaysMission.title
                    : fallbackDailyQuest
                    ? fallbackDailyQuest.title
                    : 'Günlük Çalışma Kaydı Ekle'}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(todaysMission ? 'gorev-maceralar' : 'calisma-kaydi')}
                  className="text-[11px] font-bold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 w-fit"
                >
                  {todaysMission ? 'Göreve Git' : 'Çalışma Başlat'}
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {/* 2. Son Kazanılan Ödül */}
              <div className="rounded-2xl bg-slate-900/85 border border-slate-700/70 p-3.5 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                  <span className="inline-flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" /> Son Kazanılan Ödül
                  </span>
                  <span className="tabular-nums text-emerald-200">
                    {latestReward ? latestReward.meta : `${unlockedBadgesCount} Rozet`}
                  </span>
                </div>
                <div className="text-xs font-extrabold text-white truncate">
                  {latestReward ? latestReward.title : 'İlk ödülün için görev tamamla'}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('odul-sandiklarim')}
                  className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 w-fit"
                >
                  Sandıkları Gör <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {/* 3. Sıradaki Açılacak Bölge */}
              <div className="rounded-2xl bg-slate-900/85 border border-slate-700/70 p-3.5 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
                  <span className="inline-flex items-center gap-1">
                    <Compass className="w-3.5 h-3.5" /> Sıradaki Bölge
                  </span>
                  <span className="tabular-nums">%{nextRegion?.masteryPercent ?? 0}</span>
                </div>
                <div className="text-xs font-extrabold text-white truncate">
                  {nextRegion ? `${nextRegion.order}. ${nextRegion.title}` : 'Krallık Haritası'}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('krallik-haritasi')}
                  className="text-[11px] font-bold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 w-fit"
                >
                  Haritayı Aç <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {/* 4. Akademik İlerleme Özeti */}
              <div className="rounded-2xl bg-slate-900/85 border border-slate-700/70 p-3.5 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-orange-300">
                  <span className="inline-flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" /> Akademik İlerleme
                  </span>
                  <span className="tabular-nums">{student.streak_days} Gün Seri</span>
                </div>
                <div className="text-xs font-extrabold text-white tabular-nums truncate">
                  {totalSolvedQuestions} Soru · {approvedStudyCount} Onay · {completedPomodoros} Odak
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('genel-bakis')}
                  className="text-[11px] font-bold text-slate-300 hover:text-white inline-flex items-center gap-1 w-fit"
                >
                  Detaylı Akademik Özet <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('krallik-haritasi')}
          className="text-left rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#131B2E] hover:border-sky-400/60 p-4 transition space-y-1.5"
        >
          <Compass className="w-5 h-5 text-sky-500" />
          <div className="text-sm font-extrabold text-[#111827] student-dark:text-white">
            Krallık Haritası
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            9 bölgede gerçek ilerlemeni gör
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('odak-odasi')}
          className="text-left rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#131B2E] hover:border-emerald-400/60 p-4 transition space-y-1.5"
        >
          <Timer className="w-5 h-5 text-emerald-500" />
          <div className="text-sm font-extrabold text-[#111827] student-dark:text-white">
            Odak Tapınağı
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Pomodoro tamamla, +{gw.pomodoro.xpReward} XP
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('odul-sandiklarim')}
          className="text-left rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#131B2E] hover:border-amber-400/60 p-4 transition space-y-1.5"
        >
          <CheckCircle2 className="w-5 h-5 text-amber-500" />
          <div className="text-sm font-extrabold text-[#111827] student-dark:text-white">
            Ödül Sandıklarım
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Hedef sandıklarını sinematik aç
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deneme-merkezi')}
          className="text-left rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#131B2E] hover:border-violet-400/60 p-4 transition space-y-1.5"
        >
          <TrendingUp className="w-5 h-5 text-violet-500" />
          <div className="text-sm font-extrabold text-[#111827] student-dark:text-white">
            Sınav Arenası
          </div>
          <div className="text-xs text-[#6B7280] student-dark:text-slate-400">
            {exams.length} deneme kaydını yönet
          </div>
        </button>
      </div>

      {/* Interactive Kingdom Map Preview */}
      <KingdomMapScene regions={evaluatedRegions} onNavigate={onNavigate} compact />
    </div>
  );
};
