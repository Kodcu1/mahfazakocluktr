import { useState, useMemo, useEffect } from 'react';
import {
  ShoppingBag,
  Award,
  Search,
  Lock,
  CheckCircle2,
  X,
  Clock,
  Database,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  GameWorldConfig,
  RewardCategory,
  RewardClaim,
  RewardItem,
  StudentProfile,
} from '../../types';
import { normalizeGameWorldConfig } from '../../config/leagueAndXpConfig';
import { PersistResult } from '../../services/supabasePersistence';
import { resolveRewardIconSymbol } from '../coach/CoachRewardsSection';

interface OdulMagazasiViewProps {
  student: StudentProfile;
  rewards: RewardItem[];
  claims: RewardClaim[];
  gameWorldConfig?: GameWorldConfig;
  isDemoSession?: boolean;
  rewardsError?: string | null;
  schemaAvailable?: boolean;
  initialViewMode?: 'catalog' | 'my-claims';
  onRequestReward: (
    reward: RewardItem
  ) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onCancelClaim: (claimId: string) => Promise<PersistResult> | void;
}

const CATEGORIES: RewardCategory[] = [
  'Tümü',
  'Kitap & Eğitim',
  'Kırtasiye',
  'Sosyal Etkinlik',
  'Serbest Zaman',
  'Dijital',
  'Özel',
  'Birebir Koçluk',
  'Kaynak ve Kitap',
  'Dijital İçerik',
  'Fiziksel Hediyeler',
  'Eğitim Materyalleri',
  'Özel Ödüller',
];

