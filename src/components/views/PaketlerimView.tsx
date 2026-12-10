import { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Lock,
  Sparkles,
  Landmark,
  Copy,
  Check,
  Upload,
  FileText,
  Clock,
  AlertTriangle,
  XCircle,
  RefreshCw,
  ShieldAlert,
  ExternalLink,
  Crown,
  Calendar,
  GraduationCap,
  Package,
  MapPin,
  Truck,
} from 'lucide-react';
import {
  BillingTermMonths,
  CoachingBoxField,
  CommercialAddonId,
  CommercialBasePlanId,
  CommercialBillingTerm,
  CommercialServiceCatalog,
  ExamType,
  FeatureKey,
  LinkedCoachCoverage,
  PaymentRequest,
  PaymentRequestStatus,
  PaymentSettings,
  SubscriptionEntitlement,
  SubscriptionPlan,
  TutoringCreditWallet,
  UserRole,
  UserSubscription,
} from '../../types';
import {
  calculateCommercialQuote,
  DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  parseCommercialOrderSnapshot,
} from '../../config/commercialCatalog';
import {
  BILLING_TERM_META,
  BILLING_TERM_OPTIONS,
  COACH_COVERED_STUDENT_FEATURES,
  COACHING_BOX_FIELD_OPTIONS,
  DEFAULT_ENTITLEMENTS,
  FEATURE_METADATA,
  formatBillingPeriodLabel,
  formatPlanPrice,
  getAiDailyLimitForPlan,
  getPlanCategory,
  getPlanTermPricingBreakdown,
  getRoleTermDiscountSummary,
  mergeWithCanonicalPlans,
  resolveEffectivePlan,
} from '../../services/featureGate';
import {
  ALLOWED_RECEIPT_MIMES,
  createHavalePaymentRequest,
  createModularHavaleOrder,
  embedCoachingBoxMetaInNote,
  getPaymentReceiptSignedUrl,
  MAX_RECEIPT_BYTES,
  uploadPaymentReceiptFile,
} from '../../services/commercialService';

interface PaketlerimViewProps {
  user: any;
  activeRole: UserRole;
  userName: string;
  userEmail: string;
  isDemoSession: boolean;
  plans: SubscriptionPlan[];
  entitlements: SubscriptionEntitlement[];
  subscription: UserSubscription | null;
  linkedCoachCoverage?: LinkedCoachCoverage | null;
  paymentSettings: PaymentSettings;
  paymentRequests: PaymentRequest[];
  currentTaskCount: number;
  currentExamCount: number;
  currentActiveStudentsCount: number;
  commercialCatalog?: CommercialServiceCatalog;
  tutoringWallet?: TutoringCreditWallet | null;
  studentExamType?: ExamType;
  onRefreshCommercial: () => Promise<void>;
}

const STUDENT_FEATURE_KEYS: FeatureKey[] = [
  'student.advanced_analytics',
  'student.pdf_reports',
  'student.unlimited_tasks',
  'student.advanced_mock_analysis',
  'student.extended_evidence_storage',
  'student.advanced_curriculum_tracking',
  'student.ai_companion_chat',
  'student.pomodoro_advanced_stats',
  'student.character_studio',
  'student.advanced_cosmetics',
];

const COACH_FEATURE_KEYS: FeatureKey[] = [
  'coach.student_capacity',
  'coach.advanced_reports',
  'coach.bulk_student_management',
  'coach.meeting_evaluations',
  'coach.advanced_analytics',
  'coach.bulk_pdf_export',
  'coach.ai_planner',
  'coach.xp_topup_management',
];

function getStatusBadge(status: PaymentRequestStatus) {
  switch (status) {
    case 'awaiting_payment':
      return {
        label: 'Ödeme Bekleniyor',
        cls: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
        icon: <Clock className="w-3.5 h-3.5" />,
      };
    case 'under_review':
      return {
        label: 'Dekont İnceleniyor',
        cls: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
        icon: <FileText className="w-3.5 h-3.5" />,
      };
    case 'approved':
      return {
        label: 'Onaylandı · Aktif',
        cls: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
        icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      };
    case 'rejected':
      return {
        label: 'Reddedildi',
        cls: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
        icon: <XCircle className="w-3.5 h-3.5" />,
      };
    case 'refunded':
      return {
        label: 'İade Edildi',
        cls: 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB]',
        icon: <RefreshCw className="w-3.5 h-3.5" />,
      };
  }
}

