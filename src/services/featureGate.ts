import {
  BillingPeriod,
  BillingTermMonths,
  CoachingBoxField,
  CoachingBoxShipmentStatus,
  FeatureKey,
  LinkedCoachCoverage,
  PaidBillingPeriod,
  PlanCategory,
  PlanKey,
  SubscriptionEntitlement,
  SubscriptionPlan,
  UserFeatureOverride,
  UserRole,
  UserSubscription,
} from '../types';

export const BILLING_TERM_OPTIONS: BillingTermMonths[] = [1, 3, 6, 12];

export const DEFAULT_TERM_DISCOUNT_RATES: Record<BillingTermMonths, number> = {
  1: 0,
  3: 0.1,
  6: 0.15,
  12: 0.2,
};

export interface DynamicPeriodPricingResult {
  months: BillingTermMonths;
  monthlyListPrice: number;
  periodListPrice: number;
  discountRate: number;
  discountPercent: number;
  discountAmount: number;
  finalPeriodPrice: number;
  effectiveMonthlyPrice: number;
}

export function calculateDynamicPeriodPricing(
  monthlyListPrice: number,
  months: BillingTermMonths,
  discountRate?: number
): DynamicPeriodPricingResult {
  const safeMonthly = Math.max(0, Math.round(Number(monthlyListPrice) || 0));
  const resolvedRate =
    typeof discountRate === 'number' && !Number.isNaN(discountRate)
      ? Math.min(0.95, Math.max(0, discountRate))
      : DEFAULT_TERM_DISCOUNT_RATES[months] ?? 0;
  const periodListPrice = safeMonthly * months;
  const discountAmount = months === 1 ? 0 : Math.round(periodListPrice * resolvedRate);
  const finalPeriodPrice = Math.max(0, periodListPrice - discountAmount);
  const effectiveMonthlyPrice = Math.round(finalPeriodPrice / months);
  const discountPercent =
    months === 1 || periodListPrice <= 0
      ? 0
      : Math.max(0, Math.round((discountAmount / periodListPrice) * 100));

  return {
    months,
    monthlyListPrice: safeMonthly,
    periodListPrice,
    discountRate: resolvedRate,
    discountPercent,
    discountAmount,
    finalPeriodPrice,
    effectiveMonthlyPrice,
  };
}

export function sanitizePlanFeatureLabel(label: string): string {
  return String(label || '')
    .replace(/Frekans\.co\s*Topluluk\s*Erişimi/gi, 'Mahfaza Topluluk Erişimi')
    .replace(/Frekans\.co/gi, 'Mahfaza Topluluk')
    .trim();
}

export function sanitizePlanFeatures(features?: string[] | null): string[] | undefined {
  if (!Array.isArray(features)) return undefined;
  return features
    .map((item) => sanitizePlanFeatureLabel(item))
    .filter((item) => item.length > 0);
}

export function getPlanDiscountRateForTerm(
  plan: SubscriptionPlan,
  termMonths: BillingTermMonths
): number {
  if (termMonths === 1) return 0;
  const rawPct =
    termMonths === 3
      ? plan.discount_3m_pct
      : termMonths === 6
      ? plan.discount_6m_pct
      : plan.discount_12m_pct;
  if (rawPct !== undefined && rawPct !== null && !Number.isNaN(Number(rawPct))) {
    return Math.min(0.95, Math.max(0, Number(rawPct) / 100));
  }
  return DEFAULT_TERM_DISCOUNT_RATES[termMonths] ?? 0;
}

export const BILLING_TERM_META: Record<
  BillingTermMonths,
  {
    months: BillingTermMonths;
    label: string;
    shortLabel: string;
    discountLabel: string | null;
    targetDiscountPercent: number;
  }
