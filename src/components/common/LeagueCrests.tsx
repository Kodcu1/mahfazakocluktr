import React, { useId } from 'react';

export interface LeagueCrestSvgProps {
  leagueName: string;
  accentColor?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  className?: string;
}

type CrestTierKey =
  | 'cirak'
  | 'bronz'
  | 'gumus'
  | 'altin'
  | 'platin'
  | 'zumrut'
  | 'safir'
  | 'elmas'
  | 'usta'
  | 'efsane';

interface CrestPalette {
  outerA: string;
  outerB: string;
  innerA: string;
  innerB: string;
  coreA: string;
  coreB: string;
  stroke: string;
  highlight: string;
  shape: 'shield' | 'wing' | 'prism' | 'crown';
  gems: number;
}

const CREST_PALETTES: Record<CrestTierKey, CrestPalette> = {
  cirak: {
    outerA: '#64748B',
    outerB: '#334155',
    innerA: '#1E293B',
    innerB: '#0F172A',
    coreA: '#CBD5E1',
    coreB: '#64748B',
    stroke: '#94A3B8',
    highlight: '#E2E8F0',
    shape: 'shield',
    gems: 1,
  },
  bronz: {
    outerA: '#D97706',
    outerB: '#78350F',
    innerA: '#291709',
    innerB: '#1A0F06',
    coreA: '#F59E0B',
    coreB: '#92400E',
    stroke: '#FBBF24',
    highlight: '#FDE68A',
    shape: 'shield',
    gems: 2,
  },
  gumus: {
    outerA: '#E2E8F0',
    outerB: '#64748B',
    innerA: '#1E293B',
    innerB: '#0F172A',
    coreA: '#F8FAFC',
    coreB: '#94A3B8',
    stroke: '#CBD5E1',
    highlight: '#FFFFFF',
    shape: 'shield',
    gems: 2,
  },
  altin: {
    outerA: '#FBBF24',
    outerB: '#B45309',
    innerA: '#2A1B05',
    innerB: '#160E03',
    coreA: '#FDE047',
    coreB: '#D97706',
    stroke: '#FDE68A',
    highlight: '#FEF9C3',
    shape: 'wing',
    gems: 3,
  },
  platin: {
    outerA: '#38BDF8',
    outerB: '#0369A1',
    innerA: '#0C2438',
    innerB: '#081826',
    coreA: '#BAE6FD',
    coreB: '#0EA5E9',
    stroke: '#7DD3FC',
    highlight: '#E0F2FE',
    shape: 'wing',
    gems: 3,
  },
  zumrut: {
    outerA: '#34D399',
    outerB: '#047857',
    innerA: '#06281E',
    innerB: '#031711',
    coreA: '#6EE7B7',
    coreB: '#059669',
    stroke: '#A7F3D0',
    highlight: '#D1FAE5',
    shape: 'prism',
    gems: 3,
  },
  safir: {
    outerA: '#60A5FA',
    outerB: '#1D4ED8',
    innerA: '#0F1E42',
    innerB: '#09132B',
    coreA: '#93C5FD',
    coreB: '#2563EB',
    stroke: '#BFDBFE',
    highlight: '#EFF6FF',
    shape: 'prism',
    gems: 4,
  },
  elmas: {
    outerA: '#22D3EE',
    outerB: '#0E7490',
    innerA: '#0C2733',
    innerB: '#071821',
    coreA: '#A5F3FC',
    coreB: '#06B6D4',
    stroke: '#CFFAFE',
    highlight: '#ECFEFF',
    shape: 'prism',
    gems: 4,
  },
  usta: {
    outerA: '#A78BFA',
    outerB: '#5B21B6',
    innerA: '#1F113B',
    innerB: '#130924',
    coreA: '#DDD6FE',
    coreB: '#7C3AED',
    stroke: '#C4B5FD',
    highlight: '#F3E8FF',
    shape: 'crown',
    gems: 5,
  },
  efsane: {
    outerA: '#FCD34D',
    outerB: '#B45309',
    innerA: '#241432',
    innerB: '#0F0819',
    coreA: '#FEF08A',
    coreB: '#F59E0B',
    stroke: '#FDE68A',
    highlight: '#FFFFFF',
    shape: 'crown',
    gems: 5,
  },
};

function normalizeTierKey(name: string): CrestTierKey {
  const n = (name || '')
    .toLowerCase()
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .trim();
  if (n.includes('cirak')) return 'cirak';
  if (n.includes('bronz')) return 'bronz';
  if (n.includes('gumus')) return 'gumus';
  if (n.includes('altin')) return 'altin';
  if (n.includes('platin')) return 'platin';
  if (n.includes('zumrut')) return 'zumrut';
  if (n.includes('safir')) return 'safir';
  if (n.includes('elmas')) return 'elmas';
  if (n.includes('usta')) return 'usta';
  if (n.includes('efsane')) return 'efsane';
  return 'cirak';
}

