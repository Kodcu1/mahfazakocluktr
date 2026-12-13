import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Gift,
  Landmark,
  Lock,
  Receipt,
  RotateCcw,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Swords,
  Upload,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BadgeRarity,
  CharacterAnimationState,
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  CharacterSlotType,
  ExamResult,
  GameWorldConfig,
  PaymentSettings,
  RewardClaim,
  RewardItem,
  StudentProfile,
  StudyLog,
  XpPackageOffer,
  XpTopUpOrder,
  XpTransaction,
} from '../../types';
import {
  generateXpTopUpIdempotencyKey,
  getXpTopUpReceiptSignedUrl,
  validateBankSettingsForPayment,
  validateXpReceiptFile,
  XP_TOPUP_STATUS_META,
} from '../../services/xpTopUpService';
import { computeAcademicLevel, normalizeGameWorldConfig } from '../../config/leagueAndXpConfig';
import {
  CHARACTER_RARITY_META,
  CHARACTER_SLOT_LABELS,
  computeCharacterEvolutionRank,
  computeVerifiedGearProgress,
  evaluateItemMilestoneProgress,
  extractOwnedCharacterItemIds,
  mergeCharacterCatalog,
  normalizeCharacterAppearance,
  resolveHeroDisplayName,
} from '../../config/fantasyAcademyCatalog';
import {
  analyzeAcademicIncomeRates,
  estimateItemEarnDays,
  isCatalogItemCurrentlyAvailable,
  MATERIAL_FINISH_LABELS,
} from '../../config/xpEconomyPricing';
import { PersistResult } from '../../services/supabasePersistence';
import { OdulMagazasiView } from '../views/OdulMagazasiView';
import type { ActiveTab } from '../Sidebar';
import { AcademyCharacter3DStage, type CharacterStageFocusMode } from './AcademyCharacter3DStage';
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
// 1. BİRLEŞİK ÖDÜL VE 3D CANLI DENEME KARAKTER MAĞAZASI
// ============================================================================

interface UnifiedAcademyStoreViewProps {
  student: StudentProfile;
  appearance?: CharacterAppearanceConfig;
  rewards: RewardItem[];
  claims: RewardClaim[];
  xpTransactions: XpTransaction[];
  studyLogs?: StudyLog[];
  exams?: ExamResult[];
  gameWorldConfig?: GameWorldConfig;
  isDemoSession?: boolean;
  rewardsError?: string | null;
  schemaAvailable?: boolean;
  initialViewMode?: 'catalog' | 'my-claims';
  onSaveAppearance?: (next: CharacterAppearanceConfig) => void;
  onRequestReward: (
    reward: RewardItem
  ) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onCancelClaim: (claimId: string) => Promise<PersistResult> | void;
  onPurchaseCharacterItem: (
    item: CharacterCatalogItem
  ) => Promise<{ ok: boolean; message: string }>;
  onNavigate: (tab: ActiveTab) => void;
}

const STORE_CATEGORY_SLOTS: CharacterSlotType[] = [
  'outfit',
  'cape',
  'armor',
  'hair',
  'accessory',
  'shoes',
  'companion',
  'frame',
  'title',
  'face',
];

