import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCandidateWhatsAppHref,
  computeSessionEntryWindow,
  DEFAULT_ALLOW_EARLY_TEST_MODE,
  DEFAULT_EXAM_TRACK_CONFIGS,
  isDenemeSinaviRoutePath,
  resolveInitialDenemePortalTab,
  scoreExamAnswers,
  ScoringQuestionInput,
  SESSION_EARLY_ENTRY_MINUTES,
  validateExamJsonImport,
  validateMandatoryParentPhone,
} from '../src/config/denemeSinaviConfig';
import {
  applyImportCountModeAndBuildTrackConfig,
  detectImportFileRole,
  ExtractedQuestionDraft,
  mergeBookletQuestionsWithAnswerKeys,
  parseTurkishAnswerKeyText,
  parseTurkishQuestionsFromText,
  reconstructTwoColumnReadingOrder,
  stripThirdPartyPublisherNoise,
} from '../src/config/bookletImportConfig';
import {
  buildAdminAnswerKeyBookletDocDefinition,
  buildStudentExamBookletDocDefinition,
} from '../src/services/brandedBookletPdfService';

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  'supabase_deneme_sinavi_ecosystem_migration.sql'
);
const MIGRATION_SQL = fs.readFileSync(MIGRATION_PATH, 'utf8');

function buildTrackQuestions(track: 'LGS' | 'YKS_TYT' | 'KPSS') {
  const cfg = DEFAULT_EXAM_TRACK_CONFIGS[track];
  const labels = cfg.optionCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
  const questions: Array<Record<string, unknown>> = [];
  let order = 1;
  for (const subj of cfg.subjects) {
    for (let i = 0; i < subj.count; i += 1) {
      questions.push({
        exam_track: track,
        subject: subj.name,
        topic: `${subj.name} Konu ${i + 1}`,
        question_order: order,
        question_text: `${track} ${subj.name} örnek soru #${order}`,
        options: labels.map((lbl) => ({ option_label: lbl, option_text: `${lbl} şıkkı` })),
        correct_option: labels[order % labels.length],
        explanation: 'Açıklama',
      });
      order += 1;
    }
  }
  return questions;
}

function buildFull330QuestionBundle() {
  return {
    bundle_name: 'mahfaza_bursluluk_2027_meb_osym_330_soru',
    version_note: 'Test MEB/ÖSYM 330 soru paketi (LGS 90 + YKS-TYT 120 + KPSS 120)',
    questions: [
      ...buildTrackQuestions('LGS'),
      ...buildTrackQuestions('YKS_TYT'),
      ...buildTrackQuestions('KPSS'),
    ],
  };
}

test('MEB/ÖSYM curriculum defaults enforce LGS 90/155, YKS-TYT 120/165, KPSS 120/130 specs', () => {
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.LGS.questionCount, 90);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.LGS.durationMinutes, 155);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.LGS.optionCount, 4);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.LGS.wrongPenaltyDivisor, 3);
  assert.equal(
    DEFAULT_EXAM_TRACK_CONFIGS.LGS.subjects.reduce((s, x) => s + x.count, 0),
    90
  );

  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.YKS_TYT.questionCount, 120);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.YKS_TYT.durationMinutes, 165);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.YKS_TYT.optionCount, 5);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.YKS_TYT.wrongPenaltyDivisor, 4);
  assert.equal(
    DEFAULT_EXAM_TRACK_CONFIGS.YKS_TYT.subjects.reduce((s, x) => s + x.count, 0),
    120
  );

  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.KPSS.questionCount, 120);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.KPSS.durationMinutes, 130);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.KPSS.optionCount, 5);
  assert.equal(DEFAULT_EXAM_TRACK_CONFIGS.KPSS.wrongPenaltyDivisor, 4);
  assert.equal(
    DEFAULT_EXAM_TRACK_CONFIGS.KPSS.subjects.reduce((s, x) => s + x.count, 0),
    120
  );
});

