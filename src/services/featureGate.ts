import {
  BillingPeriod,
  BillingTermMonths,
  FeatureKey,
  LinkedCoachCoverage,
  PaidBillingPeriod,
  PlanKey,
  SubscriptionEntitlement,
  SubscriptionPlan,
  UserFeatureOverride,
  UserRole,
  UserSubscription,
} from '../types';

export const BILLING_TERM_OPTIONS: BillingTermMonths[] = [3, 6, 9, 12];

export const COACH_COVERED_STUDENT_FEATURES: FeatureKey[] = [
  'student.unlimited_tasks',
  'student.advanced_curriculum_tracking',
];

export const PAID_COACH_PLAN_KEYS: PlanKey[] = [
  'coach_starter',
  'coach_pro',
  'coach_enterprise',
];

export interface FeatureMetadata {
  key: FeatureKey;
  title: string;
  description: string;
  role: UserRole;
  recommendedPlanKey: PlanKey;
  recommendedPlanLabel: string;
}

export const FEATURE_METADATA: Record<FeatureKey, FeatureMetadata> = {
  'student.advanced_analytics': {
    key: 'student.advanced_analytics',
    title: 'Gelişmiş Akademik Analitik & Karşılaştırma',
    description:
      'Branş bazlı trend karşılaştırmaları, verimlilik dağılımı ve 360° detaylı gelişim panelleri.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'student.pdf_reports': {
    key: 'student.pdf_reports',
    title: '360° Öğrenci PDF Rapor Çıktısı',
    description:
      'Deneme sonuçları, çalışma kayıtları ve gelişim özetlerini resmi PDF çıktısı olarak indirin.',
    role: 'student',
    recommendedPlanKey: 'student_pro',
    recommendedPlanLabel: 'Öğrenci Pro',
  },
  'student.unlimited_tasks': {
    key: 'student.unlimited_tasks',
    title: 'Genişletilmiş / Sınırsız Görev Kapasitesi',
    description:
      'Aktif görev sınırını aşarak sınırsız koç ve çalışma görevi takibi yapın.',
    role: 'student',
    recommendedPlanKey: 'student_pro',
    recommendedPlanLabel: 'Öğrenci Pro',
  },
  'student.advanced_mock_analysis': {
    key: 'student.advanced_mock_analysis',
    title: 'Gelişmiş Deneme Analizi & Çoklu Kayıt',
    description:
      'Free deneme sınırının ötesinde sınırsız deneme kaydı ve oturum bazlı net kırılımı.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'student.extended_evidence_storage': {
    key: 'student.extended_evidence_storage',
    title: 'Genişletilmiş Çalışma Kanıtı Depolama',
    description:
      'Yüksek kapasiteli kanıt fotoğrafı ve belge yükleme alanı.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'student.advanced_curriculum_tracking': {
    key: 'student.advanced_curriculum_tracking',
    title: 'Gelişmiş Müfredat & Konu Tamamlama Takibi',
    description:
      'Tüm ders ve konular için ayrıntılı kazanım tamamlama analizi.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'student.ai_companion_chat': {
    key: 'student.ai_companion_chat',
    title: 'Güvenli AI Karakter Çalışma Arkadaşı',
    description:
      '3D kahraman karakterinle ders motivasyonu, hedef planlama ve güvenli sohbet desteği.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'student.pomodoro_advanced_stats': {
    key: 'student.pomodoro_advanced_stats',
    title: 'Gelişmiş Odak & Pomodoro İstatistikleri',
    description:
      'Ders bazlı odak dağılım grafikleri, haftalık trendler ve derin odak analitiği.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'student.character_studio': {
    key: 'student.character_studio',
    title: '3D Kahraman Merkezi & Atölye',
    description:
      '3D karakter görünümü, duruş animasyonları, ekipman kuşanma ve özelleştirme alanı.',
    role: 'student',
    recommendedPlanKey: 'student_free',
    recommendedPlanLabel: 'Öğrenci Free',
  },
  'student.advanced_cosmetics': {
    key: 'student.advanced_cosmetics',
    title: 'Gelişmiş Kozmetik & Sezonluk Koleksiyonlar',
    description:
      'Destansı/Efsanevi kozmetik setler, gelişmiş görsel auralar ve özel koleksiyon bonusları.',
    role: 'student',
    recommendedPlanKey: 'student_plus',
    recommendedPlanLabel: 'Öğrenci Plus',
  },
  'coach.student_capacity': {
    key: 'coach.student_capacity',
    title: 'Aktif Öğrenci Kontenjanı',
    description:
      'Koçluk panelinizde eşzamanlı yönetebileceğiniz aktif öğrenci sayısı kapasitesi.',
    role: 'coach',
    recommendedPlanKey: 'coach_starter',
    recommendedPlanLabel: 'Koç Başlangıç',
  },
  'coach.advanced_reports': {
    key: 'coach.advanced_reports',
    title: 'Gelişmiş Koçluk & Veli Raporları',
    description:
      'Öğrenci gelişim dönem raporları, risk analizleri ve özel koç değerlendirme modülleri.',
    role: 'coach',
    recommendedPlanKey: 'coach_starter',
    recommendedPlanLabel: 'Koç Başlangıç',
  },
  'coach.bulk_student_management': {
    key: 'coach.bulk_student_management',
    title: 'Toplu Öğrenci & Görev Yönetimi',
    description:
      'Çoklu öğrenci gruplarına eşzamanlı program ve görev dağıtımı.',
    role: 'coach',
    recommendedPlanKey: 'coach_pro',
    recommendedPlanLabel: 'Koç Profesyonel',
  },
  'coach.meeting_evaluations': {
    key: 'coach.meeting_evaluations',
    title: 'Veli & Branş Öğretmeni Görüşme Merkezi',
    description:
      'Resmi veli görüşme tutanakları ve çoklu branş öğretmeni değerlendirme formları.',
    role: 'coach',
    recommendedPlanKey: 'coach_starter',
    recommendedPlanLabel: 'Koç Başlangıç',
  },
  'coach.advanced_analytics': {
    key: 'coach.advanced_analytics',
    title: 'İleri Düzey Deneme & Kohort Analitiği',
    description:
      'Branş bazlı net eğrileri, soru verimliliği ve öğrenci karşılaştırma analitiği.',
    role: 'coach',
    recommendedPlanKey: 'coach_starter',
    recommendedPlanLabel: 'Koç Başlangıç',
  },
  'coach.bulk_pdf_export': {
    key: 'coach.bulk_pdf_export',
    title: 'Tek Tıkla Birleşik & Toplu PDF Çıktısı',
    description:
      'Veli bilgilendirme, branş öğretmen formları ve tüm akademik ekleri tek PDF olarak üretme.',
    role: 'coach',
    recommendedPlanKey: 'coach_pro',
    recommendedPlanLabel: 'Koç Profesyonel',
  },
  'coach.ai_planner': {
    key: 'coach.ai_planner',
    title: 'AI Koç Stüdyosu & Haftalık Program Üretici',
    description:
      'Öğrenci verilerine göre kişiselleştirilmiş haftalık program ve akademik analiz motoru.',
    role: 'coach',
    recommendedPlanKey: 'coach_starter',
    recommendedPlanLabel: 'Koç Başlangıç',
  },
  'coach.xp_topup_management': {
    key: 'coach.xp_topup_management',
    title: 'XP Paket Talepleri & Dekont Onay Masası',
    description:
      'Öğrencilerin Havale/EFT XP yükleme taleplerini inceleme, onaylama ve bakiye yönetimi.',
    role: 'coach',
    recommendedPlanKey: 'coach_free',
    recommendedPlanLabel: 'Koç Free',
  },
};

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    plan_key: 'student_free',
    role_target: 'student',
    name: 'Öğrenci Free',
    tagline: 'Temel çalışma takibi ve odak seansları',
    monthly_price: 0,
    yearly_price: 0,
    price_3m: 0,
    price_6m: 0,
    price_9m: 0,
    price_12m: 0,
    currency: 'TRY',
    max_students: null,
    task_limit: 15,
    exam_limit: 5,
    proof_storage_mb: 50,
    active: true,
    sort_order: 1,
  },
  {
    plan_key: 'student_plus',
    role_target: 'student',
    name: 'Öğrenci Plus',
    tagline: 'Genişletilmiş görev, deneme ve konu ilerleme takibi',
    monthly_price: 350,
    yearly_price: 3359,
    price_3m: 1049,
    price_6m: 1929,
    price_9m: 2769,
    price_12m: 3359,
    currency: 'TRY',
    max_students: null,
    task_limit: 100,
    exam_limit: 30,
    proof_storage_mb: 250,
    active: true,
    sort_order: 2,
  },
  {
    plan_key: 'student_pro',
    role_target: 'student',
    name: 'Öğrenci Pro',
    tagline: 'Gelişmiş deneme analizi, PDF raporları ve sınırsız görevler',
    monthly_price: 500,
    yearly_price: 4799,
    price_3m: 1499,
    price_6m: 2759,
    price_9m: 3959,
    price_12m: 4799,
    currency: 'TRY',
    max_students: null,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 1024,
    active: true,
    sort_order: 3,
  },
  {
    plan_key: 'student_elite',
    role_target: 'student',
    name: 'Öğrenci Elite',
    tagline: 'Tüm analitikler, tam arşiv ve öncelikli koçluk araçları',
    monthly_price: 700,
    yearly_price: 6719,
    price_3m: 2099,
    price_6m: 3869,
    price_9m: 5539,
    price_12m: 6719,
    currency: 'TRY',
    max_students: null,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 2048,
    active: true,
    sort_order: 4,
  },
  {
    plan_key: 'coach_free',
    role_target: 'coach',
    name: 'Koç Free',
    tagline: 'En fazla 2 aktif öğrenci ile temel koçluk paneli',
    monthly_price: 0,
    yearly_price: 0,
    price_3m: 0,
    price_6m: 0,
    price_9m: 0,
    price_12m: 0,
    currency: 'TRY',
    max_students: 2,
    task_limit: 50,
    exam_limit: 15,
    proof_storage_mb: 100,
    active: true,
    sort_order: 1,
  },
  {
    plan_key: 'coach_starter',
    role_target: 'coach',
    name: 'Koç Başlangıç',
    tagline: 'En fazla 10 aktif öğrenci ve gelişmiş görüşme merkezi',
    monthly_price: 1490,
    yearly_price: 14390,
    price_3m: 4470,
    price_6m: 8290,
    price_9m: 11790,
    price_12m: 14390,
    currency: 'TRY',
    max_students: 10,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 1024,
    active: true,
    sort_order: 2,
  },
  {
    plan_key: 'coach_pro',
    role_target: 'coach',
    name: 'Koç Profesyonel',
    tagline: 'En fazla 30 aktif öğrenci, toplu PDF ve tam analitik',
    monthly_price: 2490,
    yearly_price: 23990,
    price_3m: 7470,
    price_6m: 13790,
    price_9m: 19790,
    price_12m: 23990,
    currency: 'TRY',
    max_students: 30,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 5120,
    active: true,
    sort_order: 3,
  },
  {
    plan_key: 'coach_enterprise',
    role_target: 'coach',
    name: 'Koç Kurumsal',
    tagline: '100+ öğrenci kapasitesi ve kurumsal yönetim araçları',
    monthly_price: 4990,
    yearly_price: 47990,
    price_3m: 14970,
    price_6m: 27590,
    price_9m: 39590,
    price_12m: 47990,
    currency: 'TRY',
    max_students: 100,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 20480,
    active: true,
    sort_order: 4,
  },
];

