import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  INSUFFICIENT_FAIR_POOL_MESSAGE,
  KUZGUN_SUBJECTS,
  KuzgunArenaQuestion,
  KuzgunDuelRecord,
  normalizeKuzgunArenaSettings,
  parseBulkQuestionsText,
  resolveDuelOutcome,
  resolveKuzgunPeersUiState,
  validateKuzgunQuestionInput,
} from '../src/config/kuzgunArenaConfig.ts';
import { DEFAULT_KUZGUN_QUESTION_BANK } from '../src/config/kuzgunArenaQuestionBank.ts';
import {
  evaluateAntiFarmingCaps,
  filterSameCoachEligiblePeers,
  registerKuzgunArenaRoutes,
  resolveAuthoritativeSpendableXp,
  scoreSubmittedAnswers,
} from '../src/server/kuzgunArenaRoutes.ts';
import {
  selectFairDuelQuestions,
  validateAndCheckAiGeneratedQuestions,
  validateCustomStakeXp,
} from '../src/services/kuzgunQuestionSelectionService.ts';
import {
  TARGET_DEPARTMENT_PRESETS,
  computeRemainingNetToTarget,
  getPresetsForSimulatorTab,
  isLiveSnapshotCompatibleWithTab,
} from '../src/config/targetDepartmentSimulatorConfig.ts';

test('Part 1: Target Department Simulator has presets for all exam tracks and accurate net delta', () => {
  assert.ok(getPresetsForSimulatorTab('YKS_EA').length >= 3);
  assert.ok(getPresetsForSimulatorTab('YKS_SAY').length >= 2);
  assert.ok(getPresetsForSimulatorTab('YKS_SOZ').length >= 2);
  assert.ok(getPresetsForSimulatorTab('LGS').length >= 2);
  assert.ok(getPresetsForSimulatorTab('KPSS').length >= 2);

  for (const preset of TARGET_DEPARTMENT_PRESETS) {
    assert.ok(preset.totalMinNet > 0 && preset.totalMinNet < preset.totalMaxNet);
    assert.ok(preset.totalMaxNet <= preset.totalMaxQuestions);
    assert.ok(preset.sections.length >= 2);
  }

  assert.deepEqual(computeRemainingNetToTarget(110.5, 136), {
    remainingNet: 25.5,
    reached: false,
  });
  assert.deepEqual(computeRemainingNetToTarget(140, 136), {
    remainingNet: 0,
    reached: true,
  });

  assert.equal(
    isLiveSnapshotCompatibleWithTab(
      { exam: 'YKS', yksField: 'EA', sectionNets: {}, totalNet: 120, hasInput: true },
      'YKS_EA'
    ),
    true
  );
  assert.equal(
    isLiveSnapshotCompatibleWithTab(
      { exam: 'YKS', yksField: 'SAY', sectionNets: {}, totalNet: 120, hasInput: true },
      'YKS_EA'
    ),
    false
  );
  assert.equal(
    isLiveSnapshotCompatibleWithTab(
      { exam: 'LGS', yksField: 'EA', sectionNets: {}, totalNet: 72, hasInput: true },
      'LGS'
    ),
    true
  );
});

test('Part 3: Starter question bank has >= 21 valid active questions for every active subject', () => {
  const seenIds = new Set<string>();
  for (const q of DEFAULT_KUZGUN_QUESTION_BANK) {
    assert.equal(seenIds.has(q.id), false, `Duplicate starter question id: ${q.id}`);
    seenIds.add(q.id);
    assert.equal(q.source_type, 'MAHAFAZA_ORIGINAL');
    assert.equal(q.active, true);
    if (q.exam_track === 'LGS') {
      assert.equal(q.options.length, 4, `LGS question ${q.id} must have 4 options`);
    } else {
      assert.ok(
        q.options.length >= 4 && q.options.length <= 5,
        `Question ${q.id} must have 4 or 5 options`
      );
    }
    assert.ok(q.correct_index >= 0 && q.correct_index < q.options.length);
  }

  for (const subject of KUZGUN_SUBJECTS) {
    const count = DEFAULT_KUZGUN_QUESTION_BANK.filter(
      (q) => q.subject === subject.id && q.active
    ).length;
    assert.ok(
      count >= 21,
      `Subject ${subject.id} must support 21-question duels (found ${count})`
    );
  }
});

test('Part 2: resolveDuelOutcome settles winner/loser XP, speed tie-breaker, and exact ties cleanly', () => {
  const higherScoreWins = resolveDuelOutcome({
    challengerId: 'u-1',
    opponentId: 'u-2',
    challengerScore: 6,
    opponentScore: 4,
    challengerTimeMs: 95000,
    opponentTimeMs: 70000,
    stakeXp: 25,
  });
  assert.equal(higherScoreWins.winnerId, 'u-1');
  assert.equal(higherScoreWins.loserId, 'u-2');
  assert.equal(higherScoreWins.isTie, false);
  assert.equal(higherScoreWins.xpDeltaWinner, 25);
  assert.equal(higherScoreWins.xpDeltaLoser, -25);

  const speedTieBreaker = resolveDuelOutcome({
    challengerId: 'u-1',
    opponentId: 'u-2',
    challengerScore: 5,
    opponentScore: 5,
    challengerTimeMs: 82000,
    opponentTimeMs: 64000,
    stakeXp: 50,
  });
  assert.equal(speedTieBreaker.winnerId, 'u-2');
  assert.equal(speedTieBreaker.loserId, 'u-1');
  assert.equal(speedTieBreaker.isTie, false);
  assert.equal(speedTieBreaker.xpDeltaWinner, 50);
  assert.equal(speedTieBreaker.xpDeltaLoser, -50);

  const exactTie = resolveDuelOutcome({
    challengerId: 'u-1',
    opponentId: 'u-2',
    challengerScore: 5,
    opponentScore: 5,
    challengerTimeMs: 64000,
    opponentTimeMs: 64000,
    stakeXp: 50,
  });
  assert.equal(exactTie.winnerId, null);
  assert.equal(exactTie.loserId, null);
  assert.equal(exactTie.isTie, true);
  assert.equal(exactTie.xpDeltaWinner, 0);
  assert.equal(exactTie.xpDeltaLoser, 0);
});

