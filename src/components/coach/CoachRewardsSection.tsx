import { useState, useEffect } from 'react';
import {
  Plus,
  CheckCircle2,
  XCircle,
  Truck,
  Edit3,
  Power,
  X,
  Eye,
  AlertTriangle,
  Database,
  Trash2,
  Archive,
  RotateCcw,
  History,
} from 'lucide-react';
import {
  RewardCategory,
  RewardClaim,
  RewardClaimStatus,
  RewardItem,
  StudentProfile,
} from '../../types';
import {
  PersistResult,
  RewardSafeMutationResult,
  SafeDeleteResult,
} from '../../services/supabasePersistence';

interface CoachRewardsSectionProps {
  student: StudentProfile;
  coachName: string;
  rewards: RewardItem[];
  claims: RewardClaim[];
  rewardsError?: string | null;
  schemaAvailable?: boolean;
  activeSubTab?: 'catalog' | 'claims';
  onSubTabChange?: (tab: 'catalog' | 'claims') => void;
  externalCreateTrigger?: boolean;
  onConsumeCreateTrigger?: () => void;
  onSaveReward: (
    reward: RewardItem
  ) => Promise<PersistResult<RewardItem>> | PersistResult<RewardItem> | void;
  onToggleRewardActive: (
    rewardId: string
  ) => Promise<PersistResult<RewardItem>> | PersistResult<RewardItem> | void;
  onArchiveReward?: (reward: RewardItem) => Promise<RewardSafeMutationResult>;
  onRestoreReward?: (reward: RewardItem) => Promise<RewardSafeMutationResult>;
  onDeleteReward?: (reward: RewardItem) => Promise<RewardSafeMutationResult>;
  onProcessClaim: (
    claimId: string,
    nextStatus: RewardClaimStatus,
    coachNote?: string
  ) => Promise<PersistResult> | PersistResult | void;
  onDeleteClaim?: (claimId: string) => Promise<SafeDeleteResult>;
}

const REWARD_ICON_OPTIONS: Array<{ key: string; label: string; symbol: string }> = [
  { key: 'award', label: 'Kupa', symbol: '🏆' },
  { key: 'gift', label: 'Hediye', symbol: '🎁' },
  { key: 'book', label: 'Kitap', symbol: '📚' },
  { key: 'coffee', label: 'Kahve', symbol: '☕' },
  { key: 'star', label: 'Yıldız', symbol: '⭐' },
  { key: 'gamepad', label: 'Oyun', symbol: '🎮' },
  { key: 'headphones', label: 'Müzik', symbol: '🎧' },
  { key: 'compass', label: 'Hedef', symbol: '🧭' },
];

export function resolveRewardIconSymbol(icon?: string): string {
  const found = REWARD_ICON_OPTIONS.find((opt) => opt.key === icon || opt.symbol === icon);
  return found ? found.symbol : '🏆';
}

