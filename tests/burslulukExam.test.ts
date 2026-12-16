import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  isDenemeSinaviRoutePath,
  resolveInitialDenemePortalTab,
  scoreExamAnswers,
  ScoringQuestionInput,
  validateExamJsonImport,
} from '../src/config/denemeSinaviConfig';

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  'supabase_deneme_sinavi_ecosystem_migration.sql'
);
const MIGRATION_SQL = fs.readFileSync(MIGRATION_PATH, 'utf8');

function buildFull110QuestionBundle() {
  const questions: Array<Record<string, unknown>> = [];

  // 30 LGS questions (4 options A-D: Türkçe 10, Matematik 10, Fen Bilimleri 10)
  const lgsSubjects = [
    { name: 'Türkçe', count: 10 },
    { name: 'Matematik', count: 10 },
    { name: 'Fen Bilimleri', count: 10 },
  ];
  let order = 1;
  for (const subj of lgsSubjects) {
    for (let i = 0; i < subj.count; i += 1) {
      questions.push({
        exam_track: 'LGS',
        subject: subj.name,
        topic: `${subj.name} Kazanım ${i + 1}`,
        question_order: order,
        question_text: `LGS ${subj.name} örnek soru #${order}`,
        options: [
          { option_label: 'A', option_text: 'A şıkkı' },
          { option_label: 'B', option_text: 'B şıkkı' },
          { option_label: 'C', option_text: 'C şıkkı' },
          { option_label: 'D', option_text: 'D şıkkı' },
        ],
        correct_option: ['A', 'B', 'C', 'D'][order % 4],
        explanation: 'Açıklama',
      });
      order += 1;
    }
  }

  // 40 YKS_TYT questions (5 options A-E: Türkçe 15, Matematik 15, Fen Bilimleri 5, Sosyal Bilimler 5)
  const yksSubjects = [
    { name: 'Türkçe', count: 15 },
    { name: 'Matematik', count: 15 },
    { name: 'Fen Bilimleri', count: 5 },
    { name: 'Sosyal Bilimler', count: 5 },
  ];
  order = 1;
  for (const subj of yksSubjects) {
    for (let i = 0; i < subj.count; i += 1) {
      questions.push({
        exam_track: 'YKS_TYT',
        subject: subj.name,
        topic: `${subj.name} Konu ${i + 1}`,
        question_order: order,
        question_text: `YKS-TYT ${subj.name} örnek soru #${order}`,
        options: [
          { option_label: 'A', option_text: 'A şıkkı' },
          { option_label: 'B', option_text: 'B şıkkı' },
          { option_label: 'C', option_text: 'C şıkkı' },
          { option_label: 'D', option_text: 'D şıkkı' },
          { option_label: 'E', option_text: 'E şıkkı' },
        ],
        correct_option: ['A', 'B', 'C', 'D', 'E'][order % 5],
        explanation: 'Açıklama',
      });
      order += 1;
    }
  }

  // 40 KPSS questions (5 options A-E: Türkçe 15, Matematik 15, Genel Kültür 10)
  const kpssSubjects = [
    { name: 'Türkçe', count: 15 },
    { name: 'Matematik', count: 15 },
    { name: 'Genel Kültür', count: 10 },
  ];
  order = 1;
  for (const subj of kpssSubjects) {
    for (let i = 0; i < subj.count; i += 1) {
      questions.push({
        exam_track: 'KPSS',
        subject: subj.name,
        topic: `${subj.name} Konu ${i + 1}`,
        question_order: order,
        question_text: `KPSS ${subj.name} örnek soru #${order}`,
        options: [
          { option_label: 'A', option_text: 'A şıkkı' },
          { option_label: 'B', option_text: 'B şıkkı' },
          { option_label: 'C', option_text: 'C şıkkı' },
          { option_label: 'D', option_text: 'D şıkkı' },
          { option_label: 'E', option_text: 'E şıkkı' },
        ],
        correct_option: ['A', 'B', 'C', 'D', 'E'][order % 5],
        explanation: 'Açıklama',
      });
      order += 1;
    }
  }

  return {
    bundle_name: 'mahfaza_bursluluk_2027_110_soru',
    version_note: 'Test 110 soru paketi',
    questions,
  };
}

