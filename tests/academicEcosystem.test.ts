import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeduplicatedTasksFromPlan,
  computeAdaptiveSpacedRepetitionOffsets,
  computeScheduleComparison,
  generateRuleBasedWeeklyPlan,
  ParsedPreviousSchedule,
} from '../src/services/aiAssistantService';
import {
  getCurriculumSubjectsForProfile,
  getOfficialCurriculumExamGuidance,
} from '../src/config/curriculumCatalog';
import {
  buildCleanPdfFileName,
  generatePdfBinaryForVerification,
} from '../src/services/coachPdfExportService';
import { CoachProfile, ExamResult, StudentProfile, StudyTask } from '../src/types';

function makeStudent(overrides: Partial<StudentProfile> = {}): StudentProfile {
  return {
    id: 'stu-eco-1',
    role: 'student',
    full_name: 'Ayşe Demir',
    username: 'ayse_demir',
    email: 'ayse@mahfaza.co',
    avatar_url: '',
    exam_type: 'YKS',
    ayt_field: 'sayisal',
    target_university: 'ODTÜ',
    target_department: 'Bilgisayar Mühendisliği',
    target_score: '505',
    xp: 3100,
    earned_xp_total: 3100,
    weekly_xp: 480,
    blocked_xp: 0,
    gold: 0,
    league: 'Platin',
    rank: 5,
    next_league_xp: 4000,
    streak_days: 9,
    coach_name: 'Mehmet Koç',
    coach_title: 'Akademik Koç',
    coach_avatar: '',
    bio: '',
    visibility: {
      show_target: true,
      show_stats: true,
      show_activity_on_frekans: true,
    },
    achievements: [],
    ...overrides,
  };
}

const SAMPLE_COACH: CoachProfile = {
  id: 'coach-eco-1',
  full_name: 'Mehmet Koç',
  title: 'Kıdemli Sınav Koçu',
  avatar_url: '',
  email: 'mehmet@mahfaza.co',
  bio: '',
  specialties: ['YKS', 'LGS', 'KPSS'],
  education: '',
  working_hours: '',
};

test('generateRuleBasedWeeklyPlan pedagojik aşamaları, aralıklı tekrarı ve dakika/soru aritmetiğini korur', () => {
  const student = makeStudent({ exam_type: 'YKS', ayt_field: 'sayisal' });
  const exams: ExamResult[] = [
    {
      id: 'ex-1',
      student_id: student.id,
      exam_name: 'TYT Deneme 1',
      date: '2026-11-10',
      exam_family: 'YKS_TYT',
      session_label: 'TYT',
      ayt_field: 'sayisal',
      total_questions: 120,
      total_correct: 70,
      total_wrong: 30,
      total_empty: 20,
      total_net: 62.5,
      target_net: 85,
      branches: [],
      subjects_net: {
        Matematik: 14,
        Fizik: 2,
        Türkçe: 28,
      },
      created_by_role: 'coach',
      created_by_name: SAMPLE_COACH.full_name,
      created_at: '2026-11-10T10:00:00Z',
    },
  ];

  // Düşük tamamlama oranında (58%) adaptif tempo çarpanı (0.92x) uygulanır: 100 -> 92 soru, 240 -> 221 dk
  const slowPlan = generateRuleBasedWeeklyPlan(student, exams, [], {
    startDate: '2026-11-23',
    planDurationDays: 14,
    dailyHours: 4,
    dailyQuestionTarget: 100,
    studyDays: [0, 1, 2, 3, 4, 5],
    prioritySubjects: ['Matematik', 'Fizik'],
    difficultSubjects: ['Fizik'],
    completionRatePercent: 58,
    mockExamDay: 5,
    strategyKey: 'eksik_konu',
  });

  assert.ok(slowPlan.items.length >= 12, '14 günlük programda yeterli görev bloğu üretilmelidir');

  const pedagogicalTypes = new Set(slowPlan.items.map((i) => i.pedagogicalType).filter(Boolean));
  assert.ok(
    pedagogicalTypes.has('konu_ogrenme') && pedagogicalTypes.has('aralikli_tekrar'),
    'Konu öğrenme ve adaptif aralıklı tekrar aşamaları birlikte planlanmalıdır'
  );
  assert.ok(
    pedagogicalTypes.has('soru_cozumu') ||
      pedagogicalTypes.has('cozumlu_ornek') ||
      pedagogicalTypes.has('aktif_hatirlama'),
    'Aktif öğrenme ve soru çözümü aşamaları bulunmalıdır'
  );

  const learningBlock = slowPlan.items.find((i) => i.pedagogicalType === 'konu_ogrenme');
  assert.ok(learningBlock?.repetitionDate, 'Konu öğrenme bloğunda repetitionDate tanımlı olmalıdır');
  assert.ok(learningBlock?.unit && learningBlock?.learningOutcome, 'Müfredat ünite ve kazanım bağlamı korunmalıdır');

  const slowDay0 = slowPlan.items.filter((i) => i.dayIndex === 0);
  const slowDay0Minutes = slowDay0.reduce((sum, i) => sum + i.durationMinutes, 0);
  const slowDay0Questions = slowDay0.reduce((sum, i) => sum + i.targetQuestions, 0);
  assert.equal(slowDay0Minutes, 220, 'Düşük tamamlamada 4 saatlik süre 0.92x çarpan ve 5 dk adımla 220 dk olmalıdır');
  assert.equal(slowDay0Questions, 92, 'Düşük tamamlamada 100 soru hedefi 0.92x çarpanla 92 soruya ayarlanmalıdır');

  // Standart tamamlama oranında (85%) günlük 100 soru ve 240 dk tam aritmetik korunur
  const normalPlan = generateRuleBasedWeeklyPlan(student, exams, [], {
    startDate: '2026-11-23',
    planDurationDays: 7,
    dailyHours: 4,
    dailyQuestionTarget: 100,
    studyDays: [0, 1, 2, 3, 4],
    prioritySubjects: ['Matematik', 'Fizik'],
    completionRatePercent: 85,
    mockExamDay: null,
  });
  const normalDay0 = normalPlan.items.filter((i) => i.dayIndex === 0);
  assert.equal(
    normalDay0.reduce((s, i) => s + i.durationMinutes, 0),
    240,
    'Normal tempoda günlük 4 saatlik plan tam 240 dk olmalıdır'
  );
  assert.equal(
    normalDay0.reduce((s, i) => s + i.targetQuestions, 0),
    100,
    'Normal tempoda günlük 100 soru hedefi bloklara tam 100 olarak dağıtılmalıdır'
  );

  assert.ok(slowPlan.items.every((i) => i.publishedToStudent === false));
});

