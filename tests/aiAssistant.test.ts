import assert from 'node:assert/strict';
import test from 'node:test';
import { getBranchTeacherBlueprint } from '../src/config/exams';
import {
  analyzeExamsRuleBased,
  buildDeduplicatedTasksFromPlan,
  COACH_STRATEGY_PRESETS,
  computeDraftPlanHash,
  computeExamSubjectDeltaBreakdown,
  computeStudentStudioKpis,
  computeWeeklyPlanSummaryMetrics,
  containsSafetySensitiveTopic,
  createManualDraftPlanItem,
  fetchAiServerStatus,
  generateCoachWeeklyPlanWithAi,
  generateExamXrayWithAi,
  generateParentBulletinsWithAi,
  generateRuleBasedCoachChatReply,
  generateRuleBasedParentBulletins,
  generateRuleBasedStudentChatReply,
  generateRuleBasedWeeklyPlan,
  getStrictAiSubjectCatalog,
  sendCoachChatWithAi,
  validateWeeklyPlanConflicts,
} from '../src/services/aiAssistantService';
import {
  AI_QUOTA_EXCEEDED_MESSAGE,
  DEFAULT_SUBSCRIPTION_PLANS,
  getAiDailyLimitForPlan,
  getAiDailyQuotaStatus,
} from '../src/services/featureGate';
import { generatePdfBinaryForVerification } from '../src/services/coachPdfExportService';
import {
  CoachProfile,
  ExamResult,
  StudentProfile,
  StudyLog,
  StudyTask,
  UserSubscription,
} from '../src/types';