> = {
  1: {
    months: 1,
    label: 'Tek Seferlik (1 Ay)',
    shortLabel: '1 Aylık',
    discountLabel: null,
    targetDiscountPercent: 0,
  },
  3: {
    months: 3,
    label: '3 Aylık',
    shortLabel: '3 Aylık',
    discountLabel: '%10 İndirim',
    targetDiscountPercent: 10,
  },
  6: {
    months: 6,
    label: '6 Aylık',
    shortLabel: '6 Aylık',
    discountLabel: '%15 İndirim',
    targetDiscountPercent: 15,
  },
  12: {
    months: 12,
    label: '12 Aylık',
    shortLabel: '12 Aylık',
    discountLabel: '%20 İndirim',
    targetDiscountPercent: 20,
  },
};

export const COACHING_BOX_FIELD_OPTIONS: Array<{
  id: CoachingBoxField;
  label: string;
  shortLabel: string;
  boxContents: string[];
}> = [
  {
    id: 'SAY',
    label: 'Sayısal (SAY)',
    shortLabel: 'SAY',
    boxContents: [
      'Güncel AYT Matematik / Fen Soru Bankası',
      'Sayısal Branş Denemesi Seti',
      '4 TYT + 2 AYT Sayısal Alan Denemesi',
      'Basılı Mahfaza Haftalık Planlayıcı',
    ],
  },
  {
    id: 'EA',
    label: 'Eşit Ağırlık (EA)',
    shortLabel: 'EA',
    boxContents: [
      'Güncel AYT Matematik / Edebiyat Soru Bankası',
      'Eşit Ağırlık Branş Denemesi Seti',
      '4 TYT + 2 AYT Eşit Ağırlık Denemesi',
      'Basılı Mahfaza Haftalık Planlayıcı',
    ],
  },
  {
    id: 'SOZ',
    label: 'Sözel (SÖZ)',
    shortLabel: 'SÖZ',
    boxContents: [
      'Güncel Edebiyat / Sosyal Bilimler Soru Bankası',
      'Sözel Branş Denemesi Seti',
      '4 TYT + 2 AYT Sözel Alan Denemesi',
      'Basılı Mahfaza Haftalık Planlayıcı',
    ],
  },
  {
    id: 'KPSS',
    label: 'KPSS (GY-GK)',
    shortLabel: 'KPSS',
    boxContents: [
      'Güncel KPSS Genel Yetenek / Genel Kültür Soru Bankası',
      'KPSS Branş Denemesi Seti',
      '4 Genel Deneme + 2 Alan/Tarih-Matematik Denemesi',
      'Basılı Mahfaza Haftalık Planlayıcı',
    ],
  },
];

export const COACHING_BOX_STATUS_META: Record<
  CoachingBoxShipmentStatus,
  { label: string; colorCls: string }
