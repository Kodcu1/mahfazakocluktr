import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Backpack, CheckCircle2, FastForward, Sparkles, X } from 'lucide-react';
import type { AcademicMilestoneChest } from '../../config/fantasyAcademyCatalog';
import { CHARACTER_RARITY_META, CHARACTER_SLOT_LABELS } from '../../config/fantasyAcademyCatalog';
import type { BadgeRarity, CharacterCatalogItem } from '../../types';
import { CosmeticItemThumbnail } from './CosmeticItemThumbnail';

export type ChestOpenPhase = 'appear' | 'shaking' | 'light_leak' | 'burst' | 'revealed';

interface ChestOpeningModalProps {
  chest: AcademicMilestoneChest | null;
  catalog?: CharacterCatalogItem[];
  alreadyOpened?: boolean;
  onClose: () => void;
  onViewOnCharacter: () => void;
  onGoToInventory?: () => void;
  onMarkOpened: (chestId: string) => void;
}

const CHEST_RARITY_THEMES: Record<
  BadgeRarity,
  {
    metal: string;
    trim: string;
    body: string;
    beam: string;
    accentText: string;
    borderClass: string;
  }
> = {
  yaygin: {
    metal: '#94A3B8',
    trim: '#CBD5E1',
    body: '#475569',
    beam: 'rgba(203, 213, 225, 0.5)',
    accentText: 'text-slate-200',
    borderClass: 'border-slate-400/50',
  },
  nadir: {
    metal: '#0284C7',
    trim: '#38BDF8',
    body: '#0F2942',
    beam: 'rgba(56, 189, 248, 0.65)',
    accentText: 'text-sky-300',
    borderClass: 'border-sky-400/60',
  },
  epik: {
    metal: '#7C3AED',
    trim: '#C084FC',
    body: '#2E1065',
    beam: 'rgba(192, 132, 252, 0.72)',
    accentText: 'text-violet-300',
    borderClass: 'border-violet-400/65',
  },
  efsanevi: {
    metal: '#D97706',
    trim: '#FBBF24',
    body: '#451A03',
    beam: 'rgba(251, 191, 36, 0.82)',
    accentText: 'text-amber-300',
    borderClass: 'border-amber-400/75',
  },
  mitik: {
    metal: '#E11D48',
    trim: '#FB7185',
    body: '#4C0519',
    beam: 'rgba(251, 113, 133, 0.82)',
    accentText: 'text-rose-300',
    borderClass: 'border-rose-400/75',
  },
  sezon_ozel: {
    metal: '#0D9488',
    trim: '#2DD4BF',
    body: '#042F2E',
    beam: 'rgba(45, 212, 191, 0.82)',
    accentText: 'text-teal-300',
    borderClass: 'border-teal-400/75',
  },
};

const CHEST_FEATURED_ITEM_ID: Record<string, string> = {
  'chest-first-step': 'comp-focus-orb',
  'chest-streak-7': 'frame-sapphire',
  'chest-focus-master': 'title-focus-explorer',
  'chest-exam-challenger': 'frame-amethyst',
  'chest-500-questions': 'frame-emerald',
  'chest-collector': 'title-kuzgun',
};

const BURST_PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  angleDeg: Math.round((360 / 18) * i),
  distancePx: -(95 + (i % 3) * 28),
  sizePx: i % 2 === 0 ? 8 : 5,
  delayMs: (i % 4) * 45,
}));

