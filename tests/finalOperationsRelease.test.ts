import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { supabase } from '../src/lib/supabase';
import {
  approveXpTopUpOrderManual,
  createXpTopUpOrderRequest,
  isValidTurkishIbanChecksum,
  rejectXpTopUpOrder,
  resolveEffectiveLeaderboardVisibility,
  sanitizeLeaderboardEntry,
  validateBankSettingsForPayment,
  validateXpReceiptFile,
  XP_TOPUP_STATUS_META,
} from '../src/services/xpTopUpService';
import { DEFAULT_CHARACTER_CATALOG } from '../src/config/fantasyAcademyCatalog';
import { isCatalogItemCurrentlyAvailable } from '../src/config/xpEconomyPricing';
import type { CharacterSlotType, PaymentSettings, XpPackageOffer } from '../src/types';

const STUDENT_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';
const ORDER_UUID = '33333333-3333-4333-8333-333333333333';

const VALID_TR_IBAN = 'TR330006100519786457841326';

const originalRpc = supabase.rpc.bind(supabase);
const originalStorageFrom = supabase.storage.from.bind(supabase.storage);

afterEach(() => {
  (supabase as { rpc: typeof supabase.rpc }).rpc = originalRpc;
  (supabase.storage as { from: typeof supabase.storage.from }).from = originalStorageFrom;
});

test('validateBankSettingsForPayment blocks demo/empty/invalid IBAN and accepts valid TR mod-97 IBAN', () => {
  assert.equal(isValidTurkishIbanChecksum(VALID_TR_IBAN), true);
  assert.equal(isValidTurkishIbanChecksum('TR330006100519786457841327'), false);

  const emptyRes = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Ziraat Bankası',
    account_holder: 'Mahfaza Eğitim A.Ş.',
    iban: '',
    payment_instruction: '',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(emptyRes.valid, false);

  const demoRes = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Test Bankası',
    account_holder: 'Demo Hesap',
    iban: 'TRDEMOBANK0000000000000000',
    payment_instruction: '',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(demoRes.valid, false);
  assert.equal(demoRes.isDemoPlaceholder, true);

  const zeroRes = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Banka',
    account_holder: 'Alıcı',
    iban: 'TR000000000000000000000000',
    payment_instruction: '',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(zeroRes.valid, false);

  const missingHolder = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Ziraat Bankası',
    account_holder: '',
    iban: VALID_TR_IBAN,
    payment_instruction: '',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(missingHolder.valid, false);

  const validRes = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Ziraat Bankası',
    account_holder: 'Mahfaza Eğitim Teknolojileri A.Ş.',
    iban: 'TR33 0006 1005 1978 6457 8413 26',
    payment_instruction: 'Açıklamaya referans kodunu yazınız.',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.isDemoPlaceholder, false);
  assert.equal(validRes.cleanIban, VALID_TR_IBAN);
});

test('validateXpReceiptFile rejects unsafe MIME types and >10MB files while accepting PDF/JPG/PNG/WebP', () => {
  const makeFakeFile = (type: string, size: number) => ({ type, size }) as File;

  assert.equal(validateXpReceiptFile(makeFakeFile('image/svg+xml', 1024)).ok, false);
  assert.equal(validateXpReceiptFile(makeFakeFile('application/x-msdownload', 1024)).ok, false);
  assert.equal(validateXpReceiptFile(makeFakeFile('application/pdf', 0)).ok, false);
  assert.equal(
    validateXpReceiptFile(makeFakeFile('application/pdf', 10 * 1024 * 1024 + 1)).ok,
    false
  );

  assert.equal(validateXpReceiptFile(makeFakeFile('application/pdf', 512_000)).ok, true);
  assert.equal(validateXpReceiptFile(makeFakeFile('image/jpeg', 2_000_000)).ok, true);
  assert.equal(validateXpReceiptFile(makeFakeFile('image/png', 2_000_000)).ok, true);
  assert.equal(validateXpReceiptFile(makeFakeFile('image/webp', 2_000_000)).ok, true);
});

