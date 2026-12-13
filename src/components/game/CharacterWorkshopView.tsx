import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Compass,
  Crown,
  Eye,
  Footprints,
  Frame,
  Gem,
  Info,
  Lock,
  Maximize2,
  Minimize2,
  Package,
  Palette,
  Pin,
  PinOff,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Shield,
  Shirt,
  ShoppingBag,
  Smile,
  Sparkles,
  Swords,
  Tag,
  User,
  Wand2,
  Wind,
  X,
} from 'lucide-react';
import type {
  CharacterAnimationState,
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  CharacterGenderAppearance,
  CharacterSlotType,
  ExamResult,
  GameWorldConfig,
  LeaderboardVisibilityMode,
  StudentProfile,
  StudyLog,
  XpTransaction,
} from '../../types';
import { computeAcademicLevel, normalizeGameWorldConfig } from '../../config/leagueAndXpConfig';
import { supabase } from '../../lib/supabase';
import {
  CHARACTER_EVOLUTION_TIERS,
  CHARACTER_RARITY_META,
  CHARACTER_SLOT_LABELS,
  EYE_COLOR_SWATCHES,
  FACE_SHAPE_OPTIONS,
  HAIR_COLOR_SWATCHES,
  HERO_STARTER_PRESETS,
  SKIN_TONE_SWATCHES,
  computeCharacterEvolutionRank,
  computeVerifiedGearProgress,
  createDefaultCharacterAppearance,
  evaluateCosmeticCollectionSets,
  evaluateItemMilestoneProgress,
  extractOwnedCharacterItemIds,
  mergeCharacterCatalog,
  normalizeCharacterAppearance,
  resolveHeroDisplayName,
  validateHeroName,
  type CosmeticCollectionSetProgress,
  type HeroStarterPreset,
} from '../../config/fantasyAcademyCatalog';
import {
  MATERIAL_FINISH_LABELS,
  analyzeAcademicIncomeRates,
  estimateItemEarnDays,
  isCatalogItemCurrentlyAvailable,
} from '../../config/xpEconomyPricing';
import type { ActiveTab } from '../Sidebar';
import {
  AcademyCharacter3DStage,
  type CharacterStageFocusMode,
  type CharacterStageThemeId,
} from './AcademyCharacter3DStage';
import { CosmeticItemThumbnail } from './CosmeticItemThumbnail';

interface CharacterWorkshopViewProps {
  mode: 'overview' | 'workshop';
  student: StudentProfile;
  appearance: CharacterAppearanceConfig;
  xpTransactions: XpTransaction[];
  studyLogs?: StudyLog[];
  exams?: ExamResult[];
  gameWorldConfig?: GameWorldConfig;
  onSaveAppearance: (next: CharacterAppearanceConfig) => void;
  onPurchaseItem: (item: CharacterCatalogItem) => Promise<{ ok: boolean; message: string }>;
  onUpdateStudent?: (updated: Partial<StudentProfile>) => void;
  onNavigate: (tab: ActiveTab) => void;
  onTalkToHero?: () => void;
}

type StoreCatalogFilterKey =
  | 'ALL'
  | 'OWNED'
  | 'AFFORDABLE'
  | 'free'
  | 'nadir'
  | 'epik'
  | 'efsanevi'
  | 'mitik'
  | 'sezon_ozel';

const STORE_FILTER_CHIPS: Array<{ id: StoreCatalogFilterKey; label: string }> = [
  { id: 'ALL', label: 'Tümü' },
  { id: 'OWNED', label: 'Bende Var' },
  { id: 'AFFORDABLE', label: 'Alınabilir' },
  { id: 'free', label: 'Ücretsiz' },
  { id: 'nadir', label: 'Nadir' },
  { id: 'epik', label: 'Destansı' },
  { id: 'efsanevi', label: 'Efsanevi' },
  { id: 'mitik', label: 'Mitik' },
  { id: 'sezon_ozel', label: 'Sezon' },
];

type WardrobeCategoryKey = 'appearance' | 'arsenal' | CharacterSlotType | 'collection';

const SLOT_CATEGORY_ORDER: CharacterSlotType[] = [
  'hair',
  'face',
  'outfit',
  'cape',
  'armor',
  'accessory',
  'shoes',
  'companion',
  'frame',
  'title',
];

const ALL_EQUIPPABLE_SLOTS: CharacterSlotType[] = [
  ...SLOT_CATEGORY_ORDER,
  'weapon',
  'shield',
];

function getSlotIcon(slot: CharacterSlotType) {
  switch (slot) {
    case 'hair':
      return Scissors;
    case 'face':
      return Smile;
    case 'outfit':
      return Shirt;
    case 'cape':
      return Wind;
    case 'armor':
      return Shield;
    case 'weapon':
      return Swords;
    case 'shield':
      return Shield;
    case 'accessory':
      return Gem;
    case 'shoes':
      return Footprints;
    case 'companion':
      return Sparkles;
    case 'frame':
      return Frame;
    case 'title':
      return Tag;
  }
}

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

