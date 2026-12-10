import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTutoringCreditDeduction,
  calculateCommercialQuote,
  calculateRemainingMonthsUntilExam,
  DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  embedOrderSnapshotInUserNote,
  mapCommercialTermToDbBillingPeriod,
  normalizeCommercialServiceCatalog,
  parseCommercialOrderSnapshot,
  stripOrderSnapshotFromUserNote,
} from '../src/config/commercialCatalog';
import { getBranchTeacherBlueprint } from '../src/config/exams';
import { PaymentRequest, TutoringCreditWallet } from '../src/types';

test('Modüler ticari katalog: temel paketler ve eklenti aylık fiyatları doğru hesaplanır', () => {
  const mockOnly = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'mock_club_only',
    addonIds: [],
    billingTerm: 'monthly',
  });
  assert.equal(mockOnly.monthlyTotalTry, 1790);
  assert.equal(mockOnly.finalTotalTry, 1790);
  assert.equal(mockOnly.mappedPlanKey, 'student_plus');

  const coachingPlusMock = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_base',
    addonIds: ['mock_club_addon'],
    billingTerm: 'monthly',
  });
  assert.equal(coachingPlusMock.monthlyTotalTry, 4490 + 1500);
  assert.equal(coachingPlusMock.finalTotalTry, 5990);

  const coachingBundle = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_mock_bundle',
    addonIds: [],
    billingTerm: 'monthly',
  });
  assert.equal(coachingBundle.monthlyTotalTry, 5990);
  assert.equal(coachingBundle.mappedPlanKey, 'student_elite');

  const coachingWith4x50 = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_base',
    addonIds: ['tutoring_4x50'],
    billingTerm: 'monthly',
  });
  assert.equal(coachingWith4x50.monthlyTotalTry, 4490 + 5490);
  assert.equal(coachingWith4x50.totalTutoringCredits, 4);

  const coachingWith8x50 = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_base',
    addonIds: ['tutoring_8x50'],
    billingTerm: 'monthly',
  });
  assert.equal(coachingWith8x50.monthlyTotalTry, 4490 + 10490);
  assert.equal(coachingWith8x50.totalTutoringCredits, 8);

  const bundleWith4x50 = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_mock_bundle',
    addonIds: ['tutoring_4x50'],
    billingTerm: 'monthly',
  });
  assert.equal(bundleWith4x50.monthlyTotalTry, 5990 + 5490);

  const bundleWith8x50 = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_mock_bundle',
    addonIds: ['tutoring_8x50'],
    billingTerm: 'monthly',
  });
  assert.equal(bundleWith8x50.monthlyTotalTry, 5990 + 10490);
});

test('Anti-double-charge kuralı: Deneme Kulübü içeren paketlerde Deneme Kulübü eklentisi mükerrer ücretlendirilmez', () => {
  const bundleWithDuplicate = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_mock_bundle',
    addonIds: ['mock_club_addon', 'tutoring_4x50'],
    billingTerm: 'monthly',
  });

  assert.deepEqual(bundleWithDuplicate.ignoredDuplicateAddonIds, ['mock_club_addon']);
  assert.deepEqual(bundleWithDuplicate.appliedAddonIds, ['tutoring_4x50']);
  assert.equal(bundleWithDuplicate.monthlyTotalTry, 5990 + 5490);

  const mockOnlyWithDuplicate = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'mock_club_only',
    addonIds: ['mock_club_addon'],
    billingTerm: 'monthly',
  });
  assert.deepEqual(mockOnlyWithDuplicate.ignoredDuplicateAddonIds, ['mock_club_addon']);
  assert.equal(mockOnlyWithDuplicate.addonsMonthlyPriceTry, 0);
  assert.equal(mockOnlyWithDuplicate.monthlyTotalTry, 1790);

  // Aynı anda hem 4x50 hem 8x50 gönderilirse yalnızca 8x50 uygulanır (mükerrer özel ders engeli)
  const dualTutoring = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_base',
    addonIds: ['tutoring_4x50', 'tutoring_8x50'],
    billingTerm: 'monthly',
  });
  assert.deepEqual(dualTutoring.appliedAddonIds, ['tutoring_8x50']);
  assert.equal(dualTutoring.tutoringLessonsPerMonth, 8);
});

