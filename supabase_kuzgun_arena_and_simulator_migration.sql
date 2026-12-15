-- ============================================================================
-- MAHFAZA.CO — UNIFIED MASTER PRO MIGRATION (IDEMPOTENT / NON-DESTRUCTIVE)
-- Covers:
--   1. public.kuzgun_arena_settings  (Global rules, anti-farming caps, subjects)
--   2. public.kuzgun_arena_questions (MEB / MEBİ / OGM / ÖSYM / Original bank)
--   3. public.student_duels          (Same-coach 1v1 asynchronous duels)
--   4. public.resolve_duel_xp_atomic (Atomic, idempotent XP settlement RPC)
--
-- SAFETY:
--   - Zero DROP TABLE / zero destructive statements.
--   - Safe to run multiple times on existing Mahfaza Supabase projects.
--   - Strict RLS enforces same-coach peer isolation & Super Admin exclusivity.
-- ============================================================================

-- 1) GLOBAL SETTINGS TABLE (Singleton Row id = 1)
CREATE TABLE IF NOT EXISTS public.kuzgun_arena_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  allow_manual_selection BOOLEAN NOT NULL DEFAULT TRUE,
  allow_wheel_selection BOOLEAN NOT NULL DEFAULT TRUE,
  allowed_question_counts INTEGER[] NOT NULL DEFAULT ARRAY[7, 14, 21],
  allowed_seconds_per_question INTEGER[] NOT NULL DEFAULT ARRAY[20, 40],
  allowed_stake_options INTEGER[] NOT NULL DEFAULT ARRAY[0, 15, 25, 50],
  max_stake_xp INTEGER NOT NULL DEFAULT 50 CHECK (max_stake_xp >= 0 AND max_stake_xp <= 500),
  daily_staked_duel_limit INTEGER NOT NULL DEFAULT 3 CHECK (daily_staked_duel_limit >= 1 AND daily_staked_duel_limit <= 50),
  daily_same_opponent_staked_limit INTEGER NOT NULL DEFAULT 1 CHECK (daily_same_opponent_staked_limit >= 1 AND daily_same_opponent_staked_limit <= 20),
  invite_expiry_hours INTEGER NOT NULL DEFAULT 24 CHECK (invite_expiry_hours >= 1 AND invite_expiry_hours <= 168),
  active_subjects TEXT[] NOT NULL DEFAULT ARRAY[
    'tarih',
    'turkce_edebiyat',
    'matematik',
    'cografya',
    'fen_bilimleri',
    'felsefe_genel_kultur'
  ],
  restricted_user_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'mahfaza.co@gmail.com'
);

INSERT INTO public.kuzgun_arena_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 2) QUESTION BANK TABLE (Provenance-aware)
CREATE TABLE IF NOT EXISTS public.kuzgun_arena_questions (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'OFFICIAL_MEB',
      'OFFICIAL_MEBI',
      'OFFICIAL_OGM',
      'OFFICIAL_OSYM',
      'ADMIN_UPLOADED_AUTHORIZED',
      'MAHAFAZA_ORIGINAL'
    )
  ),
  exam_track TEXT NOT NULL CHECK (exam_track IN ('YKS', 'LGS', 'KPSS', 'GENEL')),
  subject TEXT NOT NULL CHECK (
    subject IN (
      'tarih',
      'turkce_edebiyat',
      'matematik',
      'cografya',
      'fen_bilimleri',
      'felsefe_genel_kultur'
    )
  ),
  kazanim_tag TEXT NOT NULL DEFAULT 'MEB Kazanım',
  difficulty TEXT NOT NULL CHECK (difficulty IN ('Kolay', 'Orta', 'Zor')),
  question_text TEXT NOT NULL CHECK (char_length(trim(question_text)) >= 6),
  options JSONB NOT NULL CHECK (
    jsonb_typeof(options) = 'array'
    AND jsonb_array_length(options) BETWEEN 4 AND 5
  ),
  correct_index INTEGER NOT NULL CHECK (correct_index >= 0 AND correct_index <= 4),
  short_explanation TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL DEFAULT 'mahfaza.co@gmail.com'
);

CREATE INDEX IF NOT EXISTS idx_kuzgun_questions_subject_active
  ON public.kuzgun_arena_questions (subject, active);

CREATE INDEX IF NOT EXISTS idx_kuzgun_questions_track_source
  ON public.kuzgun_arena_questions (exam_track, source_type);

