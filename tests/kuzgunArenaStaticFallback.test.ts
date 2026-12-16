import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completeChallengerDuelWithFallback,
  fetchKuzgunLobbyWithFallback,
  isExpressApiUnavailableResponse,
  rejectKuzgunDuelWithFallback,
  startKuzgunDuelSessionWithFallback,
  submitOpponentDuelWithFallback,
} from '../src/services/kuzgunArenaClientService';
import { DEFAULT_KUZGUN_QUESTION_BANK } from '../src/config/kuzgunArenaQuestionBank';
import type { KuzgunDuelRecord } from '../src/config/kuzgunArenaConfig';

function makeHtmlResponse(status = 200): Response {
  return new Response('<!doctype html><html><body>Mahfaza SPA</body></html>', {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}

function make404Response(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: { 'content-type': 'text/plain' },
  });
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

test('isExpressApiUnavailableResponse detects Netlify 200 text/html, 404, and 405 while allowing JSON', () => {
  assert.equal(isExpressApiUnavailableResponse(makeHtmlResponse(200)), true);
  assert.equal(isExpressApiUnavailableResponse(make404Response()), true);
  assert.equal(
    isExpressApiUnavailableResponse(
      new Response('', { status: 405, headers: { 'content-type': 'application/json' } })
    ),
    true
  );
  assert.equal(isExpressApiUnavailableResponse(makeJsonResponse({ ok: true }, 200)), false);
  assert.equal(isExpressApiUnavailableResponse(makeJsonResponse({ ok: false }, 401)), false);
});

test('fetchKuzgunLobbyWithFallback loads peers and duels via Supabase RPC when /api/duels/lobby returns Netlify HTML', async () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const coachId = '99999999-9999-4999-8999-999999999999';
  const peerId = '22222222-2222-4222-8222-222222222222';
  const futureIso = new Date(Date.now() + 12 * 3600_000).toISOString();

  const mockDuels: KuzgunDuelRecord[] = [
    {
      id: 'duel-incoming-1',
      coach_id: coachId,
      challenger_id: peerId,
      challenger_name: 'Ayşegül Koçak',
      opponent_id: userId,
      opponent_name: 'Melis Duran',
      subject: 'tarih',
      selection_mode: 'manual',
      question_count: 7,
      seconds_per_question: 20,
      stake_xp: 50,
      question_ids: DEFAULT_KUZGUN_QUESTION_BANK.filter((q) => q.subject === 'tarih')
        .slice(0, 7)
        .map((q) => q.id),
      status: 'pending_opponent',
      challenger_score: 5,
      challenger_time_ms: 42000,
      challenger_answers: [1, 1, 2, 0, 1, 2, 0],
      opponent_score: null,
      opponent_time_ms: null,
      opponent_answers: [],
      winner_id: null,
      is_tie: false,
      xp_settled: false,
      xp_delta_winner: 0,
      xp_delta_loser: 0,
      expires_at: futureIso,
      created_at: new Date().toISOString(),
      completed_at: null,
      cancelled_by: null,
    },
  ];

  const rpcCalls: string[] = [];
  const fakeSupabase = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: userId } } } }),
      getUser: async () => ({ data: { user: { id: userId } } }),
    },
    rpc: async (name: string) => {
      rpcCalls.push(name);
      if (name === 'get_same_coach_duel_peers') {
        return {
          data: [
            {
              id: peerId,
              display_name: 'Ayşegül Koçak',
              exam_type: 'YKS',
              avatar_url: null,
              level: 4,
              league: 'Gümüş Kaşif',
              available: true,
            },
          ],
          error: null,
        };
      }
      return { data: [], error: null };
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'profiles') {
              return {
                data: {
                  id: userId,
                  full_name: 'Melis Duran',
                  coach_id: coachId,
                  xp: 2895,
                  exam_type: 'YKS',
                },
                error: null,
              };
            }
            if (table === 'kuzgun_arena_settings') {
              return { data: { id: 1, enabled: true, max_stake_xp: null }, error: null };
            }
            return { data: null, error: null };
          },
        }),
        or: () => ({
          order: () => ({
            limit: async () => ({ data: mockDuels, error: null }),
          }),
        }),
      }),
    }),
  };

  const res = await fetchKuzgunLobbyWithFallback(
    { token: 'fake-jwt' },
    {
      fetchFn: (async () => makeHtmlResponse(200)) as unknown as typeof fetch,
      supabaseClient: fakeSupabase as never,
    }
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.source, 'supabase_fallback');
  assert.deepEqual(rpcCalls, ['get_same_coach_duel_peers']);
  assert.equal(res.data.peersStatus, 'ok');
  assert.equal(res.data.peers.length, 1);
  assert.equal(res.data.peers[0].displayName, 'Ayşegül Koçak');
  assert.equal(res.data.me.spendable_xp, 2895);
  assert.equal(res.data.incomingInvites.length, 1);
  assert.equal(res.data.pendingInviteCount, 1);
});