test('LGS (90Q) scoring enforces exact 3Y=1D net calculation and MEB scholarship tiers (72/58/45)', () => {
  const questions: ScoringQuestionInput[] = Array.from({ length: 90 }, (_, idx) => ({
    question_id: `lgs-q-${idx + 1}`,
    question_order: idx + 1,
    subject:
      idx < 20
        ? 'Türkçe'
        : idx < 30
        ? 'T.C. İnkılap Tarihi ve Atatürkçülük'
        : idx < 40
        ? 'Din Kültürü ve Ahlak Bilgisi'
        : idx < 50
        ? 'İngilizce'
        : idx < 70
        ? 'Matematik'
        : 'Fen Bilimleri',
    topic: idx < 20 ? 'Paragraf' : idx < 70 ? 'Üslü İfadeler' : 'DNA ve Genetik Kod',
    correct_option: 'A',
    explanation: 'Doğru cevap A.',
  }));

  const answers: Record<string, string | null> = {};
  // 64 correct, 12 wrong, 14 blank -> Net = 64 - (12 / 3) = 60.00 -> %30 Başarı Bursu Adayı (58+)
  for (let i = 0; i < 64; i += 1) answers[`lgs-q-${i + 1}`] = 'A';
  for (let i = 64; i < 76; i += 1) answers[`lgs-q-${i + 1}`] = 'B';
  for (let i = 76; i < 90; i += 1) answers[`lgs-q-${i + 1}`] = null;

  const res = scoreExamAnswers({
    examTrack: 'LGS',
    questions,
    answersByQuestionId: answers,
  });

  assert.equal(res.correct_count, 64);
  assert.equal(res.incorrect_count, 12);
  assert.equal(res.blank_count, 14);
  assert.equal(res.total_net, 60);
  assert.equal(res.scholarship_candidate_tier, '%30 Başarı Bursu Adayı');
  assert.equal(res.branch_results.length, 6);
  const fenBranch = res.branch_results.find((b) => b.subject === 'Fen Bilimleri');
  assert.ok(fenBranch);
  assert.equal(fenBranch.correct_count, 0);
  assert.equal(fenBranch.incorrect_count, 6);
  assert.equal(fenBranch.blank_count, 14);
  assert.equal(fenBranch.net, -2);
});

test('YKS-TYT (120Q) and KPSS (120Q) scoring enforce exact 4Y=1D net calculation and ÖSYM tiers (90/72/54)', () => {
  const questions: ScoringQuestionInput[] = Array.from({ length: 120 }, (_, idx) => ({
    question_id: `tyt-q-${idx + 1}`,
    question_order: idx + 1,
    subject:
      idx < 40
        ? 'Türkçe'
        : idx < 60
        ? 'Sosyal Bilimler'
        : idx < 100
        ? 'Temel Matematik'
        : 'Fen Bilimleri',
    topic: 'Genel',
    correct_option: 'C',
  }));

  const answers: Record<string, string | null> = {};
  // 96 correct, 12 wrong, 12 blank -> Net = 96 - (12 / 4) = 93.00 -> %50 Başarı Bursu Adayı (90+)
  for (let i = 0; i < 96; i += 1) answers[`tyt-q-${i + 1}`] = 'C';
  for (let i = 96; i < 108; i += 1) answers[`tyt-q-${i + 1}`] = 'E';

  const tytRes = scoreExamAnswers({
    examTrack: 'YKS_TYT',
    questions,
    answersByQuestionId: answers,
  });
  assert.equal(tytRes.total_net, 93);
  assert.equal(tytRes.scholarship_candidate_tier, '%50 Başarı Bursu Adayı');

  const kpssRes = scoreExamAnswers({
    examTrack: 'KPSS',
    questions,
    answersByQuestionId: answers,
  });
  assert.equal(kpssRes.total_net, 93);
  assert.equal(kpssRes.scholarship_candidate_tier, '%50 Başarı Bursu Adayı');
});

