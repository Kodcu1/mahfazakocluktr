import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Database,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  Save,
  Scale,
  Search,
  Upload,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  filterYokAtlasPrograms,
  parseBulkYokAtlasText,
  STARTER_YOKATLAS_PROGRAMS,
  YokAtlasProgram,
} from '../../config/targetDepartmentSimulatorConfig';
import {
  DEFAULT_LEGAL_AND_SHOPIER_SETTINGS,
  LegalAndShopierSettings,
  normalizeLegalAndShopierSettings,
  sanitizeShopierUrl,
  SHOPIER_CONFIGURABLE_PACKAGES,
} from '../../config/legalAndShopierConfig';

const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  [
    {
      yop_kodu: '101110356',
      university_name: 'Ankara Üniversitesi',
      university_type: 'Devlet',
      city: 'Ankara',
      department_name: 'Hukuk',
      score_type: 'EA',
      data_year: 2025,
      base_score: 470.25,
      base_rank: 3450,
      tyt_avg_net: 93.0,
      ayt_avg_net: 66.0,
      active: true,
    },
  ],
  null,
  2
);

const SAMPLE_CSV_TEMPLATE = [
  'yop_kodu,university_name,university_type,city,department_name,score_type,data_year,base_score,base_rank,tyt_avg_net,ayt_avg_net,active',
  '101110356,Ankara Üniversitesi,Devlet,Ankara,Hukuk,EA,2025,470.25,3450,93,66,true',
  '108410338,Orta Doğu Teknik Üniversitesi (ODTÜ),Devlet,Ankara,Bilgisayar Mühendisliği,SAY,2025,543.10,880,110.5,77,true',
].join('\n');