test('Part 2: evaluateAntiFarmingCaps enforces daily staked cap, same-opponent cap, and unlimited 0 XP friendship duels', () => {
  const nowIso = '2026-12-14T10:00:00.000Z';
  const nowMs = Date.parse(nowIso);

  const mkDuel = (overrides: Partial<KuzgunDuelRecord>): KuzgunDuelRecord => ({
    id: 'duel-1',
    coach_id: 'coach-1',
    challenger_id: 's-1',
    challenger_name: 'Ali',
    opponent_id: 's-2',
    opponent_name: 'Ayşe',
    subject: 'tarih',
    selection_mode: 'manual',
    question_count: 7,
    seconds_per_question: 20,
    stake_xp: 15,
    question_ids: ['q1'],
    status: 'completed',
    challenger_score: 5,
    challenger_time_ms: 50000,
    opponent_score: 4,
    opponent_time_ms: 60000,
    winner_id: 's-1',
    is_tie: false,
    xp_settled: true,
    xp_delta_winner: 15,
    xp_delta_loser: -15,
    expires_at: '2026-12-15T10:00:00.000Z',
    created_at: nowIso,
    completed_at: nowIso,
    ...overrides,
  });

  // Same opponent 1/day staked limit blocks second staked duel against s-2
  const sameOppBlocked = evaluateAntiFarmingCaps({
    duels: [mkDuel({ id: 'd1', challenger_id: 's-1', opponent_id: 's-2', stake_xp: 25 })],
    challengerId: 's-1',
    opponentId: 's-2',
    stakeXp: 15,
    dailyStakedDuelLimit: 3,
    dailySameOpponentStakedLimit: 1,
    nowMs,
  });
  assert.equal(sameOppBlocked.allowed, false);

  // Friendship (0 XP) duel against same opponent is still allowed
  const friendshipAllowed = evaluateAntiFarmingCaps({
    duels: [mkDuel({ id: 'd1', challenger_id: 's-1', opponent_id: 's-2', stake_xp: 25 })],
    challengerId: 's-1',
    opponentId: 's-2',
    stakeXp: 0,
    dailyStakedDuelLimit: 3,
    dailySameOpponentStakedLimit: 1,
    nowMs,
  });
  assert.equal(friendshipAllowed.allowed, true);

  // Rejected / cancelled duels do NOT consume daily cap
  const rejectedIgnored = evaluateAntiFarmingCaps({
    duels: [
      mkDuel({ id: 'd1', opponent_id: 's-2', status: 'rejected' }),
      mkDuel({ id: 'd2', opponent_id: 's-3', status: 'cancelled' }),
      mkDuel({ id: 'd3', opponent_id: 's-4', status: 'expired' }),
    ],
    challengerId: 's-1',
    opponentId: 's-2',
    stakeXp: 25,
    dailyStakedDuelLimit: 3,
    dailySameOpponentStakedLimit: 1,
    nowMs,
  });
  assert.equal(rejectedIgnored.allowed, true);

  // Daily 3 staked duels total blocks 4th staked duel even against new opponent
  const dailyTotalBlocked = evaluateAntiFarmingCaps({
    duels: [
      mkDuel({ id: 'd1', opponent_id: 's-2' }),
      mkDuel({ id: 'd2', opponent_id: 's-3' }),
      mkDuel({ id: 'd3', opponent_id: 's-4' }),
    ],
    challengerId: 's-1',
    opponentId: 's-5',
    stakeXp: 15,
    dailyStakedDuelLimit: 3,
    dailySameOpponentStakedLimit: 1,
    nowMs,
  });
  assert.equal(dailyTotalBlocked.allowed, false);
});

test('Part 2: scoreSubmittedAnswers scores accurately and sanitizes invalid indices', () => {
  const sample = DEFAULT_KUZGUN_QUESTION_BANK.slice(0, 3);
  const answers = [sample[0].correct_index, 99, -1];
  const result = scoreSubmittedAnswers(sample, answers);
  assert.equal(result.score, 1);
  assert.deepEqual(result.sanitizedAnswers, [sample[0].correct_index, -1, -1]);
  assert.equal(result.breakdown[0].isCorrect, true);
  assert.equal(result.breakdown[1].isCorrect, false);
  assert.equal(result.breakdown[2].isCorrect, false);
});

test('Part 3: Bulk JSON/CSV question import validates provenance, LGS 4-option rule, and skips duplicates', () => {
  const jsonInput = JSON.stringify([
    {
      source_type: 'OFFICIAL_MEBI',
      exam_track: 'YKS',
      subject: 'tarih',
      kazanim_tag: '11.2.1',
      difficulty: 'Orta',
      question_text: 'Amasya Genelgesi ile ilk kez aşağıdakilerden hangisi vurgulanmıştır?',
      options: ['Ulusal egemenlik', 'Saltanatın devamı', 'Manda yönetimi', 'Kapitülasyonlar', 'Tımar sistemi'],
      correct_index: 0,
      short_explanation: 'Milletin bağımsızlığını yine milletin azim ve kararı kurtaracaktır.',
    },
    {
      source_type: 'OFFICIAL_MEB',
      exam_track: 'LGS',
      subject: 'matematik',
      difficulty: 'Kolay',
      question_text: 'İki basamaklı en küçük asal sayı kaçtır?',
      options: ['11', '13', '17', '19', '23'],
      correct_index: 0,
    },
  ]);

  const parsedJson = parseBulkQuestionsText(jsonInput, new Set<string>());
  assert.equal(parsedJson.validQuestions.length, 1);
  assert.equal(parsedJson.validQuestions[0].source_type, 'OFFICIAL_MEBI');
  assert.equal(parsedJson.errors.length, 1);

  const csvInput = [
    'source_type,exam_track,subject,kazanim_tag,difficulty,question_text,option_a,option_b,option_c,option_d,option_e,correct_index,short_explanation',
    'OFFICIAL_OGM,LGS,fen_bilimleri,F.8.1.1,Kolay,"Dünya eksen eğikliği hangi olayı doğurur?",Mevsimlerin oluşumu,Gece-gündüz süresi sabitliği,Ay tutulması,Gelgit,,0,"Eksen eğikliği mevsimleri oluşturur."',
    'OFFICIAL_OGM,LGS,fen_bilimleri,F.8.1.1,Kolay,"Dünya eksen eğikliği hangi olayı doğurur?",Mevsimlerin oluşumu,Gece-gündüz süresi sabitliği,Ay tutulması,Gelgit,,0,"Yinelenen satır"',
  ].join('\n');

  const parsedCsv = parseBulkQuestionsText(csvInput, new Set<string>());
  assert.equal(parsedCsv.validQuestions.length, 1);
  assert.equal(parsedCsv.validQuestions[0].options.length, 4);
  assert.equal(parsedCsv.duplicateCount, 1);
  assert.equal(parsedCsv.errors.length, 0);

  const normalized = normalizeKuzgunArenaSettings({
    allowManualSelection: false,
    allowWheelSelection: false,
    allowedStakeOptions: [15, 25, 999],
    maxStakeXp: 50,
  });
  assert.equal(normalized.allowManualSelection, true);
  assert.deepEqual(normalized.allowedStakeOptions, [0, 15, 25]);

  const badValidation = validateKuzgunQuestionInput({
    source_type: 'OFFICIAL_MEB',
    exam_track: 'YKS',
    subject: 'tarih',
    difficulty: 'Orta',
    question_text: 'Geçerli bir soru metni örneği?',
    options: ['A', 'B', 'C'],
    correct_index: 0,
  });
  assert.equal(badValidation.ok, false);
});