test('computeAdaptiveSpacedRepetitionOffsets zorluk ve tamamlama oranına göre +1/+3/+7/+14 üretir', () => {
  const hardOffsets = computeAdaptiveSpacedRepetitionOffsets({
    difficulty: 'Zor',
    completionRatePercent: 55,
    durationDays: 30,
  });
  assert.deepEqual(hardOffsets, [1, 3, 7, 14]);

  const easyShortOffsets = computeAdaptiveSpacedRepetitionOffsets({
    difficulty: 'Kolay',
    completionRatePercent: 90,
    durationDays: 7,
  });
  assert.deepEqual(easyShortOffsets, [3]);
});

test('getCurriculumSubjectsForProfile ve getOfficialCurriculumExamGuidance sınav/alan filtresini sıkı uygular', () => {
  const sozelSubjects = getCurriculumSubjectsForProfile('YKS', 'sozel');
  const sozelMat = sozelSubjects.find((s) => s.id === 'yks-matematik');
  assert.ok(sozelMat, 'YKS Sözel için TYT Matematik yer almalıdır');
  assert.ok(
    !sozelMat.units.some((u) => u.id === 'yks-mat-ayt'),
    'YKS Sözel profilinde AYT İleri Matematik ünitesi bulunmamalıdır'
  );
  assert.ok(
    !sozelSubjects.some((s) => s.id === 'yks-fizik' || s.id === 'yks-kimya'),
    'YKS Sözel profilinde sayısal fen AYT dersleri olmamalıdır'
  );

  const dilSubjects = getCurriculumSubjectsForProfile('YKS', 'dil');
  const dilMat = dilSubjects.find((s) => s.id === 'yks-matematik');
  assert.ok(!dilMat || !dilMat.units.some((u) => u.id === 'yks-mat-ayt'));

  const lgsSubjects = getCurriculumSubjectsForProfile('LGS');
  assert.equal(lgsSubjects.length, 6, 'LGS 8. sınıf çekirdek müfredatı 6 ana dersten oluşmalıdır');

  const yksGuidance = getOfficialCurriculumExamGuidance('YKS', 'sayisal');
  assert.equal(yksGuidance.isDraftPendingOfficialGuide, true);
  assert.ok(yksGuidance.examLabel.includes('Sayısal'));

  const lgsGuidance = getOfficialCurriculumExamGuidance('LGS');
  assert.equal(lgsGuidance.isDraftPendingOfficialGuide, false);
  assert.ok(lgsGuidance.officialSources.length >= 2);
});

