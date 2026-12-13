import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Backpack,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Gift,
  Lock,
  Receipt,
  Shield,
  Sparkles,
  Swords,
  Target,
  Timer,
  X,
} from 'lucide-react';
import type {
  BadgeRarity,
  CharacterAnimationState,
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  CharacterSlotType,
  ExamResult,
  GameWorldConfig,
  GlobalQuestTemplate,
  PomodoroSession,
  RewardClaim,
  StudentProfile,
  StudyLog,
  StudyProof,
  StudyTask,
  XpTransaction,
} from '../../types';
import {
  computeAcademicLevel,
  evaluateAcademicBadges,
  normalizeGameWorldConfig,
} from '../../config/leagueAndXpConfig';
import {
  AcademicMilestoneChest,
  CHARACTER_EVOLUTION_TIERS,
  CHARACTER_RARITY_META,
  CHARACTER_SLOT_LABELS,
  computeCharacterEvolutionRank,
  computeVerifiedGearProgress,
  evaluateCosmeticCollectionSets,
  evaluateMilestoneChests,
  extractOwnedCharacterItemIds,
  mergeCharacterCatalog,
  normalizeCharacterAppearance,
  resolveHeroDisplayName,
} from '../../config/fantasyAcademyCatalog';
import {
  classifyXpTransaction,
  type XpTransactionClassification,
} from '../../config/xpEconomyPricing';
import type { ActiveTab } from '../Sidebar';
import { AcademyCharacter3DStage, type CharacterStageFocusMode } from './AcademyCharacter3DStage';
import { ChestOpeningModal } from './ChestOpeningModal';
import { CosmeticItemThumbnail } from './CosmeticItemThumbnail';

function getSlotAppearanceKey(slot: CharacterSlotType): keyof CharacterAppearanceConfig {
  switch (slot) {
    case 'face':
      return 'faceId';
    case 'hair':
      return 'hairId';
    case 'outfit':
      return 'outfitId';
    case 'cape':
      return 'capeId';
    case 'armor':
      return 'armorId';
    case 'weapon':
      return 'weaponId';
    case 'shield':
      return 'shieldId';
    case 'accessory':
      return 'accessoryId';
    case 'shoes':
      return 'shoesId';
    case 'frame':
      return 'frameId';
    case 'title':
      return 'titleId';
    case 'companion':
      return 'companionId';
  }
}

// ============================================================================
// 1. ENVANTERİM (FİLTRELER + 3D CANLI KUŞANMA SAHNESİ)
// ============================================================================

type InventoryFilterKey =
  | 'ALL'
  | 'EQUIPPED'
  | 'weapon'
  | 'shield'
  | 'outfit'
  | 'hair'
  | 'face'
  | 'cape'
  | 'armor'
  | 'accessory'
  | 'shoes'
  | 'companion'
  | 'frame'
  | 'title';

const INVENTORY_FILTER_TABS: Array<{ id: InventoryFilterKey; label: string }> = [
  { id: 'ALL', label: 'Tümü' },
  { id: 'EQUIPPED', label: 'Kuşanılmış' },
  { id: 'weapon', label: 'Soru Kılıçları' },
  { id: 'shield', label: 'Deneme Kalkanları' },
  { id: 'outfit', label: 'Kostümler' },
  { id: 'hair', label: 'Saçlar' },
  { id: 'face', label: 'Yüzler' },
  { id: 'cape', label: 'Pelerinler' },
  { id: 'armor', label: 'Zırhlar' },
  { id: 'accessory', label: 'Aksesuarlar' },
  { id: 'shoes', label: 'Ayakkabılar' },
  { id: 'companion', label: 'Ruh Yoldaşları' },
  { id: 'frame', label: 'Çerçeveler' },
  { id: 'title', label: 'Unvanlar' },
];

function resolveItemAcquisitionMeta(
  item: CharacterCatalogItem,
  xpTransactions: XpTransaction[]
): { channelLabel: string; acquiredAtText?: string } {
  const matchedTx = xpTransactions.find((tx) => {
    if (tx.related_entity_type === 'character_item' && tx.related_entity_id === item.id) return true;
    if (tx.action_key?.startsWith(`char_buy_${item.id}`)) return true;
    if (tx.source === 'character_shop' && tx.label?.includes(item.name)) return true;
    return false;
  });

  const acquiredAtText = matchedTx?.created_at
    ? new Date(matchedTx.created_at).toLocaleDateString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : undefined;

  const channelLabel =
    item.unlockType === 'free'
      ? 'Başlangıç Ücretsiz'
      : item.unlockType === 'milestone'
      ? item.milestoneMetric === 'solved_questions'
        ? `${(item.milestoneTarget ?? 100).toLocaleString('tr-TR')} Soru Başarısı`
        : item.milestoneMetric === 'completed_exams'
        ? `${(item.milestoneTarget ?? 5).toLocaleString('tr-TR')} Deneme Başarısı`
        : `Akademik Başarı (Sv. ${item.minLevel || 1})`
      : item.seasonLabel
      ? `Sezon Özel (${item.seasonLabel})`
      : 'XP Mağaza';

  return { channelLabel, acquiredAtText };
}