test('Bug Fix: Kuzgun Arena distinguishes State A (no coach), State B (0 active peers), State C (API/RLS error), and ready state', () => {
  // STATE A: No coach assigned (coach_id is null, no error)
  assert.equal(
    resolveKuzgunPeersUiState({
      loading: false,
      lobbyError: null,
      peersError: null,
      coachId: null,
      peersCount: 0,
    }),
    'no_coach'
  );

  // STATE B: Coach assigned, truly 0 other active peers, no error
  assert.equal(
    resolveKuzgunPeersUiState({
      loading: false,
      lobbyError: null,
      peersError: null,
      coachId: 'coach-uuid-1',
      peersCount: 0,
    }),
    'empty_peers'
  );

  // STATE C: Full lobby API error (never misclassified as State A or State B)
  assert.equal(
    resolveKuzgunPeersUiState({
      loading: false,
      lobbyError: 'Sınıf arkadaşları yüklenirken bir sorun oluştu.',
      peersError: null,
      coachId: null,
      peersCount: 0,
    }),
    'error'
  );

  // STATE C: Peer query / RLS error while lobby me succeeded (never swallowed into State B)
  assert.equal(
    resolveKuzgunPeersUiState({
      loading: false,
      lobbyError: null,
      peersError: 'RLS blocked direct profiles read',
      coachId: 'coach-uuid-1',
      peersCount: 0,
    }),
    'error'
  );

  // Ready state when coach assigned and peers > 0
  assert.equal(
    resolveKuzgunPeersUiState({
      loading: false,
      lobbyError: null,
      peersError: null,
      coachId: 'coach-uuid-1',
      peersCount: 3,
    }),
    'ready'
  );
});

test('Bug Fix: Authoritative spendable XP reads profiles.xp and peer filter enforces strict same-coach isolation', () => {
  assert.equal(resolveAuthoritativeSpendableXp({ xp: 2895 }), 2895);
  assert.equal(resolveAuthoritativeSpendableXp({ xp: -20 }), 0);
  assert.equal(resolveAuthoritativeSpendableXp(null), 0);

  const sampleRows = [
    { id: 'stu-self', role: 'student', coach_id: 'coach-A', is_suspended: false },
    { id: 'stu-peer-1', role: 'student', coach_id: 'coach-A', is_suspended: false },
    { id: 'stu-peer-2', role: 'student', coach_id: 'coach-A', is_suspended: false },
    { id: 'stu-suspended', role: 'student', coach_id: 'coach-A', is_suspended: true },
    { id: 'stu-other-coach', role: 'student', coach_id: 'coach-B', is_suspended: false },
    { id: 'stu-no-coach', role: 'student', coach_id: null, is_suspended: false },
    { id: 'coach-A', role: 'coach', coach_id: 'coach-A', is_suspended: false },
  ];

  const eligible = filterSameCoachEligiblePeers(sampleRows, 'coach-A', 'stu-self');
  assert.deepEqual(
    eligible.map((r) => r.id),
    ['stu-peer-1', 'stu-peer-2']
  );

  // Caller with no coach sees 0 peers
  assert.deepEqual(filterSameCoachEligiblePeers(sampleRows, '', 'stu-no-coach'), []);
});

