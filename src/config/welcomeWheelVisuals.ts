export type SacredSealId =
  | 'kuzgun'
  | 'kilic'
  | 'kalkan'
  | 'parsomen'
  | 'kum_saati'
  | 'fener'
  | 'tac';

export interface SacredSealDefinition {
  id: SacredSealId;
  order: number;
  name: string;
  shortAttribute: string;
  sealTitle: string;
  announcement: string;
  prophecy: string;
  jewelFill: string;
  iconColor: string;
  accentGold: string;
}

export const DEFAULT_VAULT_AUTO_OPEN_DELAY_MS = 1500;
export const DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS = 3;

export const SACRED_SEALS: ReadonlyArray<SacredSealDefinition> = [
  {
    id: 'kuzgun',
    order: 1,
    name: 'Kuzgun',
    shortAttribute: 'Bilgelik',
    sealTitle: 'Bilgelik Mührü',
    announcement: 'Kuzgun Mührü Açıldı',
    prophecy:
      'Kuzgunun keskin bakışı seninle; uzun süredir düğümlenen bir konuyu bu hafta tek seferde çözeceksin.',
    jewelFill: '#9F1239', // Deep Crimson
    iconColor: '#FFFBEB',
    accentGold: '#FDE68A',
  },
  {
    id: 'kilic',
    order: 2,
    name: 'Kılıç',
    shortAttribute: 'Atılım',
    sealTitle: 'Atılım Mührü',
    announcement: 'Kılıç Mührü Açıldı',
    prophecy:
      'Bu ay en çok çekindiğin derste beklenmedik bir net patlaması seni bekliyor.',
    jewelFill: '#1E3A5F', // Deep Navy
    iconColor: '#FFFBEB',
    accentGold: '#FDE68A',
  },
  {
    id: 'kalkan',
    order: 3,
    name: 'Kalkan',
    shortAttribute: 'İstikrar',
    sealTitle: 'İstikrar Mührü',
    announcement: 'Kalkan Mührü Açıldı',
    prophecy:
      'Disiplinli ritmin en güçlü zırhın olacak; üst üste üç denemede netlerin kararlı biçimde yükselecek.',
    jewelFill: '#A16207', // Antique Gold
    iconColor: '#FFFBEB',
    accentGold: '#FEF3C7',
  },
  {
    id: 'parsomen',
    order: 4,
    name: 'Parşömen',
    shortAttribute: 'Strateji',
    sealTitle: 'Strateji Mührü',
    announcement: 'Parşömen Mührü Açıldı',
    prophecy:
      'Doğru soru sırası ve akıllı analizle, aynı çalışma süresinden iki kat verim almaya başlıyorsun.',
    jewelFill: '#166534', // Deep Emerald
    iconColor: '#FFFBEB',
    accentGold: '#FDE68A',
  },
  {
    id: 'kum_saati',
    order: 5,
    name: 'Kum Saati',
    shortAttribute: 'Zaman',
    sealTitle: 'Zaman Mührü',
    announcement: 'Kum Saati Mührü Açıldı',
    prophecy:
      'Sınav anında zaman artık senin lehine akacak; son turlara zihnin açık ve sakin gireceksin.',
    jewelFill: '#6B2152', // Royal Burgundy
    iconColor: '#FFFBEB',
    accentGold: '#FDE68A',
  },
  {
    id: 'fener',
    order: 6,
    name: 'Fener',
    shortAttribute: 'Keşif',
    sealTitle: 'Keşif Mührü',
    announcement: 'Fener Mührü Açıldı',
    prophecy:
      'Gözden kaçırdığın küçük bir detay sana büyük bir kapı açacak; deneme analizlerin altın değerinde olacak.',
    jewelFill: '#334155', // Burnished Slate
    iconColor: '#FFFBEB',
    accentGold: '#FDE68A',
  },
  {
    id: 'tac',
    order: 7,
    name: 'Taç',
    shortAttribute: 'Zirve',
    sealTitle: 'Zirve Mührü',
    announcement: 'Taç Mührü Açıldı',
    prophecy:
      'Hayalindeki sıralama sandığından daha yakın; zirveye giden en kritik sıçrama tam da bu dönem başlıyor.',
    jewelFill: '#18181B', // Obsidian
    iconColor: '#FDE68A',
    accentGold: '#FDE68A',
  },
];

export const WHEEL_JEWEL_PALETTE: ReadonlyArray<{ fill: string; text: string }> =
  SACRED_SEALS.map((seal) => ({
    fill: seal.jewelFill,
    text: seal.iconColor,
  }));

export const WHEEL_WINNING_FILL = '#BE123C';
export const WHEEL_WINNING_TEXT = '#FFFFFF';
export const WHEEL_WINNING_ACCENT = '#FDE68A';
export const WHEEL_DIMMED_FILL = '#E2E8F0';
export const WHEEL_DIMMED_TEXT = '#1E293B';
export const WHEEL_DIMMED_SUBTEXT = '#475569';

export interface VaultDialSlice<TSegment extends { id: string }> {
  sliceIndex: number;
  seal: SacredSealDefinition;
  segment: TSegment;
}

/**
 * Always maps active campaign segments cleanly onto the 7 Sacred Seals (7 Kadim Mühür).
 * Preserves 100% of server/admin segment IDs, rewards, and deterministic/weighted rules.
 */
