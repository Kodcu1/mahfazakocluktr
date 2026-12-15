import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Lock,
  RotateCw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { WelcomeWheelCampaign, WelcomeWheelSegment } from '../types';
import {
  DEFAULT_WELCOME_WHEEL_CAMPAIGN,
  isWelcomeCampaignActiveNow,
  readLocalWelcomeWheelState,
  selectSpinSegment,
  writeLocalWelcomeWheelState,
} from '../config/welcomeWheelConfig';
import {
  buildShareableProphecyText,
  buildVaultDialSlices,
  computeNextSpinAtIso,
  computeWheelFinalRotationDeg,
  DEFAULT_VAULT_AUTO_OPEN_DELAY_MS,
  DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS,
  findVaultSliceIndexForSegment,
  formatTurkishCountdown,
  getSacredSealById,
  isRespinLocked,
  resolveWheelSliceAppearance,
  SACRED_SEALS,
  type SacredSealId,
} from '../config/welcomeWheelVisuals';

interface PublicCampaignPayload {
  id: string;
  enabled: boolean;
  status: string;
  mode: 'deterministic' | 'weighted';
  title: string;
  subtitle: string;
  disclosureText: string;
  displayDelaySeconds: number;
  cooldownHours?: number;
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
  sealId?: SacredSealId;
  segmentLabel: string;
  description: string;
  discountType: 'percent' | 'fixed_try';
  discountValue: number;
  minOrderTry: number;
  maxDiscountCapTry: number;
  expiresAt: string;
}

interface WelcomeWheelModalProps {
  /** When true, auto-opens on every unauthenticated landing page visit after 1.5s */
  enabled?: boolean;
  /** Suppress opening while auth/payment/admin modals are open */
  suppressed?: boolean;
  /** Super Admin Live Preview mode: renders immediately without writing localStorage or funnel stats */
  previewCampaign?: WelcomeWheelCampaign | null;
  onClosePreview?: () => void;
  onClaimAndRegister?: (couponCode: string) => void;
}

function buildFallbackPublicCampaign(): PublicCampaignPayload {
  return {
    ...DEFAULT_WELCOME_WHEEL_CAMPAIGN,
    segments: DEFAULT_WELCOME_WHEEL_CAMPAIGN.segments.filter((s) => s.active),
  };
}