test('computeScheduleComparison önceki program ile yeni program arasındaki dakika, soru ve yarım kalan farklarını hesaplar', () => {
  const student = makeStudent();
  const plan = generateRuleBasedWeeklyPlan(student, [], [], {
    startDate: '2026-11-23',
    planDurationDays: 7,
    dailyHours: 3,
    dailyQuestionTarget: 90,
    studyDays: [0, 1, 2],
    prioritySubjects: ['Matematik'],
    mockExamDay: null,
  });

  const previous: ParsedPreviousSchedule = {
    fileName: 'onceki_program.pdf',
    summary: 'Önceki haftanın taslağı',
    detectedIntensity: 'dengeli',
    coachNotes: '',
    mode: 'rule_based',
    items: [
      {
        id: 'prev-1',
        dayIndex: 0,
        dayLabel: 'Pazartesi',
        subject: plan.items[0].subject,
        topic: plan.items[0].topic,
        durationMinutes: 60,
        targetQuestions: 30,
        pedagogicalType: 'soru_cozumu',
        completed: false,
      },
      {
        id: 'prev-2',
        dayIndex: 1,
        dayLabel: 'Salı',
        subject: 'Fizik',
        topic: 'Tamamlanmayan Özel Konu XYZ',
        durationMinutes: 45,
        targetQuestions: 20,
        pedagogicalType: 'konu_ogrenme',
        completed: false,
      },
      {
        id: 'prev-3',
        dayIndex: 2,
        dayLabel: 'Çarşamba',
        subject: 'Türkçe',
        topic: 'Paragraf',
        durationMinutes: 45,
        targetQuestions: 35,
        pedagogicalType: 'soru_cozumu',
        completed: true,
      },
    ],
  };

  const diff = computeScheduleComparison(previous, plan.items);
  assert.ok(diff, 'Önceki program mevcutken karşılaştırma özeti dönmelidir');
  assert.equal(diff.previousTotalMinutes, 150);
  assert.equal(diff.previousTotalQuestions, 85);
  assert.equal(diff.unfinishedCarryOverCount, 2);
  assert.ok(diff.newTotalMinutes > diff.previousTotalMinutes);
  assert.ok(diff.coveredCarryOverCount >= 1);
  assert.ok(diff.subjectDeltas.length >= 2);
});

test('buildDeduplicatedTasksFromPlan taslak/yayın bayrağını taşır ve yinelenen görevleri eler', () => {
  const student = makeStudent();
  const plan = generateRuleBasedWeeklyPlan(student, [], [], {
    startDate: '2026-11-23',
    planDurationDays: 7,
    dailyHours: 3,
    dailyQuestionTarget: 80,
    studyDays: [0, 1],
    prioritySubjects: ['Matematik'],
    mockExamDay: null,
  });

  const existingTask: StudyTask = {
    id: 'existing-1',
    student_id: student.id,
    title: plan.items[0].title,
    subject: plan.items[0].subject,
    topic: plan.items[0].topic,
    due_date: plan.items[0].dueDate,
    duration_minutes: 60,
    priority: 'Yüksek',
    difficulty: 'Orta',
    xp_reward: 50,
    requires_proof: true,
    type: 'soru',
    completed: false,
    assigned_by: SAMPLE_COACH.full_name,
    status: 'Atandı',
  };

  const draftResult = buildDeduplicatedTasksFromPlan({
    draftItems: plan.items,
    existingTasks: [existingTask],
    studentId: student.id,
    coachName: SAMPLE_COACH.full_name,
    startDate: '2026-11-23',
    publishedToStudent: false,
  });

  assert.equal(draftResult.skippedDuplicatesCount, 1, 'Aynı tarih+ders+konu görevi yinelenmemelidir');
  assert.equal(draftResult.tasksToAdd.length, plan.items.length - 1);
  assert.ok(
    draftResult.tasksToAdd.every((t) => t.published_to_student === false),
    'Taslak kaydetmede published_to_student false olmalıdır'
  );

  const publishResult = buildDeduplicatedTasksFromPlan({
    draftItems: plan.items.slice(1, 3),
    existingTasks: [],
    studentId: student.id,
    coachName: SAMPLE_COACH.full_name,
    startDate: '2026-11-23',
    publishedToStudent: true,
  });
  assert.ok(
    publishResult.tasksToAdd.every((t) => t.published_to_student === true),
    'Öğrenciye yayınlamada published_to_student true olmalıdır'
  );
});

test('PDF dosya adı temizleme ve binary %PDF- imzası doğrulaması çalışır', async () => {
  const cleanName = buildCleanPdfFileName('Ayşegül Koçak Şahin', '360_profile', '2026-11-28');
  assert.equal(cleanName, 'Aysegul_Kocak_Sahin_360_Gelisim_Raporu_2026-11-28.pdf');
  assert.ok(!cleanName.includes('undefined') && !cleanName.includes('null'));

  const student = makeStudent({ full_name: 'Ayşegül Koçak Şahin' });
  const { bytes, fileName } = await generatePdfBinaryForVerification('parent_report', {
    student,
    coachProfile: SAMPLE_COACH,
    tasks: [],
    exams: [],
    studyLogs: [],
    proofs: [],
    branchEvaluations: [],
    parentMeetings: [],
  });

  assert.ok(fileName.endsWith('.pdf'));
  assert.ok(bytes.byteLength > 1024, 'PDF çıktısı boş olmamalıdır');
  const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
  assert.equal(header, '%PDF-', 'Üretilen PDF binary %PDF- imzası ile başlamalıdır');
});