test('Flexible JSON bulk importer accepts single-track (90/120), full 330Q bundle, and string-array options while rejecting malformed inputs', () => {
  // 1. Full 330-question bundle (LGS 90 + YKS_TYT 120 + KPSS 120)
  const validBundle = buildFull330QuestionBundle();
  const validReport = validateExamJsonImport(JSON.stringify(validBundle), {
    requireFull330Bundle: true,
  });
  assert.equal(validReport.valid, true);
  assert.equal(validReport.totalQuestions, 330);
  assert.equal(validReport.countsByTrack.LGS, 90);
  assert.equal(validReport.countsByTrack.YKS_TYT, 120);
  assert.equal(validReport.countsByTrack.KPSS, 120);
  assert.equal(validReport.errors.length, 0);

  // 2. Single-track package (90 LGS only) passes by default with zero errors
  const lgsOnlyReport = validateExamJsonImport(
    JSON.stringify({ questions: buildTrackQuestions('LGS') })
  );
  assert.equal(lgsOnlyReport.valid, true);
  assert.equal(lgsOnlyReport.countsByTrack.LGS, 90);
  assert.equal(lgsOnlyReport.countsByTrack.YKS_TYT, 0);
  assert.equal(lgsOnlyReport.errors.length, 0);

  // 3. Plain string-array options (["A) ...", "B) ...", ...]) normalize cleanly
  const stringOptsPayload = [
    {
      exam_track: 'LGS',
      subject: 'Türkçe',
      question_order: 1,
      question_text: 'Metnin ana düşüncesi nedir?',
      options: ['A) Çalışmak', 'B) Planlı olmak', 'C) Dinlenmek', 'D) Gezmek'],
      correct_option: 'B',
    },
  ];
  const stringOptsReport = validateExamJsonImport(JSON.stringify(stringOptsPayload));
  assert.equal(stringOptsReport.valid, true);
  assert.deepEqual(stringOptsReport.normalizedQuestions[0].options, [
    { option_label: 'A', option_text: 'Çalışmak', option_asset_path: null },
    { option_label: 'B', option_text: 'Planlı olmak', option_asset_path: null },
    { option_label: 'C', option_text: 'Dinlenmek', option_asset_path: null },
    { option_label: 'D', option_text: 'Gezmek', option_asset_path: null },
  ]);

  // 4. Reject wrong option count (5 options on LGS) + unsafe path + duplicate order
  const broken = buildFull330QuestionBundle();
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
    requireFull330Bundle: true,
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

  // Mandatory parent phone (Anne/Baba) validation & ticket exposure in SQL RPC
  assert.match(MIGRATION_SQL, /v_parent_phone_clean := regexp_replace/);
  assert.match(MIGRATION_SQL, /IF length\(v_parent_phone_clean\) < 10 THEN/);
  assert.match(MIGRATION_SQL, /'parent_phone',\s*v_reg\.parent_phone/);

  // Structured session_locked response, starter seed allow_early_test_mode=false & MEB/ÖSYM durations (155/165/130)
  assert.match(MIGRATION_SQL, /'session_locked',\s*true/);
  assert.match(
    MIGRATION_SQL,
    /INSERT INTO public\.scholarship_exams[\s\S]*?'PUBLISHED',\s*false,\s*'MIXED'/
  );
  assert.match(MIGRATION_SQL, /"questionCount":90,"durationMinutes":155/);
  assert.match(MIGRATION_SQL, /"questionCount":120,"durationMinutes":165/);
  assert.match(MIGRATION_SQL, /"questionCount":120,"durationMinutes":130/);
});

test('Mandatory parent phone (Anne/Baba) validation rejects missing/short numbers and normalizes valid phones', () => {
  assert.equal(validateMandatoryParentPhone('').valid, false);
  assert.equal(validateMandatoryParentPhone('   ').valid, false);
  assert.equal(validateMandatoryParentPhone('0555 123').valid, false);

  const validLocal = validateMandatoryParentPhone('0553 987 99 31');
  assert.equal(validLocal.valid, true);
  assert.equal(validLocal.normalized, '5539879931');

  const validIntl = validateMandatoryParentPhone('+90 (532) 111 22 33');
  assert.equal(validIntl.valid, true);
  assert.equal(validIntl.normalized, '5321112233');
});

