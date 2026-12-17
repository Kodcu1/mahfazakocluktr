-- ============================================================================
-- MAHFAZA.CO — MASTER PRO MAX: DENEME SINAVI & OPTİK OKUYUCU EKOSİSTEMİ
-- IDEMPOTENT PRODUCTION MIGRATION (NO DROP TABLE, NO TRUNCATE)
-- Safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. HELPER FUNCTIONS (SUPER ADMIN GUARD & UPDATED_AT TRIGGER)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_mahfaza_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT lower(coalesce((auth.jwt() ->> 'email'), '')) = 'mahfaza.co@gmail.com';
$$;

REVOKE ALL ON FUNCTION public.is_mahfaza_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_mahfaza_super_admin() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.set_deneme_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. CORE TABLES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scholarship_exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  publication_status text NOT NULL DEFAULT 'DRAFT'
    CHECK (publication_status IN ('DRAFT','READY','SCHEDULED','PUBLISHED','PAUSED','CLOSED','ARCHIVED')),
  scheduled_publish_at timestamptz NULL,
  allow_early_test_mode boolean NOT NULL DEFAULT false,
  delivery_mode text NOT NULL DEFAULT 'MIXED'
    CHECK (delivery_mode IN ('ONLINE','OMR','MIXED')),
  exam_tracks jsonb NOT NULL DEFAULT '{}'::jsonb,
  scoring_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  scholarship_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  whatsapp_number text NOT NULL DEFAULT '905539879931',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_scholarship_exams_updated_at ON public.scholarship_exams;
CREATE TRIGGER trg_scholarship_exams_updated_at
  BEFORE UPDATE ON public.scholarship_exams
  FOR EACH ROW EXECUTE FUNCTION public.set_deneme_updated_at();

CREATE TABLE IF NOT EXISTS public.scholarship_exam_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  session_date date NOT NULL,
  session_time time NOT NULL,
  total_capacity integer NOT NULL DEFAULT 100 CHECK (total_capacity > 0),
  reserved_count integer NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
  confirmed_count integer NOT NULL DEFAULT 0 CHECK (confirmed_count >= 0),
  available_tracks jsonb NOT NULL DEFAULT '["LGS","YKS_TYT","KPSS"]'::jsonb,
  track_quotas jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  registration_open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_session_capacity_bounds CHECK (reserved_count <= total_capacity)
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_exam_date
  ON public.scholarship_exam_sessions (exam_id, session_date, session_time);

CREATE TABLE IF NOT EXISTS public.scholarship_exam_question_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  version_number integer NOT NULL DEFAULT 1,
  version_status text NOT NULL DEFAULT 'DRAFT'
    CHECK (version_status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  notes text NOT NULL DEFAULT '',
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (exam_id, version_number)
);
ALTER TABLE public.scholarship_exam_question_versions
  ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.scholarship_exam_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  question_version_id uuid NOT NULL REFERENCES public.scholarship_exam_question_versions(id) ON DELETE CASCADE,
  exam_track text NOT NULL CHECK (exam_track IN ('LGS','YKS_TYT','KPSS')),
  subject text NOT NULL,
  topic text NOT NULL DEFAULT '',
  learning_outcome text NOT NULL DEFAULT '',
  question_order integer NOT NULL CHECK (question_order > 0),
  question_text text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'MEDIUM' CHECK (difficulty IN ('EASY','MEDIUM','HARD')),
  asset_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (question_version_id, exam_track, question_order)
);

CREATE INDEX IF NOT EXISTS idx_exam_questions_version_track
  ON public.scholarship_exam_questions (question_version_id, exam_track, question_order);

CREATE TABLE IF NOT EXISTS public.scholarship_exam_question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.scholarship_exam_questions(id) ON DELETE CASCADE,
  option_label text NOT NULL CHECK (option_label IN ('A','B','C','D','E')),
  option_text text NOT NULL DEFAULT '',
  option_asset_path text NULL,
  display_order integer NOT NULL CHECK (display_order > 0),
  UNIQUE (question_id, option_label)
);

CREATE INDEX IF NOT EXISTS idx_exam_question_options_qid
  ON public.scholarship_exam_question_options (question_id, display_order);

-- STRICTLY PRIVATE: ZERO PUBLIC SELECT POLICY
CREATE TABLE IF NOT EXISTS public.scholarship_exam_answer_keys (
  question_id uuid PRIMARY KEY REFERENCES public.scholarship_exam_questions(id) ON DELETE CASCADE,
  correct_option text NOT NULL CHECK (correct_option IN ('A','B','C','D','E')),
  explanation text NOT NULL DEFAULT ''
);