export function PaketlerimView({
  user,
  activeRole,
  userName,
  userEmail,
  isDemoSession,
  plans,
  entitlements,
  subscription,
  linkedCoachCoverage = null,
  paymentSettings,
  paymentRequests,
  currentTaskCount,
  currentExamCount,
  currentActiveStudentsCount,
  commercialCatalog = DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  tutoringWallet = null,
  studentExamType = 'YKS',
  onRefreshCommercial,
}: PaketlerimViewProps) {
  const [termMonths, setTermMonths] = useState<BillingTermMonths>(3);
  const [boxField, setBoxField] = useState<CoachingBoxField>('SAY');
  const [boxShippingAddress, setBoxShippingAddress] = useState('');
  const [userNote, setUserNote] = useState('');
  const [busyPlanKey, setBusyPlanKey] = useState<string | null>(null);
  const [uploadingReqId, setUploadingReqId] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modular Student Configurator State
  const [modBasePlanId, setModBasePlanId] = useState<CommercialBasePlanId>('coaching_base');
  const [modWithMockAddon, setModWithMockAddon] = useState(false);
  const [modTutoringTier, setModTutoringTier] = useState<'none' | 'tutoring_4x50' | 'tutoring_8x50'>('none');
  const [modBillingTerm, setModBillingTerm] = useState<CommercialBillingTerm>('3m');
  const [modExamType, setModExamType] = useState<ExamType>(studentExamType);
  const [modBusy, setModBusy] = useState(false);

  const selectedModAddons = useMemo<CommercialAddonId[]>(() => {
    const list: CommercialAddonId[] = [];
    if (modWithMockAddon && modBasePlanId === 'coaching_base') {
      list.push('mock_club_addon');
    }
    if (modTutoringTier !== 'none') {
      list.push(modTutoringTier);
    }
    return list;
  }, [modWithMockAddon, modBasePlanId, modTutoringTier]);

  const modularQuote = useMemo(
    () =>
      calculateCommercialQuote({
        catalog: commercialCatalog,
        basePlanId: modBasePlanId,
        addonIds: selectedModAddons,
        billingTerm: modBillingTerm,
        examType: modExamType,
      }),
    [commercialCatalog, modBasePlanId, selectedModAddons, modBillingTerm, modExamType]
  );

  const effective = useMemo(
    () => resolveEffectivePlan(subscription, plans, activeRole),
    [subscription, plans, activeRole]
  );

  const mergedPlans = useMemo(() => mergeWithCanonicalPlans(plans), [plans]);

  const flagshipCoachingPlans = useMemo(
    () =>
      activeRole === 'student'
        ? mergedPlans
            .filter((p) => p.active && getPlanCategory(p) === 'coaching_box')
            .sort((a, b) => a.sort_order - b.sort_order)
        : [],
    [mergedPlans, activeRole]
  );

  const rolePlans = useMemo(
    () =>
      mergedPlans
        .filter((p) =>
          activeRole === 'coach'
            ? p.active && getPlanCategory(p) === 'coach'
            : p.active && getPlanCategory(p) === 'digital_student'
        )
        .sort((a, b) => a.sort_order - b.sort_order),
    [mergedPlans, activeRole]
  );

  const roleFeatureKeys = activeRole === 'coach' ? COACH_FEATURE_KEYS : STUDENT_FEATURE_KEYS;
  const ibanConfigured = Boolean(paymentSettings.iban && paymentSettings.iban.trim().length > 0);
  const coachCoversCoreFeatures = Boolean(
    activeRole === 'student' && linkedCoachCoverage?.hasPaidCoach
  );

  const handleCopy = (value: string, fieldKey: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedField(fieldKey);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleCreateRequest = async (plan: SubscriptionPlan) => {
    setFeedback(null);
    if (isDemoSession) {
      setFeedback({
        type: 'error',
        text: 'Demo oturumunda gerçek ödeme talebi oluşturulamaz. Gerçek hesabınızla giriş yapınız.',
      });
      return;
    }

    const pricing = getPlanTermPricingBreakdown(plan, termMonths);
    if (pricing.isFree || pricing.totalPrice === null || pricing.totalPrice <= 0) {
      setFeedback({
        type: 'error',
        text: 'Bu paket ve dönem için fiyat bilgisi henüz tanımlanmadığı için ödeme talebi açılamıyor.',
      });
      return;
    }

    if (!ibanConfigured) {
      setFeedback({
        type: 'error',
        text: 'Yönetici tarafından henüz IBAN tanımlanmadığı için Havale/EFT talebi başlatılamaz.',
      });
      return;
    }

    setBusyPlanKey(plan.plan_key);
    const effectiveNote =
      plan.plan_key === 'coaching_box'
        ? embedCoachingBoxMetaInNote(userNote, {
            boxField,
            shippingAddress: boxShippingAddress.trim() || undefined,
          })
        : userNote;
    const res = await createHavalePaymentRequest({
      userId: user.id,
      userEmail,
      userName,
      role: activeRole,
      plan,
      termMonths,
      userNote: effectiveNote,
    });
    setBusyPlanKey(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Ödeme talebi oluşturulamadı.' });
      return;
    }

    setUserNote('');
    setFeedback({
      type: 'success',
      text: `Havale/EFT ödeme talebiniz (${res.request?.reference_code} · ${BILLING_TERM_META[termMonths].shortLabel} · ${formatPlanPrice(
        pricing.totalPrice,
        plan.currency
      )}) oluşturuldu. Lütfen aşağıdaki banka hesabına transfer yapıp dekontunuzu yükleyiniz.`,
    });
    await onRefreshCommercial();
  };

  const handleCreateModularOrder = async () => {
    setFeedback(null);
    if (isDemoSession) {
      setFeedback({
        type: 'error',
        text: 'Demo oturumunda gerçek ödeme talebi oluşturulamaz. Gerçek hesabınızla giriş yapınız.',
      });
      return;
    }
    if (!ibanConfigured) {
      setFeedback({
        type: 'error',
        text: 'Yönetici tarafından henüz IBAN tanımlanmadığı için Havale/EFT talebi başlatılamaz.',
      });
      return;
    }

    setModBusy(true);
    const res = await createModularHavaleOrder({
      userId: user.id,
      userEmail,
      userName,
      basePlanId: modBasePlanId,
      addonIds: selectedModAddons,
      billingTerm: modBillingTerm,
      examType: modExamType,
      userNote,
      catalog: commercialCatalog,
    });
    setModBusy(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Havale/EFT siparişi oluşturulamadı.' });
      return;
    }

    setUserNote('');
    setFeedback({
      type: 'success',
      text: `Modüler Havale/EFT siparişiniz (${res.request?.reference_code} · ${modularQuote.summaryLabel} · ${formatPlanPrice(
        modularQuote.finalTotalTry
      )}) oluşturuldu. Lütfen aşağıdaki IBAN hesabına ödemeyi yapıp dekontunuzu yükleyiniz.`,
    });
    await onRefreshCommercial();
  };

  const handleReceiptSelected = async (req: PaymentRequest, file: File | undefined) => {
    setFeedback(null);
    if (!file) return;
    if (isDemoSession) {
      setFeedback({
        type: 'error',
        text: 'Demo oturumlarında dekont yüklenemez.',
      });
      return;
    }
    if (!ALLOWED_RECEIPT_MIMES.includes(file.type)) {
      setFeedback({
        type: 'error',
        text: 'Geçersiz dosya formatı. Yalnızca PDF, JPG, JPEG veya PNG dekont yükleyebilirsiniz.',
      });
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setFeedback({
        type: 'error',
        text: 'Dekont dosyası en fazla 10 MB olabilir.',
      });
      return;
    }

    setUploadingReqId(req.id);
    const res = await uploadPaymentReceiptFile({
      userId: user.id,
      userName,
      requestId: req.id,
      referenceCode: req.reference_code,
      file,
    });
    setUploadingReqId(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Dekont yüklenemedi.' });
      return;
    }

    setFeedback({
      type: 'success',
      text: `Dekontunuz (${req.reference_code}) özel depolama alanına yüklendi ve "İnceleniyor" durumuna alındı. Süper Yönetici onayının ardından paketiniz aktif edilecektir.`,
    });
    await onRefreshCommercial();
  };

  const handleViewReceipt = async (receiptPath: string) => {
    const res = await getPaymentReceiptSignedUrl(receiptPath);
    if (!res.ok || !res.url) {
      setFeedback({ type: 'error', text: res.error || 'Dekont açılırken hata oluştu.' });
      return;
    }
    const a = document.createElement('a');
    a.href = res.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {isDemoSession && (
        <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] text-xs flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-sm text-[#111827]">Demo Modu Koruması Aktif</div>
            <p className="mt-0.5 text-[#6B7280]">
              Paket planlarını ve Havale/EFT sürecini buradan inceleyebilirsiniz. Demo oturumları
              güvenlik gereği gerçek ödeme talebi oluşturamaz, dekont yükleyemez ve abonelik
              aktive edemez.
            </p>
          </div>
        </div>
      )}

      {effective.expiredFallback && (
        <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-sm">Abonelik Süreniz Sona Erdi</div>
            <p className="mt-0.5">
              Tüm akademik verileriniz (denemeleriniz, görevleriniz ve çalışma kayıtlarınız) güvenle
              korundu; hesabınız otomatik olarak <strong>{effective.plan.name}</strong> planına
              geçirildi. Yenilemek için aşağıdan paket seçebilirsiniz.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-medium flex items-start justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Current Subscription Summary Card */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-bold">
            <Crown className="w-3.5 h-3.5 text-[#D97706]" />
            {activeRole === 'coach' ? 'Akademik Koç Paketi' : 'Öğrenci Paketi'}
          </div>
          <h2 className="text-2xl font-extrabold text-[#111827]">{effective.plan.name}</h2>
          <p className="text-xs text-[#6B7280] max-w-xl">{effective.plan.tagline}</p>
          {effective.expiresAt && !effective.isFree && (
            <p className="text-xs text-[#0F766E] font-semibold">
              Bitiş Tarihi: {new Date(effective.expiresAt).toLocaleDateString('tr-TR')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-[280px] text-xs">
          {activeRole === 'coach' ? (
            <>
              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280]">Aktif Öğrenci Kontenjanı</div>
                <div className="text-lg font-extrabold text-[#111827] mt-1 tabular-nums">
                  {currentActiveStudentsCount} /{' '}
                  {effective.plan.max_students ?? 'Sınırsız'}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280]">Kanıt Depolama</div>
                <div className="text-lg font-extrabold text-[#111827] mt-1 tabular-nums">
                  {effective.plan.proof_storage_mb ?? 100} MB
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280]">Görev Kullanımı</div>
                <div className="text-lg font-extrabold text-[#111827] mt-1 tabular-nums">
                  {currentTaskCount} / {effective.plan.task_limit ?? 'Sınırsız'}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280]">Deneme Kaydı</div>
                <div className="text-lg font-extrabold text-[#111827] mt-1 tabular-nums">
                  {currentExamCount} / {effective.plan.exam_limit ?? 'Sınırsız'}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {coachCoversCoreFeatures && (
        <div className="p-4 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#0F766E]" />
          <div>
            <div className="font-bold text-sm text-[#111827]">
              Çift Ücretlendirme Koruması Aktif ({linkedCoachCoverage?.coachPlanName || 'Ücretli Koç Paketi'})
            </div>
            <p className="mt-0.5 text-[#111827]/80 leading-relaxed">
              Aktif ücretli bir akademik koça bağlı olduğunuz için koçluk kapsamındaki sınırsız görev
              atama ve müfredat takibi özellikleri için ayrıca ödeme yapmanız gerekmez. Aşağıdaki
              ücretli öğrenci paketleri yalnızca bireysel ek analiz, PDF raporlama, Deneme Kulübü ve
              birebir özel ders kredisi içindir.
            </p>
          </div>
        </div>
      )}

      {/* Modular Student Service Configurator */}
      {activeRole === 'student' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E] uppercase tracking-wider">
                <GraduationCap className="w-4 h-4" />
                <span>MODÜLER ÖĞRENCİ PAKET KONFİGÜRATÖRÜ</span>
              </div>
              <h3 className="text-lg font-extrabold text-[#111827] mt-0.5">
                Koçluk, Deneme Kulübü &amp; Birebir Özel Ders Kombinasyonunu Oluştur
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                İhtiyacınıza göre ana paketi, Deneme Kulübünü, 4 veya 8 derslik 50 dk birebir özel dersi ve &ldquo;Sınava Kadar&rdquo; dahil ödeme dönemini seçin.
              </p>
            </div>
            {tutoringWallet && (
              <div className="px-4 py-2.5 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] text-xs shrink-0">
                <span className="text-[#6B7280] font-medium">Aktif Özel Ders Krediniz: </span>
                <strong className="text-[#0F766E] font-extrabold tabular-nums">
                  {tutoringWallet.remaining_credits} / {tutoringWallet.total_credits} ders (50 dk)
                </strong>
              </div>
            )}
          </div>

          {/* Step 1: Base Plan */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {commercialCatalog.basePlans
              .filter((p) => p.active && p.visible)
              .map((bp) => {
                const selected = modBasePlanId === bp.id;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      setModBasePlanId(bp.id);
                      if (bp.includesMockClub) {
                        setModWithMockAddon(false);
                      }
                    }}
                    className={`p-4 rounded-2xl border text-left transition flex flex-col justify-between gap-3 ${
                      selected
                        ? 'bg-[#F0FDFA] border-[#0F766E] ring-2 ring-[#0F766E]/15'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] hover:border-[#99F6E4]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-sm text-[#111827]">{bp.name}</span>
                        {bp.badgeLabel && (
                          <span className="px-2 py-0.5 rounded-md bg-[#111827] text-white text-[10px] font-bold">
                            {bp.badgeLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6B7280] leading-relaxed">{bp.tagline}</p>
                    </div>
                    <div className="pt-2 border-t border-[#E5E7EB]/80 flex items-baseline justify-between">
                      <span className="text-lg font-extrabold text-[#111827] tabular-nums">
                        {formatPlanPrice(bp.monthlyPriceTry)}
                        <span className="text-[11px] font-medium text-[#6B7280]"> / ay</span>
                      </span>
                      {selected && (
                        <span className="text-[11px] font-bold text-[#0F766E]">Seçili ✓</span>
                      )}
                    </div>
                  </button>
                );
              })}
          </div>

          {/* Step 2: Add-ons + Tutoring */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3">
              <div className="text-xs font-extrabold text-[#111827]">
                1. Deneme Kulübü Eklentisi
              </div>
              {(() => {
                const mockAddon = commercialCatalog.addons.find((a) => a.id === 'mock_club_addon');
                const baseIncludesMock =
                  modBasePlanId === 'mock_club_only' || modBasePlanId === 'coaching_mock_bundle';
                if (!mockAddon || !mockAddon.active) return null;
                return (
                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border transition ${
                      baseIncludesMock
                        ? 'bg-white/60 border-[#E5E7EB] opacity-75 cursor-not-allowed'
                        : modWithMockAddon
                        ? 'bg-[#F0FDFA] border-[#0F766E] cursor-pointer'
                        : 'bg-white border-[#E5E7EB] cursor-pointer hover:border-[#99F6E4]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={baseIncludesMock}
                      checked={baseIncludesMock || modWithMockAddon}
                      onChange={(e) => setModWithMockAddon(e.target.checked)}
                      className="mt-0.5 accent-[#0F766E]"
                    />
                    <div className="flex-1 text-xs">
                      <div className="flex items-center justify-between gap-2 font-bold text-[#111827]">
                        <span>{mockAddon.name}</span>
                        <span className="text-[#0F766E] tabular-nums">
                          {baseIncludesMock
                            ? 'Paketinize Dahil (Çift Ücret Yok)'
                            : `+${formatPlanPrice(mockAddon.monthlyPriceTry)}/ay`}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B7280] mt-0.5">{mockAddon.description}</p>
                    </div>
                  </label>
                );
              })()}
            </div>

            <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2.5">
              <div className="text-xs font-extrabold text-[#111827]">
                2. Birebir Özel Ders Eklentisi (50 dk / Ders)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setModTutoringTier('none')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    modTutoringTier === 'none'
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : 'bg-white text-[#111827] border-[#E5E7EB]'
                  }`}
                >
                  <div className="font-bold">Özel Ders Yok</div>
                  <div className="text-[10px] opacity-75">+0 ₺/ay</div>
                </button>
                {commercialCatalog.addons
                  .filter(
                    (a) =>
                      (a.id === 'tutoring_4x50' || a.id === 'tutoring_8x50') &&
                      a.active &&
                      a.visible
                  )
                  .map((ta) => {
                    const active = modTutoringTier === ta.id;
                    return (
                      <button
                        key={ta.id}
                        type="button"
                        onClick={() =>
                          setModTutoringTier(ta.id as 'tutoring_4x50' | 'tutoring_8x50')
                        }
                        className={`p-2.5 rounded-xl border text-left transition ${
                          active
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#99F6E4]'
                        }`}
                      >
                        <div className="font-bold">
                          {ta.tutoringLessonsPerMonth}×{ta.lessonDurationMinutes} dk
                        </div>
                        <div className="text-[11px] font-extrabold tabular-nums">
                          +{formatPlanPrice(ta.monthlyPriceTry)}/ay
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* Step 3: Billing Term + Live Quote Summary */}
          <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#111827]">
                <Calendar className="w-4 h-4 text-[#0F766E]" />
                <span>Ödeme Dönemi &amp; Sınava Kadar Hesaplama:</span>
                {modBillingTerm === 'exam_until' && (
                  <select
                    value={modExamType}
                    onChange={(e) => setModExamType(e.target.value as ExamType)}
                    className="ml-1 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-xs font-bold text-[#0F766E]"
                  >
                    <option value="YKS">YKS ({commercialCatalog.examTargetDates.YKS})</option>
                    <option value="LGS">LGS ({commercialCatalog.examTargetDates.LGS})</option>
                    <option value="KPSS">KPSS ({commercialCatalog.examTargetDates.KPSS})</option>
                  </select>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {commercialCatalog.periodRules
                  .filter((r) => r.active)
                  .map((rule) => {
                    const active = modBillingTerm === rule.term;
                    return (
                      <button
                        key={rule.term}
                        type="button"
                        onClick={() => setModBillingTerm(rule.term)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                          active
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#0F766E]'
                        }`}
                      >
                        {rule.label}
                        {rule.discountPercent > 0 ? ` (-%${rule.discountPercent})` : ''}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white p-4 rounded-2xl border border-[#E5E7EB]">
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-[#111827]">{modularQuote.summaryLabel}</div>
                <div className="text-[#6B7280] tabular-nums">
                  Aylık: <strong>{formatPlanPrice(modularQuote.monthlyTotalTry)}</strong> ×{' '}
                  {modularQuote.monthsCount} dönem
                  {modularQuote.discountPercent > 0
                    ? ` · %${modularQuote.discountPercent} indirim (-${formatPlanPrice(
                        modularQuote.discountAmountTry
                      )})`
                    : ''}
                </div>
                {modularQuote.totalTutoringCredits > 0 && (
                  <div className="text-[#0F766E] font-bold">
                    +{modularQuote.totalTutoringCredits} adet {modularQuote.lessonDurationMinutes} dk özel ders kredisi dahil
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase text-[#6B7280]">Toplam Tutar</div>
                  <div className="text-xl font-extrabold text-[#111827] tabular-nums">
                    {formatPlanPrice(modularQuote.finalTotalTry)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDemoSession || !ibanConfigured || modBusy}
                  onClick={() => void handleCreateModularOrder()}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    !isDemoSession && ibanConfigured
                      ? 'bg-[#111827] hover:bg-[#1F2937] text-white'
                      : 'bg-[#F3F4F6] text-[#6B7280] cursor-not-allowed'
                  }`}
                >
                  {modBusy
                    ? 'Oluşturuluyor...'
                    : !ibanConfigured
                    ? 'IBAN Bekleniyor'
                    : 'Havale/EFT Talebi Oluştur'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Billing Period Toggle & Plan Grid */}
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-extrabold text-[#111827]">
              {activeRole === 'coach'
                ? 'Akademik Koç Paketleri'
                : 'Birebir Koçluk, Koçluk Kutusu & Dijital Panel Paketleri'}
            </h3>
            <p className="text-xs text-[#6B7280]">
              Tek Seferlik (1 Ay), 3 Aylık (%10), 6 Aylık (%15) veya 12 Aylık (%20) dönemlerden
              birini seçin. Ödemeler Havale/EFT ve Süper Yönetici onayı ile güvenle tamamlanır.
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-[#F3F4F6] border border-[#E5E7EB] self-start">
            {BILLING_TERM_OPTIONS.map((term) => {
              const isActive = termMonths === term;
              const termMeta = BILLING_TERM_META[term];
              const summary = getRoleTermDiscountSummary(
                [...flagshipCoachingPlans, ...rolePlans],
                activeRole,
                term
              );
              const badge = termMeta.discountLabel || summary.badgeText;
              return (
                <button
                  key={term}
                  type="button"
                  onClick={() => setTermMonths(term)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#0F766E] text-white shadow-xs'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  <span>{termMeta.shortLabel}</span>
                  {badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : term === 12
                          ? 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]'
                          : 'bg-[#F0FDFA] text-[#0F766E]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Flagship Birebir Koçluk & Mahfaza Koçluk Kutusu (Student View) */}
        {activeRole === 'student' && flagshipCoachingPlans.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0F766E] uppercase tracking-wider">
                <Package className="w-4 h-4" />
                <span>Birebir Koçluk &amp; Mahfaza Koçluk Kutusu</span>
              </div>
              <span className="text-[11px] text-[#6B7280]">
                Ayda 4 saat özel ders bütçesine 30 gün tam takip + kitap kutusu
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {flagshipCoachingPlans.map((plan) => {
                const isCurrent = effective.plan.plan_key === plan.plan_key;
                const isBox = plan.plan_key === 'coaching_box';
                const breakdown = getPlanTermPricingBreakdown(plan, termMonths);
                const hasValidPrice =
                  !breakdown.isFree && breakdown.totalPrice !== null && breakdown.totalPrice > 0;

                return (
                  <div
                    key={plan.plan_key}
                    className={`bg-white rounded-3xl border p-6 flex flex-col justify-between gap-5 transition ${
                      isCurrent
                        ? 'border-[#0F766E] ring-2 ring-[#0F766E]/20'
                        : isBox
                        ? 'border-[#0F766E] shadow-md'
                        : 'border-[#E5E7EB] hover:border-[#99F6E4]'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-extrabold text-lg text-[#111827]">{plan.name}</h4>
                            {plan.badge_label && (
                              <span className="px-2.5 py-0.5 rounded-md bg-[#0F766E] text-white text-[10px] font-bold">
                                {plan.badge_label}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                            {plan.tagline}
                          </p>
                        </div>
                        {isCurrent && (
                          <span className="px-2.5 py-1 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] text-[10px] font-bold shrink-0">
                            Aktif Plan
                          </span>
                        )}
                      </div>

                      <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] font-medium">
                          <span>{BILLING_TERM_META[termMonths].label} Toplam</span>
                          {breakdown.discountPercent > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] text-[10px] font-extrabold tabular-nums">
                              %{breakdown.discountPercent} İndirim
                            </span>
                          )}
                        </div>
                        {hasValidPrice ? (
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="font-extrabold text-2xl text-[#111827] tabular-nums">
                              {formatPlanPrice(breakdown.totalPrice, plan.currency)}
                            </div>
                            <div className="text-xs font-bold text-[#0F766E] tabular-nums">
                              ≈ {formatPlanPrice(breakdown.monthlyEquivalent, plan.currency)} / ay
                            </div>
                          </div>
                        ) : (
                          <div className="text-xs font-bold text-[#D97706]">Fiyat yapılandırılıyor</div>
                        )}
                      </div>

                      {isBox && (
                        <div className="p-3.5 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
                            <span className="inline-flex items-center gap-1.5">
                              <Truck className="w-4 h-4 text-[#0F766E]" />
                              Kutu Alanını Seç (Her Ay Ücretsiz Kargo)
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {COACHING_BOX_FIELD_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setBoxField(opt.id)}
                                className={`px-2 py-2 rounded-xl text-[11px] font-bold border transition ${
                                  boxField === opt.id
                                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                    : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#0F766E]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <div className="relative">
                            <MapPin className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-2.5" />
                            <input
                              type="text"
                              value={boxShippingAddress}
                              onChange={(e) => setBoxShippingAddress(e.target.value)}
                              disabled={isDemoSession}
                              placeholder="Teslimat adresi (opsiyonel — kargo takibi için ekleyebilirsiniz)"
                              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      <ul className="space-y-2 text-xs">
                        {(plan.features || []).map((feat, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-[#111827]">
                            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled={isDemoSession || !hasValidPrice || !ibanConfigured || busyPlanKey === plan.plan_key}
                      onClick={() => void handleCreateRequest(plan)}
                      className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                        !isDemoSession && hasValidPrice && ibanConfigured
                          ? isBox
                            ? 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                            : 'bg-[#111827] hover:bg-[#1F2937] text-white'
                          : 'bg-[#F3F4F6] text-[#6B7280] cursor-not-allowed'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {busyPlanKey === plan.plan_key
                        ? 'Talep Oluşturuluyor...'
                        : !hasValidPrice
                        ? 'Fiyat Yapılandırılıyor'
                        : !ibanConfigured
                        ? 'IBAN Bekleniyor'
                        : `${BILLING_TERM_META[termMonths].shortLabel} Havale/EFT Talebi Oluştur`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeRole === 'student' && (
          <div className="text-xs font-extrabold text-[#111827] uppercase tracking-wider pt-2">
            Dijital Panel (Öğrenci) Paketleri
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {rolePlans.map((plan) => {
            const isCurrent = effective.plan.plan_key === plan.plan_key;
            const breakdown = getPlanTermPricingBreakdown(plan, termMonths);
            const hasValidPrice =
              !breakdown.isFree && breakdown.totalPrice !== null && breakdown.totalPrice > 0;
            const isBestOption =
              plan.plan_key === 'student_pro' || plan.plan_key === 'coach_pro';

            return (
              <div
                key={plan.plan_key}
                className={`bg-white rounded-3xl border p-5 flex flex-col justify-between gap-5 transition ${
                  isCurrent
                    ? 'border-[#0F766E] ring-2 ring-[#0F766E]/15'
                    : isBestOption
                    ? 'border-[#99F6E4] hover:border-[#0F766E]'
                    : 'border-[#E5E7EB] hover:border-[#99F6E4]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-extrabold text-base text-[#111827]">{plan.name}</h4>
                      <p className="text-[11px] text-[#6B7280] mt-1 leading-relaxed">
                        {plan.tagline}
                      </p>
                    </div>
                    {isCurrent && (
                      <span className="px-2.5 py-1 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] text-[10px] font-bold shrink-0">
                        Aktif Plan
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] font-medium">
                      <span>{breakdown.isFree ? 'Başlangıç Planı' : `${termMonths} Aylık Peşin Toplam`}</span>
                      {!breakdown.isFree && breakdown.discountPercent > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] text-[10px] font-extrabold tabular-nums">
                          %{breakdown.discountPercent} İndirim
                        </span>
                      )}
                    </div>
                    {breakdown.isFree ? (
                      <div className="font-extrabold text-lg text-[#111827] tabular-nums">
                        ₺0 — Tamamen Ücretsiz
                      </div>
                    ) : hasValidPrice ? (
                      <>
                        <div className="font-extrabold text-2xl text-[#111827] tabular-nums">
                          {formatPlanPrice(breakdown.totalPrice, plan.currency)}
                        </div>
                        <div className="text-[11px] font-semibold text-[#0F766E] tabular-nums">
                          ≈ {formatPlanPrice(breakdown.monthlyEquivalent, plan.currency)} / ay
                        </div>
                      </>
                    ) : (
                      <div className="text-xs font-bold text-[#D97706]">
                        Fiyat yapılandırılıyor
                      </div>
                    )}
                  </div>

                  <ul className="space-y-2 text-xs">
                    {roleFeatureKeys.map((fk) => {
                      const ent =
                        entitlements.find(
                          (e) => e.plan_key === plan.plan_key && e.feature_key === fk
                        ) ||
                        DEFAULT_ENTITLEMENTS.find(
                          (e) => e.plan_key === plan.plan_key && e.feature_key === fk
                        );
                      const coveredHere =
                        coachCoversCoreFeatures && COACH_COVERED_STUDENT_FEATURES.includes(fk);
                      const enabled = Boolean(ent?.enabled) || coveredHere;
                      const meta = FEATURE_METADATA[fk];
                      let suffix = '';
                      if (coveredHere && !ent?.enabled) {
                        suffix = ' (Koç Paketi Kapsamında)';
                      } else if (fk === 'coach.student_capacity' && plan.max_students) {
                        suffix = ` (${plan.max_students} Öğrenci)`;
                      } else if (fk === 'student.unlimited_tasks' && !enabled && plan.task_limit) {
                        suffix = ` (${plan.task_limit} Görev Sınırı)`;
                      } else if (fk === 'student.advanced_mock_analysis' && plan.exam_limit) {
                        suffix = ` (${plan.exam_limit} Deneme)`;
                      }
                      return (
                        <li
                          key={fk}
                          className={`flex items-start gap-2 ${
                            enabled ? 'text-[#111827]' : 'text-[#6B7280]/60'
                          }`}
                        >
                          {enabled ? (
                            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                          ) : (
                            <Lock className="w-4 h-4 text-[#D1D5DB] shrink-0 mt-0.5" />
                          )}
                          <span>
                            {meta.title}
                            {suffix}
                          </span>
                        </li>
                      );
                    })}
                    <li className="flex items-start gap-2 text-[#111827] font-medium">
                      <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <span className="tabular-nums">
                        {activeRole === 'coach' ? 'AI Koç Stüdyosu' : 'Mahfaza KoçBot AI'}:{' '}
                        {getAiDailyLimitForPlan(plan.plan_key, activeRole)} günlük hak
                      </span>
                    </li>
                  </ul>
                </div>

                <div>
                  {breakdown.isFree ? (
                    <button
                      type="button"
                      disabled
                      className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-[#F3F4F6] text-[#6B7280] text-xs font-bold cursor-default border border-[#E5E7EB]"
                    >
                      {isCurrent ? 'Mevcut Free Paketiniz' : 'Varsayılan Free Paket'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isDemoSession || !hasValidPrice || !ibanConfigured || busyPlanKey === plan.plan_key}
                      onClick={() => void handleCreateRequest(plan)}
                      className={`w-full min-h-[42px] py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                        !isDemoSession && hasValidPrice && ibanConfigured
                          ? 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                          : 'bg-[#F3F4F6] text-[#6B7280] cursor-not-allowed'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {busyPlanKey === plan.plan_key
                        ? 'Talep Oluşturuluyor...'
                        : !hasValidPrice
                        ? 'Fiyat Yapılandırılıyor'
                        : !ibanConfigured
                        ? 'IBAN Bekleniyor'
                        : `${termMonths} Aylık Havale/EFT Talebi Oluştur`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bank & IBAN Information + Optional Note */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-[#111827]">
                Resmi Havale / EFT Banka Bilgileri
              </h3>
              <p className="text-xs text-[#6B7280]">
                Ödeme açıklamasına mutlaka size özel referans kodunu yazınız.
              </p>
            </div>
          </div>

          {!ibanConfigured ? (
            <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] text-xs font-medium">
              Yönetici tarafından henüz IBAN tanımlanmadı.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[#6B7280]">Banka Adı</div>
                  <div className="font-bold text-[#111827] mt-0.5">
                    {paymentSettings.bank_name || 'Belirtilmedi'}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[#6B7280]">Hesap Sahibi</div>
                  <div className="font-bold text-[#111827] mt-0.5">
                    {paymentSettings.account_holder || 'Belirtilmedi'}
                  </div>
                </div>
                {paymentSettings.account_holder && (
                  <button
                    type="button"
                    onClick={() => handleCopy(paymentSettings.account_holder, 'holder')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-[#111827] font-semibold inline-flex items-center gap-1"
                  >
                    {copiedField === 'holder' ? (
                      <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Kopyala
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[#0F766E] font-semibold">IBAN</div>
                  <div className="font-mono font-bold text-sm text-[#111827] mt-0.5 break-all">
                    {paymentSettings.iban}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(paymentSettings.iban, 'iban')}
                  className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold inline-flex items-center gap-1 shrink-0 transition"
                >
                  {copiedField === 'iban' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  IBAN Kopyala
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#6B7280] leading-relaxed">
                <strong className="text-[#111827]">Talimat: </strong>
                {paymentSettings.payment_instruction}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
          <h3 className="font-extrabold text-base text-[#111827]">Ödeme Talebi Notu & Süreç</h3>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Bir paket seçtiğinizde size özel benzersiz bir referans kodu (ör. <code>MHF-XXXXX</code>)
            üretilir. Havale/EFT işlemini yaptıktan sonra dekontunuzu (PDF, JPG veya PNG) aşağıdaki
            ilgili talebe yükleyin.
          </p>
          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1.5">
              İsteğe Bağlı Ödeme Notu (Talep oluşturmadan önce yazabilirsiniz)
            </label>
            <textarea
              rows={3}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              disabled={isDemoSession}
              placeholder="Örn: Fatura veya gönderici adı bilgisi..."
              className="w-full rounded-2xl border border-[#E5E7EB] px-3.5 py-2.5 text-xs focus:border-[#0F766E] focus:outline-none disabled:bg-[#F9FAFB]"
            />
          </div>
          <div className="p-3 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] text-[11px] text-[#6B7280]">
            Güvenlik kuralı: Dekont yüklemek paketi otomatik aktive etmez; talebiniz{' '}
            <strong className="text-[#111827]">Dekont İnceleniyor</strong> durumuna geçer ve yalnızca Süper Yönetici onayı
            sonrası aboneliğiniz başlar.
          </div>
        </div>
      </div>

      {/* Payment Requests & Receipt Upload Table */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-base text-[#111827]">
              Ödeme Taleplerim & Dekont Yükleme
            </h3>
            <p className="text-xs text-[#6B7280]">
              Havale/EFT dekontlarınızı yalnızca size ve Süper Yöneticiye açık özel alana yükleyin.
            </p>
          </div>
        </div>

        {paymentRequests.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#F9FAFB] border border-dashed border-[#D1D5DB] text-center text-xs text-[#6B7280]">
            Henüz oluşturulmuş bir ödeme talebiniz bulunmuyor.
          </div>
        ) : (
          <div className="space-y-3">
            {paymentRequests.map((req) => {
              const badge = getStatusBadge(req.status);
              const canUpload =
                !isDemoSession &&
                (req.status === 'awaiting_payment' || req.status === 'under_review');

              return (
                <div
                  key={req.id}
                  className="p-4 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-xs px-2.5 py-1 rounded-lg bg-[#111827] text-white">
                        {req.reference_code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(req.reference_code, req.id)}
                        className="text-[11px] font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                      >
                        {copiedField === req.id ? 'Kopyalandı' : 'Kodu Kopyala'}
                      </button>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${badge.cls}`}
                      >
                        {badge.icon}
                        {badge.label}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-[#111827]">
                      {req.plan_name_snapshot || req.plan_key} ·{' '}
                      {formatBillingPeriodLabel(req.billing_period, req.duration_months)} ·{' '}
                      <span className="text-[#0F766E] tabular-nums">
                        {formatPlanPrice(req.amount, req.currency)}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#6B7280]">
                      Oluşturma: {new Date(req.created_at).toLocaleString('tr-TR')}
                      {(() => {
                        const snap = parseCommercialOrderSnapshot(req);
                        if (!snap || !snap.totalTutoringCredits) return null;
                        return (
                          <span className="ml-2 inline-block px-2 py-0.5 rounded-md bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] font-bold">
                            +{snap.totalTutoringCredits} Özel Ders ({snap.lessonDurationMinutes || 50} dk)
                          </span>
                        );
                      })()}
                      {req.admin_note && (
                        <span className="block mt-1 text-[#111827] font-medium">
                          Yönetici Notu: {req.admin_note}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {req.receipt_path && (
                      <button
                        type="button"
                        onClick={() => void handleViewReceipt(req.receipt_path!)}
                        className="px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F0FDFA] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#0F766E]" />
                        Dekontu Gör
                      </button>
                    )}

                    {canUpload && (
                      <label className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingReqId === req.id
                          ? 'Yükleniyor...'
                          : req.receipt_path
                          ? 'Dekontu Güncelle'
                          : 'Dekont Yükle (PDF/JPG/PNG)'}
                        <input
                          type="file"
                          accept=".pdf,image/jpeg,image/png"
                          className="hidden"
                          disabled={uploadingReqId === req.id}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleReceiptSelected(req, f);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
