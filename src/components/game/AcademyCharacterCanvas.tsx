import React, { useMemo } from 'react';
import type {
  AnimationIntensity,
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  CharacterEvolutionTier,
} from '../../types';
import { DEFAULT_CHARACTER_CATALOG } from '../../config/fantasyAcademyCatalog';

interface AcademyCharacterCanvasProps {
  appearance: CharacterAppearanceConfig;
  catalog?: CharacterCatalogItem[];
  evolutionRank?: CharacterEvolutionTier;
  academicLevel?: number;
  size?: 'sm' | 'md' | 'lg' | 'hero';
  animationIntensity?: AnimationIntensity;
  showFrame?: boolean;
  portraitMode?: boolean;
  className?: string;
}

export const FRAME_GLOW: Record<string, { border: string; glow: string; bgGrad: [string, string] }> = {
  'frame-obsidian': {
    border: '#64748B',
    glow: 'rgba(148,163,184,0.28)',
    bgGrad: ['#0F172A', '#1E293B'],
  },
  'frame-oak-scroll': {
    border: '#B45309',
    glow: 'rgba(217,119,6,0.36)',
    bgGrad: ['#1E140B', '#3A2612'],
  },
  'frame-silver-compass': {
    border: '#CBD5E1',
    glow: 'rgba(226,232,240,0.42)',
    bgGrad: ['#111827', '#273549'],
  },
  'frame-cobalt': {
    border: '#38BDF8',
    glow: 'rgba(56,189,248,0.42)',
    bgGrad: ['#0B1736', '#16305A'],
  },
  'frame-emerald': {
    border: '#10B981',
    glow: 'rgba(16,185,129,0.45)',
    bgGrad: ['#06241E', '#0F4336'],
  },
  'frame-frost-crown': {
    border: '#22D3EE',
    glow: 'rgba(34,211,238,0.48)',
    bgGrad: ['#071D2E', '#0F3C5A'],
  },
  'frame-rose-princess': {
    border: '#F472B6',
    glow: 'rgba(244,114,182,0.48)',
    bgGrad: ['#260D21', '#4A183E'],
  },
  'frame-amethyst': {
    border: '#A78BFA',
    glow: 'rgba(167,139,250,0.48)',
    bgGrad: ['#1A103D', '#321F6A'],
  },
  'frame-crimson-arena': {
    border: '#F43F5E',
    glow: 'rgba(244,63,94,0.52)',
    bgGrad: ['#2A0A12', '#4E1420'],
  },
  'frame-sunfire': {
    border: '#FBBF24',
    glow: 'rgba(251,191,36,0.52)',
    bgGrad: ['#2A1806', '#4A2B0A'],
  },
  'frame-celestial-prism': {
    border: '#E879F9',
    glow: 'rgba(232,121,249,0.55)',
    bgGrad: ['#1E0B36', '#3A1466'],
  },
  'frame-astral-nebula': {
    border: '#818CF8',
    glow: 'rgba(129,140,248,0.56)',
    bgGrad: ['#0E0B2C', '#1D1859'],
  },
  'frame-kuzgun-sezon': {
    border: '#14B8A6',
    glow: 'rgba(20,184,166,0.56)',
    bgGrad: ['#071F24', '#0F3F47'],
  },
  // Legacy fallback keys
  'frame-bronze': { border: '#B45309', glow: 'rgba(217,119,6,0.36)', bgGrad: ['#1E140B', '#3A2612'] },
  'frame-pearl': { border: '#E2E8F0', glow: 'rgba(226,232,240,0.42)', bgGrad: ['#111827', '#273549'] },
  'frame-frost': { border: '#67E8F9', glow: 'rgba(103,232,249,0.48)', bgGrad: ['#071D2E', '#0F3C5A'] },
  'frame-sakura': { border: '#F472B6', glow: 'rgba(244,114,182,0.46)', bgGrad: ['#260D21', '#4A183E'] },
  'frame-dragonfire': { border: '#FB7185', glow: 'rgba(251,113,133,0.52)', bgGrad: ['#2A0A12', '#4E1420'] },
  'frame-void': { border: '#C084FC', glow: 'rgba(192,132,252,0.55)', bgGrad: ['#0E0621', '#220E47'] },
  'frame-celestial': { border: '#FDE047', glow: 'rgba(253,224,71,0.58)', bgGrad: ['#10183A', '#1F316E'] },
};

const SIZE_CLASSES: Record<NonNullable<AcademyCharacterCanvasProps['size']>, string> = {
  sm: 'w-20 h-24',
  md: 'w-32 h-40',
  lg: 'w-44 h-56',
  hero: 'w-56 h-72 sm:w-64 sm:h-80',
};

