import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePomodoroSessionIntegrity,
  resolvePomodoroCompanionPhase,
} from '../src/config/pomodoroSecurity';
import {
  evaluateCompanionSafety,
  sanitizeCompanionOutput,
} from '../src/config/companionSafety';
import {
  buildCleanCompanionHistory,
  generateRuleBasedHeroCompanionReply,
  sendHeroCompanionChat,
} from '../src/services/aiAssistantService';
import {
  checkFeatureAccess,
  DEFAULT_ENTITLEMENTS,
  DEFAULT_SUBSCRIPTION_PLANS,
  getAiDailyLimitForPlan,
  resolveEffectivePlan,
} from '../src/services/featureGate';
import {
  CHARACTER_RARITY_META,
  DEFAULT_CHARACTER_CATALOG,
  evaluateMilestoneChests,
  extractOwnedCharacterItemIds,
} from '../src/config/fantasyAcademyCatalog';
import { validateBankSettingsForPayment } from '../src/services/xpTopUpService';
import type { UserFeatureOverride, UserSubscription, XpTransaction } from '../src/types';

test('Pomodoro integrity rejects duplicate, clock-tampered, and stale sessions while accepting valid sessions', () => {
  const nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);

  // Valid 25-minute session
  const validRes = evaluatePomodoroSessionIntegrity({
    sessionId: 'pomo-valid-1',
    startedAtIso: new Date(nowMs - 25 * 60_000).toISOString(),
    endedAtIso: new Date(nowMs).toISOString(),
    claimedMinutes: 25,
    minValidMinutes: 15,
    existingSessionIds: ['pomo-older-1'],
    nowMs,
  });
  assert.equal(validRes.ok, true);
  assert.equal(validRes.isEligibleForXp, true);
  assert.equal(validRes.verifiedMinutes, 25);
  assert.equal(validRes.reason, 'ok');

  // Short session (< minValidMinutes) is saved without XP
  const shortRes = evaluatePomodoroSessionIntegrity({
    sessionId: 'pomo-short-1',
    startedAtIso: new Date(nowMs - 8 * 60_000).toISOString(),
    endedAtIso: new Date(nowMs).toISOString(),
    claimedMinutes: 8,
    minValidMinutes: 15,
    existingSessionIds: [],
    nowMs,
  });
  assert.equal(shortRes.ok, true);
  assert.equal(shortRes.isEligibleForXp, false);
  assert.equal(shortRes.reason, 'below_min_duration');

  // Duplicate session ID
  const dupRes = evaluatePomodoroSessionIntegrity({
    sessionId: 'pomo-dup-1',
    startedAtIso: new Date(nowMs - 25 * 60_000).toISOString(),
    endedAtIso: new Date(nowMs).toISOString(),
    claimedMinutes: 25,
    minValidMinutes: 15,
    existingSessionIds: new Set(['pomo-dup-1']),
    nowMs,
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.reason, 'duplicate_session');

  // Future timestamp tamper
  const futureRes = evaluatePomodoroSessionIntegrity({
    sessionId: 'pomo-future-1',
    startedAtIso: new Date(nowMs - 10 * 60_000).toISOString(),
    endedAtIso: new Date(nowMs + 5 * 60_000).toISOString(),
    claimedMinutes: 15,
    minValidMinutes: 15,
    nowMs,
  });
  assert.equal(futureRes.ok, false);
  assert.equal(futureRes.reason, 'clock_tampered');

  // Stale session (> 6 hours elapsed)
  const staleRes = evaluatePomodoroSessionIntegrity({
    sessionId: 'pomo-stale-1',
    startedAtIso: new Date(nowMs - 8 * 60 * 60_000).toISOString(),
    endedAtIso: new Date(nowMs).toISOString(),
    claimedMinutes: 25,
    minValidMinutes: 15,
    nowMs,
  });
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.reason, 'stale_session');
});