export function OdulMagazasiView({
  student,
  rewards,
  claims,
  gameWorldConfig,
  isDemoSession = false,
  rewardsError = null,
  schemaAvailable = false,
  initialViewMode = 'catalog',
  onRequestReward,
  onCancelClaim,
}: OdulMagazasiViewProps) {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const [viewMode, setViewMode] = useState<'catalog' | 'my-claims'>(initialViewMode);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  const [activeCategory, setActiveCategory] = useState<RewardCategory>('Tümü');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailReward, setDetailReward] = useState<RewardItem | null>(null);
  const [requestingRewardId, setRequestingRewardId] = useState<string | null>(null);
  const [cancelingClaimId, setCancelingClaimId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const visibleRewards = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return rewards.filter((r) => {
      if (!r.active || r.archived || r.deleted_at) return false;
      if (!isDemoSession) {
        if (!student.coach_id) return false;
        if (r.coach_id && r.coach_id !== student.coach_id) return false;
      }
      if (
        r.visible_to_students !== 'all' &&
        !r.visible_to_students.includes(student.id)
      ) {
        return false;
      }
      if (r.start_date && today < r.start_date) return false;
      if (activeCategory !== 'Tümü' && r.category !== activeCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rewards, student.id, student.coach_id, isDemoSession, activeCategory, searchQuery]);

  const studentClaims = useMemo(
    () => claims.filter((c) => c.student_id === student.id),
    [claims, student.id]
  );

  const countClaimsForReward = (rewardId: string) =>
    studentClaims.filter(
      (c) =>
        c.reward_id === rewardId &&
        c.status !== 'Reddedildi' &&
        c.status !== 'İptal edildi'
    ).length;

  const isExpired = (reward: RewardItem) => {
    if (!reward.end_date) return false;
    const today = new Date().toISOString().split('T')[0];
    return today > reward.end_date;
  };

  const handleRequest = async (reward: RewardItem) => {
    if (requestingRewardId) return;
    setRequestingRewardId(reward.id);
    try {
      const res = await Promise.resolve(onRequestReward(reward));
      setFeedback({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
      if (res.ok) {
        setDetailReward(null);
      }
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setRequestingRewardId(null);
    }
  };

  const handleCancelClaimClick = async (claimId: string) => {
    if (cancelingClaimId) return;
    setCancelingClaimId(claimId);
    try {
      const res = await Promise.resolve(onCancelClaim(claimId));
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        setFeedback({
          type: 'error',
          text: res.error || 'Ödül talebi iptal edilemedi.',
        });
      }
    } finally {
      setCancelingClaimId((curr) => (curr === claimId ? null : curr));
    }
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#D97706]">
          <Database className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Atomik XP ve Stok Güvenliği Notu:</span> İstemci tarafında XP blokajı, stok kontrolü ve talep geçmişi denetimi çalışmaktadır; çok kullanıcılı atomik kilitleme için Supabase üzerinde{' '}
            <code className="font-mono bg-white/80 px-1 rounded">rewards</code>,{' '}
            <code className="font-mono bg-white/80 px-1 rounded">reward_claims</code> ve{' '}
            <code className="font-mono bg-white/80 px-1 rounded">xp_transactions</code> tabloları + sunucu RPC onayı gerekmektedir.
          </div>
        </div>
      )}

      {rewardsError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#DC2626] font-medium">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{rewardsError}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & XP Balance Strip */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <span className="text-xs font-semibold mhfz-accent-text student-dark:text-sky-400">
            Koç Kontrollü Ödül Ekonomisi
          </span>
          <h3 className="text-xl sm:text-2xl font-bold text-[#111827] student-dark:text-white mt-1">Ödül Mağazası</h3>
          <p className="text-[#6B7280] student-dark:text-slate-400 text-xs sm:text-sm mt-1">
            Talep ettiğiniz ödüle ait XP tutarı koç onayı sürecinde bloke edilir; reddedilirse iade edilir.
            {gw.general.goldEnabled ? ' Altın bakiyeniz profilinizden okunur; mağaza talepleri Harcanabilir XP ile işlenir.' : ''}
          </p>
        </div>

        <div
          className={`grid gap-2.5 sm:gap-3 shrink-0 tabular-nums ${
            gw.general.goldEnabled ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
          }`}
        >
          <div className="bg-[#FFFBEB] student-dark:bg-amber-500/10 px-3.5 py-2.5 rounded-xl border border-[#FDE68A] student-dark:border-amber-500/30">
            <div className="text-[10px] text-[#D97706] student-dark:text-amber-300">Harcanabilir</div>
            <div className="text-lg font-bold text-[#D97706] student-dark:text-amber-300">{student.xp} XP</div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">Bloke XP</div>
            <div className="text-lg font-bold text-[#111827] student-dark:text-white">{student.blocked_xp} XP</div>
          </div>
          <div className="bg-[#F0FDFA] student-dark:bg-sky-500/10 px-3.5 py-2.5 rounded-xl border border-[#99F6E4] student-dark:border-sky-500/30">
            <div className="text-[10px] mhfz-accent-text student-dark:text-sky-300">Toplam Kazanılan</div>
            <div className="text-lg font-bold mhfz-accent-text student-dark:text-sky-300">{student.earned_xp_total} XP</div>
          </div>
          {gw.general.goldEnabled && (
            <div className="bg-[#FFFBEB] student-dark:bg-amber-500/10 px-3.5 py-2.5 rounded-xl border border-[#FDE68A] student-dark:border-amber-500/30">
              <div className="text-[10px] text-[#B45309] student-dark:text-amber-300">Altın Bakiyesi</div>
              <div className="text-lg font-bold text-[#B45309] student-dark:text-amber-300">{student.gold ?? 0} Altın</div>
            </div>
          )}
        </div>
      </div>

      {/* View Switcher + Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="inline-flex bg-[#F3F4F6] student-dark:bg-[#0E1528] p-1 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('catalog')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              viewMode === 'catalog'
                ? 'bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white shadow-2xs border border-[#E5E7EB] student-dark:border-slate-700/70'
                : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            Ödül Kataloğu ({visibleRewards.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('my-claims')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              viewMode === 'my-claims'
                ? 'bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white shadow-2xs border border-[#E5E7EB] student-dark:border-slate-700/70'
                : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            Ödül Taleplerim ({studentClaims.length})
          </button>
        </div>

        {viewMode === 'catalog' && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#6B7280] student-dark:text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ödül ara..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white student-dark:bg-[#131B2E] border border-[#E5E7EB] student-dark:border-slate-700/70 focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none text-xs sm:text-sm text-[#111827] student-dark:text-white"
            />
          </div>
        )}
      </div>

      {viewMode === 'catalog' ? (
        <>
          {/* Category Filter Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${
                  activeCategory === cat
                    ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 border-[#0F766E] student-dark:border-sky-500'
                    : 'bg-white student-dark:bg-[#131B2E] text-[#6B7280] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#0F766E] student-dark:hover:border-sky-400 hover:text-[#111827] student-dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Rewards Grid */}
          {visibleRewards.length === 0 ? (
            <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-10 text-center space-y-2">
              <ShoppingBag className="w-10 h-10 text-[#99F6E4] student-dark:text-sky-400/60 mx-auto" />
              <p className="text-sm font-semibold text-[#111827] student-dark:text-white">
                Bu kategoride uygun ödül bulunamadı.
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory('Tümü');
                  setSearchQuery('');
                }}
                className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 hover:underline"
              >
                Filtreleri Temizle
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleRewards.map((reward) => {
                const expired = isExpired(reward);
                const outOfStock = reward.stock <= 0;
                const usedClaims = countClaimsForReward(reward.id);
                const limitReached = usedClaims >= reward.per_student_limit;
                const missingXp = Math.max(0, reward.xp_cost - student.xp);
                const disabled = expired || outOfStock || limitReached || missingXp > 0;

                return (
                  <div
                    key={reward.id}
                    className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden flex flex-col justify-between hover:border-[#0F766E] student-dark:hover:border-sky-400/70 transition"
                  >
                    <div>
                      <div className="h-32 bg-[#F3F4F6] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700/60 p-5 flex flex-col justify-between text-[#111827] student-dark:text-white relative">
                        <div className="flex items-center justify-between text-[11px] text-[#6B7280] student-dark:text-slate-400">
                          <span className="font-semibold text-[#0F766E] student-dark:text-sky-400">{reward.category}</span>
                          <span className="font-mono tabular-nums font-bold text-[#D97706] student-dark:text-amber-300">
                            {reward.xp_cost} XP
                          </span>
                        </div>
                        <div className="flex items-end justify-between gap-2">
                          <h4 className="font-bold text-base leading-snug line-clamp-2 text-[#111827] student-dark:text-white">
                            {reward.title}
                          </h4>
                          {reward.icon ? (
                            <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                              {resolveRewardIconSymbol(reward.icon)}
                            </span>
                          ) : (
                            <Award className="w-7 h-7 text-[#D97706] student-dark:text-amber-400 shrink-0" />
                          )}
                        </div>
                      </div>

                      <div className="p-5 space-y-3">
                        <p className="text-xs text-[#6B7280] student-dark:text-slate-300 leading-relaxed line-clamp-2">
                          {reward.description}
                        </p>

                        <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 space-y-1 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/60 tabular-nums">
                          <div className="flex justify-between">
                            <span>Stok Durumu</span>
                            <strong className={outOfStock ? 'text-[#DC2626] student-dark:text-rose-400' : 'text-[#111827] student-dark:text-white'}>
                              {outOfStock ? 'Tükendi' : `${reward.stock} adet`}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span>Tanımlayan Koç</span>
                            <strong className="text-[#111827] student-dark:text-white">{reward.created_by_coach}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span>Öğrenci Sınırı</span>
                            <strong className="text-[#111827] student-dark:text-white">
                              {usedClaims} / {reward.per_student_limit} talep
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-5 pt-0 space-y-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailReward(reward)}
                          className="min-h-[40px] px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] student-dark:hover:bg-slate-800 border border-[#E5E7EB] student-dark:border-slate-700/70 text-[#111827] student-dark:text-white font-semibold text-xs transition flex items-center gap-1.5"
                        >
                          <Info className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
                          Detay
                        </button>
                        <button
                          type="button"
                          disabled={disabled || requestingRewardId === reward.id}
                          onClick={() => void handleRequest(reward)}
                          className={`flex-1 min-h-[40px] py-2.5 px-3 rounded-xl font-semibold text-xs transition flex items-center justify-center gap-1.5 ${
                            disabled || requestingRewardId === reward.id
                              ? 'bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#6B7280] student-dark:text-slate-500 cursor-not-allowed border border-[#E5E7EB] student-dark:border-slate-700/60'
                              : 'bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950'
                          }`}
                        >
                          {requestingRewardId === reward.id ? (
                            'İşleniyor...'
                          ) : outOfStock ? (
                            'Stok Tükendi'
                          ) : expired ? (
                            'Süresi Doldu'
                          ) : limitReached ? (
                            'Talep Sınırına Ulaşıldı'
                          ) : missingXp > 0 ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span className="tabular-nums">{missingXp} XP Eksik</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-3.5 h-3.5" />
                              Ödül Talep Et
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* My Claims History */
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden">
          <div className="p-5 border-b border-[#E5E7EB] student-dark:border-slate-700/60">
            <h4 className="font-bold text-base text-[#111827] student-dark:text-white">Ödül Talep Geçmişim</h4>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
              Bekleyen taleplerinizi iptal ettiğinizde bloke edilen XP tutarı anında iade edilir.
            </p>
          </div>

          {studentClaims.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6B7280] student-dark:text-slate-400">
              Henüz oluşturulmuş bir ödül talebiniz yok.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] student-dark:divide-slate-700/60">
              {studentClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400">
                      <span>{claim.reward_category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(claim.requested_at).toLocaleDateString('tr-TR')}</span>
                    </div>
                    <h5 className="font-bold text-sm sm:text-base text-[#111827] student-dark:text-white">
                      {claim.reward_title}
                    </h5>
                    {claim.coach_note && (
                      <p className="text-xs text-[#6B7280] student-dark:text-slate-400">Koç Notu: {claim.coach_note}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-bold text-[#D97706] student-dark:text-amber-300 tabular-nums">
                      {claim.xp_locked} XP
                    </span>
                    <span
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        claim.status === 'Tamamlandı'
                          ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-300'
                          : claim.status === 'Reddedildi' || claim.status === 'İptal edildi'
                          ? 'bg-[#FEF2F2] student-dark:bg-rose-500/15 text-[#DC2626] student-dark:text-rose-300'
                          : claim.status === 'Onaylandı' || claim.status === 'Teslim bekliyor'
                          ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-300'
                          : 'bg-[#FFFBEB] student-dark:bg-amber-500/15 text-[#D97706] student-dark:text-amber-300'
                      }`}
                    >
                      {claim.status}
                    </span>
                    {claim.status === 'Bekliyor' && (
                      <button
                        type="button"
                        disabled={cancelingClaimId === claim.id}
                        onClick={() => handleCancelClaimClick(claim.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#F3F4F6] student-dark:bg-[#1D2742] hover:bg-[#E5E7EB] student-dark:hover:bg-slate-800 disabled:opacity-60 text-xs font-semibold text-[#111827] student-dark:text-white flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />{' '}
                        {cancelingClaimId === claim.id ? 'İptal Ediliyor...' : 'İptal Et'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reward Detail Modal */}
      {detailReward && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-4">
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl max-w-md w-full border border-[#E5E7EB] student-dark:border-slate-700/70 shadow-2xl overflow-hidden">
            <div className="p-5 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-white flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">{detailReward.category}</div>
                <h4 className="font-bold text-lg mt-0.5">{detailReward.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setDetailReward(null)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] student-dark:bg-[#131B2E] hover:bg-[#E5E7EB] student-dark:hover:bg-slate-800 text-[#6B7280] student-dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <p className="text-[#6B7280] student-dark:text-slate-300 text-xs leading-relaxed">{detailReward.description}</p>

              <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-4 border border-[#E5E7EB] student-dark:border-slate-700/60 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Gerekli XP Bedeli</span>
                  <strong className="text-[#D97706] student-dark:text-amber-300 tabular-nums">{detailReward.xp_cost} XP</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Kalan Stok</span>
                  <strong className="text-[#111827] student-dark:text-white tabular-nums">{detailReward.stock} adet</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280] student-dark:text-slate-400">Tanımlayan Koç</span>
                  <strong className="text-[#111827] student-dark:text-white">{detailReward.created_by_coach}</strong>
                </div>
                {detailReward.end_date && (
                  <div className="flex justify-between">
                    <span className="text-[#6B7280] student-dark:text-slate-400">Son Geçerlilik Tarihi</span>
                    <strong className="text-[#111827] student-dark:text-white">{detailReward.end_date}</strong>
                  </div>
                )}
              </div>

              <div className="text-xs bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 rounded-xl p-3 text-[#111827] student-dark:text-slate-200">
                <div className="font-semibold text-[#0F766E] student-dark:text-sky-400 mb-0.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Talep Koşulları
                </div>
                {detailReward.terms}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDetailReward(null)}
                  className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 font-semibold text-xs"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  disabled={
                    requestingRewardId === detailReward.id ||
                    student.xp < detailReward.xp_cost ||
                    detailReward.stock <= 0 ||
                    isExpired(detailReward) ||
                    countClaimsForReward(detailReward.id) >= detailReward.per_student_limit
                  }
                  onClick={() => void handleRequest(detailReward)}
                  className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 disabled:bg-[#F3F4F6] student-dark:disabled:bg-[#1D2742] disabled:text-[#6B7280] student-dark:disabled:text-slate-500 text-white student-dark:text-slate-950 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {requestingRewardId === detailReward.id ? 'İşleniyor...' : 'Talep Oluştur'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
