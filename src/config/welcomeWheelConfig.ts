import type {
  CommercialBasePlanId,
  PlanKey,
  WelcomeCouponRecord,
  WelcomeCouponValidationResult,
  WelcomeWheelCampaign,
  WelcomeWheelFunnelStats,
  WelcomeWheelSegment,
} from '../types';

export const WELCOME_WHEEL_CAMPAIGN_CFG_TITLE = '__MAHFAZA_CFG__:welcome_wheel_campaign';
export const WELCOME_WHEEL_COUPONS_CFG_TITLE = '__MAHFAZA_CFG__:welcome_wheel_coupons';
export const WELCOME_WHEEL_FUNNEL_CFG_TITLE = '__MAHFAZA_CFG__:welcome_wheel_funnel';
export const WELCOME_WHEEL_LOCAL_STORAGE_KEY = 'mahfaza_welcome_wheel_v1';
export const COUPON_NOTE_MARKER = '[MHF_WELCOME_COUPON]:';

export const WELCOME_ELIGIBLE_PLAN_OPTIONS: Array<{
  id: string;
  label: string;
  priceHint: string;
}> = [
  { id: 'coaching_one_on_one', label: 'Mahfaza Birebir Koçluk', priceHint: '3.990 TL/ay' },
  { id: 'coaching_box', label: 'Mahfaza Koçluk Kutusu', priceHint: '5.490 TL/ay' },
  { id: 'coaching_base', label: 'Öğrenci Koçluğu (Modüler)', priceHint: '4.490 TL/ay' },
  { id: 'coaching_mock_bundle', label: 'Koçluk + Deneme Kulübü', priceHint: '5.990 TL/ay' },
  { id: 'mock_club_only', label: 'Deneme Kulübü', priceHint: '1.790 TL/ay' },
  { id: 'student_plus', label: 'Öğrenci Plus', priceHint: '350 TL/ay' },
  { id: 'student_pro', label: 'Öğrenci Pro', priceHint: '500 TL/ay' },
  { id: 'student_elite', label: 'Öğrenci Elite', priceHint: '700 TL/ay' },
];