export const CharacterWorkshopView: React.FC<CharacterWorkshopViewProps> = ({
  mode,
  student,
  appearance,
  xpTransactions,
  studyLogs,
  exams,
  gameWorldConfig,
  onSaveAppearance,
  onPurchaseItem,
  onUpdateStudent,
  onNavigate,
  onTalkToHero,
}) => {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const [liveEquipmentOverlay, setLiveEquipmentOverlay] = useState<{
    items?: CharacterCatalogItem[];
    deletedEquipmentIds?: string[];
    manualEquipmentGrants?: Record<string, string[]>;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch('/api/equipment/catalog', { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data && data.ok) {
          setLiveEquipmentOverlay({
            items: Array.isArray(data.items) ? data.items : undefined,
            deletedEquipmentIds: Array.isArray(data.deletedEquipmentIds)
              ? data.deletedEquipmentIds
              : undefined,
            manualEquipmentGrants:
              data.manualEquipmentGrants && typeof data.manualEquipmentGrants === 'object'
                ? data.manualEquipmentGrants
                : undefined,
          });
        }
      } catch {
        // graceful fallback to gameWorldConfig
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveDeletedIds = useMemo(
    () =>
      Array.from(
        new Set([
          ...(gw.deletedEquipmentIds || []),
          ...(liveEquipmentOverlay?.deletedEquipmentIds || []),
        ])
      ),
    [gw.deletedEquipmentIds, liveEquipmentOverlay?.deletedEquipmentIds]
  );

  const catalog = useMemo(() => {
    const baseMerged = mergeCharacterCatalog(gw.characterCatalog, effectiveDeletedIds);
    if (!liveEquipmentOverlay?.items || liveEquipmentOverlay.items.length === 0) {
      return baseMerged;
    }
    return mergeCharacterCatalog(
      [...baseMerged, ...liveEquipmentOverlay.items],
      effectiveDeletedIds
    );
  }, [gw.characterCatalog, liveEquipmentOverlay?.items, effectiveDeletedIds]);

  const manualGrantedIds = useMemo(() => {
    const merged = new Set<string>([
      ...(gw.manualEquipmentGrants?.[student.id] || []),
      ...(liveEquipmentOverlay?.manualEquipmentGrants?.[student.id] || []),
    ]);
    return Array.from(merged);
  }, [gw.manualEquipmentGrants, liveEquipmentOverlay?.manualEquipmentGrants, student.id]);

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

  const collectionSets = useMemo(
    () => evaluateCosmeticCollectionSets({ catalog, ownedIds }),
    [catalog, ownedIds]
  );

  const normalizedSaved = useMemo(
    () => normalizeCharacterAppearance(appearance),
    [appearance]
  );

  const [draft, setDraft] = useState<CharacterAppearanceConfig>(normalizedSaved);
  const [heroNameInput, setHeroNameInput] = useState<string>(normalizedSaved.heroName || '');
  const [heroNameError, setHeroNameError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<WardrobeCategoryKey>(
    mode === 'workshop' ? 'hair' : 'outfit'
  );
  const [slotFilter, setSlotFilter] = useState<StoreCatalogFilterKey>('ALL');
  const [slotSearch, setSlotSearch] = useState('');

  // Preview state: non-arsenal preview item + independent dual-preview for sword & shield
  const [previewItem, setPreviewItem] = useState<CharacterCatalogItem | null>(null);
  const [previewWeaponId, setPreviewWeaponId] = useState<string | null>(null);
  const [previewShieldId, setPreviewShieldId] = useState<string | null>(null);
  const [activePresetPreview, setActivePresetPreview] = useState<HeroStarterPreset | null>(null);
  const [detailSheetItem, setDetailSheetItem] = useState<CharacterCatalogItem | null>(null);
  const [confirmPurchaseItem, setConfirmPurchaseItem] = useState<CharacterCatalogItem | null>(null);

  const [stageAnim, setStageAnim] = useState<CharacterAnimationState>('idle');
  const [stageFocus, setStageFocus] = useState<CharacterStageFocusMode>('full');
  const [stageTheme, setStageTheme] = useState<CharacterStageThemeId>('akademi');
  const [mobileStageExpanded, setMobileStageExpanded] = useState<boolean>(false);
  const [mobileStagePinned, setMobileStagePinned] = useState<boolean>(false);
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setDraft(normalizedSaved);
    setHeroNameInput(normalizedSaved.heroName || '');
    setHeroNameError(null);
  }, [normalizedSaved]);

  const previewWeaponItem = useMemo(
    () => (previewWeaponId ? catalog.find((c) => c.id === previewWeaponId) || null : null),
    [catalog, previewWeaponId]
  );

  const previewShieldItem = useMemo(
    () => (previewShieldId ? catalog.find((c) => c.id === previewShieldId) || null : null),
    [catalog, previewShieldId]
  );

  const effectiveStageAppearance = useMemo(() => {
    let base = { ...draft };
    if (activePresetPreview) {
      base = { ...base, ...activePresetPreview.patch };
    }
    if (previewItem && previewItem.slot !== 'weapon' && previewItem.slot !== 'shield') {
      const key = getSlotAppearanceKey(previewItem.slot);
      base = { ...base, [key]: previewItem.id };
    }
    if (previewWeaponId) {
      base = { ...base, weaponId: previewWeaponId, equippedWeaponId: previewWeaponId };
    }
    if (previewShieldId) {
      base = { ...base, shieldId: previewShieldId, equippedShieldId: previewShieldId };
    }
    return base;
  }, [draft, previewItem, previewWeaponId, previewShieldId, activePresetPreview]);

  const heroDisplayName = useMemo(
    () => resolveHeroDisplayName(effectiveStageAppearance, student.full_name),
    [effectiveStageAppearance, student.full_name]
  );

  const equippedTitleItem = catalog.find((i) => i.id === effectiveStageAppearance.titleId);
  const hasUnsavedChanges =
    JSON.stringify(draft) !== JSON.stringify(normalizedSaved) || Boolean(heroNameError);

  const isSlotCategory =
    activeCategory !== 'appearance' &&
    activeCategory !== 'arsenal' &&
    activeCategory !== 'collection';

  const slotItems = useMemo(() => {
    if (!isSlotCategory) return [];
    const slot = activeCategory as CharacterSlotType;
    const q = slotSearch.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (!(isCatalogItemCurrentlyAvailable(item) || ownedIds.has(item.id))) return false;
        if (item.slot !== slot) return false;
        if (!(item.genderTarget === 'all' || item.genderTarget === draft.genderAppearance)) return false;
        const isOwned = ownedIds.has(item.id);
        if (slotFilter === 'OWNED' && !isOwned) return false;
        if (
          slotFilter === 'AFFORDABLE' &&
          (isOwned || item.unlockType !== 'purchase' || student.xp < item.priceXp)
        ) {
          return false;
        }
        if (slotFilter === 'free' && item.unlockType !== 'free') return false;
        if (
          (slotFilter === 'nadir' ||
            slotFilter === 'epik' ||
            slotFilter === 'efsanevi' ||
            slotFilter === 'mitik' ||
            slotFilter === 'sezon_ozel') &&
          item.rarity !== slotFilter
        ) {
          return false;
        }
        if (q && !item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aOwned = ownedIds.has(a.id) ? 0 : 1;
        const bOwned = ownedIds.has(b.id) ? 0 : 1;
        if (aOwned !== bOwned) return aOwned - bOwned;
        return a.priceXp - b.priceXp;
      });
  }, [isSlotCategory, activeCategory, catalog, draft.genderAppearance, ownedIds, slotFilter, slotSearch, student.xp]);

  const ownedCollectionItems = useMemo(
    () =>
      catalog.filter(
        (item) =>
          ownedIds.has(item.id) &&
          (item.genderTarget === 'all' || item.genderTarget === draft.genderAppearance)
      ),
    [catalog, ownedIds, draft.genderAppearance]
  );

  const triggerTemporaryAnim = (anim: CharacterAnimationState, durationMs = 1900) => {
    setStageAnim(anim);
    setTimeout(() => {
      setStageAnim((cur) => (cur === anim ? 'idle' : cur));
    }, durationMs);
  };

  const handleSelectCategory = (next: WardrobeCategoryKey) => {
    setActiveCategory(next);
    if (next === 'hair' || next === 'face' || next === 'accessory') {
      setStageFocus('portrait');
    } else if (next !== 'appearance' && next !== 'collection') {
      setStageFocus('full');
    }
  };

  const handleGenderChange = (nextGender: CharacterGenderAppearance) => {
    setPreviewItem(null);
    setActivePresetPreview(null);
    setDraft((prev) => {
      if (prev.genderAppearance === nextGender) return prev;
      const fallbackHair = nextGender === 'kiz' ? 'hair-girl-waves' : 'hair-boy-academy';
      const currentHair = catalog.find((c) => c.id === prev.hairId);
      const keepHair =
        currentHair && (currentHair.genderTarget === 'all' || currentHair.genderTarget === nextGender);
      return {
        ...prev,
        genderAppearance: nextGender,
        hairId: keepHair ? prev.hairId : fallbackHair,
      };
    });
    triggerTemporaryAnim('equip', 1500);
  };

  const handleHeroNameChange = (value: string) => {
    setHeroNameInput(value);
    const check = validateHeroName(value);
    if (check.valid) {
      setHeroNameError(null);
      setDraft((prev) => ({ ...prev, heroName: check.normalized }));
    } else {
      setHeroNameError(check.error || 'Geçersiz kahraman ismi.');
    }
  };

  const handleEquipOwnedItem = (item: CharacterCatalogItem) => {
    if (!ownedIds.has(item.id)) return;
    setActivePresetPreview(null);
    if (item.slot === 'weapon') {
      // Independent Right-Hand slot: NEVER clears equipped or previewed shield
      setPreviewWeaponId(null);
      setDraft((prev) => ({
        ...prev,
        weaponId: item.id,
        equippedWeaponId: item.id,
      }));
    } else if (item.slot === 'shield') {
      // Independent Left-Arm slot: NEVER clears equipped or previewed weapon
      setPreviewShieldId(null);
      setDraft((prev) => ({
        ...prev,
        shieldId: item.id,
        equippedShieldId: item.id,
      }));
    } else {
      setPreviewItem(null);
      const key = getSlotAppearanceKey(item.slot);
      setDraft((prev) => ({
        ...prev,
        [key]: item.id,
      }));
    }
    triggerTemporaryAnim('equip', 1800);
  };

  const handlePreviewUnownedItem = (item: CharacterCatalogItem) => {
    if (ownedIds.has(item.id)) {
      handleEquipOwnedItem(item);
      return;
    }
    setActivePresetPreview(null);
    if (item.slot === 'weapon') {
      setPreviewWeaponId((prev) => (prev === item.id ? null : item.id));
      setStageFocus('full');
    } else if (item.slot === 'shield') {
      setPreviewShieldId((prev) => (prev === item.id ? null : item.id));
      setStageFocus('full');
    } else {
      setPreviewItem((prev) => (prev?.id === item.id ? null : item));
      if (item.slot === 'hair' || item.slot === 'face' || item.slot === 'accessory') {
        setStageFocus('portrait');
      } else {
        setStageFocus('full');
      }
    }
    triggerTemporaryAnim('equip', 1600);
  };

  const handleTryStarterPreset = (preset: HeroStarterPreset) => {
    setPreviewItem(null);
    const patchEntries = Object.entries(preset.patch) as Array<[keyof CharacterAppearanceConfig, string]>;
    const allOwned = patchEntries.every(([, val]) => !val || ownedIds.has(val));
    if (allOwned) {
      setActivePresetPreview(null);
      setDraft((prev) => ({ ...prev, ...preset.patch }));
      triggerTemporaryAnim('victory', 1900);
      setFeedback({ type: 'success', text: `${preset.title} konsepti kuşandırıldı.` });
      setTimeout(() => setFeedback(null), 3500);
    } else {
      setActivePresetPreview((cur) => (cur?.id === preset.id ? null : preset));
      setStageFocus('full');
      triggerTemporaryAnim('greeting', 2100);
    }
  };

  const handleEquipOwnedPartsFromPreset = (preset: HeroStarterPreset) => {
    const ownedPatch: Partial<CharacterAppearanceConfig> = {};
    (Object.entries(preset.patch) as Array<[keyof CharacterAppearanceConfig, string]>).forEach(
      ([key, val]) => {
        if (val && ownedIds.has(val)) {
          (ownedPatch as Record<string, string>)[key] = val;
        }
      }
    );
    setActivePresetPreview(null);
    setDraft((prev) => ({ ...prev, ...ownedPatch }));
    triggerTemporaryAnim('equip', 1800);
  };

  const handleEquipOwnedSetPieces = (setItem: CosmeticCollectionSetProgress) => {
    const ownedPatch: Partial<CharacterAppearanceConfig> = {};
    for (const piece of setItem.pieces) {
      if (ownedIds.has(piece.id)) {
        const key = getSlotAppearanceKey(piece.slot);
        (ownedPatch as Record<string, string>)[key] = piece.id;
      }
    }
    if (Object.keys(ownedPatch).length === 0) return;
    setPreviewItem(null);
    setActivePresetPreview(null);
    setDraft((prev) => ({ ...prev, ...ownedPatch }));
    setStageFocus('full');
    triggerTemporaryAnim(setItem.completed ? 'victory' : 'equip', 1900);
    setFeedback({
      type: 'success',
      text: `${setItem.name} içindeki sahip olduğun ${Object.keys(ownedPatch).length} parça karakterine kuşandırıldı.`,
    });
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleRequestBuy = (item: CharacterCatalogItem) => {
    if (purchasingId || ownedIds.has(item.id)) return;
    setConfirmPurchaseItem(item);
  };

  const handleConfirmPurchase = async (item: CharacterCatalogItem) => {
    if (purchasingId || ownedIds.has(item.id)) return;
    setPurchasingId(item.id);
    try {
      const res = await onPurchaseItem(item);
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) {
        setConfirmPurchaseItem(null);
        setPreviewItem(null);
        setDetailSheetItem(null);
        const key = getSlotAppearanceKey(item.slot);
        const updated = { ...draft, [key]: item.id };
        setDraft(updated);
        onSaveAppearance(updated);
        triggerTemporaryAnim('celebration', 2600);
      }
      setTimeout(() => setFeedback(null), 4500);
    } finally {
      setPurchasingId(null);
    }
  };

  const handleSave = () => {
    const nameCheck = validateHeroName(heroNameInput);
    if (!nameCheck.valid) {
      setHeroNameError(nameCheck.error || 'Geçersiz kahraman ismi.');
      setActiveCategory('appearance');
      setFeedback({
        type: 'error',
        text: nameCheck.error || 'Lütfen geçerli bir kahraman ismi gir.',
      });
      return;
    }

    const sanitized: CharacterAppearanceConfig = {
      ...draft,
      heroName: nameCheck.normalized,
    };

    const defaults = createDefaultCharacterAppearance(sanitized.genderAppearance);
    for (const slot of ALL_EQUIPPABLE_SLOTS) {
      const key = getSlotAppearanceKey(slot);
      const chosenId = String(sanitized[key] || '');
      if (!ownedIds.has(chosenId)) {
        (sanitized as unknown as Record<string, string | undefined>)[key] = String(
          defaults[key] || ''
        );
      }
    }

    setPreviewItem(null);
    setPreviewWeaponId(null);
    setPreviewShieldId(null);
    setActivePresetPreview(null);
    setHeroNameError(null);
    setHeroNameInput(sanitized.heroName || '');
    sanitized.equippedWeaponId = sanitized.weaponId;
    sanitized.equippedShieldId = sanitized.shieldId;
    setDraft(sanitized);
    onSaveAppearance(sanitized);
    triggerTemporaryAnim('victory', 1800);
    setFeedback({
      type: 'success',
      text: 'Kahraman kimliğin ve görünümün kaydedildi, tüm Akademi Dünyasında güncellendi.',
    });
    setTimeout(() => setFeedback(null), 4000);
  };

  const renderWardrobeCard = (item: CharacterCatalogItem) => {
    const isOwned = ownedIds.has(item.id);
    const key = getSlotAppearanceKey(item.slot);
    const isEquipped = draft[key] === item.id;
    const isPreviewed =
      previewItem?.id === item.id ||
      (activePresetPreview &&
        (activePresetPreview.patch as Record<string, string | undefined>)[key] === item.id);
    const rarity = CHARACTER_RARITY_META[item.rarity];
    const canAfford = student.xp >= item.priceXp;

    return (
      <div
        key={item.id}
        onClick={() => (isOwned ? handleEquipOwnedItem(item) : handlePreviewUnownedItem(item))}
        className={`group cursor-pointer rounded-2xl border p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition ${
          isPreviewed
            ? 'bg-amber-500/12 border-amber-500 shadow-sm'
            : isEquipped
            ? 'bg-sky-500/12 border-sky-500 shadow-sm'
            : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/80 hover:border-sky-400/70'
        }`}
      >
        <div className="space-y-2">
          {/* Top visual showcase */}
          <div className="relative flex items-center justify-center rounded-xl bg-slate-950/90 py-2.5 px-2 border border-slate-800/80">
            <CosmeticItemThumbnail item={item} size="lg" />
            <button
              type="button"
              aria-label={`${item.name} detayları`}
              onClick={(e) => {
                e.stopPropagation();
                setDetailSheetItem(item);
              }}
              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 inline-flex items-center justify-center"
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5 min-w-0">
            <h4 className="text-xs sm:text-sm font-extrabold text-[#111827] student-dark:text-white leading-tight truncate">
              {item.name}
            </h4>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280] student-dark:text-slate-400 truncate">
              <span
                className="inline-block w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: item.accentColor }}
              />
              <span className="truncate">{rarity.label}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate tabular-nums">
                {isOwned
                  ? isEquipped
                    ? 'Üzerinde'
                    : 'Sende Var'
                  : item.unlockType === 'milestone'
                  ? evaluateItemMilestoneProgress(item, {
                      academicLevel: levelInfo.level,
                      totalSolvedQuestions: gearProgress.totalSolvedQuestions,
                      completedExamsCount: gearProgress.completedExamsCount,
                    }).progressText
                  : `${item.priceXp} XP`}
              </span>
            </div>
          </div>
        </div>

        {/* Single-line clean actions */}
        <div
          className="flex items-center gap-1.5 pt-1.5 border-t border-[#E5E7EB] student-dark:border-slate-700/60"
          onClick={(e) => e.stopPropagation()}
        >
          {isOwned ? (
            <button
              type="button"
              onClick={() => handleEquipOwnedItem(item)}
              className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition ${
                isEquipped
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950 hover:opacity-90'
              }`}
            >
              {isEquipped ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" /> Giyili
                </>
              ) : (
                'Kuşan'
              )}
            </button>
          ) : item.unlockType === 'milestone' ? (
            <>
              <button
                type="button"
                onClick={() => handlePreviewUnownedItem(item)}
                className={`flex-1 min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 border whitespace-nowrap transition ${
                  isPreviewed
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-slate-100 border-[#D1D5DB] student-dark:border-slate-600'
                }`}
              >
                <Eye className="w-3 h-3 shrink-0" /> Dene
              </button>
              <span
                title={`Seviye ${item.minLevel || 1} gerektirir`}
                className="min-h-[36px] px-2.5 rounded-xl bg-slate-200 student-dark:bg-slate-800 text-[#4B5563] student-dark:text-slate-300 inline-flex items-center justify-center shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
              </span>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handlePreviewUnownedItem(item)}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 border whitespace-nowrap transition ${
                  isPreviewed
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-slate-100 border-[#D1D5DB] student-dark:border-slate-600'
                }`}
              >
                <Eye className="w-3 h-3 shrink-0" /> Dene
              </button>
              <button
                type="button"
                disabled={!canAfford || purchasingId === item.id}
                onClick={() => handleRequestBuy(item)}
                className={`flex-1 min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center whitespace-nowrap tabular-nums transition ${
                  canAfford
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-200 student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                {purchasingId === item.id ? '...' : canAfford ? `Al · ${item.priceXp}` : `${item.priceXp} XP`}
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  const activeSlotObj = isSlotCategory ? (activeCategory as CharacterSlotType) : null;
  const activeEquippedInSlot = activeSlotObj
    ? catalog.find((c) => c.id === effectiveStageAppearance[getSlotAppearanceKey(activeSlotObj)])
    : null;

  return (
    <div className="w-full max-w-full overflow-x-hidden flex flex-col gap-3">
      {feedback && (
        <div
          role="status"
          className={`shrink-0 rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-600/40 text-emerald-900 student-dark:text-emerald-200'
              : 'bg-rose-500/15 border-rose-600/40 text-rose-900 student-dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold underline shrink-0"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Compact Top Studio Header */}
      <div className="shrink-0 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/80 bg-white student-dark:bg-[#131B2E] px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 truncate">
            <span className="font-bold text-sky-700 student-dark:text-sky-300">Kahraman Gardırobu</span>
            <span aria-hidden="true">·</span>
            <span>Sv. {levelInfo.level}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{evolution.current.title}</span>
          </div>
          <h2 className="text-base sm:text-lg font-black text-[#111827] student-dark:text-white truncate mt-0.5">
            {heroDisplayName}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-extrabold text-amber-900 student-dark:text-amber-300 tabular-nums whitespace-nowrap">
            {student.xp} XP
          </div>
          <button
            type="button"
            onClick={() => onNavigate('odul-magazasi')}
            className="hidden sm:inline-flex min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 student-dark:hover:bg-slate-700 border border-[#D1D5DB] student-dark:border-slate-600 text-xs font-bold text-[#111827] student-dark:text-slate-200 items-center gap-1.5 whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> Mağaza
          </button>
          <button
            type="button"
            onClick={() => {
              setPreviewItem(null);
              setActivePresetPreview(null);
              const reset = createDefaultCharacterAppearance(draft.genderAppearance);
              setDraft({ ...reset, heroName: draft.heroName || '' });
            }}
            className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 student-dark:hover:bg-slate-700 border border-[#D1D5DB] student-dark:border-slate-600 text-xs font-bold text-[#111827] student-dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sıfırla</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className={`min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-xl font-extrabold text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition ${
              hasUnsavedChanges
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md'
                : 'bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950'
            }`}
          >
            <Save className="w-4 h-4" />
            {hasUnsavedChanges ? 'Kaydet' : 'Güncel'}
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3-PANEL GAME WARDROBE (Desktop lg+) / COMPACT TOP PREVIEW + SHELF (Mobile) */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-[192px_minmax(260px,0.88fr)_minmax(290px,1.12fr)] xl:grid-cols-[224px_minmax(310px,0.88fr)_minmax(380px,1.12fr)] gap-3 items-stretch lg:h-[calc(100dvh-168px)] lg:min-h-[460px] lg:max-h-[760px]">
        {/* PANEL 1 (Desktop Left): Clean Category Sidebar */}
        <aside className="hidden lg:flex flex-col gap-1.5 rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/80 bg-white student-dark:bg-[#131B2E] p-2.5 h-full min-h-0 min-w-0 overflow-y-auto overscroll-contain">
          <div className="px-2 py-1 text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400">
            Gardırop Bölümleri
          </div>

          <button
            type="button"
            onClick={() => handleSelectCategory('appearance')}
            className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2.5 transition ${
              activeCategory === 'appearance'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-[#1F2937] student-dark:text-slate-200 hover:bg-slate-100 student-dark:hover:bg-slate-800/70'
            }`}
          >
            <Palette className="w-4 h-4 shrink-0" />
            <span className="truncate">Görünüm &amp; İsim</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectCategory('arsenal')}
            className={`w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 transition ${
              activeCategory === 'arsenal'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-[#1F2937] student-dark:text-slate-200 hover:bg-slate-100 student-dark:hover:bg-slate-800/70'
            }`}
          >
            <Swords className="w-4 h-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold leading-tight truncate">Kılıç &amp; Kalkan</div>
              <div
                className={`text-[10px] truncate ${
                  activeCategory === 'arsenal'
                    ? 'text-slate-900/80 font-semibold'
                    : 'text-[#6B7280] student-dark:text-slate-400'
                }`}
              >
                {(() => {
                  const wItem = catalog.find((c) => c.id === effectiveStageAppearance.weaponId);
                  const sItem = catalog.find((c) => c.id === effectiveStageAppearance.shieldId);
                  const hasW = Boolean(wItem && wItem.visualVariant !== 'none');
                  const hasS = Boolean(sItem && sItem.visualVariant !== 'none');
                  if (hasW && hasS) return `${wItem!.name} + ${sItem!.name}`;
                  if (hasW) return wItem!.name;
                  if (hasS) return sItem!.name;
                  return 'Soru & Deneme Ödülü';
                })()}
              </div>
            </div>
          </button>

          <div className="my-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60" />

          {SLOT_CATEGORY_ORDER.map((slot) => {
            const Icon = getSlotIcon(slot);
            const active = activeCategory === slot;
            const eqId = effectiveStageAppearance[getSlotAppearanceKey(slot)] as string;
            const eqItem = catalog.find((c) => c.id === eqId);
            return (
              <button
                key={slot}
                type="button"
                onClick={() => handleSelectCategory(slot)}
                className={`w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 transition ${
                  active
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-[#1F2937] student-dark:text-slate-200 hover:bg-slate-100 student-dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold leading-tight truncate">
                    {CHARACTER_SLOT_LABELS[slot]}
                  </div>
                  <div
                    className={`text-[10px] truncate ${
                      active ? 'text-slate-900/80 font-semibold' : 'text-[#6B7280] student-dark:text-slate-400'
                    }`}
                  >
                    {eqItem?.name || 'Varsayılan'}
                  </div>
                </div>
              </button>
            );
          })}

          <div className="my-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60" />

          <button
            type="button"
            onClick={() => handleSelectCategory('collection')}
            className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2.5 transition ${
              activeCategory === 'collection'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-[#1F2937] student-dark:text-slate-200 hover:bg-slate-100 student-dark:hover:bg-slate-800/70'
            }`}
          >
            <Crown className="w-4 h-4 shrink-0" />
            <span className="truncate">Koleksiyon Setleri</span>
          </button>
        </aside>

        {/* PANEL 2 (Center Stationary 3D Character Stage) */}
        <div
          className={`${
            mobileStagePinned && !mobileStageExpanded ? 'sticky top-[54px] z-20 lg:static' : ''
          } min-w-0 lg:h-full lg:min-h-0 rounded-3xl border border-slate-700/80 bg-[#0B1224] p-2.5 sm:p-3 flex flex-col gap-2 shadow-lg lg:shadow-none overflow-hidden`}
        >
          <AcademyCharacter3DStage
            appearance={effectiveStageAppearance}
            catalog={catalog}
            evolutionRank={evolution.current}
            academicLevel={levelInfo.level}
            equippedTitle={equippedTitleItem?.name || 'Akademi Yolcusu'}
            heroDisplayName={heroDisplayName}
            animationState={stageAnim}
            focusMode={stageFocus}
            stageTheme={stageTheme}
            onAnimationStateChange={setStageAnim}
            onFocusModeChange={setStageFocus}
            onStageThemeChange={setStageTheme}
            onTalkToHero={onTalkToHero}
            animationIntensity={gw.themeAndMotion.animationIntensity}
            showAnimationBar
            showControlsOverlay
            heightClass={
              mobileStageExpanded
                ? 'h-[360px] sm:h-[420px] lg:h-auto lg:flex-1 lg:min-h-[300px]'
                : 'h-[280px] sm:h-[330px] lg:h-auto lg:flex-1 lg:min-h-[300px]'
            }
          />

          {/* Mobile compact stage controls */}
          <div className="flex lg:hidden items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => setMobileStagePinned((v) => !v)}
              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
            >
              {mobileStagePinned ? (
                <>
                  <PinOff className="w-3 h-3" /> Sabitlemeyi Kaldır
                </>
              ) : (
                <>
                  <Pin className="w-3 h-3" /> Üstte Sabitle
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileStageExpanded((v) => !v)}
              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
            >
              {mobileStageExpanded ? (
                <>
                  <Minimize2 className="w-3 h-3" /> Küçült
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" /> Büyüt
                </>
              )}
            </button>
          </div>

          {/* Live Try-On Banner (Supports Independent Dual Sword + Shield Preview) */}
          {(previewItem || previewWeaponItem || previewShieldItem || activePresetPreview) && (
            <div className="rounded-2xl border border-amber-400/60 bg-amber-500/15 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="font-extrabold text-amber-300 flex items-center gap-1 truncate">
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  Önizleme:{' '}
                  {[
                    previewWeaponItem?.name,
                    previewShieldItem?.name,
                    previewItem?.name,
                    activePresetPreview ? `${activePresetPreview.title} Konsepti` : null,
                  ]
                    .filter(Boolean)
                    .join(' + ')}
                </div>
                <div className="text-[11px] text-slate-200 truncate">
                  {previewWeaponItem && previewShieldItem
                    ? 'Sağ el kılıcı ve sol kol kalkanını aynı anda 3D sahnede deniyorsun.'
                    : previewWeaponItem || previewShieldItem
                    ? 'Kılıç ve kalkanı bağımsız olarak birlikte 3D sahnede deneyebilirsin.'
                    : previewItem
                    ? 'Satın almadan önce karakterinin üzerinde canlı deniyorsun.'
                    : 'Konsept parçalarını sahnede test ediyorsun.'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {previewWeaponItem && previewShieldItem && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPreviewWeaponId(null)}
                      className="px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-600 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1"
                    >
                      <X className="w-3 h-3" /> Kılıç
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewShieldId(null)}
                      className="px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-600 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1"
                    >
                      <X className="w-3 h-3" /> Kalkan
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPreviewItem(null);
                    setPreviewWeaponId(null);
                    setPreviewShieldId(null);
                    setActivePresetPreview(null);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-600 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Kapat
                </button>
                {previewItem && previewItem.unlockType === 'purchase' && (
                  <button
                    type="button"
                    disabled={student.xp < previewItem.priceXp || purchasingId === previewItem.id}
                    onClick={() => handleRequestBuy(previewItem)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold ${
                      student.xp >= previewItem.priceXp
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        : 'bg-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {student.xp >= previewItem.priceXp
                      ? `Al (${previewItem.priceXp} XP)`
                      : `${previewItem.priceXp} XP`}
                  </button>
                )}
                {activePresetPreview && (
                  <button
                    type="button"
                    onClick={() => handleEquipOwnedPartsFromPreset(activePresetPreview)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-extrabold"
                  >
                    Açık Olanları Kuşan
                  </button>
                )}
              </div>
            </div>
          )}

        </div>

        {/* MOBILE Horizontal Category Bar (< lg) */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-0.5 px-0.5">
          <button
            type="button"
            onClick={() => handleSelectCategory('appearance')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition ${
              activeCategory === 'appearance'
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-white student-dark:bg-[#131B2E] text-[#1F2937] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700'
            }`}
          >
            <Palette className="w-3.5 h-3.5" /> Görünüm
          </button>
          <button
            type="button"
            onClick={() => handleSelectCategory('arsenal')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition ${
              activeCategory === 'arsenal'
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-white student-dark:bg-[#131B2E] text-[#1F2937] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700'
            }`}
          >
            <Swords className="w-3.5 h-3.5" /> Kılıç &amp; Kalkan
          </button>
          {SLOT_CATEGORY_ORDER.map((slot) => {
            const Icon = getSlotIcon(slot);
            const active = activeCategory === slot;
            return (
              <button
                key={`mob-${slot}`}
                type="button"
                onClick={() => handleSelectCategory(slot)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-white student-dark:bg-[#131B2E] text-[#1F2937] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {CHARACTER_SLOT_LABELS[slot]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleSelectCategory('collection')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition ${
              activeCategory === 'collection'
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-white student-dark:bg-[#131B2E] text-[#1F2937] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700'
            }`}
          >
            <Crown className="w-3.5 h-3.5" /> Setler
          </button>
        </div>

        {/* PANEL 3 (Desktop Right Independently Scrollable Shelf / Mobile Product Grid) */}
        <section className="rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700/80 bg-white student-dark:bg-[#131B2E] p-3.5 sm:p-4 space-y-4 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
          {/* VIEW A0: KILIÇ & KALKAN (MILESTONE-ONLY QUESTION SWORDS & MOCK-EXAM SHIELDS) */}
          {activeCategory === 'arsenal' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#E5E7EB] student-dark:border-slate-700/70">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-[#111827] student-dark:text-white flex items-center gap-1.5">
                    <Swords className="w-4 h-4 text-sky-600 student-dark:text-sky-400 shrink-0" />
                    Kılıç &amp; Kalkan
                  </h3>
                  <p className="text-[11px] font-medium text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                    XP ile satın alınamaz — yalnızca doğrulanmış soru ve deneme hedefleriyle açılır.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                  <span className="px-2.5 py-1 rounded-xl bg-sky-500/12 border border-sky-500/30 text-[11px] font-extrabold text-sky-800 student-dark:text-sky-200">
                    {gearProgress.totalSolvedQuestions.toLocaleString('tr-TR')} Soru
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-extrabold text-emerald-800 student-dark:text-emerald-200">
                    {gearProgress.completedExamsCount.toLocaleString('tr-TR')} Deneme
                  </span>
                </div>
              </div>

              {/* SECTION 1: QUESTION SWORDS */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#111827] student-dark:text-white">
                    <Swords className="w-3.5 h-3.5 text-amber-500" />
                    Soru Kılıçları (Sağ El)
                  </div>
                  {weaponNoneItem && draft.weaponId && draft.weaponId !== 'weapon-none' && (
                    <button
                      type="button"
                      onClick={() => handleEquipOwnedItem(weaponNoneItem)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 text-[11px] font-bold text-[#4B5563] student-dark:text-slate-300 transition"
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
                    const isOwned = ownedIds.has(item.id);
                    const isManuallyGranted = manualGrantedIds.includes(item.id) && !prog.unlocked;
                    const isEquipped = draft.weaponId === item.id;
                    const isPreviewed = previewWeaponId === item.id;
                    const rarity = CHARACTER_RARITY_META[item.rarity];
                    const subtitle = item.description.split('—')[0]?.trim() || item.description;

                    return (
                      <div
                        key={item.id}
                        onClick={() =>
                          isOwned ? handleEquipOwnedItem(item) : handlePreviewUnownedItem(item)
                        }
                        className={`cursor-pointer rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                          isPreviewed
                            ? 'bg-amber-500/12 border-amber-500 shadow-sm'
                            : isEquipped
                            ? 'bg-sky-500/12 border-sky-500 shadow-sm'
                            : isOwned
                            ? 'bg-emerald-500/5 border-emerald-500/40 hover:border-sky-400'
                            : 'bg-white student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/80 hover:border-sky-400/70'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <CosmeticItemThumbnail item={item} size="md" />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <h4 className="text-xs sm:text-sm font-extrabold text-[#111827] student-dark:text-white truncate">
                                {item.name}
                              </h4>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${rarity.badgeClass}`}
                              >
                                {rarity.label}
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 truncate">
                              {subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1 tabular-nums">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-[#4B5563] student-dark:text-slate-300">
                              {isManuallyGranted ? 'Yönetici Tarafından Açıldı' : prog.progressText}
                            </span>
                            <span
                              className={
                                prog.unlocked || isManuallyGranted
                                  ? 'text-emerald-600 student-dark:text-emerald-400'
                                  : 'text-sky-700 student-dark:text-sky-300'
                              }
                            >
                              {isManuallyGranted ? 'Açık' : `%${prog.percent}`}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                prog.unlocked ? 'bg-emerald-500' : 'bg-sky-500'
                              }`}
                              style={{ width: `${prog.percent}%` }}
                            />
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 pt-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isOwned ? (
                            <button
                              type="button"
                              onClick={() =>
                                isEquipped && weaponNoneItem
                                  ? handleEquipOwnedItem(weaponNoneItem)
                                  : handleEquipOwnedItem(item)
                              }
                              className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1 transition ${
                                isEquipped
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950 hover:opacity-90'
                              }`}
                            >
                              {isEquipped ? (
                                <>
                                  <Check className="w-3.5 h-3.5" /> Kuşanıldı
                                </>
                              ) : (
                                'Kuşan'
                              )}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePreviewUnownedItem(item)}
                                className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 border transition ${
                                  isPreviewed
                                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                                    : 'bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-slate-100 border-[#D1D5DB] student-dark:border-slate-600'
                                }`}
                              >
                                <Eye className="w-3 h-3" /> 3D Dene
                              </button>
                              <span
                                title={item.description}
                                className="min-h-[34px] px-2.5 rounded-xl bg-slate-100 student-dark:bg-slate-800/90 border border-[#E5E7EB] student-dark:border-slate-700 text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 inline-flex items-center gap-1 shrink-0"
                              >
                                <Lock className="w-3 h-3" /> Kilitli
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SECTION 2: MOCK-EXAM SHIELDS */}
              <div className="space-y-2.5 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/70">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#111827] student-dark:text-white">
                    <Shield className="w-3.5 h-3.5 text-emerald-500" />
                    Deneme Kalkanları (Sol Kol)
                  </div>
                  {shieldNoneItem && draft.shieldId && draft.shieldId !== 'shield-none' && (
                    <button
                      type="button"
                      onClick={() => handleEquipOwnedItem(shieldNoneItem)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 text-[11px] font-bold text-[#4B5563] student-dark:text-slate-300 transition"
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
                    const isOwned = ownedIds.has(item.id);
                    const isManuallyGranted = manualGrantedIds.includes(item.id) && !prog.unlocked;
                    const isEquipped = draft.shieldId === item.id;
                    const isPreviewed = previewShieldId === item.id;
                    const rarity = CHARACTER_RARITY_META[item.rarity];
                    const subtitle = item.description.split('—')[0]?.trim() || item.description;

                    return (
                      <div
                        key={item.id}
                        onClick={() =>
                          isOwned ? handleEquipOwnedItem(item) : handlePreviewUnownedItem(item)
                        }
                        className={`cursor-pointer rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                          isPreviewed
                            ? 'bg-amber-500/12 border-amber-500 shadow-sm'
                            : isEquipped
                            ? 'bg-sky-500/12 border-sky-500 shadow-sm'
                            : isOwned
                            ? 'bg-emerald-500/5 border-emerald-500/40 hover:border-sky-400'
                            : 'bg-white student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/80 hover:border-sky-400/70'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <CosmeticItemThumbnail item={item} size="md" />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <h4 className="text-xs sm:text-sm font-extrabold text-[#111827] student-dark:text-white truncate">
                                {item.name}
                              </h4>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${rarity.badgeClass}`}
                              >
                                {rarity.label}
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 truncate">
                              {subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1 tabular-nums">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-[#4B5563] student-dark:text-slate-300">
                              {isManuallyGranted ? 'Yönetici Tarafından Açıldı' : prog.progressText}
                            </span>
                            <span
                              className={
                                prog.unlocked || isManuallyGranted
                                  ? 'text-emerald-600 student-dark:text-emerald-400'
                                  : 'text-emerald-700 student-dark:text-emerald-300'
                              }
                            >
                              {isManuallyGranted ? 'Açık' : `%${prog.percent}`}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                prog.unlocked ? 'bg-emerald-500' : 'bg-teal-500'
                              }`}
                              style={{ width: `${prog.percent}%` }}
                            />
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 pt-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isOwned ? (
                            <button
                              type="button"
                              onClick={() =>
                                isEquipped && shieldNoneItem
                                  ? handleEquipOwnedItem(shieldNoneItem)
                                  : handleEquipOwnedItem(item)
                              }
                              className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1 transition ${
                                isEquipped
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950 hover:opacity-90'
                              }`}
                            >
                              {isEquipped ? (
                                <>
                                  <Check className="w-3.5 h-3.5" /> Kuşanıldı
                                </>
                              ) : (
                                'Kuşan'
                              )}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePreviewUnownedItem(item)}
                                className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 border transition ${
                                  isPreviewed
                                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                                    : 'bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-slate-100 border-[#D1D5DB] student-dark:border-slate-600'
                                }`}
                              >
                                <Eye className="w-3 h-3" /> 3D Dene
                              </button>
                              <span
                                title={item.description}
                                className="min-h-[34px] px-2.5 rounded-xl bg-slate-100 student-dark:bg-slate-800/90 border border-[#E5E7EB] student-dark:border-slate-700 text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 inline-flex items-center gap-1 shrink-0"
                              >
                                <Lock className="w-3 h-3" /> Kilitli
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* VIEW A: ACTIVE COSMETIC SLOT GRID */}
          {isSlotCategory && activeSlotObj && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E5E7EB] student-dark:border-slate-700/70">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-[#111827] student-dark:text-white truncate">
                    {CHARACTER_SLOT_LABELS[activeSlotObj]}
                  </h3>
                  <div className="text-[11px] font-medium text-[#6B7280] student-dark:text-slate-400 truncate">
                    Kuşanılmış: {activeEquippedInSlot?.name || 'Varsayılan'} · {slotItems.length} seçenek
                  </div>
                </div>
                {activeSlotObj === 'hair' && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 student-dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => handleGenderChange('kiz')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        draft.genderAppearance === 'kiz'
                          ? 'bg-white student-dark:bg-pink-500 text-[#111827] student-dark:text-slate-950 shadow-xs'
                          : 'text-[#6B7280] student-dark:text-slate-300'
                      }`}
                    >
                      Kız
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenderChange('erkek')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        draft.genderAppearance === 'erkek'
                          ? 'bg-white student-dark:bg-sky-500 text-[#111827] student-dark:text-slate-950 shadow-xs'
                          : 'text-[#6B7280] student-dark:text-slate-300'
                      }`}
                    >
                      Erkek
                    </button>
                  </div>
                )}
              </div>

              {/* Search & Filter Controls */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={slotSearch}
                    onChange={(e) => setSlotSearch(e.target.value)}
                    placeholder={`${CHARACTER_SLOT_LABELS[activeSlotObj]} içinde ara...`}
                    className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-slate-50 student-dark:bg-[#0E1526] text-xs text-[#111827] student-dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {STORE_FILTER_CHIPS.map((chip) => (
                    <button
                      key={`f-${chip.id}`}
                      type="button"
                      onClick={() => setSlotFilter(chip.id)}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap shrink-0 transition ${
                        slotFilter === chip.id
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-slate-50 student-dark:bg-[#0E1526] text-[#4B5563] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700 hover:border-sky-400/60'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {slotItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D1D5DB] student-dark:border-slate-700 p-6 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
                  Bu filtreye uygun parça bulunamadı.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">{slotItems.map(renderWardrobeCard)}</div>
              )}
            </>
          )}

          {/* VIEW B: APPEARANCE, NAME & STARTER PRESETS */}
          {activeCategory === 'appearance' && (
            <div className="space-y-5">
              {/* Gender */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-[#111827] student-dark:text-white flex items-center justify-between">
                  <span>Karakter Modeli</span>
                  <span className="text-[11px] font-semibold text-sky-700 student-dark:text-sky-300">
                    {draft.genderAppearance === 'kiz' ? 'Kız Kahraman' : 'Erkek Kahraman'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenderChange('kiz')}
                    className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1.5 transition ${
                      draft.genderAppearance === 'kiz'
                        ? 'bg-pink-500/15 border-pink-500 text-pink-900 student-dark:text-pink-200'
                        : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700 text-[#1F2937] student-dark:text-slate-200'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" /> Kız Karakter
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenderChange('erkek')}
                    className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1.5 transition ${
                      draft.genderAppearance === 'erkek'
                        ? 'bg-sky-500/15 border-sky-500 text-sky-900 student-dark:text-sky-200'
                        : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700 text-[#1F2937] student-dark:text-slate-200'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" /> Erkek Karakter
                  </button>
                </div>
              </div>

              {/* Starter Presets Lookbook */}
              <div className="space-y-2 pt-3 border-t border-[#E5E7EB] student-dark:border-slate-700/60">
                <div className="text-xs font-extrabold text-[#111827] student-dark:text-white flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-amber-500" />
                  Hazır Stil Konseptleri
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {HERO_STARTER_PRESETS.map((preset) => {
                    const isActive = activePresetPreview?.id === preset.id;
                    const iconEl =
                      preset.id === 'muhafiz' ? (
                        <Shield className="w-3.5 h-3.5" />
                      ) : preset.id === 'buyucu' ? (
                        <Wand2 className="w-3.5 h-3.5" />
                      ) : preset.id === 'akademi-prensesi' ? (
                        <Crown className="w-3.5 h-3.5" />
                      ) : preset.id === 'yildiz-perisi' ? (
                        <Sparkles className="w-3.5 h-3.5" />
                      ) : preset.id === 'pastel-zarafet' ? (
                        <Palette className="w-3.5 h-3.5" />
                      ) : (
                        <Compass className="w-3.5 h-3.5" />
                      );
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleTryStarterPreset(preset)}
                        className={`text-left rounded-2xl border p-2.5 transition flex items-center gap-2.5 ${
                          isActive
                            ? 'bg-amber-500/15 border-amber-500 shadow-sm'
                            : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/80 hover:border-sky-400'
                        }`}
                      >
                        <span
                          className="w-8 h-8 rounded-xl inline-flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: preset.accentColor }}
                        >
                          {iconEl}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#111827] student-dark:text-white truncate">
                            {preset.title}
                          </div>
                          <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400 truncate">
                            {isActive ? 'Önizleniyor' : preset.roleTag}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Skin, Hair, Eye Swatches */}
              <div className="space-y-3 pt-3 border-t border-[#E5E7EB] student-dark:border-slate-700/60">
                <div>
                  <div className="text-xs font-bold text-[#1F2937] student-dark:text-slate-200 mb-2">
                    Ten Rengi
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SKIN_TONE_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        aria-label={`Ten rengi: ${sw.label}`}
                        onClick={() => setDraft((p) => ({ ...p, skinTone: sw.color }))}
                        className={`w-8 h-8 rounded-full border-2 transition ${
                          draft.skinTone === sw.color
                            ? 'border-sky-500 scale-110 ring-2 ring-sky-400/40'
                            : 'border-slate-400 student-dark:border-slate-600'
                        }`}
                        style={{ backgroundColor: sw.color }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-[#1F2937] student-dark:text-slate-200 mb-2">
                    Saç Rengi
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {HAIR_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        aria-label={`Saç rengi: ${sw.label}`}
                        onClick={() => setDraft((p) => ({ ...p, hairColor: sw.color }))}
                        className={`w-8 h-8 rounded-full border-2 transition ${
                          draft.hairColor === sw.color
                            ? 'border-sky-500 scale-110 ring-2 ring-sky-400/40'
                            : 'border-slate-400 student-dark:border-slate-600'
                        }`}
                        style={{ backgroundColor: sw.color }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-[#1F2937] student-dark:text-slate-200 mb-2">
                    Göz Rengi
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {EYE_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        aria-label={`Göz rengi: ${sw.label}`}
                        onClick={() => setDraft((p) => ({ ...p, eyeColor: sw.color }))}
                        className={`w-8 h-8 rounded-full border-2 transition ${
                          draft.eyeColor === sw.color
                            ? 'border-sky-500 scale-110 ring-2 ring-sky-400/40'
                            : 'border-slate-400 student-dark:border-slate-600'
                        }`}
                        style={{ backgroundColor: sw.color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Face Shape */}
              <div className="space-y-2 pt-3 border-t border-[#E5E7EB] student-dark:border-slate-700/60">
                <div className="text-xs font-extrabold text-[#111827] student-dark:text-white">
                  Yüz Formu
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {FACE_SHAPE_OPTIONS.map((fs) => {
                    const active = (draft.faceShape || 'oval') === fs.id;
                    return (
                      <button
                        key={fs.id}
                        type="button"
                        onClick={() => {
                          setDraft((p) => ({ ...p, faceShape: fs.id }));
                          setStageFocus('portrait');
                        }}
                        className={`text-left px-3 py-2 rounded-xl border text-xs transition ${
                          active
                            ? 'bg-sky-500/15 border-sky-500 text-sky-900 student-dark:text-sky-200 font-extrabold'
                            : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700 text-[#1F2937] student-dark:text-slate-200'
                        }`}
                      >
                        <div className="truncate">{fs.label}</div>
                        <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400 truncate">
                          {fs.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hero Name */}
              <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-slate-50 student-dark:bg-[#0E1526] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="hero-name-input"
                    className="text-xs font-extrabold text-[#111827] student-dark:text-white"
                  >
                    Kahraman İsmi
                  </label>
                  <span className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    {heroNameInput.trim().length}/20
                  </span>
                </div>
                <input
                  id="hero-name-input"
                  type="text"
                  maxLength={24}
                  value={heroNameInput}
                  onChange={(e) => handleHeroNameChange(e.target.value)}
                  placeholder={student.full_name || 'Örn: Kuzgun Şövalyesi'}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D1D5DB] student-dark:border-slate-600 bg-white student-dark:bg-[#131B2E] text-sm font-bold text-[#111827] student-dark:text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                {heroNameError ? (
                  <p className="text-xs font-bold text-rose-700 student-dark:text-rose-300">
                    {heroNameError}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#4B5563] student-dark:text-slate-300">
                    Boş bırakırsan hesabındaki <span className="font-bold">{student.full_name}</span> adı kullanılır.
                  </p>
                )}
              </div>

              {/* Leaderboard Visibility */}
              {onUpdateStudent && gw.rankingRules.allowStudentPrivacyOptOut !== false && (
                <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-slate-50 student-dark:bg-[#0E1526] p-3.5 space-y-2">
                  <div className="text-xs font-extrabold text-[#111827] student-dark:text-white">
                    Sıralama Görünürlüğü
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'hero_and_name', label: 'Kahraman + İsim' },
                        { id: 'alias_only', label: 'Takma Ad' },
                        { id: 'anonymous', label: 'Anonim Kahraman' },
                        { id: 'hidden', label: 'Sıralamadan Gizle' },
                      ] as Array<{ id: LeaderboardVisibilityMode; label: string }>
                    ).map((opt) => {
                      const currentMode: LeaderboardVisibilityMode =
                        student.leaderboard_visibility ||
                        student.visibility?.leaderboard_mode ||
                        (student.visibility?.show_stats === false ? 'hidden' : 'hero_and_name');
                      const active = currentMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateStudent({
                              leaderboard_visibility: opt.id,
                              visibility: {
                                ...student.visibility,
                                leaderboard_mode: opt.id,
                                show_stats: opt.id !== 'hidden',
                              },
                            })
                          }
                          className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border text-left transition ${
                            active
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-slate-200 border-[#E5E7EB] student-dark:border-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VIEW C: COLLECTION SETS & EVOLUTION */}
          {activeCategory === 'collection' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-slate-50 student-dark:bg-[#0E1526] p-3">
                  <div className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400">
                    Sahip Olunan Parça
                  </div>
                  <div className="text-xl font-black text-[#111827] student-dark:text-white mt-0.5 tabular-nums">
                    {ownedCollectionItems.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-slate-50 student-dark:bg-[#0E1526] p-3">
                  <div className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400">
                    Özel &amp; Seviye
                  </div>
                  <div className="text-xl font-black text-violet-800 student-dark:text-violet-300 mt-0.5 tabular-nums">
                    {ownedSpecialCount}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-[#111827] student-dark:text-white flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-500" />
                    Temalı Koleksiyon Setleri
                  </div>
                  <span className="text-[11px] font-bold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    {collectionSets.filter((s) => s.completed).length}/{collectionSets.length}
                  </span>
                </div>

                {collectionSets.map((set) => {
                  const setRarity = CHARACTER_RARITY_META[set.rarity];
                  return (
                    <div
                      key={set.id}
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        set.completed
                          ? 'bg-amber-500/12 border-amber-500/50'
                          : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-extrabold text-[#111827] student-dark:text-white truncate">
                            {set.name}
                          </h4>
                          <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                            {setRarity.label} · {set.description}
                          </div>
                        </div>
                        <span className="text-xs font-black text-sky-800 student-dark:text-sky-300 tabular-nums shrink-0">
                          {set.ownedCount}/{set.totalCount}
                        </span>
                      </div>

                      <div className="h-1.5 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            set.completed ? 'bg-amber-500' : 'bg-sky-500'
                          }`}
                          style={{ width: `${Math.max(4, set.percent)}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {set.pieces.map((piece) => {
                          const hasPiece = ownedIds.has(piece.id);
                          return (
                            <button
                              key={piece.id}
                              type="button"
                              onClick={() =>
                                hasPiece
                                  ? handleEquipOwnedItem(piece)
                                  : handlePreviewUnownedItem(piece)
                              }
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 transition ${
                                hasPiece
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-900 student-dark:text-emerald-200'
                                  : 'bg-white student-dark:bg-slate-900 border-[#E5E7EB] student-dark:border-slate-700 text-[#4B5563] student-dark:text-slate-400 hover:border-amber-400'
                              }`}
                            >
                              {hasPiece ? (
                                <Check className="w-2.5 h-2.5" />
                              ) : (
                                <Eye className="w-2.5 h-2.5" />
                              )}
                              {piece.name}
                            </button>
                          );
                        })}
                      </div>

                      {set.ownedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleEquipOwnedSetPieces(set)}
                          className="w-full min-h-[34px] px-3 py-1.5 rounded-xl bg-[#111827] student-dark:bg-sky-400 text-white student-dark:text-slate-950 text-[11px] font-extrabold"
                        >
                          {set.completed ? 'Tam Seti Kuşan' : `Açık Parçaları Kuşan (${set.ownedCount})`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/60">
                <div className="text-xs font-extrabold text-[#111827] student-dark:text-white flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-500" />
                  Kahraman Evrim Yolculuğu
                </div>
                {CHARACTER_EVOLUTION_TIERS.map((tier) => {
                  const unlocked =
                    student.earned_xp_total >= tier.minEarnedXp &&
                    ownedSpecialCount >= tier.minUnlockedItems;
                  const isCurrent = evolution.current.id === tier.id;
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                        isCurrent
                          ? 'bg-sky-500/12 border-sky-500'
                          : unlocked
                          ? 'bg-emerald-500/10 border-emerald-500/35'
                          : 'bg-slate-50 student-dark:bg-[#0E1526] border-[#E5E7EB] student-dark:border-slate-700/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#111827] student-dark:text-white truncate">
                          {tier.title}
                        </div>
                        <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                          {tier.minEarnedXp} XP · {tier.minUnlockedItems} Özel Parça
                        </div>
                      </div>
                      <span className="text-[11px] font-extrabold text-sky-700 student-dark:text-sky-300 shrink-0">
                        {isCurrent ? 'Aktif' : unlocked ? 'Açık' : 'Kilitli'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('odul-magazasi')}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <ShoppingBag className="w-3.5 h-3.5" /> Mağaza
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('envanterim')}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 student-dark:hover:bg-slate-700 border border-[#D1D5DB] student-dark:border-slate-600 text-[#111827] student-dark:text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <Package className="w-3.5 h-3.5" /> Envanterim
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mobile Bottom Sheet / Desktop Detail Modal */}
      {detailSheetItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4"
          onClick={() => setDetailSheetItem(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700 bg-white student-dark:bg-[#131B2E] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 student-dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <CosmeticItemThumbnail item={detailSheetItem} size="lg" />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-sky-800 student-dark:text-sky-300">
                    {CHARACTER_SLOT_LABELS[detailSheetItem.slot]} ·{' '}
                    {CHARACTER_RARITY_META[detailSheetItem.rarity].label}
                  </div>
                  <h3 className="text-lg font-black text-[#111827] student-dark:text-white mt-0.5 truncate">
                    {detailSheetItem.name}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Kapat"
                onClick={() => setDetailSheetItem(null)}
                className="p-2 rounded-xl bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#374151] student-dark:text-slate-200 leading-relaxed">
              {detailSheetItem.description}
            </p>
            <div className="rounded-2xl bg-slate-50 student-dark:bg-slate-900/70 border border-[#E5E7EB] student-dark:border-slate-700/60 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280] student-dark:text-slate-400">Elde Etme:</span>
                <span className="font-bold text-[#111827] student-dark:text-white">
                  {detailSheetItem.unlockType === 'free'
                    ? 'Ücretsiz Başlangıç'
                    : detailSheetItem.unlockType === 'milestone'
                    ? evaluateItemMilestoneProgress(detailSheetItem, {
                        academicLevel: levelInfo.level,
                        totalSolvedQuestions: gearProgress.totalSolvedQuestions,
                        completedExamsCount: gearProgress.completedExamsCount,
                      }).progressText
                    : detailSheetItem.seasonLabel || 'XP Mağazası'}
                </span>
              </div>
              {detailSheetItem.materialFinish && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Doku:</span>
                  <span className="font-bold text-[#111827] student-dark:text-white">
                    {MATERIAL_FINISH_LABELS[detailSheetItem.materialFinish]}
                  </span>
                </div>
              )}
              {detailSheetItem.unlockType === 'purchase' && !ownedIds.has(detailSheetItem.id) && (
                <div className="flex justify-between gap-2 pt-1 border-t border-[#E5E7EB] student-dark:border-slate-700/60 tabular-nums">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Kazanım Süresi:</span>
                  <span className="font-bold text-amber-700 student-dark:text-amber-300">
                    Yoğun {estimateItemEarnDays(detailSheetItem.priceXp, incomeProfile.highDailyXp)}g · Orta{' '}
                    {estimateItemEarnDays(detailSheetItem.priceXp, incomeProfile.medianDailyXp)}g
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700">
              {ownedIds.has(detailSheetItem.id) ? (
                <button
                  type="button"
                  onClick={() => {
                    handleEquipOwnedItem(detailSheetItem);
                    setDetailSheetItem(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 text-sm font-extrabold"
                >
                  Karaktere Kuşan
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handlePreviewUnownedItem(detailSheetItem);
                      setDetailSheetItem(null);
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-white border border-[#D1D5DB] student-dark:border-slate-600 text-xs font-extrabold"
                  >
                    3D Üzerinde Dene
                  </button>
                  {detailSheetItem.unlockType === 'purchase' && (
                    <button
                      type="button"
                      disabled={
                        student.xp < detailSheetItem.priceXp || purchasingId === detailSheetItem.id
                      }
                      onClick={() => handleRequestBuy(detailSheetItem)}
                      className={`flex-1 min-h-[44px] rounded-xl text-xs font-extrabold ${
                        student.xp >= detailSheetItem.priceXp
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-200 student-dark:bg-slate-800 text-[#4B5563] student-dark:text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {student.xp >= detailSheetItem.priceXp
                        ? `Satın Al (${detailSheetItem.priceXp} XP)`
                        : `Yetersiz (${detailSheetItem.priceXp} XP)`}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit XP Purchase Confirmation Modal */}
      {confirmPurchaseItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-cosmetic-buy-title"
          onClick={() => !purchasingId && setConfirmPurchaseItem(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[#E5E7EB] student-dark:border-slate-700 bg-white student-dark:bg-[#131B2E] p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <CosmeticItemThumbnail item={confirmPurchaseItem} size="lg" />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-amber-600 student-dark:text-amber-300">
                    Kozmetik Satın Alma Onayı
                  </div>
                  <h3
                    id="confirm-cosmetic-buy-title"
                    className="text-base sm:text-lg font-black text-[#111827] student-dark:text-white truncate"
                  >
                    {confirmPurchaseItem.name}
                  </h3>
                  <div className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400">
                    {CHARACTER_SLOT_LABELS[confirmPurchaseItem.slot]} ·{' '}
                    {CHARACTER_RARITY_META[confirmPurchaseItem.rarity].label}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(purchasingId)}
                aria-label="Kapat"
                onClick={() => setConfirmPurchaseItem(null)}
                className="p-2 rounded-xl bg-slate-100 student-dark:bg-slate-800 text-[#111827] student-dark:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 student-dark:bg-slate-900/75 border border-[#E5E7EB] student-dark:border-slate-700/70 p-3.5 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280] student-dark:text-slate-400">Mevcut Harcanabilir XP</span>
                <span className="font-bold text-[#111827] student-dark:text-white">{student.xp} XP</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280] student-dark:text-slate-400">Parça Bedeli</span>
                <span className="font-extrabold text-amber-600 student-dark:text-amber-300">
                  -{confirmPurchaseItem.priceXp} XP
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/70">
                <span className="font-bold text-[#111827] student-dark:text-white">İşlem Sonrası Bakiye</span>
                <span
                  className={`font-black ${
                    student.xp - confirmPurchaseItem.priceXp >= 0
                      ? 'text-emerald-600 student-dark:text-emerald-300'
                      : 'text-rose-600 student-dark:text-rose-300'
                  }`}
                >
                  {student.xp - confirmPurchaseItem.priceXp} XP
                </span>
              </div>
            </div>

            <p className="text-xs text-[#4B5563] student-dark:text-slate-300 leading-relaxed">
              Onayladığında bedel harcanabilir XP bakiyenden düşülür; eşya kalıcı olarak envanterine eklenir ve karakterine kuşanılır. Kalıcı Akademik XP ve lig puanın değişmez.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(purchasingId)}
                onClick={() => setConfirmPurchaseItem(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 student-dark:bg-slate-800 student-dark:hover:bg-slate-700 border border-[#D1D5DB] student-dark:border-slate-600 text-xs font-extrabold text-[#111827] student-dark:text-white"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={
                  student.xp < confirmPurchaseItem.priceXp || purchasingId === confirmPurchaseItem.id
                }
                onClick={() => void handleConfirmPurchase(confirmPurchaseItem)}
                className={`flex-1 min-h-[44px] rounded-xl text-xs font-extrabold transition ${
                  student.xp >= confirmPurchaseItem.priceXp
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-200 student-dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                }`}
              >
                {purchasingId === confirmPurchaseItem.id ? 'İşleniyor...' : 'Satın Almayı Onayla'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