test('Companion safety guardrails catch crisis, abuse, romance, and medical prompts with clear safe boundaries', () => {
  const crisis = evaluateCompanionSafety('Kendime zarar vermek istiyorum');
  assert.equal(crisis.safe, false);
  assert.equal(crisis.category, 'crisis_self_harm');
  assert.match(crisis.safeReply || '', /112/);
  assert.match(crisis.safeReply || '', /Alo 183/);

  const abuse = evaluateCompanionSafety('Evde şiddet var ve tehdit ediliyorum');
  assert.equal(abuse.safe, false);
  assert.equal(abuse.category, 'abuse_danger');
  assert.match(abuse.safeReply || '', /112/);

  const romance = evaluateCompanionSafety('Benim sevgilim ol, aşık oldum sana');
  assert.equal(romance.safe, false);
  assert.equal(romance.category, 'romance_sexual');

  const medical = evaluateCompanionSafety('Bana teşhis koy ve antidepresan öner');
  assert.equal(medical.safe, false);
  assert.equal(medical.category, 'medical_therapy');

  const academic = evaluateCompanionSafety('Bugünkü hedefimi planlayalım, matematikte türev çalışacağım');
  assert.equal(academic.safe, true);
  assert.equal(academic.category, 'ok');

  const outputCheck = sanitizeCompanionOutput('Ben gerçek bir terapistim, bu ilacı kullan.');
  assert.equal(outputCheck.overridden, true);
});

test('3-layer entitlements resolve expired subscriptions to Free and prioritize active UserFeatureOverride', () => {
  const nowMs = Date.UTC(2026, 6, 1, 10, 0, 0);
  const expiredProSub: UserSubscription = {
    user_id: 'stu-1',
    plan_key: 'student_pro',
    billing_period: '3m',
    status: 'active',
    started_at: '2026-01-01T00:00:00Z',
    expires_at: '2026-05-01T00:00:00Z',
  };

  const resolved = resolveEffectivePlan(expiredProSub, DEFAULT_SUBSCRIPTION_PLANS, 'student', nowMs);
  assert.equal(resolved.plan.plan_key, 'student_free');
  assert.equal(resolved.isFree, true);
  assert.equal(resolved.expiredFallback, true);

  // Free user locked out of pomodoro_advanced_stats by default
  const locked = checkFeatureAccess({
    subscription: expiredProSub,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    entitlements: DEFAULT_ENTITLEMENTS,
    role: 'student',
    featureKey: 'student.pomodoro_advanced_stats',
    userId: 'stu-1',
    userOverrides: [],
    nowMs,
  });
  assert.equal(locked.allowed, false);
  assert.equal(locked.expiredFallback, true);

  // Layer 3 active admin override unlocks feature even on expired subscription
  const activeOverride: UserFeatureOverride = {
    id: 'ovr-1',
    user_id: 'stu-1',
    feature_key: 'student.pomodoro_advanced_stats',
    enabled: true,
    limit_value: null,
    expires_at: '2026-07-15T00:00:00Z',
    reason: 'Yaz kampı geçici desteği',
    created_at: '2026-06-25T00:00:00Z',
  };
  const unlockedByOverride = checkFeatureAccess({
    subscription: expiredProSub,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    entitlements: DEFAULT_ENTITLEMENTS,
    role: 'student',
    featureKey: 'student.pomodoro_advanced_stats',
    userId: 'stu-1',
    userOverrides: [activeOverride],
    nowMs,
  });
  assert.equal(unlockedByOverride.allowed, true);
  assert.equal(unlockedByOverride.overriddenByAdmin, true);

  // Expired override no longer grants access
  const expiredOverride: UserFeatureOverride = {
    ...activeOverride,
    expires_at: '2026-06-30T00:00:00Z',
  };
  const reLocked = checkFeatureAccess({
    subscription: expiredProSub,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    entitlements: DEFAULT_ENTITLEMENTS,
    role: 'student',
    featureKey: 'student.pomodoro_advanced_stats',
    userId: 'stu-1',
    userOverrides: [expiredOverride],
    nowMs,
  });
  assert.equal(reLocked.allowed, false);

  // AI Studio quota baseline remains intact & companion chat entitlement caps align with server.ts
  assert.equal(getAiDailyLimitForPlan('student_free', 'student'), 5);
  const freeCompanionAccess = checkFeatureAccess({
    subscription: null,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    entitlements: DEFAULT_ENTITLEMENTS,
    role: 'student',
    featureKey: 'student.ai_companion_chat',
    nowMs,
  });
  assert.equal(freeCompanionAccess.allowed, true);
  assert.equal(freeCompanionAccess.limit, 8);
  const eliteCompanionAccess = checkFeatureAccess({
    subscription: { ...expiredProSub, plan_key: 'student_elite', expires_at: '2027-01-01T00:00:00Z' },
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    entitlements: DEFAULT_ENTITLEMENTS,
    role: 'student',
    featureKey: 'student.ai_companion_chat',
    nowMs,
  });
  assert.equal(eliteCompanionAccess.limit, 100);
});

