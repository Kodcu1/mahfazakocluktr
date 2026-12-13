import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Gift,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { WelcomeWheelCampaign, WelcomeWheelSegment } from '../types';
import {
  readLocalWelcomeWheelState,
  selectSpinSegment,
  writeLocalWelcomeWheelState,
} from '../config/welcomeWheelConfig';

interface PublicCampaignPayload {
  id: string;
  enabled: boolean;
  status: string;
  mode: 'deterministic' | 'weighted';
  title: string;
  subtitle: string;
  disclosureText: string;
  displayDelaySeconds: number;
  startsAt: string;
  endsAt: string;
  defaultValidityHours: number;
  defaultMaxDiscountCapTry: number;
  segments: Array<{
    id: string;
    label: string;
    shortLabel: string;
    description: string;
    discountType: 'percent' | 'fixed_try';
    discountValue: number;
    minOrderTry: number;
    maxDiscountCapTry: number;
    eligiblePlans: string[];
    excludedPlans: string[];
    validityHours: number;
    color: string;
    textColor: string;
    isDeterministicDefault?: boolean;
    sortOrder: number;
  }>;
}

interface SpinAwardedCoupon {
  code: string;
  segmentId: string;
  segmentLabel: string;
  description: string;
  discountType: 'percent' | 'fixed_try';
  discountValue: number;
  minOrderTry: number;
  maxDiscountCapTry: number;
  expiresAt: string;
}