-- KVKK-SAFE CANDIDATE REGISTRATIONS (NO T.C. KIMLIK STORED)
CREATE TABLE IF NOT EXISTS public.scholarship_exam_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.scholarship_exam_sessions(id) ON DELETE RESTRICT,
  exam_code text NOT NULL UNIQUE,
  full_name text NOT NULL,
  phone_normalized text NOT NULL,
  parent_phone text NULL,
  exam_track text NOT NULL CHECK (exam_track IN ('LGS','YKS_TYT','KPSS')),
  grade_level text NOT NULL DEFAULT '',
  school_name text NULL,
  city text NOT NULL DEFAULT '',
  access_pin_hash text NOT NULL,
  registration_status text NOT NULL DEFAULT 'CONFIRMED'
    CHECK (registration_status IN ('RESERVED','CONFIRMED','CANCELLED','COMPLETED')),
  exam_delivery_mode text NOT NULL DEFAULT 'ONLINE'
    CHECK (exam_delivery_mode IN ('ONLINE','OMR')),
  is_test boolean NOT NULL DEFAULT false,
  kvkk_accepted_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_exam_registrations_exam_session
  ON public.scholarship_exam_registrations (exam_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_exam_registrations_phone
  ON public.scholarship_exam_registrations (phone_normalized);

CREATE TABLE IF NOT EXISTS public.scholarship_exam_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL UNIQUE REFERENCES public.scholarship_exam_registrations(id) ON DELETE CASCADE,
  question_version_id uuid NOT NULL REFERENCES public.scholarship_exam_question_versions(id) ON DELETE RESTRICT,
  started_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  deadline_at timestamptz NOT NULL,
  submitted_at timestamptz NULL,
  attempt_status text NOT NULL DEFAULT 'IN_PROGRESS'
    CHECK (attempt_status IN ('IN_PROGRESS','SUBMITTED','EXPIRED','RESET')),
  tab_switch_count integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'ONLINE' CHECK (source IN ('ONLINE','OMR')),
  is_test boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_status
  ON public.scholarship_exam_attempts (attempt_status, started_at DESC);

CREATE TABLE IF NOT EXISTS public.scholarship_exam_attempt_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.scholarship_exam_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.scholarship_exam_questions(id) ON DELETE CASCADE,
  selected_option text NULL CHECK (selected_option IS NULL OR selected_option IN ('A','B','C','D','E')),
  is_flagged boolean NOT NULL DEFAULT false,
  last_saved_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_attempt_answers_attempt
  ON public.scholarship_exam_attempt_answers (attempt_id);

CREATE TABLE IF NOT EXISTS public.scholarship_exam_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL UNIQUE REFERENCES public.scholarship_exam_registrations(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.scholarship_exam_attempts(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'ONLINE' CHECK (source IN ('ONLINE','OMR')),
  correct_count integer NOT NULL DEFAULT 0,
  incorrect_count integer NOT NULL DEFAULT 0,
  blank_count integer NOT NULL DEFAULT 0,
  total_net numeric(6,2) NOT NULL DEFAULT 0,
  branch_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  topic_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  question_review jsonb NOT NULL DEFAULT '[]'::jsonb,
  scholarship_candidate_tier text NOT NULL DEFAULT 'Değerlendirme Adayı',
  administrative_status text NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (administrative_status IN ('PENDING_REVIEW','APPROVED','WAITLISTED','DECLINED','CONTACTED')),
  finalized_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_exam_results_net
  ON public.scholarship_exam_results (total_net DESC, finalized_at DESC);

CREATE TABLE IF NOT EXISTS public.scholarship_exam_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email text NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  reason text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_exam_audit_logs_created
  ON public.scholarship_exam_audit_logs (created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. OMR OPTICAL READER TABLES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  exam_track text NOT NULL CHECK (exam_track IN ('LGS','YKS_TYT','KPSS')),
  template_version integer NOT NULL DEFAULT 1,
  layout_spec jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (exam_id, exam_track, template_version)
);

CREATE TABLE IF NOT EXISTS public.omr_scan_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  uploaded_by_email text NOT NULL,
  batch_name text NOT NULL DEFAULT 'Optik Tarama Grubu',
  total_sheets integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'UPLOADED'
    CHECK (status IN ('UPLOADED','QUEUED','PROCESSING','NEEDS_REVIEW','VERIFIED','SCORED','FAILED')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.omr_scanned_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NULL REFERENCES public.omr_scan_batches(id) ON DELETE SET NULL,
  exam_id uuid NOT NULL REFERENCES public.scholarship_exams(id) ON DELETE CASCADE,
  registration_id uuid NULL REFERENCES public.scholarship_exam_registrations(id) ON DELETE SET NULL,
  exam_track text NOT NULL CHECK (exam_track IN ('LGS','YKS_TYT','KPSS')),
  sheet_uid text NOT NULL UNIQUE,
  file_hash text NOT NULL UNIQUE,
  file_name text NOT NULL DEFAULT '',
  storage_path text NULL,
  qr_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'UPLOADED'
    CHECK (status IN ('UPLOADED','QUEUED','PROCESSING','NEEDS_REVIEW','VERIFIED','SCORED','FAILED')),
  confidence_score numeric(5,4) NOT NULL DEFAULT 0,
  flagged_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_message text NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_omr_scanned_sheets_updated_at ON public.omr_scanned_sheets;
CREATE TRIGGER trg_omr_scanned_sheets_updated_at
  BEFORE UPDATE ON public.omr_scanned_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_deneme_updated_at();

CREATE INDEX IF NOT EXISTS idx_omr_sheets_exam_status
  ON public.omr_scanned_sheets (exam_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.omr_recognized_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_id uuid NOT NULL REFERENCES public.omr_scanned_sheets(id) ON DELETE CASCADE,
  question_order integer NOT NULL CHECK (question_order > 0),
  detected_option text NULL CHECK (detected_option IS NULL OR detected_option IN ('A','B','C','D','E')),
  final_option text NULL CHECK (final_option IS NULL OR final_option IN ('A','B','C','D','E')),
  confidence numeric(5,4) NOT NULL DEFAULT 0,
  mark_status text NOT NULL DEFAULT 'BLANK'
    CHECK (mark_status IN ('FILLED','BLANK','MULTI_MARK','LOW_CONFIDENCE')),
  bubble_intensities jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewed boolean NOT NULL DEFAULT false,
  UNIQUE (sheet_id, question_order)
);

CREATE TABLE IF NOT EXISTS public.omr_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_id uuid NOT NULL REFERENCES public.omr_scanned_sheets(id) ON DELETE CASCADE,
  question_order integer NOT NULL,
  previous_option text NULL,
  corrected_option text NULL,
  actor_email text NOT NULL,
  reason text NOT NULL DEFAULT 'Manuel optik doğrulama',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 3. PRIVATE STORAGE BUCKET (`exam-assets`)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exam-assets',
  'exam-assets',
  false,
  15728640,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "exam_assets_super_admin_all" ON storage.objects;
CREATE POLICY "exam_assets_super_admin_all"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (bucket_id = 'exam-assets' AND public.is_mahfaza_super_admin())
  WITH CHECK (bucket_id = 'exam-assets' AND public.is_mahfaza_super_admin());

-- ----------------------------------------------------------------------------
-- 4. STRICT ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
ALTER TABLE public.scholarship_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_question_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_exam_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_scan_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_scanned_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_recognized_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_review_events ENABLE ROW LEVEL SECURITY;

-- Public read ONLY on published exams & active sessions (all candidate mutations via SECURITY DEFINER RPC)
DROP POLICY IF EXISTS "public_select_published_exams" ON public.scholarship_exams;
CREATE POLICY "public_select_published_exams" ON public.scholarship_exams
  FOR SELECT TO anon, authenticated
  USING (active = true AND publication_status IN ('PUBLISHED','SCHEDULED','PAUSED','CLOSED'));

DROP POLICY IF EXISTS "admin_all_scholarship_exams" ON public.scholarship_exams;
CREATE POLICY "admin_all_scholarship_exams" ON public.scholarship_exams
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "public_select_active_sessions" ON public.scholarship_exam_sessions;
CREATE POLICY "public_select_active_sessions" ON public.scholarship_exam_sessions
  FOR SELECT TO anon, authenticated
  USING (active = true);

DROP POLICY IF EXISTS "admin_all_exam_sessions" ON public.scholarship_exam_sessions;
CREATE POLICY "admin_all_exam_sessions" ON public.scholarship_exam_sessions
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

-- Question versions, questions, options, ANSWER KEYS, registrations, attempts, results, audit & OMR:
-- Strictly Super Admin via RLS; candidate access flows exclusively through validated SECURITY DEFINER RPCs!
DROP POLICY IF EXISTS "admin_all_question_versions" ON public.scholarship_exam_question_versions;
CREATE POLICY "admin_all_question_versions" ON public.scholarship_exam_question_versions
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_questions" ON public.scholarship_exam_questions;
CREATE POLICY "admin_all_questions" ON public.scholarship_exam_questions
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_question_options" ON public.scholarship_exam_question_options;
CREATE POLICY "admin_all_question_options" ON public.scholarship_exam_question_options
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

-- ZERO PUBLIC SELECT ON ANSWER KEYS!
DROP POLICY IF EXISTS "admin_only_answer_keys" ON public.scholarship_exam_answer_keys;
CREATE POLICY "admin_only_answer_keys" ON public.scholarship_exam_answer_keys
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_registrations" ON public.scholarship_exam_registrations;
CREATE POLICY "admin_all_registrations" ON public.scholarship_exam_registrations
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_attempts" ON public.scholarship_exam_attempts;
CREATE POLICY "admin_all_attempts" ON public.scholarship_exam_attempts
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_attempt_answers" ON public.scholarship_exam_attempt_answers;
CREATE POLICY "admin_all_attempt_answers" ON public.scholarship_exam_attempt_answers
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_results" ON public.scholarship_exam_results;
CREATE POLICY "admin_all_results" ON public.scholarship_exam_results
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_audit_logs" ON public.scholarship_exam_audit_logs;
CREATE POLICY "admin_all_audit_logs" ON public.scholarship_exam_audit_logs
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_omr_templates" ON public.omr_templates;
CREATE POLICY "admin_all_omr_templates" ON public.omr_templates
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_omr_batches" ON public.omr_scan_batches;
CREATE POLICY "admin_all_omr_batches" ON public.omr_scan_batches
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_omr_sheets" ON public.omr_scanned_sheets;
CREATE POLICY "admin_all_omr_sheets" ON public.omr_scanned_sheets
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_omr_answers" ON public.omr_recognized_answers;
CREATE POLICY "admin_all_omr_answers" ON public.omr_recognized_answers
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

DROP POLICY IF EXISTS "admin_all_omr_review_events" ON public.omr_review_events;
CREATE POLICY "admin_all_omr_review_events" ON public.omr_review_events
  FOR ALL TO authenticated
  USING (public.is_mahfaza_super_admin())
  WITH CHECK (public.is_mahfaza_super_admin());

-- ----------------------------------------------------------------------------
-- 5. INTERNAL AUTHORITATIVE SCORING ENGINE (SHARED BY ONLINE & OMR)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._finalize_scholarship_exam_scoring(
  p_attempt_id uuid
)
RETURNS public.scholarship_exam_results
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.scholarship_exam_attempts%ROWTYPE;
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_exam public.scholarship_exams%ROWTYPE;
  v_existing_result public.scholarship_exam_results%ROWTYPE;
  v_divisor numeric := 4;
  v_correct integer := 0;
  v_incorrect integer := 0;
  v_blank integer := 0;
  v_total_net numeric(6,2) := 0;
  v_branch_results jsonb := '[]'::jsonb;
  v_topic_results jsonb := '[]'::jsonb;
  v_question_review jsonb := '[]'::jsonb;
  v_tier text := 'Değerlendirme Adayı';
  v_tier_row jsonb;
  v_result public.scholarship_exam_results%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt
  FROM public.scholarship_exam_attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sınav oturumu bulunamadı.';
  END IF;

  -- Idempotent single finalization guard
  SELECT * INTO v_existing_result
  FROM public.scholarship_exam_results
  WHERE attempt_id = p_attempt_id;

  IF FOUND THEN
    RETURN v_existing_result;
  END IF;

  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations
  WHERE id = v_attempt.registration_id;

  SELECT * INTO v_exam
  FROM public.scholarship_exams
  WHERE id = v_reg.exam_id;

  IF v_reg.exam_track = 'LGS' THEN
    v_divisor := coalesce((v_exam.scoring_rules -> 'LGS' ->> 'wrongPenaltyDivisor')::numeric, 3);
  ELSIF v_reg.exam_track = 'KPSS' THEN
    v_divisor := coalesce((v_exam.scoring_rules -> 'KPSS' ->> 'wrongPenaltyDivisor')::numeric, 4);
  ELSE
    v_divisor := coalesce((v_exam.scoring_rules -> 'YKS_TYT' ->> 'wrongPenaltyDivisor')::numeric, 4);
  END IF;

  WITH q_eval AS (
    SELECT
      q.id AS question_id,
      q.question_order,
      q.subject,
      q.topic,
      q.learning_outcome,
      q.question_text,
      a.selected_option,
      k.correct_option,
      k.explanation,
      CASE
        WHEN a.selected_option IS NULL OR trim(a.selected_option) = '' THEN 'BLANK'
        WHEN upper(a.selected_option) = upper(k.correct_option) THEN 'CORRECT'
        ELSE 'INCORRECT'
      END AS outcome
    FROM public.scholarship_exam_questions q
    JOIN public.scholarship_exam_answer_keys k ON k.question_id = q.id
    LEFT JOIN public.scholarship_exam_attempt_answers a
      ON a.attempt_id = v_attempt.id AND a.question_id = q.id
    WHERE q.question_version_id = v_attempt.question_version_id
      AND q.exam_track = v_reg.exam_track
      AND q.active = true
    ORDER BY q.question_order ASC
  )
  SELECT
    coalesce(sum(CASE WHEN outcome = 'CORRECT' THEN 1 ELSE 0 END), 0),
    coalesce(sum(CASE WHEN outcome = 'INCORRECT' THEN 1 ELSE 0 END), 0),
    coalesce(sum(CASE WHEN outcome = 'BLANK' THEN 1 ELSE 0 END), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'question_id', question_id,
          'question_order', question_order,
          'subject', subject,
          'topic', topic,
          'selected_option', selected_option,
          'correct_option', correct_option,
          'outcome', outcome,
          'explanation', explanation
        ) ORDER BY question_order
      ),
      '[]'::jsonb
    )
  INTO v_correct, v_incorrect, v_blank, v_question_review
  FROM q_eval;

  v_total_net := round((v_correct::numeric - (v_incorrect::numeric / v_divisor)), 2);

  WITH q_eval AS (
    SELECT
      q.subject,
      q.topic,
      CASE
        WHEN a.selected_option IS NULL OR trim(a.selected_option) = '' THEN 'BLANK'
        WHEN upper(a.selected_option) = upper(k.correct_option) THEN 'CORRECT'
        ELSE 'INCORRECT'
      END AS outcome
    FROM public.scholarship_exam_questions q
    JOIN public.scholarship_exam_answer_keys k ON k.question_id = q.id
    LEFT JOIN public.scholarship_exam_attempt_answers a
      ON a.attempt_id = v_attempt.id AND a.question_id = q.id
    WHERE q.question_version_id = v_attempt.question_version_id
      AND q.exam_track = v_reg.exam_track
      AND q.active = true
  ),
  branch_agg AS (
    SELECT
      subject,
      count(*)::int AS total_questions,
      sum(CASE WHEN outcome = 'CORRECT' THEN 1 ELSE 0 END)::int AS correct_count,
      sum(CASE WHEN outcome = 'INCORRECT' THEN 1 ELSE 0 END)::int AS incorrect_count,
      sum(CASE WHEN outcome = 'BLANK' THEN 1 ELSE 0 END)::int AS blank_count,
      round(
        sum(CASE WHEN outcome = 'CORRECT' THEN 1 ELSE 0 END)::numeric
        - (sum(CASE WHEN outcome = 'INCORRECT' THEN 1 ELSE 0 END)::numeric / v_divisor),
        2
      ) AS net
    FROM q_eval
    GROUP BY subject
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'subject', subject,
        'total_questions', total_questions,
        'correct_count', correct_count,
        'incorrect_count', incorrect_count,
        'blank_count', blank_count,
        'net', net
      ) ORDER BY subject
    ),
    '[]'::jsonb
  )
  INTO v_branch_results
  FROM branch_agg;

  WITH q_eval AS (
    SELECT
      q.subject,
      coalesce(nullif(trim(q.topic), ''), 'Genel') AS topic,
      CASE
        WHEN a.selected_option IS NULL OR trim(a.selected_option) = '' THEN 'BLANK'
        WHEN upper(a.selected_option) = upper(k.correct_option) THEN 'CORRECT'
        ELSE 'INCORRECT'
      END AS outcome
    FROM public.scholarship_exam_questions q
    JOIN public.scholarship_exam_answer_keys k ON k.question_id = q.id
    LEFT JOIN public.scholarship_exam_attempt_answers a
      ON a.attempt_id = v_attempt.id AND a.question_id = q.id
    WHERE q.question_version_id = v_attempt.question_version_id
      AND q.exam_track = v_reg.exam_track
      AND q.active = true
  ),
  topic_agg AS (
    SELECT
      subject,
      topic,
      count(*)::int AS total_questions,
      sum(CASE WHEN outcome = 'CORRECT' THEN 1 ELSE 0 END)::int AS correct_count,
      sum(CASE WHEN outcome = 'INCORRECT' THEN 1 ELSE 0 END)::int AS incorrect_count,
      sum(CASE WHEN outcome = 'BLANK' THEN 1 ELSE 0 END)::int AS blank_count
    FROM q_eval
    GROUP BY subject, topic
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'subject', subject,
        'topic', topic,
        'total_questions', total_questions,
        'correct_count', correct_count,
        'incorrect_count', incorrect_count,
        'blank_count', blank_count,
        'accuracy_pct', CASE WHEN total_questions > 0 THEN round((correct_count::numeric / total_questions::numeric) * 100) ELSE 0 END
      ) ORDER BY subject, topic
    ),
    '[]'::jsonb
  )
  INTO v_topic_results
  FROM topic_agg;

  -- Evaluate configurable candidate scholarship tier
  FOR v_tier_row IN
    SELECT elem
    FROM jsonb_array_elements(coalesce(v_exam.scholarship_tiers, '[]'::jsonb)) AS elem
    WHERE (elem ->> 'track' IS NULL OR elem ->> 'track' = '' OR elem ->> 'track' = v_reg.exam_track)
    ORDER BY coalesce((elem ->> 'min_net')::numeric, 0) DESC
  LOOP
    IF v_total_net >= coalesce((v_tier_row ->> 'min_net')::numeric, 9999) THEN
      v_tier := coalesce(v_tier_row ->> 'label', 'Burs Adayı');
      EXIT;
    END IF;
  END LOOP;

  UPDATE public.scholarship_exam_attempts
  SET attempt_status = 'SUBMITTED',
      submitted_at = coalesce(submitted_at, timezone('utc', now()))
  WHERE id = v_attempt.id;

  UPDATE public.scholarship_exam_registrations
  SET registration_status = 'COMPLETED'
  WHERE id = v_reg.id;

  INSERT INTO public.scholarship_exam_results (
    registration_id,
    attempt_id,
    source,
    correct_count,
    incorrect_count,
    blank_count,
    total_net,
    branch_results,
    topic_results,
    question_review,
    scholarship_candidate_tier,
    administrative_status,
    finalized_at
  )
  VALUES (
    v_reg.id,
    v_attempt.id,
    v_attempt.source,
    v_correct,
    v_incorrect,
    v_blank,
    v_total_net,
    v_branch_results,
    v_topic_results,
    v_question_review,
    v_tier,
    'PENDING_REVIEW',
    timezone('utc', now())
  )
  ON CONFLICT (attempt_id) DO UPDATE
    SET finalized_at = public.scholarship_exam_results.finalized_at
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public._finalize_scholarship_exam_scoring(uuid) FROM PUBLIC;