test('Strict session time lock defaults early test mode to false and enforces 15-minute entry window', () => {
  assert.equal(DEFAULT_ALLOW_EARLY_TEST_MODE, false);
  assert.equal(SESSION_EARLY_ENTRY_MINUTES, 15);

  // Session: 2026-05-16 10:00 (+03:00 Turkey time) -> Entry opens at 09:45 (+03:00)
  // 2 days, 3 hours, 20 minutes before entry opens = 2026-05-14T06:25:00+03:00
  const lockedNowMs = Date.parse('2026-05-14T06:25:00+03:00');
  const locked = computeSessionEntryWindow({
    sessionDate: '2026-05-16',
    sessionTime: '10:00',
    allowEarlyTestMode: DEFAULT_ALLOW_EARLY_TEST_MODE,
    nowMs: lockedNowMs,
  });
  assert.equal(locked.isLocked, true);
  assert.equal(locked.opensAtTimeLabel, '09:45');
  assert.equal(locked.days, 2);
  assert.equal(locked.hours, 3);
  assert.equal(locked.minutes, 20);
  assert.equal(locked.seconds, 0);

  // Exactly 15 minutes before session start (09:45+03:00) -> Unlocked
  const unlockedAtBoundary = computeSessionEntryWindow({
    sessionDate: '2026-05-16',
    sessionTime: '10:00',
    allowEarlyTestMode: false,
    nowMs: Date.parse('2026-05-16T09:45:00+03:00'),
  });
  assert.equal(unlockedAtBoundary.isLocked, false);

  // Early Test Mode enabled -> Unlocked even days earlier
  const unlockedByTestMode = computeSessionEntryWindow({
    sessionDate: '2026-05-16',
    sessionTime: '10:00',
    allowEarlyTestMode: true,
    nowMs: lockedNowMs,
  });
  assert.equal(unlockedByTestMode.isLocked, false);
});

test('Candidate WhatsApp helper builds clean parent and student links and CSV export preserves both phone columns', () => {
  const parentUrl = buildCandidateWhatsAppHref({
    targetPhone: '0553 987 99 31',
    recipientRole: 'parent',
    fullName: 'Zeynep Kaya',
    examTrack: 'LGS',
    examCode: 'MHF-1234-ABCD',
    sessionDate: '2026-05-16',
    sessionTime: '10:00',
    totalNet: 24.67,
    scholarshipTier: '%50 Başarı Bursu Adayı',
  });
  assert.ok(parentUrl.startsWith('https://wa.me/905539879931?text='));
  assert.ok(decodeURIComponent(parentUrl).includes('öğrenciniz Zeynep Kaya'));
  assert.ok(decodeURIComponent(parentUrl).includes('24.67'));

  const studentUrl = buildCandidateWhatsAppHref({
    targetPhone: '5321112233',
    recipientRole: 'student',
    fullName: 'Zeynep Kaya',
    examTrack: 'YKS_TYT',
    examCode: 'MHF-1234-ABCD',
    sessionDate: '2026-05-16',
    sessionTime: '10:00',
  });
  assert.ok(studentUrl.startsWith('https://wa.me/905321112233?text='));
  assert.ok(decodeURIComponent(studentUrl).includes('Merhaba Zeynep Kaya'));

  const serviceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/denemeSinaviService.ts'),
    'utf8'
  );
  assert.ok(serviceSrc.includes("'Ogrenci Telefon'"));
  assert.ok(serviceSrc.includes("'Veli Telefon (Anne/Baba)'"));
});