function buildWedgePath(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const startRad = ((startAngleDeg - 90) * Math.PI) / 180;
  const endRad = ((endAngleDeg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = endAngleDeg - startAngleDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(
    2
  )} ${y2.toFixed(2)} Z`;
}

/**
 * Custom crisp SVG emblems for each of the 7 Kadim Mühür (24x24 viewBox).
 */
export function SacredSealGlyph({
  sealId,
  color = 'currentColor',
  accent = '#FDE68A',
  size = 22,
  className = '',
}: {
  sealId: SacredSealId;
  color?: string;
  accent?: string;
  size?: number;
  className?: string;
}) {
  switch (sealId) {
    case 'kuzgun':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M19.5 6.8L16.3 6.2C15.6 4.9 14.3 4.2 12.8 4.4C11.1 4.6 9.8 5.9 9.5 7.5L4.4 13.8L7.6 13.6L5.5 18.2L10.3 15.8L11.7 19.6L14.2 15.5C15.9 14.1 17 11.9 17 9.5V8.6L19.5 6.8Z"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9.6 11.4L13.5 9.2"
            stroke={accent}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="13.9" cy="6.9" r="1.05" fill={accent} />
        </svg>
      );

    case 'kilic':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M12 2.5L14.1 5.6V14.8H9.9V5.6L12 2.5Z"
            fill={color}
            fillOpacity="0.18"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M12 5.2V13.8" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
          <path d="M6.8 14.8H17.2" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M12 14.8V19.4" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="12" cy="20.4" r="1.4" fill={accent} stroke={color} strokeWidth="1.2" />
        </svg>
      );

    case 'kalkan':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M12 3L19 5.8V11.8C19 16.3 15.9 19.6 12 21.2C8.1 19.6 5 16.3 5 11.8V5.8L12 3Z"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M8.7 11.5L12 14.6L15.3 11.5"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M12 6.8V10.6" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'parsomen':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M7.5 4.2H17.5C18.9 4.2 20 5.3 20 6.7C20 8.1 18.9 9.2 17.5 9.2H16.8V17.4C16.8 18.8 15.7 19.8 14.3 19.8H6.5C5.1 19.8 4 18.7 4 17.3C4 15.9 5.1 14.8 6.5 14.8H7.5V4.2Z"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M10.2 8.6H14.2" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10.2 11.8H14.2" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10.2 15H13.1" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'kum_saati':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path d="M6.5 3.5H17.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          <path d="M6.5 20.5H17.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          <path
            d="M8 3.8V6.7C8 8.9 10.4 10.7 12 12C13.6 10.7 16 8.9 16 6.7V3.8"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M8 20.2V17.3C8 15.1 10.4 13.3 12 12C13.6 13.3 16 15.1 16 17.3V20.2"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M10.1 18.1H13.9L12 15.7L10.1 18.1Z" fill={accent} />
        </svg>
      );

    case 'fener':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M9.5 5.4C9.5 4 10.6 3 12 3C13.4 3 14.5 4 14.5 5.4"
            stroke={color}
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path d="M7.8 6.8H16.2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M8.5 6.8L7.4 16.8H16.6L15.5 6.8"
            fill={color}
            fillOpacity="0.16"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M6.8 19.6H17.2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 9.4L13.7 12.1L12 14.6L10.3 12.1L12 9.4Z" fill={accent} />
        </svg>
      );

    case 'tac':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M4.2 17.4L5.6 8.6L9.7 12.1L12 6.8L14.3 12.1L18.4 8.6L19.8 17.4H4.2Z"
            fill={color}
            fillOpacity="0.18"
            stroke={color}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M5 19.8H19" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="5.4" r="1.2" fill={accent} />
          <circle cx="5.4" cy="7.4" r="1.05" fill={accent} />
          <circle cx="18.6" cy="7.4" r="1.05" fill={accent} />
        </svg>
      );
  }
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
  const [consentChecked, setConsentChecked] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [dialTransitionEnabled, setDialTransitionEnabled] = useState(true);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [winningSliceIndex, setWinningSliceIndex] = useState<number | null>(null);
  const [awardedCoupon, setAwardedCoupon] = useState<SpinAwardedCoupon | null>(null);
  const [nextSpinAt, setNextSpinAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState(false);
  const [copiedProphecy, setCopiedProphecy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const trackedImpressionRef = useRef(false);
  const dismissedInSessionRef = useRef(false);
  const resultSectionRef = useRef<HTMLDivElement | null>(null);

  const trackImpressionOnce = useCallback(() => {
    if (isPreview || trackedImpressionRef.current) return;
    trackedImpressionRef.current = true;
    fetch('/api/welcome-wheel/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'impression' }),
    }).catch(() => {});
  }, [isPreview]);

  const fetchActiveCampaign = useCallback(async (): Promise<{
    campaign: PublicCampaignPayload | null;
    explicitlyInactive: boolean;
  }> => {
    try {
      const res = await fetch('/api/welcome-wheel/public');
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          if (
            data.active &&
            data.campaign &&
            Array.isArray(data.campaign.segments) &&
            data.campaign.segments.length > 0
          ) {
            return {
              campaign: data.campaign as PublicCampaignPayload,
              explicitlyInactive: false,
            };
          }
          return { campaign: null, explicitlyInactive: true };
        }
      }
    } catch {
      // Transient network fallback
    }

    if (isWelcomeCampaignActiveNow(DEFAULT_WELCOME_WHEEL_CAMPAIGN)) {
      return { campaign: buildFallbackPublicCampaign(), explicitlyInactive: false };
    }
    return { campaign: null, explicitlyInactive: true };
  }, []);

  const restoreCooldownSpinIfLocked = useCallback(
    (activeCampaign: PublicCampaignPayload): boolean => {
      if (isPreview) return false;
      const local = readLocalWelcomeWheelState();
      if (!local || !local.spun || !local.code) return false;

      // Only lock into the previous result view while within the active cooldown window
      if (!isRespinLocked(local.nextSpinAt, Date.now())) {
        return false;
      }

      const slices = buildVaultDialSlices(activeCampaign.segments);
      const restoredSliceIdx = findVaultSliceIndexForSegment({
        slices,
        segmentId: local.segmentId || null,
        preferredSealId: local.sealId || null,
        seedText: local.code,
      });
      const matchedSlice = slices[restoredSliceIdx];
      const matchedSeg = matchedSlice?.segment || activeCampaign.segments[0];

      const restoredCoupon: SpinAwardedCoupon = {
        code: local.code.trim().toUpperCase(),
        segmentId: local.segmentId || matchedSeg?.id || 'seg-restored',
        sealId: (local.sealId as SacredSealId | undefined) || matchedSlice?.seal.id,
        segmentLabel: local.segmentLabel || matchedSeg?.label || 'Hoş Geldin İndirimi',
        description:
          local.description ||
          matchedSeg?.description ||
          'İlk üyeliğinize özel hoş geldin indirim kuponunuz aktif.',
        discountType: local.discountType || matchedSeg?.discountType || 'percent',
        discountValue:
          typeof local.discountValue === 'number'
            ? local.discountValue
            : matchedSeg?.discountValue || 5,
        minOrderTry:
          typeof local.minOrderTry === 'number'
            ? local.minOrderTry
            : matchedSeg?.minOrderTry || 1500,
        maxDiscountCapTry:
          typeof local.maxDiscountCapTry === 'number'
            ? local.maxDiscountCapTry
            : matchedSeg?.maxDiscountCapTry || activeCampaign.defaultMaxDiscountCapTry || 500,
        expiresAt:
          local.expiresAt ||
          new Date(Date.now() + (activeCampaign.defaultValidityHours || 72) * 3600_000).toISOString(),
      };

      const restingDeg = computeWheelFinalRotationDeg({
        targetIndex: restoredSliceIdx,
        totalSlices: Math.max(1, slices.length),
        fullSpins: 1,
      });

      setDialTransitionEnabled(false);
      setWheelRotation(restingDeg % 360);
      setWinningSliceIndex(restoredSliceIdx);
      setAwardedCoupon(restoredCoupon);
      setNextSpinAt(local.nextSpinAt || null);
      setConsentChecked(true);
      setErrorMsg(null);
      return true;
    },
    [isPreview]
  );

  // Sync Super Admin live preview campaign
  useEffect(() => {
    if (previewCampaign) {
      setCampaign({
        ...previewCampaign,
        segments: previewCampaign.segments.filter((s) => s.active),
      });
      setOpen(true);
      setConsentChecked(false);
      setRulesExpanded(false);
      setSpinning(false);
      setDialTransitionEnabled(true);
      setAwardedCoupon(null);
      setNextSpinAt(null);
      setWinningSliceIndex(null);
      setWheelRotation(0);
      setErrorMsg(null);
    }
  }, [previewCampaign]);

  // Always auto-open after 1.5s on every LandingPage visit / refresh when campaign is active
  useEffect(() => {
    if (isPreview || !enabled || suppressed || dismissedInSessionRef.current) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const mountTs = Date.now();

    void fetchActiveCampaign().then(({ campaign: pubCamp }) => {
      if (cancelled || !pubCamp || dismissedInSessionRef.current) return;
      setCampaign(pubCamp);

      const remainingMs = Math.max(
        0,
        DEFAULT_VAULT_AUTO_OPEN_DELAY_MS - (Date.now() - mountTs)
      );

      timerId = setTimeout(() => {
        if (cancelled || dismissedInSessionRef.current) return;
        const locked = restoreCooldownSpinIfLocked(pubCamp);
        if (!locked) {
          setDialTransitionEnabled(true);
          setAwardedCoupon(null);
          setNextSpinAt(null);
          setWinningSliceIndex(null);
          setWheelRotation(0);
        }
        setOpen(true);
        trackImpressionOnce();
      }, remainingMs);
    });

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [
    isPreview,
    enabled,
    suppressed,
    fetchActiveCampaign,
    restoreCooldownSpinIfLocked,
    trackImpressionOnce,
  ]);

  // Close automatically if suppressed becomes true (e.g., user opens login/register manually)
  useEffect(() => {
    if (!isPreview && suppressed && open) {
      setOpen(false);
    }
  }, [isPreview, suppressed, open]);

  // Escape key to dismiss cleanly for current session
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !spinning) {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, spinning]);

  // Live 1-second ticker for cooldown countdown and coupon validity
  useEffect(() => {
    if (!awardedCoupon && !nextSpinAt) return;
    setNowMs(Date.now());
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [awardedCoupon, nextSpinAt]);

  // Gently scroll result card into view after spin completes
  useEffect(() => {
    if (!awardedCoupon) return;
    const timer = setTimeout(() => {
      resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 150);
    return () => clearTimeout(timer);
  }, [awardedCoupon]);

  const segments = useMemo(() => campaign?.segments || [], [campaign]);
  const vaultSlices = useMemo(() => buildVaultDialSlices(segments), [segments]);
  const cooldownLocked = !isPreview && isRespinLocked(nextSpinAt, nowMs);

  const handleDismiss = () => {
    // Only dismiss for the current page session — NEVER permanently suppress on future visits/refreshes
    if (!isPreview) {
      dismissedInSessionRef.current = true;
    }
    setOpen(false);
    onClosePreview?.();
  };

  const handleUnlockRespin = () => {
    if (spinning || cooldownLocked) return;
    setDialTransitionEnabled(false);
    setWheelRotation(0);
    setWinningSliceIndex(null);
    setAwardedCoupon(null);
    setNextSpinAt(null);
    setErrorMsg(null);
    setConsentChecked(false);
  };

  const handleSpin = async () => {
    if (
      !consentChecked ||
      spinning ||
      cooldownLocked ||
      awardedCoupon ||
      !campaign ||
      vaultSlices.length === 0
    ) {
      return;
    }
    setSpinning(true);
    setDialTransitionEnabled(true);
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
          body: JSON.stringify({
            consentAccepted: true,
            campaignId: campaign.id,
          }),
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.ok || !data?.coupon) {
          setSpinning(false);
          setErrorMsg(data?.error || 'Kasa şu an açılamadı. Lütfen tekrar deneyin.');
          return;
        }
        targetCoupon = data.coupon as SpinAwardedCoupon;
      }

      const targetIndex = findVaultSliceIndexForSegment({
        slices: vaultSlices,
        segmentId: targetCoupon.segmentId,
        seedText: targetCoupon.code,
      });
      const winningSeal = vaultSlices[targetIndex]?.seal || SACRED_SEALS[0];
      const couponWithSeal: SpinAwardedCoupon = {
        ...targetCoupon,
        sealId: winningSeal.id,
      };

      const finalDeg = computeWheelFinalRotationDeg({
        targetIndex,
        totalSlices: vaultSlices.length,
        fullSpins: 5,
      });

      setWheelRotation(finalDeg);

      setTimeout(() => {
        const finishedNowMs = Date.now();
        const cooldownHours =
          typeof campaign.cooldownHours === 'number' && campaign.cooldownHours > 0
            ? campaign.cooldownHours
            : DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS;
        const computedNextSpinAt = computeNextSpinAtIso(finishedNowMs, cooldownHours);

        setSpinning(false);
        setWinningSliceIndex(targetIndex);
        setAwardedCoupon(couponWithSeal);
        setNextSpinAt(isPreview ? null : computedNextSpinAt);
        setNowMs(finishedNowMs);

        if (!isPreview) {
          writeLocalWelcomeWheelState({
            dismissed: false,
            spun: true,
            nextSpinAt: computedNextSpinAt,
            code: couponWithSeal.code,
            segmentId: couponWithSeal.segmentId,
            sealId: winningSeal.id,
            segmentLabel: couponWithSeal.segmentLabel,
            description: couponWithSeal.description,
            expiresAt: couponWithSeal.expiresAt,
            discountType: couponWithSeal.discountType,
            discountValue: couponWithSeal.discountValue,
            maxDiscountCapTry: couponWithSeal.maxDiscountCapTry,
            minOrderTry: couponWithSeal.minOrderTry,
            redeemed: false,
          });
        }
      }, 4350);
    } catch {
      setSpinning(false);
      setErrorMsg('Bağlantı hatası oluştu. Lütfen tekrar deneyin.');
    }
  };

  const handleCopyCoupon = async () => {
    if (!awardedCoupon?.code) return;
    try {
      await navigator.clipboard.writeText(awardedCoupon.code);
      setCopiedCoupon(true);
      setTimeout(() => setCopiedCoupon(false), 2000);
    } catch {
      setCopiedCoupon(true);
      setTimeout(() => setCopiedCoupon(false), 2000);
    }
  };

  const winningSeal = useMemo(() => {
    if (winningSliceIndex !== null && vaultSlices[winningSliceIndex]) {
      return vaultSlices[winningSliceIndex].seal;
    }
    return getSacredSealById(awardedCoupon?.sealId) || SACRED_SEALS[0];
  }, [winningSliceIndex, vaultSlices, awardedCoupon?.sealId]);

  const handleCopyProphecy = async () => {
    const shareText = buildShareableProphecyText(winningSeal);
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedProphecy(true);
      setTimeout(() => setCopiedProphecy(false), 2200);
    } catch {
      setCopiedProphecy(true);
      setTimeout(() => setCopiedProphecy(false), 2200);
    }
  };

  const handleClaim = () => {
    if (!awardedCoupon) return;
    if (!isPreview) {
      dismissedInSessionRef.current = true;
    }
    setOpen(false);
    if (isPreview) {
      onClosePreview?.();
      return;
    }
    onClaimAndRegister?.(awardedCoupon.code);
  };

  if (!open || !campaign || vaultSlices.length === 0) return null;

  const hasFinishedSpin = Boolean(awardedCoupon && !spinning);
  const sliceCount = Math.max(1, vaultSlices.length);
  const sliceAngle = 360 / sliceCount;
  const cooldownCountdownText = nextSpinAt ? formatTurkishCountdown(nextSpinAt, nowMs) : '';
  const couponCountdownText = awardedCoupon
    ? formatTurkishCountdown(awardedCoupon.expiresAt, nowMs)
    : '';
  const validityHoursDisplay = campaign.defaultValidityHours || 72;
  const maxDiscountDisplay =
    awardedCoupon?.maxDiscountCapTry || campaign.defaultMaxDiscountCapTry || 500;

  // Precision mechanical vault bezel tick marks (42 ticks = 6 per seal)
  const bezelTicks = Array.from({ length: 42 }, (_, idx) => {
    const deg = (idx * 360) / 42;
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = idx % 6 === 0;
    const rOuter = 154.5;
    const rInner = isMajor ? 147.5 : 150.5;
    return {
      key: idx,
      x1: 160 + rOuter * Math.cos(rad),
      y1: 160 + rOuter * Math.sin(rad),
      x2: 160 + rInner * Math.cos(rad),
      y2: 160 + rInner * Math.sin(rad),
      isMajor,
    };
  });

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-vault-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !spinning) {
          handleDismiss();
        }
      }}
    >
      <div className="relative w-full max-w-lg my-auto rounded-[28px] bg-white shadow-[0_32px_90px_-16px_rgba(15,23,42,0.5)] border border-slate-200/90 max-h-[94vh] overflow-y-auto">
        {/* Top antique-gold hairline accent */}
        <div className="h-1 w-full bg-gradient-to-r from-[#0F172A] via-[#D4AF37] to-[#BE123C]" />

        {/* Header: Centered Title + Top-Right Kapat button */}
        <div className="relative px-5 pt-5 pb-1 sm:px-7 sm:pt-6">
          <button
            type="button"
            onClick={handleDismiss}
            disabled={spinning}
            aria-label="Kapat"
            className="absolute right-4 top-4 sm:right-5 sm:top-5 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <span>Kapat</span>
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="text-center pt-6 sm:pt-2 px-4">
            {isPreview && (
              <div className="mb-1.5 inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase text-amber-800">
                Süper Admin Canlı Önizleme
              </div>
            )}
            <h2
              id="welcome-vault-title"
              className="text-xl sm:text-[23px] font-extrabold tracking-tight text-[#0F172A]"
            >
              Mahfaza Hazine Kasası
            </h2>
            {!hasFinishedSpin && (
              <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-slate-500 max-w-sm mx-auto">
                Ücretsiz çevir, kadim mührünü aç ve hediyeni kap. Satın alma zorunluluğu yoktur.
              </p>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="px-5 pb-6 pt-2 sm:px-7 sm:pb-7">
          {/* Ancient Vault Dial & 7 Sacred Seals (Icon + Readable Seal Label on Every Slice) */}
          <div className="relative mx-auto w-[300px] h-[300px] sm:w-[336px] sm:h-[336px] flex items-center justify-center my-2 select-none">
            {/* Soft ambient vault aura */}
            <div
              className={`absolute inset-2 rounded-full pointer-events-none transition-all duration-700 ${
                hasFinishedSpin
                  ? 'bg-[radial-gradient(circle,rgba(190,18,60,0.16)_0%,rgba(212,175,55,0.10)_50%,transparent_72%)]'
                  : 'bg-[radial-gradient(circle,rgba(15,23,42,0.09)_0%,rgba(212,175,55,0.08)_55%,transparent_74%)]'
              }`}
            />

            {/* Sharp 12 o'clock Crimson & Antique-Gold Lock Pointer */}
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none drop-shadow-[0_4px_6px_rgba(15,23,42,0.45)]">
              <svg width="34" height="32" viewBox="0 0 34 32" fill="none">
                <path
                  d="M17 30L5.5 7.5C4.7 5.9 5.9 4 7.7 4H26.3C28.1 4 29.3 5.9 28.5 7.5L17 30Z"
                  fill="#BE123C"
                  stroke="#F5D06B"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <circle cx="17" cy="11.5" r="2.8" fill="#FEF3C7" />
              </svg>
            </div>

            {/* Outer Brushed Dark-Slate & Antique-Gold Metallic Vault Bezel (Static Frame) */}
            <svg
              viewBox="0 0 320 320"
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="vaultSlateRim" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#334155" />
                  <stop offset="45%" stopColor="#0F172A" />
                  <stop offset="100%" stopColor="#1E293B" />
                </linearGradient>
                <linearGradient id="vaultGoldTrim" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#F5D06B" />
                  <stop offset="48%" stopColor="#B8860B" />
                  <stop offset="100%" stopColor="#FDE68A" />
                </linearGradient>
              </defs>

              <circle
                cx="160"
                cy="160"
                r="155"
                fill="none"
                stroke="url(#vaultSlateRim)"
                strokeWidth="12"
              />
              <circle
                cx="160"
                cy="160"
                r="159"
                fill="none"
                stroke="url(#vaultGoldTrim)"
                strokeWidth="1.6"
                strokeOpacity="0.9"
              />
              <circle
                cx="160"
                cy="160"
                r="143.5"
                fill="none"
                stroke="url(#vaultGoldTrim)"
                strokeWidth="2.2"
              />

              {bezelTicks.map((tick) => (
                <line
                  key={tick.key}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={tick.isMajor ? '#F5D06B' : '#94A3B8'}
                  strokeWidth={tick.isMajor ? '1.6' : '0.9'}
                  strokeOpacity={tick.isMajor ? '0.95' : '0.45'}
                  strokeLinecap="round"
                />
              ))}
            </svg>

            {/* Rotating 7-Seal Jewel Dial */}
            <div
              className="w-[89.5%] h-[89.5%] rounded-full overflow-hidden shadow-[inset_0_0_24px_rgba(15,23,42,0.55)]"
              style={{
                transform: `rotate(${wheelRotation}deg)`,
                transition: dialTransitionEnabled
                  ? 'transform 4.2s cubic-bezier(0.14, 0.85, 0.18, 1)'
                  : 'none',
              }}
            >
              <svg viewBox="0 0 320 320" className="w-full h-full">
                <defs>
                  <radialGradient id="winnerCrimsonGlow" cx="50%" cy="45%" r="65%">
                    <stop offset="0%" stopColor="#E11D48" />
                    <stop offset="70%" stopColor="#BE123C" />
                    <stop offset="100%" stopColor="#881337" />
                  </radialGradient>
                </defs>

                {vaultSlices.map((slice, idx) => {
                  const startDeg = idx * sliceAngle;
                  const endDeg = (idx + 1) * sliceAngle;
                  const midDeg = startDeg + sliceAngle / 2;

                  const appearance = resolveWheelSliceAppearance({
                    sliceIndex: idx,
                    winningIndex: winningSliceIndex,
                    hasFinishedSpin,
                  });

                  const isDimmed = hasFinishedSpin && !appearance.isWinner;

                  return (
                    <g key={`${slice.seal.id}-${idx}`}>
                      <path
                        d={buildWedgePath(160, 160, 159, startDeg, endDeg)}
                        fill={appearance.isWinner ? 'url(#winnerCrimsonGlow)' : appearance.fill}
                        stroke={appearance.isWinner ? '#FDE68A' : 'rgba(245, 208, 107, 0.45)'}
                        strokeWidth={appearance.isWinner ? '2.6' : '1.4'}
                        className="transition-all duration-700"
                      />

                      {/* Radially aligned Icon + Crisp Seal Name + Short Attribute */}
                      <g
                        transform={`translate(160, 160) rotate(${midDeg.toFixed(2)})`}
                        className="transition-all duration-700"
                      >
                        {/* Outer Emblem Halo + SVG Icon */}
                        <circle
                          cx="0"
                          cy="-118"
                          r="17"
                          fill={
                            appearance.isWinner
                              ? 'rgba(253, 230, 138, 0.22)'
                              : isDimmed
                              ? 'rgba(148, 163, 184, 0.18)'
                              : 'rgba(15, 23, 42, 0.28)'
                          }
                          stroke={
                            appearance.isWinner
                              ? '#FDE68A'
                              : isDimmed
                              ? '#CBD5E1'
                              : 'rgba(253, 230, 138, 0.48)'
                          }
                          strokeWidth={appearance.isWinner ? '1.6' : '1.1'}
                        />
                        <g transform="translate(-11, -129)">
                          <SacredSealGlyph
                            sealId={slice.seal.id}
                            color={appearance.text}
                            accent={appearance.accent}
                            size={22}
                          />
                        </g>

                        {/* Bold Turkish Seal Name */}
                        <text
                          x="0"
                          y="-86"
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={appearance.text}
                          fontSize="10.2"
                          fontWeight="800"
                          letterSpacing="0.01em"
                          style={{
                            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
                            textShadow: isDimmed ? 'none' : '0 1px 2px rgba(15,23,42,0.55)',
                          }}
                        >
                          {slice.seal.name}
                        </text>

                        {/* Crisp Attribute Subtitle */}
                        <text
                          x="0"
                          y="-73.5"
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={appearance.subtext}
                          fontSize="7.4"
                          fontWeight="700"
                          letterSpacing="0.04em"
                          style={{
                            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
                          }}
                        >
                          {slice.seal.shortAttribute}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* Inner brass ornamental circle */}
                <circle
                  cx="160"
                  cy="160"
                  r="43"
                  fill="none"
                  stroke="rgba(245, 208, 107, 0.58)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
              </svg>
            </div>

            {/* Center Antique-Gold & Ivory Vault Lock Medallion */}
            <div
              className={`absolute z-20 w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full p-[3px] shadow-[0_10px_24px_rgba(15,23,42,0.42)] transition-all duration-700 ${
                hasFinishedSpin
                  ? 'bg-gradient-to-br from-[#FDE68A] via-[#D4AF37] to-[#BE123C] ring-4 ring-[#FDE68A]/45'
                  : 'bg-gradient-to-br from-[#F5D06B] via-[#B8860B] to-[#785812] ring-2 ring-slate-900/40'
              }`}
            >
              <div
                className="w-full h-full rounded-full bg-gradient-to-b from-white to-[#F8FAFC] border border-[#E2E8F0] flex flex-col items-center justify-center"
                style={{
                  transform: spinning
                    ? 'rotate(-180deg)'
                    : hasFinishedSpin
                    ? 'rotate(12deg)'
                    : 'rotate(0deg)',
                  transition: 'transform 4.2s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <SacredSealGlyph
                  sealId={hasFinishedSpin ? winningSeal.id : 'kuzgun'}
                  color={hasFinishedSpin ? '#BE123C' : '#0F172A'}
                  accent="#B8860B"
                  size={22}
                />
                <span className="mt-0.5 text-[7px] font-black tracking-[0.16em] text-[#0F172A] uppercase">
                  MAHFAZA
                </span>
              </div>
            </div>
          </div>

          {/* PRE-SPIN: Consent Checkbox + Rules + Spin CTA */}
          {!awardedCoupon ? (
            <div className="mt-3 space-y-3.5">
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/75 px-3.5 py-3">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    disabled={spinning}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#BE123C] focus:ring-[#BE123C] cursor-pointer shrink-0"
                  />
                  <span className="text-xs sm:text-[13px] text-slate-700 leading-snug font-medium">
                    Kampanya koşullarını okudum, onaylıyorum.
                  </span>
                </label>

                <div className="mt-2 pl-6">
                  <button
                    type="button"
                    onClick={() => setRulesExpanded((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-[#BE123C] hover:decoration-[#BE123C] transition-colors cursor-pointer"
                  >
                    <span>Kampanya koşulları</span>
                    {rulesExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {rulesExpanded && (
                    <div className="mt-2.5 rounded-xl bg-white border border-slate-200 p-3 text-[11px] text-slate-600 leading-relaxed space-y-1.5">
                      <p>{campaign.disclosureText}</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-500">
                        <li>
                          Kasa tamamen ücretsizdir; herhangi bir satın alma zorunluluğu yoktur.
                        </li>
                        <li>
                          Kazanılan kupon tek kullanımlıktır ve oluşturulduktan itibaren{' '}
                          <strong className="text-slate-700">{validityHoursDisplay} saat</strong>{' '}
                          geçerlidir.
                        </li>
                        <li>
                          İndirim tutarı seçilen pakete göre uygulanır (maksimum{' '}
                          <strong className="text-slate-700">
                            {maxDiscountDisplay.toLocaleString('tr-TR')} TL
                          </strong>{' '}
                          üst sınır).
                        </li>
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 text-center">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={handleSpin}
                disabled={!consentChecked || spinning || cooldownLocked}
                className={`w-full rounded-xl py-3.5 px-5 text-sm sm:text-[15px] font-bold tracking-wide transition-all cursor-pointer ${
                  consentChecked && !spinning && !cooldownLocked
                    ? 'bg-gradient-to-r from-[#BE123C] via-[#9F1239] to-[#881337] hover:from-[#9F1239] hover:to-[#6F0F2D] text-white shadow-[0_12px_28px_-8px_rgba(190,18,60,0.55)] active:scale-[0.99] border border-[#F5D06B]/30'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                }`}
              >
                {spinning ? 'Kadim Mühürler Dönüyor...' : 'Mührü Çevir & Kasayı Aç'}
              </button>
            </div>
          ) : (
            /* POST-SPIN: Cooldown Countdown Bar -> Kuzgunun Kehaneti -> Tebrikler! Reward & Coupon Card */
            <div ref={resultSectionRef} className="mt-4 space-y-3">
              {/* 1. Live Re-Spin Cooldown Bar (or Ready-to-Respin Unlock Banner when timer hits 0) */}
              {cooldownLocked && nextSpinAt ? (
                <div className="rounded-2xl bg-[#1E293B] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                  <div className="flex items-center gap-2 text-xs sm:text-[13px] font-medium text-slate-200">
                    <Clock className="w-4 h-4 text-[#F5D06B] shrink-0" />
                    <span>Yeni çevirme hakkına kalan süre:</span>
                  </div>
                  <span className="inline-flex items-center rounded-full bg-[#BE123C] px-3 py-1 text-xs font-extrabold tabular-nums tracking-tight text-white shadow-inner">
                    {cooldownCountdownText}
                  </span>
                </div>
              ) : !isPreview ? (
                <div className="rounded-2xl bg-emerald-950 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm border border-emerald-700/50">
                  <div className="flex items-center gap-2 text-xs sm:text-[13px] font-medium text-emerald-100">
                    <RotateCw className="w-4 h-4 text-[#F5D06B] shrink-0" />
                    <span>Yeni çevirme hakkın açıldı!</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleUnlockRespin}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#BE123C] to-[#9F1239] hover:from-[#9F1239] hover:to-[#881337] px-3.5 py-1 text-xs font-extrabold text-white transition-colors cursor-pointer"
                  >
                    <span>Mührü Çevir &amp; Kasayı Aç</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#1E293B] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                  <div className="flex items-center gap-2 text-xs sm:text-[13px] font-medium text-slate-200">
                    <Clock className="w-4 h-4 text-[#F5D06B] shrink-0" />
                    <span>Kupon geçerlilik süresi:</span>
                  </div>
                  <span className="inline-flex items-center rounded-full bg-[#BE123C] px-3 py-1 text-xs font-extrabold tabular-nums tracking-tight text-white shadow-inner">
                    {couponCountdownText}
                  </span>
                </div>
              )}

              {/* 2. Kuzgunun Kehaneti (Shareable Exam Prophecy Box) */}
              <div className="rounded-2xl bg-gradient-to-br from-[#FFFDF7] via-[#FEFCE8]/55 to-[#FFFBEB] border border-[#E5C97B]/80 px-4 py-3.5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#BE123C] to-[#881337] border border-[#F5D06B]/70 flex items-center justify-center shrink-0 shadow-sm">
                      <SacredSealGlyph
                        sealId={winningSeal.id}
                        color="#FFFFFF"
                        accent="#FDE68A"
                        size={22}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#9A6B11]">
                        Kuzgunun Kehaneti
                      </p>
                      <p className="text-xs sm:text-[13px] font-extrabold text-[#0F172A] truncate">
                        {winningSeal.announcement} · {winningSeal.sealTitle}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyProphecy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/60 bg-white hover:bg-[#FEF9E7] px-2.5 py-1.5 text-[11px] font-bold text-[#78530E] transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedProphecy ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Kopyalandı</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Kehanetimi Kopyala</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="mt-2.5 text-xs sm:text-[13px] leading-relaxed text-slate-700 italic border-l-2 border-[#D4AF37] pl-3">
                  &ldquo;{winningSeal.prophecy}&rdquo;
                </p>
              </div>

              {/* 3. Tebrikler! Vibrant Reward & One-Click Copyable Coupon Banner */}
              <div className="rounded-2xl bg-gradient-to-br from-[#BE123C] via-[#9F1239] to-[#881337] text-white p-4 sm:p-5 shadow-md border border-[#F5D06B]/30">
                <div className="text-center">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#FDE68A]">
                    Tebrikler!
                  </p>
                  <h3 className="mt-1 text-lg sm:text-xl font-extrabold tracking-tight text-white">
                    {awardedCoupon.segmentLabel}
                  </h3>
                  <p className="mt-1 text-xs text-rose-100/90 leading-relaxed">
                    {awardedCoupon.description}
                  </p>
                </div>

                <div className="mt-3.5 rounded-xl bg-white/15 backdrop-blur-xs border border-white/25 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-100/80">
                      Hediye Kupon Kodunuz
                    </p>
                    <p className="font-mono text-base sm:text-lg font-extrabold tracking-[0.12em] text-white truncate">
                      {awardedCoupon.code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCoupon}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white text-[#9F1239] hover:bg-rose-50 px-3 py-2 text-xs font-bold shadow-xs transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedCoupon ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Kopyalandı</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Kopyala</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Compact Gift Voucher Terms Box */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 px-4 py-3 text-[11px] text-slate-600 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#BE123C] shrink-0" />
                  <span>Hediye Çeki Kullanım Koşulları</span>
                </div>
                <ul className="list-disc pl-4 space-y-0.5 leading-relaxed">
                  <li>
                    Minimum sipariş tutarı:{' '}
                    <strong className="text-slate-800">
                      {awardedCoupon.minOrderTry.toLocaleString('tr-TR')} TL
                    </strong>
                    {awardedCoupon.maxDiscountCapTry > 0 && (
                      <>
                        {' '}
                        · Maksimum indirim:{' '}
                        <strong className="text-slate-800">
                          {awardedCoupon.maxDiscountCapTry.toLocaleString('tr-TR')} TL
                        </strong>
                      </>
                    )}
                  </li>
                  <li>
                    Kupon kodunuz kayıt sırasında otomatik uygulanır; tek kullanımlıktır ve başka
                    kampanyalarla birleştirilemez.
                  </li>
                  <li>
                    Kupon geçerlilik süresi: <strong>{couponCountdownText}</strong> (ilk ücretli
                    üyeliğinizde geçerlidir).
                  </li>
                </ul>
              </div>

              {/* Primary Conversion CTA -> Existing 3-Step Registration Wizard */}
              <button
                type="button"
                onClick={handleClaim}
                className="w-full rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white py-3.5 px-5 text-sm sm:text-[15px] font-bold shadow-lg shadow-slate-900/20 transition-all active:scale-[0.99] cursor-pointer"
              >
                {isPreview
                  ? 'Önizlemeyi Kapat'
                  : 'Üye Ol / Giriş Yap & İndirimi Kullan'}
              </button>

              {/* Locked Re-Spin Button Indicator during active cooldown */}
              {!isPreview && cooldownLocked && (
                <button
                  type="button"
                  disabled
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 py-2.5 px-4 text-xs font-bold cursor-not-allowed"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Mührü Çevir &amp; Kasayı Aç ({cooldownCountdownText})</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WelcomeWheelModal;