export const ChestOpeningModal: React.FC<ChestOpeningModalProps> = ({
  chest,
  catalog = [],
  alreadyOpened = false,
  onClose,
  onViewOnCharacter,
  onGoToInventory,
  onMarkOpened,
}) => {
  const [phase, setPhase] = useState<ChestOpenPhase>('appear');
  const markedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!chest) {
      markedRef.current = null;
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (alreadyOpened || prefersReducedMotion) {
      setPhase('revealed');
      if (markedRef.current !== chest.id) {
        markedRef.current = chest.id;
        onMarkOpened(chest.id);
      }
      return;
    }

    setPhase('appear');
    const tShake = setTimeout(() => setPhase('shaking'), 420);
    const tLeak = setTimeout(() => setPhase('light_leak'), 1550);
    const tBurst = setTimeout(() => setPhase('burst'), 2150);
    const tReveal = setTimeout(() => {
      setPhase('revealed');
      if (markedRef.current !== chest.id) {
        markedRef.current = chest.id;
        onMarkOpened(chest.id);
      }
    }, 2700);

    return () => {
      clearTimeout(tShake);
      clearTimeout(tLeak);
      clearTimeout(tBurst);
      clearTimeout(tReveal);
    };
  }, [chest, alreadyOpened, onMarkOpened]);

  const featuredItem = useMemo(() => {
    if (!chest || catalog.length === 0) return null;
    const mappedId = CHEST_FEATURED_ITEM_ID[chest.id];
    if (!mappedId) return null;
    return catalog.find((c) => c.id === mappedId) || null;
  }, [chest, catalog]);

  if (!chest) return null;

  const rarity = CHARACTER_RARITY_META[chest.rarity];
  const palette = CHEST_RARITY_THEMES[chest.rarity] || CHEST_RARITY_THEMES.yaygin;

  const handleSkip = () => {
    setPhase('revealed');
    if (markedRef.current !== chest.id) {
      markedRef.current = chest.id;
      onMarkOpened(chest.id);
    }
  };

  const phaseLabel =
    phase === 'appear'
      ? 'Akademi Mührü Hazırlanıyor'
      : phase === 'shaking'
      ? 'Kilit Çözülüyor...'
      : phase === 'light_leak'
      ? 'Işık Süzülüyor...'
      : phase === 'burst'
      ? 'Sandık Açılıyor!'
      : 'Eşik Kazanımı Doğrulandı';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${chest.title} Sandık Açılımı`}
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-md rounded-3xl border ${palette.borderClass} bg-gradient-to-b from-[#0A1124] via-[#121D38] to-[#080E1E] p-5 sm:p-6 text-white shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dynamic radial rarity aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            opacity:
              phase === 'appear'
                ? 0.25
                : phase === 'shaking'
                ? 0.45
                : phase === 'light_leak'
                ? 0.72
                : phase === 'burst'
                ? 1
                : 0.68,
            background: `radial-gradient(circle at 50% 34%, ${rarity.glowColor}70 0%, transparent 70%)`,
          }}
        />

        {/* Header Row */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${rarity.badgeClass}`}>
            {rarity.label} · Akademik Sandık
          </span>

          <div className="flex items-center gap-1.5">
            {phase !== 'revealed' && (
              <button
                type="button"
                onClick={handleSkip}
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <FastForward className="w-3.5 h-3.5" /> Hızlı Geç
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] min-w-[34px] rounded-xl bg-slate-900/80 border border-slate-700 text-slate-300 hover:text-white inline-flex items-center justify-center"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Center Ornate Chest Stage */}
        <div className="relative z-10 my-5 flex flex-col items-center justify-center min-h-[200px]">
          {/* Light Leak / Upward Rays during light_leak & burst */}
          {(phase === 'light_leak' || phase === 'burst') && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-60 h-60 rounded-full blur-xl animate-chest-burst"
              style={{
                background: `radial-gradient(circle, ${palette.beam} 0%, transparent 72%)`,
              }}
            />
          )}

          {/* Burst Particle Shower */}
          {phase === 'burst' && (
            <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[44%] w-0 h-0">
              {BURST_PARTICLES.map((p) => (
                <span
                  key={p.id}
                  className="absolute rounded-full animate-chest-particle"
                  style={
                    {
                      width: `${p.sizePx}px`,
                      height: `${p.sizePx}px`,
                      backgroundColor: p.id % 2 === 0 ? palette.trim : '#FFFFFF',
                      boxShadow: `0 0 10px ${rarity.glowColor}`,
                      animationDelay: `${p.delayMs}ms`,
                      ['--p-angle' as string]: `${p.angleDeg}deg`,
                      ['--p-dist' as string]: `${p.distancePx}px`,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          {/* Custom Ornate Treasure Chest SVG */}
          <div
            className={`relative flex items-center justify-center ${
              phase === 'appear'
                ? 'animate-chest-appear'
                : phase === 'shaking'
                ? 'animate-chest-rumble'
                : phase === 'burst'
                ? 'scale-110 transition-transform duration-300'
                : 'transition-transform duration-500'
            }`}
          >
            <svg viewBox="0 0 140 124" className="w-36 h-32 drop-shadow-2xl" fill="none">
              <ellipse cx="70" cy="112" rx="46" ry="8" fill="#000000" fillOpacity="0.45" />

              {/* Open inner glow when light_leak / burst / revealed */}
              {(phase === 'light_leak' || phase === 'burst' || phase === 'revealed') && (
                <path
                  d="M28 54L18 14H122L112 54H28Z"
                  fill={rarity.glowColor}
                  fillOpacity={phase === 'burst' ? 0.55 : 0.35}
                />
              )}

              {/* Chest Base */}
              <rect
                x="24"
                y="54"
                width="92"
                height="54"
                rx="10"
                fill={palette.body}
                stroke={palette.trim}
                strokeWidth="3"
              />
              {/* Vertical metal bands */}
              <rect x="37" y="54" width="10" height="54" fill={palette.metal} />
              <rect x="93" y="54" width="10" height="54" fill={palette.metal} />

              {/* Chest Lid (shifts upward on light_leak / burst / revealed) */}
              <g
                style={{
                  transform:
                    phase === 'light_leak'
                      ? 'translateY(-6px) rotate(-3deg)'
                      : phase === 'burst' || phase === 'revealed'
                      ? 'translateY(-18px) rotate(-9deg)'
                      : 'translateY(0px)',
                  transformOrigin: '24px 54px',
                  transition: 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <path
                  d="M22 52C22 31 37 22 70 22C103 22 118 31 118 52H22Z"
                  fill={palette.body}
                  stroke={palette.trim}
                  strokeWidth="3"
                />
                <path d="M37 25V52H47V24" fill={palette.metal} />
                <path d="M93 24V52H103V25" fill={palette.metal} />
                <rect x="22" y="48" width="96" height="6" rx="2" fill={palette.trim} />
              </g>

              {/* Glowing Seam Line */}
              {(phase === 'light_leak' || phase === 'burst') && (
                <rect x="28" y="50" width="84" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.92" />
              )}

              {/* Center Clasp / Crest */}
              <rect
                x="60"
                y="49"
                width="20"
                height="24"
                rx="5"
                fill={palette.trim}
                stroke="#0F172A"
                strokeWidth="2"
              />
              <circle cx="70" cy="60" r="4" fill="#0F172A" />
              {phase === 'revealed' && (
                <circle cx="70" cy="60" r="7" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.6" />
              )}
            </svg>
          </div>

          <div className="mt-2 text-center space-y-1">
            <div className={`text-[11px] font-extrabold uppercase tracking-wider ${palette.accentText}`}>
              {phaseLabel}
            </div>
            <h4 className="text-xl font-black text-white leading-tight">{chest.title}</h4>
          </div>
        </div>

        {/* Reward Card */}
        <div
          className={`relative z-10 rounded-2xl border ${palette.borderClass} bg-slate-900/90 p-4 space-y-3 transition-all duration-300 ${
            phase === 'revealed' ? 'opacity-100 translate-y-0' : 'opacity-80 translate-y-1'
          }`}
        >
          <div className="flex items-start gap-3">
            {featuredItem ? (
              <CosmeticItemThumbnail item={featuredItem} size="lg" />
            ) : (
              <div
                className="w-14 h-14 rounded-2xl border border-white/20 flex items-center justify-center shrink-0"
                style={{ backgroundColor: `${rarity.glowColor}25` }}
              >
                {phase === 'revealed' ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-300" />
                ) : (
                  <Sparkles className={`w-7 h-7 ${palette.accentText}`} />
                )}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[11px] font-bold text-slate-400">
                {featuredItem
                  ? `${CHARACTER_SLOT_LABELS[featuredItem.slot]} · ${rarity.label}`
                  : 'Garantili Akademik Kazanım'}
              </div>
              <div className="text-sm font-extrabold text-amber-200 leading-snug">
                {chest.rewardSummary}
              </div>
              <div className="text-[11px] text-emerald-300 font-semibold tabular-nums">
                Doğrulanan Hedef: {chest.currentProgress} / {chest.targetProgress} {chest.metricUnit}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="relative z-10 mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onViewOnCharacter}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            Karakter Üzerinde Gör
          </button>
          <button
            type="button"
            onClick={onGoToInventory || onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-extrabold text-slate-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition"
          >
            <Backpack className="w-4 h-4 shrink-0" />
            {onGoToInventory ? 'Envantere Git' : 'Tamam'}
          </button>
        </div>
      </div>
    </div>
  );
};