test('Multi-file booklet (Sözel + Sayısal) + separate Answer Key matches across subjects and strips 3rd-party headers/footers', () => {
  // Auto role detection
  assert.equal(detectImportFileRole('2026_LGS_Sozel_Kitapcigi.pdf'), 'BOOKLET_SOZEL');
  assert.equal(detectImportFileRole('LGS-Sayisal-A.pdf'), 'BOOKLET_SAYISAL');
  assert.equal(detectImportFileRole('LGS_Cevap_Anahtari_A.pdf'), 'ANSWER_KEY');
  assert.equal(detectImportFileRole('TYT_Genel_Deneme.pdf'), 'BOOKLET_ALL');

  // Top 7% and bottom 7% header/footer stripping + 2-column reading order (left col top->bottom, then right col)
  const twoColText = reconstructTwoColumnReadingOrder(
    [
      // Header in top 5% (must be stripped)
      { str: 'www.ornek-yayinlari.com', x: 100, y: 980, width: 200 },
      // Left column Q1
      { str: '1. Sol sutun soru metni?', x: 40, y: 800, width: 160 },
      { str: 'A) Birinci B) Ikinci C) Ucuncu D) Dorduncu', x: 40, y: 760, width: 180 },
      // Right column Q2 (higher on page than left column bottom, must still come AFTER left col)
      { str: '2. Sag sutun soru metni?', x: 340, y: 810, width: 160 },
      { str: 'A) Alpha B) Beta C) Gama D) Delta', x: 340, y: 770, width: 180 },
      // More left/right tokens so 2-column threshold triggers cleanly
      { str: 'Sol satir 3', x: 45, y: 700, width: 80 },
      { str: 'Sol satir 4', x: 45, y: 660, width: 80 },
      { str: 'Sol satir 5', x: 45, y: 620, width: 80 },
      { str: 'Sol satir 6', x: 45, y: 580, width: 80 },
      { str: 'Sag satir 3', x: 345, y: 700, width: 80 },
      { str: 'Sag satir 4', x: 345, y: 660, width: 80 },
      { str: 'Sag satir 5', x: 345, y: 620, width: 80 },
      { str: 'Sag satir 6', x: 345, y: 580, width: 80 },
      // Footer in bottom 4% (must be stripped)
      { str: 'Sayfa 12', x: 260, y: 25, width: 60 },
    ],
    600,
    1000,
    { yOrigin: 'pdf-bottom' }
  );

  assert.equal(twoColText.includes('ornek-yayinlari'), false);
  assert.equal(twoColText.includes('Sayfa 12'), false);
  assert.ok(twoColText.indexOf('1. Sol sutun') < twoColText.indexOf('2. Sag sutun'));
  assert.equal(stripThirdPartyPublisherNoise('www.test.com\n© 2026 Yayınevi\nGerçek soru'), 'Gerçek soru');

  // Parse Sözel + Sayısal booklets (both restarting numbering at #1 per subject!)
  const sozelRaw = `
TÜRKÇE TESTİ
1. Paragrafta ana düşünce nedir?
A) Çalışmak B) Planlamak C) Dinlenmek D) Okumak
2. Şekildeki tabloya göre hangisi doğrudur?
A) I B) II C) III D) IV
T.C. İNKILAP TARİHİ VE ATATÜRKÇÜLÜK
1. Amasya Genelgesi hangi yılda yayımlandı?
A) 1918 B) 1919 C) 1920 D) 1921
`;
  const sayisalRaw = `
MATEMATİK TESTİ
1. 2^5 + 2^5 işleminin sonucu kaçtır?
A) 32 B) 64 C) 128 D) 256
FEN BİLİMLERİ TESTİ
1. DNA'nın yapı birimi aşağıdakilerden hangisidir?
A) Gen B) Kromozom C) Nükleotid D) Hücre
`;
  const answerKeyRaw = `
TÜRKÇE: 1-B 2-D
T.C. İNKILAP TARİHİ: 1-B
MATEMATİK: 1-B
FEN BİLİMLERİ: 1-C
`;

  const sozelQs = parseTurkishQuestionsFromText(sozelRaw, {
    examTrack: 'LGS',
    sourceFileName: 'LGS_Sozel.pdf',
  });
  const sayisalQs = parseTurkishQuestionsFromText(sayisalRaw, {
    examTrack: 'LGS',
    sourceFileName: 'LGS_Sayisal.pdf',
  });
  const keys = parseTurkishAnswerKeyText(answerKeyRaw, 'LGS');

  const merged = mergeBookletQuestionsWithAnswerKeys([...sozelQs, ...sayisalQs], keys, 'LGS');
  assert.equal(merged.questions.length, 5);
  assert.equal(merged.matchedCount, 5);
  assert.equal(merged.missingCount, 0);

  // Check exact per-subject matches + visual cue detection on Q2
  const turkce1 = merged.questions.find((q) => q.subject === 'Türkçe' && q.original_question_order === 1);
  const turkce2 = merged.questions.find((q) => q.subject === 'Türkçe' && q.original_question_order === 2);
  const inkilap1 = merged.questions.find((q) => q.subject.includes('İnkılap'));
  const mat1 = merged.questions.find((q) => q.subject === 'Matematik');
  const fen1 = merged.questions.find((q) => q.subject === 'Fen Bilimleri');

  assert.equal(turkce1?.correct_option, 'B');
  assert.equal(turkce2?.correct_option, 'D');
  assert.equal(turkce2?.needs_visual, true);
  assert.equal(inkilap1?.correct_option, 'B');
  assert.equal(mat1?.correct_option, 'B');
  assert.equal(fen1?.correct_option, 'C');
});

