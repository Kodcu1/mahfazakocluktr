import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  FlaskConical,
  Lock,
  Shield,
  Sparkles,
  Swords,
  Timer,
} from 'lucide-react';
import type { WorldRegionVisualKey } from '../../types';
import type { EvaluatedWorldRegion } from '../../config/leagueAndXpConfig';
import type { ActiveTab } from '../Sidebar';

interface KingdomMapSceneProps {
  regions: EvaluatedWorldRegion[];
  onNavigate: (tab: ActiveTab) => void;
  compact?: boolean;
}

const REGION_COORDS: Record<
  WorldRegionVisualKey,
  { x: number; y: number; route: ActiveTab; cta: string; biome: string }
> = {
  academy: { x: 11, y: 74, route: 'kahraman-merkezi', cta: 'Kahraman Merkezine Git', biome: 'Başkent Kalesi' },
  forest: { x: 24, y: 42, route: 'calisma-kaydi', cta: 'Çalışma Kaydı Ekle', biome: 'Zümrüt Ormanı' },
  fortress: { x: 37, y: 73, route: 'calisma-kaydi', cta: 'Matematik Kaydı Gir', biome: 'Kuzey Sıradağları' },
  stage: { x: 47, y: 27, route: 'calisma-kaydi', cta: 'Türkçe Çalışması Ekle', biome: 'Hitabet Amfitiyatrosu' },
  atlas: { x: 59, y: 57, route: 'calisma-kaydi', cta: 'Sosyal Çalışması Ekle', biome: 'Tarih & Pusula Vadisi' },
  lab: { x: 69, y: 23, route: 'calisma-kaydi', cta: 'Fen Çalışması Ekle', biome: 'Buzul Kristal Kulesi' },
  arena: { x: 76, y: 75, route: 'deneme-merkezi', cta: 'Deneme Merkezine Git', biome: 'Kızıl Sınav Arenası' },
  temple: { x: 86, y: 46, route: 'odak-odasi', cta: 'Odak Arenasına Gir', biome: 'Yüzen Gökyüzü Tapınağı' },
  tower: { x: 92, y: 18, route: 'gorev-maceralar', cta: 'Boss Görevlerine Git', biome: 'Yıldızlı Zirve Kulesi' },
};

function renderRegionIcon(visualKey: WorldRegionVisualKey, className = 'w-4 h-4') {
  switch (visualKey) {
    case 'academy':
      return <Shield className={className} />;
    case 'forest':
      return <BookOpen className={className} />;
    case 'fortress':
      return <Swords className={className} />;
    case 'stage':
      return <Sparkles className={className} />;
    case 'atlas':
      return <Compass className={className} />;
    case 'lab':
      return <FlaskConical className={className} />;
    case 'arena':
      return <Flame className={className} />;
    case 'temple':
      return <Timer className={className} />;
    case 'tower':
      return <Crown className={className} />;
  }
}

