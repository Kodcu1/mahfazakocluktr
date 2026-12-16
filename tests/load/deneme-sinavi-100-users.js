/**
 * Mahfaza.co Deneme Sınavı — 100 Concurrent Students k6 Load Test
 *
 * Usage (against staging Supabase project):
 *   k6 run \
 *     -e SUPABASE_URL=https://YOUR_STAGING_PROJECT.supabase.co \
 *     -e SUPABASE_ANON_KEY=YOUR_STAGING_ANON_KEY \
 *     -e EXAM_ID=YOUR_EXAM_UUID \
 *     -e SESSION_ID=YOUR_SESSION_UUID \
 *     tests/load/deneme-sinavi-100-users.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    concurrent_students_100: {
      executor: 'per-vu-iterations',
      vus: 100,
      iterations: 1,
      maxDuration: '5m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<2500'],
  },
};

const SUPABASE_URL = __ENV.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || '';
const EXAM_ID = __ENV.EXAM_ID || '';
const SESSION_ID = __ENV.SESSION_ID || '';

const TRACKS = ['LGS', 'YKS_TYT', 'KPSS'];

function rpcCall(fnName, body) {
  return http.post(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, JSON.stringify(body), {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
  });
}

export default function () {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !EXAM_ID || !SESSION_ID) {
    throw new Error(
      'Missing required env vars: SUPABASE_URL, SUPABASE_ANON_KEY, EXAM_ID, SESSION_ID'
    );
  }

  const vu = __VU;
  const track = TRACKS[vu % TRACKS.length];
  const phone = `555${String(1000000 + vu).slice(-7)}`;

  // 1. Atomic seat reservation (100 concurrent calls testing FOR UPDATE lock)
  const regRes = rpcCall('reserve_exam_session_seat', {
    p_exam_id: EXAM_ID,
    p_session_id: SESSION_ID,
    p_full_name: `LoadTest Aday ${vu}`,
    p_phone: phone,
    p_parent_phone: '',
    p_exam_track: track,
    p_grade_level: track === 'LGS' ? '8. Sınıf' : track === 'KPSS' ? 'Lisans' : '12. Sınıf',
    p_school_name: 'Mahfaza Test Lisesi',
    p_city: 'İstanbul',
    p_delivery_mode: 'ONLINE',
  });

  const regJson = regRes.json();
  const registeredOk = check(regRes, {
    'registration HTTP 200': (r) => r.status === 200,
    'registration ok or atomic full': () =>
      Boolean(regJson && (regJson.ok === true || String(regJson.error || '').includes('kontenjan'))),
  });
  if (!registeredOk || !regJson?.ok || !regJson?.ticket) {
    return;
  }

  const { exam_code: examCode, access_pin: accessPin } = regJson.ticket;
  sleep(Math.random() * 2);

  // 2. Start timed online exam attempt
  const startRes = rpcCall('start_scholarship_exam_attempt', {
    p_identifier: examCode,
    p_access_pin: accessPin,
  });
  const startJson = startRes.json();
  const startedOk = check(startRes, {
    'start exam HTTP 200': (r) => r.status === 200,
    'start exam ok with questions & zero answer keys': () =>
      Boolean(
        startJson?.ok &&
          Array.isArray(startJson.questions) &&
          startJson.questions.every((q) => q.correct_option === undefined)
      ),
  });
  if (!startedOk) return;

  const questions = startJson.questions;
  const optionsPool = track === 'LGS' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

  // 3. Simulate batched progress saves (every 5 answers)
  const allAnswers = questions.map((q, idx) => ({
    question_id: q.id,
    selected_option: optionsPool[(idx + vu) % optionsPool.length],
    is_flagged: idx % 9 === 0,
  }));

  for (let offset = 0; offset < allAnswers.length; offset += 5) {
    const chunk = allAnswers.slice(offset, offset + 5);
    const saveRes = rpcCall('save_scholarship_exam_progress', {
      p_exam_code: examCode,
      p_access_pin: accessPin,
      p_answers: chunk,
      p_tab_switch_count: 0,
    });
    check(saveRes, {
      'batched save HTTP 200': (r) => r.status === 200,
      'batched save ok': () => Boolean(saveRes.json()?.ok),
    });
    sleep(0.4 + Math.random() * 0.6);
  }

  // 4. Final authoritative submission & scoring
  const submitRes = rpcCall('submit_scholarship_exam_attempt', {
    p_exam_code: examCode,
    p_access_pin: accessPin,
    p_answers: allAnswers,
    p_tab_switch_count: 0,
  });
  const submitJson = submitRes.json();
  check(submitRes, {
    'submit HTTP 200': (r) => r.status === 200,
    'submit scored with total_net': () =>
      Boolean(submitJson?.ok && submitJson?.result && typeof submitJson.result.total_net === 'number'),
  });
}