export const UnifiedAcademyStoreView: React.FC<UnifiedAcademyStoreViewProps> = ({
  student,
  appearance,
  rewards,
  claims,
  xpTransactions,
  studyLogs,
  exams,
  gameWorldConfig,
  isDemoSession = false,
  rewardsError = null,
  schemaAvailable = false,
  initialViewMode = 'catalog',
  onSaveAppearance,
  onRequestReward,
  onCancelClaim,
  onPurchaseCharacterItem,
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
  const weaponMilestoneItems = useMemo(
    () =>
      catalog
        .filter((i) => i.slot === 'weapon' && i.visualVariant !== 'none' && i.active && !i.archived)
        .sort((a, b) => (a.milestoneTarget ?? 0) - (b.milestoneTarget ?? 0)),
    [catalog]
  );
  const shieldMilestoneItems = useMemo(
    () =>
      catalog
        .filter((i) => i.slot === 'shield' && i.visualVariant !== 'none' && i.active && !i.archived)
        .sort((a, b) => (a.milestoneTarget ?? 0) - (b.milestoneTarget ?? 0)),
    [catalog]
  );
  const weaponNoneItem = useMemo(() => catalog.find((i) => i.id === 'weapon-none'), [catalog]);
  const shieldNoneItem = useMemo(() => catalog.find((i) => i.id === 'shield-none'), [catalog]);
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

  const incomeProfile = useMemo(
    () => analyzeAcademicIncomeRates({ transactions: xpTransactions }),
    [xpTransactions]
  );

  const normalizedAppearance = useMemo(
    () => normalizeCharacterAppearance(appearance),
    [appearance]
  );

  const [storeSection, setStoreSection] = useState<'character' | 'arsenal' | 'coach-rewards'>(
    initialViewMode === 'my-claims' ? 'coach-rewards' : 'character'
  );
  const [slotFilter, setSlotFilter] = useState<'ALL' | CharacterSlotType>('ALL');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | BadgeRarity>('ALL');
  const [quickFilter, setQuickFilter] = useState<'all' | 'affordable' | 'unowned' | 'seasonal'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<CharacterCatalogItem | null>(null);
  const [previewWeaponId, setPreviewWeaponId] = useState<string | null>(null);
  const [previewShieldId, setPreviewShieldId] = useState<string | null>(null);
  const [stageAnim, setStageAnim] = useState<CharacterAnimationState>('idle');
  const [stageFocus, setStageFocus] = useState<CharacterStageFocusMode>('full');
  const [confirmItem, setConfirmItem] = useState<CharacterCatalogItem | null>(null);
  const [equipOnBuy, setEquipOnBuy] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (initialViewMode === 'my-claims') {
      setStoreSection('coach-rewards');
    }
  }, [initialViewMode]);

  const allAvailablePurchasable = useMemo(
    () =>
      catalog.filter((i) => isCatalogItemCurrentlyAvailable(i) && i.unlockType === 'purchase'),
    [catalog]
  );

  const shopItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAvailablePurchasable
      .filter((i) => slotFilter === 'ALL' || i.slot === slotFilter)
      .filter((i) => rarityFilter === 'ALL' || i.rarity === rarityFilter)
      .filter((i) => {
        if (quickFilter === 'affordable') return !ownedIds.has(i.id) && student.xp >= i.priceXp;
        if (quickFilter === 'unowned') return !ownedIds.has(i.id);
        if (quickFilter === 'seasonal') return i.rarity === 'sezon_ozel' || Boolean(i.seasonId);
        return true;
      })
      .filter((i) => {
        if (!q) return true;
        return (
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          CHARACTER_SLOT_LABELS[i.slot].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.priceXp - b.priceXp || (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  }, [allAvailablePurchasable, slotFilter, rarityFilter, quickFilter, searchQuery, ownedIds, student.xp]);

  const previewWeaponItem = useMemo(
    () => (previewWeaponId ? catalog.find((c) => c.id === previewWeaponId) || null : null),
    [catalog, previewWeaponId]
  );
  const previewShieldItem = useMemo(
    () => (previewShieldId ? catalog.find((c) => c.id === previewShieldId) || null : null),
    [catalog, previewShieldId]
  );

  // Live 3D preview appearance (independent dual sword + shield preview)
  const previewAppearance = useMemo(() => {
    let next = { ...normalizedAppearance };
    if (selectedItem && selectedItem.slot !== 'weapon' && selectedItem.slot !== 'shield') {
      const key = getSlotAppearanceKey(selectedItem.slot);
      next = { ...next, [key]: selectedItem.id };
    }
    if (previewWeaponId) {
      next = { ...next, weaponId: previewWeaponId, equippedWeaponId: previewWeaponId };
    }
    if (previewShieldId) {
      next = { ...next, shieldId: previewShieldId, equippedShieldId: previewShieldId };
    }
    return next;
  }, [normalizedAppearance, selectedItem, previewWeaponId, previewShieldId]);

  const equippedTitleItem = catalog.find((i) => i.id === previewAppearance.titleId);

  const triggerStageAnim = (anim: CharacterAnimationState, duration = 2000) => {
    setStageAnim(anim);
    setTimeout(() => {
      setStageAnim((cur) => (cur === anim ? 'idle' : cur));
    }, duration);
  };

  const handleSelectPreview = (item: CharacterCatalogItem) => {
    if (item.slot === 'weapon') {
      setPreviewWeaponId((prev) => (prev === item.id ? null : item.id));
      setStageFocus('full');
    } else if (item.slot === 'shield') {
      setPreviewShieldId((prev) => (prev === item.id ? null : item.id));
      setStageFocus('full');
    } else {
      setSelectedItem(item);
      setStageFocus(
        item.slot === 'face' || item.slot === 'hair' || item.slot === 'accessory'
          ? 'portrait'
          : 'full'
      );
    }
    triggerStageAnim('equip', 1700);
  };

  const handleEquipOwned = (item: CharacterCatalogItem) => {
    if (!ownedIds.has(item.id) || !onSaveAppearance) return;
    if (item.slot === 'weapon') {
      setPreviewWeaponId(null);
      onSaveAppearance({
        ...normalizedAppearance,
        weaponId: item.id,
        equippedWeaponId: item.id,
      });
    } else if (item.slot === 'shield') {
      setPreviewShieldId(null);
      onSaveAppearance({
        ...normalizedAppearance,
        shieldId: item.id,
        equippedShieldId: item.id,
      });
    } else {
      const key = getSlotAppearanceKey(item.slot);
      onSaveAppearance({
        ...normalizedAppearance,
        [key]: item.id,
      });
    }
    setStageFocus(
      item.slot === 'face' || item.slot === 'hair' || item.slot === 'accessory'
        ? 'portrait'
        : 'full'
    );
    triggerStageAnim('equip', 1800);
    setFeedback({
      type: 'success',
      text: `${item.name} karakterine anında kuşanıldı.`,
    });
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleConfirmPurchase = async () => {
    if (!confirmItem || purchasing) return;
    if (ownedIds.has(confirmItem.id)) {
      setFeedback({ type: 'error', text: `${confirmItem.name} zaten envanterinde bulunuyor.` });
      setConfirmItem(null);
      return;
    }
    setPurchasing(true);
    try {
      const res = await onPurchaseCharacterItem(confirmItem);
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) {
        if (equipOnBuy && onSaveAppearance) {
          const key = getSlotAppearanceKey(confirmItem.slot);
          onSaveAppearance({
            ...normalizedAppearance,
            [key]: confirmItem.id,
          });
        }
        setSelectedItem(confirmItem);
        setConfirmItem(null);
        triggerStageAnim('celebration', 2600);
      }
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setPurchasing(false);
    }
  };

  const selectedOwned = selectedItem ? ownedIds.has(selectedItem.id) : false;
  const selectedEquipped = selectedItem
    ? normalizedAppearance[getSlotAppearanceKey(selectedItem.slot)] === selectedItem.id
    : false;
  const selectedCanAfford = selectedItem ? student.xp >= selectedItem.priceXp : false;

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden">
      {/* Unified Store Header */}
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-amber-700 student-dark:text-amber-300 flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5" /> Birleşik XP Ekonomisi
          </div>
          <h3 className="text-lg sm:text-xl font-black text-[#111827] student-dark:text-white mt-0.5 truncate">
            3D Karakter Deneme ve Ödül Mağazası
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
            Kostüm ve aksesuarları satın almadan önce 3D sahnede dene veya Koç Ödülleri talep et.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs font-black text-amber-700 student-dark:text-amber-300 tabular-nums whitespace-nowrap">
            Bakiye: {student.xp} XP
          </div>
          <button
            type="button"
            onClick={() => onNavigate('xp-cuzdanim')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-700 student-dark:text-sky-300 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5" /> Cüzdanım
          </button>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="inline-flex flex-wrap bg-[#F3F4F6] student-dark:bg-[#0E1528] p-1 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 gap-1">
        <button
          type="button"
          onClick={() => setStoreSection('character')}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition ${
            storeSection === 'character'
              ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-xs'
              : 'text-[#6B7280] student-dark:text-slate-400'
          }`}
        >
          Karakter Mağazası ({allAvailablePurchasable.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setStoreSection('arsenal');
            setStageFocus('full');
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 transition ${
            storeSection === 'arsenal'
              ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-xs'
              : 'text-[#6B7280] student-dark:text-slate-400'
          }`}
        >
          <Swords className="w-3.5 h-3.5" />
          Kılıç &amp; Kalkan ({weaponMilestoneItems.length + shieldMilestoneItems.length})
        </button>
        <button
          type="button"
          onClick={() => setStoreSection('coach-rewards')}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition ${
            storeSection === 'coach-rewards'
              ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-xs'
              : 'text-[#6B7280] student-dark:text-slate-400'
          }`}
        >
          Koç Ödülleri ({rewards.filter((r) => r.active && !r.archived).length})
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-700 student-dark:text-emerald-200'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-700 student-dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline shrink-0">
            Kapat
          </button>
        </div>
      )}

      {storeSection === 'arsenal' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,0.85fr)_minmax(360px,1.15fr)] gap-3.5 items-stretch lg:h-[calc(100dvh-196px)] lg:min-h-[460px] lg:max-h-[740px]">
          {/* Left Stationary 3D Preview Stage */}
          <div className="min-w-0 lg:h-full lg:min-h-0 flex flex-col gap-2.5 rounded-3xl border border-slate-700/80 bg-gradient-to-b from-[#0A1020] to-[#111C36] p-3 text-white overflow-hidden">
            <AcademyCharacter3DStage
              appearance={previewAppearance}
              catalog={catalog}
              evolutionRank={evolution.current}
              academicLevel={levelInfo.level}
              equippedTitle={equippedTitleItem?.name || 'Akademi Yolcusu'}
              heroDisplayName={resolveHeroDisplayName(previewAppearance, student.full_name)}
              animationState={stageAnim}
              focusMode={stageFocus}
              onAnimationStateChange={setStageAnim}
              onFocusModeChange={setStageFocus}
              animationIntensity={gw.themeAndMotion.animationIntensity}
              showAnimationBar
              showControlsOverlay
              heightClass="h-[290px] sm:h-[340px] lg:h-auto lg:flex-1 lg:min-h-[280px]"
            />
            {(previewWeaponItem || previewShieldItem) && (
              <div className="rounded-2xl border border-amber-400/60 bg-amber-500/15 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-amber-300 flex items-center gap-1 truncate">
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    Önizleme:{' '}
                    {[previewWeaponItem?.name, previewShieldItem?.name].filter(Boolean).join(' + ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewWeaponId(null);
                    setPreviewShieldId(null);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-600 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Kapat
                </button>
              </div>
            )}
            <div className="rounded-2xl border border-slate-700/70 bg-slate-900/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
              <span className="text-slate-300 font-semibold">
                Doğrulanmış İlerleme:
              </span>
              <div className="flex items-center gap-2 font-extrabold">
                <span className="text-sky-300">
                  {gearProgress.totalSolvedQuestions.toLocaleString('tr-TR')} Soru
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-300">
                  {gearProgress.completedExamsCount.toLocaleString('tr-TR')} Deneme
                </span>
              </div>
            </div>
          </div>

          {/* Right Scrollable Milestone Swords & Shields Shelf */}
          <div className="min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-4 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E5E7EB] student-dark:border-slate-700/70">
              <div>
                <h4 className="text-sm sm:text-base font-black text-[#111827] student-dark:text-white flex items-center gap-1.5">
                  <Swords className="w-4 h-4 text-sky-600 student-dark:text-sky-400" />
                  Kılıç &amp; Kalkan — Başarı Teçhizatı
                </h4>
                <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                  XP ile satın alınamaz. Soru çözdükçe ve deneme tamamladıkça kilidi otomatik açılır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('kahraman-merkezi')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 text-[11px] font-bold text-[#111827] student-dark:text-slate-200"
              >
                Gardıroba Git
              </button>
            </div>

            {/* Question Swords */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[#111827] student-dark:text-white flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-amber-500" /> Soru Kılıçları (Sağ El)
                </span>
                {weaponNoneItem &&
                  normalizedAppearance.weaponId &&
                  normalizedAppearance.weaponId !== 'weapon-none' && (
                    <button
                      type="button"
                      onClick={() => handleEquipOwned(weaponNoneItem)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 text-[11px] font-bold text-[#4B5563] student-dark:text-slate-300"
                    >
                      Kılıcı Çıkar
                    </button>
                  )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {weaponMilestoneItems.map((item) => {
                  const prog = evaluateItemMilestoneProgress(item, {
                    academicLevel: levelInfo.level,
                    totalSolvedQuestions: gearProgress.totalSolvedQuestions,
                    completedExamsCount: gearProgress.completedExamsCount,
                  });
                  const owned = ownedIds.has(item.id);
                  const equipped = normalizedAppearance.weaponId === item.id;
                  const isSelected = previewWeaponId === item.id;
                  const rarity = CHARACTER_RARITY_META[item.rarity];
                  const subtitle = item.description.split('—')[0]?.trim() || item.description;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectPreview(item)}
                      className={`cursor-pointer rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                        isSelected
                          ? 'bg-amber-500/10 border-amber-400 shadow-sm'
                          : equipped
                          ? 'bg-emerald-500/10 border-emerald-400/60'
                          : 'bg-white student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-sky-400/60'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <CosmeticItemThumbnail item={item} size="md" />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <h5 className="text-xs font-extrabold text-[#111827] student-dark:text-white truncate">
                              {item.name}
                            </h5>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${rarity.badgeClass}`}
                            >
                              {rarity.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                            {subtitle}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1 tabular-nums">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-[#4B5563] student-dark:text-slate-300">
                            {prog.progressText}
                          </span>
                          <span className={prog.unlocked ? 'text-emerald-600' : 'text-sky-600'}>
                            %{prog.percent}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${prog.unlocked ? 'bg-emerald-500' : 'bg-sky-500'}`}
                            style={{ width: `${prog.percent}%` }}
                          />
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-1.5 pt-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectPreview(item)}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold border bg-slate-100 student-dark:bg-slate-800 text-[#374151] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" /> Dene
                        </button>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => handleEquipOwned(item)}
                            className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${
                              equipped
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950'
                            }`}
                          >
                            <Check className="w-3 h-3" /> {equipped ? 'Kuşanıldı' : 'Kuşan'}
                          </button>
                        ) : (
                          <span className="flex-1 min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-100 student-dark:bg-slate-800 text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 inline-flex items-center justify-center gap-1">
                            <Lock className="w-3 h-3" /> Hedefle Açılır
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Mock-Exam Shields */}
            <div className="space-y-2.5 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[#111827] student-dark:text-white flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-500" /> Deneme Kalkanları (Sol Kol)
                </span>
                {shieldNoneItem &&
                  normalizedAppearance.shieldId &&
                  normalizedAppearance.shieldId !== 'shield-none' && (
                    <button
                      type="button"
                      onClick={() => handleEquipOwned(shieldNoneItem)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 text-[11px] font-bold text-[#4B5563] student-dark:text-slate-300"
                    >
                      Kalkanı Çıkar
                    </button>
                  )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {shieldMilestoneItems.map((item) => {
                  const prog = evaluateItemMilestoneProgress(item, {
                    academicLevel: levelInfo.level,
                    totalSolvedQuestions: gearProgress.totalSolvedQuestions,
                    completedExamsCount: gearProgress.completedExamsCount,
                  });
                  const owned = ownedIds.has(item.id);
                  const equipped = normalizedAppearance.shieldId === item.id;
                  const isSelected = previewShieldId === item.id;
                  const rarity = CHARACTER_RARITY_META[item.rarity];
                  const subtitle = item.description.split('—')[0]?.trim() || item.description;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectPreview(item)}
                      className={`cursor-pointer rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                        isSelected
                          ? 'bg-amber-500/10 border-amber-400 shadow-sm'
                          : equipped
                          ? 'bg-emerald-500/10 border-emerald-400/60'
                          : 'bg-white student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-sky-400/60'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <CosmeticItemThumbnail item={item} size="md" />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <h5 className="text-xs font-extrabold text-[#111827] student-dark:text-white truncate">
                              {item.name}
                            </h5>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${rarity.badgeClass}`}
                            >
                              {rarity.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                            {subtitle}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1 tabular-nums">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-[#4B5563] student-dark:text-slate-300">
                            {prog.progressText}
                          </span>
                          <span className="text-emerald-600 student-dark:text-emerald-400">
                            %{prog.percent}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${prog.unlocked ? 'bg-emerald-500' : 'bg-teal-500'}`}
                            style={{ width: `${prog.percent}%` }}
                          />
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-1.5 pt-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectPreview(item)}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold border bg-slate-100 student-dark:bg-slate-800 text-[#374151] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" /> Dene
                        </button>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => handleEquipOwned(item)}
                            className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${
                              equipped
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950'
                            }`}
                          >
                            <Check className="w-3 h-3" /> {equipped ? 'Kuşanıldı' : 'Kuşan'}
                          </button>
                        ) : (
                          <span className="flex-1 min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-100 student-dark:bg-slate-800 text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 inline-flex items-center justify-center gap-1">
                            <Lock className="w-3 h-3" /> Hedefle Açılır
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : storeSection === 'character' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[192px_minmax(260px,0.88fr)_minmax(290px,1.12fr)] xl:grid-cols-[224px_minmax(310px,0.88fr)_minmax(380px,1.12fr)] gap-3 items-stretch lg:h-[calc(100dvh-196px)] lg:min-h-[460px] lg:max-h-[740px]">
          {/* PANEL 1: Categories Sidebar (Desktop left scrollable, Mobile horizontal scroll below stage) */}
          <div className="order-2 lg:order-none min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-2.5">
            <div className="hidden lg:block text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 mb-2 px-2">
              Kategoriler
            </div>
            <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible no-scrollbar pb-0.5 lg:pb-0">
              <button
                type="button"
                onClick={() => {
                  setSlotFilter('ALL');
                  setStageFocus('full');
                }}
                className={`text-left px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition ${
                  slotFilter === 'ALL'
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-[#F9FAFB] student-dark:bg-slate-900/70 text-[#4B5563] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/50'
                }`}
              >
                Tümü
              </button>
              {STORE_CATEGORY_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    setSlotFilter(slot);
                    setStageFocus(
                      slot === 'face' || slot === 'hair' || slot === 'accessory'
                        ? 'portrait'
                        : 'full'
                    );
                  }}
                  className={`text-left px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition ${
                    slotFilter === slot
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : 'bg-[#F9FAFB] student-dark:bg-slate-900/70 text-[#4B5563] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/50'
                  }`}
                >
                  {CHARACTER_SLOT_LABELS[slot]}
                </button>
              ))}
            </div>
          </div>

          {/* PANEL 2: Stationary Live 3D Character Try-On Stage */}
          <div className="order-1 lg:order-none min-w-0 lg:h-full lg:min-h-0 flex flex-col gap-2.5 rounded-3xl border border-slate-700/80 bg-gradient-to-b from-[#0A1020] to-[#111C36] p-3 text-white overflow-hidden">
            <AcademyCharacter3DStage
              appearance={previewAppearance}
              catalog={catalog}
              evolutionRank={evolution.current}
              academicLevel={levelInfo.level}
              equippedTitle={equippedTitleItem?.name || 'Akademi Yolcusu'}
              heroDisplayName={resolveHeroDisplayName(previewAppearance, student.full_name)}
              animationState={stageAnim}
              focusMode={stageFocus}
              onAnimationStateChange={setStageAnim}
              onFocusModeChange={setStageFocus}
              animationIntensity={gw.themeAndMotion.animationIntensity}
              showAnimationBar
              showControlsOverlay
              heightClass="h-[280px] sm:h-[330px] lg:h-auto lg:flex-1 lg:min-h-[280px]"
            />

            {/* Selected Item Inspector & Try-On Controls */}
            {selectedItem ? (
              <div className="rounded-2xl border border-slate-700 bg-slate-900/90 p-3 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-sky-400 flex items-center gap-1">
                      <Eye className="w-3 h-3 shrink-0" />
                      {selectedOwned ? 'Sahip Olduğun Parça' : 'Canlı 3D Deneme'}
                    </div>
                    <h4 className="text-sm font-extrabold text-white mt-0.5 truncate">{selectedItem.name}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white shrink-0"
                    title="Önizlemeyi Kapat"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-[11px] text-slate-300 leading-snug">{selectedItem.description}</p>

                <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-800 tabular-nums">
                  <span className="text-slate-400">
                    {selectedItem.materialFinish ? MATERIAL_FINISH_LABELS[selectedItem.materialFinish] : 'Standart'}
                  </span>
                  {!selectedOwned && selectedItem.priceXp > 0 && (
                    <span className="font-bold text-sky-300">
                      ≈ {estimateItemEarnDays(selectedItem.priceXp, incomeProfile.medianDailyXp)} gün
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Sıfırla
                  </button>

                  {selectedOwned ? (
                    <button
                      type="button"
                      disabled={selectedEquipped}
                      onClick={() => handleEquipOwned(selectedItem)}
                      className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1 ${
                        selectedEquipped
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {selectedEquipped ? 'Giyili' : 'Hemen Kuşan'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!selectedCanAfford}
                      onClick={() => setConfirmItem(selectedItem)}
                      className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold ${
                        selectedCanAfford
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {selectedCanAfford
                        ? `Satın Al (${selectedItem.priceXp} XP)`
                        : `Eksik (${selectedItem.priceXp - student.xp} XP)`}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-2.5 text-center text-[11px] text-slate-300">
                Herhangi bir ürüne dokunarak karakterin üzerinde canlı dene.
              </div>
            )}
          </div>

          {/* PANEL 3: Search, Rarity Filters & Independently Scrollable 2-Column Product Grid */}
          <div className="order-3 lg:order-none space-y-3 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
            <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-3 space-y-2.5">
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Kostüm, pelerin, ruh veya unvan ara..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-slate-900/70 text-xs text-[#111827] student-dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <div className="flex items-center flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: `Tümü (${shopItems.length})` },
                      { id: 'affordable', label: 'Alabileceklerim' },
                      { id: 'unowned', label: 'Eksiklerim' },
                      { id: 'seasonal', label: 'Sezon' },
                    ] as const
                  ).map((qf) => (
                    <button
                      key={qf.id}
                      type="button"
                      onClick={() => setQuickFilter(qf.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border whitespace-nowrap shrink-0 transition ${
                        quickFilter === qf.id
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-[#F9FAFB] student-dark:bg-slate-900/70 text-[#4B5563] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60'
                      }`}
                    >
                      {qf.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setRarityFilter('ALL')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border whitespace-nowrap shrink-0 transition ${
                    rarityFilter === 'ALL'
                      ? 'bg-[#111827] student-dark:bg-white text-white student-dark:text-slate-950 border-transparent'
                      : 'bg-[#F9FAFB] student-dark:bg-slate-900/70 text-[#4B5563] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/60'
                  }`}
                >
                  Tüm Nadirlikler
                </button>
                {(Object.keys(CHARACTER_RARITY_META) as BadgeRarity[]).map((rk) => {
                  const meta = CHARACTER_RARITY_META[rk];
                  const active = rarityFilter === rk;
                  return (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => setRarityFilter(active ? 'ALL' : rk)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border whitespace-nowrap shrink-0 transition ${
                        active ? `${meta.badgeClass} ring-2 ring-sky-400` : meta.badgeClass
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {shopItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D1D5DB] student-dark:border-slate-700 p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
                Seçili filtrelere uygun karakter kozmetiği bulunamadı.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                {shopItems.map((item) => {
                  const owned = ownedIds.has(item.id);
                  const canAfford = student.xp >= item.priceXp;
                  const rarity = CHARACTER_RARITY_META[item.rarity];
                  const isSelected = selectedItem?.id === item.id;
                  const isEquipped =
                    normalizedAppearance[getSlotAppearanceKey(item.slot)] === item.id;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectPreview(item)}
                      className={`cursor-pointer rounded-2xl border p-2.5 sm:p-3.5 flex flex-col justify-between gap-2.5 transition ${
                        isSelected
                          ? 'bg-amber-500/10 border-amber-400 shadow-md'
                          : owned
                          ? 'bg-emerald-500/8 border-emerald-400/40'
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
                        </div>
                      </div>

                      <div
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/50"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="text-xs sm:text-sm font-black text-amber-600 student-dark:text-amber-300 tabular-nums whitespace-nowrap">
                          {owned ? (isEquipped ? 'Giyili' : 'Sahip Olundu') : `${item.priceXp} XP`}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleSelectPreview(item)}
                            className={`min-h-[34px] px-2 py-1 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 whitespace-nowrap ${
                              isSelected
                                ? 'bg-sky-500 text-slate-950 border-sky-400'
                                : 'bg-slate-100 student-dark:bg-slate-800 text-[#374151] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700'
                            }`}
                          >
                            <Eye className="w-3 h-3" /> Dene
                          </button>

                          {owned ? (
                            <button
                              type="button"
                              onClick={() => handleEquipOwned(item)}
                              className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                                isEquipped
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-[#111827] student-dark:bg-emerald-500/20 text-white student-dark:text-emerald-200 border border-emerald-400/40'
                              }`}
                            >
                              <Check className="w-3 h-3" /> {isEquipped ? 'Giyili' : 'Kuşan'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => setConfirmItem(item)}
                              className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap transition ${
                                canAfford
                                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                  : 'bg-slate-200 student-dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              {canAfford ? 'Al' : 'Eksik'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <OdulMagazasiView
          student={student}
          rewards={rewards}
          claims={claims}
          gameWorldConfig={gameWorldConfig}
          isDemoSession={isDemoSession}
          rewardsError={rewardsError}
          schemaAvailable={schemaAvailable}
          initialViewMode={initialViewMode}
          onRequestReward={onRequestReward}
          onCancelClaim={onCancelClaim}
        />
      )}

      {/* Purchase Confirmation Modal */}
      {confirmItem && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="rounded-3xl border border-slate-700 bg-[#0F172A] text-white max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
              <Sparkles className="w-4 h-4" /> Karakter Eşyası Satın Alma Onayı
            </div>
            <div className="flex items-center gap-3">
              <CosmeticItemThumbnail item={confirmItem} size="lg" />
              <div className="min-w-0">
                <h4 className="text-lg font-black truncate">{confirmItem.name}</h4>
                <p className="text-xs text-slate-300 line-clamp-2">{confirmItem.description}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-900 border border-slate-700 p-3.5 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">Mevcut Harcanabilir XP:</span>
                <span className="font-bold text-white">{student.xp} XP</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Eşya Bedeli:</span>
                <span className="font-bold text-amber-300">-{confirmItem.priceXp} XP</span>
              </div>
              <div className="flex justify-between border-t border-slate-700 pt-1.5">
                <span className="text-slate-300 font-bold">İşlem Sonrası Bakiye:</span>
                <span className="font-black text-emerald-300">{student.xp - confirmItem.priceXp} XP</span>
              </div>
              <div className="flex justify-between text-[11px] text-sky-300 pt-1">
                <span>Kalıcı Akademik XP &amp; Lig:</span>
                <span className="font-bold">Değişmez ({student.earned_xp_total} XP)</span>
              </div>
            </div>

            {onSaveAppearance && (
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={equipOnBuy}
                  onChange={(e) => setEquipOnBuy(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-sky-500"
                />
                <span>Satın aldıktan hemen sonra karakterime kuşan</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={purchasing}
                onClick={() => setConfirmItem(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold text-slate-200"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={purchasing}
                onClick={() => void handleConfirmPurchase()}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
              >
                {purchasing ? 'Kaydediliyor...' : 'Onayla ve Satın Al'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. XP / GOLD CÜZDANIM & HAVALE / IBAN ŞEFFAFLIK MERKEZİ
// ============================================================================

export const StudentXpWalletView: React.FC<{
  student: StudentProfile;
  gameWorldConfig?: GameWorldConfig;
  paymentSettings?: PaymentSettings | null;
  xpTransactions: XpTransaction[];
  isDemoSession?: boolean;
  xpTopUpOrders?: XpTopUpOrder[];
  ordersSchemaReady?: boolean;
  onCreateTopUpOrder?: (params: {
    pkg: XpPackageOffer;
    transferReference: string;
    studentNote?: string;
    receiptFile?: File | null;
    idempotencyKey?: string;
  }) => Promise<{ ok: boolean; order?: XpTopUpOrder; receiptWarning?: string; error?: string }>;
  onUploadReceiptForOrder?: (
    orderId: string,
    file: File
  ) => Promise<{ ok: boolean; error?: string }>;
  onCancelTopUpOrder?: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (tab: ActiveTab) => void;
}> = ({
  student,
  gameWorldConfig,
  paymentSettings,
  xpTransactions,
  isDemoSession = false,
  xpTopUpOrders = [],
  ordersSchemaReady = true,
  onCreateTopUpOrder,
  onUploadReceiptForOrder,
  onCancelTopUpOrder,
  onNavigate,
}) => {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const topUp = gw.xpTopUp;
  const activePackages: XpPackageOffer[] = useMemo(
    () =>
      (topUp?.packages || [])
        .filter((p) => p.active)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [topUp]
  );

  const [selectedPkg, setSelectedPkg] = useState<XpPackageOffer | null>(
    () => activePackages[1] || activePackages[0] || null
  );
  const [copiedIban, setCopiedIban] = useState(false);
  const [transferReference, setTransferReference] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateXpTopUpIdempotencyKey(student.id || 'student', activePackages[0]?.id || 'pkg')
  );
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [receiptPreviewModal, setReceiptPreviewModal] = useState<{
    title: string;
    url: string;
    mime?: string | null;
  } | null>(null);

  useEffect(() => {
    if (!selectedPkg && activePackages.length > 0) {
      setSelectedPkg(activePackages[1] || activePackages[0]);
    } else if (selectedPkg && !activePackages.some((p) => p.id === selectedPkg.id)) {
      setSelectedPkg(activePackages[0] || null);
    }
  }, [activePackages, selectedPkg]);

  const bankCheck = useMemo(
    () => validateBankSettingsForPayment(paymentSettings),
    [paymentSettings]
  );

  const totalSpentXp = useMemo(
    () =>
      xpTransactions
        .filter((t) => t.amount < 0 && t.source !== 'odul_bloke')
        .reduce((acc, t) => acc + Math.abs(t.amount), 0),
    [xpTransactions]
  );

  const handleCopyIban = () => {
    if (!paymentSettings?.iban) return;
    navigator.clipboard?.writeText(paymentSettings.iban);
    setCopiedIban(true);
    setTimeout(() => setCopiedIban(false), 2500);
  };

  const handleReceiptPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) {
      setReceiptFile(null);
      return;
    }
    const validation = validateXpReceiptFile(file);
    if (!validation.ok) {
      setFeedback({ type: 'error', text: validation.error || 'Geçersiz dekont dosyası.' });
      return;
    }
    setFeedback(null);
    setReceiptFile(file);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !onCreateTopUpOrder || submittingOrder) return;
    if (!bankCheck.valid) {
      setFeedback({
        type: 'error',
        text: bankCheck.reason || 'Geçerli banka/IBAN bilgisi tanımlı değil.',
      });
      return;
    }
    if (!isDemoSession && !ordersSchemaReady) {
      setFeedback({
        type: 'error',
        text: 'XP paketi sipariş tablosu Supabase üzerinde henüz etkinleştirilmemiş (supabase_xp_topup_leaderboard_security_migration.sql).',
      });
      return;
    }

    setSubmittingOrder(true);
    setFeedback(null);
    try {
      const res = await onCreateTopUpOrder({
        pkg: selectedPkg,
        transferReference: transferReference.trim(),
        studentNote: studentNote.trim(),
        receiptFile,
        idempotencyKey,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'XP paketi talebi gönderilemedi.' });
        return;
      }

      const refCode = res.order?.reference_code || 'MHF-XP';
      setFeedback({
        type: 'success',
        text: res.receiptWarning
          ? `${refCode} talebi gönderildi ancak dekont yüklenemedi: ${res.receiptWarning}`
          : `${refCode} kodlu XP paketi talebiniz koçunuza iletildi. Ödeme doğrulanana kadar XP eklenmez.`,
      });
      setTransferReference('');
      setStudentNote('');
      setReceiptFile(null);
      setIdempotencyKey(
        generateXpTopUpIdempotencyKey(student.id || 'student', selectedPkg.id)
      );
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleAttachReceiptToExisting = async (orderId: string, file: File) => {
    if (!onUploadReceiptForOrder) return;
    const validation = validateXpReceiptFile(file);
    if (!validation.ok) {
      setFeedback({ type: 'error', text: validation.error || 'Geçersiz dekont dosyası.' });
      return;
    }
    setOrderBusyId(orderId);
    try {
      const res = await onUploadReceiptForOrder(orderId, file);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Dekont eklenemedi.' });
      } else {
        setFeedback({
          type: 'success',
          text: 'Dekont yüklendi ve koç incelemesine gönderildi. Onay sonrası XP yüklenecektir.',
        });
      }
    } finally {
      setOrderBusyId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!onCancelTopUpOrder) return;
    setOrderBusyId(orderId);
    try {
      const res = await onCancelTopUpOrder(orderId);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Talep iptal edilemedi.' });
      } else {
        setFeedback({ type: 'success', text: 'Bekleyen XP paketi talebi iptal edildi.' });
      }
    } finally {
      setOrderBusyId(null);
    }
  };

  const handlePreviewOrderReceipt = async (order: XpTopUpOrder) => {
    if (order.receipt_preview_data_url) {
      setReceiptPreviewModal({
        title: `Dekont · ${order.reference_code}`,
        url: order.receipt_preview_data_url,
        mime: order.receipt_mime,
      });
      return;
    }
    if (!order.receipt_path) return;
    setOrderBusyId(order.id);
    try {
      const res = await getXpTopUpReceiptSignedUrl(order.receipt_path);
      if (!res.ok || !res.url) {
        setFeedback({ type: 'error', text: res.error || 'Dekont bağlantısı alınamadı.' });
        return;
      }
      setReceiptPreviewModal({
        title: `Dekont · ${order.reference_code}`,
        url: res.url,
        mime: order.receipt_mime,
      });
    } finally {
      setOrderBusyId(null);
    }
  };

  const canSubmitOrder =
    Boolean(selectedPkg) &&
    Boolean(onCreateTopUpOrder) &&
    bankCheck.valid &&
    (isDemoSession || ordersSchemaReady) &&
    !submittingOrder;

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Unified Wallet Summary */}
      <div className="rounded-3xl border border-slate-700/70 bg-gradient-to-br from-[#0B1222] via-[#131F3A] to-[#0D192D] p-5 sm:p-7 text-white space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Wallet className="w-4 h-4" /> Birleşik XP / Gold Cüzdanım
            </div>
            <h3 className="text-2xl font-black mt-1">{student.full_name} — Cüzdan Özeti</h3>
            <p className="text-xs text-slate-300 mt-1">
              Harcanabilir bakiyen hem Karakter Mağazasında hem de Koç Ödül Mağazasında geçerlidir. Akademik seviye ve liglerin ise yalnızca Kalıcı Akademik XP ile ilerler.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('odul-magazasi')}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Gift className="w-4 h-4" /> Mağazaya Git
            </button>
            <button
              type="button"
              onClick={() => onNavigate('islem-gecmisim')}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold"
            >
              İşlem Geçmişi
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 p-4">
            <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5" /> Harcanabilir XP
            </div>
            <div className="text-2xl font-black mt-1">{student.xp} XP</div>
            {gw.general.goldEnabled && (
              <div className="text-[11px] text-amber-200 mt-0.5">Altın: {student.gold ?? 0}</div>
            )}
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-700 p-4">
            <div className="text-[11px] font-bold text-slate-400">Blokede Bekleyen</div>
            <div className="text-2xl font-black mt-1">{student.blocked_xp} XP</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Onay bekleyen ödüller</div>
          </div>

          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 p-4">
            <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1">
              <Award className="w-3.5 h-3.5" /> Kalıcı Akademik XP
            </div>
            <div className="text-2xl font-black mt-1">{student.earned_xp_total} XP</div>
            <div className="text-[11px] text-emerald-200 mt-0.5">{student.league} Ligi · Asla düşmez</div>
          </div>

          <div className="rounded-2xl bg-sky-500/15 border border-sky-400/35 p-4">
            <div className="text-[11px] font-bold text-sky-300">Toplam Harcanan</div>
            <div className="text-2xl font-black mt-1">{totalSpentXp} XP</div>
            <div className="text-[11px] text-sky-200 mt-0.5">Kostüm &amp; onaylı ödüller</div>
          </div>
        </div>
      </div>

      {/* Mode / Prerequisite Notices */}
      {isDemoSession && (
        <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 p-4 flex items-start gap-3 text-xs text-sky-800 student-dark:text-sky-200">
          <ShieldCheck className="w-5 h-5 text-sky-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-extrabold">Demo Sandbox Modu (İzole Test Alanı)</div>
            <p className="leading-relaxed">
              Demo oturumunda oluşturduğunuz XP paketi talepleri yalnızca tarayıcı sandbox alanında saklanır; gerçek banka, veritabanı veya cüzdana etki etmez.
            </p>
          </div>
        </div>
      )}

      {!isDemoSession && !ordersSchemaReady && (
        <div className="rounded-2xl border border-amber-400/50 bg-[#FFFBEB] student-dark:bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-[#92400E] student-dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-extrabold">
              Canlı Sipariş Altyapısı İçin Veritabanı Onayı Bekleniyor
            </div>
            <p className="leading-relaxed">
              Canlı Havale/EFT talebi göndermek için Supabase üzerinde{' '}
              <code className="font-mono px-1 rounded bg-black/10">
                supabase_xp_topup_leaderboard_security_migration.sql
              </code>{' '}
              dosyası çalıştırılmalıdır. Talep veya dekont yüklendiğinde otomatik XP tanımlanmaz; ödeme koç onayından sonra eklenir.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-700 student-dark:text-emerald-200'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-700 student-dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline text-[11px]">
            Kapat
          </button>
        </div>
      )}

      {/* XP Packages Catalog + Bank IBAN & Order Submission */}
      {topUp?.enabled && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 items-start">
          {/* Packages */}
          <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-base font-extrabold text-[#111827] student-dark:text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-sky-500" />
                Süper Yönetici XP Paketleri
              </h4>
              <span className="text-[11px] font-bold text-emerald-600 student-dark:text-emerald-300">
                Yalnızca Kozmetik &amp; Ödül · Liglere Etki Etmez
              </span>
            </div>

            {activePackages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E5E7EB] student-dark:border-slate-700 p-6 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
                Şu anda aktif XP paketi bulunmuyor.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activePackages.map((pkg) => {
                  const isSelected = selectedPkg?.id === pkg.id;
                  const totalXp = pkg.xpAmount + (pkg.bonusXp || 0);
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => {
                        setSelectedPkg(pkg);
                        setIdempotencyKey(
                          generateXpTopUpIdempotencyKey(student.id || 'student', pkg.id)
                        );
                      }}
                      className={`text-left rounded-2xl border p-4 transition space-y-2 ${
                        isSelected
                          ? 'bg-sky-500/10 border-sky-400 shadow-sm ring-1 ring-sky-400/50'
                          : 'bg-[#F9FAFB] student-dark:bg-slate-900/70 border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#111827] student-dark:text-white">
                          {pkg.name}
                        </span>
                        {pkg.badgeLabel && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 student-dark:text-amber-300 text-[10px] font-bold">
                            {pkg.badgeLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <div className="text-lg font-black text-sky-600 student-dark:text-sky-300">
                          {totalXp.toLocaleString('tr-TR')} XP
                        </div>
                        <div className="text-base font-black text-[#111827] student-dark:text-white">
                          {pkg.priceTry} TL
                        </div>
                      </div>
                      {pkg.bonusXp > 0 && (
                        <div className="text-[11px] text-emerald-600 student-dark:text-emerald-300 font-semibold tabular-nums">
                          {pkg.xpAmount} Ana XP + {pkg.bonusXp} Bonus XP
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bank / IBAN Card + Request Form */}
          <form
            onSubmit={(e) => void handleSubmitOrder(e)}
            className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 space-y-4"
          >
            <h4 className="text-base font-extrabold text-[#111827] student-dark:text-white flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-500" />
              Havale / EFT IBAN &amp; Ödeme Talebi
            </h4>

            {bankCheck.valid && paymentSettings ? (
              <div className="rounded-2xl bg-[#F9FAFB] student-dark:bg-slate-900/80 border border-[#E5E7EB] student-dark:border-slate-700 p-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Banka:</span>
                  <span className="font-bold text-[#111827] student-dark:text-white">
                    {paymentSettings.bank_name}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Alıcı Hesap:</span>
                  <span className="font-bold text-[#111827] student-dark:text-white">
                    {paymentSettings.account_holder}
                  </span>
                </div>
                <div className="pt-1">
                  <div className="text-[#6B7280] student-dark:text-slate-400 mb-1">IBAN:</div>
                  <div className="flex items-center justify-between gap-2 bg-white student-dark:bg-slate-950 border border-[#E5E7EB] student-dark:border-slate-700 rounded-xl px-3 py-2">
                    <code className="font-mono font-bold text-[#111827] student-dark:text-sky-300 text-xs break-all">
                      {paymentSettings.iban}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyIban}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-600 student-dark:text-sky-300 font-bold text-[11px] inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedIban ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedIban ? 'Kopyalandı' : 'Kopyala'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-400/40 p-4 text-xs text-rose-700 student-dark:text-rose-200 space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Geçerli Banka / IBAN Tanımlı Değil
                </div>
                <p>{bankCheck.reason}</p>
              </div>
            )}

            <div className="rounded-2xl bg-[#F9FAFB] student-dark:bg-slate-900/60 border border-[#E5E7EB] student-dark:border-slate-700/60 p-3 text-[11px] text-[#4B5563] student-dark:text-slate-300 leading-relaxed">
              {topUp.ibanNote}
            </div>

            {selectedPkg && (
              <div className="rounded-2xl bg-sky-500/10 border border-sky-400/35 p-3.5 text-xs space-y-1 tabular-nums">
                <div className="font-extrabold text-[#111827] student-dark:text-white flex justify-between">
                  <span>Seçili Paket: {selectedPkg.name}</span>
                  <span>{selectedPkg.priceTry} TL</span>
                </div>
                <div className="text-[11px] text-sky-700 student-dark:text-sky-300 font-semibold">
                  Koç onayı sonrası eklenecek: {(selectedPkg.xpAmount + (selectedPkg.bonusXp || 0)).toLocaleString('tr-TR')} Harcanabilir XP
                </div>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#111827] student-dark:text-slate-200 mb-1">
                  Havale/EFT Açıklama veya Dekont Referansı (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={transferReference}
                  onChange={(e) => setTransferReference(e.target.value)}
                  placeholder="Örn: Fast Ref #82910 veya gönderici adı"
                  className="w-full rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-slate-900 px-3 py-2 text-[#111827] student-dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#111827] student-dark:text-slate-200 mb-1">
                  Koça Not (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={studentNote}
                  onChange={(e) => setStudentNote(e.target.value)}
                  placeholder="Örn: Bugün saat 14:15'te havale yapıldı"
                  className="w-full rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-[#F9FAFB] student-dark:bg-slate-900 px-3 py-2 text-[#111827] student-dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#111827] student-dark:text-slate-200 mb-1">
                  Ödeme Dekontu Yükle (PDF, JPG, PNG, WebP · Maks 10 MB)
                </label>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[#CBD5E1] student-dark:border-slate-600 bg-[#F9FAFB] student-dark:bg-slate-900/70 px-3 py-2.5 cursor-pointer hover:border-sky-400 transition">
                  <span className="truncate text-[#4B5563] student-dark:text-slate-300 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-sky-500 shrink-0" />
                    {receiptFile ? receiptFile.name : 'Dekont dosyası seç (veya sonra ekle)'}
                  </span>
                  {receiptFile && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.preventDefault();
                        setReceiptFile(null);
                      }}
                      className="text-[11px] font-bold text-rose-500 shrink-0"
                    >
                      Kaldır
                    </button>
                  )}
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    onChange={handleReceiptPick}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-800 student-dark:text-amber-200 flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <span>
                Talep veya dekont yüklenince otomatik XP eklenmez; yalnızca koçunuz ödemeyi doğrulayınca Harcanabilir XP bakiyenize yüklenir.
              </span>
            </div>

            <button
              type="submit"
              disabled={!canSubmitOrder}
              className={`w-full min-h-[44px] rounded-xl px-4 py-2.5 text-xs font-extrabold transition flex items-center justify-center gap-2 ${
                canSubmitOrder
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-slate-200 student-dark:bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Receipt className="w-4 h-4" />
              {submittingOrder ? 'Gönderiliyor...' : 'Ödeme Talebini Koça Gönder'}
            </button>
          </form>
        </div>
      )}

      {/* Student's XP Package Orders History */}
      <div className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-extrabold text-[#111827] student-dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-500" />
              XP Paketi Taleplerim ({xpTopUpOrders.length})
            </h4>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
              Gönderdiğiniz Havale/EFT XP taleplerinin durumunu ve koç inceleme notlarını buradan takip edebilirsiniz.
            </p>
          </div>
        </div>

        {xpTopUpOrders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E5E7EB] student-dark:border-slate-700 p-6 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
            Henüz oluşturulmuş bir XP paketi talebiniz bulunmuyor.
          </div>
        ) : (
          <div className="space-y-3">
            {xpTopUpOrders.map((order) => {
              const statusMeta = XP_TOPUP_STATUS_META[order.status] || XP_TOPUP_STATUS_META.submitted;
              const isPending = order.status === 'submitted' || order.status === 'under_review';
              const hasReceipt = Boolean(order.receipt_path || order.receipt_preview_data_url);
              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-[#F9FAFB] student-dark:bg-slate-900/70 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold px-2.5 py-1 rounded-lg bg-[#111827] text-white text-[11px]">
                        {order.reference_code}
                      </span>
                      <span className="font-bold text-[#111827] student-dark:text-white">
                        {order.package_name_snapshot}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>
                      {order.is_demo_sandbox && (
                        <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-600 student-dark:text-sky-300 text-[10px] font-bold">
                          Demo Sandbox
                        </span>
                      )}
                    </div>
                    <div className="font-extrabold tabular-nums text-[#111827] student-dark:text-white">
                      {order.total_xp_snapshot.toLocaleString('tr-TR')} XP · {order.amount_try_snapshot}{' '}
                      {order.currency || 'TRY'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    <span>
                      Ana: {order.base_xp_snapshot} XP + Bonus: {order.bonus_xp_snapshot} XP
                    </span>
                    <span>Tarih: {new Date(order.created_at).toLocaleString('tr-TR')}</span>
                    {order.transfer_reference && (
                      <span>Havale Ref: {order.transfer_reference}</span>
                    )}
                    {order.xp_loaded_at && (
                      <span className="text-emerald-600 student-dark:text-emerald-300 font-semibold">
                        Yüklendi: {new Date(order.xp_loaded_at).toLocaleString('tr-TR')}
                      </span>
                    )}
                  </div>

                  {order.rejection_reason && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-700 student-dark:text-rose-200 font-semibold">
                      Red Gerekçesi: {order.rejection_reason}
                    </div>
                  )}

                  {order.review_note && !order.rejection_reason && (
                    <div className="rounded-xl bg-slate-200/60 student-dark:bg-slate-800 px-3 py-2 text-[11px] text-[#374151] student-dark:text-slate-300">
                      İnceleme Notu: {order.review_note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {hasReceipt && (
                      <button
                        type="button"
                        disabled={orderBusyId === order.id}
                        onClick={() => void handlePreviewOrderReceipt(order)}
                        className="px-3 py-1.5 rounded-xl bg-white student-dark:bg-slate-800 border border-[#E5E7EB] student-dark:border-slate-600 text-[11px] font-bold text-[#111827] student-dark:text-slate-200 inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5 text-sky-500" />
                        Dekontu Görüntüle
                      </button>
                    )}

                    {isPending && !hasReceipt && onUploadReceiptForOrder && (
                      <label className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-700 student-dark:text-sky-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Dekont Ekle
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleAttachReceiptToExisting(order.id, f);
                          }}
                          className="hidden"
                        />
                      </label>
                    )}

                    {isPending && onCancelTopUpOrder && (
                      <button
                        type="button"
                        disabled={orderBusyId === order.id}
                        onClick={() => void handleCancelOrder(order.id)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/35 text-rose-600 student-dark:text-rose-300 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Talebi İptal Et
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Receipt Preview Modal (avoids window.open / popup issues) */}
      {receiptPreviewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white student-dark:bg-[#0F172A] border border-[#E5E7EB] student-dark:border-slate-700 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E5E7EB] student-dark:border-slate-700 flex items-center justify-between gap-3">
              <div className="font-bold text-sm text-[#111827] student-dark:text-white truncate">
                {receiptPreviewModal.title}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={receiptPreviewModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-sky-500/15 text-sky-600 student-dark:text-sky-300 text-xs font-bold"
                >
                  Yeni Sekmede Aç
                </a>
                <button
                  type="button"
                  onClick={() => setReceiptPreviewModal(null)}
                  className="p-1.5 rounded-xl bg-slate-100 student-dark:bg-slate-800 text-slate-600 student-dark:text-slate-300"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#F9FAFB] student-dark:bg-slate-950 flex items-center justify-center max-h-[70vh] overflow-auto">
              {receiptPreviewModal.mime === 'application/pdf' ? (
                <iframe
                  src={receiptPreviewModal.url}
                  title={receiptPreviewModal.title}
                  className="w-full h-[60vh] rounded-xl border border-slate-700/40 bg-white"
                />
              ) : (
                <img
                  src={receiptPreviewModal.url}
                  alt={receiptPreviewModal.title}
                  className="max-h-[60vh] w-auto rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