export function buildVaultDialSlices<TSegment extends { id: string }>(
  segments: ReadonlyArray<TSegment>
): VaultDialSlice<TSegment>[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];
  const totalSlices = Math.max(SACRED_SEALS.length, segments.length);
  const slices: VaultDialSlice<TSegment>[] = [];
  for (let i = 0; i < totalSlices; i += 1) {
    slices.push({
      sliceIndex: i,
      seal: SACRED_SEALS[i % SACRED_SEALS.length],
      segment: segments[i % segments.length],
    });
  }
  return slices;
}

export function getSacredSealById(sealId?: string | null): SacredSealDefinition | null {
  if (!sealId) return null;
  return SACRED_SEALS.find((s) => s.id === sealId) || null;
}

/**
 * Resolves the target vault dial slice index for a server-awarded segmentId.
 * When a campaign has fewer than 7 segments (e.g. 6 default segments), multiple slices may share
 * a segmentId; we pick deterministically using the coupon code or optional stored sealId.
 */
export function findVaultSliceIndexForSegment<TSegment extends { id: string }>(params: {
  slices: ReadonlyArray<VaultDialSlice<TSegment>>;
  segmentId?: string | null;
  preferredSealId?: string | null;
  seedText?: string | null;
}): number {
  const { slices, segmentId, preferredSealId, seedText } = params;
  if (slices.length === 0) return 0;

  if (preferredSealId) {
    const bySeal = slices.findIndex((s) => s.seal.id === preferredSealId);
    if (bySeal >= 0) return bySeal;
  }

  if (segmentId) {
    const matches = slices.filter((s) => s.segment.id === segmentId);
    if (matches.length === 1) return matches[0].sliceIndex;
    if (matches.length > 1) {
      const seed = (seedText || segmentId).trim();
      let hash = 0;
      for (let i = 0; i < seed.length; i += 1) {
        hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
      }
      return matches[hash % matches.length].sliceIndex;
    }
  }

  return 0;
}

export function resolveWheelSliceAppearance(params: {
  sliceIndex: number;
  winningIndex: number | null;
  hasFinishedSpin: boolean;
}): {
  fill: string;
  text: string;
  subtext: string;
  accent: string;
  isWinner: boolean;
} {
  const { sliceIndex, winningIndex, hasFinishedSpin } = params;
  if (hasFinishedSpin && winningIndex !== null) {
    if (sliceIndex === winningIndex) {
      return {
        fill: WHEEL_WINNING_FILL,
        text: WHEEL_WINNING_TEXT,
        subtext: WHEEL_WINNING_ACCENT,
        accent: WHEEL_WINNING_ACCENT,
        isWinner: true,
      };
    }
    return {
      fill: WHEEL_DIMMED_FILL,
      text: WHEEL_DIMMED_TEXT,
      subtext: WHEEL_DIMMED_SUBTEXT,
      accent: '#64748B',
      isWinner: false,
    };
  }

  const seal = SACRED_SEALS[sliceIndex % SACRED_SEALS.length];
  return {
    fill: seal.jewelFill,
    text: seal.iconColor,
    subtext: seal.accentGold,
    accent: seal.accentGold,
    isWinner: false,
  };
}

export function computeWheelFinalRotationDeg(params: {
  targetIndex: number;
  totalSlices: number;
  fullSpins?: number;
}): number {
  const safeTotal = Math.max(1, Math.floor(params.totalSlices));
  const safeIndex = Math.max(0, Math.min(safeTotal - 1, Math.floor(params.targetIndex)));
  const spins = Math.max(1, Math.floor(params.fullSpins ?? 5));
  const sliceDeg = 360 / safeTotal;
  const targetCenterDeg = safeIndex * sliceDeg + sliceDeg / 2;
  return 360 * spins + (360 - targetCenterDeg);
}

/**
 * Computes the next eligible re-spin ISO timestamp (default 3 hours after spin).
 */
export function computeNextSpinAtIso(
  nowMs = Date.now(),
  cooldownHours = DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS
): string {
  const safeHours = Number.isFinite(cooldownHours) && cooldownHours > 0
    ? cooldownHours
    : DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS;
  return new Date(nowMs + safeHours * 3600_000).toISOString();
}

/**
 * Returns remaining milliseconds until the next spin unlocks (0 if unlocked/expired).
 */
export function getCooldownRemainingMs(
  nextSpinAtIso?: string | null,
  nowMs = Date.now()
): number {
  if (!nextSpinAtIso) return 0;
  const targetMs = Date.parse(nextSpinAtIso);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, targetMs - nowMs);
}

/**
 * True when the visitor is still within the re-spin cooldown window.
 */
export function isRespinLocked(
  nextSpinAtIso?: string | null,
  nowMs = Date.now()
): boolean {
  return getCooldownRemainingMs(nextSpinAtIso, nowMs) > 0;
}

/**
 * Formats remaining duration as Turkish live timer: e.g. "2 sa 59 dk 48 sn" or "71 sa 59 dk 48 sn".
 */
export function formatTurkishCountdown(targetIso: string, nowMs: number): string {
  const diffMs = Math.max(0, Date.parse(targetIso) - nowMs);
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Süresi doldu';
  const totalSec = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${hours} sa ${String(mins).padStart(2, '0')} dk ${String(secs).padStart(2, '0')} sn`;
}

/**
 * Builds clean WhatsApp / Instagram-ready shareable text for Kuzgunun Kehaneti.
 */
export function buildShareableProphecyText(seal: SacredSealDefinition): string {
  return `Kuzgunun Kehaneti — ${seal.announcement} (${seal.sealTitle})\n"${seal.prophecy}"\nMahfaza Hazine Kasası · mahfaza.co`;
}