export const DEFAULT_WELCOME_WHEEL_SEGMENTS: WelcomeWheelSegment[] = [
  {
    id: 'seg-welcome-5pct',
    label: '%5 Hoş Geldin İndirimi',
    shortLabel: '%5 İndirim',
    description: 'İlk ücretli üyelik siparişinde %5 hoş geldin avantajı (maks. 500 TL).',
    discountType: 'percent',
    discountValue: 5,
    minOrderTry: 1500,
    maxDiscountCapTry: 500,
    eligiblePlans: [],
    excludedPlans: ['student_free', 'coach_free'],
    validityHours: 72,
    totalIssuanceLimit: 2000,
    weight: 45,
    color: '#0F766E',
    textColor: '#FFFFFF',
    isDeterministicDefault: true,
    active: true,
    sortOrder: 1,
  },
  {
    id: 'seg-welcome-200tl',
    label: '200 TL Hoş Geldin İndirimi',
    shortLabel: '200 TL',
    description: 'Koçluk paketlerinde geçerli 200 TL anında hoş geldin indirimi.',
    discountType: 'fixed_try',
    discountValue: 200,
    minOrderTry: 3000,
    maxDiscountCapTry: 500,
    eligiblePlans: [],
    excludedPlans: ['student_free', 'coach_free', 'mock_club_only'],
    validityHours: 72,
    totalIssuanceLimit: 1000,
    weight: 25,
    color: '#0F172A',
    textColor: '#FFFFFF',
    isDeterministicDefault: false,
    active: true,
    sortOrder: 2,
  },
  {
    id: 'seg-welcome-300tl',
    label: '300 TL Koçluk Avantajı',
    shortLabel: '300 TL',
    description: '3 ay ve üzeri Birebir Koçluk / Koçluk Kutusu paketlerinde 300 TL indirim.',
    discountType: 'fixed_try',
    discountValue: 300,
    minOrderTry: 5000,
    maxDiscountCapTry: 500,
    eligiblePlans: ['coaching_one_on_one', 'coaching_box', 'coaching_base', 'coaching_mock_bundle'],
    excludedPlans: ['student_free', 'coach_free', 'mock_club_only'],
    validityHours: 72,
    totalIssuanceLimit: 500,
    weight: 12,
    color: '#10B981',
    textColor: '#06281E',
    isDeterministicDefault: false,
    active: true,
    sortOrder: 3,
  },
  {
    id: 'seg-welcome-7pct',
    label: '%7 Akademi Başlangıç İndirimi',
    shortLabel: '%7 İndirim',
    description: 'İlk üyelik paketinde %7 indirim (en fazla 500 TL indirim tavanı).',
    discountType: 'percent',
    discountValue: 7,
    minOrderTry: 3500,
    maxDiscountCapTry: 500,
    eligiblePlans: [],
    excludedPlans: ['student_free', 'coach_free', 'mock_club_only'],
    validityHours: 72,
    totalIssuanceLimit: 400,
    weight: 8,
    color: '#1E293B',
    textColor: '#F8FAFC',
    isDeterministicDefault: false,
    active: true,
    sortOrder: 4,
  },
  {
    id: 'seg-welcome-150tl',
    label: '150 TL İlk Üyelik İndirimi',
    shortLabel: '150 TL',
    description: 'Seçili koçluk ve dijital paketlerde geçerli 150 TL indirim.',
    discountType: 'fixed_try',
    discountValue: 150,
    minOrderTry: 2000,
    maxDiscountCapTry: 500,
    eligiblePlans: [],
    excludedPlans: ['student_free', 'coach_free', 'mock_club_only'],
    validityHours: 72,
    totalIssuanceLimit: 1200,
    weight: 6,
    color: '#D97706',
    textColor: '#FFFFFF',
    isDeterministicDefault: false,
    active: true,
    sortOrder: 5,
  },
  {
    id: 'seg-welcome-500tl',
    label: '500 TL Zirve Koçluk İndirimi',
    shortLabel: '500 TL',
    description: '6 ve 12 aylık Koçluk Kutusu / Birebir Koçluk paketlerinde 500 TL indirim.',
    discountType: 'fixed_try',
    discountValue: 500,
    minOrderTry: 10000,
    maxDiscountCapTry: 500,
    eligiblePlans: ['coaching_one_on_one', 'coaching_box', 'coaching_mock_bundle'],
    excludedPlans: ['student_free', 'coach_free', 'mock_club_only'],
    validityHours: 72,
    totalIssuanceLimit: 200,
    weight: 4,
    color: '#0369A1',
    textColor: '#FFFFFF',
    isDeterministicDefault: false,
    active: true,
    sortOrder: 6,
  },
];

export const DEFAULT_WELCOME_WHEEL_CAMPAIGN: WelcomeWheelCampaign = {
  id: 'welcome-wheel-primary',
  enabled: true,
  status: 'published',
  mode: 'deterministic',
  legalClearanceConfirmed: false,
  title: "MAHFAZA'YA HOŞ GELDİN!",
  subtitle: 'İlk üyeliğine özel avantajını keşfet.',
  disclosureText:
    'Bu kampanya ilk kez kayıt olan kullanıcılar için tanımlanan sabit hoş geldin avantajıdır; çekiliş veya şans oyunu değildir. Kuponlar tek kullanımlıktır ve indirim üst sınırı uygulanır.',
  displayDelaySeconds: 3,
  startsAt: '2026-01-01T00:00:00.000Z',
  endsAt: '2027-12-31T23:59:59.000Z',
  defaultValidityHours: 72,
  defaultMaxDiscountCapTry: 500,
  segments: DEFAULT_WELCOME_WHEEL_SEGMENTS,
  version: 1,
};

export const DEFAULT_WELCOME_WHEEL_FUNNEL: WelcomeWheelFunnelStats = {
  impressions: 0,
  spins: 0,
  couponsIssued: 0,
  registrationConversions: 0,
};