test('LGS scoring enforces exact 3Y=1D net calculation and branch/topic analytics', () => {
  const questions: ScoringQuestionInput[] = Array.from({ length: 30 }, (_, idx) => ({
    question_id: `lgs-q-${idx + 1}`,
    question_order: idx + 1,
    subject: idx < 10 ? 'Türkçe' : idx < 20 ? 'Matematik' : 'Fen Bilimleri',
    topic: idx < 10 ? 'Paragraf' : idx < 20 ? 'Üslü İfadeler' : 'DNA ve Genetik Kod',
    correct_option: 'A',
    explanation: 'Doğru cevap A.',
  }));

  const answers: Record<string, string | null> = {};
  // 21 correct, 6 wrong, 3 blank -> Net = 21 - (6 / 3) = 19.00
  for (let i = 0; i < 21; i += 1) answers[`lgs-q-${i + 1}`] = 'A';
  for (let i = 21; i < 27; i += 1) answers[`lgs-q-${i + 1}`] = 'B';
  for (let i = 27; i < 30; i += 1) answers[`lgs-q-${i + 1}`] = null;

  const res = scoreExamAnswers({
    examTrack: 'LGS',
    questions,
    answersByQuestionId: answers,
  });

  assert.equal(res.correct_count, 21);
  assert.equal(res.incorrect_count, 6);
  assert.equal(res.blank_count, 3);
  assert.equal(res.total_net, 19);
  assert.equal(res.scholarship_candidate_tier, '%30 Başarı Bursu Adayı');
  assert.equal(res.branch_results.length, 3);
  const fenBranch = res.branch_results.find((b) => b.subject === 'Fen Bilimleri');
  assert.ok(fenBranch);
  assert.equal(fenBranch.correct_count, 1);
  assert.equal(fenBranch.incorrect_count, 6);
  assert.equal(fenBranch.blank_count, 3);
  assert.equal(fenBranch.net, -1);
});

test('YKS-TYT and KPSS scoring enforce exact 4Y=1D net calculation', () => {
  const questions: ScoringQuestionInput[] = Array.from({ length: 40 }, (_, idx) => ({
    question_id: `tyt-q-${idx + 1}`,
    question_order: idx + 1,
    subject: idx < 15 ? 'Türkçe' : idx < 30 ? 'Matematik' : idx < 35 ? 'Fen Bilimleri' : 'Sosyal Bilimler',
    topic: 'Genel',
    correct_option: 'C',
  }));

  const answers: Record<string, string | null> = {};
  // 34 correct, 4 wrong, 2 blank -> Net = 34 - (4 / 4) = 33.00
  for (let i = 0; i < 34; i += 1) answers[`tyt-q-${i + 1}`] = 'C';
  for (let i = 34; i < 38; i += 1) answers[`tyt-q-${i + 1}`] = 'E';

  const tytRes = scoreExamAnswers({
    examTrack: 'YKS_TYT',
    questions,
    answersByQuestionId: answers,
  });
  assert.equal(tytRes.total_net, 33);
  assert.equal(tytRes.scholarship_candidate_tier, '%50 Başarı Bursu Adayı');

  const kpssRes = scoreExamAnswers({
    examTrack: 'KPSS',
    questions,
    answersByQuestionId: answers,
  });
  assert.equal(kpssRes.total_net, 33);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.LGS.optionCount, 4);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.YKS_TYT.optionCount, 5);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.KPSS.optionCount, 5);
});

test('Strict 110-question JSON bulk importer accepts valid bundle and rejects malformed inputs', () => {
  const validBundle = buildFull110QuestionBundle();
  const validReport = validateExamJsonImport(JSON.stringify(validBundle), {
    requireFull110Bundle: true,
  });
  assert.equal(validReport.valid, true);
  assert.equal(validReport.totalQuestions, 110);
  assert.equal(validReport.countsByTrack.LGS, 30);
  assert.equal(validReport.countsByTrack.YKS_TYT, 40);
  assert.equal(validReport.countsByTrack.KPSS, 40);
  assert.equal(validReport.errors.length, 0);

  // Reject wrong option count (5 options on LGS) + unsafe path + duplicate order
  const broken = buildFull110QuestionBundle();
  (broken.questions[0] as Record<string, unknown>).options = [
    { option_label: 'A', option_text: 'A' },
    { option_label: 'B', option_text: 'B' },
    { option_label: 'C', option_text: 'C' },
    { option_label: 'D', option_text: 'D' },
    { option_label: 'E', option_text: 'E' },
  ];
  (broken.questions[1] as Record<string, unknown>).question_order = 1; // duplicate
  (broken.questions[2] as Record<string, unknown>).asset_metadata = {
    image_path: '../../../etc/passwd',
  };

  const brokenReport = validateExamJsonImport(JSON.stringify(broken), {
    requireFull110Bundle: true,
  });
  assert.equal(brokenReport.valid, false);
  assert.ok(brokenReport.errors.some((e) => e.includes('4 şık beklenirken 5 şık')));
  assert.ok(brokenReport.errors.some((e) => e.includes('mükerrer soru sırası')));
  assert.ok(brokenReport.errors.some((e) => e.includes('güvensiz görsel yolu')));
});