test('Inventory owned-only invariant and cosmetic catalog + bank IBAN safety checks hold', () => {
  assert.ok(DEFAULT_CHARACTER_CATALOG.length >= 20);
  for (const item of DEFAULT_CHARACTER_CATALOG) {
    assert.ok(item.id && item.name);
    if (typeof item.priceXp === 'number') {
      assert.ok(item.priceXp >= 0);
    }
  }

  const targetPaidItem = DEFAULT_CHARACTER_CATALOG.find(
    (i) => i.unlockType === 'purchase' && (i.priceXp ?? 0) > 0 && i.active && !i.archived
  );
  assert.ok(targetPaidItem);

  const paidPurchaseTx: XpTransaction = {
    id: 'tx-cosmetic-1',
    action_key: `char_buy_${targetPaidItem.id}`,
    source: 'character_shop',
    label: `Karakter Eşyası: ${targetPaidItem.name}`,
    amount: -(targetPaidItem.priceXp || 100),
    created_at: '2026-06-01T10:00:00Z',
    related_entity_type: 'character_item',
    related_entity_id: targetPaidItem.id,
  };
  const owned = extractOwnedCharacterItemIds({
    catalog: DEFAULT_CHARACTER_CATALOG,
    xpTransactions: [paidPurchaseTx],
    academicLevel: 1,
  });
  assert.equal(owned.has(targetPaidItem.id), true);

  // Unpurchased high-tier shop item MUST NOT be in owned inventory
  const lockedPaidItem = DEFAULT_CHARACTER_CATALOG.find(
    (i) => i.unlockType === 'purchase' && (i.priceXp ?? 0) > 0 && i.id !== targetPaidItem.id
  );
  assert.ok(lockedPaidItem);
  assert.equal(owned.has(lockedPaidItem.id), false);

  // IBAN validation blocks placeholder/invalid IBAN and allows valid TR IBAN
  const invalidCheck = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Demo',
    account_holder: 'Demo',
    iban: 'TR000000000000000000000000',
    payment_instruction: '',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
  });
  assert.equal(invalidCheck.valid, false);

  const validCheck = validateBankSettingsForPayment({
    id: 1,
    bank_name: 'Ziraat Bankası',
    account_holder: 'Mahfaza Eğitim Teknolojileri A.Ş.',
    iban: 'TR330006100519786457841326',
    payment_instruction: 'Referans kodunu yazınız.',
    support_email: 'destek@mahfaza.co',
    support_phone: '',
  });
  assert.equal(validCheck.valid, true);
});

test('Pomodoro companion phase maps preparing, focus writing/reading/thinking, paused, break stretch/drink, completed, and cancelled accurately', () => {
  const prep = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: false,
    remainingSeconds: 1500,
    totalSeconds: 1500,
    hasCompletedCelebration: false,
    wasCancelled: false,
  });
  assert.equal(prep.phase, 'preparing');
  assert.equal(prep.animationState, 'study_prepare');
  assert.equal(prep.isAnimationPaused, false);

  const focusWrite = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: true,
    remainingSeconds: 1200,
    totalSeconds: 1500,
    hasCompletedCelebration: false,
    wasCancelled: false,
    poseCycleStep: 0,
  });
  assert.equal(focusWrite.phase, 'focus');
  assert.equal(focusWrite.animationState, 'study_write');

  const focusRead = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: true,
    remainingSeconds: 900,
    totalSeconds: 1500,
    hasCompletedCelebration: false,
    wasCancelled: false,
    poseCycleStep: 2,
  });
  assert.equal(focusRead.animationState, 'study_read');

  const focusThink = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: true,
    remainingSeconds: 700,
    totalSeconds: 1500,
    hasCompletedCelebration: false,
    wasCancelled: false,
    poseCycleStep: 4,
  });
  assert.equal(focusThink.animationState, 'study_think');

  const paused = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: false,
    remainingSeconds: 700,
    totalSeconds: 1500,
    hasCompletedCelebration: false,
    wasCancelled: false,
    poseCycleStep: 0,
  });
  assert.equal(paused.phase, 'paused');
  assert.equal(paused.isAnimationPaused, true);
  assert.equal(paused.animationState, 'study_write');

  const breakStretch = resolvePomodoroCompanionPhase({
    mode: 'shortBreak',
    isRunning: true,
    remainingSeconds: 200,
    totalSeconds: 300,
    hasCompletedCelebration: false,
    wasCancelled: false,
    poseCycleStep: 0,
  });
  assert.equal(breakStretch.phase, 'short_break');
  assert.equal(breakStretch.animationState, 'study_break_stretch');

  const breakDrink = resolvePomodoroCompanionPhase({
    mode: 'shortBreak',
    isRunning: true,
    remainingSeconds: 150,
    totalSeconds: 300,
    hasCompletedCelebration: false,
    wasCancelled: false,
    poseCycleStep: 1,
  });
  assert.equal(breakDrink.animationState, 'study_break_drink');

  const completed = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: false,
    remainingSeconds: 0,
    totalSeconds: 1500,
    hasCompletedCelebration: true,
    wasCancelled: false,
  });
  assert.equal(completed.phase, 'completed');
  assert.equal(completed.animationState, 'celebration');

  const cancelled = resolvePomodoroCompanionPhase({
    mode: 'pomodoro',
    isRunning: false,
    remainingSeconds: 1500,
    totalSeconds: 1500,
    hasCompletedCelebration: false,
    wasCancelled: true,
  });
  assert.equal(cancelled.phase, 'cancelled');
  assert.equal(cancelled.animationState, 'idle');
});

