import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Swords,
  Trash2,
  Unlock,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  AdminManagedProfile,
  BadgeRarity,
  CharacterCatalogItem,
  CosmeticMaterialFinish,
  GameWorldConfig,
} from '../../types';
import {
  CHARACTER_RARITY_META,
  mergeCharacterCatalog,
} from '../../config/fantasyAcademyCatalog';
import { normalizeGameWorldConfig } from '../../config/leagueAndXpConfig';
import { saveGameWorldConfigByAdmin } from '../../services/commercialService';
import { supabase } from '../../lib/supabase';

interface AdminEquipmentManagerTabProps {
  actorId: string;
  actorEmail: string;
  actorName: string;
  gameWorldConfig?: GameWorldConfig;
  allProfiles: AdminManagedProfile[];
  onRefreshCommercial: () => Promise<void>;
}

const RARITY_OPTIONS: Array<{ value: BadgeRarity; label: string }> = [
  { value: 'yaygin', label: 'Yaygın' },
  { value: 'nadir', label: 'Nadir' },
  { value: 'epik', label: 'Epik' },
  { value: 'efsanevi', label: 'Efsanevi' },
  { value: 'mitik', label: 'Mitik' },
  { value: 'sezon_ozel', label: 'Sezon Özel' },
];

const FINISH_OPTIONS: Array<{ value: CosmeticMaterialFinish; label: string }> = [
  { value: 'matte', label: 'Mat' },
  { value: 'satin', label: 'Saten' },
  { value: 'metallic', label: 'Metalik' },
  { value: 'crystal', label: 'Kristal' },
  { value: 'runic', label: 'Rünik' },
  { value: 'celestial', label: 'Göksel' },
];

const WEAPON_VISUAL_VARIANTS = [
  { value: 'sword-iron-100', label: 'Demir / Çırak Kılıcı' },
  { value: 'sword-cobalt-500', label: 'Kobalt Safir Kılıcı' },
  { value: 'sword-emerald-1000', label: 'Zümrüt Rün Kılıcı' },
  { value: 'sword-gold-2500', label: 'Altın Şövalye Kılıcı' },
  { value: 'sword-celestial-5000', label: 'Göksel Mitik Kılıç' },
];

const SHIELD_VISUAL_VARIANTS = [
  { value: 'shield-oak-5', label: 'Meşe / Başlangıç Kalkanı' },
  { value: 'shield-steel-10', label: 'Çelik / Gümüş Kalkan' },
  { value: 'shield-emerald-20', label: 'Zümrüt / Rünik Kalkan' },
  { value: 'shield-gold-35', label: 'Altın Aegis Kalkanı' },
  { value: 'shield-celestial-50', label: 'Göksel Mitik Kalkan' },
];

