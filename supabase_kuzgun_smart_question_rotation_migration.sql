-- ============================================================================
-- MAHFAZA.CO — KUZGUN ARENASI SMART QUESTION ROTATION & CUSTOM STAKE MIGRATION
-- (IDEMPOTENT / NON-DESTRUCTIVE — ZERO DROP TABLE)
--
-- Covers:
--   1. public.question_exposure_history          (Per-student seen/answered history)
--   2. Strict RLS on question_exposure_history   (No peer reads, no client writes)
--   3. public.get_duel_pair_exposure_summary     (Zero-PII same-coach pair lookup RPC)
--   4. public.record_question_exposures_for_duel (Trusted participant exposure write RPC)
--   5. public.kuzgun_arena_settings              (Repetition policy, cooldown, uncapped custom stake)
--   6. public.student_duels                      (Relax legacy stake_xp <= 500 cap to stake_xp >= 0)
--
-- SAFETY:
--   - Zero DROP TABLE / zero destructive SQL.
--   - Safe to execute multiple times on existing Mahfaza Supabase projects.
--   - Preserves existing same-coach RLS isolation and atomic XP settlement RPCs.
-- ============================================================================

-- 1) QUESTION EXPOSURE HISTORY TABLE
CREATE TABLE IF NOT EXISTS public.question_exposure_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL,
  question_id TEXT NOT NULL,
  duel_id TEXT NOT NULL,
  exam_track TEXT NOT NULL DEFAULT 'GENEL' CHECK (exam_track IN ('YKS', 'LGS', 'KPSS', 'GENEL')),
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
  exposed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answered_at TIMESTAMPTZ,
  is_correct BOOLEAN,
  CONSTRAINT question_exposure_history_unique_duel UNIQUE (student_id, question_id, duel_id)
);

CREATE INDEX IF NOT EXISTS idx_qeh_student_subject_exposed
  ON public.question_exposure_history (student_id, subject, exposed_at DESC);

CREATE INDEX IF NOT EXISTS idx_qeh_question_student
  ON public.question_exposure_history (question_id, student_id);

CREATE INDEX IF NOT EXISTS idx_qeh_duel_id
  ON public.question_exposure_history (duel_id);

-- 2) STRICT RLS ON QUESTION EXPOSURE HISTORY
-- Students can ONLY read their own exposure history (never peers') and CANNOT
-- directly insert/update/delete rows from the browser. Writes happen exclusively
-- via trusted backend/SECURITY DEFINER RPC when questions are actually presented.
ALTER TABLE public.question_exposure_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qeh_super_admin_all" ON public.question_exposure_history;
CREATE POLICY "qeh_super_admin_all"
  ON public.question_exposure_history
  FOR ALL
  TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "qeh_student_select_own" ON public.question_exposure_history;
CREATE POLICY "qeh_student_select_own"
  ON public.question_exposure_history
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid());

-- Explicitly ensure no direct client INSERT/UPDATE/DELETE policies exist
DROP POLICY IF EXISTS "qeh_student_insert_own" ON public.question_exposure_history;
DROP POLICY IF EXISTS "qeh_student_update_own" ON public.question_exposure_history;
DROP POLICY IF EXISTS "qeh_student_delete_own" ON public.question_exposure_history;

