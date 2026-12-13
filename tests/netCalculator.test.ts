import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateSectionSummary,
  calculateSubjectMetrics,
  clampSubjectCounts,
  formatNetTr,
  getPenaltyDivisorForExam,
  getSectionsForExam,
  resolveWizardExamTrack,
} from '../src/config/netCalculatorConfig';

test('YKS uses 4 yanlış = 1 doğru across TYT (120) and all AYT tracks (80)', () => {
  assert.equal(getPenaltyDivisorForExam('YKS'), 4);

  const eaSections = getSectionsForExam('YKS', 'EA');
  assert.equal(eaSections.length, 2);
  assert.equal(eaSections[0].totalQuestions, 120);
  assert.equal(eaSections[1].totalQuestions, 80);

  const tytSummary = calculateSectionSummary(
    eaSections[0],
    {
      'tyt-turkce': { correct: 34, wrong: 6 }, // 34 - 1.5 = 32.50
      'tyt-sosyal': { correct: 16, wrong: 4 }, // 16 - 1.0 = 15.00
      'tyt-matematik': { correct: 28, wrong: 4 }, // 28 - 1.0 = 27.00
      'tyt-fen': { correct: 15, wrong: 2 }, // 15 - 0.5 = 14.50
    },
    4
  );

  assert.equal(tytSummary.totalCorrect, 93);
  assert.equal(tytSummary.totalWrong, 16);
  assert.equal(tytSummary.totalBlank, 11);
  assert.equal(tytSummary.totalNet, 89);
  assert.equal(formatNetTr(32.5), '32,50');

  // Verify SAY, SOZ, and YDT question totals
  assert.equal(getSectionsForExam('YKS', 'SAY')[1].totalQuestions, 80);
  assert.equal(getSectionsForExam('YKS', 'SOZ')[1].totalQuestions, 80);
  assert.equal(getSectionsForExam('YKS', 'YDT')[1].totalQuestions, 80);
  assert.equal(getSectionsForExam('YKS', 'YDT')[1].subjects[0].maxQuestions, 80);
});

test('LGS uses 3 yanlış = 1 doğru across Sözel (50) and Sayısal (40)', () => {
  assert.equal(getPenaltyDivisorForExam('LGS'), 3);

  const lgsSections = getSectionsForExam('LGS', 'EA');
  assert.equal(lgsSections.length, 2);
  assert.equal(lgsSections[0].totalQuestions, 50);
  assert.equal(lgsSections[1].totalQuestions, 40);

  const turkce = calculateSubjectMetrics({ correct: 17, wrong: 3 }, 20, 3);
  assert.equal(turkce.blank, 0);
  assert.equal(turkce.net, 16);

  const matematik = calculateSubjectMetrics({ correct: 14, wrong: 2 }, 20, 3);
  assert.equal(matematik.blank, 4);
  assert.equal(formatNetTr(matematik.net), '13,33');
});

test('KPSS uses 4 yanlış = 1 doğru across Genel Yetenek (60) and Genel Kültür (60)', () => {
  assert.equal(getPenaltyDivisorForExam('KPSS'), 4);

  const kpssSections = getSectionsForExam('KPSS', 'EA');
  assert.equal(kpssSections.length, 2);
  assert.equal(kpssSections[0].totalQuestions, 60);
  assert.equal(kpssSections[1].totalQuestions, 60);

  const gkSummary = calculateSectionSummary(
    kpssSections[1],
    {
      'kpss-tarih': { correct: 22, wrong: 4 }, // 21.00
      'kpss-cografya': { correct: 15, wrong: 2 }, // 14.50
      'kpss-vatandaslik': { correct: 12, wrong: 1 }, // 11.75
    },
    4
  );

  assert.equal(gkSummary.totalCorrect, 49);
  assert.equal(gkSummary.totalWrong, 7);
  assert.equal(gkSummary.totalBlank, 4);
  assert.equal(gkSummary.totalNet, 47.25);
  assert.equal(formatNetTr(gkSummary.totalNet), '47,25');
});

test('Input validation clamps negative numbers and enforces Doğru + Yanlış <= Maksimum Soru', () => {
  // Reject negative values (note: numeric negative becomes 0)
  assert.deepEqual(clampSubjectCounts('correct', -5, { correct: 10, wrong: 2 }, 40), {
    correct: 0,
    wrong: 2,
  });

  // Clamping wrong when correct is already 35 out of 40 -> wrong max is 5
  assert.deepEqual(clampSubjectCounts('wrong', '12', { correct: 35, wrong: 0 }, 40), {
    correct: 35,
    wrong: 5,
  });

  // Clamping correct when wrong is already 8 out of 20 -> correct max is 12
  assert.deepEqual(clampSubjectCounts('correct', '25', { correct: 0, wrong: 8 }, 20), {
    correct: 12,
    wrong: 8,
  });

  // Empty string resets edited field to 0 without losing sibling field
  assert.deepEqual(clampSubjectCounts('wrong', '', { correct: 18, wrong: 2 }, 20), {
    correct: 18,
    wrong: 0,
  });
});

test('Registration wizard prefill resolves selected exam track cleanly', () => {
  assert.deepEqual(resolveWizardExamTrack('YKS', 'EA'), {
    examType: 'YKS',
    boxField: 'EA',
    trackLabel: 'YKS Eşit Ağırlık',
  });
  assert.deepEqual(resolveWizardExamTrack('YKS', 'SAY'), {
    examType: 'YKS',
    boxField: 'SAY',
    trackLabel: 'YKS Sayısal',
  });
  assert.deepEqual(resolveWizardExamTrack('YKS', 'SOZ'), {
    examType: 'YKS',
    boxField: 'SOZ',
    trackLabel: 'YKS Sözel',
  });
  assert.deepEqual(resolveWizardExamTrack('LGS', 'EA'), {
    examType: 'LGS',
    trackLabel: 'LGS',
  });
  assert.deepEqual(resolveWizardExamTrack('KPSS', 'EA'), {
    examType: 'KPSS',
    boxField: 'KPSS',
    trackLabel: 'KPSS',
  });
});