test('Sınava Kadar dinamik dönem hesabı ve indirim formülü birebir tutarlıdır', () => {
  const refDate = new Date(Date.UTC(2026, 11, 9)); // 2026-12-09
  const remaining = calculateRemainingMonthsUntilExam(
    'YKS',
    { YKS: '2027-06-14', LGS: '2027-06-06', KPSS: '2027-07-18' },
    refDate
  );
  // (2027-2026)*12 + (5 - 11) = 6; targetDay 14 > refDay 9 -> +1 => 7 ay
  assert.equal(remaining.monthsCount, 7);
  assert.equal(remaining.targetExamDate, '2027-06-14');

  const quote = calculateCommercialQuote({
    catalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId: 'coaching_mock_bundle',
    addonIds: ['tutoring_4x50'],
    billingTerm: 'exam_until',
    examType: 'YKS',
    referenceDate: refDate,
  });

  assert.equal(quote.monthsCount, 7);
  assert.equal(quote.monthlyTotalTry, 11480);
  assert.equal(quote.grossTotalTry, 11480 * 7);
  assert.equal(quote.discountPercent, 12);
  assert.equal(quote.finalTotalTry, Math.round(11480 * 7 * 0.88));
  assert.equal(quote.totalTutoringCredits, 7 * 4);
  assert.equal(mapCommercialTermToDbBillingPeriod('exam_until', 7), 'yearly');
  assert.equal(mapCommercialTermToDbBillingPeriod('exam_until', 6), '6m');
});

test('Özel ders kredisi düşümü bakiyeyi 0 altına indirmez ve 50 dk seans kaydı üretir', () => {
  const wallet: TutoringCreditWallet = {
    student_id: 'stu-tut-1',
    student_name: 'Zeynep Kaya',
    total_credits: 4,
    used_credits: 3,
    remaining_credits: 1,
    monthly_allowance: 4,
    lesson_duration_minutes: 50,
    active_bundle_label: 'Öğrenci Koçluğu + 4×50 dk Özel Ders',
  };

  const okResult = applyTutoringCreditDeduction({
    wallet,
    coachName: 'Ahmet Hoca',
    subject: 'Matematik',
    topic: 'Türev Alma Kuralları',
    sessionDate: '2026-12-09',
    durationMinutes: 50,
    creditsToDeduct: 1,
    notes: 'Verimli birebir ders tamamlandı.',
    recordedBy: 'mahfaza.co@gmail.com',
  });

  assert.equal(okResult.ok, true);
  if (okResult.ok) {
    assert.equal(okResult.updatedWallet.remaining_credits, 0);
    assert.equal(okResult.updatedWallet.used_credits, 4);
    assert.equal(okResult.sessionLog.duration_minutes, 50);
    assert.equal(okResult.sessionLog.subject, 'Matematik');
  }

  const emptyWallet: TutoringCreditWallet = okResult.ok
    ? okResult.updatedWallet
    : { ...wallet, remaining_credits: 0, used_credits: 4 };

  const failResult = applyTutoringCreditDeduction({
    wallet: emptyWallet,
    coachName: 'Ahmet Hoca',
    subject: 'Fizik',
    creditsToDeduct: 1,
    recordedBy: 'mahfaza.co@gmail.com',
  });

  assert.equal(failResult.ok, false);
  assert.equal(emptyWallet.remaining_credits, 0);
});

test('Sipariş snapshot gömme/ayrıştırma ve katalog normalizasyonu veri kaybı olmadan çalışır', () => {
  const quote = calculateCommercialQuote({
    catalog: normalizeCommercialServiceCatalog(DEFAULT_COMMERCIAL_SERVICE_CATALOG),
    basePlanId: 'coaching_base',
    addonIds: ['mock_club_addon', 'tutoring_4x50'],
    billingTerm: '3m',
  });

  const embedded = embedOrderSnapshotInUserNote('Havale açıklaması eklendi.', quote.pricingSnapshotJson);
  assert.equal(stripOrderSnapshotFromUserNote(embedded), 'Havale açıklaması eklendi.');

  const fakeReq = {
    id: 'req-1',
    user_id: 'stu-1',
    user_email: 'stu@mahfaza.co',
    user_name: 'Öğrenci',
    role_target: 'student',
    plan_key: quote.mappedPlanKey,
    plan_name_snapshot: quote.summaryLabel,
    billing_period: '3m',
    duration_months: quote.monthsCount,
    amount: quote.finalTotalTry,
    currency: 'TRY',
    reference_code: 'MHF-TEST1234',
    status: 'awaiting_payment',
    user_note: embedded,
    created_at: new Date().toISOString(),
  } satisfies PaymentRequest;

  const parsed = parseCommercialOrderSnapshot(fakeReq);
  assert.ok(parsed);
  assert.equal(parsed?.basePlanId, 'coaching_base');
  assert.equal(parsed?.totalTutoringCredits, 12);
  assert.equal(parsed?.finalTotalTry, quote.finalTotalTry);
});

test('Veli ve Branş Görüşmeleri branş şablonunda Eşit Ağırlık 7. ders olarak Felsefe bulunur', () => {
  const tmBranches = getBranchTeacherBlueprint('YKS', 'esit_agirlik');
  assert.equal(tmBranches.length, 7);
  assert.deepEqual(
    tmBranches.map((b) => b.branchName),
    ['Türkçe', 'Matematik', 'Geometri', 'Türk Dili ve Edebiyatı', 'Tarih', 'Coğrafya', 'Felsefe']
  );

  const mfBranches = getBranchTeacherBlueprint('YKS', 'sayisal');
  assert.equal(mfBranches.length, 6);

  const tsBranches = getBranchTeacherBlueprint('YKS', 'sozel');
  assert.equal(tsBranches.length, 5);
  assert.ok(tsBranches.some((b) => b.branchName === 'Felsefe'));
});