export function normalizeWelcomeWheelSegment(
  raw: Partial<WelcomeWheelSegment>,
  fallbackIndex = 0
): WelcomeWheelSegment {
  const discountType = raw.discountType === 'fixed_try' ? 'fixed_try' : 'percent';
  const rawVal = Number(raw.discountValue);
  const discountValue =
    discountType === 'percent'
      ? Math.max(1, Math.min(35, Number.isFinite(rawVal) ? Math.round(rawVal) : 5))
      : Math.max(25, Math.min(2000, Number.isFinite(rawVal) ? Math.round(rawVal) : 200));
  const rawCap = Number(raw.maxDiscountCapTry);
  const maxDiscountCapTry = Math.max(
    50,
    Math.min(2000, Number.isFinite(rawCap) ? Math.round(rawCap) : 500)
  );
  const rawMin = Number(raw.minOrderTry);
  const minOrderTry = Math.max(0, Math.min(50000, Number.isFinite(rawMin) ? Math.round(rawMin) : 1500));
  const rawHours = Number(raw.validityHours);
  const validityHours = Math.max(6, Math.min(720, Number.isFinite(rawHours) ? Math.round(rawHours) : 72));
  const rawLimit = Number(raw.totalIssuanceLimit);
  const totalIssuanceLimit = Math.max(
    1,
    Math.min(100000, Number.isFinite(rawLimit) ? Math.round(rawLimit) : 1000)
  );
  const rawWeight = Number(raw.weight);
  const weight = Math.max(1, Math.min(100, Number.isFinite(rawWeight) ? Math.round(rawWeight) : 10));

  const label =
    typeof raw.label === 'string' && raw.label.trim()
      ? raw.label.trim().slice(0, 64)
      : discountType === 'percent'
      ? `%${discountValue} Hoş Geldin İndirimi`
      : `${discountValue} TL İndirim`;
  const shortLabel =
    typeof raw.shortLabel === 'string' && raw.shortLabel.trim()
      ? raw.shortLabel.trim().slice(0, 18)
      : discountType === 'percent'
      ? `%${discountValue} İndirim`
      : `${discountValue} TL`;

  const palette = ['#0F766E', '#0F172A', '#10B981', '#1E293B', '#D97706', '#0369A1'];
  const color =
    typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color.trim())
      ? raw.color.trim()
      : palette[fallbackIndex % palette.length];
  const textColor =
    typeof raw.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.textColor.trim())
      ? raw.textColor.trim()
      : color === '#10B981'
      ? '#06281E'
      : '#FFFFFF';

  const eligiblePlans = Array.isArray(raw.eligiblePlans)
    ? Array.from(new Set(raw.eligiblePlans.map((x) => String(x).trim()).filter(Boolean)))
    : [];
  const excludedPlans = Array.isArray(raw.excludedPlans)
    ? Array.from(new Set(raw.excludedPlans.map((x) => String(x).trim()).filter(Boolean)))
    : ['student_free', 'coach_free'];

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 48)
        : `seg-custom-${fallbackIndex + 1}`,
    label,
    shortLabel,
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 220)
        : `${label} — İlk üyeliğe özel hoş geldin avantajı.`,
    discountType,
    discountValue,
    minOrderTry,
    maxDiscountCapTry,
    eligiblePlans,
    excludedPlans,
    validityHours,
    totalIssuanceLimit,
    weight,
    color,
    textColor,
    isDeterministicDefault: Boolean(raw.isDeterministicDefault),
    active: raw.active !== false,
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : fallbackIndex + 1,
  };
}