test('Full-booklet dynamic track sync (90 LGS / 120 TYT) vs Curated 30/40 subset renumbering works accurately', () => {
  const buildDrafts = (
    track: 'LGS' | 'YKS_TYT',
    dist: Array<{ subject: string; count: number }>
  ): ExtractedQuestionDraft[] => {
    const out: ExtractedQuestionDraft[] = [];
    const labels: Array<'A' | 'B' | 'C' | 'D' | 'E'> =
      track === 'LGS' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
    let idx = 0;
    for (const d of dist) {
      for (let i = 1; i <= d.count; i += 1) {
        idx += 1;
        out.push({
          id: `${track}_${d.subject}_${i}`,
          sourceFileName: `${track}.pdf`,
          pageNumber: Math.ceil(idx / 4),
          exam_track: track,
          subject: d.subject,
          original_question_order: i,
          question_order: idx,
          topic: d.subject,
          learning_outcome: '',
          question_text: `${d.subject} Soru ${i}`,
          options: labels.map((l) => ({ option_label: l, option_text: `${l} şıkkı` })),
          correct_option: labels[i % labels.length],
          explanation: 'Örnek açıklama',
          difficulty: 'MEDIUM',
          needs_visual: false,
          selected: true,
        });
      }
    }
    return out;
  };

  // 1. Full 90-question LGS booklet (50 Sözel + 40 Sayısal)
  const lgs90 = buildDrafts('LGS', [
    { subject: 'Türkçe', count: 20 },
    { subject: 'T.C. İnkılap Tarihi ve Atatürkçülük', count: 10 },
    { subject: 'Din Kültürü ve Ahlak Bilgisi', count: 10 },
    { subject: 'İngilizce', count: 10 },
    { subject: 'Matematik', count: 20 },
    { subject: 'Fen Bilimleri', count: 20 },
  ]);

  const lgsFull = applyImportCountModeAndBuildTrackConfig({
    questions: lgs90,
    examTrack: 'LGS',
    mode: 'FULL_BOOKLET',
  });
  assert.equal(lgsFull.finalQuestions.length, 90);
  assert.equal(lgsFull.updatedTrackConfig.questionCount, 90);
  assert.equal(lgsFull.updatedTrackConfig.durationMinutes, 155);
  assert.equal(lgsFull.updatedTrackConfig.subjects.length, 6);
  assert.equal(lgsFull.finalQuestions[0].question_order, 1);
  assert.equal(lgsFull.finalQuestions[89].question_order, 90);

  // Curated 30-question LGS subset auto-renumbered 1..30
  const lgsCurated30 = applyImportCountModeAndBuildTrackConfig({
    questions: lgs90,
    examTrack: 'LGS',
    mode: 'CURATED_30_40',
    curatedTargetCount: 30,
  });
  assert.equal(lgsCurated30.finalQuestions.length, 30);
  assert.equal(lgsCurated30.updatedTrackConfig.questionCount, 30);
  assert.deepEqual(
    lgsCurated30.finalQuestions.map((q) => q.question_order),
    Array.from({ length: 30 }, (_, i) => i + 1)
  );

  // 2. Full 120-question YKS-TYT booklet -> 165 minutes + Curated 40 subset
  const tyt120 = buildDrafts('YKS_TYT', [
    { subject: 'Türkçe', count: 40 },
    { subject: 'Sosyal Bilimler', count: 20 },
    { subject: 'Matematik', count: 40 },
    { subject: 'Fen Bilimleri', count: 20 },
  ]);

  const tytFull = applyImportCountModeAndBuildTrackConfig({
    questions: tyt120,
    examTrack: 'YKS_TYT',
    mode: 'FULL_BOOKLET',
  });
  assert.equal(tytFull.finalQuestions.length, 120);
  assert.equal(tytFull.updatedTrackConfig.questionCount, 120);
  assert.equal(tytFull.updatedTrackConfig.durationMinutes, 165);

  const tytCurated40 = applyImportCountModeAndBuildTrackConfig({
    questions: tyt120,
    examTrack: 'YKS_TYT',
    mode: 'CURATED_30_40',
    curatedTargetCount: 40,
  });
  assert.equal(tytCurated40.finalQuestions.length, 40);
  assert.equal(tytCurated40.updatedTrackConfig.questionCount, 40);
  assert.equal(tytCurated40.finalQuestions[39].question_order, 40);

  // 3. Branded Mahfaza A4 Student Booklet omits secret answer key AND never renders "undefined Yanlış"
  const partialDbTrackConfig = {
    ...lgsCurated30.updatedTrackConfig,
    wrongPenaltyDivisor: undefined as unknown as 3,
  };
  const studentPdfDoc = buildStudentExamBookletDocDefinition({
    examTitle: 'Mahfaza LGS Genel Deneme',
    examTrack: 'LGS',
    trackConfig: partialDbTrackConfig,
    questions: lgsCurated30.finalQuestions.slice(0, 4).map((q) => ({
      question_order: q.question_order,
      subject: q.subject,
      topic: q.topic,
      question_text: q.question_text,
      options: q.options,
      correct_option: q.correct_option,
      explanation: 'GIZLI_COZUM_METNI_999',
    })),
  });
  const studentDocJson = JSON.stringify(studentPdfDoc);
  assert.ok(studentDocJson.includes('MAHFAZA'));
  assert.ok(studentDocJson.includes('3 Yanlış = 1 Doğru'));
  assert.equal(studentDocJson.includes('undefined Yanlış'), false);
  assert.equal(studentDocJson.includes('GIZLI_COZUM_METNI_999'), false);

  const adminKeyPdfDoc = buildAdminAnswerKeyBookletDocDefinition({
    examTitle: 'Mahfaza LGS Genel Deneme',
    examTrack: 'LGS',
    trackConfig: lgsCurated30.updatedTrackConfig,
    questions: lgsCurated30.finalQuestions.slice(0, 4).map((q) => ({
      question_order: q.question_order,
      subject: q.subject,
      topic: q.topic,
      question_text: q.question_text,
      options: q.options,
      correct_option: q.correct_option,
      explanation: 'GIZLI_COZUM_METNI_999',
    })),
  });
  const adminDocJson = JSON.stringify(adminKeyPdfDoc);
  assert.ok(adminDocJson.includes('YÖNETİCİ CEVAP ANAHTARI'));
  assert.ok(adminDocJson.includes('GIZLI_COZUM_METNI_999'));
});