> = {
  preparing: {
    label: 'Hazırlanıyor',
    colorCls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
  shipped: {
    label: 'Kargolandı',
    colorCls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  },
  delivered: {
    label: 'Teslim Edildi',
    colorCls: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
  },
};

export function isCoachingFlagshipPlanKey(planKey: PlanKey): boolean {
  return planKey === 'coaching_one_on_one' || planKey === 'coaching_box';
}

export function getPlanCategory(plan: Pick<SubscriptionPlan, 'plan_key' | 'role_target' | 'plan_category'>): PlanCategory {
  if (plan.plan_category) return plan.plan_category;
  if (isCoachingFlagshipPlanKey(plan.plan_key)) return 'coaching_box';
  return plan.role_target === 'coach' ? 'coach' : 'digital_student';
}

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
    plan_key: 'coaching_one_on_one',
    role_target: 'student',
    plan_category: 'coaching_box',
    name: 'Mahfaza Birebir Koçluk',
    tagline: 'Haftalık birebir canlı koçluk, 360° takip ve veli raporlaması',
    badge_label: null,
    features: [
      'Haftalık Birebir Canlı Koç Görüşmesi',
      'Öğrenci Elite Dijital Paneli Dahil',
      'Günlük Kanıt & Ödev Onayı',
      'Branş Bazlı Deneme Analizi',
      'Aylık Profesyonel PDF Veli Raporu',
      'Mahfaza Topluluk Erişimi',
    ],
    monthly_price: 3990,
    yearly_price: 38300,
    price_1m: 3990,
    price_3m: 10770,
    price_6m: 20340,
    price_9m: null,
    price_12m: 38300,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: null,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 2048,
    active: true,
    sort_order: 1,
  },
  {
    plan_key: 'coaching_box',
    role_target: 'student',
    plan_category: 'coaching_box',
    name: 'Mahfaza Koçluk Kutusu',
    tagline: 'Birebir koçluk + her ay adrese kargo alana özel kitap & deneme kutusu',
    badge_label: 'En Popüler · Her Şey Dahil',
    features: [
      'Mahfaza Birebir Koçluk paketindeki tüm özellikler',
      'Her Ay Adrese Ücretsiz Kargo "Mahfaza Koçluk Kutusu"',
      'Sayısal (SAY), Eşit Ağırlık (EA), Sözel (SÖZ) veya KPSS alanına özel güncel soru bankası',
      'Branş denemesi + 4 TYT ve 2 alan denemesi',
      'Basılı Mahfaza Haftalık Planlayıcı',
    ],
    monthly_price: 5490,
    yearly_price: 52700,
    price_1m: 5490,
    price_3m: 14820,
    price_6m: 27990,
    price_9m: null,
    price_12m: 52700,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: null,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 2048,
    active: true,
    sort_order: 2,
  },
  {
    plan_key: 'student_free',
    role_target: 'student',
    plan_category: 'digital_student',
    name: 'Öğrenci Free',
    tagline: 'Temel çalışma takibi ve odak seansları',
    badge_label: null,
    features: [
      '15 Görev Atama Limiti',
      '5 Deneme Kayıt Limiti',
      '50 MB Güvenli Depolama',
      'Temel Odak (Pomodoro) & Çalışma Takibi',
      'Mahfaza Topluluk Erişimi',
    ],
    monthly_price: 0,
    yearly_price: 0,
    price_1m: 0,
    price_3m: 0,
    price_6m: 0,
    price_9m: 0,
    price_12m: 0,
    discount_3m_pct: 0,
    discount_6m_pct: 0,
    discount_12m_pct: 0,
    currency: 'TRY',
    max_students: null,
    task_limit: 15,
    exam_limit: 5,
    proof_storage_mb: 50,
    active: true,
    sort_order: 11,
  },
  {
    plan_key: 'student_plus',
    role_target: 'student',
    plan_category: 'digital_student',
    name: 'Öğrenci Plus',
    tagline: 'Genişletilmiş görev, deneme ve konu ilerleme takibi',
    badge_label: null,
    features: [
      '100 Görev Atama Limiti',
      '30 Deneme Kayıt & Branş Analizi',
      '250 MB Güvenli Depolama',
      'Gelişmiş Müfredat & Konu İlerleme Takibi',
      'Mahfaza Topluluk Erişimi',
    ],
    monthly_price: 379,
    yearly_price: calculateDynamicPeriodPricing(379, 12, 0.2).finalPeriodPrice,
    price_1m: 379,
    price_3m: calculateDynamicPeriodPricing(379, 3, 0.1).finalPeriodPrice,
    price_6m: calculateDynamicPeriodPricing(379, 6, 0.15).finalPeriodPrice,
    price_9m: null,
    price_12m: calculateDynamicPeriodPricing(379, 12, 0.2).finalPeriodPrice,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: null,
    task_limit: 100,
    exam_limit: 30,
    proof_storage_mb: 250,
    active: true,
    sort_order: 12,
  },
  {
    plan_key: 'student_pro',
    role_target: 'student',
    plan_category: 'digital_student',
    name: 'Öğrenci Pro',
    tagline: 'Gelişmiş deneme analizi, PDF raporları ve sınırsız görevler',
    badge_label: 'EN ÇOK TERCİH EDİLEN',
    features: [
      'Sınırsız Görev Yönetimi',
      'Sınırsız Deneme Analizi & Net Trendleri',
      '1024 MB Güvenli Depolama',
      '360° Profesyonel PDF Karne & Raporlama',
      'Mahfaza Topluluk Erişimi',
    ],
    monthly_price: 549,
    yearly_price: calculateDynamicPeriodPricing(549, 12, 0.2).finalPeriodPrice,
    price_1m: 549,
    price_3m: calculateDynamicPeriodPricing(549, 3, 0.1).finalPeriodPrice,
    price_6m: calculateDynamicPeriodPricing(549, 6, 0.15).finalPeriodPrice,
    price_9m: null,
    price_12m: calculateDynamicPeriodPricing(549, 12, 0.2).finalPeriodPrice,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: null,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 1024,
    active: true,
    sort_order: 13,
  },
  {
    plan_key: 'student_elite',
    role_target: 'student',
    plan_category: 'digital_student',
    name: 'Öğrenci Elite',
    tagline: 'Tüm analitikler, tam arşiv ve öncelikli koçluk araçları',
    badge_label: null,
    features: [
      'Öğrenci Pro paketindeki tüm özellikler',
      '2048 MB Güvenli Kanıt & Arşiv Depolama',
      'Genişletilmiş AI Çalışma Arkadaşı Kullanımı',
      'Öncelikli Koçluk & Gelişmiş Analitik Araçları',
      'Mahfaza Topluluk Erişimi',
    ],
    monthly_price: 749,
    yearly_price: calculateDynamicPeriodPricing(749, 12, 0.2).finalPeriodPrice,
    price_1m: 749,
    price_3m: calculateDynamicPeriodPricing(749, 3, 0.1).finalPeriodPrice,
    price_6m: calculateDynamicPeriodPricing(749, 6, 0.15).finalPeriodPrice,
    price_9m: null,
    price_12m: calculateDynamicPeriodPricing(749, 12, 0.2).finalPeriodPrice,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: null,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 2048,
    active: true,
    sort_order: 14,
  },
  {
    plan_key: 'coach_free',
    role_target: 'coach',
    plan_category: 'coach',
    name: 'Koç Free',
    tagline: 'En fazla 2 aktif öğrenci ile temel koçluk paneli',
    badge_label: null,
    monthly_price: 0,
    yearly_price: 0,
    price_1m: 0,
    price_3m: 0,
    price_6m: 0,
    price_9m: 0,
    price_12m: 0,
    discount_3m_pct: 0,
    discount_6m_pct: 0,
    discount_12m_pct: 0,
    currency: 'TRY',
    max_students: 2,
    task_limit: 50,
    exam_limit: 15,
    proof_storage_mb: 100,
    active: true,
    sort_order: 21,
  },
  {
    plan_key: 'coach_starter',
    role_target: 'coach',
    plan_category: 'coach',
    name: 'Koç Başlangıç',
    tagline: 'En fazla 10 aktif öğrenci ve gelişmiş görüşme merkezi',
    badge_label: null,
    monthly_price: 1490,
    yearly_price: calculateDynamicPeriodPricing(1490, 12, 0.2).finalPeriodPrice,
    price_1m: 1490,
    price_3m: calculateDynamicPeriodPricing(1490, 3, 0.1).finalPeriodPrice,
    price_6m: calculateDynamicPeriodPricing(1490, 6, 0.15).finalPeriodPrice,
    price_9m: null,
    price_12m: calculateDynamicPeriodPricing(1490, 12, 0.2).finalPeriodPrice,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: 10,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 1024,
    active: true,
    sort_order: 22,
  },
  {
    plan_key: 'coach_pro',
    role_target: 'coach',
    plan_category: 'coach',
    name: 'Koç Profesyonel',
    tagline: 'En fazla 30 aktif öğrenci, toplu PDF ve tam analitik',
    badge_label: 'EN ÇOK TERCİH EDİLEN',
    monthly_price: 2490,
    yearly_price: calculateDynamicPeriodPricing(2490, 12, 0.2).finalPeriodPrice,
    price_1m: 2490,
    price_3m: calculateDynamicPeriodPricing(2490, 3, 0.1).finalPeriodPrice,
    price_6m: calculateDynamicPeriodPricing(2490, 6, 0.15).finalPeriodPrice,
    price_9m: null,
    price_12m: calculateDynamicPeriodPricing(2490, 12, 0.2).finalPeriodPrice,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: 30,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 5120,
    active: true,
    sort_order: 23,
  },
  {
    plan_key: 'coach_enterprise',
    role_target: 'coach',
    plan_category: 'coach',
    name: 'Koç Kurumsal',
    tagline: '100+ öğrenci kapasitesi ve kurumsal yönetim araçları',
    badge_label: null,
    monthly_price: 4990,
    yearly_price: calculateDynamicPeriodPricing(4990, 12, 0.2).finalPeriodPrice,
    price_1m: 4990,
    price_3m: calculateDynamicPeriodPricing(4990, 3, 0.1).finalPeriodPrice,
    price_6m: calculateDynamicPeriodPricing(4990, 6, 0.15).finalPeriodPrice,
    price_9m: null,
    price_12m: calculateDynamicPeriodPricing(4990, 12, 0.2).finalPeriodPrice,
    discount_3m_pct: 10,
    discount_6m_pct: 15,
    discount_12m_pct: 20,
    currency: 'TRY',
    max_students: 100,
    task_limit: null,
    exam_limit: null,
    proof_storage_mb: 20480,
    active: true,
    sort_order: 24,
  },
];