export function normalizeWelcomeWheelCampaign(
  raw?: Partial<WelcomeWheelCampaign> | null
): WelcomeWheelCampaign {
  const def = DEFAULT_WELCOME_WHEEL_CAMPAIGN;
  if (!raw || typeof raw !== 'object') {
    return {
      ...def,
      segments: def.segments.map((s) => ({
        ...s,
        eligiblePlans: [...s.eligiblePlans],
        excludedPlans: [...s.excludedPlans],
      })),
    };
  }

  const legalClearanceConfirmed = Boolean(raw.legalClearanceConfirmed);
  // Enforce legal compliance gate: weighted mode is NEVER allowed unless legalClearanceConfirmed === true
  const mode =
    raw.mode === 'weighted' && legalClearanceConfirmed ? 'weighted' : 'deterministic';
  const status =
    raw.status === 'draft' || raw.status === 'paused' || raw.status === 'published'
      ? raw.status
      : def.status;

  const rawSegments =
    Array.isArray(raw.segments) && raw.segments.length > 0
      ? raw.segments.map((seg, idx) => normalizeWelcomeWheelSegment(seg, idx))
      : def.segments.map((s) => ({
          ...s,
          eligiblePlans: [...s.eligiblePlans],
          excludedPlans: [...s.excludedPlans],
        }));

  rawSegments.sort((a, b) => a.sortOrder - b.sortOrder);

  // Guarantee at least one active deterministic default segment
  const activeSegments = rawSegments.filter((s) => s.active);
  if (activeSegments.length > 0 && !activeSegments.some((s) => s.isDeterministicDefault)) {
    activeSegments[0].isDeterministicDefault = true;
  }

  const delaySec = Number(raw.displayDelaySeconds);
  const displayDelaySeconds = Number.isFinite(delaySec)
    ? Math.max(1, Math.min(30, Math.round(delaySec)))
    : def.displayDelaySeconds;

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : def.id,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : def.enabled,
    status,
    mode,
    legalClearanceConfirmed,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 80)
        : def.title,
    subtitle:
      typeof raw.subtitle === 'string' && raw.subtitle.trim()
        ? raw.subtitle.trim().slice(0, 140)
        : def.subtitle,
    disclosureText:
      typeof raw.disclosureText === 'string' && raw.disclosureText.trim()
        ? raw.disclosureText.trim().slice(0, 320)
        : def.disclosureText,
    displayDelaySeconds,
    startsAt:
      typeof raw.startsAt === 'string' && !Number.isNaN(Date.parse(raw.startsAt))
        ? raw.startsAt
        : def.startsAt,
    endsAt:
      typeof raw.endsAt === 'string' && !Number.isNaN(Date.parse(raw.endsAt))
        ? raw.endsAt
        : def.endsAt,
    defaultValidityHours: Math.max(
      6,
      Math.min(720, Math.round(Number(raw.defaultValidityHours) || def.defaultValidityHours))
    ),
    defaultMaxDiscountCapTry: Math.max(
      50,
      Math.min(2000, Math.round(Number(raw.defaultMaxDiscountCapTry) || def.defaultMaxDiscountCapTry))
    ),
    segments: rawSegments,
    version: typeof raw.version === 'number' && raw.version > 0 ? raw.version : 1,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

export function isWelcomeCampaignActiveNow(
  campaign: WelcomeWheelCampaign,
  nowMs = Date.now()
): boolean {
  if (!campaign.enabled || campaign.status !== 'published') return false;
  const activeSegments = campaign.segments.filter((s) => s.active);
  if (activeSegments.length === 0) return false;
  const startMs = Date.parse(campaign.startsAt);
  const endMs = Date.parse(campaign.endsAt);
  if (Number.isFinite(startMs) && nowMs < startMs) return false;
  if (Number.isFinite(endMs) && nowMs > endMs) return false;
  return true;
}

export function selectSpinSegment(
  campaign: WelcomeWheelCampaign,
  randomUnit?: number
): WelcomeWheelSegment | null {
  const activeSegments = campaign.segments.filter((s) => s.active);
  if (activeSegments.length === 0) return null;

  // Strict legal gate: deterministic mode unless BOTH mode === 'weighted' AND legalClearanceConfirmed === true
  if (campaign.mode !== 'weighted' || !campaign.legalClearanceConfirmed) {
    return activeSegments.find((s) => s.isDeterministicDefault) || activeSegments[0];
  }

  const totalWeight = activeSegments.reduce((sum, s) => sum + Math.max(1, s.weight || 1), 0);
  const unit =
    typeof randomUnit === 'number' && randomUnit >= 0 && randomUnit < 1
      ? randomUnit
      : Math.random();
  let cursor = unit * totalWeight;
  for (const seg of activeSegments) {
    cursor -= Math.max(1, seg.weight || 1);
    if (cursor <= 0) return seg;
  }
  return activeSegments[activeSegments.length - 1];
}