test('Bug Fix: Opponent completion transitions duel pending_opponent -> completed, updates lobby (0 pending, 1 history, 1G/0M), and transfers +50/-50 XP under strict RLS', async () => {
  const COACH_ID = '11111111-1111-4111-8111-111111111111';
  const MELIS_ID = '22222222-2222-4222-8222-222222222222';
  const AYSEGUL_ID = '33333333-3333-4333-8333-333333333333';

  const profilesDb = new Map<string, Record<string, any>>([
    [
      MELIS_ID,
      {
        id: MELIS_ID,
        full_name: 'Melis Duran',
        role: 'student',
        coach_id: COACH_ID,
        exam_type: 'YKS',
        avatar_url: null,
        xp: 2895,
        earned_xp_total: 4200,
        blocked_xp: 0,
        league: 'Gümüş Kaşif',
        is_suspended: false,
      },
    ],
    [
      AYSEGUL_ID,
      {
        id: AYSEGUL_ID,
        full_name: 'Ayşegül koçak',
        role: 'student',
        coach_id: COACH_ID,
        exam_type: 'YKS',
        avatar_url: null,
        xp: 1595,
        earned_xp_total: 2400,
        blocked_xp: 0,
        league: 'Gümüş Kaşif',
        is_suspended: false,
      },
    ],
  ]);

  const duelsDb = new Map<string, Record<string, any>>();
  const seenMethodsForOpponentDuelWrite: string[] = [];
  let forceSettlementFail = false;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const authHeader = String((init?.headers as Record<string, string> | undefined)?.Authorization || '');
    const callerId = authHeader.includes('token-melis')
      ? MELIS_ID
      : authHeader.includes('token-aysegul')
      ? AYSEGUL_ID
      : '';

    const jsonResp = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    // Mock Supabase PostgREST endpoints only; pass local Express test server calls through!
    if (!url.startsWith('https://mock-supabase.local/')) {
      return originalFetch(input, init);
    }

    if (url.includes('/rest/v1/kuzgun_arena_settings') || url.includes('/rest/v1/kuzgun_arena_questions')) {
      return jsonResp(200, []);
    }

    if (url.includes('/rest/v1/system_announcements')) {
      return jsonResp(200, []);
    }

    if (url.includes('/rest/v1/rpc/get_same_coach_duel_peers')) {
      const me = profilesDb.get(callerId);
      const peers = Array.from(profilesDb.values())
        .filter((p) => p.coach_id === me?.coach_id && p.id !== callerId && !p.is_suspended)
        .map((p) => ({
          id: p.id,
          display_name: p.full_name,
          exam_type: p.exam_type,
          avatar_url: p.avatar_url,
          level: 4,
          league: p.league,
          available: true,
        }));
      return jsonResp(200, peers);
    }

    if (url.includes('/rest/v1/profiles')) {
      const idMatch = url.match(/id=eq\.([^&]+)/);
      if (idMatch) {
        const targetId = decodeURIComponent(idMatch[1]);
        const row = profilesDb.get(targetId);
        // Simulate strict profiles_select_own_or_authorized RLS
        if (row && targetId === callerId) {
          return jsonResp(200, [row]);
        }
        return jsonResp(200, []);
      }
      return jsonResp(200, []);
    }

    if (url.includes('/rest/v1/rpc/complete_duel_and_settle_xp_atomic')) {
      // Simulate pre-migration DB where only resolve_duel_xp_atomic exists (tests PATCH fallback!)
      return jsonResp(404, { code: 'PGRST202', message: 'Could not find the function' });
    }

    if (url.includes('/rest/v1/rpc/resolve_duel_xp_atomic')) {
      const body = JSON.parse(String(init?.body || '{}'));
      const duel = duelsDb.get(body.p_duel_id);
      if (!duel || duel.status !== 'completed') {
        return jsonResp(200, { settled: false, delta: 0, reason: 'duel_not_completed_or_tie' });
      }
      if (forceSettlementFail) {
        return jsonResp(200, { settled: false, delta: 0, reason: 'simulated_settlement_failure' });
      }
      const winner = profilesDb.get(body.p_winner_id);
      const loser = profilesDb.get(body.p_loser_id);
      assert.ok(winner && loser);
      winner.xp = Math.max(0, winner.xp + body.p_stake_xp);
      loser.xp = Math.max(0, loser.xp - body.p_stake_xp);
      duel.xp_settled = true;
      duel.xp_delta_winner = body.p_stake_xp;
      duel.xp_delta_loser = -body.p_stake_xp;
      return jsonResp(200, { settled: true, stake_xp: body.p_stake_xp });
    }

    if (url.includes('/rest/v1/student_duels')) {
      if (method === 'GET') {
        const visible = Array.from(duelsDb.values()).filter(
          (d) => d.challenger_id === callerId || d.opponent_id === callerId
        );
        return jsonResp(200, visible);
      }
      if (method === 'POST') {
        const payload = JSON.parse(String(init?.body || '{}'));
        if (callerId === AYSEGUL_ID) {
          seenMethodsForOpponentDuelWrite.push('POST');
        }
        // Strict FOR INSERT RLS: ONLY challenger_id = auth.uid() may INSERT!
        if (payload.challenger_id !== callerId) {
          return jsonResp(403, {
            code: '42501',
            message: 'new row violates row-level security policy for table "student_duels"',
          });
        }
        duelsDb.set(payload.id, { ...payload });
        return jsonResp(201, [payload]);
      }
      if (method === 'PATCH') {
        const idMatch = url.match(/id=eq\.([^&]+)/);
        const duelId = idMatch ? decodeURIComponent(idMatch[1]) : '';
        const existing = duelsDb.get(duelId);
        if (callerId === AYSEGUL_ID) {
          seenMethodsForOpponentDuelWrite.push('PATCH');
        }
        // Strict FOR UPDATE RLS: challenger_id = auth.uid() OR opponent_id = auth.uid()
        if (!existing || (existing.challenger_id !== callerId && existing.opponent_id !== callerId)) {
          return jsonResp(200, []);
        }
        const patch = JSON.parse(String(init?.body || '{}'));
        const updated = { ...existing, ...patch };
        duelsDb.set(duelId, updated);
        return jsonResp(200, [updated]);
      }
    }

    return jsonResp(404, { error: `Unhandled mock URL: ${method} ${url}` });
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  registerKuzgunArenaRoutes(app, {
    verifySupabaseBearerUser: async (req) => {
      const auth = String(req.headers.authorization || '');
      if (auth === 'Bearer token-melis') {
        return { ok: true, userId: MELIS_ID, email: 'melis@test.local', confirmed: true, token: 'token-melis' };
      }
      if (auth === 'Bearer token-aysegul') {
        return { ok: true, userId: AYSEGUL_ID, email: 'aysegul@test.local', confirmed: true, token: 'token-aysegul' };
      }
      return { ok: false, error: 'Unauthorized' };
    },
    getSupabasePublicConfig: () => ({
      url: 'https://mock-supabase.local',
      anonKey: 'mock-anon-key',
    }),
    persistSystemAnnouncementJson: async () => true,
  });

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1) Student A (Melis) starts & completes a 14-question, 50 XP duel
    const startResp = await originalFetch(`${baseUrl}/api/duels/start-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-melis' },
      body: JSON.stringify({
        opponentId: AYSEGUL_ID,
        selectionMode: 'manual',
        subject: 'tarih',
        questionCount: 14,
        secondsPerQuestion: 20,
        stakeXp: 50,
      }),
    });
    const startJson = (await startResp.json()) as any;
    assert.equal(startResp.status, 200);
    assert.equal(startJson.ok, true);
    assert.equal(startJson.questions.length, 14);

    // Melis submits all wrong answers (score = 0)
    const melisCompleteResp = await originalFetch(`${baseUrl}/api/duels/complete-challenger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-melis' },
      body: JSON.stringify({
        draftId: startJson.draftId,
        answers: Array(14).fill(-1),
        totalTimeMs: 42000,
      }),
    });
    const melisCompleteJson = (await melisCompleteResp.json()) as any;
    assert.equal(melisCompleteResp.status, 200);
    assert.equal(melisCompleteJson.ok, true);
    const duelId: string = melisCompleteJson.duel.id;
    assert.equal(duelsDb.get(duelId)?.status, 'pending_opponent');

    // 2) Student B (Ayşegül) accepts the duel
    const acceptResp = await originalFetch(`${baseUrl}/api/duels/${duelId}/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-aysegul' },
    });
    const acceptJson = (await acceptResp.json()) as any;
    assert.equal(acceptResp.status, 200);
    assert.equal(acceptJson.ok, true);
    assert.equal(acceptJson.questions.length, 14);

    // Compute exact winning answers for Ayşegül from starter bank
    const winningAnswers = (acceptJson.questions as Array<{ id: string }>).map((q) => {
      const full = DEFAULT_KUZGUN_QUESTION_BANK.find((item) => item.id === q.id);
      return full ? full.correct_index : 0;
    });

    // 2a) First test failure path: if settlement returns settled=false, endpoint MUST fail (502) and roll back to pending_opponent!
    forceSettlementFail = true;
    const failedSubmitResp = await originalFetch(`${baseUrl}/api/duels/${duelId}/submit-opponent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-aysegul' },
      body: JSON.stringify({ answers: winningAnswers, totalTimeMs: 35000 }),
    });
    const failedSubmitJson = (await failedSubmitResp.json()) as any;
    assert.equal(failedSubmitResp.status, 502);
    assert.equal(failedSubmitJson.ok, false);
    assert.equal(duelsDb.get(duelId)?.status, 'pending_opponent');

    // 2b) Now retry cleanly: must succeed via PATCH (never POST!), complete duel, and settle +50 / -50 XP!
    forceSettlementFail = false;
    const submitResp = await originalFetch(`${baseUrl}/api/duels/${duelId}/submit-opponent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-aysegul' },
      body: JSON.stringify({ answers: winningAnswers, totalTimeMs: 35000 }),
    });
    const submitJson = (await submitResp.json()) as any;
    assert.equal(submitResp.status, 200);
    assert.equal(submitJson.ok, true);
    assert.equal(submitJson.duel.status, 'completed');
    assert.equal(submitJson.duel.winner_id, AYSEGUL_ID);
    assert.equal(submitJson.updatedSpendableXp, 1645);
    assert.ok(seenMethodsForOpponentDuelWrite.every((m) => m === 'PATCH'));

    // Verify DB row & profiles.xp balances directly
    assert.equal(duelsDb.get(duelId)?.status, 'completed');
    assert.equal(duelsDb.get(duelId)?.xp_settled, true);
    assert.equal(profilesDb.get(AYSEGUL_ID)?.xp, 1645);
    assert.equal(profilesDb.get(MELIS_ID)?.xp, 2845);

    // 3) Lobby refresh for Ayşegül: 0 pending invites, 1 past duel, 1 G · 0 M, 1645 XP
    const aysegulLobbyResp = await originalFetch(`${baseUrl}/api/duels/lobby`, {
      headers: { Authorization: 'Bearer token-aysegul' },
    });
    const aysegulLobby = (await aysegulLobbyResp.json()) as any;
    assert.equal(aysegulLobby.ok, true);
    assert.equal(aysegulLobby.incomingInvites.length, 0);
    assert.equal(aysegulLobby.history.length, 1);
    assert.equal(aysegulLobby.history[0].status, 'completed');
    assert.equal(aysegulLobby.me.wins, 1);
    assert.equal(aysegulLobby.me.losses, 0);
    assert.equal(aysegulLobby.me.spendable_xp, 1645);

    // 4) Lobby refresh for Melis: 0 outgoing pending, 1 past duel, 0 G · 1 M, 2845 XP
    const melisLobbyResp = await originalFetch(`${baseUrl}/api/duels/lobby`, {
      headers: { Authorization: 'Bearer token-melis' },
    });
    const melisLobby = (await melisLobbyResp.json()) as any;
    assert.equal(melisLobby.ok, true);
    assert.equal(melisLobby.outgoingPending.length, 0);
    assert.equal(melisLobby.history.length, 1);
    assert.equal(melisLobby.me.wins, 0);
    assert.equal(melisLobby.me.losses, 1);
    assert.equal(melisLobby.me.spendable_xp, 2845);
  } finally {
    globalThis.fetch = originalFetch;
    server.close();
  }
});

// ============================================================================
// PART 1, 2 & 3 NEW TESTS: SMART ROTATION, UNCAPPED CUSTOM STAKE, GEMINI AI GEN
// ============================================================================

function makeSyntheticQuestions(count: number, subject: KuzgunArenaQuestion['subject'] = 'tarih'): KuzgunArenaQuestion[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `q-fair-${idx + 1}`,
    source_type: 'MAHAFAZA_ORIGINAL',
    exam_track: 'YKS',
    subject,
    kazanim_tag: `Kazanım ${idx + 1}`,
    difficulty: 'Orta',
    question_text: `Örnek tarih sorusu numara ${idx + 1} hangisidir?`,
    options: ['Seçenek A', 'Seçenek B', 'Seçenek C', 'Seçenek D', 'Seçenek E'],
    correct_index: 0,
    short_explanation: `Soru ${idx + 1} açıklaması.`,
    active: true,
  }));
}

test('Smart Rotation Part 1A: Priority 1 selects unseen-by-both and strictly excludes asymmetric exposures (A-only & B-only)', () => {
  const pool = makeSyntheticQuestions(15, 'tarih');
  const nowMs = Date.parse('2026-12-15T12:00:00.000Z');
  const fiveDaysAgo = nowMs - 5 * 24 * 60 * 60 * 1000;

  // q-fair-1..4 seen by A only; q-fair-5..8 seen by B only; q-fair-9..15 unseen by BOTH (7 questions)
  const challengerExposures = new Map<string, number>([
    ['q-fair-1', fiveDaysAgo],
    ['q-fair-2', fiveDaysAgo],
    ['q-fair-3', fiveDaysAgo],
    ['q-fair-4', fiveDaysAgo],
  ]);
  const opponentExposures = new Map<string, number>([
    ['q-fair-5', fiveDaysAgo],
    ['q-fair-6', fiveDaysAgo],
    ['q-fair-7', fiveDaysAgo],
    ['q-fair-8', fiveDaysAgo],
  ]);

  const result = selectFairDuelQuestions({
    questions: pool,
    subject: 'tarih',
    questionCount: 7,
    preferredTrack: 'YKS',
    challengerExposures,
    opponentExposures,
    repetitionPolicy: 'ALLOW_REPEAT_AFTER_DAYS',
    repetitionCooldownDays: 30,
    nowMs,
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.questions.length, 7);
    assert.equal(result.stats.asymmetricExcludedCount, 8);
    assert.equal(result.stats.selectedFromPriority1, 7);
    assert.equal(result.stats.selectedFromPriority2, 0);
    const selectedIds = new Set(result.questions.map((q) => q.id));
    for (let i = 1; i <= 8; i++) {
      assert.equal(selectedIds.has(`q-fair-${i}`), false, `Asymmetric question q-fair-${i} must NEVER be selected`);
    }
    for (let i = 9; i <= 15; i++) {
      assert.equal(selectedIds.has(`q-fair-${i}`), true);
    }
  }
});

test('Smart Rotation Part 1B: Priority 2 cooldown fallback (seen-by-both only), STRICT_NO_REPEAT, and Priority 3 exact Turkish error', () => {
  const pool = makeSyntheticQuestions(12, 'tarih');
  const nowMs = Date.parse('2026-12-15T12:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;
  const oldEnough = nowMs - 45 * dayMs; // > 30 days
  const tooRecent = nowMs - 10 * dayMs; // < 30 days

  // q-fair-1..4: unseen by both (4 questions)
  // q-fair-5..7: seen by BOTH 45 days ago (3 questions — eligible for Priority 2!)
  // q-fair-8..9: seen by BOTH, but one player saw it only 10 days ago (still cooling down!)
  // q-fair-10..12: asymmetric (A only or B only — strictly excluded even if > 45 days old!)
  const challengerExposures = new Map<string, number>([
    ['q-fair-5', oldEnough],
    ['q-fair-6', oldEnough],
    ['q-fair-7', oldEnough],
    ['q-fair-8', oldEnough],
    ['q-fair-9', tooRecent],
    ['q-fair-10', oldEnough],
    ['q-fair-11', oldEnough],
  ]);
  const opponentExposures = new Map<string, number>([
    ['q-fair-5', oldEnough],
    ['q-fair-6', oldEnough],
    ['q-fair-7', oldEnough],
    ['q-fair-8', tooRecent],
    ['q-fair-9', oldEnough],
    ['q-fair-12', oldEnough],
  ]);

  // ALLOW_REPEAT_AFTER_DAYS (30 days): 4 Priority 1 + 3 Priority 2 = 7 fair questions!
  const allowedRes = selectFairDuelQuestions({
    questions: pool,
    subject: 'tarih',
    questionCount: 7,
    preferredTrack: 'YKS',
    challengerExposures,
    opponentExposures,
    repetitionPolicy: 'ALLOW_REPEAT_AFTER_DAYS',
    repetitionCooldownDays: 30,
    nowMs,
  });
  assert.equal(allowedRes.ok, true);
  if (allowedRes.ok) {
    assert.equal(allowedRes.questions.length, 7);
    assert.equal(allowedRes.stats.selectedFromPriority1, 4);
    assert.equal(allowedRes.stats.selectedFromPriority2, 3);
    assert.equal(allowedRes.stats.asymmetricExcludedCount, 3);
    const ids = new Set(allowedRes.questions.map((q) => q.id));
    assert.equal(ids.has('q-fair-8'), false);
    assert.equal(ids.has('q-fair-9'), false);
    assert.equal(ids.has('q-fair-10'), false);
    assert.equal(ids.has('q-fair-12'), false);
  }

  // STRICT_NO_REPEAT: only 4 unseen-by-both < 7 -> MUST block with exact Turkish message
  const strictRes = selectFairDuelQuestions({
    questions: pool,
    subject: 'tarih',
    questionCount: 7,
    preferredTrack: 'YKS',
    challengerExposures,
    opponentExposures,
    repetitionPolicy: 'STRICT_NO_REPEAT',
    repetitionCooldownDays: 30,
    nowMs,
  });
  assert.equal(strictRes.ok, false);
  if (!strictRes.ok) {
    assert.equal(strictRes.code, 'INSUFFICIENT_FAIR_POOL');
    assert.equal(strictRes.error, INSUFFICIENT_FAIR_POOL_MESSAGE);
  }

  // Requesting 14 questions when only 7 fair questions exist -> MUST block with exact Turkish message
  const insufficientRes = selectFairDuelQuestions({
    questions: pool,
    subject: 'tarih',
    questionCount: 14,
    preferredTrack: 'YKS',
    challengerExposures,
    opponentExposures,
    repetitionPolicy: 'ALLOW_REPEAT_AFTER_DAYS',
    repetitionCooldownDays: 30,
    nowMs,
  });
  assert.equal(insufficientRes.ok, false);
  if (!insufficientRes.ok) {
    assert.equal(insufficientRes.code, 'INSUFFICIENT_FAIR_POOL');
    assert.equal(insufficientRes.error, INSUFFICIENT_FAIR_POOL_MESSAGE);
  }
});

test('Custom Stake Part 2: Uncapped custom XP stakes (250 XP, 1000 XP) allowed within balance; rejects > balance, negative, non-integer, and low opponent balance', async () => {
  // Pure unit checks
  assert.deepEqual(
    validateCustomStakeXp({
      rawStakeXp: 250,
      challengerBalance: 2895,
      allowCustomStake: true,
      maxStakeXp: null,
      allowedStakeOptions: [0, 25, 50, 100, 250],
    }),
    { ok: true, stakeXp: 250 }
  );

  assert.deepEqual(
    validateCustomStakeXp({
      rawStakeXp: 1000,
      challengerBalance: 2895,
      allowCustomStake: true,
      maxStakeXp: null,
      allowedStakeOptions: [0, 25, 50, 100, 250],
    }),
    { ok: true, stakeXp: 1000 }
  );

  const overBalance = validateCustomStakeXp({
    rawStakeXp: 3000,
    challengerBalance: 2895,
    allowCustomStake: true,
    maxStakeXp: null,
    allowedStakeOptions: [0, 25, 50, 100, 250],
  });
  assert.equal(overBalance.ok, false);

  const negativeStake = validateCustomStakeXp({
    rawStakeXp: -10,
    challengerBalance: 2895,
    allowCustomStake: true,
    maxStakeXp: null,
    allowedStakeOptions: [0, 25, 50, 100, 250],
  });
  assert.equal(negativeStake.ok, false);

  const floatStake = validateCustomStakeXp({
    rawStakeXp: 42.5,
    challengerBalance: 2895,
    allowCustomStake: true,
    maxStakeXp: null,
    allowedStakeOptions: [0, 25, 50, 100, 250],
  });
  assert.equal(floatStake.ok, false);

  // Route-level integration test: 1000 XP custom stake succeeds for Challenger (2895 XP),
  // but is rejected on Accept for Opponent with only 400 XP!
  const COACH_ID = '11111111-1111-4111-8111-111111111111';
  const STU_A = '44444444-4444-4444-8444-444444444444';
  const STU_B = '55555555-5555-4555-8555-555555555555';
  const duelsDb = new Map<string, Record<string, any>>();

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith('https://mock-supabase.local/')) return originalFetch(input, init);
    const method = (init?.method || 'GET').toUpperCase();
    const authHeader = String((init?.headers as Record<string, string> | undefined)?.Authorization || '');
    const callerId = authHeader.includes('tok-a') ? STU_A : authHeader.includes('tok-b') ? STU_B : '';
    const jsonResp = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

    if (
      url.includes('/rest/v1/kuzgun_arena_settings') ||
      url.includes('/rest/v1/kuzgun_arena_questions') ||
      url.includes('/rest/v1/system_announcements') ||
      url.includes('/rest/v1/rpc/get_duel_pair_exposure_summary') ||
      url.includes('/rest/v1/rpc/record_question_exposures_for_duel')
    ) {
      return jsonResp(200, []);
    }
    if (url.includes('/rest/v1/rpc/get_same_coach_duel_peers')) {
      return jsonResp(200, [
        {
          id: callerId === STU_A ? STU_B : STU_A,
          display_name: callerId === STU_A ? 'Öğrenci B' : 'Öğrenci A',
          exam_type: 'YKS',
          avatar_url: null,
          level: 4,
          league: 'Gümüş',
          available: true,
        },
      ]);
    }
    if (url.includes('/rest/v1/profiles')) {
      if (callerId === STU_A) {
        return jsonResp(200, [{ id: STU_A, full_name: 'Öğrenci A', role: 'student', coach_id: COACH_ID, exam_type: 'YKS', xp: 2895, earned_xp_total: 4000, is_suspended: false }]);
      }
      if (callerId === STU_B) {
        return jsonResp(200, [{ id: STU_B, full_name: 'Öğrenci B', role: 'student', coach_id: COACH_ID, exam_type: 'YKS', xp: 400, earned_xp_total: 1000, is_suspended: false }]);
      }
      return jsonResp(200, []);
    }
    if (url.includes('/rest/v1/student_duels')) {
      if (method === 'GET') return jsonResp(200, Array.from(duelsDb.values()));
      if (method === 'POST') {
        const payload = JSON.parse(String(init?.body || '{}'));
        duelsDb.set(payload.id, payload);
        return jsonResp(201, [payload]);
      }
    }
    return jsonResp(200, []);
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  registerKuzgunArenaRoutes(app, {
    verifySupabaseBearerUser: async (req) => {
      const auth = String(req.headers.authorization || '');
      if (auth === 'Bearer tok-a') return { ok: true, userId: STU_A, email: 'a@test.local', confirmed: true, token: 'tok-a' };
      if (auth === 'Bearer tok-b') return { ok: true, userId: STU_B, email: 'b@test.local', confirmed: true, token: 'tok-b' };
      return { ok: false, error: 'Unauthorized' };
    },
    getSupabasePublicConfig: () => ({ url: 'https://mock-supabase.local', anonKey: 'anon' }),
    persistSystemAnnouncementJson: async () => true,
  });

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1000 XP custom stake allowed when challenger has 2895 XP
    const startOk = await originalFetch(`${baseUrl}/api/duels/start-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-a' },
      body: JSON.stringify({
        opponentId: STU_B,
        selectionMode: 'manual',
        subject: 'tarih',
        questionCount: 7,
        secondsPerQuestion: 20,
        stakeXp: 1000,
      }),
    });
    const startJson = (await startOk.json()) as any;
    assert.equal(startOk.status, 200);
    assert.equal(startJson.ok, true);
    assert.equal(startJson.stakeXp, 1000);

    // Challenger completes duel so invite exists
    const completeResp = await originalFetch(`${baseUrl}/api/duels/complete-challenger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-a' },
      body: JSON.stringify({
        draftId: startJson.draftId,
        answers: Array(7).fill(0),
        totalTimeMs: 25000,
      }),
    });
    const completeJson = (await completeResp.json()) as any;
    assert.equal(completeResp.status, 200);

    // Opponent with only 400 XP tries to accept 1000 XP duel -> rejected with 400 (no negative balance)
    const acceptBlocked = await originalFetch(`${baseUrl}/api/duels/${completeJson.duel.id}/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-b' },
    });
    const acceptJson = (await acceptBlocked.json()) as any;
    assert.equal(acceptBlocked.status, 400);
    assert.equal(acceptJson.ok, false);
  } finally {
    globalThis.fetch = originalFetch;
    server.close();
  }
});