test('Senkronize fiyatlandırma: Birebir Koçluk, Koçluk Kutusu ve mevcut 4+4 paketler 1/3/6/12 dönemlerle eksiksizdir', async () => {
  const {
    BILLING_TERM_OPTIONS,
    DEFAULT_SUBSCRIPTION_PLANS,
    estimateSubscriptionMonthlyRevenueTry,
    getPlanCategory,
    getPlanTermPricingBreakdown,
    mergeWithCanonicalPlans,
  } = await import('../src/services/featureGate');
  const { embedCoachingBoxMetaInNote, parseCoachingBoxMetaFromNote } = await import(
    '../src/services/commercialService'
  );

  assert.deepEqual(BILLING_TERM_OPTIONS, [1, 3, 6, 12]);

  const coachingOneOnOne = DEFAULT_SUBSCRIPTION_PLANS.find(
    (p) => p.plan_key === 'coaching_one_on_one'
  );
  const coachingBox = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'coaching_box');
  assert.ok(coachingOneOnOne);
  assert.ok(coachingBox);
  assert.equal(getPlanCategory(coachingOneOnOne), 'coaching_box');
  assert.equal(getPlanCategory(coachingBox), 'coaching_box');

  // Mahfaza Birebir Koçluk: 3.990 / 10.770 / 20.340 / 38.300
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 1).totalPrice, 3990);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 3).totalPrice, 10770);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 3).monthlyEquivalent, 3590);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 3).discountPercent, 10);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 6).totalPrice, 20340);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 6).monthlyEquivalent, 3390);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 6).discountPercent, 15);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 12).totalPrice, 38300);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 12).monthlyEquivalent, 3192);
  assert.equal(getPlanTermPricingBreakdown(coachingOneOnOne, 12).discountPercent, 20);

  // Mahfaza Koçluk Kutusu: 5.490 / 14.820 / 27.990 / 52.700
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 1).totalPrice, 5490);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 3).totalPrice, 14820);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 3).monthlyEquivalent, 4940);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 3).discountPercent, 10);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 6).totalPrice, 27990);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 6).monthlyEquivalent, 4665);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 6).discountPercent, 15);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 12).totalPrice, 52700);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 12).monthlyEquivalent, 4392);
  assert.equal(getPlanTermPricingBreakdown(coachingBox, 12).discountPercent, 20);

  // Mevcut 4 dijital öğrenci + 4 koç paketi korunur
  const digitalStudentKeys = DEFAULT_SUBSCRIPTION_PLANS.filter(
    (p) => getPlanCategory(p) === 'digital_student'
  ).map((p) => p.plan_key);
  const coachKeys = DEFAULT_SUBSCRIPTION_PLANS.filter((p) => getPlanCategory(p) === 'coach').map(
    (p) => p.plan_key
  );
  assert.deepEqual(digitalStudentKeys, [
    'student_free',
    'student_plus',
    'student_pro',
    'student_elite',
  ]);
  assert.deepEqual(coachKeys, [
    'coach_free',
    'coach_starter',
    'coach_pro',
    'coach_enterprise',
  ]);

  // Süper Admin fiyat güncellemesi tek kaynak merge ile anında yansır
  const editedPlans = mergeWithCanonicalPlans([
    { ...coachingBox, price_1m: 5990, monthly_price: 5990 },
  ]);
  const updatedBox = editedPlans.find((p) => p.plan_key === 'coaching_box');
  assert.equal(updatedBox?.price_1m, 5990);
  assert.equal(editedPlans.length, DEFAULT_SUBSCRIPTION_PLANS.length);

  // MRR hesabı tek kaynaktan doğru çalışır
  const mrr3m = estimateSubscriptionMonthlyRevenueTry(
    {
      id: 'sub-1',
      user_id: 'u-1',
      plan_key: 'coaching_box',
      billing_period: '3m',
      status: 'active',
      started_at: '2026-12-01T00:00:00.000Z',
      expires_at: '2027-03-01T00:00:00.000Z',
    },
    DEFAULT_SUBSCRIPTION_PLANS
  );
  assert.equal(mrr3m, 4940);

  // Koçluk Kutusu alan & adres metadata gömme/ayrıştırma
  const noteWithBox = embedCoachingBoxMetaInNote('Havale notu', {
    boxField: 'EA',
    shippingAddress: 'Kadıköy / İstanbul',
  });
  const parsedBox = parseCoachingBoxMetaFromNote(noteWithBox);
  assert.deepEqual(parsedBox, {
    boxField: 'EA',
    shippingAddress: 'Kadıköy / İstanbul',
  });
});