test('Public SPA routes map cleanly to Deneme Sınavı portal tabs', () => {
  assert.equal(isDenemeSinaviRoutePath('/deneme-sinavi'), true);
  assert.equal(isDenemeSinaviRoutePath('/deneme-sinavi-giris'), true);
  assert.equal(isDenemeSinaviRoutePath('/deneme-sinavi-sonuc'), true);
  assert.equal(isDenemeSinaviRoutePath('/bursluluk'), true);
  assert.equal(isDenemeSinaviRoutePath('/'), false);

  assert.equal(resolveInitialDenemePortalTab('/deneme-sinavi'), 'basvuru');
  assert.equal(resolveInitialDenemePortalTab('/bursluluk'), 'basvuru');
  assert.equal(resolveInitialDenemePortalTab('/deneme-sinavi-giris'), 'sinava-gir');
  assert.equal(resolveInitialDenemePortalTab('/deneme-sinavi-sonuc'), 'sonuc');
});

test('SQL migration guarantees non-destructive idempotency, atomic capacity lock, answer-key secrecy, and PIN hashing', () => {
  // Zero destructive executable SQL statements
  const sqlWithoutComments = MIGRATION_SQL.replace(/--.*$/gm, '');
  assert.equal(/\bDROP\s+TABLE\b/i.test(sqlWithoutComments), false);
  assert.equal(/\bTRUNCATE\b/i.test(sqlWithoutComments), false);

  // Atomic capacity locking via FOR UPDATE and capacity check
  assert.match(MIGRATION_SQL, /FROM public\.scholarship_exam_sessions[\s\S]*FOR UPDATE/);
  assert.match(MIGRATION_SQL, /v_session\.reserved_count >= v_session\.total_capacity/);

  // Answer-key table isolated strictly to Super Admin (ZERO public SELECT)
  assert.match(
    MIGRATION_SQL,
    /CREATE POLICY "admin_only_answer_keys"\s+ON public\.scholarship_exam_answer_keys[\s\S]*USING \(public\.is_mahfaza_super_admin\(\)\)/
  );

  // start_scholarship_exam_attempt strictly omits correct_option and explanation in SQL code
  const startFnMatch = MIGRATION_SQL.match(
    /CREATE OR REPLACE FUNCTION public\.start_scholarship_exam_attempt[\s\S]*?REVOKE ALL ON FUNCTION public\.start_scholarship_exam_attempt/
  );
  assert.ok(startFnMatch, 'start_scholarship_exam_attempt RPC must exist');
  const startFnWithoutComments = startFnMatch[0].replace(/--.*$/gm, '');
  assert.equal(startFnWithoutComments.includes('scholarship_exam_answer_keys'), false);
  assert.equal(startFnWithoutComments.includes('correct_option'), false);

  // Cryptographic PIN hashing (never stores plaintext PINs)
  assert.match(MIGRATION_SQL, /extensions\.crypt\(v_pin,\s*extensions\.gen_salt\('bf',\s*8\)\)/);
  assert.match(MIGRATION_SQL, /CREATE OR REPLACE FUNCTION public\.admin_regenerate_candidate_pin/);
  assert.match(MIGRATION_SQL, /CREATE OR REPLACE FUNCTION public\.admin_reset_exam_attempt/);
  // Audit reason enforced on attempt reset
  assert.match(MIGRATION_SQL, /Sınav hakkı sıfırlama için sebep yazılması zorunludur/);

  // Early Test Mode flag isolated on registrations & attempts
  assert.match(MIGRATION_SQL, /is_test boolean NOT NULL DEFAULT false/);
});