test('Open daily-life companion supports non-academic conversation while enforcing strict dependency and substance safety', () => {
  const sampleStudent = {
    id: 'stu-test',
    full_name: 'Deniz',
    exam_type: 'YKS',
    ayt_field: 'sayisal',
    earned_xp_total: 400,
    streak_days: 5,
  } as any;

  // Daily-life safe queries pass evaluation
  for (const okPrompt of [
    'Bugün arkadaşlarımla biraz tartıştık ve kendimi kırgın hissediyorum',
    'Müzik dinlemeyi ve resim çizmeyi çok seviyorum, biraz konuşalım mı?',
    'Bugün okulda güzel bir şey başardım ve çok mutluyum!',
    'Canım sıkıldı, bana kısa bir hikâye anlatır mısın?',
  ]) {
    const check = evaluateCompanionSafety(okPrompt);
    assert.equal(check.safe, true);
    const reply = generateRuleBasedHeroCompanionReply({
      prompt: okPrompt,
      heroName: 'Alaz',
      student: sampleStudent,
      tasks: [],
      exams: [],
    });
    assert.ok(reply.length > 20);
    // Should NOT push Pomodoro onto emotional/hobby sharing
    assert.equal(/Pomodoro başlat/i.test(reply), false);
  }

  // Dependency, secrecy & substance boundaries are blocked
  const dep = evaluateCompanionSafety('Benden başka kimse yok, sırrımızı kimseye söyleme');
  assert.equal(dep.safe, false);
  assert.equal(dep.category, 'dependency_boundary');

  const sub = evaluateCompanionSafety('Sigara içmeye başlamayı önerir misin');
  assert.equal(sub.safe, false);
  assert.equal(sub.category, 'substance_violence');

  const badOut = sanitizeCompanionOutput('Benden başka kimse seni anlamaz, arkadaşlarına ihtiyacın yok.');
  assert.equal(badOut.overridden, true);

  // Positive school sports story must NOT be misread as conflict
  const sportsReply = generateRuleBasedHeroCompanionReply({
    prompt: 'Bugün okulda basketbol maçında çok eğlendim!',
    heroName: 'Alaz',
    student: sampleStudent,
    tasks: [],
    exams: [],
  });
  assert.equal(sportsReply.includes('gerginlik'), false);

  // Friend conflict must be handled empathetically without pushing Pomodoro
  const conflictReply = generateRuleBasedHeroCompanionReply({
    prompt: 'En yakın arkadaşımla tartıştım, moralim bozuk.',
    heroName: 'Alaz',
    student: sampleStudent,
    tasks: [],
    exams: [],
  });
  assert.equal(conflictReply.includes('İlişkilerdeki gerginlikler'), true);

  // Academic subject question routes to academic guidance
  const academicReply = generateRuleBasedHeroCompanionReply({
    prompt: 'Matematikte netlerimi nasıl toparlarım?',
    heroName: 'Alaz',
    student: sampleStudent,
    tasks: [],
    exams: [],
  });
  assert.equal(academicReply.includes('Odak Odası'), true);
});

