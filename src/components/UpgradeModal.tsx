import { Lock, Sparkles, ArrowRight, X, ShieldAlert, AlertTriangle } from 'lucide-react';
import {
  BILLING_TERM_OPTIONS,
  DEFAULT_SUBSCRIPTION_PLANS,
  FEATURE_METADATA,
  FeatureAccessResult,
  formatPlanPrice,
  getPlanTermPricingBreakdown,
} from '../services/featureGate';

interface UpgradeModalProps {
  accessResult: FeatureAccessResult | null;
  isDemoSession?: boolean;
  onClose: () => void;
  onGoToPackages: () => void;
}

export function UpgradeModal({
  accessResult,
  isDemoSession = false,
  onClose,
  onGoToPackages,
}: UpgradeModalProps) {
  if (!accessResult) return null;

  const hasLimit =
    typeof accessResult.limit === 'number' && typeof accessResult.usage === 'number';
  const pct =
    hasLimit && accessResult.limit! > 0
      ? Math.min(100, Math.round((accessResult.usage! / accessResult.limit!) * 100))
      : 0;

  const recommendedPlanKey = FEATURE_METADATA[accessResult.featureKey]?.recommendedPlanKey;
  const recommendedPlan = DEFAULT_SUBSCRIPTION_PLANS.find(
    (p) => p.plan_key === recommendedPlanKey
  );

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#111827]/45 backdrop-blur-xs p-4 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-modal-title"
        className="w-full max-w-lg bg-white rounded-3xl border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto"
      >
        <div className="bg-[#F9FAFB] border-b border-[#E5E7EB] p-6 text-[#111827] relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Modalı Kapat"
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280] flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-[#0F766E] mb-2">
            <Lock className="w-3.5 h-3.5 text-[#D97706]" />
            Paket Özelliği / Kapasite Sınırı
          </div>
          <h3 id="upgrade-modal-title" className="text-xl font-extrabold leading-snug text-[#111827]">
            {accessResult.featureTitle}
          </h3>
          <p className="text-xs text-[#6B7280] mt-1.5 leading-relaxed">
            {accessResult.featureDescription}
          </p>
        </div>

        <div className="p-6 space-y-4">
          {accessResult.expiredFallback && (
            <div className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <div>
                Önceki paketinizin süresi dolduğu için hesabınız verileriniz silinmeden{' '}
                <strong>{accessResult.currentPlan.name}</strong> planına geçirildi.
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
              <div className="text-[#6B7280] font-medium">Mevcut Paketiniz</div>
              <div className="font-bold text-[#111827] mt-1">{accessResult.currentPlan.name}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4]">
              <div className="text-[#0F766E] font-medium">Önerilen Paket</div>
              <div className="font-bold text-[#111827] mt-1 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                {accessResult.requiredPlanLabel}
              </div>
            </div>
          </div>

          {recommendedPlan && (
            <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
              <div className="text-[11px] font-bold text-[#111827]">
                {recommendedPlan.name} — 1 / 3 / 6 / 12 Aylık Seçenekler
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                {BILLING_TERM_OPTIONS.map((term) => {
                  const bd = getPlanTermPricingBreakdown(recommendedPlan, term);
                  return (
                    <div
                      key={term}
                      className={`p-2 rounded-xl border ${
                        term === 12
                          ? 'bg-[#F0FDFA] border-[#99F6E4]'
                          : 'bg-white border-[#E5E7EB]'
                      }`}
                    >
                      <div className="font-bold text-[#111827]">
                        {term === 1 ? '1 Aylık' : `${term} Aylık`}
                      </div>
                      <div className="font-extrabold text-[#0F766E] mt-0.5">
                        {formatPlanPrice(bd.totalPrice, recommendedPlan.currency)}
                      </div>
                      <div className="text-[10px] text-[#6B7280]">
                        ≈ {formatPlanPrice(bd.monthlyEquivalent, recommendedPlan.currency)}/ay
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hasLimit && (
            <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#6B7280]">Kullanım Durumu</span>
                <span className="text-[#111827] tabular-nums">
                  {accessResult.usage} / {accessResult.limit}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#E5E7EB] overflow-hidden">
                <div
                  className="h-full bg-[#0F766E] rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {accessResult.reason && (
            <p className="text-xs text-[#6B7280] leading-relaxed">{accessResult.reason}</p>
          )}

          {isDemoSession && (
            <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[11px] text-[#6B7280] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <span>
                Demo oturumunda gerçek abonelik satın alma ve ödeme işlemi yapılamaz. Gerçek bir
                hesapla kayıt olarak paket yükseltme talebi oluşturabilirsiniz.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToPackages();
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs flex items-center justify-center gap-2 transition"
            >
              Paketleri İncele ve Yükselt
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-3 px-4 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280] font-semibold text-xs transition"
            >
              Kapat
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
