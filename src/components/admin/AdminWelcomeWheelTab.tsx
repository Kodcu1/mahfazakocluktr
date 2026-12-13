import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  CheckCircle2,
  Eye,
  Gift,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  WelcomeCouponRecord,
  WelcomeWheelCampaign,
  WelcomeWheelFunnelStats,
  WelcomeWheelSegment,
} from '../../types';
import {
  DEFAULT_WELCOME_WHEEL_CAMPAIGN,
  DEFAULT_WELCOME_WHEEL_FUNNEL,
  normalizeWelcomeWheelCampaign,
  WELCOME_ELIGIBLE_PLAN_OPTIONS,
} from '../../config/welcomeWheelConfig';
import { supabase } from '../../lib/supabase';
import { WelcomeWheelModal } from '../WelcomeWheelModal';

export const AdminWelcomeWheelTab: React.FC = () => {
  const [draft, setDraft] = useState<WelcomeWheelCampaign>(() =>
    normalizeWelcomeWheelCampaign(DEFAULT_WELCOME_WHEEL_CAMPAIGN)
  );
  const [funnel, setFunnel] = useState<WelcomeWheelFunnelStats>(DEFAULT_WELCOME_WHEEL_FUNNEL);
  const [recentCoupons, setRecentCoupons] = useState<WelcomeCouponRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadFromServer = async () => {
    setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) return;
      const resp = await fetch('/api/admin/welcome-wheel', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const json = (await resp.json()) as {
        ok?: boolean;
        campaign?: WelcomeWheelCampaign;
        funnel?: WelcomeWheelFunnelStats;
        recentCoupons?: WelcomeCouponRecord[];
      };
      if (json.ok && json.campaign) {
        setDraft(normalizeWelcomeWheelCampaign(json.campaign));
        if (json.funnel) setFunnel(json.funnel);
        if (Array.isArray(json.recentCoupons)) setRecentCoupons(json.recentCoupons);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFromServer();
  }, []);

  const persistCampaign = async (next: WelcomeWheelCampaign, successText: string) => {
    setSaving(true);
    setBanner(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        setBanner({ type: 'error', text: 'Süper Yönetici oturumu doğrulanamadı.' });
        return;
      }
      const normalized = normalizeWelcomeWheelCampaign(next);
      const resp = await fetch('/api/admin/welcome-wheel', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ campaign: normalized }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        campaign?: WelcomeWheelCampaign;
        funnel?: WelcomeWheelFunnelStats;
        recentCoupons?: WelcomeCouponRecord[];
        error?: string;
      } | null;
      if (!resp.ok || !json?.ok) {
        setBanner({ type: 'error', text: json?.error || 'Kampanya kaydedilemedi.' });
        return;
      }
      if (json.campaign) setDraft(normalizeWelcomeWheelCampaign(json.campaign));
      if (json.funnel) setFunnel(json.funnel);
      if (Array.isArray(json.recentCoupons)) setRecentCoupons(json.recentCoupons);
      setBanner({ type: 'success', text: successText });
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeCoupon = async (code: string) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return;
    const resp = await fetch('/api/admin/welcome-wheel', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: 'revoke_coupon', code }),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      recentCoupons?: WelcomeCouponRecord[];
    } | null;
    if (resp.ok && json?.ok && Array.isArray(json.recentCoupons)) {
      setRecentCoupons(json.recentCoupons);
      setBanner({ type: 'success', text: `${code} kuponu iptal edildi.` });
    }
  };

  const updateSegment = (id: string, patch: Partial<WelcomeWheelSegment>) => {
    setDraft((prev) => ({
      ...prev,
      segments: prev.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const setDeterministicDefault = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      segments: prev.segments.map((s) => ({
        ...s,
        isDeterministicDefault: s.id === id,
      })),
    }));
  };

  const moveSegment = (index: number, delta: -1 | 1) => {
    setDraft((prev) => {
      const next = [...prev.segments];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return {
        ...prev,
        segments: next.map((s, idx) => ({ ...s, sortOrder: idx + 1 })),
      };
    });
  };

  const handleAddSegment = () => {
    const idx = draft.segments.length + 1;
    const seg: WelcomeWheelSegment = {
      id: `seg-custom-${Date.now().toString(36)}`,
      label: '%5 Yeni Kampanya İndirimi',
      shortLabel: '%5 İndirim',
      description: 'İlk ücretli üyelik siparişinde geçerli kampanya indirimi.',
      discountType: 'percent',
      discountValue: 5,
      minOrderTry: 2000,
      maxDiscountCapTry: 500,
      eligiblePlans: [],
      excludedPlans: ['student_free', 'coach_free'],
      validityHours: 72,
      totalIssuanceLimit: 500,
      weight: 10,
      color: '#0F766E',
      textColor: '#FFFFFF',
      isDeterministicDefault: false,
      active: true,
      sortOrder: idx,
    };
    setDraft((prev) => ({ ...prev, segments: [...prev.segments, seg] }));
  };

  const handleDeleteSegment = (id: string) => {
    if (draft.segments.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      segments: prev.segments
        .filter((s) => s.id !== id)
        .map((s, idx) => ({ ...s, sortOrder: idx + 1 })),
    }));
  };

  const toggleExcludedPlan = (seg: WelcomeWheelSegment, planId: string) => {
    const exists = seg.excludedPlans.includes(planId);
    const nextExcluded = exists
      ? seg.excludedPlans.filter((p) => p !== planId)
      : [...seg.excludedPlans, planId];
    updateSegment(seg.id, { excludedPlans: nextExcluded });
  };

  return (
    <div className="space-y-6">
      {/* Header & Lifecycle Controls */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E] uppercase tracking-wider">
            <Gift className="w-3.5 h-3.5" />
            <span>HOŞ GELDİN ÇARKI &amp; KAMPANYA YÖNETİMİ · v{draft.version}</span>
          </div>
          <h3 className="text-lg font-extrabold text-[#111827] mt-1">
            İlk Ziyaret Hoş Geldin Çarkı ve Sunucu Doğrulamalı Kupon Motoru
          </h3>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Varsayılan olarak hukuki uyumlu <strong>Sabit Hoş Geldin Modu (Deterministic)</strong> aktiftir. Ağırlıklı/Rastgele mod yalnızca MPİ / hukuki onay kutusu işaretlendiğinde açılır.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111827] text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <Eye className="w-3.5 h-3.5" /> Canlı Önizleme
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void persistCampaign(
                { ...draft, status: 'draft' },
                'Kampanya taslak olarak kaydedildi.'
              )
            }
            className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <Save className="w-3.5 h-3.5" /> Taslak Kaydet
          </button>
          {draft.status === 'published' ? (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistCampaign(
                  { ...draft, status: 'paused' },
                  'Hoş geldin çarkı duraklatıldı.'
                )
              }
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <PauseCircle className="w-3.5 h-3.5" /> Duraklat
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistCampaign(
                  { ...draft, enabled: true, status: 'published' },
                  'Hoş geldin çarkı canlı yayına alındı.'
                )
              }
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition"
            >
              <PlayCircle className="w-3.5 h-3.5" /> Yayınla
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void persistCampaign(draft, 'Hoş geldin çarkı ayarları kaydedildi.')
            }
            className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition"
          >
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Kaydet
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

      {/* Privacy-Conscious Funnel KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Gösterim', value: funnel.impressions, accent: 'text-[#0F172A]' },
          { label: 'Çevirme', value: funnel.spins, accent: 'text-[#0F766E]' },
          { label: 'Üretilen Kupon', value: funnel.couponsIssued, accent: 'text-amber-700' },
          { label: 'Kayıt Dönüşümü', value: funnel.registrationConversions, accent: 'text-emerald-700' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex flex-col justify-between"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {kpi.label}
            </div>
            <div className={`text-2xl font-black mt-1 tabular-nums ${kpi.accent}`}>
              {loading ? '—' : kpi.value.toLocaleString('tr-TR')}
            </div>
          </div>
        ))}
      </div>

      {/* Campaign Settings & Legal Compliance Gate */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <h4 className="text-sm font-extrabold text-[#111827]">
            Genel Kampanya Ayarları &amp; Hukuki Mod Kilidi
          </h4>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#111827] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              Çark Aktif
            </label>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                draft.status === 'published'
                  ? 'bg-emerald-100 text-emerald-800'
                  : draft.status === 'paused'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              Durum: {draft.status === 'published' ? 'Yayında' : draft.status === 'paused' ? 'Duraklatıldı' : 'Taslak'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Modal Başlığı</label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-[#111827]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Alt Başlık</label>
            <input
              type="text"
              value={draft.subtitle}
              onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111827]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Gösterim Gecikmesi (Saniye)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={draft.displayDelaySeconds}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  displayDelaySeconds: Math.max(1, Math.min(30, Number(e.target.value) || 3)),
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-[#111827] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Başlangıç Tarihi</label>
            <input
              type="date"
              value={draft.startsAt.slice(0, 10)}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  startsAt: `${e.target.value}T00:00:00.000Z`,
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111827]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Bitiş Tarihi</label>
            <input
              type="date"
              value={draft.endsAt.slice(0, 10)}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  endsAt: `${e.target.value}T23:59:59.000Z`,
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111827]"
            />
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Kampanya Aydınlatma / Koşul Metni
            </label>
            <textarea
              rows={2}
              value={draft.disclosureText}
              onChange={(e) => setDraft((p) => ({ ...p, disclosureText: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111827]"
            />
          </div>
        </div>

        {/* Legal Gate Panel */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-extrabold text-[#111827]">
                Hukuki Uyum Kilidi (Sabit Hoş Geldin vs. Ağırlıklı / Rastgele Mod)
              </div>
              <p className="text-slate-700 leading-relaxed">
                Türkiye mevzuatı uyarınca şans unsuruna dayalı çekiliş/çark kurguları MPİ iznine tabi olabilir. Varsayılan <strong>Sabit Hoş Geldin Modu</strong> tüm yeni ziyaretçilere seçili sabit hoş geldin avantajını tanımlar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#111827] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.legalClearanceConfirmed}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setDraft((p) => ({
                    ...p,
                    legalClearanceConfirmed: checked,
                    mode: checked ? p.mode : 'deterministic',
                  }));
                }}
                className="rounded border-amber-400 text-[#0F766E]"
              />
              MPİ / Hukuki Onay Doğrulandı
            </label>

            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 gap-1">
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, mode: 'deterministic' }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  draft.mode === 'deterministic'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-600'
                }`}
              >
                Sabit Hoş Geldin (Varsayılan)
              </button>
              <button
                type="button"
                disabled={!draft.legalClearanceConfirmed}
                onClick={() => setDraft((p) => ({ ...p, mode: 'weighted' }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  draft.mode === 'weighted' && draft.legalClearanceConfirmed
                    ? 'bg-[#0F172A] text-white'
                    : 'text-slate-400 disabled:cursor-not-allowed'
                }`}
              >
                Ağırlıklı / Rastgele Mod
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Reward Segments CRUD */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-[#111827]">
              Ödül Dilimleri ({draft.segments.length})
            </h4>
            <p className="text-xs text-slate-500">
              Yüzde (%) veya sabit TL indirimleri, minimum sepet tutarı, maksimum indirim tavanı (varsayılan 500 TL) ve hariç tutulan paketleri düzenleyin.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddSegment}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Yeni Dilim Ekle
          </button>
        </div>

        <div className="space-y-3">
          {draft.segments.map((seg, idx) => (
            <div
              key={seg.id}
              className="rounded-2xl border border-slate-200 p-4 bg-[#F8FAFC] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={seg.color}
                    onChange={(e) => updateSegment(seg.id, { color: e.target.value })}
                    className="w-6 h-6 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="text-xs font-extrabold text-[#0F172A]">
                    #{idx + 1} · {seg.label}
                  </span>
                  <label className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F766E] cursor-pointer ml-2">
                    <input
                      type="radio"
                      name="deterministic-default-seg"
                      checked={Boolean(seg.isDeterministicDefault)}
                      onChange={() => setDeterministicDefault(seg.id)}
                    />
                    Sabit Mod Ödülü
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 mr-2">
                    <input
                      type="checkbox"
                      checked={seg.active}
                      onChange={(e) => updateSegment(seg.id, { active: e.target.checked })}
                    />
                    Aktif
                  </label>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveSegment(idx, -1)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                    title="Yukarı Taşı"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draft.segments.length - 1}
                    onClick={() => moveSegment(idx, 1)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                    title="Aşağı Taşı"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={draft.segments.length <= 1}
                    onClick={() => handleDeleteSegment(seg.id)}
                    className="p-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 disabled:opacity-40"
                    title="Sil"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Ödül Başlığı</label>
                  <input
                    type="text"
                    value={seg.label}
                    onChange={(e) => updateSegment(seg.id, { label: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Çark Kısa Etiketi</label>
                  <input
                    type="text"
                    value={seg.shortLabel}
                    onChange={(e) => updateSegment(seg.id, { shortLabel: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">İndirim Tipi</label>
                  <select
                    value={seg.discountType}
                    onChange={(e) =>
                      updateSegment(seg.id, {
                        discountType: e.target.value as 'percent' | 'fixed_try',
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                  >
                    <option value="percent">Yüzde (%)</option>
                    <option value="fixed_try">Sabit TL</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    İndirim Değeri ({seg.discountType === 'percent' ? '%' : 'TL'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={seg.discountValue}
                    onChange={(e) =>
                      updateSegment(seg.id, { discountValue: Number(e.target.value) || 1 })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Min. Sipariş (TL)</label>
                  <input
                    type="number"
                    min={0}
                    value={seg.minOrderTry}
                    onChange={(e) =>
                      updateSegment(seg.id, { minOrderTry: Number(e.target.value) || 0 })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Maks. İndirim Tavanı (TL)</label>
                  <input
                    type="number"
                    min={50}
                    value={seg.maxDiscountCapTry}
                    onChange={(e) =>
                      updateSegment(seg.id, { maxDiscountCapTry: Number(e.target.value) || 500 })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Geçerlilik (Saat)</label>
                  <input
                    type="number"
                    min={6}
                    value={seg.validityHours}
                    onChange={(e) =>
                      updateSegment(seg.id, { validityHours: Number(e.target.value) || 72 })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Kontenjan / Ağırlık
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      title="Toplam Kupon Limiti"
                      value={seg.totalIssuanceLimit}
                      onChange={(e) =>
                        updateSegment(seg.id, {
                          totalIssuanceLimit: Number(e.target.value) || 100,
                        })
                      }
                      className="w-1/2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold tabular-nums"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      title="Ağırlık (Sadece Ağırlıklı Modda)"
                      disabled={draft.mode !== 'weighted'}
                      value={seg.weight}
                      onChange={(e) =>
                        updateSegment(seg.id, { weight: Number(e.target.value) || 10 })
                      }
                      className="w-1/2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold tabular-nums disabled:opacity-45"
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                  Hariç Tutulan Paketler (İşaretli paketlerde bu kupon çalışmaz):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WELCOME_ELIGIBLE_PLAN_OPTIONS.map((plan) => {
                    const excluded = seg.excludedPlans.includes(plan.id);
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => toggleExcludedPlan(seg, plan.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          excluded
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {excluded ? 'Hariç: ' : ''}
                        {plan.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Issued Coupons Table */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-extrabold text-[#111827]">
            Son Üretilen Hoş Geldin Kuponları ({recentCoupons.length})
          </h4>
          <button
            type="button"
            onClick={() => void loadFromServer()}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#111827] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Yenile
          </button>
        </div>

        {recentCoupons.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">
            Henüz üretilmiş hoş geldin kuponu bulunmuyor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2 pr-3">Kod</th>
                  <th className="py-2 pr-3">Avantaj</th>
                  <th className="py-2 pr-3">Durum</th>
                  <th className="py-2 pr-3">Son Geçerlilik</th>
                  <th className="py-2 pr-3">Kullanan</th>
                  <th className="py-2 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentCoupons.map((c) => (
                  <tr key={c.code}>
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#0F172A]">{c.code}</td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-700">{c.segmentLabel}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                          c.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : c.status === 'redeemed'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {c.status === 'active'
                          ? 'Aktif'
                          : c.status === 'redeemed'
                          ? 'Kullanıldı'
                          : c.status === 'revoked'
                          ? 'İptal'
                          : 'Süresi Doldu'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 tabular-nums">
                      {new Date(c.expiresAt).toLocaleString('tr-TR')}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {c.redeemedByEmail || '—'}
                    </td>
                    <td className="py-2.5 text-right">
                      {c.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeCoupon(c.code)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Ban className="w-3 h-3" /> İptal Et
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Live Preview Modal */}
      {previewOpen && (
        <WelcomeWheelModal
          previewCampaign={draft}
          onClosePreview={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
};