test('createXpTopUpOrderRequest enforces real bank settings and creates submitted order with zero XP added', async () => {
  const pkg: XpPackageOffer = {
    id: 'xp-pack-2',
    name: 'Akademi Ustası Paketi',
    xpAmount: 1000,
    bonusPercent: 15,
    bonusXp: 150,
    priceTry: 149,
    active: true,
    sortOrder: 2,
  };

  const badSettings: PaymentSettings = {
    id: 1,
    bank_name: 'Demo Bank',
    account_holder: 'Demo',
    iban: 'TRDEMOBANK1234567890123456',
    payment_instruction: '',
    support_email: '',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  };

  let rpcCalled = false;
  (supabase as { rpc: typeof supabase.rpc }).rpc = (async () => {
    rpcCalled = true;
    return { data: null, error: null };
  }) as unknown as typeof supabase.rpc;

  const blocked = await createXpTopUpOrderRequest({
    studentId: STUDENT_UUID,
    pkg,
    paymentSettings: badSettings,
    transferReference: 'HAVALE-123',
  });
  assert.equal(blocked.ok, false);
  assert.equal(rpcCalled, false);

  const validSettings: PaymentSettings = {
    id: 1,
    bank_name: 'Ziraat Bankası',
    account_holder: 'Mahfaza Eğitim A.Ş.',
    iban: VALID_TR_IBAN,
    payment_instruction: '',
    support_email: '',
    support_phone: '',
    updated_at: '2026-01-01T00:00:00Z',
  };

  (supabase as { rpc: typeof supabase.rpc }).rpc = (async (fn: string, args?: Record<string, unknown>) => {
    assert.equal(fn, 'create_xp_topup_order');
    assert.equal(args?.p_package_id, 'xp-pack-2');
    assert.equal(args?.p_base_xp, 1000);
    assert.equal(args?.p_bonus_xp, 150);
    return {
      data: {
        order: {
          id: ORDER_UUID,
          student_id: STUDENT_UUID,
          package_id: 'xp-pack-2',
          package_name_snapshot: 'Akademi Ustası Paketi',
          base_xp_snapshot: 1000,
          bonus_xp_snapshot: 150,
          total_xp_snapshot: 1150,
          amount_try_snapshot: 149,
          currency: 'TRY',
          reference_code: 'XP-2026-AB12',
          transfer_reference: 'HAVALE-9988',
          student_note: '',
          status: 'submitted',
          bank_verified_checked: false,
          review_note: '',
          rejection_reason: '',
          idempotency_key: args?.p_idempotency_key,
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:00:00Z',
        },
      },
      error: null,
    };
  }) as unknown as typeof supabase.rpc;

  const created = await createXpTopUpOrderRequest({
    studentId: STUDENT_UUID,
    pkg,
    paymentSettings: validSettings,
    transferReference: 'HAVALE-9988',
  });
  assert.equal(created.ok, true);
  assert.equal(created.order?.status, 'submitted');
  assert.equal(created.order?.bank_verified_checked, false);
  assert.equal(created.order?.total_xp_snapshot, 1150);
});

