import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareableProphecyText,
  buildVaultDialSlices,
  computeNextSpinAtIso,
  computeWheelFinalRotationDeg,
  DEFAULT_VAULT_AUTO_OPEN_DELAY_MS,
  DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS,
  findVaultSliceIndexForSegment,
  formatTurkishCountdown,
  getCooldownRemainingMs,
  getSacredSealById,
  isRespinLocked,
  resolveWheelSliceAppearance,
  SACRED_SEALS,
  WHEEL_DIMMED_FILL,
  WHEEL_DIMMED_SUBTEXT,
  WHEEL_DIMMED_TEXT,
  WHEEL_WINNING_ACCENT,
  WHEEL_WINNING_FILL,
  WHEEL_WINNING_TEXT,
} from '../src/config/welcomeWheelVisuals';
import { DEFAULT_WELCOME_WHEEL_SEGMENTS } from '../src/config/welcomeWheelConfig';

test('defines all 7 Kadim Mühür with crisp seal names, short attributes, jewel tones, and prophecies', () => {
  assert.equal(SACRED_SEALS.length, 7);
  assert.deepEqual(
    SACRED_SEALS.map((s) => s.name),
    ['Kuzgun', 'Kılıç', 'Kalkan', 'Parşömen', 'Kum Saati', 'Fener', 'Taç']
  );
  assert.deepEqual(
    SACRED_SEALS.map((s) => s.shortAttribute),
    ['Bilgelik', 'Atılım', 'İstikrar', 'Strateji', 'Zaman', 'Keşif', 'Zirve']
  );
  const uniqueProphecies = new Set(SACRED_SEALS.map((s) => s.prophecy));
  assert.equal(uniqueProphecies.size, 7);
  const kilic = getSacredSealById('kilic');
  assert.ok(kilic);
  assert.equal(kilic.sealTitle, 'Atılım Mührü');
  assert.match(kilic.prophecy, /net patlaması/i);
});

test('buildVaultDialSlices always displays all 7 Sacred Seals while preserving campaign segments', () => {
  const slices = buildVaultDialSlices(DEFAULT_WELCOME_WHEEL_SEGMENTS);
  assert.equal(slices.length, 7);
  assert.deepEqual(
    slices.map((s) => s.seal.id),
    ['kuzgun', 'kilic', 'kalkan', 'parsomen', 'kum_saati', 'fener', 'tac']
  );
  const mappedIds = new Set(slices.map((s) => s.segment.id));
  for (const seg of DEFAULT_WELCOME_WHEEL_SEGMENTS) {
    assert.ok(mappedIds.has(seg.id), `Missing segment ${seg.id}`);
  }
});

test('findVaultSliceIndexForSegment locates exact segment and restores preferred sealId', () => {
  const slices = buildVaultDialSlices(DEFAULT_WELCOME_WHEEL_SEGMENTS);

  const idx = findVaultSliceIndexForSegment({
    slices,
    segmentId: 'seg-welcome-200tl',
    seedText: 'MHF-HG-TEST01',
  });
  assert.equal(idx, 1);
  assert.equal(slices[idx].seal.id, 'kilic');

  const restoredIdx = findVaultSliceIndexForSegment({
    slices,
    segmentId: 'seg-welcome-5pct',
    preferredSealId: 'tac',
  });
  assert.equal(restoredIdx, 6);
  assert.equal(slices[restoredIdx].seal.id, 'tac');
});

test('post-spin vault dial highlights winner in white/gold on crimson and dims others with dark-slate labels', () => {
  for (let i = 0; i < 7; i += 1) {
    const preSpin = resolveWheelSliceAppearance({
      sliceIndex: i,
      winningIndex: null,
      hasFinishedSpin: false,
    });
    assert.equal(preSpin.fill, SACRED_SEALS[i].jewelFill);
    assert.equal(preSpin.isWinner, false);
  }

  for (let i = 0; i < 7; i += 1) {
    const postSpin = resolveWheelSliceAppearance({
      sliceIndex: i,
      winningIndex: 2,
      hasFinishedSpin: true,
    });
    if (i === 2) {
      assert.equal(postSpin.fill, WHEEL_WINNING_FILL);
      assert.equal(postSpin.text, WHEEL_WINNING_TEXT);
      assert.equal(postSpin.subtext, WHEEL_WINNING_ACCENT);
      assert.equal(postSpin.isWinner, true);
    } else {
      assert.equal(postSpin.fill, WHEEL_DIMMED_FILL);
      assert.equal(postSpin.text, WHEEL_DIMMED_TEXT);
      assert.equal(postSpin.subtext, WHEEL_DIMMED_SUBTEXT);
      assert.equal(postSpin.isWinner, false);
    }
  }
});

test('auto-open delay is 1.5s and 3-hour cooldown locks re-spin until timer hits zero', () => {
  assert.equal(DEFAULT_VAULT_AUTO_OPEN_DELAY_MS, 1500);
  assert.equal(DEFAULT_VAULT_RESPIN_COOLDOWN_HOURS, 3);

  const spinNow = Date.parse('2026-05-01T12:00:00.000Z');
  const nextSpinAt = computeNextSpinAtIso(spinNow);

  // 12 seconds after spin -> 2 sa 59 dk 48 sn remaining & locked
  const duringCooldown = spinNow + 12_000;
  assert.equal(isRespinLocked(nextSpinAt, duringCooldown), true);
  assert.equal(getCooldownRemainingMs(nextSpinAt, duringCooldown), (3 * 3600 - 12) * 1000);
  assert.equal(formatTurkishCountdown(nextSpinAt, duringCooldown), '2 sa 59 dk 48 sn');

  // At exact cooldown expiry -> unlocked
  const atExpiry = spinNow + 3 * 3600_000;
  assert.equal(isRespinLocked(nextSpinAt, atExpiry), false);
  assert.equal(getCooldownRemainingMs(nextSpinAt, atExpiry), 0);
  assert.equal(formatTurkishCountdown(nextSpinAt, atExpiry), 'Süresi doldu');
});

test('computeWheelFinalRotationDeg lands winning seal center directly under 12 oclock lock pointer', () => {
  const totalSlices = 7;
  const sliceDeg = 360 / totalSlices;
  for (let idx = 0; idx < totalSlices; idx += 1) {
    const finalDeg = computeWheelFinalRotationDeg({
      targetIndex: idx,
      totalSlices,
      fullSpins: 5,
    });
    const sliceCenterDeg = idx * sliceDeg + sliceDeg / 2;
    const visualPos = (sliceCenterDeg + finalDeg) % 360;
    assert.ok(
      Math.abs(visualPos) < 0.001 || Math.abs(visualPos - 360) < 0.001,
      `Slice ${idx} landed at ${visualPos} instead of 0/360`
    );
  }
});

test('formatTurkishCountdown and buildShareableProphecyText produce crisp Turkish copy', () => {
  const nowMs = Date.parse('2026-05-01T12:00:00.000Z');
  const expiresAt = new Date(nowMs + (71 * 3600 + 59 * 60 + 48) * 1000).toISOString();
  assert.equal(formatTurkishCountdown(expiresAt, nowMs), '71 sa 59 dk 48 sn');
  assert.equal(formatTurkishCountdown(new Date(nowMs - 5000).toISOString(), nowMs), 'Süresi doldu');

  const kilic = getSacredSealById('kilic')!;
  const share = buildShareableProphecyText(kilic);
  assert.match(share, /Kuzgunun Kehaneti/);
  assert.match(share, /Kılıç Mührü Açıldı/);
  assert.match(share, /mahfaza\.co/i);
});