function resolvePixelSize(size: LeagueCrestSvgProps['size']): number {
  if (typeof size === 'number') return size;
  switch (size) {
    case 'xs':
      return 22;
    case 'sm':
      return 30;
    case 'md':
      return 42;
    case 'lg':
      return 58;
    case 'xl':
      return 76;
    default:
      return 40;
  }
}

export function LeagueCrestSvg({
  leagueName,
  accentColor,
  size = 'md',
  className = '',
}: LeagueCrestSvgProps) {
  const uid = useId().replace(/:/g, '');
  const tierKey = normalizeTierKey(leagueName);
  const palette = CREST_PALETTES[tierKey];
  const px = resolvePixelSize(size);

  const gradOuter = `aq-outer-${uid}`;
  const gradInner = `aq-inner-${uid}`;
  const gradCore = `aq-core-${uid}`;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      role="img"
      aria-label={`${leagueName} Ligi Arması`}
    >
      <defs>
        <linearGradient id={gradOuter} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.outerA} />
          <stop offset="100%" stopColor={accentColor || palette.outerB} />
        </linearGradient>
        <linearGradient id={gradInner} x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.innerA} />
          <stop offset="100%" stopColor={palette.innerB} />
        </linearGradient>
        <linearGradient id={gradCore} x1="22" y1="18" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.coreA} />
          <stop offset="100%" stopColor={palette.coreB} />
        </linearGradient>
      </defs>

      {/* Side Heraldic Wings for mid/high tiers */}
      {(palette.shape === 'wing' || palette.shape === 'prism' || palette.shape === 'crown') && (
        <g opacity="0.9">
          <path
            d="M11 21L4 17L7 25L4 30L12 32Z"
            fill={`url(#${gradOuter})`}
            stroke={palette.stroke}
            strokeWidth="1"
          />
          <path
            d="M53 21L60 17L57 25L60 30L52 32Z"
            fill={`url(#${gradOuter})`}
            stroke={palette.stroke}
            strokeWidth="1"
          />
        </g>
      )}

      {/* Top Crown Crest for Usta & Efsane */}
      {palette.shape === 'crown' && (
        <path
          d="M21 12L25 5L32 10L39 5L43 12Z"
          fill={`url(#${gradCore})`}
          stroke={palette.highlight}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )}

      {/* Main Shield Outer Frame */}
      <path
        d="M32 8L51 14.5V31.5C51 43.2 42.9 51.6 32 56.5C21.1 51.6 13 43.2 13 31.5V14.5L32 8Z"
        fill={`url(#${gradOuter})`}
        stroke={palette.stroke}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Inner Dark Crest Field */}
      <path
        d="M32 12.5L46.5 17.5V31.2C46.5 40.3 40.3 47 32 51.2C23.7 47 17.5 40.3 17.5 31.2V17.5L32 12.5Z"
        fill={`url(#${gradInner})`}
        stroke={palette.highlight}
        strokeOpacity="0.35"
        strokeWidth="1"
        strokeLinejoin="round"
      />

      {/* Central Emblem */}
      {palette.shape === 'prism' || palette.shape === 'crown' ? (
        <>
          <polygon
            points="32,18 41,28.5 32,43 23,28.5"
            fill={`url(#${gradCore})`}
            stroke={palette.highlight}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="32,18 41,28.5 32,29.5"
            fill={palette.highlight}
            fillOpacity="0.45"
          />
          <line
            x1="23"
            y1="28.5"
            x2="41"
            y2="28.5"
            stroke={palette.highlight}
            strokeOpacity="0.65"
            strokeWidth="1"
          />
        </>
      ) : (
        <>
          <polygon
            points="32,19.5 35.4,26.8 43.4,27.7 37.4,33.1 39.1,41 32,37 24.9,41 26.6,33.1 20.6,27.7 28.6,26.8"
            fill={`url(#${gradCore})`}
            stroke={palette.highlight}
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </>
      )}

      {/* Tier Rank Pips along bottom */}
      <g>
        {Array.from({ length: palette.gems }).map((_, idx) => {
          const offset = (idx - (palette.gems - 1) / 2) * 5.2;
          return (
            <circle
              key={idx}
              cx={32 + offset}
              cy={47.5}
              r={1.55}
              fill={palette.highlight}
            />
          );
        })}
      </g>
    </svg>
  );
}

export function LeagueCrestBadge({
  leagueName,
  accentColor,
  size = 'sm',
  subtitle,
}: LeagueCrestSvgProps & { subtitle?: string }) {
  return (
    <div className="inline-flex items-center gap-2">
      <LeagueCrestSvg leagueName={leagueName} accentColor={accentColor} size={size} />
      <div className="min-w-0 leading-tight">
        <div className="font-bold text-xs sm:text-sm truncate">{leagueName} Ligi</div>
        {subtitle && (
          <div className="text-[11px] opacity-75 truncate">{subtitle}</div>
        )}
      </div>
    </div>
  );
}