export const StudentInventoryView: React.FC<{
  student: StudentProfile;
  appearance: CharacterAppearanceConfig;
  xpTransactions: XpTransaction[];
  studyLogs?: StudyLog[];
  exams?: ExamResult[];
  gameWorldConfig?: GameWorldConfig;
  onSaveAppearance: (next: CharacterAppearanceConfig) => void;
  onNavigate: (tab: ActiveTab) => void;
  onTalkToHero?: () => void;
}> = ({
  student,
  appearance,
  xpTransactions,
  studyLogs,
  exams,
  gameWorldConfig,
  onSaveAppearance,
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
  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );
  const gearProgress = useMemo(
    () => computeVerifiedGearProgress(studyLogs, exams),
    [studyLogs, exams]
  );
  const ownedIds = useMemo(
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
    () => catalog.filter((i) => i.unlockType !== 'free' && ownedIds.has(i.id)).length,
    [catalog, ownedIds]
  );
  const evolution = useMemo(
    () =>
      computeCharacterEvolutionRank({
        earnedXpTotal: student.earned_xp_total,
        ownedPaidOrMilestoneCount: ownedSpecialCount,
      }),
    [student.earned_xp_total, ownedSpecialCount]
  );

  const normalizedAppearance = useMemo(
    () => normalizeCharacterAppearance(appearance),
    [appearance]
  );
  const [slotFilter, setSlotFilter] = useState<InventoryFilterKey>('ALL');
  const [equipNotice, setEquipNotice] = useState<string | null>(null);
  const [stageAnim, setStageAnim] = useState<CharacterAnimationState>('idle');
  const [stageFocus, setStageFocus] = useState<CharacterStageFocusMode>('full');

  const isItemEquipped = useCallback(
    (item: CharacterCatalogItem) => {
      const key = getSlotAppearanceKey(item.slot);
      return normalizedAppearance[key] === item.id;
    },
    [normalizedAppearance]
  );

  // Strict owned-only invariant: NEVER display unowned store items in inventory
  const allOwnedItems = useMemo(() => {
    return catalog.filter((item) => ownedIds.has(item.id));
  }, [catalog, ownedIds]);

  const ownedItems = useMemo(() => {
    return allOwnedItems.filter((item) => {
      if (slotFilter === 'ALL') return true;
      if (slotFilter === 'EQUIPPED') return isItemEquipped(item);
      return item.slot === slotFilter;
    });
  }, [allOwnedItems, slotFilter, isItemEquipped]);

  const collectionSets = useMemo(
    () => evaluateCosmeticCollectionSets({ catalog, ownedIds }),
    [catalog, ownedIds]
  );

  const completedSetsCount = useMemo(
    () => collectionSets.filter((s) => s.completed).length,
    [collectionSets]
  );

  const rarityBreakdown = useMemo(() => {
    const counts: Partial<Record<BadgeRarity, number>> = {};
    for (const item of allOwnedItems) {
      counts[item.rarity] = (counts[item.rarity] || 0) + 1;
    }
    return counts;
  }, [allOwnedItems]);

  const equippedCount = useMemo(
    () => allOwnedItems.filter((item) => isItemEquipped(item)).length,
    [allOwnedItems, isItemEquipped]
  );

  const equippedTitleItem = catalog.find((i) => i.id === normalizedAppearance.titleId);

  const handleEquip = (item: CharacterCatalogItem) => {
    if (!ownedIds.has(item.id)) return;
    const key = getSlotAppearanceKey(item.slot);
    onSaveAppearance({
      ...normalizedAppearance,
      [key]: item.id,
    });
    setStageFocus(
      item.slot === 'face' || item.slot === 'hair' || item.slot === 'accessory'
        ? 'portrait'
        : 'full'
    );
    setStageAnim('equip');
    setTimeout(() => setStageAnim((c) => (c === 'equip' ? 'idle' : c)), 1800);
    setEquipNotice(`${item.name} karakterine kuşanıldı.`);
    setTimeout(() => setEquipNotice(null), 3500);
  };

  const handleEquipSetOwned = (setId: string) => {
    const found = collectionSets.find((s) => s.id === setId);
    if (!found) return;
    const patch: Partial<CharacterAppearanceConfig> = {};
    for (const piece of found.pieces) {
      if (ownedIds.has(piece.id)) {
        const key = getSlotAppearanceKey(piece.slot);
        (patch as Record<string, string>)[key] = piece.id;
      }
    }
    if (Object.keys(patch).length === 0) return;
    onSaveAppearance({ ...normalizedAppearance, ...patch });
    setStageAnim(found.completed ? 'victory' : 'equip');
    setTimeout(() => setStageAnim('idle'), 2000);
    setEquipNotice(`${found.name} setindeki sahip olduğun parçalar kuşandırıldı.`);
    setTimeout(() => setEquipNotice(null), 3500);
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-sky-600 student-dark:text-sky-400 flex items-center gap-1.5">
            <Backpack className="w-4 h-4" /> Envanterim (Yalnızca Sahip Oldukların)
          </div>
          <h3 className="text-xl font-black text-[#111827] student-dark:text-white mt-1">
            Sahip Olduğun Kostüm, Ekipman ve Eşlikçiler ({allOwnedItems.length})
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
            Burada yalnızca başlangıç parçaların, ulaştığın seviye ödülleri ve XP ile satın aldığın gerçek eşyalar yer alır; satın almadığın mağaza eşyaları gösterilmez.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('odul-magazasi')}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
        >
          <Gift className="w-4 h-4" /> Mağazaya Git
        </button>
      </div>

      {/* Summary KPI Cards + Rarity Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4">
          <div className="text-[11px] font-bold uppercase text-[#6B7280] student-dark:text-slate-400">
            Sahip Olunan Eşya
          </div>
          <div className="text-2xl font-black text-[#111827] student-dark:text-white mt-1 tabular-nums">
            {allOwnedItems.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4">
          <div className="text-[11px] font-bold uppercase text-[#6B7280] student-dark:text-slate-400">
            Kuşanılmış Parça
          </div>
          <div className="text-2xl font-black text-sky-600 student-dark:text-sky-300 mt-1 tabular-nums">
            {equippedCount} / 10
          </div>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4">
          <div className="text-[11px] font-bold uppercase text-[#6B7280] student-dark:text-slate-400">
            Tamamlanan Set
          </div>
          <div className="text-2xl font-black text-amber-600 student-dark:text-amber-300 mt-1 tabular-nums">
            {completedSetsCount} / {collectionSets.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4">
          <div className="text-[11px] font-bold uppercase text-[#6B7280] student-dark:text-slate-400">
            Nadirlik Dağılımı
          </div>
          <div className="flex flex-wrap gap-1 mt-1.5">
            {(Object.keys(CHARACTER_RARITY_META) as BadgeRarity[])
              .filter((r) => (rarityBreakdown[r] || 0) > 0)
              .map((r) => (
                <span
                  key={r}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border tabular-nums ${CHARACTER_RARITY_META[r].badgeClass}`}
                >
                  {CHARACTER_RARITY_META[r].label}: {rarityBreakdown[r]}
                </span>
              ))}
          </div>
        </div>
      </div>

      {equipNotice && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 px-4 py-3 text-xs font-bold text-emerald-700 student-dark:text-emerald-200">
          {equipNotice}
        </div>
      )}

      {/* 12 Inventory Filter Tabs (scrollable on narrow screens) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {INVENTORY_FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSlotFilter(tab.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition ${
              slotFilter === tab.id
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-white student-dark:bg-[#131B2E] text-[#6B7280] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Split Layout: Stationary 3D Character Preview + Independently Scrollable Owned Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(340px,0.85fr)_minmax(420px,1.15fr)] gap-4 items-stretch lg:h-[calc(100vh-235px)] lg:min-h-[520px] lg:max-h-[760px]">
        <div className="lg:h-full lg:min-h-0 flex flex-col gap-3 rounded-3xl border border-slate-700/80 bg-gradient-to-b from-[#0A1020] to-[#111C36] p-3.5 text-white overflow-hidden">
          <AcademyCharacter3DStage
            appearance={normalizedAppearance}
            catalog={catalog}
            evolutionRank={evolution.current}
            academicLevel={levelInfo.level}
            equippedTitle={equippedTitleItem?.name || 'Akademi Yolcusu'}
            heroDisplayName={resolveHeroDisplayName(normalizedAppearance, student.full_name)}
            animationState={stageAnim}
            focusMode={stageFocus}
            onAnimationStateChange={setStageAnim}
            onFocusModeChange={setStageFocus}
            onTalkToHero={onTalkToHero}
            animationIntensity={gw.themeAndMotion.animationIntensity}
            showAnimationBar
            showControlsOverlay
            heightClass="h-[290px] sm:h-[360px] lg:h-auto lg:flex-1 lg:min-h-[340px]"
          />
          <button
            type="button"
            onClick={() => onNavigate('kahraman-merkezi')}
            className="shrink-0 w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white"
          >
            Kahraman Merkezine Geç
          </button>
        </div>

        <div className="space-y-6 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
            {ownedItems.length === 0 ? (
              <div className="col-span-2 rounded-2xl border border-dashed border-[#D1D5DB] student-dark:border-slate-700 p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
                Bu kategoride henüz sahip olduğun bir parça yok. Mağazadan yeni eşyalar keşfedebilirsin.
              </div>
            ) : (
              ownedItems.map((item) => {
                const equipped = isItemEquipped(item);
                const rarity = CHARACTER_RARITY_META[item.rarity];
                const acq = resolveItemAcquisitionMeta(item, xpTransactions);
                return (
                  <div
                    key={item.id}
                    onClick={() => handleEquip(item)}
                    className={`cursor-pointer rounded-2xl border p-2.5 sm:p-3.5 flex flex-col justify-between gap-2.5 transition ${
                      equipped
                        ? 'bg-sky-500/10 border-sky-400 shadow-sm'
                        : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/50'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-center rounded-xl bg-slate-950/90 py-2.5 px-2 border border-slate-800/80">
                        <CosmeticItemThumbnail item={item} size="lg" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <h4 className="text-xs sm:text-sm font-extrabold text-[#111827] student-dark:text-white truncate">
                          {item.name}
                        </h4>
                        <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                          {CHARACTER_SLOT_LABELS[item.slot]} · {rarity.label}
                        </div>
                        <div className="text-[10px] font-medium text-[#6B7280] student-dark:text-slate-400 truncate">
                          {acq.channelLabel}
                          {acq.acquiredAtText ? ` · ${acq.acquiredAtText}` : ''}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEquip(item);
                      }}
                      className={`w-full min-h-[36px] py-1.5 px-2.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition ${
                        equipped
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950 hover:opacity-90'
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Giyili
                        </>
                      ) : (
                        'Kuşan'
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Collection Set Progress (Prestige Badges — Non-Exploitable) */}
          <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#111827] student-dark:text-white flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-500" />
                Temalı Koleksiyon Setleri İlerlemesi
              </div>
              <span className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                {completedSetsCount}/{collectionSets.length} Set Açıldı
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {collectionSets.map((set) => (
                <div
                  key={set.id}
                  className={`rounded-2xl border p-3.5 space-y-2 ${
                    set.completed
                      ? 'bg-amber-500/10 border-amber-400/50'
                      : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#111827] student-dark:text-white truncate">
                      {set.name}
                    </span>
                    <span className="text-[11px] font-black text-sky-600 student-dark:text-sky-300 tabular-nums shrink-0">
                      {set.ownedCount}/{set.totalCount} (%{set.percent})
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${set.completed ? 'bg-amber-400' : 'bg-sky-500'}`}
                      style={{ width: `${Math.max(4, set.percent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-amber-700 student-dark:text-amber-300 truncate">
                      {set.completed ? `Rozet Açıldı: ${set.rewardBadgeTitle}` : `Hedef Rozet: ${set.rewardBadgeTitle}`}
                    </span>
                    {set.ownedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleEquipSetOwned(set.id)}
                        className="px-2 py-1 rounded-lg bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950 font-extrabold shrink-0"
                      >
                        {set.completed ? 'Seti Kuşan' : 'Açıkları Kuşan'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. ÖDÜL SANDIKLARIM (GERÇEK AKADEMİK EŞİK + SİNEMATİK SANDIK AÇILIMI)
// ============================================================================

export const StudentMilestoneChestsView: React.FC<{
  student: StudentProfile;
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  exams: ExamResult[];
  pomodoroSessions: PomodoroSession[];
  tasks: StudyTask[];
  xpTransactions: XpTransaction[];
  gameWorldConfig?: GameWorldConfig;
  onNavigate: (tab: ActiveTab) => void;
}> = ({
  student,
  studyLogs,
  proofs,
  exams,
  pomodoroSessions,
  tasks,
  xpTransactions,
  gameWorldConfig,
  onNavigate,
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
  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );
  const gearProgress = useMemo(
    () => computeVerifiedGearProgress(studyLogs, exams),
    [studyLogs, exams]
  );
  const ownedIds = useMemo(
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
    () => catalog.filter((i) => i.unlockType !== 'free' && ownedIds.has(i.id)).length,
    [catalog, ownedIds]
  );

  const chests = useMemo(
    () =>
      evaluateMilestoneChests({
        studyLogs,
        proofs,
        exams,
        pomodoroSessions,
        tasks,
        streakDays: student.streak_days,
        ownedPaidOrMilestoneCount: ownedSpecialCount,
      }),
    [studyLogs, proofs, exams, pomodoroSessions, tasks, student.streak_days, ownedSpecialCount]
  );

  const storageKey = `mahfaza_opened_chests_${student.id || 'demo'}`;
  const [openedChestIds, setOpenedChestIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [activeChest, setActiveChest] = useState<AcademicMilestoneChest | null>(null);

  const handleMarkOpened = useCallback(
    (chestId: string) => {
      setOpenedChestIds((prev) => {
        if (prev.includes(chestId)) return prev;
        const next = [...prev, chestId];
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [storageKey]
  );

  const unlockedCount = chests.filter((c) => c.unlocked).length;

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-amber-600 student-dark:text-amber-400 flex items-center gap-1.5">
            <Gift className="w-4 h-4" /> Akademik Eşik Sandıkları
          </div>
          <h3 className="text-xl font-black text-[#111827] student-dark:text-white mt-1">
            Ödül Sandıklarım ({unlockedCount}/{chests.length} Açılabilir)
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
            Rastgele şans kutusu veya ücretli çekiliş yoktur. Gerçek ders çalışma, odak ve sınav hedefleri tamamlandığında sandık açılır.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('calisma-kaydi')}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
        >
          Çalışma Ekle <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {chests.map((chest) => {
          const pct = Math.min(
            100,
            Math.round((chest.currentProgress / Math.max(1, chest.targetProgress)) * 100)
          );
          const rarity = CHARACTER_RARITY_META[chest.rarity];
          const wasOpened = openedChestIds.includes(chest.id);

          return (
            <div
              key={chest.id}
              className={`rounded-2xl border p-5 space-y-3 transition ${
                chest.unlocked
                  ? 'bg-amber-500/10 border-amber-400/60'
                  : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      chest.unlocked
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-200 student-dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {chest.unlocked ? <Sparkles className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-[#111827] student-dark:text-white">
                      {chest.title}
                    </h4>
                    <span className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold border ${rarity.badgeClass}`}>
                      {rarity.label}
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                    chest.unlocked
                      ? wasOpened
                        ? 'bg-emerald-500/20 text-emerald-700 student-dark:text-emerald-300'
                        : 'bg-amber-400 text-slate-950'
                      : 'bg-slate-100 student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-400'
                  }`}
                >
                  {chest.unlocked ? (wasOpened ? 'Açıldı' : 'Açılmaya Hazır') : 'Devam Ediyor'}
                </span>
              </div>

              <p className="text-xs text-[#4B5563] student-dark:text-slate-300">{chest.description}</p>

              <div className="rounded-xl bg-[#F9FAFB] student-dark:bg-slate-900/70 border border-[#E5E7EB] student-dark:border-slate-700/60 px-3 py-2 text-[11px] text-[#374151] student-dark:text-slate-300">
                <strong>Kazanım:</strong> {chest.rewardSummary}
              </div>

              <div className="space-y-1.5 tabular-nums">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Gerçek İlerleme</span>
                  <span className="font-extrabold text-[#111827] student-dark:text-white">
                    {chest.currentProgress} / {chest.targetProgress} {chest.metricUnit} (%{pct})
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      chest.unlocked ? 'bg-amber-400' : 'bg-sky-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              {chest.unlocked && (
                <button
                  type="button"
                  onClick={() => setActiveChest(chest)}
                  className={`w-full py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                    wasOpened
                      ? 'bg-slate-900 text-white hover:bg-slate-800 border border-slate-700'
                      : 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md'
                  }`}
                >
                  <Gift className="w-4 h-4" />
                  {wasOpened ? 'Kazanımı Tekrar İncele' : 'Sandığı Aç'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <ChestOpeningModal
        chest={activeChest}
        catalog={catalog}
        alreadyOpened={activeChest ? openedChestIds.includes(activeChest.id) : false}
        onClose={() => setActiveChest(null)}
        onMarkOpened={handleMarkOpened}
        onViewOnCharacter={() => {
          setActiveChest(null);
          onNavigate('kahraman-merkezi');
        }}
        onGoToInventory={() => {
          setActiveChest(null);
          onNavigate('envanterim');
        }}
      />
    </div>
  );
};

// ============================================================================
// 3. ROZETLER VE BAŞARILAR
// ============================================================================

export const StudentBadgesAndAchievementsView: React.FC<{
  student: StudentProfile;
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  exams: ExamResult[];
  pomodoroSessions: PomodoroSession[];
  tasks: StudyTask[];
  xpTransactions: XpTransaction[];
  gameWorldConfig?: GameWorldConfig;
}> = ({
  student,
  studyLogs,
  proofs,
  exams,
  pomodoroSessions,
  tasks,
  xpTransactions,
  gameWorldConfig,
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
  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );
  const gearProgress = useMemo(
    () => computeVerifiedGearProgress(studyLogs, exams),
    [studyLogs, exams]
  );
  const ownedIds = useMemo(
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
    () => catalog.filter((i) => i.unlockType !== 'free' && ownedIds.has(i.id)).length,
    [catalog, ownedIds]
  );
  const evolution = useMemo(
    () =>
      computeCharacterEvolutionRank({
        earnedXpTotal: student.earned_xp_total,
        ownedPaidOrMilestoneCount: ownedSpecialCount,
      }),
    [student.earned_xp_total, ownedSpecialCount]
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
    [student.earned_xp_total, student.streak_days, studyLogs, proofs, exams, pomodoroSessions, tasks, gw.badges]
  );

  const earnedCount = badges.filter((b) => b.status === 'earned').length;

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6">
        <div className="text-xs font-bold uppercase tracking-wider text-emerald-600 student-dark:text-emerald-400 flex items-center gap-1.5">
          <Award className="w-4 h-4" /> Başarı Galerisi
        </div>
        <h3 className="text-xl font-black text-[#111827] student-dark:text-white mt-1">
          Rozetler ve Karakter Evrim Kademeleri ({earnedCount}/{badges.length} Rozet)
        </h3>
        <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
          Rozetler yalnızca gerçek çalışma kayıtların ve koç onayların eşiği geçtiğinde otomatik açılır.
        </p>
      </div>

      {/* Character Evolution Roadmap (Separate from Academic Leagues) */}
      <div className="rounded-3xl border border-violet-400/35 bg-violet-500/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-extrabold text-violet-700 student-dark:text-violet-300 flex items-center gap-1.5">
              <Shield className="w-4 h-4" /> Karakter Evrim Yolculuğu (Akademik Liglerden Ayrı)
            </div>
            <div className="text-sm font-black text-[#111827] student-dark:text-white mt-0.5">
              Mevcut Kademe: {evolution.current.title}
            </div>
          </div>
          <div className="text-xs font-bold text-violet-700 student-dark:text-violet-200 tabular-nums">
            {student.earned_xp_total} Kalıcı XP · {ownedSpecialCount} Özel Eşya
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          {CHARACTER_EVOLUTION_TIERS.map((tier) => {
            const unlocked =
              student.earned_xp_total >= tier.minEarnedXp &&
              ownedSpecialCount >= tier.minUnlockedItems;
            const isCurrent = evolution.current.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`rounded-2xl border p-3 text-xs space-y-1 ${
                  isCurrent
                    ? 'bg-slate-900 text-white border-violet-400'
                    : unlocked
                    ? 'bg-white/80 student-dark:bg-slate-900/70 border-emerald-400/40'
                    : 'bg-white/40 student-dark:bg-slate-900/40 border-slate-300 student-dark:border-slate-700/60 opacity-75'
                }`}
              >
                <div className="font-extrabold" style={{ color: tier.badgeColor }}>
                  {tier.title}
                </div>
                <div className="text-[11px] opacity-80 tabular-nums">
                  {tier.minEarnedXp} XP · {tier.minUnlockedItems} Eşya
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Real Academic Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {badges.map((b) => {
          const pct = Math.min(100, Math.round((b.progressCurrent / Math.max(1, b.progressTarget)) * 100));
          const rarity = CHARACTER_RARITY_META[b.rarity || 'yaygin'];
          return (
            <div
              key={b.id}
              className={`rounded-2xl border p-4 space-y-3 ${
                b.status === 'earned'
                  ? 'bg-emerald-500/10 border-emerald-400/50'
                  : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-sm font-extrabold text-[#111827] student-dark:text-white">
                  {b.title}
                </h4>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${rarity.badgeClass}`}>
                  {rarity.label}
                </span>
              </div>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400">{b.description}</p>
              <div className="space-y-1 tabular-nums">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={b.status === 'earned' ? 'text-emerald-500 font-bold' : 'text-[#6B7280] student-dark:text-slate-400'}>
                    {b.status === 'earned' ? 'Kazanıldı' : 'İlerleme'}
                  </span>
                  <span className="font-bold text-[#111827] student-dark:text-white">
                    {b.progressCurrent} / {b.progressTarget}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${b.status === 'earned' ? 'bg-emerald-400' : 'bg-sky-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 4. İŞLEM GEÇMİŞİM (GERÇEK XP / ÖDÜL / KOSTÜM DEFTERİ)
// ============================================================================

const TX_CATEGORY_META: Record<
  XpTransactionClassification,
  { label: string; badgeClass: string }
> = {
  academic: {
    label: 'Akademik Kazanım',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 student-dark:text-emerald-300',
  },
  topup: {
    label: 'Paket Yükleme',
    badgeClass: 'bg-amber-500/15 text-amber-700 student-dark:text-amber-300',
  },
  admin_adjust: {
    label: 'Yönetici İşlemi',
    badgeClass: 'bg-sky-500/15 text-sky-700 student-dark:text-sky-300',
  },
  store_spend: {
    label: 'Karakter Mağazası',
    badgeClass: 'bg-violet-500/15 text-violet-700 student-dark:text-violet-300',
  },
  reward_spend: {
    label: 'Ödül Talebi',
    badgeClass: 'bg-rose-500/15 text-rose-700 student-dark:text-rose-300',
  },
  refund: {
    label: 'Ödül İadesi',
    badgeClass: 'bg-teal-500/15 text-teal-700 student-dark:text-teal-300',
  },
  reversal: {
    label: 'Ters Kayıt',
    badgeClass: 'bg-slate-500/15 text-slate-700 student-dark:text-slate-300',
  },
};

export const StudentTransactionHistoryView: React.FC<{
  student: StudentProfile;
  xpTransactions: XpTransaction[];
  claims: RewardClaim[];
}> = ({ student, xpTransactions, claims }) => {
  const [filter, setFilter] = useState<'all' | 'earned' | 'spent' | 'academic' | 'store'>('all');

  const sortedTx = useMemo(() => {
    const list = [...xpTransactions].sort(
      (a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || '')
    );
    if (filter === 'earned') return list.filter((t) => t.amount > 0);
    if (filter === 'spent') return list.filter((t) => t.amount < 0);
    if (filter === 'academic') return list.filter((t) => classifyXpTransaction(t) === 'academic');
    if (filter === 'store') {
      return list.filter((t) => {
        const cls = classifyXpTransaction(t);
        return cls === 'store_spend' || cls === 'reward_spend';
      });
    }
    return list;
  }, [xpTransactions, filter]);

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-sky-600 student-dark:text-sky-400 flex items-center gap-1.5">
            <Receipt className="w-4 h-4" /> Şeffaf Hesap Defteri
          </div>
          <h3 className="text-xl font-black text-[#111827] student-dark:text-white mt-1">
            XP, Kostüm ve Ödül İşlem Geçmişim ({sortedTx.length})
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
            Mağaza harcamaları ve yönetici XP işlemleri yalnızca <strong>Harcanabilir XP</strong> bakiyesini günceller; <strong>Kalıcı Akademik XP</strong> ve lig puanın korunur.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 tabular-nums shrink-0">
          <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30">
            <div className="text-[10px] text-amber-600 student-dark:text-amber-300">Harcanabilir</div>
            <div className="text-sm font-black text-[#111827] student-dark:text-white">{student.xp} XP</div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-slate-100 student-dark:bg-slate-800 border border-[#E5E7EB] student-dark:border-slate-700">
            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">Bloke</div>
            <div className="text-sm font-black text-[#111827] student-dark:text-white">{student.blocked_xp} XP</div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/30">
            <div className="text-[10px] text-emerald-600 student-dark:text-emerald-300">Kalıcı XP</div>
            <div className="text-sm font-black text-[#111827] student-dark:text-white">{student.earned_xp_total} XP</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: `Tümü (${xpTransactions.length})` },
          { id: 'earned', label: 'Kazanımlar (+XP)' },
          { id: 'spent', label: 'Harcama & Blokeler (-XP)' },
          { id: 'academic', label: 'Yalnızca Akademik' },
          { id: 'store', label: 'Mağaza & Ödüller' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as typeof filter)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
              filter === tab.id
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-white student-dark:bg-[#131B2E] text-[#6B7280] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] overflow-hidden">
        {sortedTx.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
            Bu filtreye uygun işlem kaydı bulunmuyor.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB] student-dark:divide-slate-700/60">
            {sortedTx.map((tx) => {
              const cls = classifyXpTransaction(tx);
              const badge = TX_CATEGORY_META[cls];
              return (
                <div key={tx.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-[#111827] student-dark:text-white truncate">
                      {tx.label}
                    </div>
                    <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                      <span>{new Date(tx.created_at).toLocaleString('tr-TR')}</span>
                      <span>·</span>
                      <span className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${badge.badgeClass}`}>
                        {badge.label}
                      </span>
                      <span className="font-mono text-[10px] opacity-75">{tx.source}</span>
                    </div>
                  </div>
                  <div
                    className={`text-sm font-black tabular-nums shrink-0 ${
                      tx.amount >= 0
                        ? 'text-emerald-600 student-dark:text-emerald-400'
                        : 'text-rose-600 student-dark:text-rose-400'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} XP
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {claims.length > 0 && (
        <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 space-y-3">
          <h4 className="text-sm font-extrabold text-[#111827] student-dark:text-white">
            Koç Ödül Talepleri Özeti ({claims.length})
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {claims.slice(0, 6).map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-[#F9FAFB] student-dark:bg-slate-900/70 p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#111827] student-dark:text-white truncate">{c.reward_title}</div>
                  <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">{c.status}</div>
                </div>
                <span className="font-extrabold text-amber-600 student-dark:text-amber-300 tabular-nums shrink-0">
                  {c.xp_locked} XP
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 5. GÖREVLER VE MACERALAR (5 SEKMELİ SADE KART + DETAY ÇEKMECESİ)
// ============================================================================

type QuestTabKey = 'daily' | 'weekly' | 'boss' | 'seasonal' | 'goals';

interface UnifiedQuestItem {
  id: string;
  sourceType: 'task' | 'global' | 'goal';
  tab: QuestTabKey;
  title: string;
  description: string;
  subject: string;
  xpReward: number;
  criteria: string;
  completed: boolean;
  requiresProof: boolean;
  progressCurrent: number;
  progressTarget: number;
  dueDate?: string;
  rawTask?: StudyTask;
  rawGlobal?: GlobalQuestTemplate;
  ctaTab: ActiveTab;
}

const QUEST_TABS: Array<{ id: QuestTabKey; label: string }> = [
  { id: 'daily', label: 'Günlük Görevler' },
  { id: 'weekly', label: 'Haftalık Görevler' },
  { id: 'boss', label: 'Boss Görevleri' },
  { id: 'seasonal', label: 'Sezon Maceraları' },
  { id: 'goals', label: 'Akademik Hedefler' },
];

export const StudentQuestsAndAdventuresView: React.FC<{
  student: StudentProfile;
  tasks: StudyTask[];
  studyLogs?: StudyLog[];
  exams?: ExamResult[];
  pomodoroSessions?: PomodoroSession[];
  proofs?: StudyProof[];
  gameWorldConfig?: GameWorldConfig;
  onToggleTask: (taskId: string) => void;
  onNavigate: (tab: ActiveTab) => void;
}> = ({
  student,
  tasks,
  studyLogs = [],
  exams = [],
  pomodoroSessions = [],
  proofs = [],
  gameWorldConfig,
  onToggleTask,
  onNavigate,
}) => {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const [activeTab, setActiveTab] = useState<QuestTabKey>('daily');
  const [inspectedQuest, setInspectedQuest] = useState<UnifiedQuestItem | null>(null);

  const globalQuests = useMemo(
    () => gw.globalQuests.filter((q) => q.active && q.examTypes.includes(student.exam_type)),
    [gw.globalQuests, student.exam_type]
  );

  const totalSolved = useMemo(
    () => studyLogs.reduce((acc, l) => acc + (l.solved_questions || 0), 0),
    [studyLogs]
  );
  const completedPomodoros = useMemo(
    () => pomodoroSessions.filter((p) => p.completed).length,
    [pomodoroSessions]
  );
  const approvedCount = useMemo(
    () =>
      studyLogs.filter((l) => l.review_status === 'Onaylandı').length +
      proofs.filter((p) => p.status === 'Onaylandı').length,
    [studyLogs, proofs]
  );

  const allQuestItems: UnifiedQuestItem[] = useMemo(() => {
    const items: UnifiedQuestItem[] = [];

    // 1. Coach tasks -> categorize daily vs weekly vs boss
    for (const t of tasks) {
      const reward = t.xp_reward ?? 20;
      const isBoss =
        (t as any).quest_kind === 'boss' ||
        reward >= 100 ||
        t.title.toLowerCase().includes('boss');
      const isWeekly =
        !isBoss &&
        (t.title.toLowerCase().includes('hafta') ||
          t.description?.toLowerCase().includes('hafta') ||
          reward >= 50);
      const tab: QuestTabKey = isBoss ? 'boss' : isWeekly ? 'weekly' : 'daily';

      items.push({
        id: `task-${t.id}`,
        sourceType: 'task',
        tab,
        title: t.title,
        description: t.description || 'Koçun tarafından atanan akademik görev.',
        subject: t.subject,
        xpReward: reward,
        criteria: t.requires_proof
          ? 'Çalışma Kanıtları üzerinden fotoğraf/not ekle ve koç onayını bekle.'
          : 'Görevi tamamladığında aşağıdaki butondan işaretle.',
        completed: Boolean(t.completed),
        requiresProof: Boolean(t.requires_proof),
        progressCurrent: t.completed ? 1 : 0,
        progressTarget: 1,
        dueDate: t.due_date,
        rawTask: t,
        ctaTab: t.requires_proof ? 'calisma-kanitlarim' : 'gorevlerim',
      });
    }

    // 2. Super Admin Global Quests -> daily / weekly / boss / seasonal
    for (const q of globalQuests) {
      const tab: QuestTabKey =
        q.kind === 'boss'
          ? 'boss'
          : q.kind === 'seasonal'
          ? 'seasonal'
          : q.kind === 'weekly'
          ? 'weekly'
          : 'daily';
      const ctaTab: ActiveTab = q.subject.toLowerCase().includes('odak')
        ? 'odak-odasi'
        : q.requiresProof
        ? 'calisma-kanitlarim'
        : 'calisma-kaydi';
      items.push({
        id: `global-${q.id}`,
        sourceType: 'global',
        tab,
        title: q.title,
        description: q.description,
        subject: q.subject,
        xpReward: q.xpReward,
        criteria: q.completionCriteria,
        completed: false,
        requiresProof: Boolean(q.requiresProof),
        progressCurrent: q.kind === 'boss' ? Math.min(exams.length, 3) : Math.min(approvedCount, 3),
        progressTarget: 3,
        rawGlobal: q,
        ctaTab,
      });
    }

    // 3. Deterministic Academic Goals tab
    const goals: UnifiedQuestItem[] = [
      {
        id: 'goal-questions-250',
        sourceType: 'goal',
        tab: 'goals',
        title: '250 Soru Ustalık Hedefi',
        description: 'Onaylı çalışma kayıtlarında toplam 250 soru çözümüne ulaş.',
        subject: 'Genel Pratik',
        xpReward: 150,
        criteria: 'Çalışma Kaydı sekmesinden çözdüğün soruları kaydet.',
        completed: totalSolved >= 250,
        requiresProof: false,
        progressCurrent: Math.min(totalSolved, 250),
        progressTarget: 250,
        ctaTab: 'calisma-kaydi',
      },
      {
        id: 'goal-pomodoro-5',
        sourceType: 'goal',
        tab: 'goals',
        title: '5 Derin Odak Oturumu',
        description: 'Odak Tapınağında kesintisiz 5 Pomodoro oturumu tamamla.',
        subject: 'Odak Disiplini',
        xpReward: 120,
        criteria: 'Odak Odası üzerinden süreyi tamamladığında otomatik işlenir.',
        completed: completedPomodoros >= 5,
        requiresProof: false,
        progressCurrent: Math.min(completedPomodoros, 5),
        progressTarget: 5,
        ctaTab: 'odak-odasi',
      },
      {
        id: 'goal-exams-3',
        sourceType: 'goal',
        tab: 'goals',
        title: '3 Sınav Arenası Analizi',
        description: 'En az 3 deneme sonucu ekleyerek branş net grafiğini oluştur.',
        subject: 'Deneme Takibi',
        xpReward: 180,
        criteria: 'Sınav Arenası alanından netlerini kaydet.',
        completed: exams.length >= 3,
        requiresProof: false,
        progressCurrent: Math.min(exams.length, 3),
        progressTarget: 3,
        ctaTab: 'deneme-merkezi',
      },
      {
        id: 'goal-streak-7',
        sourceType: 'goal',
        tab: 'goals',
        title: '7 Günlük İstikrar Zinciri',
        description: '7 gün arka arkaya çalışma ritmini koru.',
        subject: 'Alışkanlık',
        xpReward: 200,
        criteria: 'Her gün en az 1 çalışma kaydı veya odak oturumu tamamla.',
        completed: student.streak_days >= 7,
        requiresProof: false,
        progressCurrent: Math.min(student.streak_days, 7),
        progressTarget: 7,
        ctaTab: 'calisma-kaydi',
      },
    ];
    items.push(...goals);

    return items;
  }, [tasks, globalQuests, exams.length, approvedCount, totalSolved, completedPomodoros, student.streak_days]);

  const tabCounts = useMemo(() => {
    const map: Record<QuestTabKey, number> = {
      daily: 0,
      weekly: 0,
      boss: 0,
      seasonal: 0,
      goals: 0,
    };
    for (const q of allQuestItems) map[q.tab] += 1;
    return map;
  }, [allQuestItems]);

  const visibleQuests = useMemo(
    () => allQuestItems.filter((q) => q.tab === activeTab),
    [allQuestItems, activeTab]
  );

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-violet-600 student-dark:text-violet-400 flex items-center gap-1.5">
            <Swords className="w-4 h-4" /> Görev ve Macera Merkezi
          </div>
          <h3 className="text-xl font-black text-[#111827] student-dark:text-white mt-1">
            Görevler, Boss Mücadeleleri ve Hedefler
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
            Bir göreve dokunarak detayları, kriterleri ve hızlı işlem adımlarını görüntüle.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('gorevlerim')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold"
          >
            Tüm Koç Görevleri
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calisma-kanitlarim')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111827] student-dark:bg-slate-800 text-white text-xs font-bold border border-slate-700"
          >
            Kanıt Yükle
          </button>
        </div>
      </div>

      {/* 5 Clean Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {QUEST_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
              activeTab === tab.id
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-white student-dark:bg-[#131B2E] text-[#4B5563] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/50'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                activeTab === tab.id
                  ? 'bg-slate-950/15 text-slate-950'
                  : 'bg-slate-200 student-dark:bg-slate-800 text-[#374151] student-dark:text-slate-300'
              }`}
            >
              {tabCounts[tab.id]}
            </span>
          </button>
        ))}
      </div>

      {/* Compact Quest Cards Grid */}
      {visibleQuests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D1D5DB] student-dark:border-slate-700 p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
          Bu sekmede aktif görev bulunmuyor. Diğer sekmeleri inceleyebilir veya Çalışma Kaydı ekleyebilirsin.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleQuests.map((q) => {
            const pct = Math.min(
              100,
              Math.round((q.progressCurrent / Math.max(1, q.progressTarget)) * 100)
            );
            return (
              <div
                key={q.id}
                onClick={() => setInspectedQuest(q)}
                className={`cursor-pointer rounded-2xl border p-4 flex flex-col justify-between gap-3 transition hover:border-sky-400/70 ${
                  q.completed
                    ? 'bg-emerald-500/10 border-emerald-400/45'
                    : q.tab === 'boss'
                    ? 'bg-gradient-to-br from-[#141A32] to-[#1E1B3A] border-amber-400/40 text-white'
                    : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-bold ${
                        q.tab === 'boss'
                          ? 'text-amber-300'
                          : 'text-sky-600 student-dark:text-sky-400'
                      }`}
                    >
                      {q.subject}
                    </span>
                    <span className="font-extrabold text-amber-500 tabular-nums">
                      +{q.xpReward} XP
                    </span>
                  </div>

                  <h4
                    className={`text-sm font-extrabold leading-snug ${
                      q.tab === 'boss'
                        ? 'text-white'
                        : 'text-[#111827] student-dark:text-white'
                    }`}
                  >
                    {q.title}
                  </h4>

                  <div className="space-y-1 tabular-nums">
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={
                          q.tab === 'boss'
                            ? 'text-slate-300'
                            : 'text-[#6B7280] student-dark:text-slate-400'
                        }
                      >
                        {q.completed ? 'Tamamlandı' : 'İlerleme'}
                      </span>
                      <span
                        className={`font-bold ${
                          q.tab === 'boss'
                            ? 'text-white'
                            : 'text-[#111827] student-dark:text-white'
                        }`}
                      >
                        {q.progressCurrent} / {q.progressTarget}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          q.completed ? 'bg-emerald-400' : q.tab === 'boss' ? 'bg-amber-400' : 'bg-sky-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-500/20 text-[11px]">
                  <span
                    className={
                      q.tab === 'boss'
                        ? 'text-slate-300'
                        : 'text-[#6B7280] student-dark:text-slate-400'
                    }
                  >
                    {q.dueDate ? `Son: ${q.dueDate}` : 'Detayı Gör'}
                  </span>
                  <span className="font-extrabold text-sky-500 inline-flex items-center gap-1">
                    İncele <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quest Detail Drawer / Modal */}
      {inspectedQuest && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={inspectedQuest.title}
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-700 bg-[#0F172A] text-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-300">
                    {inspectedQuest.subject}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-300 tabular-nums">
                    +{inspectedQuest.xpReward} XP
                  </span>
                </div>
                <h4 className="text-lg font-black">{inspectedQuest.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setInspectedQuest(null)}
                className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{inspectedQuest.description}</p>

            <div className="rounded-2xl bg-slate-900 border border-slate-700 p-3.5 space-y-1.5 text-xs">
              <div className="font-bold text-sky-300 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" /> Tamamlama Kriteri
              </div>
              <p className="text-slate-300">{inspectedQuest.criteria}</p>
              {inspectedQuest.dueDate && (
                <div className="text-[11px] text-slate-400 flex items-center gap-1 pt-1">
                  <Clock className="w-3 h-3" /> Bitiş Tarihi: {inspectedQuest.dueDate}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInspectedQuest(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold text-slate-200"
              >
                Kapat
              </button>

              {inspectedQuest.rawTask && !inspectedQuest.requiresProof && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleTask(inspectedQuest.rawTask!.id);
                    setInspectedQuest(null);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {inspectedQuest.completed ? 'Tamamlandı İşaretini Kaldır' : 'Tamamlandı İşaretle'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = inspectedQuest.ctaTab;
                  setInspectedQuest(null);
                  onNavigate(target);
                }}
                className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Timer className="w-4 h-4" />
                {inspectedQuest.requiresProof ? 'Kanıt Sayfasına Git' : 'İlgili Alana Git'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