function parseHexColor(hex: string): [number, number, number] {
  const clean = (hex || '#C89B6E').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [180, 140, 110];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHexColor(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA: string, hexB: string, ratio: number): string {
  const [r1, g1, b1] = parseHexColor(hexA);
  const [r2, g2, b2] = parseHexColor(hexB);
  const t = Math.max(0, Math.min(1, ratio));
  return toHexColor(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export const AcademyCharacterCanvas: React.FC<AcademyCharacterCanvasProps> = ({
  appearance,
  catalog = DEFAULT_CHARACTER_CATALOG,
  evolutionRank,
  academicLevel,
  size = 'lg',
  animationIntensity = 'standard',
  showFrame = true,
  portraitMode = false,
  className = '',
}) => {
  const uid = React.useId().replace(/:/g, '');
  const byId = useMemo(() => {
    const m = new Map<string, CharacterCatalogItem>();
    for (const item of DEFAULT_CHARACTER_CATALOG) m.set(item.id, item);
    for (const item of catalog) m.set(item.id, item);
    return m;
  }, [catalog]);

  const outfitItem = byId.get(appearance.outfitId);
  const capeItem = byId.get(appearance.capeId);
  const armorItem = byId.get(appearance.armorId);
  const weaponItem = appearance.weaponId ? byId.get(appearance.weaponId) : undefined;
  const shieldItem = appearance.shieldId ? byId.get(appearance.shieldId) : undefined;
  const accItem = byId.get(appearance.accessoryId);
  const shoesItem = byId.get(appearance.shoesId);
  const hairItem = byId.get(appearance.hairId);
  const faceItem = byId.get(appearance.faceId);
  const companionItem = byId.get(appearance.companionId);

  const frameMeta = FRAME_GLOW[appearance.frameId] || FRAME_GLOW['frame-obsidian'];
  const outfitPrimary = outfitItem?.accentColor || '#0F766E';
  const outfitSecondary = outfitItem?.secondaryColor || '#1E293B';
  const outfitVariant = outfitItem?.visualVariant || 'apprentice-robe';
  const capeColor = capeItem?.accentColor || '#0D9488';
  const capeSecondary = capeItem?.secondaryColor || '#FDE68A';
  const armorColor = armorItem?.accentColor || '#94A3B8';
  const weaponColor = weaponItem?.accentColor || '#CBD5E1';
  const weaponSecondary = weaponItem?.secondaryColor || '#F59E0B';
  const shieldColor = shieldItem?.accentColor || '#059669';
  const shieldSecondary = shieldItem?.secondaryColor || '#FDE68A';
  const accColor = accItem?.accentColor || '#FBBF24';
  const shoeColor = shoesItem?.accentColor || '#475569';

  const isGirl = appearance.genderAppearance === 'kiz';
  const hairVariant = hairItem?.visualVariant || (isGirl ? 'girl-waves' : 'boy-academy');
  const faceVariant = faceItem?.visualVariant || 'serene';
  const capeVariant = capeItem?.visualVariant || 'none';
  const armorVariant = armorItem?.visualVariant || 'none';
  const weaponVariant = weaponItem?.visualVariant || 'none';
  const shieldVariant = shieldItem?.visualVariant || 'none';
  const accVariant = accItem?.visualVariant || 'none';
  const companionVariant = companionItem?.visualVariant || 'none';

  const animated = animationIntensity !== 'off' && animationIntensity !== 'reduced';

  // Harmonized tonal palettes derived dynamically from user's chosen colors
  const skinBase = appearance.skinTone || '#F5CBA7';
  const skinHighlight = mixHex(skinBase, '#FFF9F4', 0.34);
  const skinShadow = mixHex(skinBase, '#B96B56', 0.24);
  const skinDeepShadow = mixHex(skinBase, '#8B4A3E', 0.34);

  const hairBase = appearance.hairColor || '#9A6338';
  const hairHighlight = mixHex(hairBase, '#FFF3DC', 0.38);
  const hairSheen = mixHex(hairBase, '#FFFBEB', 0.62);
  const hairShadow = mixHex(hairBase, '#241410', 0.38);
  const hairDeep = mixHex(hairBase, '#160B09', 0.56);
  const browColor = mixHex(hairBase, '#3A2318', 0.25);

  const eyeBase = appearance.eyeColor || '#2563EB';
  const eyeDeep = mixHex(eyeBase, '#090E1E', 0.54);
  const eyeBright = mixHex(eyeBase, '#E0F7FF', 0.48);

  const outfitLight = mixHex(outfitPrimary, '#FFFFFF', 0.2);
  const outfitDark = mixHex(outfitPrimary, '#0B1120', 0.34);
  const ribbonColor = hairItem?.accentColor || '#F28FB0';
  const ribbonLight = mixHex(ribbonColor, '#FFF5F8', 0.42);
  const ribbonShadow = mixHex(ribbonColor, '#5C1C38', 0.36);

  // Unique SVG gradient IDs
  const gradId = `mhfz-bg-${uid}`;
  const auraId = `mhfz-aura-${uid}`;
  const blushId = `mhfz-blush-${uid}`;
  const skinGradId = `mhfz-skin-${uid}`;
  const hairGradId = `mhfz-hair-${uid}`;
  const hairBackGradId = `mhfz-hairb-${uid}`;
  const irisGradId = `mhfz-iris-${uid}`;
  const outfitGradId = `mhfz-outfit-${uid}`;
  const capeletGradId = `mhfz-capelet-${uid}`;
  const goldGradId = `mhfz-gold-${uid}`;
  const ribbonGradId = `mhfz-ribbon-${uid}`;

  const isGirlLongHair =
    hairVariant === 'girl-waves' ||
    hairVariant === 'girl-ribbon' ||
    hairVariant === 'girl-celestial' ||
    hairVariant === 'girl-laurel' ||
    hairVariant === 'girl-phoenix' ||
    hairVariant === 'girl-frost' ||
    hairVariant === 'girl-princess-curls' ||
    hairVariant === 'girl-fairy-waves' ||
    hairVariant === 'long-curly' ||
    hairVariant === 'voluminous-curls' ||
    hairVariant === 'long-flowing' ||
    hairVariant === 'straight-sleek';
  const isGirlBunHair =
    hairVariant === 'girl-bun' ||
    hairVariant === 'girl-jade-pins' ||
    hairVariant === 'girl-pastel-buns';
  const isCurlyCrownHair = hairVariant === 'short-curly' || hairVariant === 'afro-curls';
  const hasTwinRibbons =
    hairVariant === 'girl-ribbon' ||
    hairVariant === 'girl-princess-curls' ||
    hairVariant === 'girl-fairy-waves';
  const isPrincessDress =
    isGirl &&
    (outfitVariant === 'princess-pastel-gown' ||
      outfitVariant === 'starlight-academy-dress' ||
      outfitVariant === 'frost-blossom-tunic' ||
      outfitVariant === 'sapphire-scholar' ||
      outfitVariant === 'amethyst-enchanter' ||
      outfitVariant === 'aurora-sovereign');
  const showAcademyCapelet = armorVariant === 'none';

  const facePath =
    appearance.faceShape === 'zarif' || isGirl
      ? 'M78 68 C78 40 92 34 110 34 C128 34 142 40 142 68 C141 91 128 103 110 106 C92 103 79 91 78 68 Z'
      : appearance.faceShape === 'keskin'
      ? 'M75 67 C75 41 91 36 110 36 C129 36 145 41 145 67 C142 91 126 102 110 107 C94 102 78 91 75 67 Z'
      : appearance.faceShape === 'bilge'
      ? 'M76 68 C76 39 92 35 110 35 C128 35 144 39 144 68 C143 93 128 104 110 107 C92 104 77 93 76 68 Z'
      : 'M76 68 C76 40 92 35 110 35 C128 35 144 40 144 68 C143 92 127 103 110 106 C93 103 77 92 76 68 Z';

  return (
    <div
      className={`relative select-none inline-flex items-center justify-center rounded-3xl overflow-hidden ${SIZE_CLASSES[size]} ${className}`}
      style={
        showFrame
          ? {
              border: `2px solid ${frameMeta.border}`,
              boxShadow: `0 0 28px ${frameMeta.glow}, inset 0 0 20px rgba(15,23,42,0.75)`,
              background: `radial-gradient(circle at 50% 28%, ${frameMeta.bgGrad[1]} 0%, ${frameMeta.bgGrad[0]} 75%)`,
            }
          : undefined
      }
    >
      <svg
        viewBox={portraitMode ? '22 14 176 176' : '0 0 220 280'}
        className="w-full h-full"
        role="img"
        aria-label={`${isGirl ? 'Kız' : 'Erkek'} akademi karakteri`}
      >
        <defs>
          {animated && (
            <style>{`
              @keyframes mhfzBreathe_${uid} {
                0%, 100% { transform: translateY(0px); }
                50% { transform: translateY(-1.8px); }
              }
              @keyframes mhfzFloat_${uid} {
                0%, 100% { transform: translateY(0px); }
                50% { transform: translateY(-4.5px); }
              }
              @keyframes mhfzTwinkle_${uid} {
                0%, 100% { opacity: 0.35; }
                50% { opacity: 0.92; }
              }
              .mhfz-hero-breathe-${uid} {
                animation: mhfzBreathe_${uid} 3.6s ease-in-out infinite;
                transform-origin: 110px 140px;
              }
              .mhfz-comp-float-${uid} {
                animation: mhfzFloat_${uid} 3.1s ease-in-out infinite;
              }
              .mhfz-sparkle-${uid} {
                animation: mhfzTwinkle_${uid} 2.8s ease-in-out infinite;
              }
            `}</style>
          )}
          {/* Warm Studio Radial Backdrop */}
          <radialGradient id={gradId} cx="50%" cy="32%" r="68%">
            <stop offset="0%" stopColor={frameMeta.border} stopOpacity="0.24" />
            <stop offset="55%" stopColor="#13223D" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#090D18" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={auraId} cx="50%" cy="46%" r="52%">
            <stop offset="0%" stopColor="#FDE6C4" stopOpacity="0.2" />
            <stop offset="48%" stopColor={outfitPrimary} stopOpacity="0.22" />
            <stop offset="100%" stopColor={outfitPrimary} stopOpacity="0" />
          </radialGradient>
          {/* Diffused Anime Rose Cheek Blush */}
          <radialGradient id={blushId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={isGirl ? '#FF7D97' : '#F28E7A'} stopOpacity={isGirl ? '0.42' : '0.2'} />
            <stop offset="55%" stopColor={isGirl ? '#FFA2B5' : '#F5A594'} stopOpacity={isGirl ? '0.18' : '0.08'} />
            <stop offset="100%" stopColor="#FFA2B5" stopOpacity="0" />
          </radialGradient>
          {/* Luminous Subsurface Skin Gradient */}
          <radialGradient id={skinGradId} cx="46%" cy="36%" r="64%">
            <stop offset="0%" stopColor={skinHighlight} />
            <stop offset="68%" stopColor={skinBase} />
            <stop offset="100%" stopColor={skinShadow} />
          </radialGradient>
          {/* Silky Layered Hair Gradients */}
          <linearGradient id={hairGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={hairHighlight} />
            <stop offset="34%" stopColor={hairBase} />
            <stop offset="82%" stopColor={hairShadow} />
            <stop offset="100%" stopColor={hairDeep} />
          </linearGradient>
          <linearGradient id={hairBackGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={hairBase} />
            <stop offset="55%" stopColor={hairShadow} />
            <stop offset="100%" stopColor={hairDeep} />
          </linearGradient>
          {/* Rich Multi-Stop Anime Iris Gradient */}
          <radialGradient id={irisGradId} cx="50%" cy="62%" r="58%">
            <stop offset="0%" stopColor={eyeBright} />
            <stop offset="48%" stopColor={eyeBase} />
            <stop offset="88%" stopColor={eyeDeep} />
            <stop offset="100%" stopColor="#090D1A" />
          </radialGradient>
          {/* Tailored Academy Outfit Cloth Shading */}
          <linearGradient id={outfitGradId} x1="25%" y1="0%" x2="75%" y2="100%">
            <stop offset="0%" stopColor={outfitLight} />
            <stop offset="52%" stopColor={outfitPrimary} />
            <stop offset="100%" stopColor={outfitDark} />
          </linearGradient>
          {/* Ivory Satin Academy Capelet Gradient */}
          <linearGradient id={capeletGradId} x1="30%" y1="0%" x2="70%" y2="100%">
            <stop offset="0%" stopColor="#FFFDF9" />
            <stop offset="58%" stopColor="#F5ECE1" />
            <stop offset="100%" stopColor="#E4D4C3" />
          </linearGradient>
          {/* Gold Filigree Metallic Gradient */}
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="45%" stopColor="#E5B95C" />
            <stop offset="100%" stopColor="#B47B2B" />
          </linearGradient>
          {/* Satin Ribbon Bow Gradient */}
          <linearGradient id={ribbonGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={ribbonLight} />
            <stop offset="55%" stopColor={ribbonColor} />
            <stop offset="100%" stopColor={ribbonShadow} />
          </linearGradient>
        </defs>

        {/* Ambient Studio Backdrop */}
        <rect x="0" y="0" width="220" height="280" fill={`url(#${gradId})`} />
        <ellipse cx="110" cy="244" rx="64" ry="12" fill="rgba(0,0,0,0.44)" />
        <ellipse cx="110" cy="138" rx="76" ry="90" fill={`url(#${auraId})`} />

        {/* Soft Studio Sparkle Ambiance */}
        <g className={animated ? `mhfz-sparkle-${uid}` : undefined}>
          <circle cx="35" cy="44" r="1.5" fill="#F8FAFC" opacity="0.58" />
          <circle cx="183" cy="52" r="1.8" fill="#FDE68A" opacity="0.7" />
          <circle cx="46" cy="116" r="1.3" fill="#FDE68A" opacity="0.52" />
          <circle cx="176" cy="134" r="1.4" fill="#BAE6FD" opacity="0.52" />
        </g>

        {/* MAIN HERO GROUP (subtle breathing motion when animated) */}
        <g className={animated ? `mhfz-hero-breathe-${uid}` : undefined}>
          {/* CAPE (behind body) */}
          {capeVariant !== 'none' && (
            <g>
              {capeVariant === 'short-mantle' || capeVariant === 'petal-mantle' ? (
                <path
                  d="M62 112 L42 178 Q110 190 178 178 L158 112 Z"
                  fill={capeColor}
                  opacity="0.94"
                />
              ) : capeVariant === 'split-tail' ? (
                <>
                  <path d="M72 112 L38 228 L98 214 L106 112 Z" fill={capeColor} opacity="0.92" />
                  <path d="M148 112 L182 228 L122 214 L114 112 Z" fill={capeColor} opacity="0.92" />
                </>
              ) : (
                <>
                  <path
                    d="M66 112 L30 228 Q110 250 190 228 L154 112 Z"
                    fill={capeColor}
                    opacity={capeVariant === 'starlight-veil' ? '0.8' : '0.95'}
                  />
                  <path
                    d="M72 114 L50 222 Q110 240 170 222 L148 114 Z"
                    fill="#0B1120"
                    opacity="0.22"
                  />
                </>
              )}
              {(capeVariant === 'royal' ||
                capeVariant === 'silk-ribbon-cape' ||
                capeVariant === 'ember-wings' ||
                capeVariant === 'celestial-wings') && (
                <path
                  d="M40 222 Q110 244 180 222"
                  fill="none"
                  stroke={capeSecondary}
                  strokeWidth="3.2"
                />
              )}
              {(capeVariant === 'starlight' ||
                capeVariant === 'constellation' ||
                capeVariant === 'starlight-veil' ||
                capeVariant === 'raven-banner') && (
                <>
                  <circle cx="64" cy="186" r="2.2" fill="#E0E7FF" opacity="0.9" />
                  <circle cx="154" cy="176" r="2.5" fill="#FDE68A" opacity="0.9" />
                  <circle cx="136" cy="208" r="1.8" fill="#BAE6FD" opacity="0.85" />
                </>
              )}
            </g>
          )}

          {/* BACK HAIR LAYER (layered anime waves, braids, buns, hood) */}
          {hairVariant.includes('hood') && (
            <path
              d="M58 78 Q58 24 110 24 Q162 24 162 78 L155 118 L65 118 Z"
              fill={hairItem?.accentColor || '#1E293B'}
              stroke={`url(#${goldGradId})`}
              strokeWidth="1.6"
            />
          )}
          {hairVariant === 'ponytail' && (
            <g>
              <path
                d="M122 36 C168 30 170 84 160 124 C155 140 144 148 140 142 C148 112 146 82 128 58 Z"
                fill={`url(#${hairBackGradId})`}
              />
              <path
                d="M138 52 C158 66 158 102 148 132"
                stroke={hairSheen}
                strokeOpacity="0.34"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="132" cy="40" r="6" fill={`url(#${ribbonGradId})`} />
            </g>
          )}
          {hairVariant === 'shoulder-bob' && (
            <path
              d="M64 64 C58 96 63 118 76 128 L144 128 C157 118 162 96 156 64 Z"
              fill={`url(#${hairBackGradId})`}
            />
          )}
          {isCurlyCrownHair && (
            <g fill={`url(#${hairBackGradId})`}>
              {hairVariant === 'afro-curls' ? (
                <>
                  <circle cx="110" cy="46" r="37" />
                  <circle cx="75" cy="58" r="22" />
                  <circle cx="145" cy="58" r="22" />
                  <circle cx="71" cy="80" r="18" />
                  <circle cx="149" cy="80" r="18" />
                </>
              ) : (
                <>
                  <circle cx="84" cy="42" r="14" />
                  <circle cx="110" cy="36" r="15" />
                  <circle cx="136" cy="42" r="14" />
                  <circle cx="70" cy="58" r="12" />
                  <circle cx="150" cy="58" r="12" />
                </>
              )}
            </g>
          )}
          {isGirlLongHair && (
            <g>
              {/* Soft voluminous back wave silhouette */}
              <path
                d={
                  hairVariant === 'long-flowing'
                    ? 'M62 66 C48 96 56 120 48 148 C44 166 56 184 74 188 C92 192 128 192 146 188 C164 184 176 166 172 148 C164 120 172 96 158 66 Z'
                    : hairVariant === 'straight-sleek'
                    ? 'M64 66 C56 112 58 146 66 172 Q110 180 154 172 C162 146 164 112 156 66 Z'
                    : 'M62 66 C50 92 58 114 50 138 C46 154 58 168 74 172 C92 176 128 176 146 172 C162 168 174 154 170 138 C162 114 170 92 158 66 Z'
                }
                fill={`url(#${hairBackGradId})`}
              />
              {/* Outer S-wave curl accents framing shoulders */}
              <path
                d="M64 88 C50 104 60 124 49 144 C46 152 54 162 65 159 C60 144 68 128 66 106 Z"
                fill={`url(#${hairGradId})`}
              />
              <path
                d="M156 88 C170 104 160 124 171 144 C174 152 166 162 155 159 C160 144 152 128 154 106 Z"
                fill={`url(#${hairGradId})`}
              />
              {/* Soft strand shadow curls & sheen lines */}
              <path
                d="M57 104 C51 120 60 136 53 150"
                stroke={hairSheen}
                strokeOpacity="0.34"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M163 104 C169 120 160 136 167 150"
                stroke={hairSheen}
                strokeOpacity="0.34"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
              />
              {(hairVariant === 'voluminous-curls' || hairVariant === 'long-curly') && (
                <g fill={`url(#${hairGradId})`}>
                  <path d="M56 108 C46 116 48 130 58 134 C54 124 58 114 64 110 Z" />
                  <path d="M164 108 C174 116 172 130 162 134 C166 124 162 114 156 110 Z" />
                  <path d="M54 134 C44 144 48 160 60 162 C55 150 59 140 65 136 Z" />
                  <path d="M166 134 C176 144 172 160 160 162 C165 150 161 140 155 136 Z" />
                </g>
              )}
            </g>
          )}
          {hairVariant === 'girl-braid' && (
            <g>
              <path
                d="M66 70 C58 102 64 126 78 138 L142 138 C156 126 162 102 154 70 Z"
                fill={`url(#${hairBackGradId})`}
              />
              <g fill={`url(#${hairGradId})`} stroke={hairDeep} strokeOpacity="0.32" strokeWidth="1">
                <ellipse cx="144" cy="112" rx="9" ry="8" transform="rotate(-14 144 112)" />
                <ellipse cx="148" cy="126" rx="8.5" ry="7.5" transform="rotate(14 148 126)" />
                <ellipse cx="147" cy="140" rx="7.5" ry="7" transform="rotate(-12 147 140)" />
                <ellipse cx="149" cy="153" rx="6.5" ry="6" transform="rotate(12 149 153)" />
              </g>
              <rect x="143" y="157" width="11" height="4.5" rx="2.2" fill={`url(#${ribbonGradId})`} />
            </g>
          )}
          {isGirlBunHair && (
            <g>
              <circle cx="70" cy="46" r="14.5" fill={`url(#${hairGradId})`} />
              <circle cx="150" cy="46" r="14.5" fill={`url(#${hairGradId})`} />
              <path d="M62 39 Q70 33 78 39" stroke={hairSheen} strokeOpacity="0.45" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              <path d="M142 39 Q150 33 158 39" stroke={hairSheen} strokeOpacity="0.45" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              <circle cx="70" cy="46" r="14.5" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="2" opacity="0.88" />
              <circle cx="150" cy="46" r="14.5" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="2" opacity="0.88" />
            </g>
          )}

          {/* LEGS & SHOES */}
          <g>
            <rect x="86" y="188" width="17" height="42" rx="6" fill={isPrincessDress ? `url(#${skinGradId})` : '#1E293B'} />
            <rect x="117" y="188" width="17" height="42" rx="6" fill={isPrincessDress ? `url(#${skinGradId})` : '#1E293B'} />
            <path d="M82 220 L105 220 L105 239 Q92 243 79 239 Z" fill={shoeColor} />
            <path d="M115 220 L138 220 L141 239 Q128 243 115 239 Z" fill={shoeColor} />
            <rect x="83" y="220" width="21" height="3.8" rx="1.5" fill={`url(#${goldGradId})`} opacity="0.82" />
            <rect x="116" y="220" width="21" height="3.8" rx="1.5" fill={`url(#${goldGradId})`} opacity="0.82" />
            {(shoesItem?.visualVariant === 'pearl-slippers' || shoesItem?.visualVariant === 'sunfire') && (
              <>
                <circle cx="93" cy="227" r="2.5" fill="#FFF1F2" />
                <circle cx="127" cy="227" r="2.5" fill="#FFF1F2" />
              </>
            )}
          </g>

          {/* ARMS & TAILORED SLEEVES */}
          <g>
            <path
              d="M73 120 Q56 146 60 173"
              stroke={isPrincessDress ? `url(#${skinGradId})` : showAcademyCapelet ? '#F3EAE0' : outfitSecondary}
              strokeWidth="13"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M147 120 Q164 146 160 173"
              stroke={isPrincessDress ? `url(#${skinGradId})` : showAcademyCapelet ? '#F3EAE0' : outfitSecondary}
              strokeWidth="13"
              strokeLinecap="round"
              fill="none"
            />
            {isPrincessDress && (
              <>
                <circle cx="72" cy="120" r="10.5" fill={outfitSecondary} />
                <circle cx="148" cy="120" r="10.5" fill={outfitSecondary} />
              </>
            )}
            {/* Gold sleeve cuff accents */}
            {!isPrincessDress && (
              <>
                <path d="M55 164 L66 166" stroke={`url(#${goldGradId})`} strokeWidth="2.8" strokeLinecap="round" />
                <path d="M154 166 L165 164" stroke={`url(#${goldGradId})`} strokeWidth="2.8" strokeLinecap="round" />
              </>
            )}
            <circle cx="60" cy="175" r="7" fill={`url(#${skinGradId})`} />
            <circle cx="160" cy="175" r="7" fill={`url(#${skinGradId})`} />
            {accVariant === 'runic-bracers' && (
              <>
                <rect x="54" y="156" width="12" height="10" rx="3" fill={accColor} stroke="#FDE68A" strokeWidth="1" />
                <rect x="154" y="156" width="12" height="10" rx="3" fill={accColor} stroke="#FDE68A" strokeWidth="1" />
              </>
            )}
          </g>

          {/* TORSO / FANTASY ACADEMY DRESS, CAPELET & COLLAR BROOCH */}
          <g>
            {isPrincessDress ? (
              <>
                {/* Flared Princess Gown + Satin Pleat Shading */}
                <path
                  d="M84 114 L136 114 L130 156 L163 206 Q110 222 57 206 L90 156 Z"
                  fill={`url(#${outfitGradId})`}
                />
                <path
                  d="M90 156 L130 156 L154 202 Q110 214 66 202 Z"
                  fill={outfitSecondary}
                  opacity="0.42"
                />
                {/* Soft pleat highlights */}
                <path d="M98 160 L84 206 M110 160 L110 211 M122 160 L136 206" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="1.6" />
                <path
                  d="M60 205 Q110 221 160 205"
                  fill="none"
                  stroke={`url(#${goldGradId})`}
                  strokeWidth="2.6"
                />
                {/* Satin Waist Sash + Sculpted Bow */}
                <path d="M88 152 L132 152 L134 159 L86 159 Z" fill={outfitSecondary} />
                <path d="M110 155 C102 150 96 152 98 158 C100 161 106 159 110 156 Z" fill={`url(#${goldGradId})`} />
                <path d="M110 155 C118 150 124 152 122 158 C120 161 114 159 110 156 Z" fill={`url(#${goldGradId})`} />
                <circle cx="110" cy="156" r="3.2" fill="#FFFDF7" />
              </>
            ) : isGirl ? (
              <>
                {/* Structured Academy Bodice + Pleated Skirt */}
                <path d="M78 114 L142 114 L156 196 Q110 208 64 196 Z" fill={`url(#${outfitGradId})`} />
                <path d="M88 162 L78 197 M102 162 L98 201 M118 162 L122 201 M132 162 L142 197" stroke="#0F172A" strokeOpacity="0.2" strokeWidth="1.5" />
                <path d="M66 194 Q110 206 154 194" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="2.4" />
                {/* Ivory Front Plastron */}
                <path d="M96 114 L110 156 L124 114 Z" fill="#FFFBF5" opacity="0.94" />
                <path d="M96 114 L110 156 L124 114" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="1.5" />
                {/* Tailored Belt */}
                <path d="M77 156 L143 156 L144 163 L76 163 Z" fill={outfitSecondary} />
                <rect x="104" y="154.5" width="12" height="10" rx="2.5" fill={`url(#${goldGradId})`} />
              </>
            ) : (
              <>
                {/* Tailored Male Academy Coat */}
                <path d="M74 114 L146 114 L143 196 Q110 204 77 196 Z" fill={`url(#${outfitGradId})`} />
                <path d="M95 114 L110 156 L125 114 Z" fill="#FFFBF5" opacity="0.94" />
                <path d="M95 114 L110 156 L125 114" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="1.6" />
                <path d="M77 156 L143 156 L144 164 L76 164 Z" fill={outfitSecondary} />
                <rect x="104" y="155" width="12" height="10" rx="2.5" fill={`url(#${goldGradId})`} />
              </>
            )}

            {/* TAILORED IVORY ACADEMY SHOULDER CAPELET WITH GOLD FILIGREE TRIM */}
            {showAcademyCapelet && (
              <g>
                {/* Left & Right capelet panels draping smoothly over shoulders */}
                <path
                  d="M92 111 C74 113 62 126 57 148 C68 153 84 152 103 142 L106 113 Z"
                  fill={`url(#${capeletGradId})`}
                  stroke={`url(#${goldGradId})`}
                  strokeWidth="1.7"
                />
                <path
                  d="M128 111 C146 113 158 126 163 148 C152 153 136 152 117 142 L114 113 Z"
                  fill={`url(#${capeletGradId})`}
                  stroke={`url(#${goldGradId})`}
                  strokeWidth="1.7"
                />
                {/* Rose/Outfit-tinted subtle satin inner trim stripe */}
                <path
                  d="M62 145 C74 148 88 146 101 138"
                  fill="none"
                  stroke={isGirl ? ribbonColor : outfitPrimary}
                  strokeOpacity="0.65"
                  strokeWidth="1.4"
                />
                <path
                  d="M158 145 C146 148 132 146 119 138"
                  fill="none"
                  stroke={isGirl ? ribbonColor : outfitPrimary}
                  strokeOpacity="0.65"
                  strokeWidth="1.4"
                />
              </g>
            )}

            {/* Standing Ivory Collar & Gold Filigree */}
            <path
              d="M95 107 Q110 116 125 107 L123 116 Q110 123 97 116 Z"
              fill="#FFFDF8"
              stroke={`url(#${goldGradId})`}
              strokeWidth="1.4"
            />

            {/* Dainty Academy Collar Ribbon Bow + Ornate Gemstone Brooch */}
            {isGirl && (
              <g>
                <path d="M108 119 C100 114 93 117 95 123 C97 127 104 125 108 121 Z" fill={`url(#${ribbonGradId})`} />
                <path d="M112 119 C120 114 127 117 125 123 C123 127 116 125 112 121 Z" fill={`url(#${ribbonGradId})`} />
                <path d="M107 122 L101 134 L106 132 Z" fill={ribbonShadow} opacity="0.85" />
                <path d="M113 122 L119 134 L114 132 Z" fill={ribbonShadow} opacity="0.85" />
              </g>
            )}
            {/* Gold-Bezel Gemstone Brooch */}
            <g>
              {outfitItem?.materialFinish === 'runic' ||
              outfitItem?.materialFinish === 'celestial' ||
              outfitItem?.materialFinish === 'crystal' ? (
                <polygon
                  points="110,114 115.5,121 110,128 104.5,121"
                  fill={isGirl ? ribbonColor : outfitPrimary}
                  stroke={`url(#${goldGradId})`}
                  strokeWidth="1.8"
                />
              ) : (
                <ellipse
                  cx="110"
                  cy="121"
                  rx="4.8"
                  ry="5.6"
                  fill={isGirl ? ribbonColor : outfitPrimary}
                  stroke={`url(#${goldGradId})`}
                  strokeWidth="1.7"
                />
              )}
              <circle cx="108.6" cy="119" r="1.4" fill="#FFFFFF" opacity="0.85" />
            </g>
          </g>

          {/* SHOULDER ARMOR / PAULDRONS */}
          {armorVariant !== 'none' && (
            <g>
              <path
                d="M57 120 Q68 100 88 110 L82 126 Q64 128 57 120 Z"
                fill={armorColor}
                stroke={`url(#${goldGradId})`}
                strokeWidth="1.6"
              />
              <path
                d="M163 120 Q152 100 132 110 L138 126 Q156 128 163 120 Z"
                fill={armorColor}
                stroke={`url(#${goldGradId})`}
                strokeWidth="1.6"
              />
              {armorItem?.materialFinish && armorItem.materialFinish !== 'matte' && (
                <>
                  <circle cx="72" cy="115" r="3.2" fill={armorItem.secondaryColor || '#FEF3C7'} />
                  <circle cx="148" cy="115" r="3.2" fill={armorItem.secondaryColor || '#FEF3C7'} />
                </>
              )}
            </g>
          )}

          {/* NECK, EARS & SOFT SCULPTED HEAD */}
          <g>
            {/* Neck + subtle chin cast shadow */}
            <rect x="102" y="96" width="16" height="19" rx="6" fill={`url(#${skinGradId})`} />
            <path d="M102 101 Q110 109 118 101 L118 106 Q110 112 102 106 Z" fill={skinDeepShadow} opacity="0.34" />
            {/* Ears */}
            <ellipse cx="76" cy="79" rx="4.6" ry="6.8" fill={skinBase} />
            <ellipse cx="144" cy="79" rx="4.6" ry="6.8" fill={skinBase} />
            <path d="M75.5 76.5 Q74 79.5 76 82" stroke={skinShadow} strokeWidth="1.1" fill="none" strokeLinecap="round" />
            <path d="M144.5 76.5 Q146 79.5 144 82" stroke={skinShadow} strokeWidth="1.1" fill="none" strokeLinecap="round" />
            {/* Sculpted Face Base */}
            <path d={facePath} fill={`url(#${skinGradId})`} />
            {/* Subtle chin highlight */}
            <ellipse cx="110" cy="99" rx="6" ry="2.2" fill="#FFFFFF" opacity="0.22" />
          </g>

          {/* WARM ANIME CHEEK BLUSH & DELICATE NOSE */}
          <ellipse cx="87.5" cy="84.5" rx="9.5" ry="5.2" fill={`url(#${blushId})`} />
          <ellipse cx="132.5" cy="84.5" rx="9.5" ry="5.2" fill={`url(#${blushId})`} />
          <path d="M108.8 83.2 Q110 85.2 111.4 84" stroke={skinDeepShadow} strokeWidth="1.15" strokeLinecap="round" fill="none" opacity="0.56" />
          <circle cx="109.6" cy="82.6" r="0.9" fill="#FFFFFF" opacity="0.48" />

          {/* EXPRESSIVE GLOSSY ANIME EYES, SOFT BROWS & LIPS */}
          <g>
            {/* Soft sclera */}
            <ellipse cx="93.5" cy="75.5" rx={isGirl ? 7.8 : 6.6} ry={isGirl ? 8.1 : 6.2} fill="#FFFDFC" />
            <ellipse cx="126.5" cy="75.5" rx={isGirl ? 7.8 : 6.6} ry={isGirl ? 8.1 : 6.2} fill="#FFFDFC" />
            {/* Upper sclera soft lid shadow */}
            <path
              d={isGirl ? 'M86 73 Q93.5 68 101 73 Q93.5 71 86 73 Z' : 'M87 73 Q93.5 70 100 73 Q93.5 71.5 87 73 Z'}
              fill="#CBD5E1"
              opacity="0.55"
            />
            <path
              d={isGirl ? 'M119 73 Q126.5 68 134 73 Q126.5 71 119 73 Z' : 'M120 73 Q126.5 70 133 73 Q126.5 71.5 120 73 Z'}
              fill="#CBD5E1"
              opacity="0.55"
            />
            {/* Multi-stop gradient iris */}
            <ellipse cx="94.2" cy="76.2" rx={isGirl ? 5.2 : 4.4} ry={isGirl ? 5.8 : 4.6} fill={`url(#${irisGradId})`} />
            <ellipse cx="125.8" cy="76.2" rx={isGirl ? 5.2 : 4.4} ry={isGirl ? 5.8 : 4.6} fill={`url(#${irisGradId})`} />
            {/* Crisp dark pupil */}
            <ellipse cx="94.2" cy="76.2" rx={isGirl ? 2.3 : 2.0} ry={isGirl ? 2.7 : 2.1} fill="#0F172A" />
            <ellipse cx="125.8" cy="76.2" rx={isGirl ? 2.3 : 2.0} ry={isGirl ? 2.7 : 2.1} fill="#0F172A" />
            {/* Luminous lower iris crescent */}
            <path d="M90.6 79.3 Q94.2 81.8 97.8 79.3" stroke="#FFFFFF" strokeOpacity="0.62" strokeWidth="1.35" strokeLinecap="round" fill="none" />
            <path d="M122.2 79.3 Q125.8 81.8 129.4 79.3" stroke="#FFFFFF" strokeOpacity="0.62" strokeWidth="1.35" strokeLinecap="round" fill="none" />
            {/* Crisp dual catchlights + star micro-glint */}
            <circle cx="96.5" cy="73.5" r={isGirl ? 1.95 : 1.45} fill="#FFFFFF" />
            <circle cx="128.1" cy="73.5" r={isGirl ? 1.95 : 1.45} fill="#FFFFFF" />
            <circle cx="91.8" cy="78.6" r="0.95" fill="#FFFFFF" opacity="0.88" />
            <circle cx="123.4" cy="78.6" r="0.95" fill="#FFFFFF" opacity="0.88" />
            {isGirl && (
              <>
                <circle cx="92.2" cy="74.4" r="0.7" fill="#FFFFFF" opacity="0.78" />
                <circle cx="123.8" cy="74.4" r="0.7" fill="#FFFFFF" opacity="0.78" />
              </>
            )}

            {/* Refined upper eyelid lashes + delicate crease line */}
            {isGirl ? (
              <>
                <path d="M84.2 73.2 Q93.5 66.2 101.6 72.8" stroke="#22171B" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                <path d="M118.4 72.8 Q126.5 66.2 135.8 73.2" stroke="#22171B" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                {/* Subtle winged outer lash tips */}
                <path d="M84.6 72.6 L82.2 70.6" stroke="#22171B" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M135.4 72.6 L137.8 70.6" stroke="#22171B" strokeWidth="1.6" strokeLinecap="round" />
                {/* Soft double-eyelid crease */}
                <path d="M87.5 68.4 Q93.5 65.4 99.5 68.2" stroke={skinDeepShadow} strokeOpacity="0.45" strokeWidth="0.95" fill="none" strokeLinecap="round" />
                <path d="M120.5 68.2 Q126.5 65.4 132.5 68.4" stroke={skinDeepShadow} strokeOpacity="0.45" strokeWidth="0.95" fill="none" strokeLinecap="round" />
              </>
            ) : (
              <>
                <path d="M86 72.8 Q93.5 69.2 100.5 72.8" stroke="#1E1B24" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                <path d="M119.5 72.8 Q126.5 69.2 134 72.8" stroke="#1E1B24" strokeWidth="1.8" strokeLinecap="round" fill="none" />
              </>
            )}

            {/* Soft Harmonious Eyebrows */}
            {faceVariant === 'strategist' || faceVariant === 'fierce' ? (
              <>
                <path d="M84.5 64.8 L101 67.6" stroke={browColor} strokeWidth="2.1" strokeLinecap="round" />
                <path d="M135.5 64.8 L119 67.6" stroke={browColor} strokeWidth="2.1" strokeLinecap="round" />
              </>
            ) : (
              <>
                <path d="M85 65.4 Q93.5 61.8 101.2 65" stroke={browColor} strokeWidth={isGirl ? 1.65 : 2.15} strokeLinecap="round" fill="none" />
                <path d="M118.8 65 Q126.5 61.8 135 65.4" stroke={browColor} strokeWidth={isGirl ? 1.65 : 2.15} strokeLinecap="round" fill="none" />
              </>
            )}

            {/* Face Cosmetics */}
            {faceVariant === 'freckles' && (
              <g fill="#B45309" opacity="0.52">
                <circle cx="84.5" cy="83.5" r="0.85" />
                <circle cx="88.5" cy="85.2" r="0.85" />
                <circle cx="131.5" cy="85.2" r="0.85" />
                <circle cx="135.5" cy="83.5" r="0.85" />
              </g>
            )}
            {(faceVariant === 'arcane-rune' || faceVariant === 'fierce') && (
              <path d="M82 82 L88 86" stroke={faceItem?.accentColor || '#38BDF8'} strokeWidth="2" strokeLinecap="round" />
            )}
            {(faceVariant === 'frost-glint' || faceVariant === 'celestial-glint') && (
              <polygon points="110,56 112.5,60 110,64 107.5,60" fill={faceItem?.accentColor || '#38BDF8'} />
            )}

            {/* Gentle Sculpted Glossy Smile */}
            {isGirl ? (
              <g>
                <path
                  d={
                    faceVariant === 'smile'
                      ? 'M102.5 91 Q110 96.4 117.5 91 Q110 92.6 102.5 91 Z'
                      : 'M104 91.6 Q110 95 116 91.6 Q110 92.6 104 91.6 Z'
                  }
                  fill="#E48494"
                  opacity="0.72"
                />
                <path
                  d={faceVariant === 'smile' ? 'M102.5 91 Q110 96.2 117.5 91' : 'M104 91.6 Q110 94.6 116 91.6'}
                  stroke="#BA5C6D"
                  strokeWidth="1.55"
                  strokeLinecap="round"
                  fill="none"
                />
                <path d="M107.8 93.4 Q110 94.2 112.2 93.4" stroke="#FFF1F2" strokeOpacity="0.68" strokeWidth="0.9" strokeLinecap="round" fill="none" />
              </g>
            ) : faceVariant === 'smile' ? (
              <path d="M101.5 90.8 Q110 96.6 118.5 90.8" stroke="#8C4141" strokeWidth="2" strokeLinecap="round" fill="none" />
            ) : (
              <path d="M103.5 92 Q110 94.6 116.5 92" stroke="#8C4141" strokeWidth="1.85" strokeLinecap="round" fill="none" />
            )}
          </g>

          {/* FRONT HAIR LAYER — LAYERED PARTED BANGS, SIDE LOCKS & SILKY ANIME HALO SHEEN */}
          <g>
            {(isGirlLongHair || hairVariant === 'girl-braid') && (
              <>
                {/* Main sculpted crown & parted curtain bangs */}
                <path
                  d={
                    hairVariant === 'straight-sleek'
                      ? 'M68 74 C68 34 88 26 110 26 C132 26 152 34 152 74 C144 58 134 54 110 54 C86 54 76 58 68 74 Z'
                      : 'M68 76 C68 35 86 25 110 25 C134 25 152 35 152 76 C146 58 136 52 126 56 C119 60 114 52 110 43 C106 52 101 60 94 56 C84 52 74 58 68 76 Z'
                  }
                  fill={`url(#${hairGradId})`}
                />
                {/* Soft feathered face-framing locks cascading over shoulders */}
                <path
                  d="M74 54 C64 78 65 104 74 128 C78 136 84 140 82 132 C76 114 76 92 81 66 Z"
                  fill={`url(#${hairGradId})`}
                />
                <path
                  d="M146 54 C156 78 155 104 146 128 C142 136 136 140 138 132 C144 114 144 92 139 66 Z"
                  fill={`url(#${hairGradId})`}
                />
                {/* Braided crown accent detail on princess / ribbon / fairy styles */}
                {hasTwinRibbons && (
                  <>
                    <path
                      d="M78 46 Q92 36 106 37"
                      stroke={hairHighlight}
                      strokeWidth="2.8"
                      strokeDasharray="4 2.5"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.72"
                    />
                    <path
                      d="M142 46 Q128 36 114 37"
                      stroke={hairHighlight}
                      strokeWidth="2.8"
                      strokeDasharray="4 2.5"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.72"
                    />
                  </>
                )}
                {/* Center part line + Silky Anime Halo Sheen */}
                <path d="M110 27 L110 43" stroke={hairDeep} strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
                <path d="M82 43 Q96 36 106 41" stroke={hairSheen} strokeOpacity="0.56" strokeWidth="2.6" strokeLinecap="round" fill="none" />
                <path d="M114 41 Q124 36 138 43" stroke={hairSheen} strokeOpacity="0.56" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              </>
            )}

            {/* TWIN SATIN RIBBON BOWS (matching anime academy visual) */}
            {hasTwinRibbons && (
              <g>
                {/* Left Satin Bow */}
                <g transform="translate(74, 48) rotate(-22)">
                  <path d="M0 1 L-12 12 L-7 14 L-1 4 Z" fill={ribbonShadow} />
                  <path d="M0 1 L-5 15 L0 13 L1 4 Z" fill={ribbonColor} />
                  <path d="M0 0 C-7 -8 -16 -5 -13 3 C-10 7 -4 5 0 1 Z" fill={`url(#${ribbonGradId})`} stroke={ribbonShadow} strokeWidth="0.7" />
                  <path d="M0 0 C7 -8 16 -5 13 3 C10 7 4 5 0 1 Z" fill={`url(#${ribbonGradId})`} stroke={ribbonShadow} strokeWidth="0.7" />
                  <circle cx="0" cy="0.5" r="2.8" fill={ribbonLight} stroke={ribbonShadow} strokeWidth="0.7" />
                </g>
                {/* Right Satin Bow */}
                <g transform="translate(146, 48) rotate(22)">
                  <path d="M0 1 L12 12 L7 14 L1 4 Z" fill={ribbonShadow} />
                  <path d="M0 1 L5 15 L0 13 L-1 4 Z" fill={ribbonColor} />
                  <path d="M0 0 C-7 -8 -16 -5 -13 3 C-10 7 -4 5 0 1 Z" fill={`url(#${ribbonGradId})`} stroke={ribbonShadow} strokeWidth="0.7" />
                  <path d="M0 0 C7 -8 16 -5 13 3 C10 7 4 5 0 1 Z" fill={`url(#${ribbonGradId})`} stroke={ribbonShadow} strokeWidth="0.7" />
                  <circle cx="0" cy="0.5" r="2.8" fill={ribbonLight} stroke={ribbonShadow} strokeWidth="0.7" />
                </g>
              </g>
            )}

            {(hairVariant === 'shoulder-bob' || hairVariant === 'ponytail' || isGirlBunHair) && (
              <>
                <path
                  d="M69 72 C70 33 88 27 110 27 C132 27 150 33 151 72 C140 54 128 53 116 58 L110 47 L104 58 C92 53 80 54 69 72 Z"
                  fill={`url(#${hairGradId})`}
                />
                <path d="M84 44 Q110 36 136 44" stroke={hairSheen} strokeOpacity="0.48" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              </>
            )}

            {isCurlyCrownHair && (
              <g fill={`url(#${hairGradId})`}>
                <circle cx="88" cy="48" r="9" />
                <circle cx="104" cy="44" r="9.5" />
                <circle cx="120" cy="45" r="9" />
                <circle cx="134" cy="49" r="8.5" />
              </g>
            )}

            {(hairVariant === 'boy-academy' || hairVariant === 'boy-fade' || hairVariant === 'boy-band') && (
              <>
                <path
                  d="M71 70 C70 33 88 27 110 27 C132 27 150 33 149 70 C140 52 128 56 118 50 L110 58 L100 50 C88 56 79 52 71 70 Z"
                  fill={`url(#${hairGradId})`}
                />
                <path d="M86 42 Q110 35 134 42" stroke={hairSheen} strokeOpacity="0.42" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                {hairVariant === 'boy-band' && (
                  <rect x="74" y="51" width="72" height="5.5" rx="2.5" fill={hairItem?.accentColor || '#10B981'} />
                )}
              </>
            )}

            {(hairVariant === 'boy-spiky' ||
              hairVariant === 'boy-mane' ||
              hairVariant === 'messy-academy' ||
              hairVariant === 'modern-layered') && (
              <>
                <path
                  d="M70 70 C67 50 76 38 88 33 L95 23 L110 32 L126 22 L133 34 C144 39 152 50 150 70 C138 54 124 58 110 52 C96 58 82 54 70 70 Z"
                  fill={`url(#${hairGradId})`}
                />
                <path d="M88 42 Q110 36 132 42" stroke={hairSheen} strokeOpacity="0.38" strokeWidth="2.2" strokeLinecap="round" fill="none" />
              </>
            )}

            {(hairVariant === 'boy-noble' ||
              hairVariant === 'boy-crown' ||
              hairVariant === 'boy-starlight' ||
              hairVariant.includes('hood')) && (
              <>
                <path
                  d="M71 71 C70 33 88 27 111 27 C134 27 150 33 149 71 C138 49 124 60 116 58 L110 45 L100 60 C87 53 79 53 71 71 Z"
                  fill={`url(#${hairGradId})`}
                />
                <path d="M86 41 Q110 35 134 41" stroke={hairSheen} strokeOpacity="0.4" strokeWidth="2.2" strokeLinecap="round" fill="none" />
              </>
            )}

            {(hairVariant === 'boy-crown' || hairVariant === 'boy-starlight' || hairVariant === 'girl-frost') && (
              <ellipse cx="110" cy="27" rx="20" ry="4" fill="none" stroke={hairItem?.accentColor || '#FDE047'} strokeWidth="2.5" />
            )}
          </g>

          {/* ACCESSORIES */}
          {(accVariant === 'glasses' || accVariant === 'half-glasses') && (
            <g fill="none" stroke={accColor} strokeWidth="2">
              <circle cx="93.5" cy="75.5" r="10" fill="rgba(255,255,255,0.12)" />
              <circle cx="126.5" cy="75.5" r="10" fill="rgba(255,255,255,0.12)" />
              <line x1="103.5" y1="75.5" x2="116.5" y2="75.5" />
            </g>
          )}
          {accVariant === 'monocle' && (
            <g fill="none" stroke={accColor} strokeWidth="2">
              <circle cx="126.5" cy="75.5" r="10" fill="rgba(255,255,255,0.14)" />
              <path d="M135.5 80 Q143 96 139 112" strokeWidth="1.2" />
            </g>
          )}
          {(accVariant === 'tiara' ||
            accVariant === 'pearl-tiara' ||
            accVariant === 'crescent-diadem' ||
            accVariant === 'royal-crown' ||
            accVariant === 'laurel-wreath') && (
            <g>
              <path
                d="M84 40 L96 28 L110 36 L124 28 L136 40 Q110 44 84 40 Z"
                fill={accColor}
                stroke="#D97706"
                strokeWidth="1.2"
              />
              {accVariant === 'pearl-tiara' ? (
                <circle cx="110" cy="31" r="4" fill="#FFF1F2" stroke="#FDE68A" strokeWidth="1" />
              ) : (
                <polygon points="110,25 115,33 110,39 105,33" fill="#38BDF8" />
              )}
            </g>
          )}
          {accVariant === 'blossom-hairpin' && (
            <g transform="translate(141, 56)">
              <circle cx="0" cy="-4" r="3.5" fill={accColor} />
              <circle cx="4" cy="0" r="3.5" fill={accColor} />
              <circle cx="-4" cy="0" r="3.5" fill={accColor} />
              <circle cx="0" cy="4" r="3.5" fill={accColor} />
              <circle cx="0" cy="0" r="2.2" fill="#FDE68A" />
            </g>
          )}
          {(accVariant === 'star-earcuffs' || accVariant === 'wing-earcuff') && (
            <g fill={accColor}>
              <circle cx="75" cy="83" r="3" />
              <circle cx="145" cy="83" r="3" />
            </g>
          )}
          {accVariant === 'celestial-halo' && (
            <ellipse cx="110" cy="21" rx="24" ry="5" fill="none" stroke={accColor} strokeWidth="2.8" />
          )}
          {(accVariant === 'medallion' ||
            accVariant === 'sapphire-pendant' ||
            accVariant === 'raven-amulet' ||
            accVariant === 'compass-pin') && (
            <g>
              <path d="M98 112 L110 128 L122 112" fill="none" stroke={accColor} strokeWidth="2" />
              <circle cx="110" cy="129" r="5.5" fill={accColor} stroke="#FEF3C7" strokeWidth="1.4" />
            </g>
          )}
          {(accVariant === 'neck-scarf' || accVariant === 'shoulder-sash') && (
            <path d="M86 112 Q110 122 134 112 L126 124 Q110 130 94 124 Z" fill={accColor} />
          )}
          {accVariant === 'waist-lantern' && (
            <rect x="65" y="156" width="8" height="12" rx="2" fill="#FDE047" stroke="#92400E" strokeWidth="1.4" />
          )}
          {accVariant === 'waist-grimoire' && (
            <rect x="142" y="156" width="12" height="15" rx="2" fill={accColor} stroke="#FDE68A" strokeWidth="1.2" />
          )}
          {accVariant === 'orbiting-runes' && (
            <g>
              <polygon points="48,136 53,144 48,152 43,144" fill="#38BDF8" />
              <polygon points="172,136 177,144 172,152 167,144" fill="#A855F7" />
            </g>
          )}

          {/* EQUIPPED QUESTION SWORD (Right hand — held cleanly along character's side, never blocking face) */}
          {weaponVariant !== 'none' && !portraitMode && (
            <g transform="translate(56, 174) rotate(-20)">
              {/* Restrained rarity aura for Epic / Legendary / Mythic */}
              {(weaponVariant === 'sword-sapphire' ||
                weaponVariant === 'sword-raven' ||
                weaponVariant === 'sword-apex') && (
                <path
                  d="M0 12 L-7 34 L0 74 L7 34 Z"
                  fill={weaponSecondary}
                  opacity="0.2"
                />
              )}
              {/* Pommel & Leather Grip */}
              <circle cx="0" cy="-16" r="3.4" fill={weaponSecondary} stroke="#0F172A" strokeWidth="0.9" />
              <rect x="-2.4" y="-14" width="4.8" height="15" rx="2" fill="#1E293B" stroke={weaponSecondary} strokeWidth="0.8" />
              {/* Sculpted Crossguard */}
              <path
                d={
                  weaponVariant === 'sword-raven' || weaponVariant === 'sword-apex'
                    ? 'M-15 1 Q-7 -3 0 1 Q7 -3 15 1 L11 6 Q0 3 -11 6 Z'
                    : 'M-12 1 L12 1 L9 5.5 L-9 5.5 Z'
                }
                fill={weaponSecondary}
                stroke="#0F172A"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              {/* Tapered Metallic Blade */}
              <path
                d="M-4.6 5 L4.6 5 L3.6 54 L0 68 L-3.6 54 Z"
                fill={weaponColor}
                stroke="#0F172A"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              {/* Center Fuller & Metallic Sheen */}
              <path d="M0 7 L0 61" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="1.35" strokeLinecap="round" />
              <path d="M-2.2 10 L-1.8 50" stroke={weaponSecondary} strokeOpacity="0.48" strokeWidth="0.85" />
              {/* Guard Gem Core */}
              <circle cx="0" cy="3" r="2.4" fill="#FFFFFF" stroke={weaponColor} strokeWidth="1" />
            </g>
          )}

          {/* EQUIPPED MOCK-EXAM SHIELD (Left/off-hand forearm — clean heraldic silhouette) */}
          {shieldVariant !== 'none' && !portraitMode && (
            <g transform="translate(166, 174) rotate(8)">
              {/* Restrained rarity aura for Epic / Legendary / Mythic */}
              {(shieldVariant === 'shield-emerald' ||
                shieldVariant === 'shield-raven' ||
                shieldVariant === 'shield-aegis') && (
                <ellipse cx="0" cy="0" rx="24" ry="29" fill={shieldSecondary} opacity="0.16" />
              )}
              {/* Heraldic Kite / Aegis Shield Body */}
              <path
                d="M0 -24 L18 -17 V0 C18 13 10.5 22 0 26.5 C-10.5 22 -18 13 -18 0 V-17 Z"
                fill={shieldColor}
                stroke={shieldSecondary}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              {/* Inner Bevel Rim */}
              <path
                d="M0 -19.2 L13.6 -13.8 V-0.5 C13.6 9.8 7.8 17.2 0 21 C-7.8 17.2 -13.6 9.8 -13.6 -0.5 V-13.8 Z"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
              {/* Center Ridge Sheen */}
              <path d="M0 -19 V21" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1.3" />
              {/* Center Emblem */}
              {shieldVariant === 'shield-aegis' ? (
                <polygon
                  points="0,-10 3.2,-2.5 10.5,0 3.2,2.5 0,10 -3.2,2.5 -10.5,0 -3.2,-2.5"
                  fill={shieldSecondary}
                  stroke="#FFFFFF"
                  strokeWidth="0.9"
                />
              ) : shieldVariant === 'shield-raven' ? (
                <path
                  d="M-10 -2 C-6 -7 -2 -6 0 -3 C2 -6 6 -7 10 -2 C6 -1 3 2 0 8 C-3 2 -6 -1 -10 -2 Z"
                  fill={shieldSecondary}
                  stroke="#FFFFFF"
                  strokeWidth="0.8"
                />
              ) : (
                <>
                  <polygon
                    points="0,-9 6.5,0 0,9 -6.5,0"
                    fill={shieldSecondary}
                    stroke="#FFFFFF"
                    strokeWidth="0.9"
                  />
                  <circle cx="0" cy="0" r="2" fill="#FFFFFF" opacity="0.9" />
                </>
              )}
            </g>
          )}
        </g>

        {/* FLOATING COMPANION */}
        {companionVariant !== 'none' && (
          <g className={animated ? `mhfz-comp-float-${uid}` : undefined}>
            {companionVariant === 'crystal' && (
              <g transform="translate(174, 92)">
                <circle cx="0" cy="0" r="14" fill="rgba(56,189,248,0.22)" />
                <polygon points="0,-12 9,0 0,12 -9,0" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.5" />
              </g>
            )}
            {companionVariant === 'wisp' && (
              <g transform="translate(174, 90)">
                <circle cx="0" cy="0" r="15" fill="rgba(103,232,249,0.24)" />
                <circle cx="0" cy="0" r="8" fill="#67E8F9" stroke="#ECFEFF" strokeWidth="1.5" />
              </g>
            )}
            {companionVariant === 'owl' && (
              <g transform="translate(176, 94)">
                <circle cx="0" cy="0" r="15" fill="rgba(16,185,129,0.2)" />
                <ellipse cx="0" cy="2" rx="10" ry="12" fill="#059669" />
                <circle cx="-4" cy="-2" r="3.2" fill="#FEF3C7" />
                <circle cx="4" cy="-2" r="3.2" fill="#FEF3C7" />
                <circle cx="-4" cy="-2" r="1.4" fill="#0F172A" />
                <circle cx="4" cy="-2" r="1.4" fill="#0F172A" />
                <polygon points="0,0 2.5,4 -2.5,4" fill="#F59E0B" />
              </g>
            )}
            {companionVariant === 'butterfly' && (
              <g transform="translate(174, 90)">
                <ellipse cx="-7" cy="-3" rx="7" ry="9" fill="#F472B6" opacity="0.88" />
                <ellipse cx="7" cy="-3" rx="7" ry="9" fill="#38BDF8" opacity="0.88" />
                <rect x="-1.5" y="-9" width="3" height="18" rx="1.5" fill="#1E293B" />
              </g>
            )}
            {companionVariant === 'fox' && (
              <g transform="translate(176, 94)">
                <circle cx="0" cy="0" r="15" fill="rgba(251,146,60,0.2)" />
                <polygon points="-10,-10 -3,-2 -11,2" fill="#EA580C" />
                <polygon points="10,-10 3,-2 11,2" fill="#EA580C" />
                <circle cx="0" cy="2" r="9" fill="#FB923C" />
                <circle cx="-3" cy="1" r="1.4" fill="#0F172A" />
                <circle cx="3" cy="1" r="1.4" fill="#0F172A" />
              </g>
            )}
            {companionVariant === 'raven' && (
              <g transform="translate(176, 90)">
                <circle cx="0" cy="0" r="16" fill="rgba(245,158,11,0.24)" />
                <path d="M-12,4 Q0,-12 12,4 Q5,10 -12,4 Z" fill="#1E1B4B" stroke="#A78BFA" strokeWidth="1" />
                <circle cx="5" cy="-3" r="4.5" fill="#312E81" />
                <polygon points="9,-3 15,-1 9,1" fill="#FBBF24" />
                <circle cx="6" cy="-4" r="1.3" fill="#38BDF8" />
              </g>
            )}
            {companionVariant === 'dragon' && (
              <g transform="translate(175, 90)">
                <circle cx="0" cy="0" r="16" fill="rgba(16,185,129,0.24)" />
                <path d="M-13,-6 L-4,0 L-11,9 Z" fill="#10B981" />
                <path d="M13,-6 L4,0 L11,9 Z" fill="#10B981" />
                <circle cx="0" cy="1" r="8.5" fill="#059669" />
                <circle cx="-3" cy="-1" r="1.5" fill="#FDE047" />
                <circle cx="3" cy="-1" r="1.5" fill="#FDE047" />
              </g>
            )}
            {companionVariant === 'phoenix' && (
              <g transform="translate(175, 90)">
                <circle cx="0" cy="0" r="17" fill="rgba(251,191,36,0.28)" />
                <path d="M-14,3 Q0,-14 14,3 Q5,12 -14,3 Z" fill="#F97316" />
                <circle cx="4" cy="-3" r="4.5" fill="#FBBF24" />
                <polygon points="8,-3 15,-1 8,1" fill="#FEF3C7" />
                <circle cx="5" cy="-4" r="1.3" fill="#0F172A" />
              </g>
            )}
          </g>
        )}
      </svg>

      {/* Bottom optional badge */}
      {(evolutionRank || academicLevel) && size !== 'sm' && (
        <div className="absolute bottom-2 inset-x-2 flex items-center justify-between gap-1 px-2.5 py-1 rounded-xl bg-slate-950/80 border border-white/10 backdrop-blur-xs text-[10px] font-bold text-white">
          {evolutionRank && (
            <span className="truncate" style={{ color: evolutionRank.badgeColor }}>
              {evolutionRank.title}
            </span>
          )}
          {typeof academicLevel === 'number' && (
            <span className="text-sky-300 shrink-0 tabular-nums">Sv.{academicLevel}</span>
          )}
        </div>
      )}
    </div>
  );
};