-- 3) SAME-COACH 1v1 DUELS TABLE
CREATE TABLE IF NOT EXISTS public.student_duels (
  id TEXT PRIMARY KEY,
  coach_id UUID NOT NULL,
  challenger_id UUID NOT NULL,
  challenger_name TEXT NOT NULL DEFAULT 'Öğrenci',
  opponent_id UUID NOT NULL,
  opponent_name TEXT NOT NULL DEFAULT 'Rakip',
  subject TEXT NOT NULL CHECK (
    subject IN (
      'tarih',
      'turkce_edebiyat',
      'matematik',
      'cografya',
      'fen_bilimleri',
      'felsefe_genel_kultur'
    )
  ),
  selection_mode TEXT NOT NULL CHECK (selection_mode IN ('manual', 'wheel')),
  question_count INTEGER NOT NULL CHECK (question_count IN (7, 14, 21)),
  seconds_per_question INTEGER NOT NULL CHECK (seconds_per_question IN (20, 40)),
  stake_xp INTEGER NOT NULL DEFAULT 0 CHECK (stake_xp >= 0 AND stake_xp <= 500),
  question_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'pending_opponent' CHECK (
    status IN ('pending_opponent', 'completed', 'rejected', 'expired', 'cancelled')
  ),
  challenger_score INTEGER NOT NULL DEFAULT 0 CHECK (challenger_score >= 0),
  challenger_time_ms INTEGER NOT NULL DEFAULT 0 CHECK (challenger_time_ms >= 0),
  challenger_answers JSONB NOT NULL DEFAULT '[]'::JSONB,
  opponent_score INTEGER CHECK (opponent_score IS NULL OR opponent_score >= 0),
  opponent_time_ms INTEGER CHECK (opponent_time_ms IS NULL OR opponent_time_ms >= 0),
  opponent_answers JSONB NOT NULL DEFAULT '[]'::JSONB,
  winner_id UUID,
  is_tie BOOLEAN NOT NULL DEFAULT FALSE,
  xp_settled BOOLEAN NOT NULL DEFAULT FALSE,
  xp_delta_winner INTEGER NOT NULL DEFAULT 0 CHECK (xp_delta_winner >= 0),
  xp_delta_loser INTEGER NOT NULL DEFAULT 0 CHECK (xp_delta_loser <= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_by TEXT,
  CONSTRAINT student_duels_distinct_players CHECK (challenger_id <> opponent_id)
);

CREATE INDEX IF NOT EXISTS idx_student_duels_coach_status_created
  ON public.student_duels (coach_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_duels_opponent_status
  ON public.student_duels (opponent_id, status);

CREATE INDEX IF NOT EXISTS idx_student_duels_challenger_created
  ON public.student_duels (challenger_id, created_at DESC);

-- 4) HELPER FUNCTIONS FOR RLS (Idempotent)
CREATE OR REPLACE FUNCTION public.is_mahfaza_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com';
$$;

CREATE OR REPLACE FUNCTION public.current_student_coach_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coach_id
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_same_coach_active_student(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles me
    JOIN public.profiles opp ON opp.id = target_user_id
    WHERE me.id = auth.uid()
      AND me.role = 'student'
      AND me.coach_id IS NOT NULL
      AND COALESCE(me.is_suspended, FALSE) = FALSE
      AND opp.role = 'student'
      AND opp.coach_id = me.coach_id
      AND opp.id <> me.id
      AND COALESCE(opp.is_suspended, FALSE) = FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.is_same_coach_active_student(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_same_coach_active_student(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_same_coach_active_student(UUID) TO service_role;

-- 5) ROW-LEVEL SECURITY POLICIES
ALTER TABLE public.kuzgun_arena_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kuzgun_arena_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_duels ENABLE ROW LEVEL SECURITY;

-- 5a) kuzgun_arena_settings policies
DROP POLICY IF EXISTS "kuzgun_settings_authenticated_read" ON public.kuzgun_arena_settings;
CREATE POLICY "kuzgun_settings_authenticated_read"
  ON public.kuzgun_arena_settings
  FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "kuzgun_settings_super_admin_write" ON public.kuzgun_arena_settings;
CREATE POLICY "kuzgun_settings_super_admin_write"
  ON public.kuzgun_arena_settings
  FOR ALL
  TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

-- 5b) kuzgun_arena_questions policies
-- Direct table access is strictly limited to Super Admin so students cannot
-- read answer keys (correct_index) via PostgREST. Students receive sanitized
-- playable payloads exclusively through the backend Express endpoints.
DROP POLICY IF EXISTS "kuzgun_questions_super_admin_all" ON public.kuzgun_arena_questions;
CREATE POLICY "kuzgun_questions_super_admin_all"
  ON public.kuzgun_arena_questions
  FOR ALL
  TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

-- 5c) student_duels policies (Strict same-coach isolation + Super Admin full access)
DROP POLICY IF EXISTS "student_duels_super_admin_all" ON public.student_duels;
CREATE POLICY "student_duels_super_admin_all"
  ON public.student_duels
  FOR ALL
  TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "student_duels_same_coach_participant_select" ON public.student_duels;
