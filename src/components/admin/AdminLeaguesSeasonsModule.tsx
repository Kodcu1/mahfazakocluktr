import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  CheckCircle2,
  Plus,
  Save,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  AdminManagedProfile,
  LeagueIconKey,
  LeagueSeasonConfig,
  LeagueStageConfig,
  SeasonArchiveSnapshot,
  SeasonConfig,
  XpTransaction,
} from '../../types';
import {
  computeActiveSeasonScore,
  DEFAULT_LEAGUE_SEASON_CONFIG,
  resolveLeagueForXp,
  sortActiveLeagues,
} from '../../config/leagueAndXpConfig';
import { saveLeagueSeasonConfigByAdmin } from '../../services/commercialService';
import { LeagueCrestSvg } from '../common/LeagueCrests';

interface AdminLeaguesSeasonsModuleProps {
  actorId: string;
  actorEmail: string;
  actorName: string;
  config?: LeagueSeasonConfig;
  allProfiles: AdminManagedProfile[];
  adminXpTransactions?: XpTransaction[];
  onRefreshCommercial: () => Promise<void>;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

const ICON_OPTIONS: Array<{ value: LeagueIconKey; label: string }> = [
  { value: 'shield', label: 'Kalkan' },
  { value: 'award', label: 'Madalya' },
  { value: 'trophy', label: 'Kupa' },
  { value: 'gem', label: 'Elmas' },
  { value: 'sparkles', label: 'Yıldız' },
  { value: 'flame', label: 'Alev' },
  { value: 'crown', label: 'Taç' },
];

export function AdminLeaguesSeasonsModule({
  actorId,
  actorEmail,
  actorName,
  config = DEFAULT_LEAGUE_SEASON_CONFIG,
  allProfiles,
  adminXpTransactions = [],
  onRefreshCommercial,
  onFeedback,
}: AdminLeaguesSeasonsModuleProps) {
  const [draft, setDraft] = useState<LeagueSeasonConfig>(config);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [archivingSeason, setArchivingSeason] = useState(false);
  const [saveReason, setSaveReason] = useState('');
  const [editingLeagueId, setEditingLeagueId] = useState<string | null>(null);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);

  useEffect(() => {
    if (!dirty) {
      setDraft(config);
    }
  }, [config, dirty]);

  const students = useMemo(
    () => allProfiles.filter((p) => p.role === 'student'),
    [allProfiles]
  );

  const orderedLeagues = useMemo(
    () => [...draft.leagues].sort((a, b) => a.sortOrder - b.sortOrder || a.minXp - b.minXp),
    [draft.leagues]
  );

  const activeLeagues = useMemo(
    () => sortActiveLeagues(draft.leagues),
    [draft.leagues]
  );