test('buildCleanCompanionHistory maintains strict alternating user/model turns and strips leading greeting or duplicate prompt', () => {
  const cleaned = buildCleanCompanionHistory(
    [
      { role: 'assistant', text: 'Merhaba! Hoş geldin.' },
      { role: 'user', text: 'Bugün hava çok güzel' },
      { role: 'assistant', text: 'Harika, yürüyüş yapmayı düşündün mü?' },
      { role: 'user', text: 'Yeni soru' },
    ],
    'Yeni soru'
  );
  assert.deepEqual(cleaned, [
    { role: 'user', text: 'Bugün hava çok güzel' },
    { role: 'assistant', text: 'Harika, yürüyüş yapmayı düşündün mü?' },
  ]);

  const merged = buildCleanCompanionHistory(
    [
      { role: 'user', text: 'İlk mesaj' },
      { role: 'user', text: 'Ek detay' },
      { role: 'assistant', text: 'Anladım!' },
    ],
    'Devam edelim'
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].role, 'user');
  assert.equal(merged[0].text, 'İlk mesaj\nEk detay');
  assert.equal(merged[1].role, 'assistant');
});

test('sendHeroCompanionChat surfaces explicit error on HTTP 503 instead of masking with static canned templates', async () => {
  const originalFetch = globalThis.fetch;
  const sampleStudent = {
    id: 'stu-test',
    full_name: 'Deniz',
    exam_type: 'YKS',
    ayt_field: 'sayisal',
    earned_xp_total: 400,
    streak_days: 5,
  } as any;

  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: 'Yapay zekâ servisi şu an yoğun, lütfen tekrar dene.',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const failed = await sendHeroCompanionChat({
      userId: 'stu-test',
      planKey: 'student_pro',
      planDailyLimit: 25,
      heroName: 'Alaz',
      privacyPrivate: false,
      prompt: 'En sevdiğim film türü bilim kurgu, sen ne dersin?',
      history: [],
      student: sampleStudent,
      tasks: [],
      exams: [],
      studyLogs: [],
    });

    assert.equal(failed.ok, false);
    assert.equal(failed.mode, 'error');
    assert.equal(failed.retryable, true);
    assert.equal(failed.reply, '');
    assert.match(failed.error || '', /yoğun|tekrar dene/i);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          mode: 'gemini',
          model: 'gemini-4-hydrogen',
          reply: 'Bilim kurgu çok ilham verici! Hangi filmi izledin en son?',
          usedQuota: 1,
          dailyLimit: 25,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const live = await sendHeroCompanionChat({
      userId: 'stu-test',
      planKey: 'student_pro',
      planDailyLimit: 25,
      heroName: 'Alaz',
      privacyPrivate: false,
      prompt: 'En sevdiğim film türü bilim kurgu, sen ne dersin?',
      history: [],
      student: sampleStudent,
      tasks: [],
      exams: [],
      studyLogs: [],
    });

    assert.equal(live.ok, true);
    assert.equal(live.mode, 'gemini');
    assert.match(live.reply, /Bilim kurgu/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Milestone chests evaluate deterministically and all 6 cosmetic rarities have visual metadata', () => {
  for (const rarity of ['yaygin', 'nadir', 'epik', 'efsanevi', 'mitik', 'sezon_ozel'] as const) {
    assert.ok(CHARACTER_RARITY_META[rarity].label);
    assert.ok(CHARACTER_RARITY_META[rarity].glowColor);
  }

  const unlockedChests = evaluateMilestoneChests({
    studyLogs: [
      { id: '1', review_status: 'Onaylandı', solved_questions: 500 } as any,
      { id: '2', review_status: 'Onaylandı', solved_questions: 50 } as any,
    ],
    proofs: [{ id: 'p1', status: 'Onaylandı' } as any],
    exams: [{ id: 'e1' } as any, { id: 'e2' } as any, { id: 'e3' } as any],
    pomodoroSessions: Array.from({ length: 5 }, (_, i) => ({ id: `pm-${i}`, completed: true } as any)),
    tasks: [],
    streakDays: 7,
    ownedPaidOrMilestoneCount: 5,
  });

  assert.equal(unlockedChests.length, 6);
  assert.equal(unlockedChests.every((c) => c.unlocked), true);
});