-- ----------------------------------------------------------------------------
-- 6. PUBLIC CANDIDATE SECURITY DEFINER RPCs
-- ----------------------------------------------------------------------------

-- 6.1 Public Exam Configuration
CREATE OR REPLACE FUNCTION public.get_public_exam_configuration()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exams jsonb;
BEGIN
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'slug', e.slug,
        'title', e.title,
        'description', e.description,
        'active', e.active,
        'publication_status', e.publication_status,
        'scheduled_publish_at', e.scheduled_publish_at,
        'allow_early_test_mode', e.allow_early_test_mode,
        'delivery_mode', e.delivery_mode,
        'exam_tracks', e.exam_tracks,
        'scoring_rules', e.scoring_rules,
        'scholarship_tiers', e.scholarship_tiers,
        'whatsapp_number', e.whatsapp_number,
        'sessions', coalesce((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', s.id,
              'exam_id', s.exam_id,
              'session_date', s.session_date,
              'session_time', to_char(s.session_time, 'HH24:MI'),
              'total_capacity', s.total_capacity,
              'reserved_count', s.reserved_count,
              'confirmed_count', s.confirmed_count,
              'remaining_seats', greatest(0, s.total_capacity - s.reserved_count),
              'available_tracks', s.available_tracks,
              'active', s.active,
              'registration_open', s.registration_open
            ) ORDER BY s.session_date ASC, s.session_time ASC
          )
          FROM public.scholarship_exam_sessions s
          WHERE s.exam_id = e.id AND s.active = true
        ), '[]'::jsonb)
      ) ORDER BY e.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_exams
  FROM public.scholarship_exams e
  WHERE e.active = true
    AND e.publication_status IN ('PUBLISHED','SCHEDULED','PAUSED','CLOSED');

  RETURN jsonb_build_object('ok', true, 'exams', v_exams);
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_exam_configuration() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_exam_configuration() TO anon, authenticated;