CREATE POLICY "student_duels_same_coach_participant_select"
  ON public.student_duels
  FOR SELECT
  TO authenticated
  USING (
    public.current_student_coach_id() IS NOT NULL
    AND coach_id = public.current_student_coach_id()
    AND (challenger_id = auth.uid() OR opponent_id = auth.uid())
  );

DROP POLICY IF EXISTS "student_duels_same_coach_challenger_insert" ON public.student_duels;
CREATE POLICY "student_duels_same_coach_challenger_insert"
  ON public.student_duels
  FOR INSERT
  TO authenticated
  WITH CHECK (
    challenger_id = auth.uid()
    AND challenger_id <> opponent_id
    AND public.current_student_coach_id() IS NOT NULL
    AND coach_id = public.current_student_coach_id()
    AND public.is_same_coach_active_student(opponent_id)
  );

DROP POLICY IF EXISTS "student_duels_same_coach_participant_update" ON public.student_duels;
CREATE POLICY "student_duels_same_coach_participant_update"
  ON public.student_duels
  FOR UPDATE
  TO authenticated
  USING (
    public.current_student_coach_id() IS NOT NULL
    AND coach_id = public.current_student_coach_id()
    AND (challenger_id = auth.uid() OR opponent_id = auth.uid())
  )
  WITH CHECK (
    public.current_student_coach_id() IS NOT NULL
    AND coach_id = public.current_student_coach_id()
    AND (challenger_id = auth.uid() OR opponent_id = auth.uid())
  );

