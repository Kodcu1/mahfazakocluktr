import {
  CommercialAddonCatalogEntry,
  CommercialAddonId,
  CommercialBasePlanId,
  CommercialBillingTerm,
  CommercialPeriodDiscountRule,
  CommercialQuoteResult,
  CommercialServiceCatalog,
  ExamType,
  PaidBillingPeriod,
  PaymentRequest,
  TutoringCreditWallet,
  TutoringSessionLog,
} from '../types';

export const COMMERCIAL_CATALOG_CFG_TITLE = '__MAHFAZA_CFG__:commercial_service_catalog';
export const TUTORING_LEDGER_CFG_TITLE = '__MAHFAZA_CFG__:tutoring_credit_ledger';
export const SNAPSHOT_NOTE_MARKER = '[MHF_ORDER_SNAPSHOT]:';

export const DEFAULT_EXAM_TARGET_DATES: Record<ExamType, string> = {
  YKS: '2027-06-14',
  LGS: '2027-06-06',
  KPSS: '2027-07-18',
};

export const DEFAULT_COMMERCIAL_BASE_PLANS: CommercialServiceCatalog['basePlans'] = [
  {
    id: 'mock_club_only',
    mappedPlanKey: 'student_plus',
    name: 'Deneme Kulübü',
    tagline: 'Düzenli deneme analizi, konu eksikleri takibi ve sıralama ölçümü',
    monthlyPriceTry: 1790,
    includesMockClub: true,
    includesCoaching: false,
    badgeLabel: 'Sınav Odaklı',
    features: [
      'Gelişmiş deneme net & yanlış analizleri',
      'Konu bazlı ilerleme ve hata takip defteri',
      'Lig ve dönem sıralama istatistikleri',
    ],
    active: true,
    visible: true,
    sortOrder: 1,
  },
  {
    id: 'coaching_base',
    mappedPlanKey: 'student_pro',
    name: 'Öğrenci Koçluğu',
    tagline: 'Birebir akademik koçluk, haftalık görev programı ve tam gelişim takibi',
    monthlyPriceTry: 4490,
    includesMockClub: false,
    includesCoaching: true,
    badgeLabel: 'Popüler',
    features: [
      'Haftalık kişiselleştirilmiş koç programı & kanıt onayı',
      'Veli ve branş öğretmenleri görüşme değerlendirmeleri',
      'Sınırsız görev, PDF raporlar ve Kahraman Stüdyosu',
    ],
    active: true,
    visible: true,
    sortOrder: 2,
  },
  {
    id: 'coaching_mock_bundle',
    mappedPlanKey: 'student_elite',
    name: 'Koçluk + Deneme Kulübü',
    tagline: 'Tam akademik koçluk ve Deneme Kulübü tek avantajlı pakette',
    monthlyPriceTry: 5990,
    includesMockClub: true,
    includesCoaching: true,
    badgeLabel: 'En Avantajlı',
    features: [
      'Tüm Öğrenci Koçluğu özellikleri dahil',
      'Tüm Deneme Kulübü analiz & ölçüm sistemi dahil',
      '290 TL/ay paket avantajı ve öncelikli koçluk araçları',
    ],
    active: true,
    visible: true,
    sortOrder: 3,
  },
];

export const DEFAULT_COMMERCIAL_ADDONS: CommercialAddonCatalogEntry[] = [
  {
    id: 'mock_club_addon',
    name: 'Deneme Kulübü Eklentisi',
    description: 'Koçluk ana paketine Türkiye geneli deneme ve detaylı analiz kulübünü ekler.',
    monthlyPriceTry: 1500,
    tutoringLessonsPerMonth: 0,
    lessonDurationMinutes: 0,
    badgeLabel: '+1.500 ₺/ay',
    active: true,
    visible: true,
    sortOrder: 1,
  },
  {
    id: 'tutoring_4x50',
    name: '4 Ders Birebir Özel Ders (4×50 dk)',
    description: 'Aylık 4 adet 50 dakikalık canlı birebir branş dersi kredisi tanımlar.',
    monthlyPriceTry: 5490,
    tutoringLessonsPerMonth: 4,
    lessonDurationMinutes: 50,
    badgeLabel: '4×50 dk/ay',
    active: true,
    visible: true,
    sortOrder: 2,
  },
  {
    id: 'tutoring_8x50',
    name: '8 Ders Birebir Özel Ders (8×50 dk)',
    description: 'Aylık 8 adet 50 dakikalık yoğun birebir branş dersi kredisi tanımlar.',
    monthlyPriceTry: 10490,
    tutoringLessonsPerMonth: 8,
    lessonDurationMinutes: 50,
    badgeLabel: '8×50 dk/ay',
    active: true,
    visible: true,
    sortOrder: 3,
  },
];

