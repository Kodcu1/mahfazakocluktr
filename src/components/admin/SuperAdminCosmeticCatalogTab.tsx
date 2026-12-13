import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Copy,
  Download,
  Eye,
  Filter,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BadgeRarity,
  CharacterCatalogItem,
  CharacterGenderAppearance,
  CharacterSlotType,
  CosmeticMaterialFinish,
  XpEconomyConfig,
  XpTransaction,
} from '../../types';
import {
  CHARACTER_RARITY_META,
  CHARACTER_SLOT_LABELS,
  HERO_STARTER_PRESETS,
  createDefaultCharacterAppearance,
  mergeCharacterCatalog,
} from '../../config/fantasyAcademyCatalog';
import {
  MATERIAL_FINISH_LABELS,
  analyzeAcademicIncomeRates,
  buildCatalogCsv,
  calculateRecommendedItemPriceXp,
  checkCatalogItemDeletionSafety,
  estimateItemEarnDays,
  isCatalogItemCurrentlyAvailable,
  parseCatalogImportText,
} from '../../config/xpEconomyPricing';
import { AcademyCharacter3DStage } from '../game/AcademyCharacter3DStage';

interface SuperAdminCosmeticCatalogTabProps {
  rawCatalog?: CharacterCatalogItem[];
  xpEconomyConfig: XpEconomyConfig;
  adminXpTransactions: XpTransaction[];
  onChangeCatalog: (nextCatalog: CharacterCatalogItem[]) => void;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

const RARITY_OPTIONS: Array<{ id: BadgeRarity; label: string }> = [
  { id: 'yaygin', label: 'Sıradan' },
  { id: 'nadir', label: 'Nadir' },
  { id: 'epik', label: 'Destansı' },
  { id: 'efsanevi', label: 'Efsanevi' },
  { id: 'mitik', label: 'Mitik' },
  { id: 'sezon_ozel', label: 'Sezon Özel' },
];

const FINISH_OPTIONS = Object.keys(MATERIAL_FINISH_LABELS) as CosmeticMaterialFinish[];

const SLOT_EQUIP_KEY_MAP: Record<CharacterSlotType, keyof ReturnType<typeof createDefaultCharacterAppearance>> = {
  hair: 'hairId',
  face: 'faceId',
  outfit: 'outfitId',
  cape: 'capeId',
  armor: 'armorId',
  weapon: 'weaponId',
  shield: 'shieldId',
  shoes: 'shoesId',
  accessory: 'accessoryId',
  companion: 'companionId',
  frame: 'frameId',
  title: 'titleId',
};

const STARTER_ITEM_ID_SET = new Set<string>(
  [
    ...Object.values(createDefaultCharacterAppearance('kiz')),
    ...Object.values(createDefaultCharacterAppearance('erkek')),
    ...HERO_STARTER_PRESETS.flatMap((p) => Object.values(p.patch)),
  ].filter((v): v is string => typeof v === 'string')
);

export function SuperAdminCosmeticCatalogTab({
  rawCatalog,
  xpEconomyConfig,
  adminXpTransactions,
  onChangeCatalog,
  onFeedback,
}: SuperAdminCosmeticCatalogTabProps) {
  const catalog = useMemo(() => mergeCharacterCatalog(rawCatalog), [rawCatalog]);

  const [searchQuery, setSearchQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<'ALL' | CharacterSlotType>('ALL');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | BadgeRarity>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'active' | 'inactive' | 'archived' | 'seasonal'>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [previewItem, setPreviewItem] = useState<CharacterCatalogItem | null>(null);
  const [previewGender, setPreviewGender] = useState<CharacterGenderAppearance>('kiz');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [bulkPriceModalOpen, setBulkPriceModalOpen] = useState(false);
  const [bulkPercent, setBulkPercent] = useState<number>(0);
  const [confirmAutoPriceOpen, setConfirmAutoPriceOpen] = useState(false);

  const medianDailyXp = useMemo(
    () =>
      analyzeAcademicIncomeRates({
        economy: xpEconomyConfig,
        transactions: adminXpTransactions,
      }).medianDailyXp,
    [xpEconomyConfig, adminXpTransactions]
  );

  const stats = useMemo(() => {
    const total = catalog.length;
    const activeCount = catalog.filter((i) => isCatalogItemCurrentlyAvailable(i)).length;
    const archivedCount = catalog.filter((i) => i.archived).length;
    const seasonalCount = catalog.filter(
      (i) => i.rarity === 'sezon_ozel' || Boolean(i.seasonId || i.saleStartAt || i.saleEndAt)
    ).length;
    return { total, activeCount, archivedCount, seasonalCount };
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return catalog.filter((item) => {
      if (slotFilter !== 'ALL' && item.slot !== slotFilter) return false;
      if (rarityFilter !== 'ALL' && item.rarity !== rarityFilter) return false;
      if (statusFilter === 'active' && !isCatalogItemCurrentlyAvailable(item)) return false;
      if (statusFilter === 'inactive' && (item.active || item.archived)) return false;
      if (statusFilter === 'archived' && !item.archived) return false;
      if (
        statusFilter === 'seasonal' &&
        item.rarity !== 'sezon_ozel' &&
        !item.seasonId &&
        !item.saleStartAt &&
        !item.saleEndAt
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.id} ${item.description} ${item.seasonLabel || ''} ${item.visualVariant || ''}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, searchQuery, slotFilter, rarityFilter, statusFilter]);

  const parsedImport = useMemo(
    () => (importModalOpen && importText.trim() ? parseCatalogImportText(importText) : null),
    [importModalOpen, importText]
  );

  const bulkPercentDiffRows = useMemo(() => {
    if (!bulkPriceModalOpen) return [];
    const targets =
      selectedIds.length > 0 ? new Set(selectedIds) : new Set(filteredCatalog.map((i) => i.id));
    const factor = 1 + bulkPercent / 100;
    return catalog
      .filter((item) => targets.has(item.id) && item.unlockType === 'purchase')
      .map((item) => {
        const nextPrice = Math.max(25, Math.round((item.priceXp * factor) / 5) * 5);
        return {
          id: item.id,
          name: item.name,
          oldPrice: item.priceXp,
          newPrice: nextPrice,
          delta: nextPrice - item.priceXp,
        };
      });
  }, [bulkPriceModalOpen, catalog, selectedIds, filteredCatalog, bulkPercent]);

  const autoCalibrateDiffRows = useMemo(() => {
    if (!confirmAutoPriceOpen) return [];
    const targets = selectedIds.length > 0 ? new Set(selectedIds) : null;
    return catalog
      .filter((item) => item.unlockType === 'purchase' && (!targets || targets.has(item.id)))
      .map((item) => {
        const rec = calculateRecommendedItemPriceXp({
          slot: item.slot,
          rarity: item.rarity,
          unlockType: item.unlockType,
          medianDailyXp,
        });
        return {
          id: item.id,
          name: item.name,
          oldPrice: item.priceXp,
          newPrice: rec,
          delta: rec - item.priceXp,
        };
      })
      .filter((r) => r.delta !== 0);
  }, [confirmAutoPriceOpen, catalog, selectedIds, medianDailyXp]);

  const updateCatalogItem = (id: string, patch: Partial<CharacterCatalogItem>) => {
    onChangeCatalog(catalog.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const addCatalogItem = () => {
    const suffix = Date.now().toString(36);
    const targetSlot: CharacterSlotType = slotFilter !== 'ALL' ? slotFilter : 'outfit';
    const targetRarity: BadgeRarity = rarityFilter !== 'ALL' ? rarityFilter : 'epik';
    const recommended = calculateRecommendedItemPriceXp({
      slot: targetSlot,
      rarity: targetRarity,
      unlockType: 'purchase',
      medianDailyXp,
    });
    const newItem: CharacterCatalogItem = {
      id: `custom-${targetSlot}-${suffix}`,
      slot: targetSlot,
      genderTarget: 'all',
      name: `Yeni ${CHARACTER_SLOT_LABELS[targetSlot]}`,
      description: 'Süper Yönetici tarafından eklenen özel akademi kozmetiği.',
      priceXp: recommended,
      rarity: targetRarity,
      unlockType: 'purchase',
      active: true,
      archived: false,
      materialFinish: 'metallic',
      accentColor: '#0EA5E9',
      secondaryColor: '#0F172A',
      visualVariant: 'sapphire-scholar',
      sortOrder: 1,
    };
    onChangeCatalog([newItem, ...catalog]);
    onFeedback({ type: 'success', text: `"${newItem.name}" taslak kataloğa eklendi. Yayınlamayı unutmayın.` });
  };

  const duplicateCatalogItem = (source: CharacterCatalogItem) => {
    const suffix = Date.now().toString(36).slice(-4);
    const copy: CharacterCatalogItem = {
      ...source,
      id: `${source.id}-copy-${suffix}`,
      name: `${source.name} (Kopya)`,
      archived: false,
      active: false,
    };
    const idx = catalog.findIndex((i) => i.id === source.id);
    const next = [...catalog];
    next.splice(Math.max(0, idx + 1), 0, copy);
    onChangeCatalog(next);
    onFeedback({ type: 'success', text: `"${source.name}" çoğaltıldı (taslakta pasif olarak açıldı).` });
  };

  const handleSafeDeleteOrArchive = (item: CharacterCatalogItem) => {
    const safety = checkCatalogItemDeletionSafety({
      item,
      transactions: adminXpTransactions,
      starterIds: STARTER_ITEM_ID_SET,
    });
    if (!safety.canPermanentDelete) {
      updateCatalogItem(item.id, { active: false, archived: true });
      onFeedback({
        type: 'success',
        text: `${safety.reason} Eşya bunun yerine güvenli biçimde Arşivlendi (mevcut sahipleri etkilemez).`,
      });
      return;
    }
    onChangeCatalog(catalog.filter((it) => it.id !== item.id));
    setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    onFeedback({ type: 'success', text: `"${item.name}" taslaktan kaldırıldı.` });
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredCatalog.map((i) => i.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...visibleIds])));
    }
  };

  const applyBulkStatus = (mode: 'activate' | 'deactivate' | 'archive') => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    onChangeCatalog(
      catalog.map((item) => {
        if (!idSet.has(item.id)) return item;
        if (mode === 'activate') return { ...item, active: true, archived: false };
        if (mode === 'deactivate') return { ...item, active: false };
        return { ...item, active: false, archived: true };
      })
    );
    onFeedback({
      type: 'success',
      text: `${selectedIds.length} eşya için toplu durum güncellemesi taslağa uygulandı.`,
    });
  };

  const applyBulkPercentPrice = () => {
    const targets = selectedIds.length > 0 ? new Set(selectedIds) : new Set(filteredCatalog.map((i) => i.id));
    const factor = 1 + bulkPercent / 100;
    onChangeCatalog(
      catalog.map((item) => {
        if (!targets.has(item.id) || item.unlockType !== 'purchase') return item;
        const nextPrice = Math.max(25, Math.round((item.priceXp * factor) / 5) * 5);
        return { ...item, priceXp: nextPrice };
      })
    );
    setBulkPriceModalOpen(false);
    onFeedback({
      type: 'success',
      text: `${targets.size} satın alınabilir eşyanın XP fiyatı %${bulkPercent >= 0 ? `+${bulkPercent}` : bulkPercent} ölçeklendi (taslak).`,
    });
  };

  const applyRecommendedEconomyPrices = () => {
    const targets = selectedIds.length > 0 ? new Set(selectedIds) : null;
    let updatedCount = 0;
    onChangeCatalog(
      catalog.map((item) => {
        if (item.unlockType !== 'purchase') return item;
        if (targets && !targets.has(item.id)) return item;
        const rec = calculateRecommendedItemPriceXp({
          slot: item.slot,
          rarity: item.rarity,
          unlockType: item.unlockType,
          medianDailyXp,
        });
        if (rec !== item.priceXp) updatedCount += 1;
        return { ...item, priceXp: rec };
      })
    );
    setConfirmAutoPriceOpen(false);
    onFeedback({
      type: 'success',
      text: `${updatedCount} eşyanın fiyatı mevcut XP ekonomi dengesine göre kalibre edildi (taslak). Değişikliği kalıcı yapmak için üstten Yayınla butonuna basın.`,
    });
  };

  const handleExportCsv = () => {
    const csv = buildCatalogCsv(filteredCatalog);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mahfaza-kozmik-katalog-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = () => {
    if (!parsedImport || parsedImport.items.length === 0) return;
    const byId = new Map(catalog.map((i) => [i.id, i]));
    parsedImport.items.forEach((incoming) => {
      const existing = byId.get(incoming.id);
      byId.set(incoming.id, existing ? { ...existing, ...incoming } : (incoming as CharacterCatalogItem));
    });
    onChangeCatalog(Array.from(byId.values()));
    setImportModalOpen(false);
    setImportText('');
    onFeedback({
      type: 'success',
      text: `${parsedImport.items.length} eşya içe aktarıldı (taslak). Yayınlamak için üstteki Yayınla butonunu kullanın.`,
    });
  };

  const previewAppearance = useMemo(() => {
    const base = createDefaultCharacterAppearance(previewGender);
    if (!previewItem) return base;
    const key = SLOT_EQUIP_KEY_MAP[previewItem.slot];
    return {
      ...base,
      [key]: previewItem.id,
    };
  }, [previewItem, previewGender]);

  return (
    <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-extrabold text-[#111827]">
            Kozmetik Koleksiyon &amp; Envanter Yönetim Merkezi ({catalog.length} Eşya)
          </h4>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Tüm 10 slot, 6 nadirlik seviyesi, materyal yüzeyi, sezon/kampanya tarihleri ve ekonomi önerili XP fiyatlarını yönetin. Değişiklikler taslakta birikir, yayınlanmadan canlıya geçmez.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> CSV Dışa Aktar
          </button>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> JSON / CSV İçe Aktar
          </button>
          <button
            type="button"
            onClick={() => setConfirmAutoPriceOpen(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" /> Ekonomi Fiyatı Kalibre Et
          </button>
          <button
            type="button"
            onClick={addCatalogItem}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Yeni Eşya Ekle
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
          <div className="text-[#6B7280] font-semibold">Toplam Koleksiyon</div>
          <div className="text-lg font-extrabold text-[#111827] mt-0.5 tabular-nums">{stats.total}</div>
        </div>
        <div className="rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] p-3">
          <div className="text-[#0F766E] font-semibold">Aktif Satışta / Yayında</div>
          <div className="text-lg font-extrabold text-[#115E59] mt-0.5 tabular-nums">{stats.activeCount}</div>
        </div>
        <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-3">
          <div className="text-[#B45309] font-semibold">Sezonluk / Zamanlı</div>
          <div className="text-lg font-extrabold text-[#92400E] mt-0.5 tabular-nums">{stats.seasonalCount}</div>
        </div>
        <div className="rounded-2xl bg-[#F3F4F6] border border-[#D1D5DB] p-3">
          <div className="text-[#4B5563] font-semibold">Arşivlenmiş</div>
          <div className="text-lg font-extrabold text-[#111827] mt-0.5 tabular-nums">{stats.archivedCount}</div>
        </div>
      </div>

      {/* Filter & Bulk Toolbar */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Eşya adı, ID, varyant ara..."
              className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[#E5E7EB] bg-white text-[#111827]"
            />
          </div>
          <select
            value={slotFilter}
            onChange={(e) => setSlotFilter(e.target.value as 'ALL' | CharacterSlotType)}
            className="min-h-[38px] px-3 rounded-xl border border-[#E5E7EB] bg-white text-[#111827] font-semibold"
          >
            <option value="ALL">Tüm Slotlar (10)</option>
            {(Object.keys(CHARACTER_SLOT_LABELS) as CharacterSlotType[]).map((s) => (
              <option key={s} value={s}>
                {CHARACTER_SLOT_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            value={rarityFilter}
            onChange={(e) => setRarityFilter(e.target.value as 'ALL' | BadgeRarity)}
            className="min-h-[38px] px-3 rounded-xl border border-[#E5E7EB] bg-white text-[#111827] font-semibold"
          >
            <option value="ALL">Tüm Nadirlikler (6)</option>
            {RARITY_OPTIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'active' | 'inactive' | 'archived' | 'seasonal')
            }
            className="min-h-[38px] px-3 rounded-xl border border-[#E5E7EB] bg-white text-[#111827] font-semibold"
          >
            <option value="ALL">Tüm Durumlar</option>
            <option value="active">Aktif &amp; Satış Penceresinde</option>
            <option value="inactive">Pasif (Taslak / Gizli)</option>
            <option value="archived">Arşivlenmiş</option>
            <option value="seasonal">Sezonluk / Tarihli</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-semibold text-[#111827] inline-flex items-center gap-1.5"
            >
              <CheckSquare className="w-3.5 h-3.5 text-[#0F766E]" />
              Görünürleri Seç / Kaldır ({filteredCatalog.length})
            </button>
            {selectedIds.length > 0 && (
              <span className="font-bold text-[#0F766E]">{selectedIds.length} eşya seçili</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => applyBulkStatus('activate')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] font-bold"
                >
                  Aktifleştir
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus('deactivate')}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563] font-bold"
                >
                  Pasifleştir
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus('archive')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-bold"
                >
                  Arşivle
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setBulkPriceModalOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-[#111827] font-bold inline-flex items-center gap-1"
            >
              <Filter className="w-3 h-3" /> Toplu % Fiyat Güncelle
            </button>
          </div>
        </div>
      </div>

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        {filteredCatalog.map((item) => {
          const rarityMeta = CHARACTER_RARITY_META[item.rarity];
          const recPrice = calculateRecommendedItemPriceXp({
            slot: item.slot,
            rarity: item.rarity,
            unlockType: item.unlockType,
            medianDailyXp,
          });
          const earnDays = estimateItemEarnDays(item.priceXp, medianDailyXp);
          const isSelected = selectedIds.includes(item.id);
          const safety = checkCatalogItemDeletionSafety({
            item,
            transactions: adminXpTransactions,
            starterIds: STARTER_ITEM_ID_SET,
          });

          return (
            <div
              key={item.id}
              className={`rounded-2xl border p-4 space-y-3 text-xs transition ${
                item.archived
                  ? 'bg-[#F3F4F6] border-dashed border-[#9CA3AF] opacity-75'
                  : item.active
                  ? 'bg-[#F9FAFB] border-[#E5E7EB]'
                  : 'bg-white border-dashed border-[#D1D5DB] opacity-80'
              }`}
            >
              {/* Top Row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={(e) =>
                      setSelectedIds((prev) =>
                        e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                      )
                    }
                    className="accent-[#0F766E] w-4 h-4 shrink-0"
                    aria-label={`${item.name} seç`}
                  />
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => updateCatalogItem(item.id, { name: e.target.value })}
                    className="font-extrabold text-sm text-[#111827] bg-white rounded-xl border border-[#E5E7EB] px-2.5 py-1.5 flex-1 min-w-0"
                  />
                </div>
                <span
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold shrink-0 border ${rarityMeta.badgeClass}`}
                >
                  {rarityMeta.label}
                </span>
              </div>

              {/* Description + ID tag */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={item.description}
                  onChange={(e) => updateCatalogItem(item.id, { description: e.target.value })}
                  className="flex-1 rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[#4B5563]"
                />
                <span className="px-2.5 py-1.5 rounded-xl bg-white border border-[#E5E7EB] text-[10px] font-mono text-[#6B7280] shrink-0 self-start">
                  {item.id}
                </span>
              </div>

              {/* Core 4-column attributes */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Slot</label>
                  <select
                    value={item.slot}
                    onChange={(e) =>
                      updateCatalogItem(item.id, { slot: e.target.value as CharacterSlotType })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  >
                    {(Object.keys(CHARACTER_SLOT_LABELS) as CharacterSlotType[]).map((s) => (
                      <option key={s} value={s}>
                        {CHARACTER_SLOT_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Nadirlik</label>
                  <select
                    value={item.rarity}
                    onChange={(e) =>
                      updateCatalogItem(item.id, { rarity: e.target.value as BadgeRarity })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  >
                    {RARITY_OPTIONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Kazanım Yöntemi</label>
                  <select
                    value={item.unlockType}
                    onChange={(e) =>
                      updateCatalogItem(item.id, {
                        unlockType: e.target.value as CharacterCatalogItem['unlockType'],
                      })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  >
                    <option value="free">Ücretsiz Başlangıç</option>
                    <option value="purchase">XP Mağazası / Sezon</option>
                    <option value="milestone">Akademik Seviye Kilidi</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">
                    Fiyat (XP)
                    {item.unlockType === 'purchase' && (
                      <button
                        type="button"
                        onClick={() => updateCatalogItem(item.id, { priceXp: recPrice })}
                        className="ml-1 text-[10px] text-[#0F766E] underline font-bold"
                        title="Ekonomi önerilen XP fiyatını uygula"
                      >
                        Öneri: {recPrice}
                      </button>
                    )}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={item.priceXp}
                    onChange={(e) =>
                      updateCatalogItem(item.id, {
                        priceXp: Math.max(0, Math.round(Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#D97706] tabular-nums"
                  />
                </div>
              </div>

              {/* Extended attributes */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Tip / Cinsiyet</label>
                  <select
                    value={item.genderTarget}
                    onChange={(e) =>
                      updateCatalogItem(item.id, {
                        genderTarget: e.target.value as 'all' | CharacterGenderAppearance,
                      })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  >
                    <option value="all">Ortak</option>
                    <option value="kiz">Kız Stili</option>
                    <option value="erkek">Erkek Stili</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Materyal Yüzeyi</label>
                  <select
                    value={item.materialFinish || 'cloth'}
                    onChange={(e) =>
                      updateCatalogItem(item.id, {
                        materialFinish: e.target.value as CosmeticMaterialFinish,
                      })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  >
                    {FINISH_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {MATERIAL_FINISH_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Görsel Varyant</label>
                  <input
                    type="text"
                    value={item.visualVariant || ''}
                    onChange={(e) => updateCatalogItem(item.id, { visualVariant: e.target.value })}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Min Seviye</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={item.minLevel ?? 1}
                    onChange={(e) =>
                      updateCatalogItem(item.id, { minLevel: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827] tabular-nums"
                  />
                </div>
              </div>

              {/* Colors, Season & Status Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1 font-semibold text-[#6B7280]">
                    Ana
                    <input
                      type="color"
                      value={item.accentColor}
                      onChange={(e) => updateCatalogItem(item.id, { accentColor: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border border-[#E5E7EB]"
                    />
                  </label>
                  <label className="flex items-center gap-1 font-semibold text-[#6B7280]">
                    İkincil
                    <input
                      type="color"
                      value={item.secondaryColor || item.accentColor}
                      onChange={(e) => updateCatalogItem(item.id, { secondaryColor: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border border-[#E5E7EB]"
                    />
                  </label>
                </div>
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Sezon Etiketi</label>
                  <input
                    type="text"
                    value={item.seasonLabel || ''}
                    onChange={(e) => updateCatalogItem(item.id, { seasonLabel: e.target.value })}
                    placeholder="Örn: Sezon 1"
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Satış Başlangıç</label>
                  <input
                    type="date"
                    value={(item.saleStartAt || '').slice(0, 10)}
                    onChange={(e) => updateCatalogItem(item.id, { saleStartAt: e.target.value || undefined })}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#6B7280] mb-1">Satış Bitiş</label>
                  <input
                    type="date"
                    value={(item.saleEndAt || '').slice(0, 10)}
                    onChange={(e) => updateCatalogItem(item.id, { saleEndAt: e.target.value || undefined })}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2 py-1.5 text-[#111827]"
                  />
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB]">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 font-bold text-[#111827] px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB]">
                    <input
                      type="checkbox"
                      checked={item.active && !item.archived}
                      onChange={(e) =>
                        updateCatalogItem(item.id, { active: e.target.checked, archived: false })
                      }
                      className="accent-[#0F766E]"
                    />
                    Yayında
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-[#6B7280] px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB]">
                    <input
                      type="checkbox"
                      checked={Boolean(item.archived)}
                      onChange={(e) =>
                        updateCatalogItem(item.id, {
                          archived: e.target.checked,
                          active: e.target.checked ? false : item.active,
                        })
                      }
                      className="accent-[#6B7280]"
                    />
                    Arşiv
                  </label>
                  {item.unlockType === 'purchase' && (
                    <span className="text-[11px] font-semibold text-[#6B7280]">
                      ~{earnDays} gün akademik tempo
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#3730A3] font-bold inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> 3D Önizle
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateCatalogItem(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] font-semibold inline-flex items-center gap-1"
                    title="Çoğalt"
                  >
                    <Copy className="w-3.5 h-3.5" /> Çoğalt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSafeDeleteOrArchive(item)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1 ${
                      safety.canPermanentDelete
                        ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C]'
                        : 'bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#4B5563]'
                    }`}
                    title={safety.reason}
                  >
                    {safety.canPermanentDelete ? (
                      <>
                        <Trash2 className="w-3.5 h-3.5" /> Sil
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5" /> Arşivle
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live 3D Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl w-full max-w-2xl border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h5 className="text-sm font-extrabold text-[#111827]">
                  3D Canlı Kozmetik Önizleme — {previewItem.name}
                </h5>
                <p className="text-xs text-[#6B7280]">
                  {CHARACTER_SLOT_LABELS[previewItem.slot]} · {CHARACTER_RARITY_META[previewItem.rarity].label} ·{' '}
                  {previewItem.materialFinish ? MATERIAL_FINISH_LABELS[previewItem.materialFinish] : 'Standart'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewGender((g) => (g === 'kiz' ? 'erkek' : 'kiz'))}
                  className="px-3 py-1.5 rounded-xl bg-[#F3F4F6] text-xs font-bold text-[#111827]"
                >
                  Model: {previewGender === 'kiz' ? 'Kadın Kahraman' : 'Erkek Kahraman'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-xl hover:bg-[#F3F4F6] text-[#4B5563]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4">
              <AcademyCharacter3DStage
                appearance={previewAppearance}
                catalog={catalog}
                heroDisplayName={previewItem.name}
                equippedTitle={previewItem.slot === 'title' ? previewItem.name : undefined}
                heightClass="h-[420px]"
                interactive
                showControlsOverlay
                showAnimationBar
              />
            </div>
          </div>
        </div>
      )}

      {/* Bulk Price % Modal */}
      {bulkPriceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/70 p-4" role="dialog">
          <div className="bg-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] p-5 space-y-4">
            <h5 className="text-sm font-extrabold text-[#111827]">
              Toplu XP Fiyat Ölçeklendirme &amp; Fark Önizlemesi
            </h5>
            <p className="text-xs text-[#6B7280]">
              {selectedIds.length > 0
                ? `Seçili ${selectedIds.length} eşyadan satın alınabilir olan ${bulkPercentDiffRows.length} ürüne uygulanır.`
                : `Filtrelenen ${filteredCatalog.length} eşyadan satın alınabilir olan ${bulkPercentDiffRows.length} ürüne uygulanır.`}
            </p>
            <div>
              <label className="block text-xs font-bold text-[#111827] mb-1">
                Yüzde Değişim (%) — Örn: -15 veya +20
              </label>
              <input
                type="number"
                min={-80}
                max={200}
                value={bulkPercent}
                onChange={(e) => setBulkPercent(Math.max(-80, Math.min(200, Number(e.target.value) || 0)))}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E5E7EB] text-sm font-bold text-[#111827]"
              />
            </div>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] max-h-48 overflow-y-auto divide-y divide-[#E5E7EB] text-xs">
              {bulkPercentDiffRows.length === 0 ? (
                <div className="p-3 text-[#6B7280]">Etkilenecek satın alınabilir eşya bulunamadı.</div>
              ) : (
                bulkPercentDiffRows.slice(0, 40).map((row) => (
                  <div key={row.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111827] truncate">{row.name}</span>
                    <span className="tabular-nums font-bold shrink-0">
                      <span className="text-[#6B7280]">{row.oldPrice}</span> →{' '}
                      <span className="text-[#D97706]">{row.newPrice} XP</span>{' '}
                      <span className={row.delta >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                        ({row.delta >= 0 ? `+${row.delta}` : row.delta})
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkPriceModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#F3F4F6] text-xs font-bold text-[#111827]"
              >
                İptal
              </button>
              <button
                type="button"
                disabled={bulkPercentDiffRows.length === 0}
                onClick={applyBulkPercentPrice}
                className="px-4 py-2 rounded-xl bg-[#0F766E] disabled:opacity-50 text-xs font-bold text-white"
              >
                Taslağa Uygula ({bulkPercentDiffRows.length} Ürün)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Auto-Calibrate Economy Prices */}
      {confirmAutoPriceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/70 p-4" role="dialog">
          <div className="bg-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] p-5 space-y-4">
            <h5 className="text-sm font-extrabold text-[#111827]">
              Ekonomi Önerilen XP Fiyatlarını Uygula ({autoCalibrateDiffRows.length} Değişiklik)
            </h5>
            <p className="text-xs text-[#4B5563]">
              Bu işlem{' '}
              {selectedIds.length > 0
                ? `seçili ${selectedIds.length} eşyanın`
                : 'tüm satın alınabilir katalog eşyalarının'}{' '}
              fiyatını aktif akademik XP kurallarına ve slot/nadirlik çarpanlarına göre günceller. İlk önce taslağa uygulanır; canlıya almak için Yayınla butonuna basmanız gerekir.
            </p>
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] max-h-52 overflow-y-auto divide-y divide-[#E5E7EB] text-xs">
              {autoCalibrateDiffRows.length === 0 ? (
                <div className="p-3 text-[#059669] font-semibold">
                  Tüm hedef eşyalar zaten önerilen ekonomi dengesindedir.
                </div>
              ) : (
                autoCalibrateDiffRows.slice(0, 45).map((row) => (
                  <div key={row.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111827] truncate">{row.name}</span>
                    <span className="tabular-nums font-bold shrink-0">
                      <span className="text-[#6B7280]">{row.oldPrice}</span> →{' '}
                      <span className="text-[#D97706]">{row.newPrice} XP</span>{' '}
                      <span className={row.delta >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                        ({row.delta >= 0 ? `+${row.delta}` : row.delta})
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAutoPriceOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#F3F4F6] text-xs font-bold text-[#111827]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={applyRecommendedEconomyPrices}
                className="px-4 py-2 rounded-xl bg-[#D97706] text-xs font-bold text-white"
              >
                Onayla ve Taslağa Yaz
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JSON/CSV Import Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/70 p-4" role="dialog">
          <div className="bg-white rounded-2xl w-full max-w-2xl border border-[#E5E7EB] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h5 className="text-sm font-extrabold text-[#111827]">
                JSON veya CSV Kozmetik İçe Aktarma (Taslak Önizleme)
              </h5>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='[{"id":"custom-cape-1","slot":"cape","name":"Altın Kanat","priceXp":450,"rarity":"efsanevi","unlockType":"purchase"}] veya CSV satırları...'
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs font-mono text-[#111827]"
            />
            {parsedImport && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs space-y-1">
                <div className="font-bold text-[#0F766E]">
                  {parsedImport.items.length} geçerli eşya ayrıştırıldı.
                </div>
                {parsedImport.error && (
                  <div className="text-[#B91C1C]">Uyarı: {parsedImport.error}</div>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#F3F4F6] text-xs font-bold text-[#111827]"
              >
                İptal
              </button>
              <button
                type="button"
                disabled={!parsedImport || parsedImport.items.length === 0}
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-xl bg-[#0F766E] disabled:opacity-50 text-xs font-bold text-white"
              >
                Taslağa İçe Aktar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
