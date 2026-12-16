import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateDynamicPeriodPricing,
  DEFAULT_SUBSCRIPTION_PLANS,
  getPlanTermPricingBreakdown,
  mergeWithCanonicalPlans,
  reconcilePlanWithCanonicalPricing,
  sanitizePlanFeatures,
} from '../src/services/featureGate';
import { SubscriptionPlan } from '../src/types';

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

test('Central dynamic billing calculator applies exact 1/3/6/12-month formulas', () => {
  // Öğrenci Plus: 379 TL / ay
  const plus1 = calculateDynamicPeriodPricing(379, 1);
  assert.equal(plus1.periodListPrice, 379);
  assert.equal(plus1.discountAmount, 0);
  assert.equal(plus1.finalPeriodPrice, 379);
  assert.equal(plus1.effectiveMonthlyPrice, 379);

  const plus3 = calculateDynamicPeriodPricing(379, 3);
  assert.equal(plus3.periodListPrice, 1137);
  assert.equal(plus3.discountAmount, 114);
  assert.equal(plus3.finalPeriodPrice, 1023);
  assert.equal(plus3.effectiveMonthlyPrice, 341);

  const plus6 = calculateDynamicPeriodPricing(379, 6);
  assert.equal(plus6.periodListPrice, 2274);
  assert.equal(plus6.discountAmount, 341);
  assert.equal(plus6.finalPeriodPrice, 1933);
  assert.equal(plus6.effectiveMonthlyPrice, 322);

  const plus12 = calculateDynamicPeriodPricing(379, 12);
  assert.equal(plus12.periodListPrice, 4548);
  assert.equal(plus12.discountAmount, 910);
  assert.equal(plus12.finalPeriodPrice, 3638);
  assert.equal(plus12.effectiveMonthlyPrice, 303);

  // Öğrenci Pro: 549 TL / ay (exact prompt example: ₺494/ay, ₺1.482 total, ₺165 savings)
  const pro3 = calculateDynamicPeriodPricing(549, 3);
  assert.equal(pro3.periodListPrice, 1647);
  assert.equal(pro3.discountAmount, 165);
  assert.equal(pro3.finalPeriodPrice, 1482);
  assert.equal(pro3.effectiveMonthlyPrice, 494);

  const pro6 = calculateDynamicPeriodPricing(549, 6);
  assert.equal(pro6.finalPeriodPrice, 2800);
  assert.equal(pro6.effectiveMonthlyPrice, 467);
  assert.equal(pro6.discountAmount, 494);

  const pro12 = calculateDynamicPeriodPricing(549, 12);
  assert.equal(pro12.finalPeriodPrice, 5270);
  assert.equal(pro12.effectiveMonthlyPrice, 439);
  assert.equal(pro12.discountAmount, 1318);

  // Öğrenci Elite: 749 TL / ay
  const elite3 = calculateDynamicPeriodPricing(749, 3);
  assert.equal(elite3.finalPeriodPrice, 2022);
  assert.equal(elite3.effectiveMonthlyPrice, 674);
  assert.equal(elite3.discountAmount, 225);

  const elite6 = calculateDynamicPeriodPricing(749, 6);
  assert.equal(elite6.finalPeriodPrice, 3820);
  assert.equal(elite6.effectiveMonthlyPrice, 637);
  assert.equal(elite6.discountAmount, 674);

  const elite12 = calculateDynamicPeriodPricing(749, 12);
  assert.equal(elite12.finalPeriodPrice, 7190);
  assert.equal(elite12.effectiveMonthlyPrice, 599);
  assert.equal(elite12.discountAmount, 1798);
});

test('Default digital & coaching plans produce exact monthly-first and period totals', () => {
  const free = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'student_free')!;
  const plus = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'student_plus')!;
  const pro = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'student_pro')!;
  const elite = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'student_elite')!;
  const oneOnOne = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'coaching_one_on_one')!;
  const box = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'coaching_box')!;

  assert.equal(getPlanTermPricingBreakdown(free, 3).isFree, true);
  assert.equal(getPlanTermPricingBreakdown(plus, 1).finalPeriodPrice, 379);
  assert.equal(getPlanTermPricingBreakdown(pro, 1).finalPeriodPrice, 549);
  assert.equal(pro.badge_label, 'EN ÇOK TERCİH EDİLEN');
  assert.equal(getPlanTermPricingBreakdown(elite, 1).finalPeriodPrice, 749);

  const pro3 = getPlanTermPricingBreakdown(pro, 3);
  assert.equal(pro3.effectiveMonthlyPrice, 494);
  assert.equal(pro3.monthlyListPrice, 549);
  assert.equal(pro3.finalPeriodPrice, 1482);
  assert.equal(pro3.discountAmount, 165);
  assert.equal(pro3.discountPercent, 10);

  const coaching3 = getPlanTermPricingBreakdown(oneOnOne, 3);
  assert.equal(coaching3.effectiveMonthlyPrice, 3590);
  assert.equal(coaching3.monthlyListPrice, 3990);
  assert.equal(coaching3.finalPeriodPrice, 10770);
  assert.equal(coaching3.discountAmount, 1200);
  assert.equal(coaching3.discountPercent, 10);

  const box12 = getPlanTermPricingBreakdown(box, 12);
  assert.equal(box12.finalPeriodPrice, 52700);
  assert.equal(box12.effectiveMonthlyPrice, Math.round(52700 / 12));
  assert.equal(box12.discountAmount, 5490 * 12 - 52700);
});

