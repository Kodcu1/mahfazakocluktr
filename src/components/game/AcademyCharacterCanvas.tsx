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
  const accColor = accItem?.accentColor || '#FBBF24';
  const shoeColor = shoesItem?.accentColor || '#475569';

  const isGirl = appearance.genderAppearance === 'kiz';
  const hairVariant = hairItem?.visualVariant || (isGirl ? 'girl-waves' : 'boy-academy');
  const faceVariant = faceItem?.visualVariant || 'serene';
  const capeVariant = capeItem?.visualVariant || 'none';
  const armorVariant = armorItem?.visualVariant || 'none';
  const accVariant = accItem?.visualVariant || 'none';
  const companionVariant = companionItem?.visualVariant || 'none';

  const animated = animationIntensity !== 'off' && animationIntensity !== 'reduced';
  const gradId = `mhfz-bg-${uid}-${appearance.frameId}`;
  const auraId = `mhfz-aura-${uid}-${appearance.frameId}`;
  const blushId = `mhfz-blush-${uid}`;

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
  const isPrincessDress =
    isGirl &&
    (outfitVariant === 'princess-pastel-gown' ||
      outfitVariant === 'starlight-academy-dress' ||
      outfitVariant === 'frost-blossom-tunic' ||
      outfitVariant === 'sapphire-scholar' ||
      outfitVariant === 'amethyst-enchanter' ||
      outfitVariant === 'aurora-sovereign');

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
        viewBox={portraitMode ? '24 14 172 172' : '0 0 220 280'}
        className="w-full h-full"
        role="img"
        aria-label={`${isGirl ? 'Kız' : 'Erkek'} akademi karakteri`}
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor={frameMeta.border} stopOpacity="0.24" />
            <stop offset="100%" stopColor="#090D18" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={auraId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={outfitPrimary} stopOpacity="0.38" />
            <stop offset="100%" stopColor={outfitPrimary} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={blushId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={isGirl ? '#FB7185' : '#F48470'} stopOpacity={isGirl ? '0.26' : '0.14'} />
            <stop offset="100%" stopColor={isGirl ? '#FB7185' : '#F48470'} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ambient backdrop */}
        <rect x="0" y="0" width="220" height="280" fill={`url(#${gradId})`} />
        <ellipse cx="110" cy="242" rx="64" ry="13" fill="rgba(0,0,0,0.45)" />
        <ellipse cx="110" cy="145" rx="74" ry="86" fill={`url(#${auraId})`} />

        {/* Soft sparkle ambiance */}
        <circle cx="34" cy="46" r="1.7" fill="#E2E8F0" opacity="0.6" />
        <circle cx="182" cy="54" r="2" fill={frameMeta.border} opacity="0.75" />
        <circle cx="48" cy="118" r="1.4" fill="#FDE68A" opacity="0.55" />
        <circle cx="176" cy="138" r="1.5" fill="#93C5FD" opacity="0.55" />

        {/* CAPE (behind body) */}
        {capeVariant !== 'none' && (
          <g>
            {capeVariant === 'short-mantle' || capeVariant === 'petal-mantle' ? (
              <path
                d="M64 112 L44 176 Q110 188 176 176 L156 112 Z"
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
                  d="M66 112 L32 228 Q110 250 188 228 L154 112 Z"
                  fill={capeColor}
                  opacity={capeVariant === 'starlight-veil' ? '0.78' : '0.94'}
                />
                <path
                  d="M72 114 L50 222 Q110 240 170 222 L148 114 Z"
                  fill="#0B1120"
                  opacity="0.2"
                />
              </>
            )}
            {(capeVariant === 'royal' ||
              capeVariant === 'silk-ribbon-cape' ||
              capeVariant === 'ember-wings' ||
              capeVariant === 'celestial-wings') && (
              <path
                d="M42 222 Q110 244 178 222"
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

        {/* BACK HAIR LAYER (for long hair / buns / hood) */}
        {hairVariant.includes('hood') && (
          <path
            d="M60 76 Q60 26 110 26 Q160 26 160 76 L154 116 L66 116 Z"
            fill={hairItem?.accentColor || '#1E293B'}
            stroke="#64748B"
            strokeWidth="1.5"
          />
        )}
        {hairVariant === 'ponytail' && (
          <g fill={appearance.hairColor}>
            <path d="M120 34 Q166 28 164 88 Q162 126 146 142 Q144 98 128 60 Z" />
            <circle cx="132" cy="40" r="6" fill={hairItem?.accentColor || '#EF4444'} />
          </g>
        )}
        {hairVariant === 'shoulder-bob' && (
          <path
            d="M66 64 Q60 110 74 128 L146 128 Q160 110 154 64 Z"
            fill={appearance.hairColor}
          />
        )}
        {isCurlyCrownHair && (
          <g fill={appearance.hairColor}>
            {hairVariant === 'afro-curls' ? (
              <>
                <circle cx="110" cy="44" r="36" />
                <circle cx="76" cy="58" r="22" />
                <circle cx="144" cy="58" r="22" />
                <circle cx="72" cy="80" r="18" />
                <circle cx="148" cy="80" r="18" />
              </>
            ) : (
              <>
                <circle cx="84" cy="42" r="14" />
                <circle cx="110" cy="36" r="15" />
                <circle cx="136" cy="42" r="14" />
                <circle cx="71" cy="58" r="12" />
                <circle cx="149" cy="58" r="12" />
              </>
            )}
          </g>
        )}
        {isGirlLongHair && (
          <g>
            <path
              d={
                hairVariant === 'long-flowing'
                  ? 'M60 74 Q48 134 58 176 Q84 186 110 186 Q136 186 162 176 Q172 134 160 74 Z'
                  : 'M62 76 Q50 128 62 158 Q84 170 110 170 Q136 170 158 158 Q170 128 158 76 Z'
              }
              fill={appearance.hairColor}
            />
            {(hairVariant === 'voluminous-curls' || hairVariant === 'long-curly') && (
              <g fill={appearance.hairColor}>
                <circle cx="62" cy="108" r="11" />
                <circle cx="58" cy="130" r="11.5" />
                <circle cx="64" cy="150" r="10.5" />
                <circle cx="158" cy="108" r="11" />
                <circle cx="162" cy="130" r="11.5" />
                <circle cx="156" cy="150" r="10.5" />
              </g>
            )}
            {(hairVariant === 'girl-princess-curls' || hairVariant === 'girl-fairy-waves') && (
              <>
                <path d="M62 96 Q50 128 66 154" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="3.5" fill="none" strokeLinecap="round" />
                <path d="M158 96 Q170 128 154 154" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              </>
            )}
            {hairVariant === 'girl-ribbon' && (
              <path d="M98 112 L122 112 L118 122 L102 122 Z" fill={hairItem?.accentColor || '#F43F5E'} />
            )}
          </g>
        )}
        {hairVariant === 'girl-braid' && (
          <g fill={appearance.hairColor}>
            <circle cx="144" cy="112" r="10.5" />
            <circle cx="148" cy="128" r="9.5" />
            <circle cx="150" cy="143" r="8.5" />
            <circle cx="149" cy="156" r="6.5" />
            <rect x="144" y="158" width="10" height="4" rx="2" fill={hairItem?.accentColor || '#FBBF24'} />
          </g>
        )}
        {isGirlBunHair && (
          <g fill={appearance.hairColor}>
            <circle cx="71" cy="47" r="14.5" />
            <circle cx="149" cy="47" r="14.5" />
            <circle
              cx="71"
              cy="47"
              r="14.5"
              fill="none"
              stroke={hairItem?.accentColor || '#FBBF24'}
              strokeWidth="2"
              opacity="0.82"
            />
            <circle
              cx="149"
              cy="47"
              r="14.5"
              fill="none"
              stroke={hairItem?.accentColor || '#FBBF24'}
              strokeWidth="2"
              opacity="0.82"
            />
          </g>
        )}

        {/* LEGS & SHOES */}
        <g>
          <rect x="86" y="188" width="17" height="42" rx="6" fill={isPrincessDress ? appearance.skinTone : '#1E293B'} />
          <rect x="117" y="188" width="17" height="42" rx="6" fill={isPrincessDress ? appearance.skinTone : '#1E293B'} />
          <path d="M82 220 L105 220 L105 239 Q92 243 79 239 Z" fill={shoeColor} />
          <path d="M115 220 L138 220 L141 239 Q128 243 115 239 Z" fill={shoeColor} />
          <rect x="83" y="220" width="21" height="4" rx="1.5" fill="#F8FAFC" opacity="0.45" />
          <rect x="116" y="220" width="21" height="4" rx="1.5" fill="#F8FAFC" opacity="0.45" />
          {(shoesItem?.visualVariant === 'pearl-slippers' || shoesItem?.visualVariant === 'sunfire') && (
            <>
              <circle cx="93" cy="227" r="2.5" fill="#FFF1F2" />
              <circle cx="127" cy="227" r="2.5" fill="#FFF1F2" />
            </>
          )}
        </g>

        {/* ARMS & HANDS */}
        <g>
          <path
            d="M72 118 Q54 144 58 172"
            stroke={isPrincessDress ? appearance.skinTone : outfitSecondary}
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M148 118 Q166 144 162 172"
            stroke={isPrincessDress ? appearance.skinTone : outfitSecondary}
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          {isPrincessDress && (
            <>
              <circle cx="71" cy="118" r="10.5" fill={outfitSecondary} />
              <circle cx="149" cy="118" r="10.5" fill={outfitSecondary} />
            </>
          )}
          <circle cx="58" cy="175" r="7.5" fill={appearance.skinTone} />
          <circle cx="162" cy="175" r="7.5" fill={appearance.skinTone} />
          {accVariant === 'runic-bracers' && (
            <>
              <rect x="52" y="156" width="12" height="10" rx="3" fill={accColor} stroke="#FDE68A" strokeWidth="1" />
              <rect x="156" y="156" width="12" height="10" rx="3" fill={accColor} stroke="#FDE68A" strokeWidth="1" />
            </>
          )}
        </g>

        {/* TORSO / PRINCESS DRESS OR TUNIC */}
        <g>
          {isPrincessDress ? (
            <>
              {/* Flared Princess Skirt + Tulle Overlay */}
              <path
                d="M84 114 L136 114 L130 156 L162 206 Q110 222 58 206 L90 156 Z"
                fill={outfitPrimary}
              />
              <path
                d="M90 156 L130 156 L154 202 Q110 214 66 202 Z"
                fill={outfitSecondary}
                opacity="0.48"
              />
              <path
                d="M60 205 Q110 221 160 205"
                fill="none"
                stroke="#FFF1F2"
                strokeWidth="3"
                strokeDasharray="5 3"
              />
              {/* Satin Ribbon Bow Waist */}
              <path d="M88 152 L132 152 L134 159 L86 159 Z" fill={outfitSecondary} />
              <polygon points="100,152 110,156 100,160" fill="#FDE68A" />
              <polygon points="120,152 110,156 120,160" fill="#FDE68A" />
              <circle cx="110" cy="156" r="3.5" fill="#FFF1F2" />
            </>
          ) : isGirl ? (
            <>
              <path d="M76 112 L144 112 L156 196 Q110 206 64 196 Z" fill={outfitPrimary} />
              <path d="M96 112 L110 152 L124 112 Z" fill="#F8FAFC" opacity="0.9" />
              <path d="M77 156 L143 156 L144 164 L76 164 Z" fill={outfitSecondary} />
              <rect x="104" y="155" width="12" height="10" rx="2.5" fill="#FBBF24" />
            </>
          ) : (
            <>
              <path d="M72 112 L148 112 L143 196 Q110 202 77 196 Z" fill={outfitPrimary} />
              <path d="M96 112 L110 154 L124 112 Z" fill="#F8FAFC" opacity="0.9" />
              <path d="M77 156 L143 156 L144 164 L76 164 Z" fill={outfitSecondary} />
              <rect x="104" y="155" width="12" height="10" rx="2.5" fill="#FBBF24" />
            </>
          )}
          {outfitItem?.materialFinish === 'runic' ||
          outfitItem?.materialFinish === 'celestial' ||
          outfitItem?.materialFinish === 'crystal' ? (
            <polygon points="110,124 116,133 110,142 104,133" fill="#FDE68A" />
          ) : (
            <circle cx="110" cy="133" r="4" fill="#FBBF24" opacity="0.85" />
          )}
        </g>

        {/* SHOULDER ARMOR / PAULDRONS */}
        {armorVariant !== 'none' && (
          <g>
            <path
              d="M57 120 Q68 100 88 110 L82 126 Q64 128 57 120 Z"
              fill={armorColor}
              stroke="#F8FAFC"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <path
              d="M163 120 Q152 100 132 110 L138 126 Q156 128 163 120 Z"
              fill={armorColor}
              stroke="#F8FAFC"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            {armorItem?.materialFinish && armorItem.materialFinish !== 'matte' && (
              <>
                <circle cx="72" cy="115" r="3.2" fill={armorItem.secondaryColor || '#FEF3C7'} />
                <circle cx="148" cy="115" r="3.2" fill={armorItem.secondaryColor || '#FEF3C7'} />
              </>
            )}
          </g>
        )}

        {/* NECK & HEAD */}
        <rect x="101" y="96" width="18" height="20" rx="6" fill={appearance.skinTone} />
        <ellipse cx="73" cy="79" rx="5.2" ry="7" fill={appearance.skinTone} />
        <ellipse cx="147" cy="79" rx="5.2" ry="7" fill={appearance.skinTone} />
        <path
          d={
            appearance.faceShape === 'zarif' || isGirl
              ? 'M76 67 Q76 38 110 38 Q144 38 144 67 Q141 101 110 105 Q79 101 76 67 Z'
              : appearance.faceShape === 'keskin'
              ? 'M73 67 Q73 40 110 40 Q147 40 147 67 Q143 96 110 106 Q77 96 73 67 Z'
              : appearance.faceShape === 'bilge'
              ? 'M74 68 Q74 38 110 38 Q146 38 146 68 Q145 103 110 106 Q75 103 74 68 Z'
              : 'M74 68 Q74 40 110 40 Q146 40 146 68 Q146 102 110 105 Q74 102 74 68 Z'
          }
          fill={appearance.skinTone}
        />

        {/* STYLIZED ANIME CHEEK BLUSH & DELICATE NOSE */}
        <ellipse cx="86" cy="84" rx="7.5" ry="4" fill={`url(#${blushId})`} />
        <ellipse cx="134" cy="84" rx="7.5" ry="4" fill={`url(#${blushId})`} />
        <path d="M109 82 Q110 85 111.5 84" stroke="#C28168" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.58" />

        {/* STYLIZED ANIME EYES, CLEAN LASHES & NATURAL LIPS */}
        <g>
          {/* Sclera */}
          <ellipse cx="93" cy="76" rx={isGirl ? 7.4 : 6.4} ry={isGirl ? 7.8 : 6.0} fill="#FFFFFF" />
          <ellipse cx="127" cy="76" rx={isGirl ? 7.4 : 6.4} ry={isGirl ? 7.8 : 6.0} fill="#FFFFFF" />
          {/* Iris */}
          <circle cx="94" cy="76.5" r={isGirl ? 5.1 : 4.3} fill={appearance.eyeColor} />
          <circle cx="126" cy="76.5" r={isGirl ? 5.1 : 4.3} fill={appearance.eyeColor} />
          {/* Limbal highlight ring + pupil */}
          <circle cx="94" cy="76.5" r={isGirl ? 5.1 : 4.3} fill="none" stroke="#0F172A" strokeOpacity="0.34" strokeWidth="1.2" />
          <circle cx="126" cy="76.5" r={isGirl ? 5.1 : 4.3} fill="none" stroke="#0F172A" strokeOpacity="0.34" strokeWidth="1.2" />
          <circle cx="94" cy="76.6" r={isGirl ? 2.4 : 2.1} fill="#0F172A" />
          <circle cx="126" cy="76.6" r={isGirl ? 2.4 : 2.1} fill="#0F172A" />
          {/* Lower iris glow crescent */}
          <path d="M90 79 Q94 81.5 98 79" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.2" fill="none" />
          <path d="M122 79 Q126 81.5 130 79" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.2" fill="none" />
          {/* Dual crisp specular catchlights */}
          <circle cx="96.2" cy="74.2" r={isGirl ? 1.8 : 1.4} fill="#FFFFFF" />
          <circle cx="128.2" cy="74.2" r={isGirl ? 1.8 : 1.4} fill="#FFFFFF" />
          <circle cx="92" cy="78.8" r="0.95" fill="#FFFFFF" opacity="0.85" />
          <circle cx="124" cy="78.8" r="0.95" fill="#FFFFFF" opacity="0.85" />

          {/* Clean anime upper lash line */}
          {isGirl ? (
            <>
              <path d="M84 73 Q93 67.5 101 73" stroke="#0F172A" strokeWidth="2.1" strokeLinecap="round" fill="none" />
              <path d="M119 73 Q127 67.5 136 73" stroke="#0F172A" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <>
              <path d="M86 73 Q93 70 100 73" stroke="#0F172A" strokeWidth="1.6" strokeLinecap="round" fill="none" />
              <path d="M120 73 Q127 70 134 73" stroke="#0F172A" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            </>
          )}

          {/* Sculpted Eyebrows */}
          {faceVariant === 'strategist' || faceVariant === 'fierce' ? (
            <>
              <path d="M85 65.5 L101 68.5" stroke={appearance.hairColor} strokeWidth="2.2" strokeLinecap="round" />
              <path d="M135 65.5 L119 68.5" stroke={appearance.hairColor} strokeWidth="2.2" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M85 66.5 Q93 63 101 66.5" stroke={appearance.hairColor} strokeWidth={isGirl ? 1.8 : 2.3} strokeLinecap="round" fill="none" />
              <path d="M119 66.5 Q127 63 135 66.5" stroke={appearance.hairColor} strokeWidth={isGirl ? 1.8 : 2.3} strokeLinecap="round" fill="none" />
            </>
          )}

          {/* Face cosmetics (freckles, rune, frost/celestial glint) */}
          {faceVariant === 'freckles' && (
            <g fill="#B45309" opacity="0.6">
              <circle cx="84" cy="83" r="0.9" />
              <circle cx="88" cy="85" r="0.9" />
              <circle cx="132" cy="85" r="0.9" />
              <circle cx="136" cy="83" r="0.9" />
            </g>
          )}
          {(faceVariant === 'arcane-rune' || faceVariant === 'fierce') && (
            <path d="M82 82 L88 86" stroke={faceItem?.accentColor || '#38BDF8'} strokeWidth="2" strokeLinecap="round" />
          )}
          {(faceVariant === 'frost-glint' || faceVariant === 'celestial-glint') && (
            <polygon points="110,56 112.5,60 110,64 107.5,60" fill={faceItem?.accentColor || '#38BDF8'} />
          )}

          {/* Balanced natural anime-inspired mouth */}
          {isGirl ? (
            <path
              d={
                faceVariant === 'smile'
                  ? 'M102 90.5 Q110 96 118 90.5'
                  : 'M104 91.5 Q110 94.2 116 91.5'
              }
              stroke="#C96A79"
              strokeWidth="2.1"
              strokeLinecap="round"
              fill="none"
            />
          ) : faceVariant === 'smile' ? (
            <path d="M101 90 Q110 97 119 90" stroke="#883939" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          ) : (
            <path d="M103 91.5 Q110 94.5 117 91.5" stroke="#883939" strokeWidth="2" strokeLinecap="round" fill="none" />
          )}
        </g>

        {/* FRONT HAIR LAYER + ANIME SILK SHINE ARCS */}
        <g>
          {(isGirlLongHair || hairVariant === 'girl-braid') && (
            <>
              <path
                d={
                  hairVariant === 'straight-sleek'
                    ? 'M70 72 Q72 32 110 32 Q148 32 150 72 L138 56 L82 56 Z'
                    : 'M70 74 Q72 32 110 32 Q148 32 150 74 Q142 54 128 55 Q116 64 110 51 Q102 64 90 55 Q78 55 70 74 Z'
                }
                fill={appearance.hairColor}
              />
              <path d="M68 74 Q64 96 74 112" stroke={appearance.hairColor} strokeWidth="6" strokeLinecap="round" fill="none" />
              <path d="M152 74 Q156 96 146 112" stroke={appearance.hairColor} strokeWidth="6" strokeLinecap="round" fill="none" />
              <path d="M84 46 Q110 38 136 46" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" fill="none" />
            </>
          )}
          {(hairVariant === 'shoulder-bob' || hairVariant === 'ponytail') && (
            <>
              <path
                d="M71 70 Q73 33 110 33 Q147 33 149 70 Q134 51 110 57 Q86 51 71 70 Z"
                fill={appearance.hairColor}
              />
              <path d="M86 45 Q110 38 134 45" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="2.8" strokeLinecap="round" fill="none" />
            </>
          )}
          {isGirlBunHair && (
            <>
              <path
                d="M71 70 Q73 33 110 33 Q147 33 149 70 Q134 51 110 57 Q86 51 71 70 Z"
                fill={appearance.hairColor}
              />
              <path d="M86 45 Q110 38 134 45" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="2.8" strokeLinecap="round" fill="none" />
            </>
          )}
          {isCurlyCrownHair && (
            <g fill={appearance.hairColor}>
              <circle cx="88" cy="48" r="9" />
              <circle cx="104" cy="44" r="9.5" />
              <circle cx="120" cy="45" r="9" />
              <circle cx="134" cy="49" r="8.5" />
            </g>
          )}
          {(hairVariant === 'boy-academy' || hairVariant === 'boy-fade' || hairVariant === 'boy-band') && (
            <>
              <path
                d="M72 69 Q71 33 110 32 Q149 33 148 69 Q138 51 124 56 Q112 48 100 58 Q84 49 72 69 Z"
                fill={appearance.hairColor}
              />
              {hairVariant === 'boy-band' && (
                <rect x="74" y="51" width="72" height="5.5" rx="2.5" fill={hairItem?.accentColor || '#10B981'} />
              )}
            </>
          )}
          {(hairVariant === 'boy-spiky' ||
            hairVariant === 'boy-mane' ||
            hairVariant === 'messy-academy' ||
            hairVariant === 'modern-layered') && (
            <path
              d="M70 69 L68 48 L86 38 L94 25 L110 35 L127 24 L134 39 L152 47 L149 69 Q135 53 110 57 Q85 53 70 69 Z"
              fill={appearance.hairColor}
            />
          )}
          {(hairVariant === 'boy-noble' ||
            hairVariant === 'boy-crown' ||
            hairVariant === 'boy-starlight' ||
            hairVariant.includes('hood')) && (
            <path
              d="M71 71 Q70 32 111 31 Q150 32 149 71 Q136 47 118 62 L110 47 L94 64 Q81 51 71 71 Z"
              fill={appearance.hairColor}
            />
          )}
          {(hairVariant === 'boy-crown' || hairVariant === 'boy-starlight' || hairVariant === 'girl-frost') && (
            <ellipse cx="110" cy="30" rx="20" ry="4" fill="none" stroke={hairItem?.accentColor || '#FDE047'} strokeWidth="2.5" />
          )}
        </g>

        {/* ACCESSORIES */}
        {(accVariant === 'glasses' || accVariant === 'half-glasses') && (
          <g fill="none" stroke={accColor} strokeWidth="2.1">
            <circle cx="93" cy="76" r="10" fill="rgba(255,255,255,0.12)" />
            <circle cx="127" cy="76" r="10" fill="rgba(255,255,255,0.12)" />
            <line x1="103" y1="76" x2="117" y2="76" />
          </g>
        )}
        {accVariant === 'monocle' && (
          <g fill="none" stroke={accColor} strokeWidth="2.1">
            <circle cx="127" cy="76" r="10" fill="rgba(255,255,255,0.14)" />
            <path d="M136 80 Q143 96 139 112" strokeWidth="1.2" />
          </g>
        )}
        {(accVariant === 'tiara' ||
          accVariant === 'pearl-tiara' ||
          accVariant === 'crescent-diadem' ||
          accVariant === 'royal-crown' ||
          accVariant === 'laurel-wreath') && (
          <g>
            <path
              d="M84 46 L96 34 L110 42 L124 34 L136 46 Q110 50 84 46 Z"
              fill={accColor}
              stroke="#D97706"
              strokeWidth="1.2"
            />
            {accVariant === 'pearl-tiara' ? (
              <circle cx="110" cy="37" r="4" fill="#FFF1F2" stroke="#FDE68A" strokeWidth="1" />
            ) : (
              <polygon points="110,31 115,39 110,45 105,39" fill="#38BDF8" />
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
            <circle cx="72" cy="83" r="3" />
            <circle cx="148" cy="83" r="3" />
          </g>
        )}
        {accVariant === 'celestial-halo' && (
          <ellipse cx="110" cy="24" rx="24" ry="5" fill="none" stroke={accColor} strokeWidth="3" />
        )}
        {(accVariant === 'medallion' ||
          accVariant === 'sapphire-pendant' ||
          accVariant === 'raven-amulet' ||
          accVariant === 'compass-pin') && (
          <g>
            <path d="M98 112 L110 126 L122 112" fill="none" stroke={accColor} strokeWidth="2" />
            <circle cx="110" cy="127" r="5.5" fill={accColor} stroke="#FEF3C7" strokeWidth="1.4" />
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

        {/* FLOATING COMPANION */}
        {companionVariant !== 'none' && (
          <g className={animated ? 'animate-bounce' : ''} style={{ animationDuration: '3.2s' }}>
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