-- 6) ZERO-PII SAME-COACH PEER DISCOVERY RPC
-- Derives coach_id strictly from auth.uid() in public.profiles (never trusts
-- client-supplied coach_id). Preserves strict profiles_select_own_or_authorized
-- RLS while returning ONLY safe fields for active same-coach student peers.
CREATE OR REPLACE FUNCTION public.get_same_coach_duel_peers()
RETURNS TABLE (
  id UUID,
  display_name TEXT,
  exam_type TEXT,
  avatar_url TEXT,
  level INTEGER,
  league TEXT,
  available BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_coach_id UUID;
  v_caller_role TEXT;
  v_caller_suspended BOOLEAN := FALSE;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN;
  END IF;

  SELECT p.coach_id, p.role, COALESCE(p.is_suspended, FALSE)
  INTO v_coach_id, v_caller_role, v_caller_suspended
  FROM public.profiles p
  WHERE p.id = v_caller_id
  LIMIT 1;

  IF v_coach_id IS NULL OR v_caller_role <> 'student' OR v_caller_suspended THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(NULLIF(trim(p.full_name), ''), 'Öğrenci')::TEXT AS display_name,
    COALESCE(NULLIF(upper(trim(p.exam_type)), ''), 'YKS')::TEXT AS exam_type,
    p.avatar_url::TEXT AS avatar_url,
    GREATEST(
      1,
      floor(sqrt(GREATEST(0, COALESCE(p.earned_xp_total, p.xp, 0))::NUMERIC / 250.0))::INTEGER + 1
    ) AS level,
    COALESCE(NULLIF(trim(p.league), ''), 'Bronz')::TEXT AS league,
    (NOT COALESCE(p.is_suspended, FALSE)) AS available
  FROM public.profiles p
  WHERE p.role = 'student'
    AND p.coach_id = v_coach_id
    AND p.id <> v_caller_id
    AND COALESCE(p.is_suspended, FALSE) = FALSE
  ORDER BY COALESCE(p.earned_xp_total, p.xp, 0) DESC, p.full_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_same_coach_duel_peers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_same_coach_duel_peers() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_same_coach_duel_peers() TO service_role;

-- 7) ATOMIC & IDEMPOTENT XP SETTLEMENT RPC
-- Guarantees:
--   - Uses authoritative public.profiles.xp (spendable XP column).
--   - Sets session-local app.allow_balance_rpc = 'on' to satisfy
--     trg_protect_profile_sensitive_columns safely.
--   - Only settles completed duels once (FOR UPDATE row lock + xp_settled check).
--   - Rejected / expired / cancelled / tie / 0-stake duels NEVER transfer XP.
--   - Loser xp is clamped at >= 0 (no negative balance).
--   - Enforces participant/admin authorization even if called directly.
CREATE OR REPLACE FUNCTION public.resolve_duel_xp_atomic(
  p_duel_id TEXT,
  p_winner_id UUID,
  p_loser_id UUID,
  p_stake_xp INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_duel public.student_duels%ROWTYPE;
  v_caller_id UUID := auth.uid();
  v_is_admin BOOLEAN := public.is_mahfaza_super_admin();
  v_is_service BOOLEAN := coalesce(auth.role(), '') = 'service_role';
BEGIN
  IF p_stake_xp IS NULL OR p_stake_xp <= 0 THEN
    RETURN jsonb_build_object('settled', TRUE, 'delta', 0, 'reason', 'friendship_or_zero_stake');
  END IF;

  IF p_winner_id IS NULL OR p_loser_id IS NULL OR p_winner_id = p_loser_id THEN
    RAISE EXCEPTION 'Invalid winner/loser parameters for duel XP settlement';
  END IF;

  SELECT *
  INTO v_duel
  FROM public.student_duels
  WHERE id = p_duel_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel % not found', p_duel_id;
  END IF;

  IF NOT (
    v_is_service
    OR v_is_admin
    OR v_caller_id = v_duel.challenger_id
    OR v_caller_id = v_duel.opponent_id
  ) THEN
    RAISE EXCEPTION 'Unauthorized duel XP settlement attempt';
  END IF;

  IF v_duel.status <> 'completed' OR v_duel.is_tie THEN
    RETURN jsonb_build_object('settled', FALSE, 'delta', 0, 'reason', 'duel_not_completed_or_tie');
  END IF;

  IF v_duel.xp_settled THEN
    RETURN jsonb_build_object('settled', TRUE, 'delta', 0, 'reason', 'already_settled');
  END IF;

  IF v_duel.stake_xp <> p_stake_xp
     OR v_duel.winner_id IS DISTINCT FROM p_winner_id
     OR NOT (
       (p_winner_id = v_duel.challenger_id AND p_loser_id = v_duel.opponent_id)
       OR (p_winner_id = v_duel.opponent_id AND p_loser_id = v_duel.challenger_id)
     ) THEN
    RAISE EXCEPTION 'Settlement parameters do not match recorded duel outcome';
  END IF;

  -- Authorize balance update through trg_protect_profile_sensitive_columns
  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  -- Credit winner (+stake_xp on authoritative spendable column public.profiles.xp)
  UPDATE public.profiles
  SET
    xp = GREATEST(0, COALESCE(xp, 0) + p_stake_xp),
    updated_at = NOW()
  WHERE id = p_winner_id;

  -- Deduct loser (-stake_xp, clamped at 0)
  UPDATE public.profiles
  SET
    xp = GREATEST(0, COALESCE(xp, 0) - p_stake_xp),
    updated_at = NOW()
  WHERE id = p_loser_id;

  -- Mark duel atomically settled
  UPDATE public.student_duels
  SET
    xp_settled = TRUE,
    xp_delta_winner = p_stake_xp,
    xp_delta_loser = -p_stake_xp
  WHERE id = p_duel_id;

  RETURN jsonb_build_object(
    'settled', TRUE,
    'duel_id', p_duel_id,
    'winner_id', p_winner_id,
    'loser_id', p_loser_id,
    'stake_xp', p_stake_xp
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_duel_xp_atomic(TEXT, UUID, UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_duel_xp_atomic(TEXT, UUID, UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_duel_xp_atomic(TEXT, UUID, UUID, INTEGER) TO service_role;

-- 8) SINGLE-TRANSACTION OPPONENT COMPLETION + ATOMIC XP SETTLEMENT RPC
-- Executes duel transition (`pending_opponent` -> `completed`) AND both
-- players' `public.profiles.xp` updates in ONE atomic transaction with
-- FOR UPDATE row locking, strict same-coach/opponent verification, and
-- `app.allow_balance_rpc = 'on'` trigger authorization.
CREATE OR REPLACE FUNCTION public.complete_duel_and_settle_xp_atomic(
  p_duel_id TEXT,
  p_opponent_score INTEGER,
  p_opponent_time_ms INTEGER,
  p_opponent_answers JSONB,
  p_winner_id UUID,
  p_loser_id UUID,
  p_is_tie BOOLEAN,
  p_xp_delta_winner INTEGER,
  p_xp_delta_loser INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_duel public.student_duels%ROWTYPE;
  v_caller_id UUID := auth.uid();
  v_caller_coach_id UUID;
  v_is_admin BOOLEAN := public.is_mahfaza_super_admin();
  v_is_service BOOLEAN := coalesce(auth.role(), '') = 'service_role';
  v_winner_new_xp INTEGER := NULL;
  v_loser_new_xp INTEGER := NULL;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT *
  INTO v_duel
  FROM public.student_duels
  WHERE id = p_duel_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel % not found', p_duel_id;
  END IF;

  IF NOT (v_is_service OR v_is_admin OR v_caller_id = v_duel.opponent_id) THEN
    RAISE EXCEPTION 'Only the invited opponent may complete duel %', p_duel_id;
  END IF;

  IF NOT (v_is_service OR v_is_admin) THEN
    SELECT coach_id INTO v_caller_coach_id
    FROM public.profiles
    WHERE id = v_caller_id
    LIMIT 1;

    IF v_caller_coach_id IS NULL OR v_caller_coach_id <> v_duel.coach_id THEN
      RAISE EXCEPTION 'Same-coach isolation check failed for duel %', p_duel_id;
    END IF;
  END IF;

  IF v_duel.status <> 'pending_opponent' OR v_duel.xp_settled THEN
    RAISE EXCEPTION 'Duel % is already finalized (status=%)', p_duel_id, v_duel.status;
  END IF;

  IF NOT COALESCE(p_is_tie, FALSE) AND v_duel.stake_xp > 0 THEN
    IF p_winner_id IS NULL OR p_loser_id IS NULL OR p_winner_id = p_loser_id THEN
      RAISE EXCEPTION 'Invalid winner/loser ids for staked duel %', p_duel_id;
    END IF;
    IF NOT (
      (p_winner_id = v_duel.challenger_id AND p_loser_id = v_duel.opponent_id)
      OR (p_winner_id = v_duel.opponent_id AND p_loser_id = v_duel.challenger_id)
    ) THEN
      RAISE EXCEPTION 'Winner/loser ids do not match duel participants';
    END IF;
  END IF;

  -- 1) Update duel row to completed atomically
  UPDATE public.student_duels
  SET
    status = 'completed',
    opponent_score = GREATEST(0, COALESCE(p_opponent_score, 0)),
    opponent_time_ms = GREATEST(1000, COALESCE(p_opponent_time_ms, 1000)),
    opponent_answers = COALESCE(p_opponent_answers, '[]'::JSONB),
    winner_id = CASE WHEN COALESCE(p_is_tie, FALSE) THEN NULL ELSE p_winner_id END,
    is_tie = COALESCE(p_is_tie, FALSE),
    xp_settled = TRUE,
    xp_delta_winner = CASE
      WHEN COALESCE(p_is_tie, FALSE) OR v_duel.stake_xp <= 0 THEN 0
      ELSE v_duel.stake_xp
    END,
    xp_delta_loser = CASE
      WHEN COALESCE(p_is_tie, FALSE) OR v_duel.stake_xp <= 0 THEN 0
      ELSE -v_duel.stake_xp
    END,
    completed_at = v_now
  WHERE id = p_duel_id;

  -- 2) Settle authoritative spendable XP (public.profiles.xp) in the same transaction
  IF NOT COALESCE(p_is_tie, FALSE) AND v_duel.stake_xp > 0 THEN
    PERFORM set_config('app.allow_balance_rpc', 'on', true);

    UPDATE public.profiles
    SET
      xp = GREATEST(0, COALESCE(xp, 0) + v_duel.stake_xp),
      updated_at = v_now
    WHERE id = p_winner_id
    RETURNING xp INTO v_winner_new_xp;

    UPDATE public.profiles
    SET
      xp = GREATEST(0, COALESCE(xp, 0) - v_duel.stake_xp),
      updated_at = v_now
    WHERE id = p_loser_id
    RETURNING xp INTO v_loser_new_xp;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'settled', TRUE,
    'duel_id', p_duel_id,
    'status', 'completed',
    'completed_at', v_now,
    'winner_id', CASE WHEN COALESCE(p_is_tie, FALSE) THEN NULL ELSE p_winner_id END,
    'loser_id', CASE WHEN COALESCE(p_is_tie, FALSE) THEN NULL ELSE p_loser_id END,
    'stake_xp', v_duel.stake_xp,
    'winner_new_xp', v_winner_new_xp,
    'loser_new_xp', v_loser_new_xp
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_duel_and_settle_xp_atomic(TEXT, INTEGER, INTEGER, JSONB, UUID, UUID, BOOLEAN, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_duel_and_settle_xp_atomic(TEXT, INTEGER, INTEGER, JSONB, UUID, UUID, BOOLEAN, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_duel_and_settle_xp_atomic(TEXT, INTEGER, INTEGER, JSONB, UUID, UUID, BOOLEAN, INTEGER, INTEGER) TO service_role;