export const DEFAULT_COMMERCIAL_PERIOD_RULES: CommercialPeriodDiscountRule[] = [
  { term: 'monthly', label: 'Aylık (1 Ay)', months: 1, discountPercent: 0, active: true },
  { term: '3m', label: '3 Aylık', months: 3, discountPercent: 5, badgeLabel: '%5 İndirim', active: true },
  { term: '6m', label: '6 Aylık', months: 6, discountPercent: 10, badgeLabel: '%10 İndirim', active: true },
  { term: 'exam_until', label: 'Sınava Kadar', months: null, discountPercent: 12, badgeLabel: 'Sınav Dönemi', active: true },
  { term: '12m', label: '12 Aylık', months: 12, discountPercent: 18, badgeLabel: '%18 İndirim', active: true },
];

export const DEFAULT_COMMERCIAL_SERVICE_CATALOG: CommercialServiceCatalog = {
  version: 1,
  currency: 'TRY',
  basePlans: DEFAULT_COMMERCIAL_BASE_PLANS,
  addons: DEFAULT_COMMERCIAL_ADDONS,
  periodRules: DEFAULT_COMMERCIAL_PERIOD_RULES,
  examTargetDates: { ...DEFAULT_EXAM_TARGET_DATES },
};

export function normalizeCommercialServiceCatalog(
  raw?: Partial<CommercialServiceCatalog> | null
): CommercialServiceCatalog {
  const incomingPlans = Array.isArray(raw?.basePlans) ? raw.basePlans : [];
  const basePlans = DEFAULT_COMMERCIAL_BASE_PLANS.map((def) => {
    const match = incomingPlans.find((p) => p?.id === def.id);
    if (!match) return { ...def, features: [...def.features] };
    return {
      ...def,
      name: typeof match.name === 'string' && match.name.trim() ? match.name.trim() : def.name,
      tagline: typeof match.tagline === 'string' ? match.tagline : def.tagline,
      monthlyPriceTry: Math.max(0, Math.round(Number(match.monthlyPriceTry ?? def.monthlyPriceTry))),
      badgeLabel: typeof match.badgeLabel === 'string' ? match.badgeLabel : def.badgeLabel,
      features: Array.isArray(match.features) && match.features.length > 0 ? match.features : [...def.features],
      active: typeof match.active === 'boolean' ? match.active : def.active,
      visible: typeof match.visible === 'boolean' ? match.visible : def.visible,
      sortOrder: typeof match.sortOrder === 'number' ? match.sortOrder : def.sortOrder,
    };
  }).sort((a, b) => a.sortOrder - b.sortOrder);

  const incomingAddons = Array.isArray(raw?.addons) ? raw.addons : [];
  const addons = DEFAULT_COMMERCIAL_ADDONS.map((def) => {
    const match = incomingAddons.find((a) => a?.id === def.id);
    if (!match) return { ...def };
    return {
      ...def,
      name: typeof match.name === 'string' && match.name.trim() ? match.name.trim() : def.name,
      description: typeof match.description === 'string' ? match.description : def.description,
      monthlyPriceTry: Math.max(0, Math.round(Number(match.monthlyPriceTry ?? def.monthlyPriceTry))),
      tutoringLessonsPerMonth: Math.max(
        0,
        Math.round(Number(match.tutoringLessonsPerMonth ?? def.tutoringLessonsPerMonth))
      ),
      lessonDurationMinutes: Math.max(
        0,
        Math.round(Number(match.lessonDurationMinutes ?? def.lessonDurationMinutes))
      ),
      badgeLabel: typeof match.badgeLabel === 'string' ? match.badgeLabel : def.badgeLabel,
      active: typeof match.active === 'boolean' ? match.active : def.active,
      visible: typeof match.visible === 'boolean' ? match.visible : def.visible,
      sortOrder: typeof match.sortOrder === 'number' ? match.sortOrder : def.sortOrder,
    };
  }).sort((a, b) => a.sortOrder - b.sortOrder);

  const incomingRules = Array.isArray(raw?.periodRules) ? raw.periodRules : [];
  const periodRules = DEFAULT_COMMERCIAL_PERIOD_RULES.map((def) => {
    const match = incomingRules.find((r) => r?.term === def.term);
    if (!match) return { ...def };
    return {
      ...def,
      label: typeof match.label === 'string' && match.label.trim() ? match.label.trim() : def.label,
      discountPercent: Math.min(60, Math.max(0, Number(match.discountPercent ?? def.discountPercent))),
      badgeLabel: typeof match.badgeLabel === 'string' ? match.badgeLabel : def.badgeLabel,
      active: typeof match.active === 'boolean' ? match.active : def.active,
    };
  });

  const examTargetDates: Record<ExamType, string> = {
    YKS: isValidIsoDate(raw?.examTargetDates?.YKS) ? raw!.examTargetDates!.YKS : DEFAULT_EXAM_TARGET_DATES.YKS,
    LGS: isValidIsoDate(raw?.examTargetDates?.LGS) ? raw!.examTargetDates!.LGS : DEFAULT_EXAM_TARGET_DATES.LGS,
    KPSS: isValidIsoDate(raw?.examTargetDates?.KPSS) ? raw!.examTargetDates!.KPSS : DEFAULT_EXAM_TARGET_DATES.KPSS,
  };

  return {
    version: typeof raw?.version === 'number' && raw.version > 0 ? raw.version : 1,
    currency: 'TRY',
    basePlans,
    addons,
    periodRules,
    examTargetDates,
    updatedAt: raw?.updatedAt,
    updatedBy: raw?.updatedBy,
  };
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

/**
 * Calculates calendar billing periods remaining until the target exam date.
 * Formula: Kalan Dönem = full/ceiling calendar months from referenceDate to targetExamDate, clamped [1, 24].
 */
export function calculateRemainingMonthsUntilExam(
  examType: ExamType,
  examTargetDates: Record<ExamType, string> = DEFAULT_EXAM_TARGET_DATES,
  referenceDate: Date = new Date()
): { monthsCount: number; targetExamDate: string } {
  const targetIso = examTargetDates[examType] || DEFAULT_EXAM_TARGET_DATES.YKS;
  const [yStr, mStr, dStr] = targetIso.split('-');
  const targetYear = Number(yStr);
  const targetMonthZeroBased = Number(mStr) - 1;
  const targetDay = Number(dStr);

  if (!Number.isFinite(targetYear) || !Number.isFinite(targetMonthZeroBased)) {
    return { monthsCount: 6, targetExamDate: DEFAULT_EXAM_TARGET_DATES.YKS };
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonthZeroBased = referenceDate.getUTCMonth();
  const refDay = referenceDate.getUTCDate();

  let months = (targetYear - refYear) * 12 + (targetMonthZeroBased - refMonthZeroBased);
  if (targetDay > refDay) {
    months += 1;
  }
  const monthsCount = Math.min(24, Math.max(1, months));
  return { monthsCount, targetExamDate: targetIso };
}

/**
 * Canonical modular quote engine.
 * - Anti-double-charge: if basePlan already includesMockClub (mock_club_only or coaching_mock_bundle),
 *   'mock_club_addon' is ignored and never charged twice.
 * - Mutually exclusive tutoring tier: if both tutoring_4x50 and tutoring_8x50 are passed, only tutoring_8x50 applies.
 * - Exam-until formula: Brüt = Kalan Dönem × Aylık Tutar, Toplam = round(Brüt × (1 - İndirim / 100)).
 */
export function calculateCommercialQuote(params: {
  catalog?: CommercialServiceCatalog | null;
  basePlanId: CommercialBasePlanId;
  addonIds?: CommercialAddonId[];
  billingTerm: CommercialBillingTerm;
  examType?: ExamType;
  referenceDate?: Date;
}): CommercialQuoteResult {
  const catalog = normalizeCommercialServiceCatalog(params.catalog);
  const basePlan =
    catalog.basePlans.find((p) => p.id === params.basePlanId) ||
    catalog.basePlans.find((p) => p.id === 'coaching_base') ||
    catalog.basePlans[0];

  const requestedAddons = Array.from(new Set(params.addonIds || []));
  const ignoredDuplicateAddonIds: CommercialAddonId[] = [];
  const appliedAddonIds: CommercialAddonId[] = [];

  for (const addonId of requestedAddons) {
    const addon = catalog.addons.find((a) => a.id === addonId && a.active);
    if (!addon) continue;

    if (addonId === 'mock_club_addon' && basePlan.includesMockClub) {
      ignoredDuplicateAddonIds.push('mock_club_addon');
      continue;
    }

    if (addonId === 'tutoring_4x50' && requestedAddons.includes('tutoring_8x50')) {
      continue;
    }

    appliedAddonIds.push(addonId);
  }

  const appliedAddons = appliedAddonIds
    .map((id) => catalog.addons.find((a) => a.id === id)!)
    .filter(Boolean);

  const baseMonthlyPriceTry = Math.max(0, Math.round(basePlan.monthlyPriceTry));
  const addonsMonthlyPriceTry = appliedAddons.reduce(
    (sum, a) => sum + Math.max(0, Math.round(a.monthlyPriceTry)),
    0
  );
  const monthlyTotalTry = baseMonthlyPriceTry + addonsMonthlyPriceTry;

  const periodRule =
    catalog.periodRules.find((r) => r.term === params.billingTerm) ||
    catalog.periodRules[0];

  const examType: ExamType = params.examType || 'YKS';
  let monthsCount = periodRule.months ?? 1;
  let targetExamDate: string | undefined;

  if (params.billingTerm === 'exam_until') {
    const examCalc = calculateRemainingMonthsUntilExam(
      examType,
      catalog.examTargetDates,
      params.referenceDate
    );
    monthsCount = examCalc.monthsCount;
    targetExamDate = examCalc.targetExamDate;
  }

  const grossTotalTry = monthlyTotalTry * monthsCount;
  const discountPercent = Math.min(60, Math.max(0, Number(periodRule.discountPercent || 0)));
  const finalTotalTry = Math.round(grossTotalTry * (1 - discountPercent / 100));
  const discountAmountTry = Math.max(0, grossTotalTry - finalTotalTry);

  const tutoringLessonsPerMonth = appliedAddons.reduce(
    (sum, a) => sum + Math.max(0, a.tutoringLessonsPerMonth),
    0
  );
  const totalTutoringCredits = tutoringLessonsPerMonth * monthsCount;
  const lessonDurationMinutes =
    appliedAddons.find((a) => a.lessonDurationMinutes > 0)?.lessonDurationMinutes || 50;

  const appliedAddonNames = appliedAddons.map((a) => a.name);
  const summaryLabel =
    appliedAddonNames.length > 0
      ? `${basePlan.name} + ${appliedAddonNames.join(' + ')}`
      : basePlan.name;

  const snapshotObj = {
    v: 1,
    basePlanId: basePlan.id,
    basePlanName: basePlan.name,
    appliedAddonIds,
    appliedAddonNames,
    billingTerm: params.billingTerm,
    monthsCount,
    examType: params.billingTerm === 'exam_until' ? examType : undefined,
    targetExamDate,
    monthlyTotalTry,
    grossTotalTry,
    discountPercent,
    finalTotalTry,
    tutoringLessonsPerMonth,
    totalTutoringCredits,
    lessonDurationMinutes,
  };

  return {
    basePlanId: basePlan.id,
    basePlanName: basePlan.name,
    mappedPlanKey: basePlan.mappedPlanKey,
    appliedAddonIds,
    appliedAddonNames,
    ignoredDuplicateAddonIds,
    billingTerm: params.billingTerm,
    billingTermLabel:
      params.billingTerm === 'exam_until'
        ? `Sınava Kadar (${examType} · ${monthsCount} Ay)`
        : periodRule.label,
    examType: params.billingTerm === 'exam_until' ? examType : undefined,
    targetExamDate,
    monthsCount,
    baseMonthlyPriceTry,
    addonsMonthlyPriceTry,
    monthlyTotalTry,
    grossTotalTry,
    discountPercent,
    discountAmountTry,
    finalTotalTry,
    tutoringLessonsPerMonth,
    totalTutoringCredits,
    lessonDurationMinutes,
    summaryLabel,
    pricingSnapshotJson: JSON.stringify(snapshotObj),
  };
}

export function mapCommercialTermToDbBillingPeriod(
  term: CommercialBillingTerm,
  monthsCount: number
): PaidBillingPeriod {
  if (term === '3m') return '3m';
  if (term === '6m') return '6m';
  if (term === '12m') return '12m';
  if (term === 'monthly') return 'monthly';
  // exam_until maps cleanly to 'yearly' or '9m'/'6m'/'3m' to satisfy existing DB CHECK constraint while storing exact duration_months
  if (monthsCount === 3) return '3m';
  if (monthsCount === 6) return '6m';
  if (monthsCount === 9) return '9m';
  if (monthsCount === 12) return '12m';
  return 'yearly';
}

export function stripOrderSnapshotFromUserNote(userNote?: string | null): string {
  if (!userNote) return '';
  const idx = userNote.indexOf(SNAPSHOT_NOTE_MARKER);
  if (idx === -1) return userNote.trim();
  return userNote.slice(0, idx).trim();
}

export function embedOrderSnapshotInUserNote(cleanNote: string, snapshotJson: string): string {
  const base = cleanNote.trim();
  return base ? `${base}\n${SNAPSHOT_NOTE_MARKER}${snapshotJson}` : `${SNAPSHOT_NOTE_MARKER}${snapshotJson}`;
}

export interface ParsedOrderSnapshot {
  basePlanId?: CommercialBasePlanId;
  basePlanName?: string;
  appliedAddonIds?: CommercialAddonId[];
  appliedAddonNames?: string[];
  billingTerm?: CommercialBillingTerm;
  monthsCount?: number;
  monthlyTotalTry?: number;
  discountPercent?: number;
  finalTotalTry?: number;
  tutoringLessonsPerMonth?: number;
  totalTutoringCredits?: number;
  lessonDurationMinutes?: number;
}

export function parseCommercialOrderSnapshot(req: PaymentRequest): ParsedOrderSnapshot | null {
  const note = req.user_note || '';
  const idx = note.indexOf(SNAPSHOT_NOTE_MARKER);
  if (idx === -1) return null;
  const jsonPart = note.slice(idx + SNAPSHOT_NOTE_MARKER.length).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    return parsed && typeof parsed === 'object' ? (parsed as ParsedOrderSnapshot) : null;
  } catch {
    return null;
  }
}

export function applyTutoringCreditDeduction(params: {
  wallet: TutoringCreditWallet;
  coachId?: string | null;
  coachName: string;
  subject: string;
  topic?: string;
  sessionDate?: string;
  durationMinutes?: number;
  creditsToDeduct?: number;
  notes?: string;
  recordedBy: string;
}):
  | { ok: true; updatedWallet: TutoringCreditWallet; sessionLog: TutoringSessionLog }
  | { ok: false; error: string } {
  const {
    wallet,
    coachId = null,
    coachName,
    subject,
    topic = '',
    sessionDate = new Date().toISOString().slice(0, 10),
    durationMinutes = 50,
    creditsToDeduct = 1,
    notes = '',
    recordedBy,
  } = params;

  const deduct = Math.round(Number(creditsToDeduct));
  if (!Number.isFinite(deduct) || deduct <= 0) {
    return { ok: false, error: 'Düşülecek özel ders kredisi 1 veya daha büyük tam sayı olmalıdır.' };
  }
  if (!subject.trim()) {
    return { ok: false, error: 'Lütfen ders/branş bilgisini giriniz.' };
  }
  if ((wallet.remaining_credits || 0) < deduct) {
    return {
      ok: false,
      error: `Yeterli özel ders kredisi bulunmuyor (Mevcut: ${wallet.remaining_credits}, İstenen: ${deduct}).`,
    };
  }

  const nowIso = new Date().toISOString();
  const nextUsed = Math.max(0, (wallet.used_credits || 0) + deduct);
  const nextRemaining = Math.max(0, (wallet.remaining_credits || 0) - deduct);

  const updatedWallet: TutoringCreditWallet = {
    ...wallet,
    used_credits: nextUsed,
    remaining_credits: nextRemaining,
    updated_at: nowIso,
  };

  const sessionLog: TutoringSessionLog = {
    id: `tut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    student_id: wallet.student_id,
    student_name: wallet.student_name,
    coach_id: coachId,
    coach_name: coachName.trim() || 'Akademik Koç',
    subject: subject.trim(),
    topic: topic.trim(),
    session_date: sessionDate,
    duration_minutes: Math.max(30, Math.min(120, Math.round(durationMinutes || 50))),
    credits_deducted: deduct,
    notes: notes.trim(),
    recorded_by: recordedBy,
    created_at: nowIso,
  };

  return { ok: true, updatedWallet, sessionLog };
}