export const AdminEquipmentManagerTab: React.FC<AdminEquipmentManagerTabProps> = ({
  actorId,
  actorEmail,
  actorName,
  gameWorldConfig,
  allProfiles,
  onRefreshCommercial,
}) => {
  const normalizedGw = useMemo(
    () => normalizeGameWorldConfig(gameWorldConfig),
    [gameWorldConfig]
  );

  const [deletedIds, setDeletedIds] = useState<string[]>(
    () => normalizedGw.deletedEquipmentIds || []
  );
  const [equipmentItems, setEquipmentItems] = useState<CharacterCatalogItem[]>(() =>
    mergeCharacterCatalog(normalizedGw.characterCatalog, normalizedGw.deletedEquipmentIds).filter(
      (i) => (i.slot === 'weapon' || i.slot === 'shield') && i.visualVariant !== 'none'
    )
  );
  const [manualGrants, setManualGrants] = useState<Record<string, string[]>>(
    () => normalizedGw.manualEquipmentGrants || {}
  );
  const [activeSlotFilter, setActiveSlotFilter] = useState<'weapon' | 'shield'>('weapon');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const students = useMemo(
    () =>
      allProfiles
        .filter((p) => p.role === 'student')
        .filter((p) => {
          const q = studentSearch.trim().toLowerCase();
          if (!q) return true;
          return (
            p.full_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)
          );
        }),
    [allProfiles, studentSearch]
  );

  const visibleEquipment = useMemo(
    () =>
      equipmentItems
        .filter((i) => i.slot === activeSlotFilter)
        .sort((a, b) => (a.milestoneTarget ?? 0) - (b.milestoneTarget ?? 0)),
    [equipmentItems, activeSlotFilter]
  );

  const updateItemField = (
    id: string,
    patch: Partial<CharacterCatalogItem>
  ) => {
    setEquipmentItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleAddItem = (slot: 'weapon' | 'shield') => {
    const isWeapon = slot === 'weapon';
    const existingMaxTarget = equipmentItems
      .filter((i) => i.slot === slot)
      .reduce((max, i) => Math.max(max, i.milestoneTarget || 0), 0);
    const nextTarget = isWeapon
      ? Math.max(10000, existingMaxTarget + 2500)
      : Math.max(100, existingMaxTarget + 25);
    const id = `${slot}-custom-${Date.now().toString(36)}`;
    const newItem: CharacterCatalogItem = {
      id,
      slot,
      genderTarget: 'all',
      name: isWeapon
        ? `${nextTarget.toLocaleString('tr-TR')} Soru Kılıcı`
        : `${nextTarget.toLocaleString('tr-TR')} Deneme Kalkanı`,
      description: isWeapon
        ? `Özel Sezon Eşiği — Toplam ${nextTarget.toLocaleString('tr-TR')} doğrulanmış soru ile açılır.`
        : `Özel Sezon Eşiği — Toplam ${nextTarget.toLocaleString('tr-TR')} tamamlanmış deneme ile açılır.`,
      priceXp: 0,
      rarity: 'mitik',
      unlockType: 'milestone',
      milestoneMetric: isWeapon ? 'solved_questions' : 'completed_exams',
      milestoneTarget: nextTarget,
      active: true,
      accentColor: isWeapon ? '#F59E0B' : '#10B981',
      secondaryColor: '#0F172A',
      visualVariant: isWeapon ? 'sword-celestial-5000' : 'shield-celestial-50',
      materialFinish: 'celestial',
      sortOrder: 900 + equipmentItems.length,
    };
    setActiveSlotFilter(slot);
    setEquipmentItems((prev) => [...prev, newItem]);
  };

  const handleDeleteItem = (id: string) => {
    setEquipmentItems((prev) => prev.filter((item) => item.id !== id));
    setDeletedIds((prev) => Array.from(new Set([...prev, id])));
  };

  const handleToggleStudentGrant = (studentId: string, itemId: string) => {
    setManualGrants((prev) => {
      const current = new Set(prev[studentId] || []);
      if (current.has(itemId)) {
        current.delete(itemId);
      } else {
        current.add(itemId);
      }
      const next = { ...prev };
      if (current.size === 0) {
        delete next[studentId];
      } else {
        next[studentId] = Array.from(current);
      }
      return next;
    });
  };

  const handleSaveAllLive = async () => {
    setSaving(true);
    setBanner(null);
    try {
      // Merge edited swords & shields back into full character catalog preserving all non-equipment cosmetics
      const baseCatalog = mergeCharacterCatalog(
        normalizedGw.characterCatalog,
        deletedIds
      );
      const nonEquipment = baseCatalog.filter(
        (i) => (i.slot !== 'weapon' && i.slot !== 'shield') || i.visualVariant === 'none'
      );
      const mergedCatalog = [...nonEquipment, ...equipmentItems];

      const nextGw: GameWorldConfig = {
        ...normalizedGw,
        characterCatalog: mergedCatalog,
        deletedEquipmentIds: deletedIds,
        manualEquipmentGrants: manualGrants,
        updatedAt: new Date().toISOString(),
        updatedBy: actorEmail,
      };

      const saveRes = await saveGameWorldConfigByAdmin({
        actorId,
        actorEmail,
        actorName,
        previousConfig: normalizedGw,
        nextConfig: nextGw,
        reason: 'Süper Yönetici Kılıç & Kalkan kataloğu ve manuel öğrenci yetkileri güncellendi.',
        changedSectionLabels: ['Kılıç & Kalkan Yönetimi'],
        affectedStudentsCount: allProfiles.filter((p) => p.role === 'student' && !p.is_suspended)
          .length,
        affectedCoachesCount: allProfiles.filter((p) => p.role === 'coach' && !p.is_suspended)
          .length,
      });

      // Also push immediately to Express live sync endpoint so open student sessions see changes live
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (token) {
        await fetch('/api/equipment/catalog', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            items: equipmentItems,
            deletedEquipmentIds: deletedIds,
            manualEquipmentGrants: manualGrants,
          }),
        }).catch(() => {});
      }

      if (!saveRes.ok) {
        setBanner({
          type: 'error',
          text: saveRes.error || 'Kılıç & Kalkan ayarları kaydedilemedi.',
        });
      } else {
        await onRefreshCommercial();
        setBanner({
          type: 'success',
          text: 'Kılıç & Kalkan kataloğu ve öğrenci manuel yetkileri canlı olarak yayınlandı.',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const selectedStudent = students.find((s) => s.id === selectedStudentId) || null;
  const selectedStudentGrants = selectedStudent ? manualGrants[selectedStudent.id] || [] : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E] uppercase tracking-wider">
            <Swords className="w-3.5 h-3.5" />
            <span>KILIÇ &amp; KALKAN YÖNETİMİ · CANLI SENKRONİZASYON</span>
          </div>
          <h3 className="text-lg font-extrabold text-[#111827] mt-1">
            Soru Kılıçları, Deneme Kalkanları ve Öğrenci Manuel Yetki Merkezi
          </h3>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Ad, alt başlık, nadirlik, soru/deneme hedef eşiği, görsel tema ve aktif/pasif durumlarını düzenleyin. Kaydedilen değişiklikler yeniden dağıtım gerekmeden öğrencilerin Kahraman Merkezine anında yansır.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleAddItem('weapon')}
            className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" /> Yeni Kılıç Ekle
          </button>
          <button
            type="button"
            onClick={() => handleAddItem('shield')}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" /> Yeni Kalkan Ekle
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAllLive()}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition"
          >
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Canlı Kaydet &amp; Yayınla
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-bold flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Slot Tabs */}
      <div className="inline-flex bg-[#F3F4F6] p-1 rounded-2xl border border-[#E5E7EB] gap-1">
        <button
          type="button"
          onClick={() => setActiveSlotFilter('weapon')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
            activeSlotFilter === 'weapon'
              ? 'bg-white text-[#111827] shadow-xs'
              : 'text-[#6B7280]'
          }`}
        >
          <Swords className="w-3.5 h-3.5 text-amber-600" />
          Soru Kılıçları ({equipmentItems.filter((i) => i.slot === 'weapon').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSlotFilter('shield')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
            activeSlotFilter === 'shield'
              ? 'bg-white text-[#111827] shadow-xs'
              : 'text-[#6B7280]'
          }`}
        >
          <Shield className="w-3.5 h-3.5 text-emerald-600" />
          Deneme Kalkanları ({equipmentItems.filter((i) => i.slot === 'shield').length})
        </button>
      </div>

      {/* Equipment Catalog Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {visibleEquipment.map((item) => {
          const isWeapon = item.slot === 'weapon';
          const visualOptions = isWeapon ? WEAPON_VISUAL_VARIANTS : SHIELD_VISUAL_VARIANTS;
          const rarityMeta = CHARACTER_RARITY_META[item.rarity];
          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border p-4 space-y-3 transition ${
                item.active ? 'border-[#E5E7EB]' : 'border-slate-200 opacity-70 bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-slate-300"
                    style={{ backgroundColor: item.accentColor }}
                  />
                  <span className="text-xs font-mono text-slate-500 truncate">{item.id}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${rarityMeta.badgeClass}`}>
                    {rarityMeta.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#111827] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.active}
                      onChange={(e) => updateItemField(item.id, { active: e.target.checked })}
                      className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    Aktif
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    title="Öğeyi Katalogdan Sil"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Adı</label>
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => updateItemField(item.id, { name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Hedef Eşiği ({isWeapon ? 'Çözülen Soru' : 'Tamamlanan Deneme'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={item.milestoneTarget ?? 1}
                    onChange={(e) =>
                      updateItemField(item.id, {
                        milestoneTarget: Math.max(1, Math.round(Number(e.target.value) || 1)),
                        milestoneMetric: isWeapon ? 'solved_questions' : 'completed_exams',
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-[#111827] tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Alt Başlık &amp; Açıklama
                  </label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => updateItemField(item.id, { description: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nadirlik</label>
                  <select
                    value={item.rarity}
                    onChange={(e) =>
                      updateItemField(item.id, { rarity: e.target.value as BadgeRarity })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#111827] bg-white"
                  >
                    {RARITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    3D / 2D Görsel Teması
                  </label>
                  <select
                    value={item.visualVariant}
                    onChange={(e) => updateItemField(item.id, { visualVariant: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#111827] bg-white"
                  >
                    {visualOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Materyal Kaplama
                  </label>
                  <select
                    value={item.materialFinish || 'metallic'}
                    onChange={(e) =>
                      updateItemField(item.id, {
                        materialFinish: e.target.value as CosmeticMaterialFinish,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#111827] bg-white"
                  >
                    {FINISH_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Ana Renk</label>
                    <input
                      type="color"
                      value={item.accentColor || '#0F766E'}
                      onChange={(e) => updateItemField(item.id, { accentColor: e.target.value })}
                      className="w-full h-8 rounded-lg border border-slate-200 cursor-pointer"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">İkincil Renk</label>
                    <input
                      type="color"
                      value={item.secondaryColor || '#0F172A'}
                      onChange={(e) => updateItemField(item.id, { secondaryColor: e.target.value })}
                      className="w-full h-8 rounded-lg border border-slate-200 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Manual Student Equipment Override Panel */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-[#111827] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0F766E]" />
              Öğrenci Bazlı Manuel Kılıç &amp; Kalkan Yetkisi (Test / Özel Ödül)
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Seçili öğrenci için soru veya deneme eşiği tamamlanmadan belirli kılıç veya kalkanı manuel olarak açın ya da geri alın.
            </p>
          </div>
          <input
            type="text"
            value={studentSearch}
            onChange={(e) => setStudentSearch(e.target.value)}
            placeholder="Öğrenci adı veya e-posta ara..."
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111827] w-full sm:w-64"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
          <div className="border border-slate-200 rounded-2xl max-h-64 overflow-y-auto divide-y divide-slate-100">
            {students.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">Öğrenci bulunamadı.</div>
            ) : (
              students.map((st) => {
                const count = (manualGrants[st.id] || []).length;
                const isSelected = st.id === selectedStudentId;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStudentId(st.id)}
                    className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition ${
                      isSelected ? 'bg-[#0F766E]/10 text-[#0F766E]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#111827] truncate">{st.full_name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{st.email}</div>
                    </div>
                    {count > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-extrabold shrink-0">
                        +{count} Açık
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="border border-slate-200 rounded-2xl p-4 bg-[#F8FAFC]">
            {!selectedStudent ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 py-8">
                Soldan bir öğrenci seçerek manuel kılıç veya kalkan yetkisi tanımlayabilirsiniz.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-extrabold text-[#111827]">
                      {selectedStudent.full_name}
                    </div>
                    <div className="text-[11px] text-slate-500">{selectedStudent.email}</div>
                  </div>
                  <span className="text-[11px] font-bold text-[#0F766E]">
                    Değişiklikten sonra &ldquo;Canlı Kaydet &amp; Yayınla&rdquo; butonuna basın
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {equipmentItems.map((eq) => {
                    const granted = selectedStudentGrants.includes(eq.id);
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => handleToggleStudentGrant(selectedStudent.id, eq.id)}
                        className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          granted
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{eq.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {eq.slot === 'weapon' ? 'Soru Kılıcı' : 'Deneme Kalkanı'} · Hedef:{' '}
                            {(eq.milestoneTarget || 0).toLocaleString('tr-TR')}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold inline-flex items-center gap-1 shrink-0 ${
                            granted
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Unlock className="w-3 h-3" /> {granted ? 'Açık' : 'Kilidi Aç'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