test('AI Question Generator Part 3: Enforces Super Admin 403, rejects malformed JSON, validates 4/5 options, flags duplicates, forces MAHAFAZA_ORIGINAL, and never auto-inserts', async () => {
  // Direct validator check: malformed JSON rejected
  const malformed = validateAndCheckAiGeneratedQuestions(
    '{not valid json!!!',
    { examTrack: 'YKS', subject: 'tarih', difficulty: 'Orta' },
    DEFAULT_KUZGUN_QUESTION_BANK
  );
  assert.equal(malformed.ok, false);

  // Direct validator check: LGS requires exactly 4 options; YKS requires 5; duplicate flagged; source forced to MAHAFAZA_ORIGINAL
  const existingSample = DEFAULT_KUZGUN_QUESTION_BANK.find((q) => q.subject === 'tarih')!;
  const validated = validateAndCheckAiGeneratedQuestions(
    JSON.stringify([
      {
        // Exact duplicate of existing bank question
        question_text: existingSample.question_text,
        options: ['Şık 1', 'Şık 2', 'Şık 3', 'Şık 4', 'Şık 5'],
        correct_index: 1,
        kazanim_tag: 'MEB Tarih 12',
        short_explanation: 'Mevcut sorunun birebir kopyasıdır.',
        source_type: 'OFFICIAL_MEB', // Attempted tamper — MUST be forced to MAHAFAZA_ORIGINAL!
      },
      {
        // Valid fresh 5-option YKS question
        question_text: 'Anadolu Selçuklu Devleti döneminde kervansarayların inşa edilmesinin temel ekonomik amacı nedir?',
        options: [
          'Ticaret yollarının güvenliğini ve canlılığını artırmak',
          'Yalnızca askerî kışla ihtiyacını karşılamak',
          'Deniz ticaret filosunu genişletmek',
          'Tarım vergilerini tamamen kaldırmak',
          'Madencilik faaliyetlerini durdurmak',
        ],
        correct_index: 0,
        kazanim_tag: 'MEB Tarih 10 · Türkiye Tarihi',
        short_explanation: 'Kervansaraylar tüccarların güvenli konaklamasını sağlayarak ticareti canlandırmıştır.',
        source_type: 'OFFICIAL_OSYM',
      },
      {
        // Invalid: YKS with only 4 options -> must be rejected
        question_text: 'Dört seçenekli geçersiz YKS tarih deneme sorusu hangisidir?',
        options: ['Bir', 'İki', 'Üç', 'Dört'],
        correct_index: 0,
        kazanim_tag: 'MEB Tarih',
        short_explanation: 'Eksik seçenekli soru.',
      },
    ]),
    { examTrack: 'YKS', subject: 'tarih', difficulty: 'Orta' },
    DEFAULT_KUZGUN_QUESTION_BANK
  );
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.equal(validated.candidates.length, 2);
    assert.equal(validated.rejectedCount, 1);
    assert.equal(validated.candidates[0].isDuplicate, true);
    assert.equal(validated.candidates[0].source_type, 'MAHAFAZA_ORIGINAL');
    assert.equal(validated.candidates[1].isDuplicate, false);
    assert.equal(validated.candidates[1].source_type, 'MAHAFAZA_ORIGINAL');
  }

  // Express route test: 403 for non-admin, 422 for malformed JSON, preview-only (no auto-insert), and approval forces MAHAFAZA_ORIGINAL
  let mockAiRaw = '';
  const app = express();
  app.use(express.json());
  registerKuzgunArenaRoutes(app, {
    verifySupabaseBearerUser: async (req) => {
      const auth = String(req.headers.authorization || '');
      if (auth === 'Bearer admin-tok') {
        return { ok: true, userId: 'admin-1', email: 'mahfaza.co@gmail.com', confirmed: true, token: 'admin-tok' };
      }
      if (auth === 'Bearer student-tok') {
        return { ok: true, userId: 'stu-1', email: 'student@test.local', confirmed: true, token: 'student-tok' };
      }
      return { ok: false, error: 'Unauthorized' };
    },
    getSupabasePublicConfig: () => ({ url: '', anonKey: '' }),
    persistSystemAnnouncementJson: async () => true,
    generateAiQuestionsRaw: async () => mockAiRaw,
  });

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1) Non-admin MUST receive 403
    const forbidden = await fetch(`${baseUrl}/api/admin/kuzgun/generate-questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer student-tok' },
      body: JSON.stringify({ examTrack: 'LGS', subject: 'matematik', difficulty: 'Kolay', count: 10 }),
    });
    assert.equal(forbidden.status, 403);

    // 2) Malformed JSON from Gemini MUST return 422
    mockAiRaw = 'NOT_JSON_AT_ALL';
    const badJsonResp = await fetch(`${baseUrl}/api/admin/kuzgun/generate-questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-tok' },
      body: JSON.stringify({ examTrack: 'LGS', subject: 'matematik', difficulty: 'Kolay', count: 10 }),
    });
    assert.equal(badJsonResp.status, 422);

    // 3) Valid LGS 4-option generation returns preview ONLY (bank count unchanged!)
    const beforeBank = (await (
      await fetch(`${baseUrl}/api/admin/kuzgun-arena`, {
        headers: { Authorization: 'Bearer admin-tok' },
      })
    ).json()) as any;
    const beforeCount = beforeBank.questions.length;

    mockAiRaw = JSON.stringify([
      {
        question_text: 'Bir kenar uzunluğu 6 cm olan karenin alanı kaç santimetrekaredir?',
        options: ['12', '24', '36', '48'],
        correct_index: 2,
        kazanim_tag: 'MEB Mat 8 · Kareköklü İfadeler',
        short_explanation: 'Karenin alanı 6 × 6 = 36 santimetrekaredir.',
        source_type: 'OFFICIAL_MEB',
      },
    ]);

    const genResp = await fetch(`${baseUrl}/api/admin/kuzgun/generate-questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-tok' },
      body: JSON.stringify({ examTrack: 'LGS', subject: 'matematik', difficulty: 'Kolay', count: 10 }),
    });
    const genJson = (await genResp.json()) as any;
    assert.equal(genResp.status, 200);
    assert.equal(genJson.ok, true);
    assert.equal(genJson.candidates.length, 1);
    assert.equal(genJson.candidates[0].source_type, 'MAHAFAZA_ORIGINAL');

    // Verify NOT auto-inserted into live bank
    const midBank = (await (
      await fetch(`${baseUrl}/api/admin/kuzgun-arena`, {
        headers: { Authorization: 'Bearer admin-tok' },
      })
    ).json()) as any;
    assert.equal(midBank.questions.length, beforeCount);

    // 4) Explicitly approve via bulk endpoint with enforceOriginalSource: true (even if client tries to tamper source_type)
    const approveResp = await fetch(`${baseUrl}/api/admin/kuzgun-arena/questions/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-tok' },
      body: JSON.stringify({
        enforceOriginalSource: true,
        approvedCandidates: [
          {
            ...genJson.candidates[0],
            source_type: 'OFFICIAL_MEB', // Tamper attempt MUST be overridden to MAHAFAZA_ORIGINAL
          },
        ],
      }),
    });
    const approveJson = (await approveResp.json()) as any;
    assert.equal(approveResp.status, 200);
    assert.equal(approveJson.ok, true);
    assert.equal(approveJson.importedCount, 1);
    assert.equal(approveJson.questions[0].source_type, 'MAHAFAZA_ORIGINAL');
    assert.equal(approveJson.questions[0].active, true);
  } finally {
    server.close();
  }
});