const REWARD_CATEGORIES: Exclude<RewardCategory, 'Tümü'>[] = [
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

export function CoachRewardsSection({
  student,
  coachName,
  rewards,
  claims,
  rewardsError = null,
  schemaAvailable = false,
  activeSubTab,
  onSubTabChange,
  externalCreateTrigger,
  onConsumeCreateTrigger,
  onSaveReward,
  onToggleRewardActive,
  onArchiveReward,
  onRestoreReward,
  onDeleteReward,
  onProcessClaim,
  onDeleteClaim,
}: CoachRewardsSectionProps) {
  const [internalSubTab, setInternalSubTab] = useState<'catalog' | 'claims'>('claims');
  const currentSubTab = activeSubTab ?? internalSubTab;
  const setCurrentSubTab = (tab: 'catalog' | 'claims') => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };

  const [showRewardModal, setShowRewardModal] = useState(Boolean(externalCreateTrigger));
  const [editingReward, setEditingReward] = useState<RewardItem | null>(null);
  const [rwTitle, setRwTitle] = useState('');
  const [rwDesc, setRwDesc] = useState('');
  const [rwImage, setRwImage] = useState('');
  const [rwIcon, setRwIcon] = useState('award');
  const [rwActive, setRwActive] = useState(true);
  const [rwCategory, setRwCategory] = useState<Exclude<RewardCategory, 'Tümü'>>('Birebir Koçluk');
  const [rwXpCost, setRwXpCost] = useState('400');
  const [rwStock, setRwStock] = useState('5');
  const [rwLimit, setRwLimit] = useState('1');
  const [rwTerms, setRwTerms] = useState('Koç onayının ardından 3 iş günü içinde teslim edilir.');
  const [rwVisibility, setRwVisibility] = useState<'all' | 'assigned'>('all');
  const [rwStartDate, setRwStartDate] = useState('');
  const [rwEndDate, setRwEndDate] = useState('');

  const [catalogFilter, setCatalogFilter] = useState<'active' | 'passive' | 'archived'>('active');
  const [claimFilter, setClaimFilter] = useState<'ALL' | RewardClaimStatus>('ALL');
  const [claimNoteDrafts, setClaimNoteDrafts] = useState<Record<string, string>>({});
  const [rejectionErrors, setRejectionErrors] = useState<Record<string, string>>({});
  const [processingClaimId, setProcessingClaimId] = useState<string | null>(null);
  const [togglingRewardId, setTogglingRewardId] = useState<string | null>(null);
  const [mutatingRewardId, setMutatingRewardId] = useState<string | null>(null);
  const [confirmDeleteReward, setConfirmDeleteReward] = useState<RewardItem | null>(null);
  const [deleteRewardError, setDeleteRewardError] = useState<string | null>(null);
  const [savingReward, setSavingReward] = useState(false);
  const [saveRewardError, setSaveRewardError] = useState<string | null>(null);
  const [inspectClaim, setInspectClaim] = useState<RewardClaim | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [confirmDeleteClaim, setConfirmDeleteClaim] = useState<RewardClaim | null>(null);
  const [deletingClaimId, setDeletingClaimId] = useState<string | null>(null);
  const [deleteClaimError, setDeleteClaimError] = useState<string | null>(null);

  const handleConfirmDeleteClaim = async () => {
    if (!confirmDeleteClaim || !onDeleteClaim) return;
    setDeletingClaimId(confirmDeleteClaim.id);
    setDeleteClaimError(null);
    const res = await onDeleteClaim(confirmDeleteClaim.id);
    setDeletingClaimId(null);
    if (!res.ok) {
      setDeleteClaimError(res.error || 'Ödül talebi kalıcı olarak silinemedi.');
      return;
    }
    setFeedbackBanner(`"${confirmDeleteClaim.reward_title}" ödül talebi kalıcı olarak silindi.`);
    setConfirmDeleteClaim(null);
    setTimeout(() => setFeedbackBanner(null), 4500);
  };

  useEffect(() => {
    if (externalCreateTrigger) {
      setCurrentSubTab('catalog');
      setSaveRewardError(null);
      setShowRewardModal(true);
      onConsumeCreateTrigger?.();
    }
  }, [externalCreateTrigger, onConsumeCreateTrigger]);

  const openCreateReward = () => {
    setEditingReward(null);
    setRwTitle('');
    setRwDesc('');
    setRwImage('');
    setRwIcon('award');
    setRwActive(true);
    setRwCategory('Birebir Koçluk');
    setRwXpCost('400');
    setRwStock('5');
    setRwLimit('1');
    setRwTerms('Koç onayının ardından 3 iş günü içinde teslim edilir.');
    setRwVisibility('all');
    setRwStartDate('');
    setRwEndDate('');
    setSaveRewardError(null);
    setShowRewardModal(true);
  };

  const openEditReward = (r: RewardItem) => {
    setEditingReward(r);
    setRwTitle(r.title);
    setRwDesc(r.description);
    setRwImage(r.image || '');
    setRwIcon(r.icon || 'award');
    setRwActive(Boolean(r.active));
    setRwCategory(r.category);
    setRwXpCost(String(r.xp_cost));
    setRwStock(String(r.stock));
    setRwLimit(String(r.per_student_limit));
    setRwTerms(r.terms);
    setRwVisibility(r.visible_to_students === 'all' ? 'all' : 'assigned');
    setRwStartDate(r.start_date || '');
    setRwEndDate(r.end_date || '');
    setSaveRewardError(null);
    setShowRewardModal(true);
  };

  const handleSubmitReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rwTitle.trim() || savingReward) return;
    setSavingReward(true);
    setSaveRewardError(null);
    setErrorBanner(null);

    const parsedXp = parseInt(rwXpCost, 10);
    const parsedStock = parseInt(rwStock, 10);
    const parsedLimit = parseInt(rwLimit, 10);
    if (Number.isNaN(parsedXp) || parsedXp < 0 || Number.isNaN(parsedStock) || parsedStock < 0) {
      setSaveRewardError('XP bedeli ve stok değerleri geçerli sıfır veya pozitif sayı olmalıdır.');
      setSavingReward(false);
      return;
    }

    const item: RewardItem = {
      id: editingReward ? editingReward.id : `rw-${Date.now()}`,
      coach_id: editingReward?.coach_id,
      title: rwTitle.trim(),
      description: rwDesc.trim() || 'Akademik koçluk destek ödülü.',
      icon: rwIcon,
      image: rwImage.trim() || undefined,
      xp_cost: Math.max(50, parsedXp || 200),
      category: rwCategory,
      stock: Math.max(0, parsedStock || 0),
      per_student_limit: Math.max(1, parsedLimit || 1),
      active: rwActive,
      start_date: rwStartDate || undefined,
      end_date: rwEndDate || undefined,
      terms: rwTerms.trim() || 'Koç onayına tabidir.',
      created_by_coach: coachName,
      visible_to_students: rwVisibility === 'all' ? 'all' : [student.id],
    };

    try {
      const res = await Promise.resolve(onSaveReward(item));
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        setSaveRewardError(
          res.error || 'Ödül veritabanına kaydedilemedi. Formdaki bilgileriniz korundu.'
        );
        return;
      }
      setShowRewardModal(false);
      setFeedbackBanner(`"${item.title}" ödülü veritabanına kaydedildi.`);
      setTimeout(() => {
        setFeedbackBanner(null);
      }, 3500);
    } catch {
      setSaveRewardError('Ödül kaydı sırasında beklenmeyen bir hata oluştu.');
    } finally {
      setSavingReward(false);
    }
  };

  const handleToggleActiveClick = async (rwId: string) => {
    if (togglingRewardId) return;
    setTogglingRewardId(rwId);
    setErrorBanner(null);
    try {
      const res = await Promise.resolve(onToggleRewardActive(rwId));
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        setErrorBanner(res.error || 'Ödül durumu güncellenemedi.');
      }
    } finally {
      setTogglingRewardId(null);
    }
  };

  const handleArchiveRewardClick = async (rw: RewardItem) => {
    if (!onArchiveReward || mutatingRewardId) return;
    setMutatingRewardId(rw.id);
    setErrorBanner(null);
    try {
      const res = await onArchiveReward(rw);
      if (!res.ok) {
        setErrorBanner(res.error || 'Ödül arşivlenemedi.');
        return;
      }
      setFeedbackBanner(
        `"${rw.title}" ödülü güvenli şekilde arşivlendi. Geçmiş talepler korundu.`
      );
      setTimeout(() => setFeedbackBanner(null), 4500);
    } finally {
      setMutatingRewardId(null);
    }
  };

  const handleRestoreRewardClick = async (rw: RewardItem) => {
    if (!onRestoreReward || mutatingRewardId) return;
    setMutatingRewardId(rw.id);
    setErrorBanner(null);
    try {
      const res = await onRestoreReward(rw);
      if (!res.ok) {
        setErrorBanner(res.error || 'Ödül arşivden çıkarılamadı.');
        return;
      }
      setFeedbackBanner(`"${rw.title}" ödülü arşivden çıkarıldı ve aktif kataloğa alındı.`);
      setTimeout(() => setFeedbackBanner(null), 4500);
    } finally {
      setMutatingRewardId(null);
    }
  };

  const handleConfirmDeleteReward = async () => {
    if (!confirmDeleteReward || !onDeleteReward || mutatingRewardId) return;
    setMutatingRewardId(confirmDeleteReward.id);
    setDeleteRewardError(null);
    setErrorBanner(null);
    try {
      const res = await onDeleteReward(confirmDeleteReward);
      if (!res.ok) {
        setDeleteRewardError(res.error || 'Ödül silme işlemi tamamlanamadı.');
        return;
      }
      const title = confirmDeleteReward.title;
      setConfirmDeleteReward(null);
      if (res.action === 'archived') {
        setFeedbackBanner(
          `Bu ödülün geçmiş talebi bulunduğu için güvenli şekilde arşivlendi ("${title}").`
        );
      } else {
        setFeedbackBanner(`"${title}" ödülü veritabanından kalıcı olarak silindi.`);
      }
      setTimeout(() => setFeedbackBanner(null), 5000);
    } finally {
      setMutatingRewardId(null);
    }
  };

  const activeRewardsCount = rewards.filter((r) => r.active && !r.archived && !r.deleted_at).length;
  const passiveRewardsCount = rewards.filter((r) => !r.active && !r.archived && !r.deleted_at).length;
  const archivedRewardsCount = rewards.filter((r) => Boolean(r.archived || r.deleted_at)).length;

  const filteredCatalogRewards = rewards.filter((r) => {
    const isArch = Boolean(r.archived || r.deleted_at);
    if (catalogFilter === 'archived') return isArch;
    if (catalogFilter === 'passive') return !isArch && !r.active;
    return !isArch && r.active;
  });

  const filteredClaims = claims.filter((c) => claimFilter === 'ALL' || c.status === claimFilter);

  const handleClaimAction = async (
    claim: RewardClaim,
    nextStatus: RewardClaimStatus,
    defaultApproveNote: string
  ) => {
    if (
      processingClaimId === claim.id ||
      claim.status === 'Tamamlandı' ||
      claim.status === 'Reddedildi' ||
      claim.status === 'İptal edildi'
    ) {
      return;
    }

    const trimmedDraft = (claimNoteDrafts[claim.id] || '').trim();
    if (nextStatus === 'Reddedildi' && !trimmedDraft) {
      setRejectionErrors((prev) => ({
        ...prev,
        [claim.id]: 'Reddetme işlemi için lütfen koç gerekçesini yazın (zorunlu).',
      }));
      return;
    }

    setRejectionErrors((prev) => {
      if (!prev[claim.id]) return prev;
      const next = { ...prev };
      delete next[claim.id];
      return next;
    });
    setProcessingClaimId(claim.id);
    setErrorBanner(null);
    try {
      const res = await Promise.resolve(
        onProcessClaim(claim.id, nextStatus, trimmedDraft || defaultApproveNote)
      );
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        setErrorBanner(res.error || 'Ödül talebi durumu güncellenemedi.');
        return;
      }
      if (inspectClaim?.id === claim.id) {
        setInspectClaim(null);
      }
      setFeedbackBanner(`Talep durumu "${nextStatus}" olarak güncellendi.`);
      setTimeout(() => setFeedbackBanner(null), 3500);
    } finally {
      setProcessingClaimId((curr) => (curr === claim.id ? null : curr));
    }
  };

  return (
    <div className="space-y-6">
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#111827]">
          <Database className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Ödül Ekonomisi Notu:</span> Altın harcama ekonomisi henüz veritabanında tanımlı olmadığından ödül bedelleri mevcut XP ekonomisi üzerinden işlenir; kalıcı çok kullanıcılı ödül/talep kayıtları için Supabase tabloları gerekir.
          </div>
        </div>
      )}

      {(rewardsError || errorBanner) && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 text-xs font-medium text-[#DC2626] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorBanner || rewardsError}</span>
          </div>
          {errorBanner && (
            <button type="button" onClick={() => setErrorBanner(null)}>
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {feedbackBanner && (
        <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-xl p-3.5 text-xs font-medium text-[#0F766E] flex items-center justify-between">
          <span>{feedbackBanner}</span>
          <button type="button" onClick={() => setFeedbackBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-tab Switcher: Ödül Mağazası vs Ödül Talepleri */}
      <div className="bg-white p-1.5 rounded-2xl border border-[#E5E7EB] inline-flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setCurrentSubTab('catalog')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
            currentSubTab === 'catalog'
              ? 'bg-[#0F766E] text-white'
              : 'text-[#6B7280] hover:bg-[#F9FAFB]'
          }`}
        >
          Ödül Mağazası ({rewards.length})
        </button>
        <button
          type="button"
          onClick={() => setCurrentSubTab('claims')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
            currentSubTab === 'claims'
              ? 'bg-[#0F766E] text-white'
              : 'text-[#6B7280] hover:bg-[#F9FAFB]'
          }`}
        >
          Ödül Talepleri ({claims.filter((c) => c.status === 'Bekliyor').length} Bekleyen)
        </button>
      </div>

      {/* Claims Management */}
      {currentSubTab === 'claims' && (
      <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-5 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-base text-[#111827]">Öğrenci Ödül Talepleri</h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Onaylanan talepler teslimat sürecine geçer; reddedilen veya iptal edilen taleplerde bloke XP otomatik iade edilir. Aynı talep ikinci kez işlenmez.
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              ['ALL', 'Bekliyor', 'Onaylandı', 'Teslim bekliyor', 'Tamamlandı', 'Reddedildi', 'İptal edildi'] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setClaimFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                  claimFilter === st
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-[#F3F4F6] text-[#6B7280] hover:bg-[#E5E7EB]'
                }`}
              >
                {st === 'ALL' ? `Tümü (${claims.length})` : st}
              </button>
            ))}
          </div>
        </div>

        {filteredClaims.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6B7280]">
            Bu filtrede öğrenci ödül talebi bulunmuyor.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {filteredClaims.map((claim) => {
              const isTerminal =
                claim.status === 'Tamamlandı' ||
                claim.status === 'Reddedildi' ||
                claim.status === 'İptal edildi';
              return (
                <div
                  key={claim.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                      <span className="font-semibold text-[#111827]">{claim.student_name}</span>
                      <span>·</span>
                      <span>{claim.reward_category}</span>
                      <span>·</span>
                      <span className="font-bold text-[#D97706] tabular-nums">
                        {claim.xp_locked} XP
                      </span>
                    </div>
                    <h5 className="font-bold text-sm sm:text-base text-[#111827]">
                      {claim.reward_title}
                    </h5>

                    {!isTerminal && (
                      <div className="mt-2 space-y-1">
                        <input
                          type="text"
                          value={claimNoteDrafts[claim.id] ?? claim.coach_note ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setClaimNoteDrafts((prev) => ({ ...prev, [claim.id]: val }));
                            if (val.trim() && rejectionErrors[claim.id]) {
                              setRejectionErrors((prev) => {
                                const next = { ...prev };
                                delete next[claim.id];
                                return next;
                              });
                            }
                          }}
                          placeholder="Teslimat notu veya red gerekçesi (red için zorunlu)..."
                          className={`w-full max-w-md px-3 py-1.5 rounded-lg bg-[#F9FAFB] border text-[#111827] text-xs focus:outline-none ${
                            rejectionErrors[claim.id]
                              ? 'border-[#DC2626] focus:border-[#DC2626]'
                              : 'border-[#E5E7EB] focus:border-[#0F766E]'
                          }`}
                        />
                        {rejectionErrors[claim.id] && (
                          <p className="text-[11px] font-medium text-[#DC2626]">
                            {rejectionErrors[claim.id]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setInspectClaim(claim)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs font-semibold flex items-center gap-1 hover:bg-[#F3F4F6]"
                    >
                      <Eye className="w-3.5 h-3.5" /> İncele
                    </button>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        claim.status === 'Tamamlandı'
                          ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]'
                          : claim.status === 'Reddedildi' || claim.status === 'İptal edildi'
                          ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                          : 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
                      }`}
                    >
                      {claim.status}
                    </span>

                    {claim.status === 'Bekliyor' && (
                      <>
                        <button
                          type="button"
                          disabled={processingClaimId === claim.id}
                          onClick={() =>
                            handleClaimAction(
                              claim,
                              'Onaylandı',
                              'Talep koç tarafından onaylandı.'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Onayla
                        </button>
                        <button
                          type="button"
                          disabled={processingClaimId === claim.id}
                          onClick={() =>
                            handleClaimAction(
                              claim,
                              'Reddedildi',
                              ''
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-60 text-[#DC2626] border border-[#FECACA] text-xs font-semibold flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reddet & İade
                        </button>
                      </>
                    )}

                    {(claim.status === 'Onaylandı' || claim.status === 'Teslim bekliyor') && (
                      <button
                        type="button"
                        disabled={processingClaimId === claim.id}
                        onClick={() =>
                          handleClaimAction(
                            claim,
                            'Tamamlandı',
                            'Ödül öğrenciye teslim edildi.'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <Truck className="w-3.5 h-3.5" /> Teslim Edildi İşaretle
                      </button>
                    )}

                    {onDeleteClaim && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteClaimError(null);
                          setConfirmDeleteClaim(claim);
                        }}
                        title="Ödül Talebini Kalıcı Olarak Sil"
                        aria-label="Ödül Talebini Kalıcı Olarak Sil"
                        className="px-2.5 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] text-xs font-semibold flex items-center gap-1 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Sil
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Catalog Management */}
      {currentSubTab === 'catalog' && (
      <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-5 border-b border-[#E5E7EB] flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-base text-[#111827]">Ödül Kataloğu Yönetimi</h4>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Yeni ödül ekleyin; geçmiş talebi olan ödülleri güvenle arşivleyin veya kullanılmayanları silin.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateReward}
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Yeni Ödül Oluştur
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'active', label: `Aktif (${activeRewardsCount})` },
                { id: 'passive', label: `Pasif (${passiveRewardsCount})` },
                { id: 'archived', label: `Arşivlenenler (${archivedRewardsCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCatalogFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition tabular-nums whitespace-nowrap ${
                  catalogFilter === f.id
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] hover:text-[#172B3A]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#E5E7EB]">
          {filteredCatalogRewards.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#6B7280]">
              {rewardsError
                ? 'Ödül kataloğu veritabanından yüklenemedi.'
                : catalogFilter === 'archived'
                ? 'Arşivlenmiş bir ödül bulunmuyor.'
                : catalogFilter === 'passive'
                ? 'Pasif durumda ödül bulunmuyor.'
                : 'Aktif ödül bulunmuyor. "Yeni Ödül Oluştur" ile ilk ödülünüzü ekleyin.'}
            </div>
          ) : (
            filteredCatalogRewards.map((rw) => {
              const isArchived = Boolean(rw.archived || rw.deleted_at);
              const rewardClaimCount = claims.filter((c) => c.reward_id === rw.id).length;
              return (
              <div
                key={rw.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {rw.image ? (
                    <img
                      src={rw.image}
                      alt={rw.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border border-[#E5E7EB] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center text-xl shrink-0">
                      {resolveRewardIconSymbol(rw.icon)}
                    </div>
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] tabular-nums">
                      <span className="font-semibold text-[#0F766E]">{rw.category}</span>
                      <span>·</span>
                      <span className="font-bold text-[#D97706]">{rw.xp_cost} XP</span>
                      <span>·</span>
                      <span>Stok: {rw.stock}</span>
                      <span>·</span>
                      <span>Limit: {rw.per_student_limit}/öğrenci</span>
                      {rewardClaimCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-[#172B3A]">
                            {rewardClaimCount} geçmiş talep
                          </span>
                        </>
                      )}
                    </div>
                    <h5 className="font-bold text-sm sm:text-base text-[#111827]">{rw.title}</h5>
                    <p className="text-xs text-[#6B7280]">{rw.description}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isArchived ? (
                    <>
                      {onRestoreReward && (
                        <button
                          type="button"
                          disabled={mutatingRewardId === rw.id}
                          onClick={() => void handleRestoreRewardClick(rw)}
                          className="px-3 py-1.5 rounded-lg bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {mutatingRewardId === rw.id ? 'İşleniyor...' : 'Arşivden Çıkar'}
                        </button>
                      )}
                      {rewardClaimCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setCurrentSubTab('claims')}
                          className="px-3 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#172B3A] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <History className="w-3.5 h-3.5 text-[#0F766E]" />
                          Talepleri Gör
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditReward(rw)}
                        className="px-3 py-1.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-semibold text-[#111827] flex items-center gap-1 hover:bg-[#F3F4F6] whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Düzenle
                      </button>
                      <button
                        type="button"
                        disabled={togglingRewardId === rw.id}
                        onClick={() => void handleToggleActiveClick(rw.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-60 whitespace-nowrap ${
                          rw.active
                            ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
                            : 'bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />{' '}
                        {togglingRewardId === rw.id ? 'Güncelleniyor...' : rw.active ? 'Aktif' : 'Pasif'}
                      </button>
                      {onArchiveReward && (
                        <button
                          type="button"
                          disabled={mutatingRewardId === rw.id}
                          onClick={() => void handleArchiveRewardClick(rw)}
                          className="px-3 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#64748B] hover:text-[#172B3A] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
                        >
                          <Archive className="w-3.5 h-3.5" /> Arşivle
                        </button>
                      )}
                    </>
                  )}

                  {onDeleteReward && (
                    <button
                      type="button"
                      disabled={mutatingRewardId === rw.id}
                      onClick={() => {
                        setDeleteRewardError(null);
                        setConfirmDeleteReward(rw);
                      }}
                      title="Ödülü Sil"
                      aria-label="Ödülü Sil"
                      className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-xs font-semibold text-[#DC2626] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Sil
                    </button>
                  )}
                </div>
              </div>
            );
            })
          )}
        </div>
      </div>
      )}

      {/* Reward Create/Edit Modal */}
      {showRewardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between shrink-0">
              <h4 className="font-bold text-base">
                {editingReward ? 'Ödülü Düzenle' : 'Yeni Ödül Oluştur'}
              </h4>
              <button
                type="button"
                onClick={() => setShowRewardModal(false)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitReward(e)} className="p-5 overflow-y-auto space-y-4 flex-1">
              {saveRewardError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#DC2626] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{saveRewardError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">Ödül Adı *</label>
                <input
                  type="text"
                  required
                  value={rwTitle}
                  onChange={(e) => setRwTitle(e.target.value)}
                  placeholder="Örn: Birebir Deneme Analizi Seansı"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">Açıklama</label>
                <textarea
                  rows={2}
                  value={rwDesc}
                  onChange={(e) => setRwDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] resize-none focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">Ödül İkonu</label>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {REWARD_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setRwIcon(opt.key)}
                      title={opt.label}
                      className={`py-2 rounded-xl border text-base flex flex-col items-center justify-center transition ${
                        rwIcon === opt.key
                          ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                          : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      <span>{opt.symbol}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Görsel Bağlantısı (Opsiyonel)
                </label>
                <input
                  type="url"
                  value={rwImage}
                  onChange={(e) => setRwImage(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Kategori</label>
                  <select
                    value={rwCategory}
                    onChange={(e) =>
                      setRwCategory(e.target.value as Exclude<RewardCategory, 'Tümü'>)
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    {REWARD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Görünürlük</label>
                  <select
                    value={rwVisibility}
                    onChange={(e) => setRwVisibility(e.target.value as 'all' | 'assigned')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="all">Tüm Bağlı Öğrenciler</option>
                    <option value="assigned">Yalnızca {student.full_name}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">XP Bedeli</label>
                  <input
                    type="number"
                    min={50}
                    value={rwXpCost}
                    onChange={(e) => setRwXpCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Stok</label>
                  <input
                    type="number"
                    min={0}
                    value={rwStock}
                    onChange={(e) => setRwStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Öğrenci Limiti
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={rwLimit}
                    onChange={(e) => setRwLimit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Başlangıç Tarihi
                  </label>
                  <input
                    type="date"
                    value={rwStartDate}
                    onChange={(e) => setRwStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Bitiş Tarihi
                  </label>
                  <input
                    type="date"
                    value={rwEndDate}
                    onChange={(e) => setRwEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Kullanım Koşulları
                </label>
                <input
                  type="text"
                  value={rwTerms}
                  onChange={(e) => setRwTerms(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#111827]">Katalogda Aktif</div>
                  <div className="text-[11px] text-[#6B7280]">
                    Aktif olmayan ödüller öğrencinin mağaza ekranında listelenmez.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={rwActive}
                  onChange={(e) => setRwActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
              </label>

              <div className="flex gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={savingReward}
                  onClick={() => setShowRewardModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] disabled:opacity-60 text-[#111827] font-semibold text-xs transition"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={savingReward}
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold text-xs transition"
                >
                  {savingReward ? 'Veritabanına Kaydediliyor...' : 'Ödülü Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Claim Modal */}
      {inspectClaim && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/75 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between">
              <h4 className="font-bold text-sm">Ödül Talebi Detay İnceleme</h4>
              <button
                type="button"
                onClick={() => setInspectClaim(null)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Öğrenci</span>
                  <strong className="text-[#111827]">{inspectClaim.student_name}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Ödül</span>
                  <strong className="text-[#111827]">{inspectClaim.reward_title}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Kategori</span>
                  <strong className="text-[#111827]">{inspectClaim.reward_category}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Bloke XP</span>
                  <strong className="text-[#B45309] tabular-nums">{inspectClaim.xp_locked} XP</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Durum</span>
                  <strong className="text-[#0F766E]">{inspectClaim.status}</strong>
                </div>
              </div>

              {inspectClaim.coach_note && (
                <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#111827]">
                  <strong>Koç Notu:</strong> {inspectClaim.coach_note}
                </div>
              )}

              {(inspectClaim.status === 'Tamamlandı' ||
                inspectClaim.status === 'Reddedildi' ||
                inspectClaim.status === 'İptal edildi') ? (
                <div className="flex items-center gap-1.5 text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] p-2.5 rounded-lg">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Sonuçlanmış talep üzerinde ikinci kez işlem yapılamaz.</span>
                </div>
              ) : (
                <div className="space-y-2.5 pt-2 border-t border-[#E5E7EB]">
                  <label className="block text-[11px] font-semibold text-[#111827]">
                    Koç Karar Notu / Red Gerekçesi
                  </label>
                  <input
                    type="text"
                    value={claimNoteDrafts[inspectClaim.id] ?? inspectClaim.coach_note ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setClaimNoteDrafts((prev) => ({ ...prev, [inspectClaim.id]: val }));
                      if (val.trim() && rejectionErrors[inspectClaim.id]) {
                        setRejectionErrors((prev) => {
                          const next = { ...prev };
                          delete next[inspectClaim.id];
                          return next;
                        });
                      }
                    }}
                    placeholder="Reddederken gerekçe yazılması zorunludur..."
                    className={`w-full px-3 py-2 rounded-lg bg-[#F9FAFB] border text-xs text-[#111827] focus:outline-none ${
                      rejectionErrors[inspectClaim.id]
                        ? 'border-[#DC2626] focus:border-[#DC2626]'
                        : 'border-[#E5E7EB] focus:border-[#0F766E]'
                    }`}
                  />
                  {rejectionErrors[inspectClaim.id] && (
                    <p className="text-[11px] font-medium text-[#DC2626]">
                      {rejectionErrors[inspectClaim.id]}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {inspectClaim.status === 'Bekliyor' && (
                      <>
                        <button
                          type="button"
                          disabled={processingClaimId === inspectClaim.id}
                          onClick={() =>
                            handleClaimAction(
                              inspectClaim,
                              'Onaylandı',
                              'Talep koç tarafından onaylandı.'
                            )
                          }
                          className="flex-1 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold transition"
                        >
                          Onayla
                        </button>
                        <button
                          type="button"
                          disabled={processingClaimId === inspectClaim.id}
                          onClick={() => handleClaimAction(inspectClaim, 'Reddedildi', '')}
                          className="flex-1 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-60 text-[#DC2626] border border-[#FECACA] text-xs font-semibold transition"
                        >
                          Reddet & İade
                        </button>
                      </>
                    )}
                    {(inspectClaim.status === 'Onaylandı' ||
                      inspectClaim.status === 'Teslim bekliyor') && (
                      <button
                        type="button"
                        disabled={processingClaimId === inspectClaim.id}
                        onClick={() =>
                          handleClaimAction(
                            inspectClaim,
                            'Tamamlandı',
                            'Ödül öğrenciye teslim edildi.'
                          )
                        }
                        className="w-full py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold transition"
                      >
                        Teslim Edildi İşaretle
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Permanent Claim Delete Confirmation Modal */}
      {confirmDeleteClaim && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-reward-claim-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="delete-reward-claim-title">Ödül Talebini Kalıcı Olarak Sil</span>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingClaimId)}
                onClick={() => setConfirmDeleteClaim(null)}
                className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
                <strong>&ldquo;{confirmDeleteClaim.reward_title}&rdquo;</strong> talebi ({confirmDeleteClaim.student_name}) veritabanından kalıcı olarak silinecektir.
                {(confirmDeleteClaim.status === 'Bekliyor' ||
                  confirmDeleteClaim.status === 'Onaylandı' ||
                  confirmDeleteClaim.status === 'Teslim bekliyor') &&
                  ` Talep henüz sonuçlanmadığı için bloke edilen ${confirmDeleteClaim.xp_locked} XP öğrencinin harcanabilir bakiyesine ve ödül stoğuna iade edilir.`}
              </p>
              {deleteClaimError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium">
                  {deleteClaimError}
                </div>
              )}
              <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={Boolean(deletingClaimId)}
                  onClick={() => setConfirmDeleteClaim(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingClaimId)}
                  onClick={() => void handleConfirmDeleteClaim()}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {deletingClaimId ? 'Siliniyor...' : 'Evet, Kalıcı Sil'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reward Safe Delete / Auto-Archive Confirmation Modal */}
      {confirmDeleteReward && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B3A]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-reward-item-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E2E8F0] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="delete-reward-item-title">Ödülü Sil / Arşivle</span>
              </div>
              <button
                type="button"
                disabled={mutatingRewardId === confirmDeleteReward.id}
                onClick={() => setConfirmDeleteReward(null)}
                className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {claims.some((c) => c.reward_id === confirmDeleteReward.id) ? (
                <p className="text-xs sm:text-sm text-[#172B3A] leading-relaxed">
                  <strong>&ldquo;{confirmDeleteReward.title}&rdquo;</strong> ödülüne ait geçmiş talep kayıtları bulunduğu için kalıcı silme yerine güvenli şekilde arşivlenecektir. Öğrenci mağazasından gizlenir, geçmiş talep ve XP kayıtları korunur.
                </p>
              ) : (
                <p className="text-xs sm:text-sm text-[#172B3A] leading-relaxed">
                  Bu ödül kalıcı olarak silinecek. Bu işlem geri alınamaz. Eğer veritabanında geçmiş bir talep kaydı tespit edilirse ödül otomatik olarak arşivlenir.
                </p>
              )}

              {deleteRewardError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium">
                  {deleteRewardError}
                </div>
              )}

              <div className="flex items-center gap-3 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  disabled={mutatingRewardId === confirmDeleteReward.id}
                  onClick={() => setConfirmDeleteReward(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#172B3A] text-xs font-semibold border border-[#E2E8F0] transition"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={mutatingRewardId === confirmDeleteReward.id}
                  onClick={() => void handleConfirmDeleteReward()}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {mutatingRewardId === confirmDeleteReward.id
                    ? 'Kontrol Ediliyor...'
                    : claims.some((c) => c.reward_id === confirmDeleteReward.id)
                    ? 'Güvenli Şekilde Arşivle'
                    : 'Evet, Onayla'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