-- 3) ZERO-PII PAIR EXPOSURE SUMMARY RPC (FOR EQUAL-FAMILIARITY FAIR SELECTION)
-- Verifies same-coach active peer via is_same_coach_active_student(p_opponent_id)
-- and returns ONLY per-question max(exposed_at) timestamps for the two players.
CREATE OR REPLACE FUNCTION public.get_duel_pair_exposure_summary(
  p_opponent_id UUID,
  p_subject TEXT
)
RETURNS TABLE (
  question_id TEXT,
  challenger_last_exposed_at TIMESTAMPTZ,
  opponent_last_exposed_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL OR p_opponent_id IS NULL OR v_caller_id = p_opponent_id THEN
    RETURN;
  END IF;

  IF NOT public.is_same_coach_active_student(p_opponent_id) THEN
    RAISE EXCEPTION 'Same-coach active peer verification failed';
  END IF;

  RETURN QUERY
  SELECT
    qeh.question_id,
    MAX(CASE WHEN qeh.student_id = v_caller_id THEN qeh.exposed_at ELSE NULL END) AS challenger_last_exposed_at,
    MAX(CASE WHEN qeh.student_id = p_opponent_id THEN qeh.exposed_at ELSE NULL END) AS opponent_last_exposed_at
  FROM public.question_exposure_history qeh
  WHERE qeh.subject = p_subject
    AND qeh.student_id IN (v_caller_id, p_opponent_id)
  GROUP BY qeh.question_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_duel_pair_exposure_summary(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_duel_pair_exposure_summary(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_duel_pair_exposure_summary(UUID, TEXT) TO service_role;

-- 4) TRUSTED EXPOSURE RECORDING RPC
-- Writes exposure rows strictly for student_id = auth.uid() and ONLY for question_ids
-- that actually belong to the verified duel where auth.uid() is a participant.
-- Rejected/expired/cancelled duels never record opponent exposures.
CREATE OR REPLACE FUNCTION public.record_question_exposures_for_duel(
  p_duel_id TEXT,
  p_entries JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_duel public.student_duels%ROWTYPE;
  v_entry JSONB;
  v_q_id TEXT;
  v_track TEXT;
  v_exposed_at TIMESTAMPTZ;
  v_answered_at TIMESTAMPTZ;
  v_is_correct BOOLEAN;
  v_inserted INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT *
  INTO v_duel
  FROM public.student_duels
  WHERE id = p_duel_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel % not found', p_duel_id;
  END IF;

  IF v_caller_id <> v_duel.challenger_id AND v_caller_id <> v_duel.opponent_id THEN
    RAISE EXCEPTION 'Only duel participants may record exposure history';
  END IF;

  -- Opponent may only record exposure after completing the duel (never on rejected/expired)
  IF v_caller_id = v_duel.opponent_id AND v_duel.status <> 'completed' THEN
    RETURN jsonb_build_object('ok', TRUE, 'recorded', 0, 'reason', 'opponent_not_completed');
  END IF;

  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' THEN
    RETURN jsonb_build_object('ok', TRUE, 'recorded', 0);
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries)
  LOOP
    v_q_id := trim(COALESCE(v_entry ->> 'question_id', ''));
    IF v_q_id = '' OR NOT (v_q_id = ANY(v_duel.question_ids)) THEN
      CONTINUE;
    END IF;

    v_track := upper(trim(COALESCE(v_entry ->> 'exam_track', 'GENEL')));
    IF v_track NOT IN ('YKS', 'LGS', 'KPSS', 'GENEL') THEN
      v_track := 'GENEL';
    END IF;

    v_exposed_at := COALESCE(NULLIF(v_entry ->> 'exposed_at', '')::TIMESTAMPTZ, NOW());
    v_answered_at := COALESCE(NULLIF(v_entry ->> 'answered_at', '')::TIMESTAMPTZ, NOW());
    v_is_correct := CASE
      WHEN v_entry ? 'is_correct' THEN (v_entry ->> 'is_correct')::BOOLEAN
      ELSE NULL
    END;

    INSERT INTO public.question_exposure_history (
      student_id,
      question_id,
      duel_id,
      exam_track,
      subject,
      exposed_at,
      answered_at,
      is_correct
    )
    VALUES (
      v_caller_id,
      v_q_id,
      v_duel.id,
      v_track,
      v_duel.subject,
      v_exposed_at,
      v_answered_at,
      v_is_correct
    )
    ON CONFLICT (student_id, question_id, duel_id)
    DO UPDATE SET
      exposed_at = GREATEST(public.question_exposure_history.exposed_at, EXCLUDED.exposed_at),
      answered_at = COALESCE(EXCLUDED.answered_at, public.question_exposure_history.answered_at),
      is_correct = COALESCE(EXCLUDED.is_correct, public.question_exposure_history.is_correct);

    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', TRUE, 'recorded', v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.record_question_exposures_for_duel(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_question_exposures_for_duel(TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_question_exposures_for_duel(TEXT, JSONB) TO service_role;

-- 5) UPDATE public.kuzgun_arena_settings FOR REPETITION POLICY & UNCAPPED CUSTOM STAKE
ALTER TABLE public.kuzgun_arena_settings
  ADD COLUMN IF NOT EXISTS allow_custom_stake BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.kuzgun_arena_settings
  ADD COLUMN IF NOT EXISTS repetition_policy TEXT NOT NULL DEFAULT 'ALLOW_REPEAT_AFTER_DAYS';

ALTER TABLE public.kuzgun_arena_settings
  ADD COLUMN IF NOT EXISTS repetition_cooldown_days INTEGER NOT NULL DEFAULT 30;

-- Drop legacy <= 500 check constraint on kuzgun_arena_settings.max_stake_xp safely (idempotent)
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.kuzgun_arena_settings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%max_stake_xp%'
  LOOP
    EXECUTE format('ALTER TABLE public.kuzgun_arena_settings DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.kuzgun_arena_settings
  ALTER COLUMN max_stake_xp DROP NOT NULL,
  ALTER COLUMN max_stake_xp SET DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kuzgun_arena_settings'::regclass
      AND conname = 'kuzgun_settings_max_stake_xp_non_negative'
  ) THEN
    ALTER TABLE public.kuzgun_arena_settings
      ADD CONSTRAINT kuzgun_settings_max_stake_xp_non_negative
      CHECK (max_stake_xp IS NULL OR max_stake_xp >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kuzgun_arena_settings'::regclass
      AND conname = 'kuzgun_settings_repetition_policy_check'
  ) THEN
    ALTER TABLE public.kuzgun_arena_settings
      ADD CONSTRAINT kuzgun_settings_repetition_policy_check
      CHECK (repetition_policy IN ('ALLOW_REPEAT_AFTER_DAYS', 'STRICT_NO_REPEAT'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kuzgun_arena_settings'::regclass
      AND conname = 'kuzgun_settings_repetition_cooldown_check'
  ) THEN
    ALTER TABLE public.kuzgun_arena_settings
      ADD CONSTRAINT kuzgun_settings_repetition_cooldown_check
      CHECK (repetition_cooldown_days >= 1 AND repetition_cooldown_days <= 365);
  END IF;
END $$;

-- Upgrade legacy singleton row defaults (if still at initial 50 XP cap) to uncapped custom stake
UPDATE public.kuzgun_arena_settings
SET
  allow_custom_stake = TRUE,
  max_stake_xp = NULL,
  allowed_stake_options = ARRAY[0, 25, 50, 100, 250],
  updated_at = NOW()
WHERE id = 1
  AND max_stake_xp = 50
  AND allowed_stake_options = ARRAY[0, 15, 25, 50];

-- 6) RELAX LEGACY stake_xp <= 500 CAP ON public.student_duels TO stake_xp >= 0
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.student_duels'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%stake_xp%'
  LOOP
    EXECUTE format('ALTER TABLE public.student_duels DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.student_duels'::regclass
      AND conname = 'student_duels_stake_xp_non_negative'
  ) THEN
    ALTER TABLE public.student_duels
      ADD CONSTRAINT student_duels_stake_xp_non_negative
      CHECK (stake_xp >= 0);
  END IF;
END $$;