export const AdminYokAtlasAndLegalTab: React.FC = () => {
  const [activeSubPanel, setActiveSubPanel] = useState<'yokatlas' | 'legal-shopier'>('yokatlas');

  // YÖK Atlas state
  const [programs, setPrograms] = useState<YokAtlasProgram[]>(STARTER_YOKATLAS_PROGRAMS);
  const [previewSearch, setPreviewSearch] = useState('');
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkMode, setBulkMode] = useState<'merge' | 'replace'>('merge');
  const [uploadingBulk, setUploadingBulk] = useState(false);

  // Legal & Shopier state
  const [legalDraft, setLegalDraft] = useState<LegalAndShopierSettings>(
    DEFAULT_LEGAL_AND_SHOPIER_SETTINGS
  );
  const [shopierInputMap, setShopierInputMap] = useState<Record<string, string>>({});
  const [savingLegal, setSavingLegal] = useState(false);

  // Shared UI state
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [progResp, legalResp] = await Promise.all([
        fetch('/api/public/yokatlas-programs'),
        fetch('/api/public/legal-shopier-settings'),
      ]);

      if (progResp.ok) {
        const json = (await progResp.json()) as { ok?: boolean; programs?: YokAtlasProgram[] };
        if (json.ok && Array.isArray(json.programs) && json.programs.length > 0) {
          setPrograms(json.programs);
        }
      }

      if (legalResp.ok) {
        const json = (await legalResp.json()) as {
          ok?: boolean;
          settings?: Partial<LegalAndShopierSettings>;
        };
        if (json.ok && json.settings) {
          const normalized = normalizeLegalAndShopierSettings(json.settings);
          setLegalDraft(normalized);
          setShopierInputMap({ ...normalized.shopierLinksByPackageId });
        }
      }
    } catch {
      // keep current state
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const stats = useMemo(() => {
    const active = programs.filter((p) => p.active);
    return {
      total: active.length,
      ea: active.filter((p) => p.score_type === 'EA').length,
      say: active.filter((p) => p.score_type === 'SAY').length,
      soz: active.filter((p) => p.score_type === 'SÖZ').length,
    };
  }, [programs]);

  const previewList = useMemo(() => {
    return filterYokAtlasPrograms({
      programs,
      scoreType: 'ALL',
      query: previewSearch,
      universityType: 'ALL',
    }).slice(0, 30);
  }, [programs, previewSearch]);

  const bulkDryRun = useMemo(() => {
    if (!bulkRawText.trim()) return null;
    return parseBulkYokAtlasText(bulkRawText);
  }, [bulkRawText]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setBanner({ type: 'error', text: 'Dosya boyutu en fazla 4 MB olabilir.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setBulkRawText(text);
      setBanner(null);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleSubmitBulkUpload = async () => {
    setBanner(null);
    if (!bulkRawText.trim()) {
      setBanner({ type: 'error', text: 'Lütfen JSON veya CSV formatında YÖK Atlas verisi girin.' });
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      setBanner({ type: 'error', text: 'Süper Yönetici oturumu doğrulanamadı.' });
      return;
    }

    setUploadingBulk(true);
    try {
      const resp = await fetch('/api/admin/yokatlas-programs/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rawText: bulkRawText,
          mode: bulkMode,
        }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        insertedCount?: number;
        updatedCount?: number;
        skippedCount?: number;
        totalCount?: number;
        programs?: YokAtlasProgram[];
      } | null;

      if (!resp.ok || !json?.ok) {
        setBanner({
          type: 'error',
          text: json?.error || 'YÖK Atlas verileri yüklenemedi.',
        });
        return;
      }

      if (Array.isArray(json.programs)) {
        setPrograms(json.programs);
      }
      setBulkRawText('');
      setBanner({
        type: 'success',
        text: `YÖK Atlas verileri güncellendi: ${json.insertedCount || 0} yeni eklendi, ${
          json.updatedCount || 0
        } güncellendi (${json.totalCount || 0} aktif program).`,
      });
    } catch {
      setBanner({ type: 'error', text: 'Sunucu bağlantı hatası nedeniyle yükleme tamamlanamadı.' });
    } finally {
      setUploadingBulk(false);
    }
  };

  const handleSaveLegalAndShopier = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);

    // Client-side validation for non-empty Shopier URLs
    const cleanLinks: Record<string, string> = {};
    for (const [pkgId, rawUrl] of Object.entries(shopierInputMap)) {
      const trimmed = (rawUrl || '').trim();
      if (!trimmed) continue;
      const valid = sanitizeShopierUrl(trimmed);
      if (!valid) {
        setBanner({
          type: 'error',
          text: `"${pkgId}" paketi için geçersiz Shopier linki: yalnızca güvenli https:// bağlantısı girilmelidir.`,
        });
        return;
      }
      cleanLinks[pkgId] = valid;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      setBanner({ type: 'error', text: 'Süper Yönetici oturumu doğrulanamadı.' });
      return;
    }

    setSavingLegal(true);
    try {
      const resp = await fetch('/api/admin/legal-shopier-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          settings: {
            ...legalDraft,
            shopierLinksByPackageId: cleanLinks,
          },
        }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        settings?: LegalAndShopierSettings;
      } | null;

      if (!resp.ok || !json?.ok || !json.settings) {
        setBanner({
          type: 'error',
          text: json?.error || 'Yasal ve Shopier ayarları kaydedilemedi.',
        });
        return;
      }

      const normalized = normalizeLegalAndShopierSettings(json.settings);
      setLegalDraft(normalized);
      setShopierInputMap({ ...normalized.shopierLinksByPackageId });
      setBanner({
        type: 'success',
        text: 'Yasal bilgiler ve paket bazlı Shopier ödeme linkleri canlı olarak güncellendi.',
      });
    } catch {
      setBanner({ type: 'error', text: 'Ayarlar kaydedilirken bağlantı hatası oluştu.' });
    } finally {
      setSavingLegal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Sub-Panel Switcher */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1.5 bg-[#F3F4F6] p-1 rounded-2xl border border-[#E5E7EB]">
          <button
            type="button"
            onClick={() => {
              setActiveSubPanel('yokatlas');
              setBanner(null);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition ${
              activeSubPanel === 'yokatlas'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>YÖK Atlas Veri Yönetimi</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSubPanel('legal-shopier');
              setBanner(null);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition ${
              activeSubPanel === 'legal-shopier'
                ? 'bg-[#5B21B6] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span>Yasal Bilgiler &amp; Shopier Linkleri</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yenile</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2.5 ${
            banner.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {activeSubPanel === 'yokatlas' ? (
        <div className="space-y-6">
          {/* KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] font-bold text-[#64748B]">Toplam Aktif Program</div>
              <div className="text-2xl font-black text-[#0F172A] mt-1">{stats.total}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] font-bold text-[#64748B]">YKS Eşit Ağırlık (EA)</div>
              <div className="text-2xl font-black text-[#5B21B6] mt-1">{stats.ea}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] font-bold text-[#64748B]">YKS Sayısal (SAY)</div>
              <div className="text-2xl font-black text-[#0F766E] mt-1">{stats.say}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
              <div className="text-[11px] font-bold text-[#64748B]">YKS Sözel (SÖZ)</div>
              <div className="text-2xl font-black text-[#0F172A] mt-1">{stats.soz}</div>
            </div>
          </div>

          {/* Bulk JSON / CSV Uploader */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-[#0F172A] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#5B21B6]" />
                  <span>Toplu YÖK Atlas Program Yükleme (JSON / CSV)</span>
                </h3>
                <p className="text-xs text-[#64748B] mt-1">
                  Yıllık YÖK Atlas taban puan, sıralama ve ortalama TYT/AYT net verilerini tek
                  tıkla güncelleyin. Aynı <code className="font-mono">yop_kodu</code> otomatik
                  güncellenir.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkRawText(SAMPLE_JSON_TEMPLATE)}
                  className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] font-bold text-[#334155]"
                >
                  Örnek JSON
                </button>
                <button
                  type="button"
                  onClick={() => setBulkRawText(SAMPLE_CSV_TEMPLATE)}
                  className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] font-bold text-[#334155]"
                >
                  Örnek CSV
                </button>
                <label className="px-3 py-1.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Dosya Seç</span>
                  <input
                    type="file"
                    accept=".json,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handleFileUpload(f);
                    }}
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={7}
              value={bulkRawText}
              onChange={(e) => setBulkRawText(e.target.value)}
              placeholder="JSON dizisi veya CSV (yop_kodu,university_name,university_type,city,department_name,score_type,data_year,base_score,base_rank,tyt_avg_net,ayt_avg_net) yapıştırın..."
              className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white focus:border-[#5B21B6] focus:outline-none p-3.5 font-mono text-xs text-[#0F172A]"
            />

            {bulkDryRun && (
              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 text-xs space-y-1">
                <div className="font-bold text-[#0F172A]">
                  Ön Doğrulama:{' '}
                  <span className="text-[#0F766E]">{bulkDryRun.validPrograms.length} geçerli</span>
                  {bulkDryRun.errors.length > 0 && (
                    <span className="text-[#DC2626] ml-2">
                      · {bulkDryRun.errors.length} hatalı satır
                    </span>
                  )}
                </div>
                {bulkDryRun.errors.slice(0, 3).map((err, i) => (
                  <div key={i} className="text-[11px] text-[#DC2626]">
                    {err}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-4 text-xs font-semibold text-[#334155]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="yok-bulk-mode"
                    checked={bulkMode === 'merge'}
                    onChange={() => setBulkMode('merge')}
                    className="accent-[#0F766E]"
                  />
                  <span>Mevcut verilerle birleştir (Önerilen)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="yok-bulk-mode"
                    checked={bulkMode === 'replace'}
                    onChange={() => setBulkMode('replace')}
                    className="accent-[#DC2626]"
                  />
                  <span>Tüm listeyi değiştir</span>
                </label>
              </div>

              <button
                type="button"
                disabled={uploadingBulk || !bulkRawText.trim()}
                onClick={() => void handleSubmitBulkUpload()}
                className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {uploadingBulk ? 'Yükleniyor...' : 'YÖK Atlas Verisini Yükle / Güncelle'}
                </span>
              </button>
            </div>
          </div>

          {/* Searchable Active Programs Preview */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-black text-[#0F172A]">
                Aktif YÖK Atlas Program Önizlemesi (İlk 30 Eşleşme)
              </h3>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={previewSearch}
                  onChange={(e) => setPreviewSearch(e.target.value)}
                  placeholder="Üniversite, bölüm veya YOP kodu ara..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#0F172A]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[11px] font-bold text-[#64748B]">
                    <th className="py-2 pr-3">Üniversite &amp; Bölüm</th>
                    <th className="py-2 px-2">Tür / Puan</th>
                    <th className="py-2 px-2 text-right">Taban Sıra</th>
                    <th className="py-2 px-2 text-right">TYT / AYT Ort.</th>
                    <th className="py-2 pl-2 text-right">Resmî Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {previewList.map((prog) => (
                    <tr key={prog.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-[#0F172A]">{prog.department_name}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {prog.university_name} · {prog.city} · YOP {prog.yop_kodu}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap font-semibold text-[#334155]">
                        {prog.score_type} · {prog.university_type}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-[#0F172A]">
                        {prog.base_rank.toLocaleString('tr-TR')}
                      </td>
                      <td className="py-2.5 px-2 text-right font-semibold text-[#5B21B6]">
                        {prog.tyt_avg_net} + {prog.ayt_avg_net}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <a
                          href={prog.yokatlas_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0F766E] hover:underline font-bold"
                        >
                          <span>YÖK Atlas</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* SUB-PANEL 2: LEGAL PROVIDER INFO & PER-PACKAGE SHOPIER LINKS */
        <form onSubmit={handleSaveLegalAndShopier} className="space-y-6">
          {/* Individual Provider Legal Settings */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <div>
              <h3 className="text-base font-black text-[#0F172A] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#5B21B6]" />
                <span>Hizmet Sağlayıcı &amp; Yasal Bilgiler (Bireysel / Kurumsal)</span>
              </h3>
              <p className="text-xs text-[#64748B] mt-1">
                Bu bilgiler ana sayfa altbilgisinde ve 3 zorunlu yasal sözleşme modalında (Mesafeli
                Satış, İptal/İade, KVKK) dinamik olarak gösterilir.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Hizmet Sağlayıcı Adı / Unvanı
                </label>
                <input
                  type="text"
                  required
                  value={legalDraft.providerName}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, providerName: e.target.value }))
                  }
                  placeholder="Serkan Koçak — Mahfaza Eğitim"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  İletişim E-posta Adresi
                </label>
                <input
                  type="email"
                  required
                  value={legalDraft.providerEmail}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, providerEmail: e.target.value }))
                  }
                  placeholder="mahfaza.co@gmail.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Telefon / WhatsApp Hattı
                </label>
                <input
                  type="text"
                  value={legalDraft.providerPhone}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, providerPhone: e.target.value }))
                  }
                  placeholder="0553 987 9931"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Şehir / Konum (Altbilgi)
                </label>
                <input
                  type="text"
                  required
                  value={legalDraft.providerCity}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, providerCity: e.target.value }))
                  }
                  placeholder="Ankara, Türkiye"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Sözleşme Adresi
                </label>
                <input
                  type="text"
                  required
                  value={legalDraft.providerAddress}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, providerAddress: e.target.value }))
                  }
                  placeholder="Ankara, Türkiye"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Vergi Dairesi (İsteğe Bağlı — Boşsa Gizli)
                </label>
                <input
                  type="text"
                  value={legalDraft.taxOffice}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, taxOffice: e.target.value }))
                  }
                  placeholder="Şirket kuruluşunda doldurulabilir..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Vergi Kimlik No / VKN (İsteğe Bağlı — Boşsa Gizli)
                </label>
                <input
                  type="text"
                  value={legalDraft.taxNumber}
                  onChange={(e) =>
                    setLegalDraft((prev) => ({ ...prev, taxNumber: e.target.value }))
                  }
                  placeholder="Boş bırakıldığında herkese açık sitede görünmez"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
                />
              </div>
            </div>
          </div>

          {/* Per-Package Shopier Payment Links */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <div>
              <h3 className="text-base font-black text-[#0F172A] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#0F766E]" />
                <span>Paket Bazlı Shopier / Kredi Kartı Ödeme Linkleri</span>
              </h3>
              <p className="text-xs text-[#64748B] mt-1">
                Kayıt sihirbazı 3. adımında <strong>Kredi Kartı ile Öde (Shopier)</strong> seçeneği
                yalnızca geçerli <code className="font-mono">https://</code> linki tanımlı paketler
                için görünür. Boş bırakılan paketlerde yalnızca IBAN/Havale gösterilir.
              </p>
            </div>

            <div className="space-y-3">
              {SHOPIER_CONFIGURABLE_PACKAGES.map((pkg) => {
                const rawVal = shopierInputMap[pkg.id] || '';
                const hasValue = rawVal.trim().length > 0;
                const isValid = hasValue ? Boolean(sanitizeShopierUrl(rawVal)) : true;

                return (
                  <div
                    key={pkg.id}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-2 lg:items-center p-3 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]"
                  >
                    <div className="lg:col-span-4 min-w-0">
                      <div className="text-xs font-bold text-[#0F172A] truncate">{pkg.label}</div>
                      <div className="text-[11px] text-[#64748B]">
                        {pkg.group} · <span className="font-mono">{pkg.id}</span>
                      </div>
                    </div>

                    <div className="lg:col-span-6">
                      <input
                        type="url"
                        value={rawVal}
                        onChange={(e) =>
                          setShopierInputMap((prev) => ({
                            ...prev,
                            [pkg.id]: e.target.value,
                          }))
                        }
                        placeholder="https://www.shopier.com/..."
                        className={`w-full px-3 py-2 rounded-xl bg-white border text-xs font-mono text-[#0F172A] focus:outline-none ${
                          !isValid
                            ? 'border-[#DC2626] focus:border-[#DC2626]'
                            : 'border-[#E2E8F0] focus:border-[#0F766E]'
                        }`}
                      />
                    </div>

                    <div className="lg:col-span-2 text-right text-[11px] font-bold">
                      {!hasValue ? (
                        <span className="text-[#64748B]">Gizli (IBAN)</span>
                      ) : isValid ? (
                        <span className="text-[#0F766E]">Aktif (HTTPS)</span>
                      ) : (
                        <span className="text-[#DC2626]">Geçersiz Link</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Shopier Ödeme Sonrası Sipariş Onay Notu
              </label>
              <textarea
                rows={2}
                value={legalDraft.shopierPostPaymentNote}
                onChange={(e) =>
                  setLegalDraft((prev) => ({
                    ...prev,
                    shopierPostPaymentNote: e.target.value,
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs text-[#0F172A]"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingLegal}
                className="px-6 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition"
              >
                <Save className="w-4 h-4" />
                <span>{savingLegal ? 'Kaydediliyor...' : 'Yasal & Shopier Ayarlarını Kaydet'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
