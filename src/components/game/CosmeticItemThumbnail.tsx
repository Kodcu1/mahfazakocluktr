import React from 'react';
import type { CharacterCatalogItem } from '../../types';

interface CosmeticItemThumbnailProps {
  item: Pick<
    CharacterCatalogItem,
    'id' | 'slot' | 'name' | 'accentColor' | 'secondaryColor' | 'rarity' | 'visualVariant' | 'materialFinish'
  >;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const RARITY_FRAME_STYLE: Record<string, { border: string; glow: string }> = {
  yaygin: { border: 'border-slate-300/70 student-dark:border-slate-600/70', glow: '' },
  nadir: { border: 'border-sky-400/70 student-dark:border-sky-500/60', glow: '0 0 14px rgba(56,189,248,0.18)' },
  epik: { border: 'border-violet-400/75 student-dark:border-violet-500/65', glow: '0 0 16px rgba(167,139,250,0.22)' },
  efsanevi: { border: 'border-amber-400/80 student-dark:border-amber-400/70', glow: '0 0 18px rgba(245,158,11,0.26)' },
  mitik: { border: 'border-rose-400/80 student-dark:border-rose-400/70', glow: '0 0 20px rgba(244,63,94,0.28)' },
  sezon_ozel: { border: 'border-teal-400/80 student-dark:border-teal-400/70', glow: '0 0 20px rgba(20,184,166,0.28)' },
};

export const CosmeticItemThumbnail: React.FC<CosmeticItemThumbnailProps> = ({
  item,
  size = 'md',
  className = '',
}) => {
  const c1 = item.accentColor || '#0EA5E9';
  const c2 = item.secondaryColor || '#FDE68A';
  const v = item.visualVariant || '';
  const dim =
    size === 'sm'
      ? 'w-11 h-11 rounded-xl'
      : size === 'lg'
      ? 'w-16 h-16 rounded-2xl'
      : size === 'xl'
      ? 'w-20 h-20 rounded-2xl'
      : 'w-14 h-14 rounded-xl';
  const rarityMeta = RARITY_FRAME_STYLE[item.rarity] || RARITY_FRAME_STYLE.yaygin;

  const isDressOutfit =
    v.includes('gown') ||
    v.includes('dress') ||
    v.includes('robe') ||
    v.includes('valkyrie') ||
    v.includes('archmage') ||
    v.includes('sovereign') ||
    v.includes('enchanter');

  const isCrownOrTiara =
    v.includes('tiara') || v.includes('crown') || v.includes('diadem') || v.includes('wreath');

  return (
    <div
      className={`relative shrink-0 overflow-hidden border flex items-center justify-center ${rarityMeta.border} ${dim} ${className}`}
      style={{
        background: `radial-gradient(circle at 28% 22%, ${c2}38 0%, ${c1}2A 48%, #0F172A 100%)`,
        boxShadow: rarityMeta.glow || undefined,
      }}
      aria-hidden="true"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, transparent 45%, rgba(0,0,0,0.25) 100%)',
        }}
      />

      <svg viewBox="0 0 64 64" className="relative z-10 w-[86%] h-[86%]" fill="none">
        {item.slot === 'outfit' && isDressOutfit && (
          <>
            {/* Princess / Academy Gown with flared tulle skirt & waist ribbon */}
            <path
              d="M23 11L27 14L32 10L37 14L41 11L46 18L42 22L39 19L37 28L49 52C42 55 22 55 15 52L27 28L25 19L22 22L18 18L23 11Z"
              fill={c1}
              stroke={c2}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Sweetheart bodice detail */}
            <path d="M26 16C29 19 35 19 38 16" stroke={c2} strokeWidth="1.8" strokeLinecap="round" />
            {/* Waist satin sash & bow */}
            <rect x="26" y="26.5" width="12" height="3.2" rx="1.6" fill={c2} />
            <circle cx="32" cy="28" r="2.2" fill="#FFFFFF" fillOpacity="0.9" />
            {/* Soft tulle vertical pleats */}
            <path d="M29 31L23 52" stroke={c2} strokeWidth="1.2" strokeOpacity="0.55" />
            <path d="M32 31V53" stroke={c2} strokeWidth="1.2" strokeOpacity="0.65" />
            <path d="M35 31L41 52" stroke={c2} strokeWidth="1.2" strokeOpacity="0.55" />
            <path d="M18 49C25 52 39 52 46 49" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.45" />
          </>
        )}

        {item.slot === 'outfit' && !isDressOutfit && (
          <>
            {/* Heroic Tunic / Champion Coat */}
            <path
              d="M20 12L26 9L32 14L38 9L44 12L52 22L45 27L42 23V51H22V23L19 27L12 22L20 12Z"
              fill={c1}
              stroke={c2}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M27 15L32 22L37 15" stroke={c2} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="22" y="34" width="20" height="4" rx="1.5" fill={c2} />
            <rect x="29.5" y="33.2" width="5" height="5.6" rx="1.2" fill="#0F172A" stroke={c2} strokeWidth="1.4" />
            <path d="M22 48H42" stroke={c2} strokeWidth="1.6" strokeOpacity="0.7" />
          </>
        )}

        {item.slot === 'hair' && (
          <>
            {v === 'afro-curls' || v === 'short-curly' ? (
              <>
                {v === 'afro-curls' ? (
                  <>
                    <circle cx="32" cy="28" r="18" fill={c1} stroke={c2} strokeWidth="1.5" />
                    <circle cx="19" cy="30" r="8.5" fill={c1} />
                    <circle cx="45" cy="30" r="8.5" fill={c1} />
                  </>
                ) : (
                  <>
                    <circle cx="24" cy="21" r="7" fill={c1} stroke={c2} strokeWidth="1.4" />
                    <circle cx="32" cy="18" r="7.5" fill={c1} stroke={c2} strokeWidth="1.4" />
                    <circle cx="40" cy="21" r="7" fill={c1} stroke={c2} strokeWidth="1.4" />
                    <circle cx="20" cy="30" r="5.5" fill={c1} />
                    <circle cx="44" cy="30" r="5.5" fill={c1} />
                  </>
                )}
                <circle cx="32" cy="35" r="10.5" fill="#FDE2CC" />
              </>
            ) : v === 'ponytail' ? (
              <>
                <path d="M36 19C47 17 51 28 48 44C44 41 42 33 38 26Z" fill={c1} stroke={c2} strokeWidth="1.5" />
                <circle cx="38" cy="22" r="2.8" fill={c2} />
                <circle cx="32" cy="34" r="10.5" fill="#FDE2CC" />
                <path d="M20 31C21 19 26 14 33 14C40 14 44 19 44 31C39 24 25 24 20 31Z" fill={c1} />
              </>
            ) : v.includes('bun') || v.includes('jade-pins') ? (
              <>
                <circle cx="19" cy="18" r="7.5" fill={c1} stroke={c2} strokeWidth="1.6" />
                <circle cx="45" cy="18" r="7.5" fill={c1} stroke={c2} strokeWidth="1.6" />
                <path d="M18 29C18 19 24 14 32 14C40 14 46 19 46 29V42H18V29Z" fill={c1} />
                <circle cx="32" cy="34" r="11" fill="#FDE2CC" />
                <path d="M20 28C24 22 40 22 44 28C39 24 25 24 20 28Z" fill={c1} stroke={c2} strokeWidth="1.4" />
                <circle cx="20" cy="22" r="2.2" fill={c2} />
                <circle cx="44" cy="22" r="2.2" fill={c2} />
              </>
            ) : v.startsWith('boy') || v === 'messy-academy' || v === 'modern-layered' ? (
              <>
                <circle cx="32" cy="36" r="11" fill="#FDE2CC" />
                <path
                  d="M19 34C19 20 25 13 33 13C40 13 46 19 45 33C42 25 38 22 31 23C27 24 23 27 19 34Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <path d="M26 17L32 11L37 16" fill={c1} stroke={c2} strokeWidth="1.4" strokeLinejoin="round" />
                <path d="M25 20C30 17 36 17 40 20" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.45" strokeLinecap="round" />
              </>
            ) : v === 'shoulder-bob' || v === 'straight-sleek' ? (
              <>
                <path
                  d={
                    v === 'shoulder-bob'
                      ? 'M18 32C18 18 23 12 32 12C41 12 46 18 46 32L45 43H19L18 32Z'
                      : 'M17 30C17 16 23 11 32 11C41 11 47 16 47 30L48 52H16L17 30Z'
                  }
                  fill={c1}
                  stroke={c2}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <circle cx="32" cy="32" r="10.5" fill="#FDE2CC" />
                <path d="M21 28L43 28C40 21 24 21 21 28Z" fill={c1} />
                <path d="M24 17C29 14 36 14 41 18" stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.5" strokeLinecap="round" />
              </>
            ) : (
              <>
                {/* Flowing Waves / Long Curls */}
                <path
                  d="M16 32C15 18 22 11 32 11C42 11 49 18 48 32L50 51C44 48 41 49 38 47H26C23 49 20 48 14 51L16 32Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <circle cx="32" cy="32" r="10.5" fill="#FDE2CC" />
                <path d="M21 29C25 20 39 20 43 29C39 24 25 24 21 29Z" fill={c1} />
                <path d="M24 17C29 14 36 14 41 18" stroke="#FFFFFF" strokeWidth="1.8" strokeOpacity="0.55" strokeLinecap="round" />
                <circle cx="23" cy="22" r="2.2" fill={c2} />
                <circle cx="41" cy="22" r="2.2" fill={c2} />
              </>
            )}
          </>
        )}

        {item.slot === 'face' && (
          <>
            <circle cx="32" cy="32" r="17" fill="#FDE2CC" stroke={c1} strokeWidth="2.2" />
            {/* Stylized Anime Eyes */}
            <ellipse cx="25.5" cy="29.5" rx="3" ry="3.6" fill="#0F172A" />
            <ellipse cx="38.5" cy="29.5" rx="3" ry="3.6" fill="#0F172A" />
            <circle cx="25.5" cy="30.2" r="1.9" fill={c1} />
            <circle cx="38.5" cy="30.2" r="1.9" fill={c1} />
            <circle cx="24.5" cy="28" r="1.1" fill="#FFFFFF" />
            <circle cx="37.5" cy="28" r="1.1" fill="#FFFFFF" />
            {/* Lashes */}
            <path d="M21.5 27.5C23.5 25.2 27.5 25.2 29 27" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M35 27C36.5 25.2 40.5 25.2 42.5 27.5" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
            {/* Soft Anime Blush */}
            <ellipse cx="22" cy="36" rx="3.2" ry="1.6" fill="#FB7185" fillOpacity="0.34" />
            <ellipse cx="42" cy="36" rx="3.2" ry="1.6" fill="#FB7185" fillOpacity="0.34" />
            {/* Natural Lips */}
            <path d="M27.5 40.5C29.5 43 34.5 43 36.5 40.5" stroke="#C96A79" strokeWidth="1.9" strokeLinecap="round" />
            {v.includes('rune') || v.includes('glint') ? (
              <path d="M32 18L34 21L32 24L30 21L32 18Z" fill={c2} />
            ) : null}
          </>
        )}

        {item.slot === 'cape' && (
          <>
            {v.includes('wings') ? (
              <>
                <path
                  d="M32 28C24 14 10 14 11 26C12 36 22 42 30 40C30 34 31 30 32 28Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="1.8"
                />
                <path
                  d="M32 28C40 14 54 14 53 26C52 36 42 42 34 40C34 34 33 30 32 28Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="1.8"
                />
                <circle cx="32" cy="29" r="4" fill={c2} />
              </>
            ) : (
              <>
                <path
                  d="M21 14H43L51 50C43 46 37 52 32 50C27 52 21 46 13 50L21 14Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M22 18C27 22 37 22 42 18" stroke={c2} strokeWidth="2" strokeLinecap="round" />
                <circle cx="22" cy="17" r="2.8" fill={c2} />
                <circle cx="42" cy="17" r="2.8" fill={c2} />
                <path d="M28 24L25 46" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.35" />
                <path d="M36 24L39 46" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.35" />
              </>
            )}
          </>
        )}

        {item.slot === 'armor' && (
          <>
            <path
              d="M14 26C14 17 22 13 32 13C42 13 50 17 50 26L45 45L32 52L19 45L14 26Z"
              fill={c1}
              stroke={c2}
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <path d="M12 22C15 16 21 14 25 16" stroke={c2} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M52 22C49 16 43 14 39 16" stroke={c2} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M32 20L38 30L32 41L26 30L32 20Z" fill={c2} />
            <path d="M32 24L35 30L32 36L29 30L32 24Z" fill="#FFFFFF" fillOpacity="0.55" />
          </>
        )}

        {item.slot === 'accessory' && (
          <>
            {v.includes('glasses') || v === 'monocle' ? (
              <>
                <circle cx="22" cy="33" r="8" stroke={c1} strokeWidth="2.6" fill={c2} fillOpacity="0.22" />
                {v !== 'monocle' && (
                  <>
                    <circle cx="42" cy="33" r="8" stroke={c1} strokeWidth="2.6" fill={c2} fillOpacity="0.22" />
                    <path d="M30 33H34" stroke={c1} strokeWidth="2.4" />
                  </>
                )}
                <path d="M18 29L21 27" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M38 29L41 27" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
              </>
            ) : v.includes('halo') || v.includes('runes') ? (
              <>
                <ellipse cx="32" cy="30" rx="18" ry="8" stroke={c1} strokeWidth="3.2" />
                <ellipse cx="32" cy="30" rx="13" ry="5" stroke={c2} strokeWidth="1.5" strokeDasharray="3 2" />
                <path d="M32 14L34.5 19.5L40 22L34.5 24.5L32 30L29.5 24.5L24 22L29.5 19.5L32 14Z" fill={c2} />
              </>
            ) : isCrownOrTiara ? (
              <>
                <path
                  d="M14 42L18 22L26 30L32 15L38 30L46 22L50 42H14Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <circle cx="32" cy="15" r="2.6" fill="#FFFFFF" />
                <circle cx="18" cy="22" r="2.2" fill={c2} />
                <circle cx="46" cy="22" r="2.2" fill={c2} />
                <circle cx="32" cy="34" r="3.4" fill={c2} />
              </>
            ) : (
              <>
                <path
                  d="M32 14L44 26L32 48L20 26L32 14Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path d="M32 20L39 27L32 41L25 27L32 20Z" fill={c2} fillOpacity="0.65" />
                <circle cx="32" cy="27" r="2.5" fill="#FFFFFF" />
              </>
            )}
          </>
        )}

        {item.slot === 'shoes' && (
          <>
            {v.includes('slippers') ? (
              <>
                <path
                  d="M16 40C20 40 25 36 28 31L36 39C42 40 48 41 48 45C48 47 45 48 40 48H18C15 48 14 45 16 40Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M24 33C29 29 33 25 33 19" stroke={c2} strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="40" cy="41" r="2.6" fill="#FFFFFF" stroke={c2} strokeWidth="1.2" />
              </>
            ) : (
              <>
                <path
                  d="M19 16H31V36L45 40C48 41 49 44 48 47H18V16Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M19 23H31" stroke={c2} strokeWidth="2.2" />
                <path d="M18 47H48" stroke={c2} strokeWidth="2.4" />
              </>
            )}
          </>
        )}

        {item.slot === 'companion' && (
          <>
            {v === 'owl' ? (
              <>
                <ellipse cx="32" cy="34" rx="13" ry="15" fill={c1} stroke={c2} strokeWidth="2" />
                <circle cx="26.5" cy="29" r="4" fill="#FFFFFF" />
                <circle cx="37.5" cy="29" r="4" fill="#FFFFFF" />
                <circle cx="26.5" cy="29" r="2" fill="#0F172A" />
                <circle cx="37.5" cy="29" r="2" fill="#0F172A" />
                <path d="M30 33L32 37L34 33H30Z" fill={c2} />
                <path d="M21 21L26 24" stroke={c2} strokeWidth="2" strokeLinecap="round" />
                <path d="M43 21L38 24" stroke={c2} strokeWidth="2" strokeLinecap="round" />
              </>
            ) : v === 'butterfly' ? (
              <>
                <path d="M31 30C20 14 10 18 14 31C16 37 25 37 31 33Z" fill={c1} stroke={c2} strokeWidth="1.8" />
                <path d="M33 30C44 14 54 18 50 31C48 37 39 37 33 33Z" fill={c1} stroke={c2} strokeWidth="1.8" />
                <path d="M31 34C23 36 16 44 21 48C26 51 30 43 31 37Z" fill={c2} fillOpacity="0.8" />
                <path d="M33 34C41 36 48 44 43 48C38 51 34 43 33 37Z" fill={c2} fillOpacity="0.8" />
                <rect x="30.8" y="24" width="2.4" height="17" rx="1.2" fill="#FFFFFF" />
              </>
            ) : (
              <>
                <path d="M20 30C12 20 14 13 24 22" fill={c2} fillOpacity="0.8" stroke={c2} strokeWidth="1.4" />
                <path d="M44 30C52 20 50 13 40 22" fill={c2} fillOpacity="0.8" stroke={c2} strokeWidth="1.4" />
                <circle cx="32" cy="34" r="11.5" fill={c1} stroke={c2} strokeWidth="2" />
                <circle cx="27.5" cy="32.5" r="2" fill="#FFFFFF" />
                <circle cx="36.5" cy="32.5" r="2" fill="#FFFFFF" />
                <circle cx="32" cy="18" r="2.2" fill={c2} />
              </>
            )}
          </>
        )}

        {item.slot === 'frame' && (
          <>
            <rect x="11" y="11" width="42" height="42" rx="11" stroke={c1} strokeWidth="4.2" fill="none" />
            <rect
              x="17"
              y="17"
              width="30"
              height="30"
              rx="7"
              stroke={c2}
              strokeWidth="1.8"
              strokeDasharray="4 2.5"
              fill="none"
            />
            <circle cx="14" cy="14" r="2.8" fill={c2} />
            <circle cx="50" cy="14" r="2.8" fill={c2} />
            <circle cx="14" cy="50" r="2.8" fill={c2} />
            <circle cx="50" cy="50" r="2.8" fill={c2} />
          </>
        )}

        {item.slot === 'weapon' && (
          <>
            {v === 'none' ? (
              <>
                <circle cx="32" cy="32" r="15" stroke="#94A3B8" strokeWidth="2" strokeDasharray="4 3" />
                <path d="M24 40L40 24" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : (
              <>
                {/* Stylized Diagonal Sword Blade */}
                <path
                  d="M49 11L44 26L26 44L20 38L38 20L49 11Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
                {/* Central Blade Fuller Highlight */}
                <path
                  d="M46.5 13.5L25 35"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                  strokeOpacity="0.82"
                  strokeLinecap="round"
                />
                {/* Winged / Sculpted Crossguard */}
                <path
                  d="M16 32L32 48L28.5 50.5L13.5 35.5L16 32Z"
                  fill={c2}
                  stroke="#0F172A"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                {/* Wrapped Grip */}
                <path
                  d="M21 43L13 51"
                  stroke="#334155"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
                <path
                  d="M20 44L14 50"
                  stroke={c2}
                  strokeWidth="1.4"
                  strokeDasharray="2 2.2"
                  strokeLinecap="round"
                />
                {/* Pommel & Rarity Crystal */}
                <circle cx="12" cy="52" r="3" fill={c2} stroke="#FFFFFF" strokeWidth="1" />
                <circle cx="23.5" cy="40.5" r="2.6" fill="#FFFFFF" stroke={c1} strokeWidth="1.2" />
                {(v === 'sword-raven' || v === 'sword-apex') && (
                  <path
                    d="M42 12L46 10L44 15M50 18L53 20L48 21"
                    stroke={c2}
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                )}
              </>
            )}
          </>
        )}

        {item.slot === 'shield' && (
          <>
            {v === 'none' ? (
              <>
                <circle cx="32" cy="32" r="15" stroke="#94A3B8" strokeWidth="2" strokeDasharray="4 3" />
                <path d="M24 40L40 24" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : (
              <>
                {/* Heraldic Kite / Aegis Shield Silhouette */}
                <path
                  d="M32 10L49 16.5V31C49 42.5 41.5 50.5 32 54.5C22.5 50.5 15 42.5 15 31V16.5L32 10Z"
                  fill={c1}
                  stroke={c2}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                {/* Inner Beveled Rim */}
                <path
                  d="M32 14.5L44.5 19.2V30.8C44.5 39.8 39 46.2 32 49.4C25 46.2 19.5 39.8 19.5 30.8V19.2L32 14.5Z"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.42"
                  strokeWidth="1.3"
                />
                {/* Vertical Ridge Highlight */}
                <path
                  d="M32 14.5V49.4"
                  stroke="#FFFFFF"
                  strokeOpacity="0.28"
                  strokeWidth="1.4"
                />
                {/* Center Emblem */}
                {v === 'shield-aegis' ? (
                  <path
                    d="M32 21L35.2 28.2L42.5 31L35.2 33.8L32 41L28.8 33.8L21.5 31L28.8 28.2L32 21Z"
                    fill={c2}
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                ) : v === 'shield-raven' ? (
                  <path
                    d="M22 28C26 23 30 24 32 27C34 24 38 23 42 28C38 29 35 32 32 37C29 32 26 29 22 28Z"
                    fill={c2}
                    stroke="#FFFFFF"
                    strokeWidth="0.9"
                  />
                ) : (
                  <>
                    <path
                      d="M32 22L38.5 31L32 40L25.5 31L32 22Z"
                      fill={c2}
                      stroke="#FFFFFF"
                      strokeWidth="1"
                    />
                    <circle cx="32" cy="31" r="2.2" fill="#FFFFFF" fillOpacity="0.9" />
                  </>
                )}
              </>
            )}
          </>
        )}

        {item.slot === 'title' && (
          <>
            <rect
              x="9"
              y="21"
              width="46"
              height="22"
              rx="7"
              fill={c1}
              fillOpacity="0.3"
              stroke={c1}
              strokeWidth="2"
            />
            <path d="M19 32H45" stroke={c2} strokeWidth="3" strokeLinecap="round" />
            <circle cx="14.5" cy="32" r="2.3" fill={c2} />
            <circle cx="49.5" cy="32" r="2.3" fill={c2} />
            <path d="M32 16L34 20H30L32 16Z" fill={c2} />
          </>
        )}
      </svg>
    </div>
  );
};