function makeStudent(overrides: Partial<StudentProfile> = {}): StudentProfile {
  return {
    id: 'stu-test-1',
    role: 'student',
    full_name: 'Zeynep Yılmaz',
    username: 'zeynep_yks',
    email: 'zeynep@mahfaza.co',
    avatar_url: '',
    exam_type: 'YKS',
    ayt_field: 'sayisal',
    target_university: 'İTÜ',
    target_department: 'Bilgisayar Mühendisliği',
    target_score: '495',
    xp: 4250,
    earned_xp_total: 4250,
    weekly_xp: 640,
    blocked_xp: 0,
    gold: 0,
    league: 'Elmas',
    rank: 3,
    next_league_xp: 5000,
    streak_days: 12,
    coach_name: 'Ahmet Hoca',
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
  id: 'coach-test-1',
  full_name: 'Ahmet Hoca',
  title: 'Kıdemli YKS Koçu',
  avatar_url: '',
  email: 'ahmet@mahfaza.co',
  bio: '',
  specialties: ['YKS Sayısal'],
  education: '',
  working_hours: '',
};

test('generateRuleBasedWeeklyPlan YKS ve LGS alan derslerine göre uyarlanır ve deneme günü yerleştirir', () => {
  const yksStudent = makeStudent({ exam_type: 'YKS', ayt_field: 'sayisal' });
  const lgsStudent = makeStudent({ exam_type: 'LGS', ayt_field: undefined });

  const yksPlan = generateRuleBasedWeeklyPlan(yksStudent, [], [], {
    startDate: '2026-05-11',
    dailyHours: 4,
    dailyQuestionTarget: 120,
    studyDays: [0, 1, 2, 5],
    prioritySubjects: ['Matematik', 'Fizik'],
    mockExamDay: 5,
  });

  assert.ok(yksPlan.items.length >= 4);
  const mockItem = yksPlan.items.find((i) => i.dayIndex === 5 && i.type === 'deneme');
  assert.ok(mockItem, 'Deneme günü bloğu oluşturulmalıdır');
  assert.ok(
    yksPlan.items.some((i) => i.subject === 'Matematik' || i.subject === 'Fizik'),
    'YKS Sayısal dersleri planlanmalıdır'
  );

  const lgsPlan = generateRuleBasedWeeklyPlan(lgsStudent, [], [], {
    startDate: '2026-05-11',
    dailyHours: 2.5,
    dailyQuestionTarget: 75,
    studyDays: [0, 2, 4],
    prioritySubjects: ['Fen Bilimleri'],
    mockExamDay: null,
  });

  assert.ok(lgsPlan.items.length >= 6);
  assert.ok(lgsPlan.items.some((i) => i.subject === 'Fen Bilimleri'));
});

test('buildDeduplicatedTasksFromPlan tamamlanan görevlere dokunmaz ve mükerrer kayıtları atlar', () => {
  const student = makeStudent();
  const plan = generateRuleBasedWeeklyPlan(student, [], [], {
    startDate: '2026-05-11',
    dailyHours: 2,
    dailyQuestionTarget: 60,
    studyDays: [0, 1],
    prioritySubjects: ['Matematik'],
    mockExamDay: null,
  });

  const firstItem = plan.items[0];
  const existingTasks: StudyTask[] = [
    {
      id: 'existing-completed-1',
      student_id: student.id,
      title: firstItem.title,
      subject: firstItem.subject,
      topic: firstItem.topic,
      duration_minutes: 45,
      completed: true,
      xpAwarded: true,
      due_date: firstItem.dueDate,
      type: 'soru',
      priority: 'Yüksek',
      assigned_by: 'Ahmet Hoca',
      status: 'Onaylandı',
    },
  ];

  const transfer = buildDeduplicatedTasksFromPlan({
    draftItems: plan.items,
    existingTasks,
    studentId: student.id,
    coachName: 'Ahmet Hoca',
    startDate: '2026-05-11',
  });

  assert.equal(transfer.skippedDuplicatesCount, 1);
  assert.equal(transfer.tasksToAdd.length, plan.items.length - 1);
  assert.ok(
    transfer.tasksToAdd.every((t) => t.requires_proof === true && t.status === 'Atandı')
  );
});

test('analyzeExamsRuleBased deneme yoksa uydurma analiz üretmez; veri varsa odak dersleri doğru hesaplar', () => {
  const student = makeStudent();

  const emptyResult = analyzeExamsRuleBased(student, []);
  assert.equal(emptyResult.hasExams, false);
  assert.equal(emptyResult.analyzedExamCount, 0);
  assert.equal(emptyResult.actionPlan.length, 0);

  const exams: ExamResult[] = [
    {
      id: 'ex-1',
      student_id: student.id,
      exam_name: 'TYT Deneme 1',
      date: '2026-05-01',
      exam_family: 'YKS_TYT',
      session_label: 'TYT',
      total_questions: 80,
      total_correct: 48,
      total_wrong: 16,
      total_empty: 16,
      total_net: 44,
      target_net: 70,
      subjects_net: { Türkçe: 29, 'Temel Matematik': 15 },
      created_by_role: 'coach',
      created_by_name: 'Ahmet Hoca',
      created_at: '2026-05-01T10:00:00.000Z',
      branches: [
        {
          subjectId: 'tyt-turkce',
          subjectName: 'Türkçe',
          questionCount: 40,
          correct: 30,
          wrong: 4,
          empty: 6,
          net: 29,
          accuracyPercent: 73,
        },
        {
          subjectId: 'tyt-matematik',
          subjectName: 'Temel Matematik',
          questionCount: 40,
          correct: 18,
          wrong: 12,
          empty: 10,
          net: 15,
          accuracyPercent: 38,
        },
      ],
    },
    {
      id: 'ex-2',
      student_id: student.id,
      exam_name: 'TYT Deneme 2',
      date: '2026-05-08',
      exam_family: 'YKS_TYT',
      session_label: 'TYT',
      total_questions: 80,
      total_correct: 54,
      total_wrong: 14,
      total_empty: 12,
      total_net: 50.5,
      target_net: 70,
      subjects_net: { Türkçe: 34.5, 'Temel Matematik': 16 },
      created_by_role: 'coach',
      created_by_name: 'Ahmet Hoca',
      created_at: '2026-05-08T10:00:00.000Z',
      branches: [
        {
          subjectId: 'tyt-turkce',
          subjectName: 'Türkçe',
          questionCount: 40,
          correct: 35,
          wrong: 2,
          empty: 3,
          net: 34.5,
          accuracyPercent: 86,
        },
        {
          subjectId: 'tyt-matematik',
          subjectName: 'Temel Matematik',
          questionCount: 40,
          correct: 19,
          wrong: 12,
          empty: 9,
          net: 16,
          accuracyPercent: 40,
        },
      ],
    },
  ];

  const xray = analyzeExamsRuleBased(student, exams);
  assert.equal(xray.hasExams, true);
  assert.equal(xray.analyzedExamCount, 2);
  assert.equal(xray.risingStarSubject, 'Türkçe');
  assert.equal(xray.urgentSubject, 'Temel Matematik');
  assert.equal(xray.netLossSubject, 'Temel Matematik');
  assert.ok(xray.actionPlan.length >= 3);
});

test('generateRuleBasedParentBulletins gerçek metrikleri kullanır ve sahte rakam üretmez', () => {
  const todayIso = new Date().toISOString().split('T')[0];
  const student = makeStudent();
  const logs: StudyLog[] = [
    {
      id: 'l-1',
      student_id: student.id,
      title: 'Türev Seti',
      date: todayIso,
      subject: 'Matematik',
      topic: 'Türev Alma Kuralları',
      solved_questions: 80,
      correct_count: 70,
      wrong_count: 6,
      empty_count: 4,
      duration_minutes: 120,
      efficiency: 5,
      difficulty: 'Orta',
      notes: 'Verimli set.',
      review_status: 'Onaylandı',
      created_at: new Date().toISOString(),
    },
  ];
  const tasks: StudyTask[] = [
    {
      id: 't-1',
      student_id: student.id,
      title: 'Görev 1',
      subject: 'Matematik',
      duration_minutes: 45,
      completed: true,
      xpAwarded: true,
      due_date: todayIso,
      type: 'soru',
      priority: 'Yüksek',
      assigned_by: 'Ahmet Hoca',
      status: 'Onaylandı',
    },
    {
      id: 't-2',
      student_id: student.id,
      title: 'Görev 2',
      subject: 'Fizik',
      duration_minutes: 45,
      completed: false,
      xpAwarded: false,
      due_date: todayIso,
      type: 'konu',
      priority: 'Orta',
      assigned_by: 'Ahmet Hoca',
      status: 'Bekliyor',
    },
  ];

  const bulletins = generateRuleBasedParentBulletins(student, SAMPLE_COACH, tasks, [], logs, []);
  assert.equal(bulletins.metricsSummary.weeklyMinutes, 120);
  assert.equal(bulletins.metricsSummary.weeklyQuestions, 80);
  assert.equal(bulletins.metricsSummary.taskCompletionRate, 50);
  assert.equal(bulletins.metricsSummary.latestExamNet, null);
  assert.ok(bulletins.whatsappWarm.includes('Zeynep Yılmaz'));
  assert.ok(bulletins.formalMeeting.includes('120 dk'));
  assert.ok(bulletins.monthlyReport.includes('%50'));
});

test('Hassas ruh sağlığı ifadelerinde güvenlik yönlendirmesi tetiklenir', () => {
  const student = makeStudent();
  assert.equal(containsSafetySensitiveTopic('Çok çaresizim ve panik atak geçiriyorum'), true);
  assert.equal(containsSafetySensitiveTopic('Bugün hangi derse odaklanayım?'), false);

  const studentSafeReply = generateRuleBasedStudentChatReply({
    prompt: 'Kendimi çok çaresizim ve dayanamıyorum',
    student,
    tasks: [],
    exams: [],
  });
  assert.ok(studentSafeReply.includes('112'));
  assert.ok(studentSafeReply.includes('uzman'));

  const coachSafeReply = generateRuleBasedCoachChatReply({
    prompt: 'Öğrencide ağır depresyon belirtisi var gibi',
    student,
    tasks: [],
    exams: [],
    studyLogs: [],
  });
  assert.ok(coachSafeReply.includes('uzman'));
});

test('AI günlük kota sınırları Free ve Ücretli planlara göre doğru uygulanır', () => {
  assert.equal(getAiDailyLimitForPlan('student_free', 'student'), 5);
  assert.equal(getAiDailyLimitForPlan('student_plus', 'student'), 25);
  assert.equal(getAiDailyLimitForPlan('student_pro', 'student'), 60);
  assert.equal(getAiDailyLimitForPlan('student_elite', 'student'), 150);
  assert.equal(getAiDailyLimitForPlan('coach_free', 'coach'), 5);
  assert.equal(getAiDailyLimitForPlan('coach_starter', 'coach'), 30);
  assert.equal(getAiDailyLimitForPlan('coach_pro', 'coach'), 100);
  assert.equal(getAiDailyLimitForPlan('coach_enterprise', 'coach'), 300);
  assert.equal(getAiDailyLimitForPlan('coach_free', 'coach', true), null);

  const freeLimited = getAiDailyQuotaStatus({
    userId: 'u-free',
    role: 'student',
    subscription: null,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    explicitUsedToday: 5,
    todayKey: '2026-05-11',
  });
  assert.equal(freeLimited.allowed, false);
  assert.equal(freeLimited.remaining, 0);
  assert.equal(freeLimited.message, AI_QUOTA_EXCEEDED_MESSAGE);

  const activePaidSub: UserSubscription = {
    id: 'sub-1',
    user_id: 'u-pro',
    plan_key: 'coach_pro',
    status: 'active',
    billing_period: 'monthly',
    started_at: '2026-05-01T00:00:00Z',
    expires_at: '2027-05-01T00:00:00Z',
  };
  const paidStatus = getAiDailyQuotaStatus({
    userId: 'u-pro',
    role: 'coach',
    subscription: activePaidSub,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    explicitUsedToday: 12,
    todayKey: '2026-05-11',
  });
  assert.equal(paidStatus.allowed, true);
  assert.equal(paidStatus.dailyLimit, 100);
  assert.equal(paidStatus.remaining, 88);
});

test('getStrictAiSubjectCatalog getBranchTeacherBlueprint ile birebir aynı alan derslerini döndürür (YKS Sayısalda Tarih/Coğrafya/Felsefe/Din olmaz)', () => {
  const tracks = [
    { examType: 'YKS' as const, aytField: 'sayisal' as const },
    { examType: 'YKS' as const, aytField: 'esit_agirlik' as const },
    { examType: 'YKS' as const, aytField: 'sozel' as const },
    { examType: 'YKS' as const, aytField: 'dil' as const },
    { examType: 'LGS' as const, aytField: undefined },
    { examType: 'KPSS' as const, aytField: undefined },
  ];

  for (const track of tracks) {
    const bpNames = getBranchTeacherBlueprint(track.examType, track.aytField).map((b) => b.branchName);
    const aiNames = getStrictAiSubjectCatalog(track.examType, track.aytField).map((s) => s.name);
    assert.deepEqual(aiNames, bpNames);
  }

  const sayisalNames = getStrictAiSubjectCatalog('YKS', 'sayisal').map((s) => s.name);
  assert.deepEqual(sayisalNames, ['Türkçe', 'Matematik', 'Geometri', 'Fizik', 'Kimya', 'Biyoloji']);
  assert.equal(sayisalNames.includes('Tarih'), false);
  assert.equal(sayisalNames.includes('Coğrafya'), false);
  assert.equal(sayisalNames.includes('Felsefe'), false);
  assert.equal(sayisalNames.includes('Din Kültürü'), false);

  const mfStudent = makeStudent({ exam_type: 'YKS', ayt_field: 'sayisal' });
  const mfPlan = generateRuleBasedWeeklyPlan(mfStudent, [], [], {
    startDate: '2026-05-11',
    dailyHours: 4,
    dailyQuestionTarget: 120,
    studyDays: [0, 1, 2, 3, 4, 5],
    prioritySubjects: [],
    mockExamDay: null,
  });
  assert.ok(
    mfPlan.items.every((item) => sayisalNames.includes(item.subject)),
    'YKS Sayısal planında alan dışı ders bulunmamalıdır'
  );
});

test('createManualDraftPlanItem koçun manuel eklediği ders/görev satırını doğru oluşturur', () => {
  const student = makeStudent({ exam_type: 'YKS', ayt_field: 'sayisal' });
  const row = createManualDraftPlanItem({
    student,
    startDate: '2026-05-11',
    dayIndex: 2,
    subjectName: 'Geometri',
  });
  assert.equal(row.subject, 'Geometri');
  assert.equal(row.dueDate, '2026-05-13');
  assert.equal(row.dayIndex, 2);
  assert.ok(row.title.includes('Geometri'));
});

test('generatePdfBinaryForVerification AI Haftalık Program, Net Avcısı ve Veli Bülteni PDF çıktılarını Türkçe karakterlerle üretir', async () => {
  const student = makeStudent({ full_name: 'Çağrı Şahin Öğretmen' });
  const manualRow = createManualDraftPlanItem({
    student,
    startDate: '2026-05-11',
    dayIndex: 0,
    subjectName: 'Fizik',
  });
  manualRow.title = 'Işık ve Kırılma Özeti — Koç Güncellemesi';
  manualRow.coachNote = 'Öğrenciyle şahsen gözden geçirilecek.';

  const planPdf = await generatePdfBinaryForVerification('ai_weekly_plan', {
    student,
    coachProfile: SAMPLE_COACH,
    tasks: [],
    exams: [],
    studyLogs: [],
    proofs: [],
    branchEvaluations: [],
    parentMeetings: [],
    aiWeeklyPlan: {
      startDate: '2026-05-11',
      dailyHours: 4,
      dailyQuestionTarget: 110,
      summary: 'Koç tarafından düzenlenen güçlendirme haftası.',
      items: [manualRow],
    },
  });
  assert.equal(Buffer.from(planPdf.bytes).subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(planPdf.bytes.byteLength > 2000);
  assert.ok(planPdf.fileName.startsWith('Cagri_Sahin_Ogretmen_Haftalik_Calisma_Programi_'));

  const xray = analyzeExamsRuleBased(student, []);
  const xrayPdf = await generatePdfBinaryForVerification('ai_exam_xray', {
    student,
    coachProfile: SAMPLE_COACH,
    tasks: [],
    exams: [],
    studyLogs: [],
    proofs: [],
    branchEvaluations: [],
    parentMeetings: [],
    aiExamXray: {
      ...xray,
      hasExams: true,
      analyzedExamCount: 2,
      risingStarSubject: 'Fizik',
      risingStarDetail: '11.5 net (%82)',
      urgentSubject: 'Matematik',
      urgentDetail: '22.0 net (%55)',
      netLossSubject: 'Kimya',
      netLossDetail: '6 yanlış (-1.50 net)',
      statusSummary: 'Koç düzenlemeli durum özeti: Matematik dikkat hataları azaltılacak.',
      rootCauses: ['Süre yönetimi ve işlem kontrol eksikliği'],
      actionPlan: ['Günde 20 dakikalık işlem kontrol bloğu uygulanacak'],
      coachNotes: 'Veli ile Cuma akşamı görüşülecek.',
    },
  });
  assert.equal(Buffer.from(xrayPdf.bytes).subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(xrayPdf.fileName.startsWith('Cagri_Sahin_Ogretmen_Deneme_Rontgeni_Analizi_'));

  const drafts = generateRuleBasedParentBulletins(student, SAMPLE_COACH, [], [], [], []);
  const bulletinPdf = await generatePdfBinaryForVerification('ai_parent_bulletin', {
    student,
    coachProfile: SAMPLE_COACH,
    tasks: [],
    exams: [],
    studyLogs: [],
    proofs: [],
    branchEvaluations: [],
    parentMeetings: [],
    aiParentBulletin: {
      activeToneTitle: 'Sıcak & Motive Edici WhatsApp Özeti',
      editedContent: 'Sayın velimiz, öğrencimiz Çağrı bu hafta yüksek disiplin gösterdi.',
      drafts,
    },
  });
  assert.equal(Buffer.from(bulletinPdf.bytes).subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(bulletinPdf.fileName.startsWith('Cagri_Sahin_Ogretmen_Veli_Bulteni_'));
});

test('AI ağ ve sunucu fallback katmanı HTML veya ağ hatasında fırlatmadan yerel motoru döndürür', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => {
      throw new Error('Network offline');
    }) as typeof fetch;

    const statusOffline = await fetchAiServerStatus();
    assert.equal(statusOffline.configured, false);
    assert.ok(Boolean(statusOffline.coachModel));

    const student = makeStudent();
    const planOffline = await generateCoachWeeklyPlanWithAi({
      userId: 'coach-1',
      planDailyLimit: 30,
      student,
      tasks: [],
      exams: [],
      studyLogs: [],
      wizardParams: {
        startDate: '2026-05-11',
        dailyHours: 3,
        dailyQuestionTarget: 90,
        studyDays: [0, 1, 2],
        prioritySubjects: ['Matematik'],
        mockExamDay: null,
      },
    });
    assert.equal(planOffline.ok, true);
    assert.equal(planOffline.mode, 'rule_based');
    assert.ok(planOffline.items.length >= 3);

    // Non-JSON HTML error page simulation (never throws JSON parse error)
    globalThis.fetch = (async () =>
      new Response('<html><body>Bad Gateway</body></html>', {
        status: 502,
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch;

    const bulletinHtmlRes = await generateParentBulletinsWithAi({
      userId: 'coach-1',
      planDailyLimit: 30,
      student,
      coachProfile: SAMPLE_COACH,
      tasks: [],
      exams: [],
      studyLogs: [],
      pomodoroSessions: [],
    });
    assert.equal(bulletinHtmlRes.mode, 'rule_based');
    assert.ok(bulletinHtmlRes.whatsappWarm.includes(student.full_name));

    const xrayOffline = await generateExamXrayWithAi({
      userId: 'coach-1',
      planDailyLimit: 30,
      student,
      tasks: [],
      exams: [],
      studyLogs: [],
    });
    assert.equal(xrayOffline.mode, 'rule_based');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI Koç Stüdyosu KPI, Strateji Şablonları, Çakışma Kontrolü, Delta Tablosu ve Hash mekanizması gerçek veriyle çalışır', () => {
  const student = makeStudent();
  assert.equal(COACH_STRATEGY_PRESETS.length, 7);

  // Boş veri -> uydurma rakam yok, Veri bulunamadı dönmeli
  const emptyKpi = computeStudentStudioKpis({
    student,
    tasks: [],
    exams: [],
    studyLogs: [],
    pomodoroSessions: [],
  });
  assert.equal(emptyKpi.latestNetLabel, 'Veri bulunamadı');
  assert.equal(emptyKpi.netTrendLabel, 'Veri bulunamadı');
  assert.equal(emptyKpi.weeklyStudyLabel, 'Veri bulunamadı');
  assert.equal(emptyKpi.taskCompletionLabel, 'Veri bulunamadı');
  assert.equal(emptyKpi.weakestSubjectLabel, 'Veri bulunamadı');

  // Çakışma kontrolü
  const conflicts = validateWeeklyPlanConflicts({
    startDate: '2026-05-15',
    endDate: '2026-05-10',
    dailyHours: 12,
    dailyQuestionTarget: 1200,
    studyDays: [5],
    restDays: [5],
    prioritySubjects: [],
    mockExamDay: 5,
    intensity: 'hafif',
  });
  assert.ok(conflicts.length >= 4);

  // Plan özet metrikleri ve hash değişimi
  const plan = generateRuleBasedWeeklyPlan(student, [], [], {
    startDate: '2026-05-11',
    dailyHours: 3.5,
    dailyQuestionTarget: 90,
    studyDays: [0, 1, 2],
    prioritySubjects: ['Matematik'],
    mockExamDay: null,
    strategyKey: 'eksik_konu',
  });
  const metrics = computeWeeklyPlanSummaryMetrics(plan.items);
  assert.equal(metrics.totalTasks, plan.items.length);
  assert.ok(metrics.totalMinutes > 0);
  assert.ok(metrics.totalQuestions > 0);

  const hash1 = computeDraftPlanHash(plan.items);
  plan.items[0].durationMinutes += 15;
  const hash2 = computeDraftPlanHash(plan.items);
  assert.notEqual(hash1, hash2);

  // Net delta kırılımı
  const exams: ExamResult[] = [
    {
      id: 'ex-d1',
      student_id: student.id,
      exam_name: 'Deneme 1',
      date: '2026-05-01',
      exam_family: 'YKS_TYT',
      session_label: 'TYT',
      total_questions: 80,
      total_correct: 50,
      total_wrong: 12,
      total_empty: 18,
      total_net: 47,
      target_net: 70,
      subjects_net: { Türkçe: 28, Matematik: 19 },
      created_by_role: 'coach',
      created_by_name: 'Ahmet Hoca',
      created_at: '2026-05-01T10:00:00Z',
      branches: [
        { subjectId: 'tr', subjectName: 'Türkçe', questionCount: 40, correct: 30, wrong: 8, empty: 2, net: 28, accuracyPercent: 70 },
        { subjectId: 'mat', subjectName: 'Matematik', questionCount: 40, correct: 20, wrong: 4, empty: 16, net: 19, accuracyPercent: 48 },
      ],
    },
    {
      id: 'ex-d2',
      student_id: student.id,
      exam_name: 'Deneme 2',
      date: '2026-05-08',
      exam_family: 'YKS_TYT',
      session_label: 'TYT',
      total_questions: 80,
      total_correct: 54,
      total_wrong: 12,
      total_empty: 14,
      total_net: 51,
      target_net: 70,
      subjects_net: { Türkçe: 31, Matematik: 20 },
      created_by_role: 'coach',
      created_by_name: 'Ahmet Hoca',
      created_at: '2026-05-08T10:00:00Z',
      branches: [
        { subjectId: 'tr', subjectName: 'Türkçe', questionCount: 40, correct: 33, wrong: 8, empty: 0, net: 31, accuracyPercent: 83 },
        { subjectId: 'mat', subjectName: 'Matematik', questionCount: 40, correct: 21, wrong: 4, empty: 15, net: 20, accuracyPercent: 50 },
      ],
    },
  ];
  const deltas = computeExamSubjectDeltaBreakdown(exams);
  assert.equal(deltas.length, 2);
  const trRow = deltas.find((d) => d.subjectName === 'Türkçe');
  assert.equal(trRow?.delta, 3);
  assert.equal(trRow?.tag, 'Gelişiyor');
});

test('sendCoachChatWithAi hata veya 503 durumunda asla sahte yanıt üretmez, retryable=true ve hata döner', async () => {
  const originalFetch = globalThis.fetch;
  const student = makeStudent();
  try {
    // 1. Sunucu 503 (ör. GEMINI_API_KEY eksik)
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          configured: false,
          code: 'GEMINI_NOT_CONFIGURED',
          error: 'GEMINI_API_KEY tanımlı değil. Canlı AI koç sohbeti için API anahtarı yapılandırılmalıdır.',
        }),
        { status: 503, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;

    const errRes = await sendCoachChatWithAi({
      userId: 'coach-1',
      planDailyLimit: 30,
      prompt: 'Öğrenciye bugün ne önerirsin?',
      history: [],
      student,
      tasks: [],
      exams: [],
      studyLogs: [],
    });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.reply, '');
    assert.equal(errRes.retryable, true);
    assert.ok(errRes.error?.includes('GEMINI_API_KEY'));

    // 2. Canlı Gemini JSON suggestedTasks dönerse alan derslerine eşlenir
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          mode: 'gemini',
          reply: 'Bugün Fizik ve Matematik odaklı kısa blok öneriyorum.',
          suggestedTasks: [
            {
              dayIndex: 1,
              subject: 'Fizik',
              topic: 'Optik',
              title: 'Fizik Optik Soru Bloğu',
              type: 'soru',
              durationMinutes: 45,
              targetQuestions: 35,
              priority: 'Yüksek',
              coachNote: 'Yanlışları işaretle',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;

    const okRes = await sendCoachChatWithAi({
      userId: 'coach-1',
      planDailyLimit: 30,
      prompt: 'Fizik için görev öner',
      history: [],
      student,
      tasks: [],
      exams: [],
      studyLogs: [],
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.mode, 'gemini');
    assert.equal(okRes.suggestedTasks?.length, 1);
    assert.equal(okRes.suggestedTasks?.[0].subject, 'Fizik');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

