import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CHARACTER_CATALOG,
  extractOwnedCharacterItemIds,
  mergeCharacterCatalog,
  normalizeCharacterAppearance,
} from '../src/config/fantasyAcademyCatalog.ts';
import {
  DEFAULT_WELCOME_WHEEL_CAMPAIGN,
  evaluateWelcomeCouponDiscount,
  normalizeWelcomeWheelCampaign,
  selectSpinSegment,
} from '../src/config/welcomeWheelConfig.ts';
import type { WelcomeCouponRecord } from '../src/types.ts';

test('Dual-equip appearance keeps weaponId and shieldId completely independent', () => {
  const appearance = normalizeCharacterAppearance({
    genderAppearance: 'erkek',
    weaponId: 'weapon-iron-100',
    shieldId: 'shield-oak-5',
  });
  assert.equal(appearance.weaponId, 'weapon-iron-100');
  assert.equal(appearance.equippedWeaponId, 'weapon-iron-100');
  assert.equal(appearance.shieldId, 'shield-oak-5');
  assert.equal(appearance.equippedShieldId, 'shield-oak-5');

  // Alias fields also hydrate cleanly
  const fromAlias = normalizeCharacterAppearance({
    genderAppearance: 'kiz',
    equippedWeaponId: 'weapon-gold-2500',
    equippedShieldId: 'shield-emerald-20',
  });
  assert.equal(fromAlias.weaponId, 'weapon-gold-2500');
  assert.equal(fromAlias.shieldId, 'shield-emerald-20');
});

test('Super Admin manual equipment grant unlocks milestone sword & shield before threshold and deletedIds filters custom items safely', () => {
  const customSword = {
    ...DEFAULT_CHARACTER_CATALOG.find((i) => i.slot === 'weapon' && i.visualVariant !== 'none')!,
    id: 'weapon-custom-10000',
    name: '10.000 Soru Kılıcı',
    milestoneTarget: 10000,
  };
  const merged = mergeCharacterCatalog([customSword], ['weapon-none', 'shield-none']);
  assert.ok(merged.some((i) => i.id === 'weapon-custom-10000'));
  // weapon-none and shield-none can never be deleted
  assert.ok(merged.some((i) => i.id === 'weapon-none'));
  assert.ok(merged.some((i) => i.id === 'shield-none'));

  // Without manual grant and with 0 questions/exams, 10k sword & 5-exam shield stay locked
  const lockedOwned = extractOwnedCharacterItemIds({
    catalog: merged,
    xpTransactions: [],
    academicLevel: 1,
    totalSolvedQuestions: 0,
    completedExamsCount: 0,
  });
  assert.equal(lockedOwned.has('weapon-custom-10000'), false);

  // With Super Admin manual grant, student owns it immediately
  const grantedOwned = extractOwnedCharacterItemIds({
    catalog: merged,
    xpTransactions: [],
    academicLevel: 1,
    totalSolvedQuestions: 0,
    completedExamsCount: 0,
    manualGrantedItemIds: ['weapon-custom-10000'],
  });
  assert.equal(grantedOwned.has('weapon-custom-10000'), true);

  // Deleting custom sword excludes it cleanly
  const afterDelete = mergeCharacterCatalog([customSword], ['weapon-custom-10000']);
  assert.equal(afterDelete.some((i) => i.id === 'weapon-custom-10000'), false);
});

test('Welcome Wheel legal compliance gate blocks weighted mode unless legalClearanceConfirmed is true', () => {
  const attemptedWeightedWithoutClearance = normalizeWelcomeWheelCampaign({
    ...DEFAULT_WELCOME_WHEEL_CAMPAIGN,
    mode: 'weighted',
    legalClearanceConfirmed: false,
  });
  assert.equal(attemptedWeightedWithoutClearance.mode, 'deterministic');

  // Always awards deterministic default regardless of random unit
  const segA = selectSpinSegment(attemptedWeightedWithoutClearance, 0.01);
  const segB = selectSpinSegment(attemptedWeightedWithoutClearance, 0.99);
  assert.ok(segA && segB);
  assert.equal(segA.id, segB.id);
  assert.equal(segA.isDeterministicDefault, true);

  // With explicit legal clearance, weighted mode is permitted
  const legallyCleared = normalizeWelcomeWheelCampaign({
    ...DEFAULT_WELCOME_WHEEL_CAMPAIGN,
    mode: 'weighted',
    legalClearanceConfirmed: true,
  });
  assert.equal(legallyCleared.mode, 'weighted');
  const lowRoll = selectSpinSegment(legallyCleared, 0.01);
  const highRoll = selectSpinSegment(legallyCleared, 0.99);
  assert.ok(lowRoll && highRoll);
  assert.notEqual(lowRoll.id, highRoll.id);
});

test('Server coupon engine enforces 500 TL cap, Mock Club 1.790 TL margin guardrail, expiry, and single-use per account', () => {
  const now = Date.now();
  const futureIso = new Date(now + 72 * 3600_000).toISOString();
  const pastIso = new Date(now - 60_000).toISOString();

  const pctCoupon: WelcomeCouponRecord = {
    code: 'MHF-HG-PCT500',
    campaignId: 'welcome-wheel-primary',
    segmentId: 'seg-welcome-5pct',
    segmentLabel: '%5 Hoş Geldin İndirimi',
    description: '%5 indirim',
    discountType: 'percent',
    discountValue: 5,
    minOrderTry: 1500,
    maxDiscountCapTry: 500,
    eligiblePlans: [],
    excludedPlans: ['student_free', 'coach_free'],
    status: 'active',
    issuedAt: new Date(now).toISOString(),
    expiresAt: futureIso,
  };

  // 20.000 TL order -> 5% = 1.000 TL, capped strictly at 500 TL
  const capped = evaluateWelcomeCouponDiscount({
    coupon: pctCoupon,
    planId: 'coaching_box',
    orderSubtotalTry: 20000,
    nowMs: now,
  });
  assert.equal(capped.valid, true);
  assert.equal(capped.discountTry, 500);
  assert.equal(capped.finalTotalTry, 19500);

  // Fixed 300 TL coupon must NOT apply to 1.790 TL Mock Club (>10% margin guardrail)
  const fixedCoupon: WelcomeCouponRecord = {
    ...pctCoupon,
    code: 'MHF-HG-FIX300',
    discountType: 'fixed_try',
    discountValue: 300,
    excludedPlans: ['student_free', 'coach_free'],
  };
  const mockClubBlocked = evaluateWelcomeCouponDiscount({
    coupon: fixedCoupon,
    planId: 'mock_club_only',
    orderSubtotalTry: 1790,
    nowMs: now,
  });
  assert.equal(mockClubBlocked.valid, false);
  assert.equal(mockClubBlocked.discountTry, 0);

  // Expired coupon rejected
  const expired = evaluateWelcomeCouponDiscount({
    coupon: { ...pctCoupon, expiresAt: pastIso },
    planId: 'coaching_one_on_one',
    orderSubtotalTry: 3990,
    nowMs: now,
  });
  assert.equal(expired.valid, false);

  // Duplicate usage per account rejected
  const duplicateUser = evaluateWelcomeCouponDiscount({
    coupon: pctCoupon,
    planId: 'coaching_one_on_one',
    orderSubtotalTry: 3990,
    nowMs: now,
    alreadyRedeemedByUser: true,
  });
  assert.equal(duplicateUser.valid, false);
});