export const KingdomMapScene: React.FC<KingdomMapSceneProps> = ({
  regions,
  onNavigate,
  compact = false,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    () => regions[0]?.id || 'region-akademi-sehri'
  );

  const selectedRegion = useMemo(
    () => regions.find((r) => r.id === selectedId) || regions[0],
    [regions, selectedId]
  );

  const unlockedCount = regions.filter((r) => r.status !== 'locked').length;
  const masteredCount = regions.filter((r) => r.status === 'mastered').length;

  return (
    <div className="space-y-4 w-full max-w-full overflow-x-hidden">
      {/* Map Canvas Container */}
      <div className="relative rounded-3xl border border-slate-700/80 bg-gradient-to-br from-[#080E1E] via-[#0F1B35] to-[#091428] p-4 sm:p-5 overflow-hidden shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 relative z-10">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              Mahfaza Akademi Krallığı · {regions.length} Bölge
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-white mt-0.5">
              Gerçek Çalışma Verilerinle Haritayı Fethet
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs tabular-nums">
            <span className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-bold">
              {unlockedCount}/{regions.length} Açık
            </span>
            <span className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300 font-bold">
              {masteredCount} Ustalaşılan
            </span>
          </div>
        </div>

        {/* Illustrated Interactive 9-Region Fantasy Terrain Canvas */}
        <div
          className={`relative w-full rounded-2xl border border-slate-700/70 bg-[#070B18] overflow-hidden ${
            compact ? 'h-[275px] sm:h-[300px]' : 'h-[330px] sm:h-[400px]'
          }`}
        >
          {/* SVG Fantasy Biome Backdrop: Ocean, Continent, Mountains, Forest, Ice Peak, Sky Island */}
          <svg
            viewBox="0 0 1000 500"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <defs>
              <radialGradient id="mhfz-sea" cx="50%" cy="50%" r="65%">
                <stop offset="0%" stopColor="#13294B" />
                <stop offset="100%" stopColor="#060B17" />
              </radialGradient>
              <linearGradient id="mhfz-continent" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#12273A" />
                <stop offset="50%" stopColor="#162A3E" />
                <stop offset="100%" stopColor="#1A1E3D" />
              </linearGradient>
              <radialGradient id="mhfz-ember" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#DC2626" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#DC2626" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="mhfz-frost" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="mhfz-forest" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Sea backdrop */}
            <rect width="1000" height="500" fill="url(#mhfz-sea)" />

            {/* Fantasy Continent Silhouette */}
            <path
              d="M50,410 Q40,290 125,210 Q180,130 330,115 Q490,75 665,95 Q815,85 935,165 Q965,280 905,370 Q800,455 620,425 Q460,460 315,430 Q150,465 50,410 Z"
              fill="url(#mhfz-continent)"
              stroke="#334155"
              strokeWidth="2.5"
            />

            {/* Biome ambient color pools */}
            <ellipse cx="240" cy="215" rx="135" ry="95" fill="url(#mhfz-forest)" />
            <ellipse cx="700" cy="125" rx="145" ry="90" fill="url(#mhfz-frost)" />
            <ellipse cx="760" cy="380" rx="135" ry="85" fill="url(#mhfz-ember)" />

            {/* Mountain Silhouettes (Fortress + Peak) */}
            <polygon points="315,360 365,285 420,360" fill="#1E293B" opacity="0.85" />
            <polygon points="350,360 395,270 445,360" fill="#27364E" opacity="0.85" />
            <polygon points="870,150 920,65 970,150" fill="#2E1065" opacity="0.7" />

            {/* Stylized Winding River */}
            <path
              d="M170,425 Q260,335 340,260 T565,245 T720,165"
              fill="none"
              stroke="#0EA5E9"
              strokeOpacity="0.28"
              strokeWidth="8"
              strokeLinecap="round"
            />

            {/* Travel Routes connecting the 9 Regions */}
            {regions.map((reg, idx) => {
              if (idx === 0) return null;
              const prev = regions[idx - 1];
              const p1 = REGION_COORDS[prev.visualKey] || { x: 15 + idx * 8, y: 50 };
              const p2 = REGION_COORDS[reg.visualKey] || { x: 25 + idx * 8, y: 50 };
              const pathActive = reg.status !== 'locked';
              return (
                <line
                  key={`line-${prev.id}-${reg.id}`}
                  x1={p1.x * 10}
                  y1={p1.y * 5}
                  x2={p2.x * 10}
                  y2={p2.y * 5}
                  stroke={pathActive ? reg.accentColor : '#475569'}
                  strokeWidth={pathActive ? '4.5' : '2.8'}
                  strokeDasharray={pathActive ? undefined : '10 10'}
                  opacity={pathActive ? 0.85 : 0.45}
                  strokeLinecap="round"
                />
              );
            })}
          </svg>

          {/* Clickable 9 Region Landmarks */}
          {regions.map((reg) => {
            const pos = REGION_COORDS[reg.visualKey] || { x: 50, y: 50 };
            const isSelected = selectedRegion?.id === reg.id;
            const isLocked = reg.status === 'locked';
            const isMastered = reg.status === 'mastered';

            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => setSelectedId(reg.id)}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className={`-translate-x-1/2 -translate-y-1/2 absolute group flex flex-col items-center transition focus:outline-none ${
                  isSelected ? 'z-20 scale-110' : 'z-10 hover:scale-105'
                }`}
              >
                <div
                  className={`w-9 h-9 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center border-2 shadow-lg transition ${
                    isLocked
                      ? 'bg-slate-900/95 border-slate-600 text-slate-400'
                      : isMastered
                      ? 'bg-amber-950/95 border-amber-400 text-amber-300'
                      : 'bg-slate-900/95 text-white'
                  }`}
                  style={
                    !isLocked
                      ? {
                          borderColor: isSelected ? '#FFFFFF' : reg.accentColor,
                          boxShadow: isSelected
                            ? `0 0 22px ${reg.accentColor}`
                            : `0 0 12px ${reg.accentColor}66`,
                        }
                      : undefined
                  }
                >
                  {isLocked ? (
                    <Lock className="w-4 h-4 text-slate-400" />
                  ) : (
                    renderRegionIcon(reg.visualKey, 'w-4 h-4 sm:w-5 sm:h-5')
                  )}
                </div>
                <span
                  className={`mt-1 px-2 py-0.5 rounded-lg text-[9px] sm:text-[10px] font-bold whitespace-nowrap border ${
                    isSelected
                      ? 'bg-white text-slate-950 border-white'
                      : 'bg-slate-950/90 text-slate-200 border-slate-700/80'
                  }`}
                >
                  {reg.order}. {reg.title}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Region Inspection Card */}
        {selectedRegion && (
          <div className="mt-4 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold text-white"
                  style={{ backgroundColor: selectedRegion.accentColor }}
                >
                  {renderRegionIcon(selectedRegion.visualKey, 'w-3.5 h-3.5')}
                  Bölge #{selectedRegion.order} · {REGION_COORDS[selectedRegion.visualKey]?.biome}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                    selectedRegion.status === 'mastered'
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                      : selectedRegion.status === 'unlocked'
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                      : 'bg-slate-800 border-slate-600 text-slate-300'
                  }`}
                >
                  {selectedRegion.status === 'mastered'
                    ? 'Ustalaşıldı'
                    : selectedRegion.status === 'unlocked'
                    ? 'Keşfe Açık'
                    : 'Kilitli'}
                </span>
                <span className="text-xs font-bold text-sky-300 tabular-nums">
                  %{selectedRegion.masteryPercent} Hakimiyet
                </span>
              </div>
              <h4 className="text-base font-extrabold text-white">
                {selectedRegion.title} —{' '}
                <span className="text-slate-300 font-semibold">{selectedRegion.subtitle}</span>
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">{selectedRegion.description}</p>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden max-w-md">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${selectedRegion.masteryPercent}%`,
                    backgroundColor:
                      selectedRegion.status === 'locked' ? '#64748B' : selectedRegion.accentColor,
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-0.5 tabular-nums">
                <span>
                  Eşleşen Kayıt: <strong className="text-slate-200">{selectedRegion.matchedLogsCount}</strong>
                </span>
                <span>·</span>
                <span>
                  Soru / Dakika Katkısı:{' '}
                  <strong className="text-slate-200">{selectedRegion.matchedQuestionsCount}</strong>
                </span>
                <span>·</span>
                <span className="text-sky-300">{selectedRegion.nextHint}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const route = REGION_COORDS[selectedRegion.visualKey]?.route || 'calisma-kaydi';
                onNavigate(route);
              }}
              className="min-h-[42px] px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-2 shrink-0 transition"
            >
              <span>{REGION_COORDS[selectedRegion.visualKey]?.cta || 'Bölge Çalışmasına Git'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* All 9 Regions List Grid (Accessible mobile & full overview) */}
      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {regions.map((reg) => {
            const isLocked = reg.status === 'locked';
            const isSelected = selectedRegion?.id === reg.id;
            return (
              <button
                key={`card-${reg.id}`}
                type="button"
                onClick={() => setSelectedId(reg.id)}
                className={`text-left rounded-2xl border p-4 transition space-y-2.5 ${
                  isSelected
                    ? 'bg-[#131B2E] border-sky-400/70 shadow-lg text-white'
                    : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-sky-400/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: isLocked ? '#475569' : reg.accentColor }}
                    >
                      {isLocked ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        renderRegionIcon(reg.visualKey, 'w-4 h-4')
                      )}
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-extrabold truncate ${
                          isSelected ? 'text-white' : 'text-[#111827] student-dark:text-white'
                        }`}
                      >
                        {reg.order}. {reg.title}
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          isSelected ? 'text-slate-300' : 'text-[#6B7280] student-dark:text-slate-400'
                        }`}
                      >
                        {reg.subtitle}
                      </div>
                    </div>
                  </div>
                  {reg.status === 'mastered' && (
                    <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span
                      className={
                        isSelected ? 'text-slate-300' : 'text-[#6B7280] student-dark:text-slate-400'
                      }
                    >
                      Bölge İlerlemesi
                    </span>
                    <span
                      className={`font-bold ${
                        isSelected ? 'text-sky-300' : 'text-[#111827] student-dark:text-sky-300'
                      }`}
                    >
                      %{reg.masteryPercent}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 student-dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${reg.masteryPercent}%`,
                        backgroundColor: isLocked ? '#64748B' : reg.accentColor,
                      }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
