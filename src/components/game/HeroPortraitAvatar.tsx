import React from 'react';
import { Shield } from 'lucide-react';
import type { CharacterAppearanceConfig, LeaderboardVisibilityMode } from '../../types';
import { normalizeCharacterAppearance } from '../../config/fantasyAcademyCatalog';
import { AcademyCharacterCanvas, FRAME_GLOW } from './AcademyCharacterCanvas';

interface HeroPortraitAvatarProps {
  heroAvatar?: Partial<CharacterAppearanceConfig> | null;
  heroName?: string;
  privacyMode?: LeaderboardVisibilityMode;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  level?: number;
  className?: string;
}

const PORTRAIT_SIZE_CLASSES: Record<NonNullable<HeroPortraitAvatarProps['size']>, string> = {
  xs: 'w-8 h-8 rounded-xl',
  sm: 'w-10 h-10 rounded-xl',
  md: 'w-12 h-12 rounded-2xl',
  lg: 'w-16 h-16 rounded-2xl',
};

/**
 * Sıralama ve lig ekranları için hafif 2D SVG kahraman portresi.
 * WebGL canvas açmaz; hiçbir durumda gerçek kullanıcı fotoğrafı (avatar_url) veya PII göstermez.
 */
export const HeroPortraitAvatar: React.FC<HeroPortraitAvatarProps> = ({
  heroAvatar,
  heroName = 'Akademi Kahramanı',
  privacyMode = 'hero_and_name',
  size = 'sm',
  level,
  className = '',
}) => {
  const sizeCls = PORTRAIT_SIZE_CLASSES[size];
  const uid = React.useId().replace(/:/g, '');
  const anonGradId = `anon-hood-${uid}`;

  if (privacyMode === 'anonymous') {
    return (
      <div
        className={`relative shrink-0 inline-flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-indigo-950 border-2 border-slate-600/80 shadow-sm overflow-hidden select-none ${sizeCls} ${className}`}
        title="Gizli Kahraman"
        aria-label="Gizli Kahraman Portresi"
      >
        <svg viewBox="0 0 48 48" className="w-4/5 h-4/5" aria-hidden="true">
          <defs>
            <linearGradient id={anonGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
          </defs>
          <path
            d="M24 6 C14 6 9 14 9 26 L13 40 L35 40 L39 26 C39 14 34 6 24 6 Z"
            fill={`url(#${anonGradId})`}
            stroke="#94A3B8"
            strokeWidth="1.6"
          />
          <path d="M16 22 Q24 27 32 22 L30 31 Q24 34 18 31 Z" fill="#020617" />
          <circle cx="20" cy="24" r="1.7" fill="#38BDF8" />
          <circle cx="28" cy="24" r="1.7" fill="#38BDF8" />
        </svg>
        {typeof level === 'number' && level > 0 && size !== 'xs' && (
          <span className="absolute -bottom-0.5 -right-0.5 px-1 py-0 rounded bg-slate-950/90 border border-slate-500/70 text-[9px] font-black text-slate-200 tabular-nums leading-tight">
            {level}
          </span>
        )}
      </div>
    );
  }

  const hasHeroConfig = Boolean(heroAvatar && Object.keys(heroAvatar).length > 0);
  if (!hasHeroConfig) {
    return (
      <div
        className={`relative shrink-0 inline-flex items-center justify-center bg-gradient-to-br from-teal-900 via-slate-900 to-amber-950/80 border-2 border-amber-400/60 shadow-sm overflow-hidden select-none ${sizeCls} ${className}`}
        title={heroName}
        aria-label={`${heroName} Kahraman Portresi`}
      >
        <Shield className="w-1/2 h-1/2 text-amber-300" />
        {typeof level === 'number' && level > 0 && size !== 'xs' && (
          <span className="absolute -bottom-0.5 -right-0.5 px-1 py-0 rounded bg-slate-950/95 border border-amber-400/70 text-[9px] font-black text-amber-300 tabular-nums leading-tight">
            {level}
          </span>
        )}
      </div>
    );
  }

  const normalized = normalizeCharacterAppearance(heroAvatar);
  const frameMeta = FRAME_GLOW[normalized.frameId] || FRAME_GLOW['frame-obsidian'];

  return (
    <div
      className={`relative shrink-0 inline-flex items-center justify-center overflow-hidden select-none ${sizeCls} ${className}`}
      style={{
        border: `2px solid ${frameMeta.border}`,
        boxShadow: `0 0 12px ${frameMeta.glow}`,
        background: `radial-gradient(circle at 50% 25%, ${frameMeta.bgGrad[1]} 0%, ${frameMeta.bgGrad[0]} 80%)`,
      }}
      title={heroName}
      aria-label={`${heroName} Kahraman Portresi`}
    >
      <AcademyCharacterCanvas
        appearance={normalized}
        size="sm"
        showFrame={false}
        portraitMode
        animationIntensity="off"
        className="!w-full !h-full !rounded-none"
      />
      {typeof level === 'number' && level > 0 && size !== 'xs' && (
        <span className="absolute bottom-0 right-0 px-1 rounded-tl-md bg-slate-950/90 border-t border-l border-amber-400/60 text-[9px] font-black text-amber-300 tabular-nums leading-tight">
          {level}
        </span>
      )}
    </div>
  );
};