interface WelcomeWheelModalProps {
  /** When true, only renders for first-time guest visitors on LandingPage */
  enabled?: boolean;
  /** Suppress opening when auth/payment/admin modals are open */
  suppressed?: boolean;
  /** Super Admin Live Preview mode: renders immediately without writing localStorage or funnel stats */
  previewCampaign?: WelcomeWheelCampaign | null;
  onClosePreview?: () => void;
  onClaimAndRegister?: (couponCode: string) => void;
}

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const diffMs = Math.max(0, Date.parse(expiresAtIso) - nowMs);
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Süresi doldu';
  const totalSec = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildWedgePath(cx: number, cy: number, r: number, startAngleDeg: number, endAngleDeg: number): string {
  const startRad = ((startAngleDeg - 90) * Math.PI) / 180;
  const endRad = ((endAngleDeg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = endAngleDeg - startAngleDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

export const WelcomeWheelModal: React.FC<WelcomeWheelModalProps> = ({
  enabled = true,
  suppressed = false,
  previewCampaign = null,
  onClosePreview,
  onClaimAndRegister,
}) => {
  const isPreview = Boolean(previewCampaign);
  const [open, setOpen] = useState<boolean>(isPreview);
  const [campaign, setCampaign] = useState<PublicCampaignPayload | null>(() =>
    previewCampaign
      ? {
          ...previewCampaign,
          segments: previewCampaign.segments.filter((s) => s.active),
        }
      : null
  );
  const [spinning, setSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [awardedCoupon, setAwardedCoupon] = useState<SpinAwardedCoupon | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const trackedImpressionRef = useRef(false);

  useEffect(() => {
    if (previewCampaign) {
      setCampaign({
        ...previewCampaign,
        segments: previewCampaign.segments.filter((s) => s.active),
      });
      setOpen(true);
      setAwardedCoupon(null);
      setWheelRotation(0);
      setErrorMsg(null);
    }
  }, [previewCampaign]);

  // First-visit guest trigger on LandingPage
  useEffect(() => {
    if (isPreview || !enabled || suppressed) return;
    const local = readLocalWelcomeWheelState();
    if (local && (local.dismissed || local.spun || local.redeemed)) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/welcome-wheel/public')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !data.ok || !data.active || !data.campaign) return;
        const pubCamp = data.campaign as PublicCampaignPayload;
        if (!Array.isArray(pubCamp.segments) || pubCamp.segments.length === 0) return;
        setCampaign(pubCamp);
        const delayMs = Math.max(1000, Math.min(30000, (pubCamp.displayDelaySeconds || 3) * 1000));
        timerId = setTimeout(() => {
          if (cancelled) return;
          const freshLocal = readLocalWelcomeWheelState();
          if (freshLocal && (freshLocal.dismissed || freshLocal.spun || freshLocal.redeemed)) {
            return;
          }
          setOpen(true);
          if (!trackedImpressionRef.current) {
            trackedImpressionRef.current = true;
            fetch('/api/welcome-wheel/track', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ event: 'impression' }),
            }).catch(() => {});
          }
        }, delayMs);
      })
      .catch(() => {
        // Silent fail: never block landing page
      });

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [isPreview, enabled, suppressed]);

  // Close automatically if suppressed becomes true (e.g., user opens login/register manually)
  useEffect(() => {
    if (!isPreview && suppressed && open) {
      setOpen(false);
    }
  }, [isPreview, suppressed, open]);

  // Live countdown ticker on result view
  useEffect(() => {
    if (!awardedCoupon) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [awardedCoupon]);

  const segments = useMemo(() => campaign?.segments || [], [campaign]);

  const handleDismiss = () => {
    if (!isPreview) {
      const prev = readLocalWelcomeWheelState() || {};
      writeLocalWelcomeWheelState({ ...prev, dismissed: true });
    }
    setOpen(false);
    onClosePreview?.();
  };

  const handleSpin = async () => {
    if (spinning || awardedCoupon || !campaign || segments.length === 0) return;
    setSpinning(true);
    setErrorMsg(null);

    try {
      let targetCoupon: SpinAwardedCoupon;
      if (isPreview && previewCampaign) {
        const picked: WelcomeWheelSegment | null = selectSpinSegment(previewCampaign);
        const seg = picked || (segments[0] as WelcomeWheelSegment);
        targetCoupon = {
          code: 'MHF-HG-ONIZLM',
          segmentId: seg.id,
          segmentLabel: seg.label,
          description: seg.description,
          discountType: seg.discountType,
          discountValue: seg.discountValue,
          minOrderTry: seg.minOrderTry,
          maxDiscountCapTry: seg.maxDiscountCapTry,
          expiresAt: new Date(Date.now() + (seg.validityHours || 72) * 3600_000).toISOString(),
        };
      } else {
        const resp = await fetch('/api/welcome-wheel/spin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          coupon?: SpinAwardedCoupon;
          error?: string;
        } | null;
        if (!resp.ok || !data?.ok || !data.coupon) {
          setErrorMsg(data?.error || 'Hoş geldin avantajı şu anda oluşturulamadı.');
          setSpinning(false);
          return;
        }
        targetCoupon = data.coupon;
      }

      const targetIndex = Math.max(
        0,
        segments.findIndex((s) => s.id === targetCoupon.segmentId)
      );
      const sliceDeg = 360 / segments.length;
      const targetCenterDeg = targetIndex * sliceDeg + sliceDeg / 2;
      // Rotate so targetCenterDeg lands at 0deg (top pointer) after 5 full rotations
      const finalRotation = 360 * 5 + (360 - targetCenterDeg);
      setWheelRotation(finalRotation);

      setTimeout(() => {
        setSpinning(false);
        setAwardedCoupon(targetCoupon);
        if (!isPreview) {
          writeLocalWelcomeWheelState({
            spun: true,
            dismissed: true,
            code: targetCoupon.code,
            segmentLabel: targetCoupon.segmentLabel,
            description: targetCoupon.description,
            expiresAt: targetCoupon.expiresAt,
            discountType: targetCoupon.discountType,
            discountValue: targetCoupon.discountValue,
            maxDiscountCapTry: targetCoupon.maxDiscountCapTry,
            minOrderTry: targetCoupon.minOrderTry,
            redeemed: false,
          });
        }
      }, 3900);
    } catch {
      setErrorMsg('Bağlantı hatası oluştu. Lütfen tekrar deneyin.');
      setSpinning(false);
    }
  };

  const handleCopyCode = async () => {
    if (!awardedCoupon?.code) return;
    try {
      await navigator.clipboard.writeText(awardedCoupon.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const handleUseNow = () => {
    if (!awardedCoupon) return;
    if (isPreview) {
      onClosePreview?.();
      setOpen(false);
      return;
    }
    setOpen(false);
    onClaimAndRegister?.(awardedCoupon.code);
  };

  if (!open || !campaign || segments.length === 0) return null;

  const sliceDeg = 360 / segments.length;
  const formattedStart = new Date(campaign.startsAt).toLocaleDateString('tr-TR');
  const formattedEnd = new Date(campaign.endsAt).toLocaleDateString('tr-TR');

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#0F172A]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mahfaza-welcome-wheel-title"
    >
      <div className="relative w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Crisp Nordic Top Bar */}
        <div className="bg-[#0F172A] px-5 pt-5 pb-4 text-white relative">
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Kapat"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 inline-flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#10B981]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isPreview ? 'Yönetici Canlı Önizleme' : 'İlk Üyelik Hoş Geldin Avantajı'}</span>
          </div>
          <h2
            id="mahfaza-welcome-wheel-title"
            className="text-xl sm:text-2xl font-black tracking-tight text-white mt-1 pr-8"
          >
            {campaign.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">{campaign.subtitle}</p>
        </div>

        <div className="p-5 sm:p-6 space-y-4 bg-[#F8FAFC]">
          {!awardedCoupon ? (
            <>
              {/* Wheel Stage */}
              <div className="relative flex items-center justify-center py-2">
                {/* Top Pointer */}
                <div
                  className="absolute top-0 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center"
                  aria-hidden="true"
                >
                  <div className="w-0 h-0 border-l-[11px] border-r-[11px] border-t-[18px] border-l-transparent border-r-transparent border-t-[#0F172A] drop-shadow" />
                </div>

                {/* Spinning SVG Wheel */}
                <div className="relative w-[248px] h-[248px] sm:w-[272px] sm:h-[272px] rounded-full p-2 bg-white shadow-lg border-4 border-[#0F172A]">
                  <svg
                    viewBox="0 0 240 240"
                    className="w-full h-full rounded-full"
                    style={{
                      transform: `rotate(${wheelRotation}deg)`,
                      transition: spinning
                        ? 'transform 3.85s cubic-bezier(0.14, 0.85, 0.2, 1)'
                        : 'none',
                    }}
                  >
                    {segments.map((seg, idx) => {
                      const start = idx * sliceDeg;
                      const end = start + sliceDeg;
                      const midAngle = start + sliceDeg / 2;
                      const rad = ((midAngle - 90) * Math.PI) / 180;
                      const tx = 120 + 74 * Math.cos(rad);
                      const ty = 120 + 74 * Math.sin(rad);
                      return (
                        <g key={seg.id}>
                          <path
                            d={buildWedgePath(120, 120, 118, start, end)}
                            fill={seg.color || '#0F766E'}
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
                          <text
                            x={tx}
                            y={ty}
                            fill={seg.textColor || '#FFFFFF'}
                            fontSize="10.5"
                            fontWeight="800"
                            textAnchor="middle"
                            dominantBaseline="central"
                            transform={`rotate(${midAngle}, ${tx}, ${ty})`}
                          >
                            {seg.shortLabel}
                          </text>
                        </g>
                      );
                    })}
                    {/* Center Hub */}
                    <circle cx="120" cy="120" r="24" fill="#FFFFFF" stroke="#0F172A" strokeWidth="4" />
                    <circle cx="120" cy="120" r="10" fill="#10B981" />
                  </svg>
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 text-center">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={spinning}
                onClick={() => void handleSpin()}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white font-extrabold text-sm shadow-md shadow-[#0F766E]/20 transition inline-flex items-center justify-center gap-2"
              >
                <Gift className="w-4 h-4" />
                {spinning ? 'Avantajın Hazırlanıyor...' : 'Avantajını Keşfet'}
              </button>

              {/* Legal & Campaign Disclosure */}
              <div className="rounded-2xl bg-white border border-slate-200 px-3.5 py-2.5 text-[11px] text-slate-600 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span>Kampanya Koşulları ({formattedStart} – {formattedEnd})</span>
                </div>
                <p className="leading-relaxed">{campaign.disclosureText}</p>
              </div>
            </>
          ) : (
            /* Result Screen */
            <div className="space-y-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#10B981]/15 text-[#0F766E] mx-auto flex items-center justify-center">
                <Gift className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h3 className="text-lg sm:text-xl font-black text-[#0F172A]">
                  Tebrikler! Hoş geldin avantajın hazır.
                </h3>
                <p className="text-sm font-extrabold text-[#0F766E]">
                  {awardedCoupon.segmentLabel}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {awardedCoupon.description}
                </p>
              </div>

              {/* Coupon Code Box */}
              <div className="rounded-2xl bg-white border-2 border-dashed border-[#0F766E]/50 p-4 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kişisel Hoş Geldin Kupon Kodun
                </div>
                <div className="flex items-center justify-center gap-2">
                  <span className="font-mono text-xl sm:text-2xl font-black tracking-widest text-[#0F172A]">
                    {awardedCoupon.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#10B981]" /> Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Kodu Kopyala
                      </>
                    )}
                  </button>
                </div>

                {/* Expiration Countdown & Cap */}
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1 font-bold text-[#0F766E]">
                    <Clock className="w-3.5 h-3.5" />
                    Kalan Süre: {formatCountdown(awardedCoupon.expiresAt, nowMs)}
                  </span>
                  {awardedCoupon.minOrderTry > 0 && (
                    <span>Min. Sipariş: {awardedCoupon.minOrderTry.toLocaleString('tr-TR')} TL</span>
                  )}
                  <span>Üst Sınır: {awardedCoupon.maxDiscountCapTry.toLocaleString('tr-TR')} TL</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleUseNow}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#0F766E] hover:bg-[#0D655E] text-white font-extrabold text-sm shadow-md shadow-[#0F766E]/20 transition"
              >
                {isPreview ? 'Önizlemeyi Kapat' : 'Kayıt Ol ve Avantajı Kullan'}
              </button>

              {!isPreview && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700"
                >
                  Şimdilik kapat, kodu daha sonra kullan
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