test('Map & WeakMap getOrInsert / getOrInsertComputed polyfill works cleanly on legacy runtimes', async () => {
  const { installMapGetOrInsertPolyfills } = await import('../src/utils/mapPolyfill');

  // Create clean mock prototypes without native methods to simulate older browsers
  class LegacyMap<K, V> {
    private inner = new Map<K, V>();
    has(k: K) {
      return this.inner.has(k);
    }
    get(k: K) {
      return this.inner.get(k);
    }
    set(k: K, v: V) {
      this.inner.set(k, v);
      return this;
    }
  }
  class LegacyWeakMap<K extends object, V> {
    private inner = new WeakMap<K, V>();
    has(k: K) {
      return this.inner.has(k);
    }
    get(k: K) {
      return this.inner.get(k);
    }
    set(k: K, v: V) {
      this.inner.set(k, v);
      return this;
    }
  }

  installMapGetOrInsertPolyfills({
    mapProto: LegacyMap.prototype,
    weakMapProto: LegacyWeakMap.prototype,
  });

  const m = new LegacyMap<string, number | undefined>() as unknown as LegacyMap<string, number | undefined> & {
    getOrInsert: (k: string, d: number | undefined) => number | undefined;
    getOrInsertComputed: (k: string, cb: (k: string) => number | undefined) => number | undefined;
  };

  assert.equal(m.getOrInsert('a', 0), 0);
  // Existing falsy value (0) must be preserved
  assert.equal(m.getOrInsert('a', 99), 0);

  let computeCalls = 0;
  assert.equal(
    m.getOrInsertComputed('b', () => {
      computeCalls += 1;
      return undefined;
    }),
    undefined
  );
  // Existing undefined value must be preserved without re-invoking callback
  assert.equal(
    m.getOrInsertComputed('b', () => {
      computeCalls += 1;
      return 123;
    }),
    undefined
  );
  assert.equal(computeCalls, 1);

  const wm = new LegacyWeakMap<object, string>() as unknown as LegacyWeakMap<object, string> & {
    getOrInsert: (k: object, d: string) => string;
    getOrInsertComputed: (k: object, cb: (k: object) => string) => string;
  };
  const keyObj1 = {};
  const keyObj2 = {};
  assert.equal(wm.getOrInsert(keyObj1, 'first'), 'first');
  assert.equal(wm.getOrInsert(keyObj1, 'second'), 'first');
  assert.equal(wm.getOrInsertComputed(keyObj2, () => 'computed'), 'computed');
  assert.equal(wm.getOrInsertComputed(keyObj2, () => 'other'), 'computed');
});