export function evaluateWelcomeCouponDiscount(params: {
  coupon: WelcomeCouponRecord;
  planId: PlanKey | CommercialBasePlanId | string;
  orderSubtotalTry: number;
  nowMs?: number;
  alreadyRedeemedByUser?: boolean;
}): WelcomeCouponValidationResult {
  const { coupon, planId, orderSubtotalTry, nowMs = Date.now(), alreadyRedeemedByUser = false } = params;
  const subtotal = Math.max(0, Math.round(Number(orderSubtotalTry) || 0));

  if (alreadyRedeemedByUser) {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Bu hesap daha önce bir hoş geldin kuponu kullandı. Her hesap için yalnızca 1 kupon geçerlidir.',
    };
  }

  if (coupon.status === 'redeemed') {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Bu kupon kodu daha önce kullanılmış.',
    };
  }

  if (coupon.status === 'revoked') {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Bu kupon kodu yönetici tarafından iptal edilmiş.',
    };
  }

  const expiresMs = Date.parse(coupon.expiresAt);
  if (coupon.status === 'expired' || (Number.isFinite(expiresMs) && nowMs > expiresMs)) {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Bu kupon kodunun geçerlilik süresi dolmuş.',
    };
  }

  if (subtotal <= 0 || planId === 'student_free' || planId === 'coach_free' || planId === 'free') {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Hoş geldin kuponu yalnızca ücretli paketlerde geçerlidir.',
    };
  }

  const normalizedPlan = String(planId || '').trim();
  if (coupon.excludedPlans.includes(normalizedPlan)) {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Bu kupon seçtiğiniz paket kapsamında geçerli değildir. Koçluk paketlerinden birini seçebilirsiniz.',
    };
  }

  if (coupon.eligiblePlans.length > 0 && !coupon.eligiblePlans.includes(normalizedPlan)) {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Bu kupon yalnızca kampanya kapsamındaki belirli paketlerde geçerlidir.',
    };
  }

  // Commercial margin guardrail: protect 1.790 TL Mock Club from excessive fixed TL discounts (>10%)
  if (
    normalizedPlan === 'mock_club_only' &&
    coupon.discountType === 'fixed_try' &&
    coupon.discountValue > Math.round(subtotal * 0.1)
  ) {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: 'Sabit tutarlı bu kupon Deneme Kulübü (1.790 TL) tekli paketinde kullanılamaz.',
    };
  }

  if (coupon.minOrderTry > 0 && subtotal < coupon.minOrderTry) {
    return {
      valid: false,
      code: coupon.code,
      discountTry: 0,
      finalTotalTry: subtotal,
      error: `Bu kupon en az ${coupon.minOrderTry.toLocaleString('tr-TR')} TL tutarındaki siparişlerde geçerlidir.`,
    };
  }

  const rawDiscount =
    coupon.discountType === 'percent'
      ? Math.round((subtotal * coupon.discountValue) / 100)
      : Math.round(coupon.discountValue);

  const cap = Math.max(0, Math.round(coupon.maxDiscountCapTry || 500));
  const maxSafeDiscount = Math.max(0, subtotal - 1);
  const discountTry = Math.min(rawDiscount, cap, maxSafeDiscount);
  const finalTotalTry = Math.max(1, subtotal - discountTry);

  return {
    valid: discountTry > 0,
    code: coupon.code,
    label: coupon.segmentLabel,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    discountTry,
    finalTotalTry,
    expiresAt: coupon.expiresAt,
    minOrderTry: coupon.minOrderTry,
    maxDiscountCapTry: cap,
  };
}

export function embedWelcomeCouponInNote(
  note: string,
  payload: {
    code: string;
    label: string;
    discountTry: number;
    originalSubtotalTry: number;
    finalTotalTry: number;
  }
): string {
  const clean = (note || '').trim();
  const tag = `${COUPON_NOTE_MARKER}${JSON.stringify(payload)}`;
  return clean ? `${clean}\n${tag}` : tag;
}

export interface LocalWelcomeWheelState {
  dismissed?: boolean;
  spun?: boolean;
  nextSpinAt?: string;
  code?: string;
  segmentId?: string;
  sealId?: string;
  segmentLabel?: string;
  description?: string;
  expiresAt?: string;
  discountType?: 'percent' | 'fixed_try';
  discountValue?: number;
  maxDiscountCapTry?: number;
  minOrderTry?: number;
  redeemed?: boolean;
  updatedAt?: string;
}

export function readLocalWelcomeWheelState(): LocalWelcomeWheelState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(WELCOME_WHEEL_LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalWelcomeWheelState;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLocalWelcomeWheelState(state: LocalWelcomeWheelState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      WELCOME_WHEEL_LOCAL_STORAGE_KEY,
      JSON.stringify({ ...state, updatedAt: new Date().toISOString() })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function getActiveStoredWelcomeCouponCode(): string | null {
  const st = readLocalWelcomeWheelState();
  if (!st || !st.code || st.redeemed) return null;
  if (st.expiresAt && Date.parse(st.expiresAt) <= Date.now()) return null;
  return st.code.trim().toUpperCase();
}