export const DEFAULT_ENTITLEMENTS: SubscriptionEntitlement[] = [
  // Öğrenci Free
  { plan_key: 'student_free', feature_key: 'student.advanced_analytics', enabled: false, limit_value: null },
  { plan_key: 'student_free', feature_key: 'student.pdf_reports', enabled: false, limit_value: null },
  { plan_key: 'student_free', feature_key: 'student.unlimited_tasks', enabled: false, limit_value: 15 },
  { plan_key: 'student_free', feature_key: 'student.advanced_mock_analysis', enabled: false, limit_value: 5 },
  { plan_key: 'student_free', feature_key: 'student.extended_evidence_storage', enabled: false, limit_value: 50 },
  { plan_key: 'student_free', feature_key: 'student.advanced_curriculum_tracking', enabled: false, limit_value: null },
  { plan_key: 'student_free', feature_key: 'student.ai_companion_chat', enabled: true, limit_value: 8 },
  { plan_key: 'student_free', feature_key: 'student.pomodoro_advanced_stats', enabled: false, limit_value: null },
  { plan_key: 'student_free', feature_key: 'student.character_studio', enabled: true, limit_value: null },
  { plan_key: 'student_free', feature_key: 'student.advanced_cosmetics', enabled: false, limit_value: null },
  // Öğrenci Plus
  { plan_key: 'student_plus', feature_key: 'student.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'student_plus', feature_key: 'student.pdf_reports', enabled: false, limit_value: null },
  { plan_key: 'student_plus', feature_key: 'student.unlimited_tasks', enabled: false, limit_value: 100 },
  { plan_key: 'student_plus', feature_key: 'student.advanced_mock_analysis', enabled: true, limit_value: 30 },
  { plan_key: 'student_plus', feature_key: 'student.extended_evidence_storage', enabled: true, limit_value: 250 },
  { plan_key: 'student_plus', feature_key: 'student.advanced_curriculum_tracking', enabled: true, limit_value: null },
  { plan_key: 'student_plus', feature_key: 'student.ai_companion_chat', enabled: true, limit_value: 25 },
  { plan_key: 'student_plus', feature_key: 'student.pomodoro_advanced_stats', enabled: true, limit_value: null },
  { plan_key: 'student_plus', feature_key: 'student.character_studio', enabled: true, limit_value: null },
  { plan_key: 'student_plus', feature_key: 'student.advanced_cosmetics', enabled: true, limit_value: null },
  // Öğrenci Pro
  { plan_key: 'student_pro', feature_key: 'student.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.pdf_reports', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.unlimited_tasks', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.advanced_mock_analysis', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.extended_evidence_storage', enabled: true, limit_value: 1024 },
  { plan_key: 'student_pro', feature_key: 'student.advanced_curriculum_tracking', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.ai_companion_chat', enabled: true, limit_value: 50 },
  { plan_key: 'student_pro', feature_key: 'student.pomodoro_advanced_stats', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.character_studio', enabled: true, limit_value: null },
  { plan_key: 'student_pro', feature_key: 'student.advanced_cosmetics', enabled: true, limit_value: null },
  // Öğrenci Elite
  { plan_key: 'student_elite', feature_key: 'student.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.pdf_reports', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.unlimited_tasks', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.advanced_mock_analysis', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.extended_evidence_storage', enabled: true, limit_value: 2048 },
  { plan_key: 'student_elite', feature_key: 'student.advanced_curriculum_tracking', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.ai_companion_chat', enabled: true, limit_value: 100 },
  { plan_key: 'student_elite', feature_key: 'student.pomodoro_advanced_stats', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.character_studio', enabled: true, limit_value: null },
  { plan_key: 'student_elite', feature_key: 'student.advanced_cosmetics', enabled: true, limit_value: null },
  // Koç Free
  { plan_key: 'coach_free', feature_key: 'coach.student_capacity', enabled: true, limit_value: 2 },
  { plan_key: 'coach_free', feature_key: 'coach.advanced_reports', enabled: false, limit_value: null },
  { plan_key: 'coach_free', feature_key: 'coach.bulk_student_management', enabled: false, limit_value: null },
  { plan_key: 'coach_free', feature_key: 'coach.meeting_evaluations', enabled: false, limit_value: null },
  { plan_key: 'coach_free', feature_key: 'coach.advanced_analytics', enabled: false, limit_value: null },
  { plan_key: 'coach_free', feature_key: 'coach.bulk_pdf_export', enabled: false, limit_value: null },
  { plan_key: 'coach_free', feature_key: 'coach.ai_planner', enabled: true, limit_value: 15 },
  { plan_key: 'coach_free', feature_key: 'coach.xp_topup_management', enabled: true, limit_value: null },
  // Koç Başlangıç
  { plan_key: 'coach_starter', feature_key: 'coach.student_capacity', enabled: true, limit_value: 10 },
  { plan_key: 'coach_starter', feature_key: 'coach.advanced_reports', enabled: true, limit_value: null },
  { plan_key: 'coach_starter', feature_key: 'coach.bulk_student_management', enabled: false, limit_value: null },
  { plan_key: 'coach_starter', feature_key: 'coach.meeting_evaluations', enabled: true, limit_value: null },
  { plan_key: 'coach_starter', feature_key: 'coach.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'coach_starter', feature_key: 'coach.bulk_pdf_export', enabled: false, limit_value: null },
  { plan_key: 'coach_starter', feature_key: 'coach.ai_planner', enabled: true, limit_value: 30 },
  { plan_key: 'coach_starter', feature_key: 'coach.xp_topup_management', enabled: true, limit_value: null },
  // Koç Profesyonel
  { plan_key: 'coach_pro', feature_key: 'coach.student_capacity', enabled: true, limit_value: 30 },
  { plan_key: 'coach_pro', feature_key: 'coach.advanced_reports', enabled: true, limit_value: null },
  { plan_key: 'coach_pro', feature_key: 'coach.bulk_student_management', enabled: true, limit_value: null },
  { plan_key: 'coach_pro', feature_key: 'coach.meeting_evaluations', enabled: true, limit_value: null },
  { plan_key: 'coach_pro', feature_key: 'coach.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'coach_pro', feature_key: 'coach.bulk_pdf_export', enabled: true, limit_value: null },
  { plan_key: 'coach_pro', feature_key: 'coach.ai_planner', enabled: true, limit_value: 60 },
  { plan_key: 'coach_pro', feature_key: 'coach.xp_topup_management', enabled: true, limit_value: null },
  // Koç Kurumsal
  { plan_key: 'coach_enterprise', feature_key: 'coach.student_capacity', enabled: true, limit_value: 100 },
  { plan_key: 'coach_enterprise', feature_key: 'coach.advanced_reports', enabled: true, limit_value: null },
  { plan_key: 'coach_enterprise', feature_key: 'coach.bulk_student_management', enabled: true, limit_value: null },
  { plan_key: 'coach_enterprise', feature_key: 'coach.meeting_evaluations', enabled: true, limit_value: null },
  { plan_key: 'coach_enterprise', feature_key: 'coach.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'coach_enterprise', feature_key: 'coach.bulk_pdf_export', enabled: true, limit_value: null },
  { plan_key: 'coach_enterprise', feature_key: 'coach.ai_planner', enabled: true, limit_value: 120 },
  { plan_key: 'coach_enterprise', feature_key: 'coach.xp_topup_management', enabled: true, limit_value: null },
];

export function formatPlanPrice(price: number | null | undefined, currency = 'TRY'): string {
  if (price === null || price === undefined || Number.isNaN(Number(price))) {
    return 'Yönetici tarafından yapılandırılıyor';
  }
  const num = Number(price);
  if (num === 0) return 'Ücretsiz';
  const hasFraction = Math.abs(num - Math.round(num)) > 0.001;
  try {
    return new Intl.NumberFormat('tr-TR', {
      style: 'currency',
      currency: currency || 'TRY',
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    }).format(num);
  } catch {
    return `${num} ${currency}`;
  }
}

export function billingTermToPeriod(months: BillingTermMonths): PaidBillingPeriod {
  return `${months}m` as PaidBillingPeriod;
}

export function getTermMonthsFromBillingPeriod(
  period: BillingPeriod | string | null | undefined,
  explicitMonths?: number | null
): number {
  if (typeof explicitMonths === 'number' && explicitMonths > 0) {
    return explicitMonths;
  }
  switch (period) {
    case '3m':
      return 3;
    case '6m':
      return 6;
    case '9m':
      return 9;
    case '12m':
    case 'yearly':
      return 12;
    case 'monthly':
      return 1;
    case 'free':
    default:
      return 0;
  }
}

export function formatBillingPeriodLabel(
  period: BillingPeriod | string | null | undefined,
  explicitMonths?: number | null
): string {
  if (period === 'free') return 'Free';
  if (period === '3m') return '3 Aylık';
  if (period === '6m') return '6 Aylık';
  if (period === '9m') return '9 Aylık';
  if (period === '12m') return '12 Aylık';
  if (period === 'yearly') return '12 Aylık (Yıllık)';
  if (period === 'monthly') return '1 Aylık (Eski)';
  if (typeof explicitMonths === 'number' && explicitMonths > 0) {
    return `${explicitMonths} Aylık`;
  }
  return 'Belirtilmedi';
}

export function getPlanPriceForTerm(
  plan: SubscriptionPlan,
  termMonths: BillingTermMonths
): number | null {
  if (plan.plan_key === 'student_free' || plan.plan_key === 'coach_free') {
    return 0;
  }
  const canonical = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === plan.plan_key);
  const pick = (val: number | null | undefined, fallback: number | null | undefined): number | null => {
    if (val !== null && val !== undefined && !Number.isNaN(Number(val))) {
      return Number(val);
    }
    if (fallback !== null && fallback !== undefined && !Number.isNaN(Number(fallback))) {
      return Number(fallback);
    }
    return null;
  };
  switch (termMonths) {
    case 3:
      return pick(plan.price_3m, canonical?.price_3m);
    case 6:
      return pick(plan.price_6m, canonical?.price_6m);
    case 9:
      return pick(plan.price_9m, canonical?.price_9m);
    case 12:
      return pick(plan.price_12m, canonical?.price_12m);
  }
}

export interface PlanTermPricingBreakdown {
  months: BillingTermMonths;
  periodKey: PaidBillingPeriod;
  totalPrice: number | null;
  monthlyEquivalent: number | null;
  discountPercent: number;
  isFree: boolean;
  isBestValue: boolean;
}

export function getPlanTermPricingBreakdown(
  plan: SubscriptionPlan,
  termMonths: BillingTermMonths
): PlanTermPricingBreakdown {
  const isFree = plan.plan_key === 'student_free' || plan.plan_key === 'coach_free';
  const totalPrice = getPlanPriceForTerm(plan, termMonths);

  if (isFree || totalPrice === 0) {
    return {
      months: termMonths,
      periodKey: billingTermToPeriod(termMonths),
      totalPrice: 0,
      monthlyEquivalent: 0,
      discountPercent: 0,
      isFree: true,
      isBestValue: false,
    };
  }

  if (totalPrice === null || totalPrice <= 0) {
    return {
      months: termMonths,
      periodKey: billingTermToPeriod(termMonths),
      totalPrice: null,
      monthlyEquivalent: null,
      discountPercent: 0,
      isFree: false,
      isBestValue: termMonths === 12,
    };
  }

  const monthlyEquivalent = Math.round(totalPrice / termMonths);
  const price3m = getPlanPriceForTerm(plan, 3);
  let discountPercent = 0;

  if (termMonths > 3 && price3m !== null && price3m > 0) {
    const baseMonthly = price3m / 3;
    const termMonthly = totalPrice / termMonths;
    const rawPct = (1 - termMonthly / baseMonthly) * 100;
    discountPercent = Math.max(0, Math.round(rawPct));
  }

  return {
    months: termMonths,
    periodKey: billingTermToPeriod(termMonths),
    totalPrice,
    monthlyEquivalent,
    discountPercent,
    isFree: false,
    isBestValue: termMonths === 12,
  };
}

export function getRoleTermDiscountSummary(
  plans: SubscriptionPlan[],
  role: UserRole,
  termMonths: BillingTermMonths
): { minDiscount: number; maxDiscount: number; badgeText: string | null } {
  if (termMonths === 3) {
    return { minDiscount: 0, maxDiscount: 0, badgeText: null };
  }
  const paidPlans = plans.filter(
    (p) =>
      p.role_target === role &&
      p.plan_key !== 'student_free' &&
      p.plan_key !== 'coach_free' &&
      p.active
  );
  const discounts = paidPlans
    .map((p) => getPlanTermPricingBreakdown(p, termMonths).discountPercent)
    .filter((d) => d > 0);
  if (discounts.length === 0) {
    return { minDiscount: 0, maxDiscount: 0, badgeText: null };
  }
  const minDiscount = Math.min(...discounts);
  const maxDiscount = Math.max(...discounts);
  const badgeText =
    minDiscount === maxDiscount ? `%${maxDiscount} İndirim` : `%${minDiscount}–%${maxDiscount} İndirim`;
  return { minDiscount, maxDiscount, badgeText };
}

export function addCalendarMonths(baseDate: Date, months: number): Date {
  const result = new Date(baseDate.getTime());
  const originalDay = result.getDate();
  result.setMonth(result.getMonth() + months);
  if (result.getDate() < originalDay) {
    result.setDate(0);
  }
  return result;
}

export function reconcilePlanWithCanonicalPricing(plan: SubscriptionPlan): SubscriptionPlan {
  const canonical = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === plan.plan_key);
  if (!canonical) return plan;
  return {
    ...canonical,
    ...plan,
    price_3m:
      plan.price_3m !== undefined && plan.price_3m !== null
        ? Number(plan.price_3m)
        : canonical.price_3m,
    price_6m:
      plan.price_6m !== undefined && plan.price_6m !== null
        ? Number(plan.price_6m)
        : canonical.price_6m,
    price_9m:
      plan.price_9m !== undefined && plan.price_9m !== null
        ? Number(plan.price_9m)
        : canonical.price_9m,
    price_12m:
      plan.price_12m !== undefined && plan.price_12m !== null
        ? Number(plan.price_12m)
        : canonical.price_12m,
  };
}

export interface ResolvedEffectivePlan {
  plan: SubscriptionPlan;
  isFree: boolean;
  expiredFallback: boolean;
  originalPlanKey?: PlanKey;
  expiresAt?: string | null;
}

export function getDefaultFreePlanKey(role: UserRole): PlanKey {
  return role === 'coach' ? 'coach_free' : 'student_free';
}

export function resolveEffectivePlan(
  subscription: UserSubscription | null | undefined,
  plans: SubscriptionPlan[],
  role: UserRole,
  nowMs = Date.now()
): ResolvedEffectivePlan {
  const catalog = (plans.length > 0 ? plans : DEFAULT_SUBSCRIPTION_PLANS).map(
    reconcilePlanWithCanonicalPricing
  );
  const freeKey = getDefaultFreePlanKey(role);
  const freePlan =
    catalog.find((p) => p.plan_key === freeKey) ||
    DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === freeKey)!;

  if (!subscription) {
    return { plan: freePlan, isFree: true, expiredFallback: false };
  }

  const isExpiredByDate =
    Boolean(subscription.expires_at) &&
    new Date(subscription.expires_at as string).getTime() <= nowMs;
  const isInactive = subscription.status !== 'active' || isExpiredByDate;

  if (isInactive && subscription.plan_key !== freeKey) {
    return {
      plan: freePlan,
      isFree: true,
      expiredFallback: true,
      originalPlanKey: subscription.plan_key,
      expiresAt: subscription.expires_at,
    };
  }

  const matched = catalog.find(
    (p) => p.plan_key === subscription.plan_key && p.role_target === role
  );
  if (!matched) {
    return { plan: freePlan, isFree: true, expiredFallback: false };
  }

  return {
    plan: matched,
    isFree: matched.plan_key === freeKey,
    expiredFallback: false,
    expiresAt: subscription.expires_at,
  };
}

export interface FeatureAccessResult {
  allowed: boolean;
  reason?: string;
  featureKey: FeatureKey;
  featureTitle: string;
  featureDescription: string;
  currentPlan: SubscriptionPlan;
  requiredPlanLabel: string;
  limit: number | null;
  usage?: number;
  expiredFallback: boolean;
  coveredByCoach?: boolean;
  coachPlanName?: string;
  overriddenByAdmin?: boolean;
  overrideReason?: string;
  overrideExpiresAt?: string | null;
}

export function checkFeatureAccess(params: {
  subscription: UserSubscription | null | undefined;
  plans: SubscriptionPlan[];
  entitlements: SubscriptionEntitlement[];
  role: UserRole;
  featureKey: FeatureKey;
  currentUsage?: number;
  isSuperAdmin?: boolean;
  linkedCoachCoverage?: LinkedCoachCoverage | null;
  userId?: string;
  userOverrides?: UserFeatureOverride[];
  nowMs?: number;
}): FeatureAccessResult {
  const {
    subscription,
    plans,
    entitlements,
    role,
    featureKey,
    currentUsage,
    isSuperAdmin = false,
    linkedCoachCoverage = null,
    userId,
    userOverrides = [],
    nowMs = Date.now(),
  } = params;

  const meta = FEATURE_METADATA[featureKey];
  const resolved = resolveEffectivePlan(subscription, plans, role, nowMs);
  const entSource = entitlements.length > 0 ? entitlements : DEFAULT_ENTITLEMENTS;

  if (isSuperAdmin) {
    return {
      allowed: true,
      featureKey,
      featureTitle: meta.title,
      featureDescription: meta.description,
      currentPlan: resolved.plan,
      requiredPlanLabel: meta.recommendedPlanLabel,
      limit: null,
      usage: currentUsage,
      expiredFallback: false,
    };
  }

  // Layer 3: Süper Yönetici kullanıcı bazlı geçici yetki (UserFeatureOverride)
  const matchingOverrides = userOverrides
    .filter((o) => {
      if (o.feature_key !== featureKey) return false;
      if (userId && o.user_id && o.user_id !== userId) return false;
      if (o.expires_at && Date.parse(o.expires_at) <= nowMs) return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.created_at || '0') - Date.parse(a.created_at || '0'));

  const activeOverride = matchingOverrides[0];
  if (activeOverride) {
    const overrideLimit =
      typeof activeOverride.limit_value === 'number' ? activeOverride.limit_value : null;
    const withinLimit =
      typeof currentUsage === 'number' && overrideLimit !== null
        ? currentUsage < overrideLimit
        : true;
    const allowed = Boolean(activeOverride.enabled) && withinLimit;
    return {
      allowed,
      reason: allowed
        ? undefined
        : !activeOverride.enabled
        ? `Bu özellik için yönetici geçici kısıtı uygulanmıştır (${activeOverride.reason}).`
        : `${meta.title} için tanımlanan özel limit (${overrideLimit}) dolmuştur.`,
      featureKey,
      featureTitle: meta.title,
      featureDescription: meta.description,
      currentPlan: resolved.plan,
      requiredPlanLabel: meta.recommendedPlanLabel,
      limit: overrideLimit,
      usage: currentUsage,
      expiredFallback: false,
      overriddenByAdmin: true,
      overrideReason: activeOverride.reason,
      overrideExpiresAt: activeOverride.expires_at,
    };
  }

  // Çift Ücretlendirme Koruması:
  // Ücretli koça (coach_starter / coach_pro / coach_enterprise) bağlı öğrenci,
  // koçluk ilişkisinden doğan çekirdek görev/müfredat özellikleri için ayrıca ücretlendirilmez.
  if (
    role === 'student' &&
    linkedCoachCoverage?.hasPaidCoach &&
    COACH_COVERED_STUDENT_FEATURES.includes(featureKey)
  ) {
    return {
      allowed: true,
      featureKey,
      featureTitle: meta.title,
      featureDescription: meta.description,
      currentPlan: resolved.plan,
      requiredPlanLabel: meta.recommendedPlanLabel,
      limit: null,
      usage: currentUsage,
      expiredFallback: false,
      coveredByCoach: true,
      coachPlanName: linkedCoachCoverage.coachPlanName || 'Ücretli Koç Paketi',
    };
  }

  const entitlement =
    entSource.find(
      (e) => e.plan_key === resolved.plan.plan_key && e.feature_key === featureKey
    ) ||
    DEFAULT_ENTITLEMENTS.find(
      (e) => e.plan_key === resolved.plan.plan_key && e.feature_key === featureKey
    );

  // Limit-based features (can still work up to limit even if unlimited flag is false)
  let limit: number | null = entitlement?.limit_value ?? null;
  if (featureKey === 'student.unlimited_tasks' && limit === null) {
    limit = resolved.plan.task_limit;
  } else if (featureKey === 'student.advanced_mock_analysis' && limit === null) {
    limit = resolved.plan.exam_limit;
  } else if (featureKey === 'student.extended_evidence_storage' && limit === null) {
    limit = resolved.plan.proof_storage_mb;
  } else if (featureKey === 'coach.student_capacity' && limit === null) {
    limit = resolved.plan.max_students;
  }

  const isLimitTracked =
    featureKey === 'student.unlimited_tasks' ||
    featureKey === 'student.advanced_mock_analysis' ||
    featureKey === 'coach.student_capacity';

  if (isLimitTracked && typeof currentUsage === 'number') {
    if (limit !== null && currentUsage >= limit) {
      return {
        allowed: false,
        reason: `${resolved.plan.name} paketinizdeki ${limit} adet kullanım limitine ulaştınız (${currentUsage}/${limit}).`,
        featureKey,
        featureTitle: meta.title,
        featureDescription: meta.description,
        currentPlan: resolved.plan,
        requiredPlanLabel: meta.recommendedPlanLabel,
        limit,
        usage: currentUsage,
        expiredFallback: resolved.expiredFallback,
      };
    }
    if (limit === null || currentUsage < limit) {
      return {
        allowed: true,
        featureKey,
        featureTitle: meta.title,
        featureDescription: meta.description,
        currentPlan: resolved.plan,
        requiredPlanLabel: meta.recommendedPlanLabel,
        limit,
        usage: currentUsage,
        expiredFallback: resolved.expiredFallback,
      };
    }
  }

  const allowed = Boolean(entitlement?.enabled);

  return {
    allowed,
    reason: allowed
      ? undefined
      : resolved.expiredFallback
      ? `Önceki paketinizin süresi dolduğu için hesabınız ${resolved.plan.name} planına düşürüldü. Bu özellik için ${meta.recommendedPlanLabel} veya üstü gereklidir.`
      : `${meta.title} özelliği mevcut "${resolved.plan.name}" paketinizde kilitlidir. Açmak için ${meta.recommendedPlanLabel} veya üstü bir bireysel öğrenci paketine geçebilirsiniz.`,
    featureKey,
    featureTitle: meta.title,
    featureDescription: meta.description,
    currentPlan: resolved.plan,
    requiredPlanLabel: meta.recommendedPlanLabel,
    limit,
    usage: currentUsage,
    expiredFallback: resolved.expiredFallback,
  };
}

// ============================================================================
// AI COACH STUDIO & STUDENT GUIDE DAILY QUOTA GATING
// ============================================================================

export const AI_QUOTA_EXCEEDED_MESSAGE =
  'Günlük AI kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.';

const AI_USAGE_STORAGE_PREFIX = 'mahfaza_ai_daily_usage_v1';

export interface AiDailyQuotaPolicy {
  planKey: PlanKey;
  planName: string;
  dailyLimit: number | null; // null = unlimited (Super Admin)
  isFreePlan: boolean;
}

export interface AiQuotaStatus {
  allowed: boolean;
  used: number;
  dailyLimit: number | null;
  remaining: number | null;
  planName: string;
  isFreePlan: boolean;
  message?: string;
}

export function getAiDailyLimitForPlan(
  planKey: PlanKey,
  role: UserRole,
  isSuperAdmin = false
): number | null {
  if (isSuperAdmin) return null;
  if (role === 'coach') {
    switch (planKey) {
      case 'coach_enterprise':
        return 300;
      case 'coach_pro':
        return 100;
      case 'coach_starter':
        return 30;
      case 'coach_free':
      default:
        return 5;
    }
  }
  switch (planKey) {
    case 'student_elite':
      return 150;
    case 'student_pro':
      return 60;
    case 'student_plus':
      return 25;
    case 'student_free':
    default:
      return 5;
  }
}

export function getAiQuotaStorageKey(userId: string, role: UserRole): string {
  const safeId = (userId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${AI_USAGE_STORAGE_PREFIX}_${role}_${safeId}`;
}

function readAiUsageForToday(
  userId: string,
  role: UserRole,
  todayKey: string
): number {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    const raw = window.localStorage.getItem(getAiQuotaStorageKey(userId, role));
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { dateKey?: string; count?: number };
    if (parsed.dateKey !== todayKey) return 0;
    return typeof parsed.count === 'number' && parsed.count >= 0 ? parsed.count : 0;
  } catch {
    return 0;
  }
}

function writeAiUsageForToday(
  userId: string,
  role: UserRole,
  todayKey: string,
  count: number
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      getAiQuotaStorageKey(userId, role),
      JSON.stringify({ dateKey: todayKey, count: Math.max(0, count) })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getAiDailyQuotaStatus(params: {
  userId: string;
  role: UserRole;
  subscription: UserSubscription | null | undefined;
  plans: SubscriptionPlan[];
  isSuperAdmin?: boolean;
  explicitUsedToday?: number;
  explicitDailyLimit?: number | null;
  todayKey?: string;
}): AiQuotaStatus {
  const {
    userId,
    role,
    subscription,
    plans,
    isSuperAdmin = false,
    explicitUsedToday,
    explicitDailyLimit,
    todayKey = new Date().toISOString().split('T')[0],
  } = params;

  const resolved = resolveEffectivePlan(subscription, plans, role);
  const dailyLimit =
    explicitDailyLimit !== undefined
      ? explicitDailyLimit
      : getAiDailyLimitForPlan(resolved.plan.plan_key, role, isSuperAdmin);
  const used =
    typeof explicitUsedToday === 'number'
      ? Math.max(0, explicitUsedToday)
      : readAiUsageForToday(userId, role, todayKey);

  if (dailyLimit === null) {
    return {
      allowed: true,
      used,
      dailyLimit: null,
      remaining: null,
      planName: resolved.plan.name,
      isFreePlan: false,
    };
  }

  const remaining = Math.max(0, dailyLimit - used);
  const allowed = used < dailyLimit;

  return {
    allowed,
    used,
    dailyLimit,
    remaining,
    planName: resolved.plan.name,
    isFreePlan: resolved.isFree,
    message: allowed ? undefined : AI_QUOTA_EXCEEDED_MESSAGE,
  };
}

export function consumeAiDailyQuota(params: {
  userId: string;
  role: UserRole;
  subscription: UserSubscription | null | undefined;
  plans: SubscriptionPlan[];
  isSuperAdmin?: boolean;
  explicitDailyLimit?: number | null;
  todayKey?: string;
}): AiQuotaStatus {
  const todayKey = params.todayKey || new Date().toISOString().split('T')[0];
  const current = getAiDailyQuotaStatus({ ...params, todayKey });
  if (!current.allowed) {
    return current;
  }
  const nextUsed = current.used + 1;
  writeAiUsageForToday(params.userId, params.role, todayKey, nextUsed);
  return getAiDailyQuotaStatus({ ...params, explicitUsedToday: nextUsed, todayKey });
}

