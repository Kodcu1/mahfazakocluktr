export type LegalModalType = 'mesafeli_satis' | 'iptal_iade' | 'kvkk';

export interface LegalAndShopierSettings {
  providerName: string;
  providerEmail: string;
  providerPhone: string;
  providerCity: string;
  providerAddress: string;
  /** Optional — stays completely hidden on public site while empty */
  taxOffice: string;
  /** Optional — stays completely hidden on public site while empty */
  taxNumber: string;
  /** Package key/id -> validated https:// Shopier checkout URL */
  shopierLinksByPackageId: Record<string, string>;
  shopierPostPaymentNote: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ShopierConfigurablePackageMeta {
  id: string;
  label: string;
  group: string;
}

export const SHOPIER_CONFIGURABLE_PACKAGES: ShopierConfigurablePackageMeta[] = [
  { id: 'coaching_box', label: 'Mahfaza Koçluk Kutusu (Paket)', group: 'Birebir Koçluk & Kutu' },
  { id: 'coaching_base', label: 'Aylık Birebir Koçluk', group: 'Birebir Koçluk' },
  { id: 'coaching_pro_mock', label: 'Birebir Koçluk + Deneme Kulübü', group: 'Birebir Koçluk' },
  { id: 'coaching_elite_vip', label: 'VIP Birebir Koçluk', group: 'Birebir Koçluk' },
  { id: 'student_pro', label: 'Öğrenci Pro (Dijital Panel)', group: 'Dijital Panel' },
  { id: 'student_elite', label: 'Öğrenci Elite (Dijital Panel)', group: 'Dijital Panel' },
  { id: 'coach_starter', label: 'Koç Starter', group: 'Akademik Koçlar' },
  { id: 'coach_pro', label: 'Koç Pro', group: 'Akademik Koçlar' },
  { id: 'coach_academy', label: 'Koç Academy', group: 'Akademik Koçlar' },
];

export const DEFAULT_LEGAL_AND_SHOPIER_SETTINGS: LegalAndShopierSettings = {
  providerName: 'Serkan Koçak — Mahfaza Eğitim',
  providerEmail: 'mahfaza.co@gmail.com',
  providerPhone: '0553 987 9931',
  providerCity: 'Ankara, Türkiye',
  providerAddress: 'Ankara, Türkiye',
  taxOffice: '',
  taxNumber: '',
  shopierLinksByPackageId: {},
  shopierPostPaymentNote:
    'Shopier üzerinden kart ödemenizi tamamladıktan sonra sipariş numaranızı veya ödeme bilginizi bu ekrandan ya da WhatsApp destek hattımızdan ilettiğinizde paketiniz aynı gün içinde hesabınıza tanımlanır.',
};

/**
 * Strictly validates an external Shopier / card payment checkout URL.
 * Only permits valid https:// URLs with no embedded credentials or script schemes.
 */
export function sanitizeShopierUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeLegalAndShopierSettings(
  raw?: Partial<LegalAndShopierSettings> | null
): LegalAndShopierSettings {
  const src = raw && typeof raw === 'object' ? raw : {};

  const cleanText = (val: unknown, fallback: string, maxLen = 200): string => {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed || fallback;
  };

  const cleanOptionalText = (val: unknown, maxLen = 120): string => {
    if (typeof val !== 'string') return '';
    return val.trim().slice(0, maxLen);
  };

  const normalizedLinks: Record<string, string> = {};
  if (src.shopierLinksByPackageId && typeof src.shopierLinksByPackageId === 'object') {
    for (const [key, value] of Object.entries(src.shopierLinksByPackageId)) {
      const cleanKey = String(key || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64);
      if (!cleanKey) continue;
      const validUrl = sanitizeShopierUrl(value);
      if (validUrl) {
        normalizedLinks[cleanKey] = validUrl;
      }
    }
  }

  return {
    providerName: cleanText(src.providerName, DEFAULT_LEGAL_AND_SHOPIER_SETTINGS.providerName, 140),
    providerEmail: cleanText(src.providerEmail, DEFAULT_LEGAL_AND_SHOPIER_SETTINGS.providerEmail, 120),
    providerPhone:
      typeof src.providerPhone === 'string'
        ? src.providerPhone.trim().slice(0, 40)
        : DEFAULT_LEGAL_AND_SHOPIER_SETTINGS.providerPhone,
    providerCity: cleanText(src.providerCity, DEFAULT_LEGAL_AND_SHOPIER_SETTINGS.providerCity, 120),
    providerAddress: cleanText(
      src.providerAddress,
      DEFAULT_LEGAL_AND_SHOPIER_SETTINGS.providerAddress,
      240
    ),
    taxOffice: cleanOptionalText(src.taxOffice, 100),
    taxNumber: cleanOptionalText(src.taxNumber, 40),
    shopierLinksByPackageId: normalizedLinks,
    shopierPostPaymentNote: cleanText(
      src.shopierPostPaymentNote,
      DEFAULT_LEGAL_AND_SHOPIER_SETTINGS.shopierPostPaymentNote,
      400
    ),
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : undefined,
  };
}

/**
 * Returns true ONLY when the Super Admin has explicitly entered non-empty tax info.
 * Never renders fake VKN, MERSİS, or corporate suffixes when blank.
 */
export function hasPublicTaxInfo(settings: LegalAndShopierSettings): boolean {
  return Boolean(settings.taxOffice.trim() || settings.taxNumber.trim());
}

/**
 * Returns a validated https:// Shopier payment URL for the given package ID,
 * or null if no valid link is configured (so the card option stays hidden).
 */
export function getPackageShopierUrl(
  settings: LegalAndShopierSettings | null | undefined,
  packageId: string | null | undefined
): string | null {
  if (!settings || !packageId) return null;
  const cleanKey = packageId.trim();
  if (!cleanKey) return null;
  return sanitizeShopierUrl(settings.shopierLinksByPackageId?.[cleanKey]);
}

export function buildTelHref(phone: string): string | null {
  const digits = String(phone || '').replace(/[^0-9+]/g, '');
  if (!digits || digits.length < 7) return null;
  if (digits.startsWith('+')) return `tel:${digits}`;
  if (digits.startsWith('0') && digits.length === 11) {
    return `tel:+90${digits.slice(1)}`;
  }
  return `tel:${digits}`;
}

export function buildWhatsAppHref(phone: string, message?: string): string | null {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits || digits.length < 10) return null;
  const intl = digits.startsWith('90')
    ? digits
    : digits.startsWith('0') && digits.length === 11
    ? `90${digits.slice(1)}`
    : digits;
  const query = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${intl}${query}`;
}