test('Super Admin overrides and custom discount rates recalculate cleanly without breaking legacy seed migration', () => {
  // 1. Legacy untouched DB seed upgrades automatically to 379/549/749
  const legacyDbRows: SubscriptionPlan[] = [
    {
      ...DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'student_pro')!,
      monthly_price: 500,
      price_1m: 500,
      price_3m: 1499,
      price_6m: 2759,
      price_12m: 4799,
      yearly_price: 4799,
    },
  ];
  const mergedWithoutAdminOverride = mergeWithCanonicalPlans(legacyDbRows, null);
  const upgradedPro = mergedWithoutAdminOverride.find((p) => p.plan_key === 'student_pro')!;
  assert.equal(upgradedPro.monthly_price, 549);
  assert.equal(upgradedPro.price_3m, 1482);

  // 2. Explicit Super Admin override is ALWAYS respected (even custom monthly price & custom discount rate)
  const adminOverride: SubscriptionPlan = {
    ...upgradedPro,
    monthly_price: 600,
    price_1m: 600,
    discount_3m_pct: 12,
    price_3m: null,
  };
  const reconciledAdmin = reconcilePlanWithCanonicalPricing(adminOverride);
  const bd = getPlanTermPricingBreakdown(reconciledAdmin, 3);
  assert.equal(bd.monthlyListPrice, 600);
  assert.equal(bd.discountAmount, 216); // round(1800 * 0.12)
  assert.equal(bd.finalPeriodPrice, 1584);
  assert.equal(bd.effectiveMonthlyPrice, 528);
});

test('Zero remaining Frekans.co / frekans.co branding references and Mahfaza Topluluk Erişimi present', () => {
  const root = process.cwd();
  const srcFiles = collectSourceFiles(path.join(root, 'src'));
  const filesToScan = [...srcFiles, path.join(root, 'server.ts')];

  const offenders: string[] = [];
  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    if (/frekans\.co/i.test(content)) {
      offenders.push(path.relative(root, file));
    }
  }
  assert.deepEqual(offenders, [], `Found leftover Frekans.co references in: ${offenders.join(', ')}`);

  // Verify feature sanitizer cleans legacy cached DB strings too
  const sanitized = sanitizePlanFeatures(['Frekans.co Topluluk Erişimi', 'Özel Rapor']);
  assert.deepEqual(sanitized, ['Mahfaza Topluluk Erişimi', 'Özel Rapor']);

  // Verify DEFAULT_SUBSCRIPTION_PLANS expose Mahfaza Topluluk Erişimi
  const coachingOneOnOne = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'coaching_one_on_one')!;
  const studentPro = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.plan_key === 'student_pro')!;
  assert.ok(coachingOneOnOne.features?.includes('Mahfaza Topluluk Erişimi'));
  assert.ok(studentPro.features?.includes('Mahfaza Topluluk Erişimi'));
});

test('LandingPage renders Monthly-First visual hierarchy and AuthModal/commercialService resolve authoritative totals', () => {
  const root = process.cwd();
  const landingSource = fs.readFileSync(path.join(root, 'src/components/LandingPage.tsx'), 'utf8');
  const commercialSource = fs.readFileSync(path.join(root, 'src/services/commercialService.ts'), 'utf8');

  const monthlyIdx = landingSource.indexOf('breakdown.effectiveMonthlyPrice');
  const totalIdx = landingSource.indexOf('breakdown.finalPeriodPrice');
  const savingsIdx = landingSource.indexOf('dönem avantajı');
  assert.ok(monthlyIdx > 0, 'LandingPage should render effectiveMonthlyPrice');
  assert.ok(totalIdx > monthlyIdx, 'Effective monthly price must appear above total period payment');
  assert.ok(savingsIdx > totalIdx, 'Total period savings highlight must appear in summary box');
  assert.ok(
    landingSource.includes('Normal aylık fiyat:'),
    'LandingPage should render crossed-out original monthly list price'
  );
  assert.ok(
    commercialSource.includes('loadPublicSubscriptionPlans()'),
    'createHavalePaymentRequest should resolve authoritative live catalog pricing'
  );
});