test('approveXpTopUpOrderManual requires bank confirmation checkbox and preserves earned_xp_total/weekly_xp', async () => {
  let rpcCalled = false;
  (supabase as { rpc: typeof supabase.rpc }).rpc = (async () => {
    rpcCalled = true;
    return { data: null, error: null };
  }) as unknown as typeof supabase.rpc;

  const unconfirmed = await approveXpTopUpOrderManual({
    orderId: ORDER_UUID,
    bankConfirmed: false,
  });
  assert.equal(unconfirmed.ok, false);
  assert.equal(rpcCalled, false);

  (supabase as { rpc: typeof supabase.rpc }).rpc = (async (fn: string, args?: Record<string, unknown>) => {
    assert.equal(fn, 'approve_xp_topup_order_atomic');
    assert.equal(args?.p_bank_confirmed, true);
    return {
      data: {
        order: {
          id: ORDER_UUID,
          student_id: STUDENT_UUID,
          package_id: 'xp-pack-2',
          package_name_snapshot: 'Akademi Ustası Paketi',
          base_xp_snapshot: 1000,
          bonus_xp_snapshot: 150,
          total_xp_snapshot: 1150,
          amount_try_snapshot: 149,
          currency: 'TRY',
          reference_code: 'XP-2026-AB12',
          transfer_reference: 'HAVALE-9988',
          student_note: '',
          status: 'xp_loaded',
          bank_verified_checked: true,
          review_note: 'Dekont ve EFT saati doğrulandı',
          rejection_reason: '',
          idempotency_key: 'k1',
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:05:00Z',
        },
        pre_xp: 400,
        post_xp: 1550,
        earned_xp_total: 2400,
        weekly_xp: 320,
      },
      error: null,
    };
  }) as unknown as typeof supabase.rpc;

  const approved = await approveXpTopUpOrderManual({
    orderId: ORDER_UUID,
    bankConfirmed: true,
    reviewNote: 'Dekont ve EFT saati doğrulandı',
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.preXp, 400);
  assert.equal(approved.postXp, 1550);
  assert.equal(approved.earnedXpTotal, 2400);
  assert.equal(approved.weeklyXp, 320);

  const shortReject = await rejectXpTopUpOrder({ orderId: ORDER_UUID, reason: 'yo' });
  assert.equal(shortReject.ok, false);
});

test('sanitizeLeaderboardEntry strips real photos/PII and enforces all 4 privacy modes', () => {
  const baseRow = {
    id: OTHER_UUID,
    full_name: 'Mehmet Kaya',
    username: 'mkaya_yks',
    hero_name: 'Gümüş Kartal',
    hero_avatar: { frameId: 'frame-cobalt', hairId: 'hair-boy-knight' },
    weekly_xp: 780,
    earned_xp_total: 1850,
    league: 'Kâşif',
    exam_type: 'YKS' as const,
  };

  // 1. hero_and_name: exposes hero_name + hero_avatar, NEVER real photo
  const mode1 = sanitizeLeaderboardEntry({
    row: { ...baseRow, leaderboard_visibility: 'hero_and_name' },
    rank: 1,
    currentUserId: STUDENT_UUID,
    activeSeasonId: 'season-1',
  });
  assert.ok(mode1);
  assert.equal(mode1.avatar, undefined);
  assert.equal(mode1.name, 'Gümüş Kartal');
  assert.equal(mode1.has_hero_avatar, true);
  assert.equal(mode1.earned_xp_total, undefined); // never leaks other's lifetime ledger if not self

  // 2. alias_only: avoids full_name fallback when hero_name missing
  const mode2 = sanitizeLeaderboardEntry({
    row: {
      ...baseRow,
      hero_name: '',
      leaderboard_visibility: 'alias_only',
    },
    rank: 2,
    currentUserId: STUDENT_UUID,
  });
  assert.ok(mode2);
  assert.notEqual(mode2.name, 'Mehmet Kaya');
  assert.match(mode2.name, /^Akademi Kahramanı #/);
  assert.equal(mode2.username, undefined);

  // 3. anonymous: masks name and removes hero_avatar
  const mode3 = sanitizeLeaderboardEntry({
    row: { ...baseRow, leaderboard_visibility: 'anonymous' },
    rank: 3,
    currentUserId: STUDENT_UUID,
  });
  assert.ok(mode3);
  assert.match(mode3.name, /^Gizli Kahraman #/);
  assert.equal(mode3.hero_avatar, null);
  assert.equal(mode3.has_hero_avatar, false);

  // 4. hidden: null for OTHER users, visible with is_current_user for SELF
  const mode4Other = sanitizeLeaderboardEntry({
    row: { ...baseRow, leaderboard_visibility: 'hidden' },
    rank: 4,
    currentUserId: STUDENT_UUID,
  });
  assert.equal(mode4Other, null);

  const mode4Self = sanitizeLeaderboardEntry({
    row: { ...baseRow, id: STUDENT_UUID, leaderboard_visibility: 'hidden' },
    rank: 1,
    currentUserId: STUDENT_UUID,
  });
  assert.ok(mode4Self);
  assert.equal(mode4Self.is_current_user, true);
  assert.equal(mode4Self.privacy_mode, 'hidden');

  assert.equal(
    resolveEffectiveLeaderboardVisibility({ visibility: { show_stats: false } }),
    'hidden'
  );
});

test('All 10 cosmetic slots, seasonal availability check, and XP top-up status meta remain intact', () => {
  const requiredSlots: CharacterSlotType[] = [
    'face',
    'hair',
    'outfit',
    'cape',
    'armor',
    'accessory',
    'shoes',
    'frame',
    'title',
    'companion',
  ];
  for (const slot of requiredSlots) {
    const count = DEFAULT_CHARACTER_CATALOG.filter((i) => i.slot === slot).length;
    assert.ok(count >= 1, `Missing items for slot ${slot}`);
  }

  const archived = DEFAULT_CHARACTER_CATALOG[0];
  assert.equal(isCatalogItemCurrentlyAvailable({ ...archived, archived: true }), false);
  assert.equal(isCatalogItemCurrentlyAvailable({ ...archived, active: false }), false);

  for (const status of [
    'submitted',
    'under_review',
    'bank_verified',
    'xp_loaded',
    'rejected',
    'cancelled',
  ] as const) {
    assert.ok(XP_TOPUP_STATUS_META[status]?.label);
  }
});