-- 6.2 Atomic Seat Reservation & Entry Ticket Generation
CREATE OR REPLACE FUNCTION public.reserve_exam_session_seat(
  p_exam_id uuid,
  p_session_id uuid,
  p_full_name text,
  p_phone text,
  p_parent_phone text,
  p_exam_track text,
  p_grade_level text,
  p_school_name text,
  p_city text,
  p_delivery_mode text DEFAULT 'ONLINE'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_exam public.scholarship_exams%ROWTYPE;
  v_session public.scholarship_exam_sessions%ROWTYPE;
  v_phone_clean text;
  v_parent_phone_clean text;
  v_exam_code text;
  v_pin text;
  v_pin_hash text;
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_is_test boolean := false;
BEGIN
  IF trim(coalesce(p_full_name, '')) = '' OR length(trim(p_full_name)) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lütfen geçerli Ad Soyad giriniz.');
  END IF;

  v_phone_clean := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  IF length(v_phone_clean) < 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lütfen geçerli bir öğrenci cep telefonu numarası giriniz.');
  END IF;

  v_parent_phone_clean := regexp_replace(coalesce(p_parent_phone, ''), '[^0-9]', '', 'g');
  IF length(v_parent_phone_clean) < 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Veli Cep Telefonu (Anne / Baba) zorunludur. Lütfen en az 10 haneli geçerli bir numara giriniz.');
  END IF;

  IF p_exam_track NOT IN ('LGS','YKS_TYT','KPSS') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Geçersiz sınav türü seçimi.');
  END IF;

  SELECT * INTO v_exam
  FROM public.scholarship_exams
  WHERE id = p_exam_id AND active = true;

  IF NOT FOUND OR v_exam.publication_status NOT IN ('PUBLISHED','SCHEDULED') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Seçilen sınav şu anda başvuruya açık değil.');
  END IF;

  -- Row-level lock prevents overbooking under 100 concurrent requests
  SELECT * INTO v_session
  FROM public.scholarship_exam_sessions
  WHERE id = p_session_id AND exam_id = p_exam_id AND active = true
  FOR UPDATE;

  IF NOT FOUND OR NOT v_session.registration_open THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Seçilen seans başvuruya kapalı.');
  END IF;

  IF v_session.reserved_count >= v_session.total_capacity THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu seansın kontenjanı dolmuştur. Lütfen başka bir seans seçiniz.');
  END IF;

  -- Prevent duplicate active registration for same phone + exam
  IF EXISTS (
    SELECT 1
    FROM public.scholarship_exam_registrations r
    WHERE r.exam_id = p_exam_id
      AND r.phone_normalized = v_phone_clean
      AND r.registration_status <> 'CANCELLED'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu telefon numarası ile bu sınava zaten kayıt yapılmış. Sınav kodunuzla giriş yapabilir veya yöneticiden destek alabilirsiniz.');
  END IF;

  v_is_test := v_exam.allow_early_test_mode AND (v_session.session_date > current_date);

  -- Generate cryptographic exam code and 6-digit access PIN
  v_exam_code := 'MHF-' || upper(substr(encode(extensions.gen_random_bytes(3), 'hex'), 1, 4))
                 || '-' || upper(substr(encode(extensions.gen_random_bytes(3), 'hex'), 1, 4));
  v_pin := lpad((abs(('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::int) % 900000 + 100000)::text, 6, '0');
  v_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf', 8));

  INSERT INTO public.scholarship_exam_registrations (
    exam_id,
    session_id,
    exam_code,
    full_name,
    phone_normalized,
    parent_phone,
    exam_track,
    grade_level,
    school_name,
    city,
    access_pin_hash,
    registration_status,
    exam_delivery_mode,
    is_test
  )
  VALUES (
    p_exam_id,
    p_session_id,
    v_exam_code,
    trim(p_full_name),
    v_phone_clean,
    v_parent_phone_clean,
    p_exam_track,
    trim(coalesce(p_grade_level, '')),
    nullif(trim(coalesce(p_school_name, '')), ''),
    trim(coalesce(p_city, '')),
    v_pin_hash,
    'CONFIRMED',
    CASE WHEN p_delivery_mode IN ('ONLINE','OMR') THEN p_delivery_mode ELSE 'ONLINE' END,
    v_is_test
  )
  RETURNING * INTO v_reg;

  UPDATE public.scholarship_exam_sessions
  SET reserved_count = reserved_count + 1,
      confirmed_count = confirmed_count + 1
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'ok', true,
    'ticket', jsonb_build_object(
      'registration_id', v_reg.id,
      'exam_id', v_exam.id,
      'exam_title', v_exam.title,
      'session_id', v_session.id,
      'session_date', v_session.session_date,
      'session_time', to_char(v_session.session_time, 'HH24:MI'),
      'exam_code', v_reg.exam_code,
      'access_pin', v_pin,
      'full_name', v_reg.full_name,
      'parent_phone', v_reg.parent_phone,
      'exam_track', v_reg.exam_track,
      'grade_level', v_reg.grade_level,
      'city', v_reg.city,
      'delivery_mode', v_reg.exam_delivery_mode,
      'remaining_seats', greatest(0, v_session.total_capacity - (v_session.reserved_count + 1)),
      'whatsapp_number', v_exam.whatsapp_number
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_exam_session_seat(uuid,uuid,text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_exam_session_seat(uuid,uuid,text,text,text,text,text,text,text,text) TO anon, authenticated;

-- 6.3 Candidate Status Lookup
CREATE OR REPLACE FUNCTION public.lookup_scholarship_exam_status(
  p_identifier text,
  p_access_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_id text := upper(trim(coalesce(p_identifier, '')));
  v_clean_phone text := regexp_replace(coalesce(p_identifier, ''), '[^0-9]', '', 'g');
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_exam public.scholarship_exams%ROWTYPE;
  v_session public.scholarship_exam_sessions%ROWTYPE;
  v_attempt public.scholarship_exam_attempts%ROWTYPE;
  v_result public.scholarship_exam_results%ROWTYPE;
BEGIN
  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations r
  WHERE (upper(r.exam_code) = v_clean_id OR (length(v_clean_phone) >= 10 AND r.phone_normalized = v_clean_phone))
    AND r.registration_status <> 'CANCELLED'
  ORDER BY r.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav kodu/telefon veya erişim PIN hatalı.');
  END IF;

  IF extensions.crypt(trim(coalesce(p_access_pin, '')), v_reg.access_pin_hash) <> v_reg.access_pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav kodu/telefon veya erişim PIN hatalı.');
  END IF;

  SELECT * INTO v_exam FROM public.scholarship_exams WHERE id = v_reg.exam_id;
  SELECT * INTO v_session FROM public.scholarship_exam_sessions WHERE id = v_reg.session_id;
  SELECT * INTO v_attempt FROM public.scholarship_exam_attempts WHERE registration_id = v_reg.id;
  SELECT * INTO v_result FROM public.scholarship_exam_results WHERE registration_id = v_reg.id;

  RETURN jsonb_build_object(
    'ok', true,
    'registration', jsonb_build_object(
      'id', v_reg.id,
      'exam_id', v_reg.exam_id,
      'exam_title', v_exam.title,
      'exam_code', v_reg.exam_code,
      'full_name', v_reg.full_name,
      'exam_track', v_reg.exam_track,
      'grade_level', v_reg.grade_level,
      'city', v_reg.city,
      'registration_status', v_reg.registration_status,
      'session_date', v_session.session_date,
      'session_time', to_char(v_session.session_time, 'HH24:MI'),
      'allow_early_test_mode', v_exam.allow_early_test_mode,
      'publication_status', v_exam.publication_status,
      'whatsapp_number', v_exam.whatsapp_number
    ),
    'attempt', CASE WHEN v_attempt.id IS NOT NULL THEN jsonb_build_object(
      'id', v_attempt.id,
      'status', v_attempt.attempt_status,
      'started_at', v_attempt.started_at,
      'deadline_at', v_attempt.deadline_at,
      'submitted_at', v_attempt.submitted_at,
      'source', v_attempt.source
    ) ELSE NULL END,
    'has_result', v_result.id IS NOT NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_scholarship_exam_status(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_scholarship_exam_status(text,text) TO anon, authenticated;

-- 6.4 Start / Resume Timed Exam (STRICTLY NO ANSWER KEYS RETURNED)
CREATE OR REPLACE FUNCTION public.start_scholarship_exam_attempt(
  p_identifier text,
  p_access_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_id text := upper(trim(coalesce(p_identifier, '')));
  v_clean_phone text := regexp_replace(coalesce(p_identifier, ''), '[^0-9]', '', 'g');
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_exam public.scholarship_exams%ROWTYPE;
  v_session public.scholarship_exam_sessions%ROWTYPE;
  v_attempt public.scholarship_exam_attempts%ROWTYPE;
  v_version_id uuid;
  v_duration_min integer := 165;
  v_session_start timestamptz;
  v_questions jsonb;
  v_saved_answers jsonb;
BEGIN
  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations r
  WHERE (upper(r.exam_code) = v_clean_id OR (length(v_clean_phone) >= 10 AND r.phone_normalized = v_clean_phone))
    AND r.registration_status <> 'CANCELLED'
  ORDER BY r.created_at DESC
  LIMIT 1;

  IF NOT FOUND OR extensions.crypt(trim(coalesce(p_access_pin, '')), v_reg.access_pin_hash) <> v_reg.access_pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav kodu/telefon veya erişim PIN hatalı.');
  END IF;

  SELECT * INTO v_exam FROM public.scholarship_exams WHERE id = v_reg.exam_id;
  SELECT * INTO v_session FROM public.scholarship_exam_sessions WHERE id = v_reg.session_id;

  IF v_exam.publication_status = 'PAUSED' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav yönetici tarafından geçici olarak duraklatılmıştır.');
  END IF;

  IF v_exam.publication_status NOT IN ('PUBLISHED') AND NOT v_exam.allow_early_test_mode THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav henüz yayına alınmamıştır.');
  END IF;

  v_session_start := (v_session.session_date::text || ' ' || v_session.session_time::text)::timestamp AT TIME ZONE 'Europe/Istanbul';
  IF NOT v_exam.allow_early_test_mode AND timezone('utc', now()) < (v_session_start - interval '15 minutes') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'session_locked', true,
      'session_date', v_session.session_date,
      'session_time', to_char(v_session.session_time, 'HH24:MI'),
      'entry_opens_at', v_session_start - interval '15 minutes',
      'server_now', timezone('utc', now()),
      'exam_title', v_exam.title,
      'full_name', v_reg.full_name,
      'error', 'Sınav oturumunuz henüz başlamadı. Seans başlangıcından 15 dakika önce giriş açılır.'
    );
  END IF;

  SELECT * INTO v_attempt
  FROM public.scholarship_exam_attempts
  WHERE registration_id = v_reg.id
  FOR UPDATE;

  IF FOUND THEN
    IF v_attempt.attempt_status = 'SUBMITTED' THEN
      RETURN jsonb_build_object(
        'ok', false,
        'already_submitted', true,
        'exam_code', v_reg.exam_code,
        'error', 'Bu kayıt için sınav zaten tamamlanmış. Sonuç Sorgula sekmesinden raporunuzu görüntüleyebilirsiniz.'
      );
    END IF;
    v_version_id := v_attempt.question_version_id;
  ELSE
    SELECT id INTO v_version_id
    FROM public.scholarship_exam_question_versions
    WHERE exam_id = v_exam.id AND version_status = 'PUBLISHED'
    ORDER BY version_number DESC
    LIMIT 1;

    IF v_version_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Bu sınav için yayımlanmış soru seti bulunamadı.');
    END IF;

    IF v_reg.exam_track = 'LGS' THEN
      v_duration_min := coalesce((v_exam.exam_tracks -> 'LGS' ->> 'durationMinutes')::integer, 155);
    ELSIF v_reg.exam_track = 'KPSS' THEN
      v_duration_min := coalesce((v_exam.exam_tracks -> 'KPSS' ->> 'durationMinutes')::integer, 130);
    ELSE
      v_duration_min := coalesce((v_exam.exam_tracks -> 'YKS_TYT' ->> 'durationMinutes')::integer, 165);
    END IF;

    INSERT INTO public.scholarship_exam_attempts (
      registration_id,
      question_version_id,
      started_at,
      deadline_at,
      attempt_status,
      source,
      is_test
    )
    VALUES (
      v_reg.id,
      v_version_id,
      timezone('utc', now()),
      timezone('utc', now()) + make_interval(mins => v_duration_min),
      'IN_PROGRESS',
      'ONLINE',
      v_reg.is_test OR v_exam.allow_early_test_mode
    )
    RETURNING * INTO v_attempt;
  END IF;

  -- Strictly returns questions & options WITHOUT correct_option or explanation
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'question_order', q.question_order,
        'exam_track', q.exam_track,
        'subject', q.subject,
        'topic', q.topic,
        'question_text', q.question_text,
        'asset_metadata', q.asset_metadata,
        'options', coalesce((
          SELECT jsonb_agg(
            jsonb_build_object(
              'option_label', o.option_label,
              'option_text', o.option_text,
              'option_asset_path', o.option_asset_path,
              'display_order', o.display_order
            ) ORDER BY o.display_order ASC
          )
          FROM public.scholarship_exam_question_options o
          WHERE o.question_id = q.id
        ), '[]'::jsonb)
      ) ORDER BY q.question_order ASC
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM public.scholarship_exam_questions q
  WHERE q.question_version_id = v_version_id
    AND q.exam_track = v_reg.exam_track
    AND q.active = true;

  SELECT coalesce(
    jsonb_object_agg(
      a.question_id::text,
      jsonb_build_object('selected_option', a.selected_option, 'is_flagged', a.is_flagged)
    ),
    '{}'::jsonb
  )
  INTO v_saved_answers
  FROM public.scholarship_exam_attempt_answers a
  WHERE a.attempt_id = v_attempt.id;

  RETURN jsonb_build_object(
    'ok', true,
    'attempt', jsonb_build_object(
      'attempt_id', v_attempt.id,
      'registration_id', v_reg.id,
      'exam_id', v_exam.id,
      'exam_title', v_exam.title,
      'exam_code', v_reg.exam_code,
      'full_name', v_reg.full_name,
      'exam_track', v_reg.exam_track,
      'started_at', v_attempt.started_at,
      'deadline_at', v_attempt.deadline_at,
      'server_now', timezone('utc', now()),
      'tab_switch_count', v_attempt.tab_switch_count,
      'is_test', v_attempt.is_test,
      'whatsapp_number', v_exam.whatsapp_number
    ),
    'questions', v_questions,
    'saved_answers', v_saved_answers
  );
END;
$$;

REVOKE ALL ON FUNCTION public.start_scholarship_exam_attempt(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_scholarship_exam_attempt(text,text) TO anon, authenticated;

-- 6.5 Idempotent Batched Progress Save
CREATE OR REPLACE FUNCTION public.save_scholarship_exam_progress(
  p_exam_code text,
  p_access_pin text,
  p_answers jsonb,
  p_tab_switch_count integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_attempt public.scholarship_exam_attempts%ROWTYPE;
  v_item jsonb;
  v_qid uuid;
  v_opt text;
  v_flag boolean;
BEGIN
  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations
  WHERE upper(exam_code) = upper(trim(coalesce(p_exam_code, '')))
  LIMIT 1;

  IF NOT FOUND OR extensions.crypt(trim(coalesce(p_access_pin, '')), v_reg.access_pin_hash) <> v_reg.access_pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz sınav oturumu.');
  END IF;

  SELECT * INTO v_attempt
  FROM public.scholarship_exam_attempts
  WHERE registration_id = v_reg.id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Aktif sınav oturumu bulunamadı.');
  END IF;

  IF v_attempt.attempt_status = 'SUBMITTED' THEN
    RETURN jsonb_build_object('ok', false, 'already_submitted', true, 'error', 'Sınav zaten teslim edilmiştir.');
  END IF;

  -- Grace window of 90 seconds after deadline for late network flush
  IF timezone('utc', now()) > (v_attempt.deadline_at + interval '90 seconds') THEN
    RETURN jsonb_build_object('ok', false, 'expired', true, 'error', 'Sınav süresi dolmuştur.');
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_answers, '[]'::jsonb))
  LOOP
    v_qid := (v_item ->> 'question_id')::uuid;
    v_opt := nullif(upper(trim(coalesce(v_item ->> 'selected_option', ''))), '');
    v_flag := coalesce((v_item ->> 'is_flagged')::boolean, false);

    IF v_opt IS NOT NULL AND v_opt NOT IN ('A','B','C','D','E') THEN
      v_opt := NULL;
    END IF;

    INSERT INTO public.scholarship_exam_attempt_answers (
      attempt_id, question_id, selected_option, is_flagged, last_saved_at
    )
    VALUES (
      v_attempt.id, v_qid, v_opt, v_flag, timezone('utc', now())
    )
    ON CONFLICT (attempt_id, question_id) DO UPDATE
      SET selected_option = EXCLUDED.selected_option,
          is_flagged = EXCLUDED.is_flagged,
          last_saved_at = timezone('utc', now());
  END LOOP;

  UPDATE public.scholarship_exam_attempts
  SET tab_switch_count = greatest(tab_switch_count, coalesce(p_tab_switch_count, 0))
  WHERE id = v_attempt.id;

  RETURN jsonb_build_object(
    'ok', true,
    'saved_at', timezone('utc', now())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_scholarship_exam_progress(text,text,jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_scholarship_exam_progress(text,text,jsonb,integer) TO anon, authenticated;

-- 6.6 Authoritative Server-Side Exam Submission & Scoring
CREATE OR REPLACE FUNCTION public.submit_scholarship_exam_attempt(
  p_exam_code text,
  p_access_pin text,
  p_answers jsonb DEFAULT '[]'::jsonb,
  p_tab_switch_count integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_save_res jsonb;
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_attempt public.scholarship_exam_attempts%ROWTYPE;
  v_result public.scholarship_exam_results%ROWTYPE;
  v_exam public.scholarship_exams%ROWTYPE;
BEGIN
  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations
  WHERE upper(exam_code) = upper(trim(coalesce(p_exam_code, '')))
  LIMIT 1;

  IF NOT FOUND OR extensions.crypt(trim(coalesce(p_access_pin, '')), v_reg.access_pin_hash) <> v_reg.access_pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz sınav teslimi.');
  END IF;

  SELECT * INTO v_attempt
  FROM public.scholarship_exam_attempts
  WHERE registration_id = v_reg.id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Aktif sınav oturumu bulunamadı.');
  END IF;

  IF v_attempt.attempt_status <> 'SUBMITTED' AND jsonb_array_length(coalesce(p_answers, '[]'::jsonb)) > 0 THEN
    v_save_res := public.save_scholarship_exam_progress(p_exam_code, p_access_pin, p_answers, p_tab_switch_count);
  END IF;

  v_result := public._finalize_scholarship_exam_scoring(v_attempt.id);
  SELECT * INTO v_exam FROM public.scholarship_exams WHERE id = v_reg.exam_id;

  RETURN jsonb_build_object(
    'ok', true,
    'result', jsonb_build_object(
      'result_id', v_result.id,
      'exam_title', v_exam.title,
      'exam_code', v_reg.exam_code,
      'full_name', v_reg.full_name,
      'exam_track', v_reg.exam_track,
      'grade_level', v_reg.grade_level,
      'city', v_reg.city,
      'source', v_result.source,
      'correct_count', v_result.correct_count,
      'incorrect_count', v_result.incorrect_count,
      'blank_count', v_result.blank_count,
      'total_net', v_result.total_net,
      'branch_results', v_result.branch_results,
      'topic_results', v_result.topic_results,
      'question_review', v_result.question_review,
      'scholarship_candidate_tier', v_result.scholarship_candidate_tier,
      'administrative_status', v_result.administrative_status,
      'finalized_at', v_result.finalized_at,
      'whatsapp_number', v_exam.whatsapp_number
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_scholarship_exam_attempt(text,text,jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_scholarship_exam_attempt(text,text,jsonb,integer) TO anon, authenticated;

-- 6.7 Private Exam Result Lookup
CREATE OR REPLACE FUNCTION public.get_private_exam_result(
  p_exam_code text,
  p_access_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_id text := upper(trim(coalesce(p_exam_code, '')));
  v_clean_phone text := regexp_replace(coalesce(p_exam_code, ''), '[^0-9]', '', 'g');
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_result public.scholarship_exam_results%ROWTYPE;
  v_exam public.scholarship_exams%ROWTYPE;
BEGIN
  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations r
  WHERE (upper(r.exam_code) = v_clean_id OR (length(v_clean_phone) >= 10 AND r.phone_normalized = v_clean_phone))
    AND r.registration_status <> 'CANCELLED'
  ORDER BY r.created_at DESC
  LIMIT 1;

  IF NOT FOUND OR extensions.crypt(trim(coalesce(p_access_pin, '')), v_reg.access_pin_hash) <> v_reg.access_pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav kodu/telefon veya erişim PIN hatalı.');
  END IF;

  SELECT * INTO v_result FROM public.scholarship_exam_results WHERE registration_id = v_reg.id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu kayıt için henüz kesinleşmiş sınav sonucu bulunmuyor.');
  END IF;

  SELECT * INTO v_exam FROM public.scholarship_exams WHERE id = v_reg.exam_id;

  RETURN jsonb_build_object(
    'ok', true,
    'result', jsonb_build_object(
      'result_id', v_result.id,
      'exam_title', v_exam.title,
      'exam_code', v_reg.exam_code,
      'full_name', v_reg.full_name,
      'exam_track', v_reg.exam_track,
      'grade_level', v_reg.grade_level,
      'city', v_reg.city,
      'source', v_result.source,
      'correct_count', v_result.correct_count,
      'incorrect_count', v_result.incorrect_count,
      'blank_count', v_result.blank_count,
      'total_net', v_result.total_net,
      'branch_results', v_result.branch_results,
      'topic_results', v_result.topic_results,
      'question_review', v_result.question_review,
      'scholarship_candidate_tier', v_result.scholarship_candidate_tier,
      'administrative_status', v_result.administrative_status,
      'finalized_at', v_result.finalized_at,
      'whatsapp_number', v_exam.whatsapp_number
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_private_exam_result(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_private_exam_result(text,text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. SUPER ADMIN SECURITY DEFINER RPCs (mahfaza.co@gmail.com ONLY)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_publish_exam_version(
  p_exam_id uuid,
  p_version_id uuid,
  p_reason text DEFAULT 'Yeni soru sürümü yayımlandı'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_mahfaza_super_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz işlem: Süper Yönetici yetkisi gerekir.');
  END IF;

  UPDATE public.scholarship_exam_question_versions
  SET version_status = 'ARCHIVED'
  WHERE exam_id = p_exam_id AND version_status = 'PUBLISHED' AND id <> p_version_id;

  UPDATE public.scholarship_exam_question_versions
  SET version_status = 'PUBLISHED', published_at = timezone('utc', now())
  WHERE id = p_version_id AND exam_id = p_exam_id;

  INSERT INTO public.scholarship_exam_audit_logs (actor_email, action, target_type, target_id, reason)
  VALUES ('mahfaza.co@gmail.com', 'PUBLISH_QUESTION_VERSION', 'question_version', p_version_id::text, coalesce(p_reason, ''));

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_publish_exam_version(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_publish_exam_version(uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_pause_exam(
  p_exam_id uuid,
  p_status text,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_mahfaza_super_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz işlem.');
  END IF;
  IF p_status NOT IN ('DRAFT','READY','SCHEDULED','PUBLISHED','PAUSED','CLOSED','ARCHIVED') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Geçersiz yayın durumu.');
  END IF;

  UPDATE public.scholarship_exams
  SET publication_status = p_status
  WHERE id = p_exam_id;

  INSERT INTO public.scholarship_exam_audit_logs (actor_email, action, target_type, target_id, reason, payload)
  VALUES ('mahfaza.co@gmail.com', 'UPDATE_PUBLICATION_STATUS', 'exam', p_exam_id::text, coalesce(p_reason, ''), jsonb_build_object('status', p_status));

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_pause_exam(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_pause_exam(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reset_exam_attempt(
  p_registration_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_mahfaza_super_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz işlem.');
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sınav hakkı sıfırlama için sebep yazılması zorunludur.');
  END IF;

  DELETE FROM public.scholarship_exam_results WHERE registration_id = p_registration_id;
  DELETE FROM public.scholarship_exam_attempts WHERE registration_id = p_registration_id;

  UPDATE public.scholarship_exam_registrations
  SET registration_status = 'CONFIRMED'
  WHERE id = p_registration_id;

  INSERT INTO public.scholarship_exam_audit_logs (actor_email, action, target_type, target_id, reason)
  VALUES ('mahfaza.co@gmail.com', 'RESET_EXAM_ATTEMPT', 'registration', p_registration_id::text, trim(p_reason));

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_exam_attempt(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_exam_attempt(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_regenerate_candidate_pin(
  p_registration_id uuid,
  p_reason text DEFAULT 'Aday PIN yenileme talebi'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_pin text;
  v_new_hash text;
  v_exam_code text;
BEGIN
  IF NOT public.is_mahfaza_super_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz işlem.');
  END IF;

  v_new_pin := lpad((abs(('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::int) % 900000 + 100000)::text, 6, '0');
  v_new_hash := extensions.crypt(v_new_pin, extensions.gen_salt('bf', 8));

  UPDATE public.scholarship_exam_registrations
  SET access_pin_hash = v_new_hash
  WHERE id = p_registration_id
  RETURNING exam_code INTO v_exam_code;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Aday kaydı bulunamadı.');
  END IF;

  INSERT INTO public.scholarship_exam_audit_logs (actor_email, action, target_type, target_id, reason, payload)
  VALUES ('mahfaza.co@gmail.com', 'REGENERATE_PIN', 'registration', p_registration_id::text, coalesce(p_reason, 'PIN yenilendi'), jsonb_build_object('exam_code', v_exam_code));

  RETURN jsonb_build_object('ok', true, 'exam_code', v_exam_code, 'new_pin', v_new_pin);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_regenerate_candidate_pin(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_regenerate_candidate_pin(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_score_omr_sheet(
  p_sheet_id uuid,
  p_registration_id uuid,
  p_answers jsonb,
  p_reason text DEFAULT 'Optik form doğrulandı ve puanlandı'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reg public.scholarship_exam_registrations%ROWTYPE;
  v_existing_attempt public.scholarship_exam_attempts%ROWTYPE;
  v_version_id uuid;
  v_attempt_id uuid;
  v_item jsonb;
  v_q_order integer;
  v_opt text;
  v_qid uuid;
  v_result public.scholarship_exam_results%ROWTYPE;
BEGIN
  IF NOT public.is_mahfaza_super_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz işlem.');
  END IF;

  SELECT * INTO v_reg
  FROM public.scholarship_exam_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Eşleşen aday kaydı bulunamadı.');
  END IF;

  -- Prevent duplicate Online + OMR attempts for the same registration
  SELECT * INTO v_existing_attempt
  FROM public.scholarship_exam_attempts
  WHERE registration_id = p_registration_id;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu adayın zaten tamamlanmış/aktif bir sınav kaydı var (' || v_existing_attempt.source || '). Çift puanlama engellendi.');
  END IF;

  SELECT id INTO v_version_id
  FROM public.scholarship_exam_question_versions
  WHERE exam_id = v_reg.exam_id AND version_status = 'PUBLISHED'
  ORDER BY version_number DESC
  LIMIT 1;

  IF v_version_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yayımlanmış soru sürümü bulunamadı.');
  END IF;

  INSERT INTO public.scholarship_exam_attempts (
    registration_id,
    question_version_id,
    started_at,
    deadline_at,
    submitted_at,
    attempt_status,
    source,
    is_test
  )
  VALUES (
    v_reg.id,
    v_version_id,
    timezone('utc', now()),
    timezone('utc', now()),
    timezone('utc', now()),
    'SUBMITTED',
    'OMR',
    v_reg.is_test
  )
  RETURNING id INTO v_attempt_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_answers, '[]'::jsonb))
  LOOP
    v_q_order := (v_item ->> 'question_order')::integer;
    v_opt := nullif(upper(trim(coalesce(v_item ->> 'selected_option', ''))), '');
    IF v_opt IS NOT NULL AND v_opt NOT IN ('A','B','C','D','E') THEN
      v_opt := NULL;
    END IF;

    SELECT id INTO v_qid
    FROM public.scholarship_exam_questions
    WHERE question_version_id = v_version_id
      AND exam_track = v_reg.exam_track
      AND question_order = v_q_order
    LIMIT 1;

    IF v_qid IS NOT NULL THEN
      INSERT INTO public.scholarship_exam_attempt_answers (attempt_id, question_id, selected_option, is_flagged)
      VALUES (v_attempt_id, v_qid, v_opt, false)
      ON CONFLICT (attempt_id, question_id) DO UPDATE
        SET selected_option = EXCLUDED.selected_option,
            last_saved_at = timezone('utc', now());
    END IF;
  END LOOP;

  v_result := public._finalize_scholarship_exam_scoring(v_attempt_id);

  IF p_sheet_id IS NOT NULL THEN
    UPDATE public.omr_scanned_sheets
    SET registration_id = v_reg.id,
        status = 'SCORED'
    WHERE id = p_sheet_id;
  END IF;

  INSERT INTO public.scholarship_exam_audit_logs (actor_email, action, target_type, target_id, reason, payload)
  VALUES (
    'mahfaza.co@gmail.com',
    'SCORE_OMR_SHEET',
    'omr_sheet',
    coalesce(p_sheet_id::text, v_reg.id::text),
    coalesce(p_reason, 'Optik form puanlandı'),
    jsonb_build_object('registration_id', v_reg.id, 'total_net', v_result.total_net)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'result_id', v_result.id,
    'total_net', v_result.total_net,
    'correct_count', v_result.correct_count,
    'incorrect_count', v_result.incorrect_count,
    'blank_count', v_result.blank_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_score_omr_sheet(uuid,uuid,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_score_omr_sheet(uuid,uuid,jsonb,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_scholarship_status(
  p_result_id uuid,
  p_administrative_status text,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_mahfaza_super_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yetkisiz işlem.');
  END IF;
  IF p_administrative_status NOT IN ('PENDING_REVIEW','APPROVED','WAITLISTED','DECLINED','CONTACTED') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Geçersiz burs onay durumu.');
  END IF;

  UPDATE public.scholarship_exam_results
  SET administrative_status = p_administrative_status
  WHERE id = p_result_id;

  INSERT INTO public.scholarship_exam_audit_logs (actor_email, action, target_type, target_id, reason, payload)
  VALUES (
    'mahfaza.co@gmail.com',
    'UPDATE_SCHOLARSHIP_STATUS',
    'result',
    p_result_id::text,
    coalesce(p_reason, ''),
    jsonb_build_object('administrative_status', p_administrative_status)
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_scholarship_status(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_scholarship_status(uuid,text,text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. IDEMPOTENT STARTER SEED (1 ACTIVE EXAM + 2 SESSIONS + 5 STARTER QUESTIONS PER TRACK)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_exam_id uuid;
  v_version_id uuid;
  v_qid uuid;
BEGIN
  INSERT INTO public.scholarship_exams (
    slug,
    title,
    description,
    active,
    publication_status,
    allow_early_test_mode,
    delivery_mode,
    exam_tracks,
    scoring_rules,
    scholarship_tiers,
    whatsapp_number
  )
  VALUES (
    'mahfaza-genel-deneme',
    'Mahfaza Türkiye Geneli Seviye Tespit & Bursluluk Denemesi',
    'LGS, YKS-TYT ve KPSS adayları için 360° branş ve kazanım analizli online ve optik destekli genel deneme sınavı.',
    true,
    'PUBLISHED',
    false,
    'MIXED',
    '{
      "LGS": {"track":"LGS","label":"LGS (8. Sınıf)","shortLabel":"LGS","questionCount":90,"durationMinutes":155,"optionCount":4,"wrongPenaltyDivisor":3,"subjects":[{"name":"Türkçe","count":20},{"name":"T.C. İnkılap Tarihi ve Atatürkçülük","count":10},{"name":"Din Kültürü ve Ahlak Bilgisi","count":10},{"name":"İngilizce","count":10},{"name":"Matematik","count":20},{"name":"Fen Bilimleri","count":20}]},
      "YKS_TYT": {"track":"YKS_TYT","label":"YKS-TYT","shortLabel":"YKS-TYT","questionCount":120,"durationMinutes":165,"optionCount":5,"wrongPenaltyDivisor":4,"subjects":[{"name":"Türkçe","count":40},{"name":"Sosyal Bilimler","count":20},{"name":"Temel Matematik","count":40},{"name":"Fen Bilimleri","count":20}]},
      "KPSS": {"track":"KPSS","label":"KPSS Genel Yetenek & Kültür","shortLabel":"KPSS","questionCount":120,"durationMinutes":130,"optionCount":5,"wrongPenaltyDivisor":4,"subjects":[{"name":"Türkçe","count":30},{"name":"Matematik","count":30},{"name":"Tarih","count":27},{"name":"Coğrafya","count":18},{"name":"Vatandaşlık","count":9},{"name":"Güncel Bilgiler","count":6}]}
    }'::jsonb,
    '{
      "LGS": {"wrongPenaltyDivisor": 3},
      "YKS_TYT": {"wrongPenaltyDivisor": 4},
      "KPSS": {"wrongPenaltyDivisor": 4}
    }'::jsonb,
    '[
      {"track":"LGS","min_net":72,"label":"%50 Başarı Bursu Adayı"},
      {"track":"LGS","min_net":58,"label":"%30 Başarı Bursu Adayı"},
      {"track":"LGS","min_net":45,"label":"%15 Teşvik Bursu Adayı"},
      {"track":"YKS_TYT","min_net":90,"label":"%50 Başarı Bursu Adayı"},
      {"track":"YKS_TYT","min_net":72,"label":"%30 Başarı Bursu Adayı"},
      {"track":"YKS_TYT","min_net":54,"label":"%15 Teşvik Bursu Adayı"},
      {"track":"KPSS","min_net":90,"label":"%50 Başarı Bursu Adayı"},
      {"track":"KPSS","min_net":72,"label":"%30 Başarı Bursu Adayı"},
      {"track":"KPSS","min_net":54,"label":"%15 Teşvik Bursu Adayı"}
    ]'::jsonb,
    '905539879931'
  )
  ON CONFLICT (slug) DO NOTHING;

  SELECT id INTO v_exam_id FROM public.scholarship_exams WHERE slug = 'mahfaza-genel-deneme' LIMIT 1;

  IF v_exam_id IS NOT NULL THEN
    -- Seed 2 upcoming sessions if none exist yet
    IF NOT EXISTS (SELECT 1 FROM public.scholarship_exam_sessions WHERE exam_id = v_exam_id) THEN
      INSERT INTO public.scholarship_exam_sessions (exam_id, session_date, session_time, total_capacity, available_tracks, active, registration_open)
      VALUES
        (v_exam_id, current_date + interval '7 days', '10:00', 100, '["LGS","YKS_TYT","KPSS"]'::jsonb, true, true),
        (v_exam_id, current_date + interval '8 days', '14:00', 100, '["LGS","YKS_TYT","KPSS"]'::jsonb, true, true);
    END IF;

    -- Seed Version 1
    INSERT INTO public.scholarship_exam_question_versions (exam_id, version_number, version_status, published_at)
    VALUES (v_exam_id, 1, 'PUBLISHED', timezone('utc', now()))
    ON CONFLICT (exam_id, version_number) DO NOTHING;

    SELECT id INTO v_version_id
    FROM public.scholarship_exam_question_versions
    WHERE exam_id = v_exam_id AND version_number = 1;

    -- Seed 5 starter questions per track if Version 1 has no questions yet
    IF v_version_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.scholarship_exam_questions WHERE question_version_id = v_version_id
    ) THEN
      -- ==================== LGS STARTER (5 QUESTIONS, 4 OPTIONS) ====================
      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'LGS', 'Türkçe', 'Paragrafta Ana Düşünce', 'Metnin ana fikrini belirler.', 1,
        'Başarılı bir öğrenme süreci, yalnızca saatlerce masada oturmakla değil; dikkatli planlama, düzenli tekrar ve yapılan hataları analiz etme alışkanlığıyla kurulur. Bu parçada asıl vurgulanmak istenen aşağıdakilerden hangisidir?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Uzun süre çalışmak tek başına yeterlidir.',1),
        (v_qid,'B','Verimli öğrenme planlama, tekrar ve hata analizi gerektirir.',2),
        (v_qid,'C','Sadece sınav haftasında çalışmak başarı getirir.',3),
        (v_qid,'D','Hata yapan öğrenciler tekrar yapmamalıdır.',4);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'B','Parçada planlama, düzenli tekrar ve hata analizinin öğrenmedeki temel rolü vurgulanmaktadır.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'LGS', 'Türkçe', 'Fiilimsiler', 'Cümledeki fiilimsi türünü ayırt eder.', 2,
        '"Sabah erken kalkıp çalıştığında soruları daha hızlı çözdüğünü fark etti." cümlesinde sırasıyla hangi fiilimsi türleri bulunmaktadır?', 'MEDIUM')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Zarf-fiil, zarf-fiil, sıfat-fiil',1),
        (v_qid,'B','İsim-fiil, sıfat-fiil, zarf-fiil',2),
        (v_qid,'C','Sıfat-fiil, isim-fiil, zarf-fiil',3),
        (v_qid,'D','Zarf-fiil, isim-fiil, sıfat-fiil',4);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'A','"kalkıp" (-ıp zarf-fiil), "çalıştığında" (-dığında zarf-fiil), "çözdüğünü" (-dük sıfat-fiil).');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'LGS', 'Matematik', 'Üslü İfadeler', 'Üslü ifadelerde çarpma ve bölme işlemlerini yapar.', 3,
        '2^6 × 4^2 / 8^2 işleminin sonucu aşağıdakilerden hangisidir?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','8',1),(v_qid,'B','16',2),(v_qid,'C','32',3),(v_qid,'D','64',4);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'B','2^6 × 2^4 / 2^6 = 2^4 = 16.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'LGS', 'Matematik', 'Kareköklü İfadeler', 'Kareköklü sayılarda toplama ve çıkarma yapar.', 4,
        '√75 + √27 - √12 işleminin sonucu kaçtır?', 'MEDIUM')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','4√3',1),(v_qid,'B','5√3',2),(v_qid,'C','6√3',3),(v_qid,'D','8√3',4);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'C','5√3 + 3√3 - 2√3 = 6√3.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'LGS', 'Fen Bilimleri', 'DNA ve Genetik Kod', 'DNA nükleotid eşleşmesini açıklar.', 5,
        'Sağlıklı bir DNA molekülünün birinci zincirinde 120 Adenin ve 80 Guanin nükleotidi bulunmaktadır. Karşısındaki ikinci zincirde toplam kaç adet Timin ve Sitozin nükleotidi bulunur?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','120',1),(v_qid,'B','160',2),(v_qid,'C','200',3),(v_qid,'D','240',4);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'C','Adenin karşısına 120 Timin, Guanin karşısına 80 Sitozin gelir: 120 + 80 = 200.');

      -- ==================== YKS-TYT STARTER (5 QUESTIONS, 5 OPTIONS) ====================
      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'YKS_TYT', 'Türkçe', 'Sözcükte Anlam', 'Bağlama göre sözcük anlamını belirler.', 1,
        '"Eleştirmen, yazarın son romanındaki dili oldukça duru bulduğunu belirtti." cümlesindeki "duru" sözcüğü hangi anlamda kullanılmıştır?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Gereksiz sözcüklerden arınmış, akıcı ve yalın',1),
        (v_qid,'B','Bilinmeyen terimlerle dolu',2),
        (v_qid,'C','Abartılı benzetmeler içeren',3),
        (v_qid,'D','Yalnızca kısa cümlelerden oluşan',4),
        (v_qid,'E','Duygusal yoğunluğu yüksek',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'A','Anlatım ilkelerinden duruluk, gereksiz sözcük bulunmaması ve yalın anlatım demektir.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'YKS_TYT', 'Matematik', 'Oran ve Orantı', 'Günlük hayat problemlerini oran-orantı ile çözer.', 2,
        'Bir öğrenci sabit hızla 45 dakikada 30 matematik sorusu çözmektedir. Aynı hızla 75 dakikada kaç soru çözer?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','40',1),(v_qid,'B','45',2),(v_qid,'C','50',3),(v_qid,'D','55',4),(v_qid,'E','60',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'C','Doğru orantı: (30 × 75) / 45 = 50 soru.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'YKS_TYT', 'Matematik', 'Fonksiyonlar', 'Doğrusal fonksiyon değerini hesaplar.', 3,
        'f(2x - 1) = 4x + 5 olduğuna göre f(5) değeri kaçtır?', 'MEDIUM')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','13',1),(v_qid,'B','15',2),(v_qid,'C','17',3),(v_qid,'D','19',4),(v_qid,'E','21',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'C','2x - 1 = 5 ise x = 3; f(5) = 4(3) + 5 = 17.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'YKS_TYT', 'Fen Bilimleri', 'Madde ve Özellikleri', 'Özkütle hesaplamaları yapar.', 4,
        'Kütlesi 240 gram ve hacmi 80 cm³ olan homojen bir sıvının özkütlesi kaç g/cm³ olur?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','1,5',1),(v_qid,'B','2',2),(v_qid,'C','2,5',3),(v_qid,'D','3',4),(v_qid,'E','4',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'D','d = m / V = 240 / 80 = 3 g/cm³.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'YKS_TYT', 'Sosyal Bilimler', 'Türkiye Coğrafyası', 'Türkiye iklim tiplerini ayırt eder.', 5,
        'Yazları sıcak ve kurak, kışları ılık ve yağışlı geçen; doğal bitki örtüsü maki olan iklim tipi Türkiye''de en belirgin hangi kıyılarda görülür?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Doğu Karadeniz',1),
        (v_qid,'B','Akdeniz ve Ege',2),
        (v_qid,'C','Erzurum-Kars Platosu',3),
        (v_qid,'D','İç Anadolu',4),
        (v_qid,'E','Batı Karadeniz İç Kesimleri',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'B','Akdeniz iklimi Türkiye''de özellikle Akdeniz ve Ege kıyılarında etkilidir.');

      -- ==================== KPSS STARTER (5 QUESTIONS, 5 OPTIONS) ====================
      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'KPSS', 'Türkçe', 'Yazım Kuralları', 'Birleşik sözcüklerin yazımını ayırt eder.', 1,
        'Aşağıdaki cümlelerin hangisinde "ki" bağlacının yazımı doğrudur?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Anladımki düzenli tekrar en etkili yöntemdir.',1),
        (v_qid,'B','Öyle hızlı çalıştı ki tüm konuları bitirdi.',2),
        (v_qid,'C','Masada ki kitapları kütüphaneye kaldırdı.',3),
        (v_qid,'D','Dün ki deneme sonuçları açıklandı.',4),
        (v_qid,'E','Belli ki bu yılki sınavda ki sorular özgündü.',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'B','"çalıştı ki" bağlaç olduğu için ayrı yazılır; diğer seçeneklerde yazım yanlışı vardır.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'KPSS', 'Matematik', 'Yüzde Problemleri', 'İndirim ve zam problemlerini çözer.', 2,
        'Etiket fiyatı 400 TL olan bir kaynak setine önce %20 indirim, ardından indirimli fiyat üzerinden %10 ek indirim uygulanırsa son fiyat kaç TL olur?', 'MEDIUM')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','280',1),(v_qid,'B','288',2),(v_qid,'C','296',3),(v_qid,'D','300',4),(v_qid,'E','312',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'B','400 × 0,80 = 320 TL; 320 × 0,90 = 288 TL.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'KPSS', 'Genel Kültür', 'Tarih', 'Kurtuluş Savaşı kongrelerini kavrar.', 3,
        'Millî sınırlar içinde vatanın bir bütün olduğu ve parçalanamayacağı ilk kez aşağıdaki gelişmelerin hangisinde ifade edilmiştir?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Erzurum Kongresi',1),
        (v_qid,'B','Lozan Barış Antlaşması',2),
        (v_qid,'C','Mudanya Ateşkes Antlaşması',3),
        (v_qid,'D','Sakarya Meydan Muharebesi',4),
        (v_qid,'E','Londra Konferansı',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'A','Millî sınırlardan ilk kez Erzurum Kongresi kararlarında söz edilmiştir.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'KPSS', 'Genel Kültür', 'Coğrafya', 'Türkiye yer şekillerini bilir.', 4,
        'Türkiye''nin en yüksek dağı olan Ağrı Dağı aşağıdaki oluşum türlerinden hangisine örnektir?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Kıvrım dağı',1),
        (v_qid,'B','Kırık (Horst) dağı',2),
        (v_qid,'C','Volkanik dağ',3),
        (v_qid,'D','Karstik plato',4),
        (v_qid,'E','Delta ovası',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'C','Ağrı Dağı Doğu Anadolu''da yer alan sönmüş bir volkanik dağdır.');

      INSERT INTO public.scholarship_exam_questions (exam_id, question_version_id, exam_track, subject, topic, learning_outcome, question_order, question_text, difficulty)
      VALUES (v_exam_id, v_version_id, 'KPSS', 'Genel Kültür', 'Vatandaşlık', 'Temel anayasa organlarını tanır.', 5,
        '1982 Anayasası''na göre yasama yetkisi Türk Milleti adına aşağıdakilerden hangisine aittir?', 'EASY')
      RETURNING id INTO v_qid;
      INSERT INTO public.scholarship_exam_question_options (question_id, option_label, option_text, display_order) VALUES
        (v_qid,'A','Anayasa Mahkemesi',1),
        (v_qid,'B','Danıştay',2),
        (v_qid,'C','Türkiye Büyük Millet Meclisi',3),
        (v_qid,'D','Sayıştay',4),
        (v_qid,'E','Yargıtay',5);
      INSERT INTO public.scholarship_exam_answer_keys (question_id, correct_option, explanation)
      VALUES (v_qid,'C','1982 Anayasası Madde 7 uyarınca yasama yetkisi TBMM''ye aittir ve devredilemez.');
    END IF;
  END IF;
END $$;