  const distributionByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    students.forEach((st) => {
      const matched = resolveLeagueForXp(st.earned_xp_total || 0, activeLeagues);
      counts.set(matched.name, (counts.get(matched.name) || 0) + 1);
    });
    return counts;
  }, [students, activeLeagues]);

  const activeSeason = useMemo(
    () =>
      draft.seasons.find((s) => s.id === draft.activeSeasonId) ||
      draft.seasons.find((s) => s.status === 'active') ||
      draft.seasons[0] ||
      null,
    [draft.seasons, draft.activeSeasonId]
  );

  const updateLeague = (id: string, patch: Partial<LeagueStageConfig>) => {
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      leagues: prev.leagues.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const handleAddLeague = () => {
    const nextOrder = orderedLeagues.length + 1;
    const lastMax = orderedLeagues[orderedLeagues.length - 1]?.minXp ?? 0;
    const newLeague: LeagueStageConfig = {
      id: `league-custom-${Date.now()}`,
      name: `Yeni Lig ${nextOrder}`,
      worldTitle: 'Özel Lig Kademesi',
      description: 'Yönetici tarafından tanımlanan akademik lig kademesi.',
      iconName: 'trophy',
      accentColor: '#0F766E',
      sortOrder: nextOrder,
      minXp: lastMax + 5000,
      maxXp: null,
      promotionRule: `${lastMax + 5000} Toplam XP eşiğiyle açılır.`,
      demotionRule: 'Kazanılmış toplam XP korunur.',
      rewardLabel: 'Özel Lig Rozeti',
      active: true,
    };
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      leagues: [...prev.leagues, newLeague],
    }));
    setEditingLeagueId(newLeague.id);
  };

  const updateSeason = (id: string, patch: Partial<SeasonConfig>) => {
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      seasons: prev.seasons.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddSeason = () => {
    const nowYear = new Date().getFullYear();
    const nextNum = draft.seasons.length + 1;
    const newSeason: SeasonConfig = {
      id: `season-${Date.now()}`,
      seasonNumber: nextNum,
      name: `Sezon ${nextNum}: ${nowYear} Akademik Dönem`,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: `${nowYear}-12-31`,
      status: 'upcoming',
      rankingScope: 'weekly_xp',
      promotionTopCount: 3,
      demotionBottomCount: 2,
      description: 'Yeni dönem lig sıralaması ve sezon takibi.',
    };
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      seasons: [newSeason, ...prev.seasons],
    }));
  };

  const seasonArchivePreview = useMemo(() => {
    if (!activeSeason) return null;
    const txByUser = new Map<string, XpTransaction[]>();
    adminXpTransactions.forEach((tx) => {
      const uid = tx.user_id || '';
      if (!uid) return;
      const arr = txByUser.get(uid) || [];
      arr.push(tx);
      txByUser.set(uid, arr);
    });

    const scored = students.map((st) => {
      const stTx = txByUser.get(st.id) || [];
      const { seasonScore, verifiedTxCount } = computeActiveSeasonScore(stTx, activeSeason);
      const effectiveScore =
        verifiedTxCount > 0
          ? seasonScore
          : activeSeason.rankingScope === 'earned_xp_total'
          ? st.earned_xp_total || 0
          : st.weekly_xp || 0;
      const league = resolveLeagueForXp(st.earned_xp_total || 0, activeLeagues);
      return {
        studentId: st.id,
        fullName: st.full_name,
        examSummary: `${st.exam_type || 'YKS'}${st.ayt_field ? ` · ${st.ayt_field}` : ''}`,
        leagueName: league.name,
        seasonScore: effectiveScore,
        earnedXpTotal: st.earned_xp_total || 0,
      };
    });
    scored.sort((a, b) => b.seasonScore - a.seasonScore || b.earnedXpTotal - a.earnedXpTotal);
    const nextUpcoming = draft.seasons.find(
      (s) => s.id !== activeSeason.id && s.status === 'upcoming'
    );
    return {
      totalParticipants: students.length,
      topThree: scored.slice(0, 3),
      nextSeasonName: nextUpcoming?.name || `Sezon ${draft.seasons.length + 1}: Yeni Akademik Dönem`,
    };
  }, [activeSeason, adminXpTransactions, students, activeLeagues, draft.seasons]);

  const handleArchiveAndAdvanceSeason = async () => {
    if (!activeSeason || archivingSeason || saving) return;
    setConfirmArchiveOpen(false);
    setArchivingSeason(true);
    try {
      const txByUser = new Map<string, XpTransaction[]>();
      adminXpTransactions.forEach((tx) => {
        const uid = tx.user_id || '';
        if (!uid) return;
        const arr = txByUser.get(uid) || [];
        arr.push(tx);
        txByUser.set(uid, arr);
      });

      const scored = students.map((st) => {
        const stTx = txByUser.get(st.id) || [];
        const { seasonScore, verifiedTxCount } = computeActiveSeasonScore(stTx, activeSeason);
        const effectiveScore =
          verifiedTxCount > 0
            ? seasonScore
            : activeSeason.rankingScope === 'earned_xp_total'
            ? st.earned_xp_total || 0
            : st.weekly_xp || 0;
        const league = resolveLeagueForXp(st.earned_xp_total || 0, activeLeagues);
        return {
          studentId: st.id,
          fullName: st.full_name,
          examSummary: `${st.exam_type || 'YKS'}${st.ayt_field ? ` · ${st.ayt_field}` : ''}`,
          leagueName: league.name,
          seasonScore: effectiveScore,
          earnedXpTotal: st.earned_xp_total || 0,
        };
      });

      scored.sort((a, b) => b.seasonScore - a.seasonScore || b.earnedXpTotal - a.earnedXpTotal);

      const snapshot: SeasonArchiveSnapshot = {
        seasonId: activeSeason.id,
        seasonName: activeSeason.name,
        archivedAt: new Date().toISOString(),
        startDate: activeSeason.startDate,
        endDate: activeSeason.endDate,
        topStudents: scored.slice(0, 10).map((s, idx) => ({
          ...s,
          rank: idx + 1,
        })),
        totalParticipants: students.length,
      };

      const nextUpcoming = draft.seasons.find(
        (s) => s.id !== activeSeason.id && s.status === 'upcoming'
      );

      let updatedSeasons = draft.seasons.map((s) =>
        s.id === activeSeason.id ? { ...s, status: 'archived' as const } : s
      );
      let nextActiveId = nextUpcoming?.id || '';

      if (nextUpcoming) {
        updatedSeasons = updatedSeasons.map((s) =>
          s.id === nextUpcoming.id ? { ...s, status: 'active' as const } : s
        );
      } else {
        const nextNum = draft.seasons.length + 1;
        const todayStr = new Date().toISOString().slice(0, 10);
        const endDt = new Date();
        endDt.setDate(endDt.getDate() + 56);
        const createdSeason: SeasonConfig = {
          id: `season-${Date.now()}`,
          seasonNumber: nextNum,
          name: `Sezon ${nextNum}: Yeni Akademik Dönem`,
          startDate: todayStr,
          endDate: endDt.toISOString().slice(0, 10),
          status: 'active',
          rankingScope: activeSeason.rankingScope || 'weekly_xp',
          promotionTopCount: activeSeason.promotionTopCount ?? 3,
          demotionBottomCount: activeSeason.demotionBottomCount ?? 2,
          description: `${activeSeason.name} sonrasında açılan yeni 8 haftalık sezon.`,
        };
        updatedSeasons = [createdSeason, ...updatedSeasons];
        nextActiveId = createdSeason.id;
      }

      const nextConfig: LeagueSeasonConfig = {
        ...draft,
        seasons: updatedSeasons,
        activeSeasonId: nextActiveId,
        seasonArchive: [snapshot, ...(draft.seasonArchive || [])],
      };

      setDraft(nextConfig);
      const res = await saveLeagueSeasonConfigByAdmin({
        actorId,
        actorEmail,
        actorName,
        config: nextConfig,
        reason: `Sezon arşivlendi ve yeni sezona geçildi: ${activeSeason.name}`,
      });

      if (!res.ok) {
        setDirty(true);
        onFeedback({
          type: 'error',
          text: res.error || 'Sezon arşivi veritabanına kaydedilemedi.',
        });
        return;
      }
      setDirty(false);
      onFeedback({
        type: 'success',
        text: `${activeSeason.name} arşive alındı ve yeni aktif sezona geçildi.`,
      });
      await onRefreshCommercial();
    } finally {
      setArchivingSeason(false);
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    const res = await saveLeagueSeasonConfigByAdmin({
      actorId,
      actorEmail,
      actorName,
      config: draft,
      reason: saveReason.trim() || 'Süper Yönetici lig ve sezon güncellemesi',
    });
    setSaving(false);
    if (!res.ok) {
      onFeedback({
        type: 'error',
        text: res.error || 'Lig ve sezon yapılandırması kaydedilemedi.',
      });
      return;
    }
    setDirty(false);
    setSaveReason('');
    onFeedback({
      type: 'success',
      text: 'Lig kademeleri ve aktif sezon yapılandırması Supabase üzerine kaydedildi.',
    });
    await onRefreshCommercial();
  };

  return (
    <div className="space-y-6">
      {/* Header & Save Bar */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#0F766E] flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-[#D97706]" />
            Merkezi Lig & Sezon Yönetimi
          </div>
          <h3 className="text-xl font-extrabold text-[#111827]">
            Lig Kademeleri, Eşik Kuralları ve Akademik Sezonlar
          </h3>
          <p className="text-xs text-[#6B7280] max-w-2xl">
            Burada yapılan değişiklikler öğrenci ve koç panellerindeki lig haritası ile sıralamalara anında yansır. Mevcut öğrencilerin geçmiş XP ve lig kayıtları asla silinmez.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <input
            type="text"
            value={saveReason}
            onChange={(e) => setSaveReason(e.target.value)}
            placeholder="Değişiklik notu (audit log)..."
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveConfig()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Kaydediliyor...' : dirty ? 'Değişiklikleri Kaydet *' : 'Yapılandırmayı Kaydet'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-xs text-[#6B7280]">Aktif Lig Kademesi</div>
          <div className="text-2xl font-extrabold text-[#111827] mt-1">
            {activeLeagues.length} / {draft.leagues.length}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Yayında olan ligler</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-xs text-[#6B7280]">Aktif Sezon</div>
          <div className="text-sm font-extrabold text-[#0F766E] mt-1 truncate">
            {activeSeason?.name || 'Sezon seçilmedi'}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            {activeSeason ? `${activeSeason.startDate} – ${activeSeason.endDate}` : '—'}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-xs text-[#6B7280] flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#0F766E]" />
            Kayıtlı Öğrenci
          </div>
          <div className="text-2xl font-extrabold text-[#111827] mt-1">{students.length}</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Canlı dağılıma dahil</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-xs text-[#6B7280]">Son Güncelleme</div>
          <div className="text-sm font-bold text-[#111827] mt-1 truncate">
            {draft.updatedBy || 'Sistem Varsayılanı'}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            {draft.updatedAt
              ? new Date(draft.updatedAt).toLocaleDateString('tr-TR')
              : 'Henüz özelleştirilmedi'}
          </div>
        </div>
      </div>

      {/* SECTION 1: LEAGUES CRUD */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Lig Kademeleri ve XP Eşikleri ({orderedLeagues.length})
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Her ligin adını, dünyasını, XP aralığını, yükselme/düşme kurallarını ve aktiflik durumunu düzenleyin.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddLeague}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" /> Yeni Lig Kademesi Ekle
          </button>
        </div>

        <div className="space-y-3">
          {orderedLeagues.map((lg) => {
            const isEditing = editingLeagueId === lg.id;
            const studentCount = distributionByLeague.get(lg.name) || 0;
            return (
              <div
                key={lg.id}
                className={`rounded-2xl border p-4 space-y-3 transition ${
                  lg.active
                    ? 'bg-[#F9FAFB] border-[#E5E7EB]'
                    : 'bg-white border-dashed border-[#D1D5DB] opacity-75'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center shrink-0">
                      <LeagueCrestSvg
                        leagueName={lg.name}
                        accentColor={lg.accentColor}
                        size="sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-[#111827]">
                          #{lg.sortOrder} {lg.name}
                        </span>
                        <span className="text-xs text-[#0F766E] font-semibold">
                          · {lg.worldTitle}
                        </span>
                        <span className="text-xs text-[#6B7280] tabular-nums">
                          · {lg.minXp}
                          {lg.maxXp !== null ? ` – ${lg.maxXp} XP` : '+ XP'}
                        </span>
                        <span className="text-xs font-semibold text-[#111827] tabular-nums">
                          · {studentCount} öğrenci
                        </span>
                      </div>
                      <div className="text-xs text-[#6B7280] truncate mt-0.5">
                        {lg.description}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB]">
                      <input
                        type="checkbox"
                        checked={lg.active}
                        onChange={(e) => updateLeague(lg.id, { active: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      Aktif
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditingLeagueId(isEditing ? null : lg.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-xs font-bold text-[#111827] transition"
                    >
                      {isEditing ? 'Kapat' : 'Düzenle'}
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="pt-3 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Lig Adı</label>
                      <input
                        type="text"
                        value={lg.name}
                        onChange={(e) => updateLeague(lg.id, { name: e.target.value })}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Dünya Başlığı</label>
                      <input
                        type="text"
                        value={lg.worldTitle}
                        onChange={(e) => updateLeague(lg.id, { worldTitle: e.target.value })}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Sıra</label>
                      <input
                        type="number"
                        min={1}
                        value={lg.sortOrder}
                        onChange={(e) =>
                          updateLeague(lg.id, {
                            sortOrder: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-[#111827] mb-1">İkon</label>
                        <select
                          value={lg.iconName}
                          onChange={(e) =>
                            updateLeague(lg.id, { iconName: e.target.value as LeagueIconKey })
                          }
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827]"
                        >
                          {ICON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-[#111827] mb-1">Renk</label>
                        <input
                          type="color"
                          value={lg.accentColor}
                          onChange={(e) => updateLeague(lg.id, { accentColor: e.target.value })}
                          className="w-full h-[36px] rounded-xl border border-[#E5E7EB] bg-white p-1"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Minimum XP</label>
                      <input
                        type="number"
                        min={0}
                        value={lg.minXp}
                        onChange={(e) =>
                          updateLeague(lg.id, { minXp: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">
                        Maksimum XP (Boş = Sınırsız)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={lg.maxXp ?? ''}
                        placeholder="Sınırsız"
                        onChange={(e) =>
                          updateLeague(lg.id, {
                            maxXp:
                              e.target.value === ''
                                ? null
                                : Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#111827] mb-1">Aşama Ödülü</label>
                      <input
                        type="text"
                        value={lg.rewardLabel}
                        onChange={(e) => updateLeague(lg.id, { rewardLabel: e.target.value })}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">
                        Min. Katılım Sezon Puanı
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={lg.minParticipationScore ?? 0}
                        onChange={(e) =>
                          updateLeague(lg.id, {
                            minParticipationScore: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#111827] mb-1">Açıklama</label>
                      <input
                        type="text"
                        value={lg.description}
                        onChange={(e) => updateLeague(lg.id, { description: e.target.value })}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Terfi Kuralı</label>
                      <input
                        type="text"
                        value={lg.promotionRule}
                        onChange={(e) => updateLeague(lg.id, { promotionRule: e.target.value })}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Düşme Kuralı</label>
                      <input
                        type="text"
                        value={lg.demotionRule}
                        onChange={(e) => updateLeague(lg.id, { demotionRule: e.target.value })}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2: SEASONS MANAGEMENT */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0F766E]" />
              Sezon Yönetimi ({draft.seasons.length})
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Aktif sezonu belirleyin, tarih aralığını ve sıralama ölçütünü yönetin.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeSeason && (
              <button
                type="button"
                disabled={archivingSeason || saving}
                onClick={() => setConfirmArchiveOpen(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 transition"
              >
                <Archive className="w-4 h-4 text-[#D97706]" />
                {archivingSeason ? 'Arşivleniyor...' : 'Sezonu Arşivle & Yeni Sezona Geç'}
              </button>
            )}
            <button
              type="button"
              onClick={handleAddSeason}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" /> Yeni Sezon Oluştur
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {draft.seasons.map((season) => {
            const isSelectedActive = draft.activeSeasonId === season.id;
            return (
              <div
                key={season.id}
                className={`rounded-2xl border p-4 space-y-3 text-xs ${
                  isSelectedActive
                    ? 'bg-[#F0FDFA] border-[#0F766E]'
                    : 'bg-[#F9FAFB] border-[#E5E7EB]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={season.name}
                    onChange={(e) => updateSeason(season.id, { name: e.target.value })}
                    className="font-extrabold text-sm text-[#111827] bg-transparent border-b border-transparent focus:border-[#0F766E] focus:outline-none flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setDirty(true);
                      setDraft((prev) => ({
                        ...prev,
                        activeSeasonId: season.id,
                        seasons: prev.seasons.map((s) =>
                          s.id === season.id
                            ? { ...s, status: 'active' }
                            : s.status === 'active'
                            ? { ...s, status: 'archived' }
                            : s
                        ),
                      }));
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl font-bold inline-flex items-center gap-1 transition ${
                      isSelectedActive
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-white border border-[#E5E7EB] text-[#111827] hover:border-[#0F766E]'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isSelectedActive ? 'Aktif Sezon' : 'Aktif Yap'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[#6B7280] font-semibold mb-1">Başlangıç</label>
                    <input
                      type="date"
                      value={season.startDate}
                      onChange={(e) => updateSeason(season.id, { startDate: e.target.value })}
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[#6B7280] font-semibold mb-1">Bitiş</label>
                    <input
                      type="date"
                      value={season.endDate}
                      onChange={(e) => updateSeason(season.id, { endDate: e.target.value })}
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[#6B7280] font-semibold mb-1">Durum</label>
                    <select
                      value={season.status}
                      onChange={(e) =>
                        updateSeason(season.id, {
                          status: e.target.value as SeasonConfig['status'],
                        })
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827]"
                    >
                      <option value="active">Aktif</option>
                      <option value="upcoming">Planlanan</option>
                      <option value="archived">Arşivlendi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#6B7280] font-semibold mb-1">Sıralama Ölçütü</label>
                    <select
                      value={season.rankingScope}
                      onChange={(e) =>
                        updateSeason(season.id, {
                          rankingScope: e.target.value as SeasonConfig['rankingScope'],
                        })
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827]"
                    >
                      <option value="weekly_xp">Haftalık XP</option>
                      <option value="earned_xp_total">Toplam Lig XP</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#6B7280] font-semibold mb-1">
                      Terfi Kotası (İlk N)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={season.promotionTopCount ?? 3}
                      onChange={(e) =>
                        updateSeason(season.id, {
                          promotionTopCount: Math.max(1, Number(e.target.value) || 3),
                        })
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[#6B7280] font-semibold mb-1">
                      Küme Düşme Kotası (Son N)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={season.demotionBottomCount ?? 2}
                      onChange={(e) =>
                        updateSeason(season.id, {
                          demotionBottomCount: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827] tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Sezon Notu</label>
                  <input
                    type="text"
                    value={season.description || ''}
                    onChange={(e) => updateSeason(season.id, { description: e.target.value })}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 3: SEASON ARCHIVE HISTORY */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#0F766E]" />
              Sezon Arşivi ({(draft.seasonArchive || []).length})
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Tamamlanan sezonların derece listeleri kalıcı olarak saklanır ve öğrenci kalıcı XP bakiyesi korunur.
            </p>
          </div>
        </div>

        {!draft.seasonArchive || draft.seasonArchive.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-[#E5E7EB] bg-[#F9FAFB] text-center text-xs text-[#6B7280]">
            Henüz arşivlenmiş bir sezon bulunmuyor. Aktif sezon tamamlandığında &ldquo;Sezonu Arşivle &amp; Yeni Sezona Geç&rdquo; ile özet oluşturabilirsiniz.
          </div>
        ) : (
          <div className="space-y-3">
            {draft.seasonArchive.map((snap) => (
              <div
                key={`${snap.seasonId}-${snap.archivedAt}`}
                className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-sm text-[#111827]">{snap.seasonName}</div>
                    <div className="text-[11px] text-[#6B7280] tabular-nums">
                      {snap.startDate} – {snap.endDate} · {snap.totalParticipants} Katılımcı · Arşiv:{' '}
                      {new Date(snap.archivedAt).toLocaleDateString('tr-TR')}
                    </div>
                  </div>
                </div>
                {snap.topStudents.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 tabular-nums">
                    {snap.topStudents.slice(0, 6).map((st) => (
                      <div
                        key={st.studentId}
                        className="p-2.5 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-extrabold text-[#D97706] shrink-0">#{st.rank}</span>
                          <LeagueCrestSvg leagueName={st.leagueName} size="xs" />
                          <div className="min-w-0">
                            <div className="font-bold text-[#111827] truncate">{st.fullName}</div>
                            <div className="text-[10px] text-[#6B7280] truncate">
                              {st.leagueName} · {st.examSummary}
                            </div>
                          </div>
                        </div>
                        <span className="font-extrabold text-[#0F766E] shrink-0">
                          {st.seasonScore} XP
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmArchiveOpen && activeSeason && seasonArchivePreview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E5E7EB] max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#D97706]">Sezon Geçişi Önizlemesi</div>
                <h4 className="text-lg font-extrabold text-[#111827] mt-0.5">
                  {activeSeason.name} Arşivlensin mi?
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setConfirmArchiveOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-bold text-[#6B7280]"
              >
                Kapat
              </button>
            </div>

            <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Arşivlenecek Sezon:</span>
                <strong className="text-[#111827]">{activeSeason.name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Açılacak Yeni Sezon:</span>
                <strong className="text-[#0F766E]">{seasonArchivePreview.nextSeasonName}</strong>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[#6B7280]">Katılımcı Öğrenci Sayısı:</span>
                <strong className="text-[#111827]">{seasonArchivePreview.totalParticipants}</strong>
              </div>
            </div>

            {seasonArchivePreview.topThree.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#111827]">Arşive Yazılacak İlk 3 Derece</div>
                {seasonArchivePreview.topThree.map((st, idx) => (
                  <div
                    key={st.studentId}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] tabular-nums"
                  >
                    <span className="font-bold text-[#111827]">
                      #{idx + 1} {st.fullName} ({st.leagueName})
                    </span>
                    <span className="font-extrabold text-[#0F766E]">{st.seasonScore} Puan</span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              Bu işlem öğrencilerin Kalıcı XP (Seviye) ve Ödül XP bakiyelerine dokunmaz. Mevcut
              sezon sıralaması kalıcı arşive kaydedilir ve yeni sezon sıralaması sıfırdan başlar.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmArchiveOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-bold text-[#111827]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={archivingSeason}
                onClick={() => void handleArchiveAndAdvanceSeason()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Archive className="w-4 h-4" />
                Onayla ve Yeni Sezona Geç
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
