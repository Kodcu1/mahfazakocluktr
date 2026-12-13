import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CHARACTER_CATALOG,
  computeVerifiedGearProgress,
  evaluateItemMilestoneProgress,
  extractOwnedCharacterItemIds,
  normalizeCharacterAppearance,
} from '../src/config/fantasyAcademyCatalog';
import type { ExamResult, StudyLog, XpTransaction } from '../src/types';

test('Soru Kılıçları ve Deneme Kalkanları yalnızca doğrulanmış soru/deneme hedefleriyle açılır ve XP ile alınamaz', () => {
  const swords = DEFAULT_CHARACTER_CATALOG.filter(
    (i) => i.slot === 'weapon' && i.visualVariant !== 'none'
  );
  const shields = DEFAULT_CHARACTER_CATALOG.filter(
    (i) => i.slot === 'shield' && i.visualVariant !== 'none'
  );

  assert.equal(swords.length, 5);
  assert.equal(shields.length, 5);
  assert.deepEqual(
    swords.map((s) => s.milestoneTarget),
    [100, 500, 1000, 2500, 5000]
  );
  assert.deepEqual(
    shields.map((s) => s.milestoneTarget),
    [5, 15, 30, 50, 75]
  );

  for (const item of [...swords, ...shields]) {
    assert.equal(item.unlockType, 'milestone');
    assert.equal(item.priceXp, 0);
  }

  // Sahte bir satın alma işlemi bile kilitli kılıç/kalkanı açamamalı
  const fakePurchaseTxs: XpTransaction[] = [
    {
      id: 'tx-fake-sword',
      user_id: 'stu-1',
      action_key: 'char_buy_weapon-sword-5000',
      source: 'odul_tamamlandi',
      label: 'Sahte deneme',
      amount: -999,
      created_at: new Date().toISOString(),
      related_entity_type: 'character_item',
      related_entity_id: 'weapon-sword-5000',
    },
  ];

  // Revizyon kayıtları hariç tutulmalı
  const studyLogs: StudyLog[] = [
    {
      id: 'l1',
      student_id: 'stu-1',
      date: '2026-10-01',
      subject: 'Matematik',
      topic: 'Türev',
      duration_minutes: 60,
      solved_questions: 640,
      correct_count: 580,
      wrong_count: 40,
      empty_count: 20,
      efficiency: 5,
      difficulty: 'Orta',
      notes: '',
      review_status: 'Onaylandı',
      created_at: '2026-10-01T10:00:00.000Z',
    },
    {
      id: 'l2',
      student_id: 'stu-1',
      date: '2026-10-02',
      subject: 'Fizik',
      topic: 'Optik',
      duration_minutes: 45,
      solved_questions: 500,
      correct_count: 400,
      wrong_count: 50,
      empty_count: 50,
      efficiency: 4,
      difficulty: 'Zor',
      notes: '',
      review_status: 'Revizyon',
      created_at: '2026-10-02T10:00:00.000Z',
    },
  ];

  const exams: ExamResult[] = Array.from({ length: 15 }, (_, idx) => ({
    id: `ex-${idx + 1}`,
    student_id: 'stu-1',
    date: '2026-10-01',
    exam_name: `Deneme ${idx + 1}`,
    exam_family: 'YKS_TYT',
    session_label: 'TYT',
    total_questions: 120,
    total_correct: 88,
    total_wrong: 22,
    total_empty: 10,
    total_net: 82.5,
    target_net: 95,
    branches: [],
    subjects_net: {},
    created_by_role: 'student',
    created_by_name: 'Test Öğrenci',
    created_at: '2026-10-01T10:00:00.000Z',
  }));

  const progress = computeVerifiedGearProgress(studyLogs, exams);
  assert.equal(progress.totalSolvedQuestions, 640);
  assert.equal(progress.completedExamsCount, 15);

  const owned = extractOwnedCharacterItemIds({
    catalog: DEFAULT_CHARACTER_CATALOG,
    xpTransactions: fakePurchaseTxs,
    academicLevel: 10,
    totalSolvedQuestions: progress.totalSolvedQuestions,
    completedExamsCount: progress.completedExamsCount,
  });

  // 640 soru -> 100 ve 500 Soru Kılıcı açık, 1.000 / 2.500 / 5.000 kilitli
  assert.equal(owned.has('weapon-none'), true);
  assert.equal(owned.has('weapon-sword-100'), true);
  assert.equal(owned.has('weapon-sword-500'), true);
  assert.equal(owned.has('weapon-sword-1000'), false);
  assert.equal(owned.has('weapon-sword-5000'), false);

  // 15 deneme -> 5 ve 15 Deneme Kalkanı açık, 30 / 50 / 75 kilitli
  assert.equal(owned.has('shield-none'), true);
  assert.equal(owned.has('shield-exam-5'), true);
  assert.equal(owned.has('shield-exam-15'), true);
  assert.equal(owned.has('shield-exam-30'), false);

  // Canlı ilerleme metni doğrulaması
  const sword1000 = swords.find((s) => s.id === 'weapon-sword-1000')!;
  const p1000 = evaluateItemMilestoneProgress(sword1000, {
    academicLevel: 10,
    totalSolvedQuestions: 640,
    completedExamsCount: 15,
  });
  assert.equal(p1000.unlocked, false);
  assert.equal(p1000.percent, 64);
  assert.match(p1000.progressText, /640.*1\.000 Soru/);

  // normalizeCharacterAppearance weaponId & shieldId alanlarını korur
  const norm = normalizeCharacterAppearance({
    weaponId: 'weapon-sword-500',
    shieldId: 'shield-exam-15',
  });
  assert.equal(norm.weaponId, 'weapon-sword-500');
  assert.equal(norm.shieldId, 'shield-exam-15');
});