test('Bulk deletion resequencing computes collision-free 1..K ascending updates and UI/service preserve track isolation & overwrite default', async () => {
  const { computeResequencedQuestionOrders } = await import(
    '../src/services/denemeSinaviService'
  );

  // Deleting questions #1, #3, #5 from 1..7 leaves [2, 4, 6, 7] -> must compact to [1, 2, 3, 4]
  const updates = computeResequencedQuestionOrders([
    { id: 'q-7', question_order: 7 },
    { id: 'q-2', question_order: 2 },
    { id: 'q-6', question_order: 6 },
    { id: 'q-4', question_order: 4 },
  ]);
  assert.deepEqual(updates, [
    { id: 'q-2', fromOrder: 2, toOrder: 1 },
    { id: 'q-4', fromOrder: 4, toOrder: 2 },
    { id: 'q-6', fromOrder: 6, toOrder: 3 },
    { id: 'q-7', fromOrder: 7, toOrder: 4 },
  ]);

  // Already contiguous 1..3 produces zero unnecessary DB writes
  const noOp = computeResequencedQuestionOrders([
    { id: 'a', question_order: 1 },
    { id: 'b', question_order: 2 },
    { id: 'c', question_order: 3 },
  ]);
  assert.deepEqual(noOp, []);

  // Verify bulk delete, clear-track isolation, PUBLISHED warning & default overwrite checkbox wiring
  const adminTabSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/AdminDenemeSinaviTab.tsx'),
    'utf8'
  );
  assert.ok(adminTabSrc.includes('Alanı Temizle (Tümünü Sil)'));
  assert.ok(adminTabSrc.includes('Seçilenleri Sil ('));
  assert.ok(adminTabSrc.includes('Tümünü Seç'));
  assert.ok(adminTabSrc.includes('deleteAdminQuestionsBulk'));
  assert.ok(adminTabSrc.includes('Yayındaki Sürüm (PUBLISHED)'));

  const importerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/SmartBookletImporterPanel.tsx'),
    'utf8'
  );
  assert.ok(importerSrc.includes('useState(true)'));
  assert.ok(importerSrc.includes('Yüklemeden önce bu alandaki mevcut soruları temizle'));
  assert.ok(importerSrc.includes('overwriteExistingTrack'));
});