test('fetchKuzgunLobbyWithFallback reports peersStatus error ONLY when both Express 404 and Supabase RPC fail', async () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const coachId = '99999999-9999-4999-8999-999999999999';

  const fakeSupabase = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: userId } } } }),
    },
    rpc: async () => ({
      data: null,
      error: { code: '42501', message: 'permission denied for function get_same_coach_duel_peers' },
    }),
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === 'profiles'
              ? { data: { id: userId, full_name: 'Melis', coach_id: coachId, xp: 1000 }, error: null }
              : { data: null, error: null },
        }),
        or: () => ({
          order: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        }),
      }),
    }),
  };

  const res = await fetchKuzgunLobbyWithFallback(
    { token: 'fake-jwt' },
    {
      fetchFn: (async () => make404Response()) as unknown as typeof fetch,
      supabaseClient: fakeSupabase as never,
    }
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.peersStatus, 'error');
  assert.ok(res.data.peersError);
});

test('static fallback supports duel creation, opponent atomic settlement RPC, and zero-XP rejection', async () => {
  const challengerId = '11111111-1111-4111-8111-111111111111';
  const opponentId = '22222222-2222-4222-8222-222222222222';
  const coachId = '99999999-9999-4999-8999-999999999999';

  const storedDuels = new Map<string, KuzgunDuelRecord>();
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let activeAuthUserId = challengerId;

  const fakeSupabase = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: activeAuthUserId } } } }),
    },
    rpc: async (name: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ name, args });
      if (name === 'get_duel_pair_exposure_summary') {
        return { data: [], error: null };
      }
      if (name === 'record_question_exposures_for_duel') {
        return { data: { ok: true, recorded: 7 }, error: null };
      }
      if (name === 'complete_duel_and_settle_xp_atomic') {
        const d = storedDuels.get(String(args.p_duel_id));
        assert.ok(d);
        d.status = 'completed';
        d.xp_settled = true;
        return {
          data: {
            ok: true,
            settled: true,
            completed_at: new Date().toISOString(),
            winner_new_xp: 2945,
            loser_new_xp: 950,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
    from: (table: string) => ({
      insert: (row: KuzgunDuelRecord) => ({
        select: () => ({
          single: async () => {
            if (table === 'student_duels') {
              storedDuels.set(row.id, { ...row });
              return { data: row, error: null };
            }
            return { data: null, error: null };
          },
        }),
      }),
      select: () => ({
        eq: (_col: string, val: string) => ({
          maybeSingle: async () => {
            if (table === 'student_duels') {
              return { data: storedDuels.get(val) || null, error: null };
            }
            return { data: { xp: 2945 }, error: null };
          },
        }),
      }),
      update: (patch: Partial<KuzgunDuelRecord>) => ({
        eq: (_col1: string, idVal: string) => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => {
                  const existing = storedDuels.get(idVal);
                  if (!existing) return { data: null, error: { message: 'not found' } };
                  const updated = { ...existing, ...patch };
                  storedDuels.set(idVal, updated);
                  return { data: updated, error: null };
                },
              }),
            }),
          }),
        }),
      }),
    }),
  };

  const staticFetch = (async () => make404Response()) as unknown as typeof fetch;

  // 1) Start session via Supabase fallback
  const startRes = await startKuzgunDuelSessionWithFallback(
    {
      token: 'jwt',
      opponentId,
      selectionMode: 'manual',
      subject: 'tarih',
      questionCount: 7,
      secondsPerQuestion: 20,
      stakeXp: 50,
      lobby: {
        ok: true,
        settings: {
          enabled: true,
          allowManualSelection: true,
          allowWheelSelection: true,
          allowedQuestionCounts: [7, 14, 21],
          allowedSecondsPerQuestion: [20, 40],
          allowedStakeOptions: [0, 25, 50],
          allowCustomStake: true,
          maxStakeXp: null,
          repetitionPolicy: 'ALLOW_REPEAT_AFTER_DAYS',
          repetitionCooldownDays: 30,
          dailyStakedDuelLimit: 3,
          dailySameOpponentStakedLimit: 1,
          inviteExpiryHours: 24,
          activeSubjects: ['tarih'],
        },
        me: {
          id: challengerId,
          coach_id: coachId,
          full_name: 'Melis Duran',
          xp: 1000,
          spendable_xp: 1000,
          is_restricted: false,
          wins: 0,
          losses: 0,
          ties: 0,
          today_staked_used: 0,
        },
        peers: [
          {
            id: opponentId,
            displayName: 'Ayşegül Koçak',
            full_name: 'Ayşegül Koçak',
            exam_type: 'YKS',
            level: 3,
            league: 'Gümüş',
            league_name: 'Gümüş',
            wins: 0,
            losses: 0,
            ties: 0,
            available: true,
            is_restricted: false,
          },
        ],
        incomingInvites: [],
        outgoingPending: [],
        history: [],
        pendingInviteCount: 0,
        subjectQuestionCounts: { tarih: 22 },
      },
    },
    { fetchFn: staticFetch, supabaseClient: fakeSupabase as never }
  );

  assert.equal(startRes.ok, true);
  assert.ok(startRes.draftId?.startsWith('fallback-draft-'));
  assert.equal(startRes.questions?.length, 7);

  // 2) Complete challenger turn -> inserts into student_duels + records exposure RPC
  const completeRes = await completeChallengerDuelWithFallback(
    {
      token: 'jwt',
      draftId: startRes.draftId!,
      answers: [0, 0, 0, 0, 0, 0, 0],
      totalTimeMs: 35000,
    },
    { fetchFn: staticFetch, supabaseClient: fakeSupabase as never }
  );
  assert.equal(completeRes.ok, true);
  assert.ok(completeRes.duel);
  const duelId = completeRes.duel!.id;

  // 3) Switch to Opponent and complete duel -> calls complete_duel_and_settle_xp_atomic + exposure RPC
  activeAuthUserId = opponentId;
  const correctAnswers = completeRes.duel!.question_ids.map(
    (qId) => DEFAULT_KUZGUN_QUESTION_BANK.find((q) => q.id === qId)!.correct_index
  );
  const submitRes = await submitOpponentDuelWithFallback(
    {
      token: 'jwt',
      duelId,
      answers: correctAnswers,
      totalTimeMs: 28000,
    },
    { fetchFn: staticFetch, supabaseClient: fakeSupabase as never }
  );
  assert.equal(submitRes.ok, true);
  assert.equal(submitRes.duel?.status, 'completed');
  assert.equal(submitRes.duel?.winner_id, opponentId);
  assert.equal(submitRes.updatedSpendableXp, 2945);
  assert.ok(rpcCalls.some((c) => c.name === 'complete_duel_and_settle_xp_atomic'));
  assert.equal(
    rpcCalls.filter((c) => c.name === 'record_question_exposures_for_duel').length,
    2
  );

  // 4) Verify reject PATCH with 0 XP change on a second pending duel
  const secondDuel: KuzgunDuelRecord = {
    ...completeRes.duel!,
    id: 'duel-reject-test',
    status: 'pending_opponent',
    xp_settled: false,
  };
  storedDuels.set(secondDuel.id, secondDuel);
  const rejectRes = await rejectKuzgunDuelWithFallback(
    { token: 'jwt', duelId: secondDuel.id },
    { fetchFn: staticFetch, supabaseClient: fakeSupabase as never }
  );
  assert.equal(rejectRes.ok, true);
  assert.equal(rejectRes.duel?.status, 'rejected');
  assert.equal(rejectRes.duel?.xp_delta_winner, 0);
  assert.equal(rejectRes.duel?.xp_delta_loser, 0);
});