export const DEFAULT_ENTITLEMENTS: SubscriptionEntitlement[] = [
  // Mahfaza Birebir Koçluk (Öğrenci Elite Dijital Paneli Dahil)
  { plan_key: 'coaching_one_on_one', feature_key: 'student.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.pdf_reports', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.unlimited_tasks', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.advanced_mock_analysis', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.extended_evidence_storage', enabled: true, limit_value: 2048 },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.advanced_curriculum_tracking', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.ai_companion_chat', enabled: true, limit_value: 100 },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.pomodoro_advanced_stats', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.character_studio', enabled: true, limit_value: null },
  { plan_key: 'coaching_one_on_one', feature_key: 'student.advanced_cosmetics', enabled: true, limit_value: null },
  // Mahfaza Koçluk Kutusu (Öğrenci Elite Dijital Paneli + Aylık Kargo Kutu Dahil)
  { plan_key: 'coaching_box', feature_key: 'student.advanced_analytics', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.pdf_reports', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.unlimited_tasks', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.advanced_mock_analysis', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.extended_evidence_storage', enabled: true, limit_value: 2048 },
  { plan_key: 'coaching_box', feature_key: 'student.advanced_curriculum_tracking', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.ai_companion_chat', enabled: true, limit_value: 100 },
  { plan_key: 'coaching_box', feature_key: 'student.pomodoro_advanced_stats', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.character_studio', enabled: true, limit_value: null },
  { plan_key: 'coaching_box', feature_key: 'student.advanced_cosmetics', enabled: true, limit_value: null },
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
  if (months === 1) return 'monthly';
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
    case 'monthly':
      return 1;
    case '3m':
      return 3;
    case '6m':
      return 6;
    case '9m':
      return 9;
    case '12m':
    case 'yearly':
      return 12;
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
  if (period === 'monthly') return 'Tek Seferlik (1 Ay)';
  if (period === '3m') return '3 Aylık';
  if (period === '6m') return '6 Aylık';
  if (period === '9m') return '9 Aylık (Eski)';
  if (period === '12m') return '12 Aylık';
  if (period === 'yearly') return '12 Aylık (Yıllık)';
  if (typeof explicitMonths === 'number' && explicitMonths > 0) {
    return explicitMonths === 1 ? 'Tek Seferlik (1 Ay)' : `${explicitMonths} Aylık`;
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
  const pickNumber = (val: number | null | undefined): number | null => {
    if (val !== null && val !== undefined && !Number.isNaN(Number(val))) {
      return Number(val);
    }
    return null;
  };
  const resolved1m =
    pickNumber(plan.price_1m ?? plan.monthly_price) ??
    pickNumber(canonical?.price_1m ?? canonical?.monthly_price);

  if (termMonths === 1) {
    return resolved1m;
  }

  const explicitTermPrice =
    termMonths === 3
      ? pickNumber(plan.price_3m)
      : termMonths === 6
      ? pickNumber(plan.price_6m)
      : pickNumber(plan.price_12m ?? plan.yearly_price);

  if (explicitTermPrice !== null) {
    return explicitTermPrice;
  }

  if (resolved1m !== null && resolved1m > 0) {
    return calculateDynamicPeriodPricing(
      resolved1m,
      termMonths,
      getPlanDiscountRateForTerm(plan, termMonths)
    ).finalPeriodPrice;
  }

  return termMonths === 3
    ? pickNumber(canonical?.price_3m)
    : termMonths === 6
    ? pickNumber(canonical?.price_6m)
    : pickNumber(canonical?.price_12m ?? canonical?.yearly_price);
}

export interface PlanTermPricingBreakdown {
  months: BillingTermMonths;
  periodKey: PaidBillingPeriod;
  monthlyListPrice: number | null;
  periodListPrice: number | null;
  totalPrice: number | null;
  finalPeriodPrice: number | null;
  monthlyEquivalent: number | null;
  effectiveMonthlyPrice: number | null;
  discountRate: number;
  discountPercent: number;
  discountAmount: number;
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
      monthlyListPrice: 0,
      periodListPrice: 0,
      totalPrice: 0,
      finalPeriodPrice: 0,
      monthlyEquivalent: 0,
      effectiveMonthlyPrice: 0,
      discountRate: 0,
      discountPercent: 0,
      discountAmount: 0,
      isFree: true,
      isBestValue: false,
    };
  }

  if (totalPrice === null || totalPrice <= 0) {
    return {
      months: termMonths,
      periodKey: billingTermToPeriod(termMonths),
      monthlyListPrice: null,
      periodListPrice: null,
      totalPrice: null,
      finalPeriodPrice: null,
      monthlyEquivalent: null,
      effectiveMonthlyPrice: null,
      discountRate: 0,
      discountPercent: 0,
      discountAmount: 0,
      isFree: false,
      isBestValue: termMonths === 12,
    };
  }

  const monthlyListPrice = getPlanPriceForTerm(plan, 1);
  const periodListPrice =
    monthlyListPrice !== null && monthlyListPrice > 0 ? monthlyListPrice * termMonths : totalPrice;
  const effectiveMonthlyPrice = Math.round(totalPrice / termMonths);
  const discountAmount =
    termMonths > 1 && periodListPrice > totalPrice ? Math.max(0, periodListPrice - totalPrice) : 0;
  let discountPercent = 0;
  let discountRate = 0;

  if (termMonths > 1 && periodListPrice > 0) {
    discountRate = Math.max(0, discountAmount / periodListPrice);
    discountPercent = Math.max(0, Math.round(discountRate * 100));
  }

  return {
    months: termMonths,
    periodKey: billingTermToPeriod(termMonths),
    monthlyListPrice,
    periodListPrice,
    totalPrice,
    finalPeriodPrice: totalPrice,
    monthlyEquivalent: effectiveMonthlyPrice,
    effectiveMonthlyPrice,
    discountRate,
    discountPercent,
    discountAmount,
    isFree: false,
    isBestValue: termMonths === 12,
  };
}

export function getRoleTermDiscountSummary(
  plans: SubscriptionPlan[],
  role: UserRole,
  termMonths: BillingTermMonths,
  category?: PlanCategory
): { minDiscount: number; maxDiscount: number; badgeText: string | null } {
  if (termMonths === 1) {
    return { minDiscount: 0, maxDiscount: 0, badgeText: null };
  }
  const paidPlans = plans.filter((p) => {
    if (p.plan_key === 'student_free' || p.plan_key === 'coach_free' || !p.active) return false;
    if (category) return getPlanCategory(p) === category;
    return p.role_target === role;
  });
  const discounts = paidPlans
    .map((p) => getPlanTermPricingBreakdown(p, termMonths).discountPercent)
    .filter((d) => d > 0);
  if (discounts.length === 0) {
    const fallbackBadge = BILLING_TERM_META[termMonths]?.discountLabel || null;
    const pct = BILLING_TERM_META[termMonths]?.targetDiscountPercent || 0;
    return { minDiscount: pct, maxDiscount: pct, badgeText: fallbackBadge };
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

const LEGACY_UNMODIFIED_DIGITAL_SEEDS: Record<
  string,
  { p1: number; p3: number; p6: number; p12: number }
> = {
  student_plus: { p1: 350, p3: 1049, p6: 1929, p12: 3359 },
  student_pro: { p1: 500, p3: 1499, p6: 2759, p12: 4799 },
  student_elite: { p1: 700, p3: 2099, p6: 3869, p12: 6719 },
};

function isLegacyUnmodifiedDigitalSeed(row: SubscriptionPlan): boolean {
  const seed = LEGACY_UNMODIFIED_DIGITAL_SEEDS[row.plan_key];
  if (!seed) return false;
  const p1 = Number(row.price_1m ?? row.monthly_price);
  const p3 = Number(row.price_3m);
  const p6 = Number(row.price_6m);
  const p12 = Number(row.price_12m ?? row.yearly_price);
  return p1 === seed.p1 && p3 === seed.p3 && p6 === seed.p6 && p12 === seed.p12;
}

export function reconcilePlanWithCanonicalPricing(plan: SubscriptionPlan): SubscriptionPlan {
  const canonical = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === plan.plan_key);
  if (!canonical) {
    return {
      ...plan,
      features: sanitizePlanFeatures(plan.features),
    };
  }
  const resolved1m =
    plan.price_1m !== undefined && plan.price_1m !== null
      ? Number(plan.price_1m)
      : plan.monthly_price !== undefined && plan.monthly_price !== null
      ? Number(plan.monthly_price)
      : canonical.price_1m ?? canonical.monthly_price;

  const discount3mPct =
    plan.discount_3m_pct !== undefined && plan.discount_3m_pct !== null
      ? Number(plan.discount_3m_pct)
      : canonical.discount_3m_pct ?? 10;
  const discount6mPct =
    plan.discount_6m_pct !== undefined && plan.discount_6m_pct !== null
      ? Number(plan.discount_6m_pct)
      : canonical.discount_6m_pct ?? 15;
  const discount12mPct =
    plan.discount_12m_pct !== undefined && plan.discount_12m_pct !== null
      ? Number(plan.discount_12m_pct)
      : canonical.discount_12m_pct ?? 20;

  const isFreePlan = plan.plan_key === 'student_free' || plan.plan_key === 'coach_free';

  const resolved3m = isFreePlan
    ? 0
    : plan.price_3m !== undefined && plan.price_3m !== null
    ? Number(plan.price_3m)
    : resolved1m !== null && resolved1m > 0
    ? calculateDynamicPeriodPricing(resolved1m, 3, discount3mPct / 100).finalPeriodPrice
    : canonical.price_3m;

  const resolved6m = isFreePlan
    ? 0
    : plan.price_6m !== undefined && plan.price_6m !== null
    ? Number(plan.price_6m)
    : resolved1m !== null && resolved1m > 0
    ? calculateDynamicPeriodPricing(resolved1m, 6, discount6mPct / 100).finalPeriodPrice
    : canonical.price_6m;

  const resolved12m = isFreePlan
    ? 0
    : plan.price_12m !== undefined && plan.price_12m !== null
    ? Number(plan.price_12m)
    : plan.yearly_price !== undefined && plan.yearly_price !== null
    ? Number(plan.yearly_price)
    : resolved1m !== null && resolved1m > 0
    ? calculateDynamicPeriodPricing(resolved1m, 12, discount12mPct / 100).finalPeriodPrice
    : canonical.price_12m ?? canonical.yearly_price;

  const sanitizedIncomingFeatures = sanitizePlanFeatures(plan.features);

  return {
    ...canonical,
    ...plan,
    plan_category: plan.plan_category || canonical.plan_category,
    badge_label: plan.badge_label !== undefined ? plan.badge_label : canonical.badge_label,
    features:
      sanitizedIncomingFeatures && sanitizedIncomingFeatures.length > 0
        ? sanitizedIncomingFeatures
        : sanitizePlanFeatures(canonical.features),
    monthly_price: resolved1m,
    price_1m: resolved1m,
    price_3m: resolved3m,
    price_6m: resolved6m,
    price_9m:
      plan.price_9m !== undefined && plan.price_9m !== null
        ? Number(plan.price_9m)
        : canonical.price_9m,
    price_12m: resolved12m,
    yearly_price: resolved12m,
    discount_3m_pct: discount3mPct,
    discount_6m_pct: discount6mPct,
    discount_12m_pct: discount12mPct,
  };
}

/**
 * Merges DB / admin override plans with canonical DEFAULT_SUBSCRIPTION_PLANS so
 * flagship plans (coaching_one_on_one, coaching_box) and existing digital plans
 * always stay synchronized as a single source of truth.
 */
export function mergeWithCanonicalPlans(
  dbPlans?: SubscriptionPlan[] | null,
  overridePlans?: SubscriptionPlan[] | null
): SubscriptionPlan[] {
  const byKey = new Map<string, SubscriptionPlan>();
  for (const def of DEFAULT_SUBSCRIPTION_PLANS) {
    byKey.set(def.plan_key, { ...def, features: def.features ? [...def.features] : undefined });
  }
  for (const row of dbPlans || []) {
    if (!row?.plan_key) continue;
    const prev = byKey.get(row.plan_key);
    const cleanedRow: SubscriptionPlan = isLegacyUnmodifiedDigitalSeed(row)
      ? {
          ...row,
          monthly_price: prev?.monthly_price ?? row.monthly_price,
          price_1m: prev?.price_1m ?? row.price_1m,
          price_3m: prev?.price_3m ?? row.price_3m,
          price_6m: prev?.price_6m ?? row.price_6m,
          price_12m: prev?.price_12m ?? row.price_12m,
          yearly_price: prev?.yearly_price ?? row.yearly_price,
        }
      : row;
    byKey.set(
      row.plan_key,
      reconcilePlanWithCanonicalPricing({ ...(prev || ({} as SubscriptionPlan)), ...cleanedRow })
    );
  }
  for (const ov of overridePlans || []) {
    if (!ov?.plan_key) continue;
    const prev = byKey.get(ov.plan_key);
    byKey.set(
      ov.plan_key,
      reconcilePlanWithCanonicalPricing({ ...(prev || ({} as SubscriptionPlan)), ...ov })
    );
  }
  return Array.from(byKey.values()).sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
}

export function estimateSubscriptionMonthlyRevenueTry(
  sub: UserSubscription,
  plans: SubscriptionPlan[]
): number {
  if (sub.status !== 'active' || sub.plan_key === 'student_free' || sub.plan_key === 'coach_free') {
    return 0;
  }
  if (sub.expires_at && new Date(sub.expires_at).getTime() <= Date.now()) {
    return 0;
  }
  const plan =
    plans.find((p) => p.plan_key === sub.plan_key) ||
    DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === sub.plan_key);
  if (!plan) return 0;
  const months = getTermMonthsFromBillingPeriod(sub.billing_period, sub.duration_months) || 1;
  const normalizedTerm: BillingTermMonths =
    months === 12 ? 12 : months === 6 ? 6 : months === 3 ? 3 : 1;
  const bd = getPlanTermPricingBreakdown(plan, normalizedTerm);
  return bd.monthlyEquivalent || 0;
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
    case 'coaching_one_on_one':
    case 'coaching_box':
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

