-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 03 SUPABASE VERİTABANI & STORAGE KURULUM BETİĞİ
-- ============================================================================
-- Özellikler:
--   * Tamamen idempotent (tek seferde veya tekrar tekrar hatasız çalıştırılabilir)
--   * Yalnızca 'student' ve 'coach' rolleri
--   * Frekans için yorum (comments) ve DM tablosu KESİNLİKLE oluşturulmaz
--   * Koça özel veli görüşme notları (meetings.private_note) RLS ile öğrenciden gizlidir
--   * xp_transactions(user_id, action_key) ve daily_question_answers(question_id, student_id)
--     üzerinde mükerrer XP/ödül engelleyen UNIQUE kısıtlamaları bulunur
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. ORTAK YARDIMCI FONKSİYONLAR
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES TABLOSU VE AUTH TRIGGER
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'coach')),
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name text NOT NULL DEFAULT '',
  username text UNIQUE,
  bio text DEFAULT '',
  avatar_url text,
  cover_url text,
  email text,
  title text,
  student_number text,
  grade_level text,
  exam_type text NOT NULL DEFAULT 'YKS' CHECK (exam_type IN ('YKS', 'LGS', 'KPSS')),
  ayt_field text CHECK (ayt_field IS NULL OR ayt_field IN ('sayisal', 'esit_agirlik', 'sozel', 'dil')),
  target_university text DEFAULT '',
  target_department text DEFAULT '',
  target_score text DEFAULT '',
  xp int NOT NULL DEFAULT 0 CHECK (xp >= 0),
  earned_xp_total int NOT NULL DEFAULT 0 CHECK (earned_xp_total >= 0),
  blocked_xp int NOT NULL DEFAULT 0 CHECK (blocked_xp >= 0),
  weekly_xp int NOT NULL DEFAULT 0 CHECK (weekly_xp >= 0),
  gold int NOT NULL DEFAULT 0 CHECK (gold >= 0),
  streak_days int NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
  league text NOT NULL DEFAULT 'Bronz',
  next_league_xp int NOT NULL DEFAULT 5000,
  visibility jsonb NOT NULL DEFAULT '{"show_target": true, "show_stats": true, "show_activity_on_frekans": true}'::jsonb,
  specialties jsonb NOT NULL DEFAULT '[]'::jsonb,
  education text DEFAULT '',
  working_hours text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_coach_id ON public.profiles(coach_id);
CREATE INDEX IF NOT EXISTS idx_profiles_weekly_xp ON public.profiles(weekly_xp DESC);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_exam_type text;
  v_full_name text;
  v_username text;
  v_ayt_field text;
BEGIN
  v_role := CASE
    WHEN COALESCE(new.raw_user_meta_data->>'role', 'student') = 'coach' THEN 'coach'
    ELSE 'student'
  END;

  v_exam_type := CASE
    WHEN COALESCE(new.raw_user_meta_data->>'exam_type', 'YKS') IN ('YKS', 'LGS', 'KPSS')
      THEN new.raw_user_meta_data->>'exam_type'
    ELSE 'YKS'
  END;

  v_ayt_field := CASE
    WHEN new.raw_user_meta_data->>'ayt_field' IN ('sayisal', 'esit_agirlik', 'sozel', 'dil')
      THEN new.raw_user_meta_data->>'ayt_field'
    ELSE NULL
  END;

  v_full_name := COALESCE(
    NULLIF(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(new.email, 'kullanici@mahfaza.co'), '@', 1)
  );

  v_username := COALESCE(
    NULLIF(regexp_replace(lower(COALESCE(new.raw_user_meta_data->>'username', '')), '[^a-z0-9_]', '', 'g'), ''),
    regexp_replace(lower(split_part(COALESCE(new.email, new.id::text), '@', 1)), '[^a-z0-9_]', '', 'g')
      || '_' || substr(replace(new.id::text, '-', ''), 1, 6)
  );

  INSERT INTO public.profiles (
    id,
    role,
    full_name,
    username,
    email,
    exam_type,
    ayt_field,
    avatar_url,
    cover_url
  )
  VALUES (
    new.id,
    v_role,
    v_full_name,
    v_username,
    new.email,
    v_exam_type,
    v_ayt_field,
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'cover_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    full_name = CASE
      WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name
      ELSE public.profiles.full_name
    END,
    updated_at = now();

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- RLS Yardımcı Fonksiyonları (profiles oluşturulduktan sonra)
CREATE OR REPLACE FUNCTION public.is_coach()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'coach'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_coach_of_student(target_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles me
    JOIN public.profiles st ON st.id = target_student_id
    WHERE me.id = auth.uid()
      AND me.role = 'coach'
      AND (st.coach_id = auth.uid() OR st.coach_id IS NULL)
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. AKADEMİK VE KOÇLUK TABLOLARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exam_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_name text NOT NULL,
  exam_date date NOT NULL DEFAULT CURRENT_DATE,
  exam_family text NOT NULL CHECK (exam_family IN ('LGS', 'YKS_TYT', 'YKS_AYT', 'KPSS_GYGK', 'KPSS_EGITIM')),
  session_label text NOT NULL DEFAULT '',
  ayt_field text CHECK (ayt_field IS NULL OR ayt_field IN ('sayisal', 'esit_agirlik', 'sozel', 'dil')),
  publisher text DEFAULT '',
  notes text DEFAULT '',
  total_questions int NOT NULL DEFAULT 0,
  total_correct int NOT NULL DEFAULT 0,
  total_wrong int NOT NULL DEFAULT 0,
  total_empty int NOT NULL DEFAULT 0,
  total_net numeric(6,2) NOT NULL DEFAULT 0,
  target_net numeric(6,2) NOT NULL DEFAULT 0,
  subjects_net jsonb NOT NULL DEFAULT '{}'::jsonb,
  entered_by_role text NOT NULL DEFAULT 'student' CHECK (entered_by_role IN ('student', 'coach')),
  created_by_name text NOT NULL DEFAULT '',
  coach_note text DEFAULT '',
  ranking int,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exam_results_student_date ON public.exam_results(student_id, exam_date DESC);

DROP TRIGGER IF EXISTS trg_exam_results_updated_at ON public.exam_results;
CREATE TRIGGER trg_exam_results_updated_at
  BEFORE UPDATE ON public.exam_results
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.exam_branch_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exam_results(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id text NOT NULL,
  subject_name text NOT NULL,
  question_count int NOT NULL DEFAULT 0,
  correct_count int NOT NULL DEFAULT 0,
  wrong_count int NOT NULL DEFAULT 0,
  empty_count int NOT NULL DEFAULT 0,
  net numeric(6,2) NOT NULL DEFAULT 0,
  accuracy_percent numeric(5,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_branch_scores_exam ON public.exam_branch_scores(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_branch_scores_student ON public.exam_branch_scores(student_id);

CREATE TABLE IF NOT EXISTS public.study_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text DEFAULT '',
  subject text NOT NULL,
  topic text DEFAULT '',
  duration_minutes int NOT NULL DEFAULT 30,
  completed boolean NOT NULL DEFAULT false,
  xp_awarded boolean NOT NULL DEFAULT false,
  xp_reward int NOT NULL DEFAULT 50,
  requires_proof boolean NOT NULL DEFAULT false,
  start_date date,
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  task_type text NOT NULL DEFAULT 'soru' CHECK (task_type IN ('soru', 'konu', 'deneme', 'tekrar')),
  priority text DEFAULT 'Orta' CHECK (priority IN ('Düşük', 'Orta', 'Yüksek')),
  difficulty text DEFAULT 'Orta' CHECK (difficulty IN ('Kolay', 'Orta', 'Zor')),
  assigned_by text DEFAULT '',
  status text NOT NULL DEFAULT 'Bekliyor',
  coach_note text DEFAULT '',
  proof_image_url text,
  proof_note text,
  proof_submitted_at timestamptz,
  target_questions int,
  solved_questions int,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_tasks_student_due ON public.study_tasks(student_id, due_date);

DROP TRIGGER IF EXISTS trg_study_tasks_updated_at ON public.study_tasks;
CREATE TRIGGER trg_study_tasks_updated_at
  BEFORE UPDATE ON public.study_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.study_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text DEFAULT '',
  log_date date NOT NULL DEFAULT CURRENT_DATE,
  start_time text,
  end_time text,
  subject text NOT NULL,
  topic text NOT NULL DEFAULT '',
  source_name text DEFAULT '',
  solved_questions int NOT NULL DEFAULT 0,
  correct_count int,
  wrong_count int,
  empty_count int,
  duration_minutes int NOT NULL DEFAULT 0,
  efficiency int NOT NULL DEFAULT 4 CHECK (efficiency BETWEEN 1 AND 5),
  difficulty text NOT NULL DEFAULT 'Orta' CHECK (difficulty IN ('Kolay', 'Orta', 'Zor')),
  notes text DEFAULT '',
  proof_image_url text,
  proof_title text,
  xp_earned int NOT NULL DEFAULT 0,
  review_status text NOT NULL DEFAULT 'İnceleniyor' CHECK (review_status IN ('İnceleniyor', 'Onaylandı', 'Revizyon')),
  coach_feedback text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_logs_student_date ON public.study_logs(student_id, log_date DESC);

DROP TRIGGER IF EXISTS trg_study_logs_updated_at ON public.study_logs;
CREATE TRIGGER trg_study_logs_updated_at
  BEFORE UPDATE ON public.study_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.study_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL,
  topic text DEFAULT '',
  proof_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'İnceleniyor' CHECK (status IN ('İnceleniyor', 'Onaylandı', 'Revizyon')),
  xp_earned int NOT NULL DEFAULT 0,
  image_url text NOT NULL,
  coach_note text DEFAULT '',
  storage_persisted boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_proofs_student ON public.study_proofs(student_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_study_proofs_updated_at ON public.study_proofs;
CREATE TRIGGER trg_study_proofs_updated_at
  BEFORE UPDATE ON public.study_proofs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.subject_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id text NOT NULL,
  name text NOT NULL,
  total_topics int NOT NULL DEFAULT 0,
  completed_topics int NOT NULL DEFAULT 0,
  active_unit text DEFAULT '',
  last_topic text DEFAULT '',
  icon_color text DEFAULT '#3569DB',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  parent_name text NOT NULL DEFAULT '',
  parent_relation text NOT NULL DEFAULT 'Veli',
  parent_phone text,
  parent_email text,
  meeting_date date NOT NULL DEFAULT CURRENT_DATE,
  meeting_time text NOT NULL DEFAULT '14:00',
  method text NOT NULL DEFAULT 'Yüz yüze' CHECK (method IN ('Yüz yüze', 'Telefon', 'Online görüşme')),
  purpose text NOT NULL DEFAULT '',
  pre_note text,
  agenda_items text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Planlandı' CHECK (status IN ('Planlandı', 'Gerçekleştirildi', 'Takip Gerekiyor', 'İptal')),
  discussion_summary text,
  parent_evaluation text,
  coach_evaluation text,
  agreed_decisions text,
  parent_requests text,
  next_steps text,
  next_meeting_date date,
  requires_followup boolean NOT NULL DEFAULT false,
  private_note text DEFAULT '',
  coach_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meetings_student_date ON public.meetings(student_id, meeting_date DESC);

DROP TRIGGER IF EXISTS trg_meetings_updated_at ON public.meetings;
CREATE TRIGGER trg_meetings_updated_at
  BEFORE UPDATE ON public.meetings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.branch_teacher_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  branch_id text NOT NULL,
  branch_name text NOT NULL,
  exam_scope_label text NOT NULL DEFAULT '',
  teacher_name text NOT NULL DEFAULT '',
  teacher_title text,
  teacher_email text,
  teacher_notes text,
  meeting_date date,
  criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  strengths text DEFAULT '',
  weaknesses text DEFAULT '',
  recommendations text DEFAULT '',
  next_term_goal text DEFAULT '',
  general_comment text DEFAULT '',
  evaluator_name text DEFAULT '',
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_branch_eval_student ON public.branch_teacher_evaluations(student_id);

DROP TRIGGER IF EXISTS trg_branch_eval_updated_at ON public.branch_teacher_evaluations;
CREATE TRIGGER trg_branch_eval_updated_at
  BEFORE UPDATE ON public.branch_teacher_evaluations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.daily_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  coach_name text NOT NULL DEFAULT '',
  title text NOT NULL,
  question_text text NOT NULL,
  image_url text,
  exam_type text NOT NULL DEFAULT 'YKS' CHECK (exam_type IN ('YKS', 'LGS', 'KPSS')),
  subject text NOT NULL,
  topic text DEFAULT '',
  difficulty text NOT NULL DEFAULT 'Orta' CHECK (difficulty IN ('Kolay', 'Orta', 'Zor')),
  question_type text NOT NULL DEFAULT 'Çoktan Seçmeli' CHECK (question_type IN ('Çoktan Seçmeli', 'Yorum')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answer text NOT NULL DEFAULT '',
  solution_explanation text DEFAULT '',
  time_limit_minutes int NOT NULL DEFAULT 5,
  xp_reward int NOT NULL DEFAULT 100,
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.daily_question_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.daily_questions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_name text NOT NULL DEFAULT '',
  selected_answer text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  time_spent_seconds int NOT NULL DEFAULT 0,
  xp_earned int NOT NULL DEFAULT 0,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, student_id)
);

-- ----------------------------------------------------------------------------
-- 3. OYUNLAŞTIRMA VE ÖDÜL EKONOMİSİ TABLOLARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action_key text NOT NULL,
  source text NOT NULL,
  label text NOT NULL,
  amount int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, action_key)
);

CREATE INDEX IF NOT EXISTS idx_xp_transactions_user_created ON public.xp_transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  xp_cost int NOT NULL CHECK (xp_cost >= 0),
  category text NOT NULL,
  image text,
  stock int NOT NULL DEFAULT 0 CHECK (stock >= 0),
  per_student_limit int NOT NULL DEFAULT 1 CHECK (per_student_limit >= 1),
  active boolean NOT NULL DEFAULT true,
  start_date text,
  end_date text,
  terms text DEFAULT '',
  created_by_coach text NOT NULL DEFAULT '',
  visible_to_students jsonb NOT NULL DEFAULT '"all"'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_rewards_updated_at ON public.rewards;
CREATE TRIGGER trg_rewards_updated_at
  BEFORE UPDATE ON public.rewards
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id uuid REFERENCES public.rewards(id) ON DELETE SET NULL,
  reward_title text NOT NULL,
  reward_category text NOT NULL,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_name text NOT NULL DEFAULT '',
  xp_locked int NOT NULL DEFAULT 0 CHECK (xp_locked >= 0),
  status text NOT NULL DEFAULT 'Bekliyor' CHECK (status IN ('Bekliyor', 'Onaylandı', 'Teslim bekliyor', 'Tamamlandı', 'Reddedildi', 'İptal edildi')),
  coach_note text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reward_claims_student ON public.reward_claims(student_id, requested_at DESC);

DROP TRIGGER IF EXISTS trg_reward_claims_updated_at ON public.reward_claims;
CREATE TRIGGER trg_reward_claims_updated_at
  BEFORE UPDATE ON public.reward_claims
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. FREKANS SOSYAL AĞ VE ÖĞRENCİ-KOÇ MESAJLAŞMA TABLOLARI
--    (KESİN KURAL: Yorum ve DM tablosu oluşturulmaz)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL DEFAULT '',
  author_username text NOT NULL DEFAULT '',
  author_avatar text,
  text text NOT NULL DEFAULT '',
  media_url text,
  media_type text CHECK (media_type IS NULL OR media_type IN ('image', 'video')),
  media_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  subject_tag text DEFAULT 'Genel',
  category text,
  hashtags jsonb NOT NULL DEFAULT '[]'::jsonb,
  tagged_usernames jsonb NOT NULL DEFAULT '[]'::jsonb,
  location text,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers')),
  archived boolean NOT NULL DEFAULT false,
  pinned boolean NOT NULL DEFAULT false,
  academic_share jsonb,
  likes_count int NOT NULL DEFAULT 0,
  shares_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_frekans_posts_created ON public.frekans_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_frekans_posts_author ON public.frekans_posts(author_id);

DROP TRIGGER IF EXISTS trg_frekans_posts_updated_at ON public.frekans_posts;
CREATE TRIGGER trg_frekans_posts_updated_at
  BEFORE UPDATE ON public.frekans_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.frekans_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL DEFAULT '',
  author_username text DEFAULT '',
  author_avatar text,
  story_type text NOT NULL DEFAULT 'image' CHECK (story_type IN ('image', 'video', 'text')),
  media_url text DEFAULT '',
  media_type text NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  bg_gradient text,
  emoji_overlay text,
  caption text DEFAULT '',
  privacy text NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers', 'close_friends', 'hidden_some')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_frekans_stories_expires ON public.frekans_stories(expires_at DESC);

CREATE TABLE IF NOT EXISTS public.frekans_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.frekans_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_type text NOT NULL DEFAULT 'like',
  emoji text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id, reaction_type)
);

CREATE INDEX IF NOT EXISTS idx_frekans_reactions_post ON public.frekans_reactions(post_id);

CREATE TABLE IF NOT EXISTS public.frekans_follows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('pending', 'accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_frekans_follows_follower ON public.frekans_follows(follower_id);
CREATE INDEX IF NOT EXISTS idx_frekans_follows_following ON public.frekans_follows(following_id);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_name text NOT NULL DEFAULT '',
  sender_role text NOT NULL CHECK (sender_role IN ('student', 'coach')),
  message text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_student_created ON public.messages(student_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 5. SATIR DÜZEYİ GÜVENLİK (ROW LEVEL SECURITY — RLS) POLİTİKALARI
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_branch_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_teacher_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_question_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- profiles
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_update_own_or_coach" ON public.profiles;
CREATE POLICY "profiles_update_own_or_coach"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_coach_of_student(id))
  WITH CHECK (id = auth.uid() OR public.is_coach_of_student(id));

-- exam_results
DROP POLICY IF EXISTS "exam_results_select_student_or_coach" ON public.exam_results;
CREATE POLICY "exam_results_select_student_or_coach"
  ON public.exam_results FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "exam_results_insert_student_or_coach" ON public.exam_results;
CREATE POLICY "exam_results_insert_student_or_coach"
  ON public.exam_results FOR INSERT
  TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "exam_results_update_student_or_coach" ON public.exam_results;
CREATE POLICY "exam_results_update_student_or_coach"
  ON public.exam_results FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "exam_results_delete_student_or_coach" ON public.exam_results;
CREATE POLICY "exam_results_delete_student_or_coach"
  ON public.exam_results FOR DELETE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- exam_branch_scores
DROP POLICY IF EXISTS "exam_branch_scores_select" ON public.exam_branch_scores;
CREATE POLICY "exam_branch_scores_select"
  ON public.exam_branch_scores FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "exam_branch_scores_insert" ON public.exam_branch_scores;
CREATE POLICY "exam_branch_scores_insert"
  ON public.exam_branch_scores FOR INSERT
  TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "exam_branch_scores_update" ON public.exam_branch_scores;
CREATE POLICY "exam_branch_scores_update"
  ON public.exam_branch_scores FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "exam_branch_scores_delete" ON public.exam_branch_scores;
CREATE POLICY "exam_branch_scores_delete"
  ON public.exam_branch_scores FOR DELETE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- study_tasks
DROP POLICY IF EXISTS "study_tasks_select" ON public.study_tasks;
CREATE POLICY "study_tasks_select"
  ON public.study_tasks FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_tasks_insert_coach_only" ON public.study_tasks;
CREATE POLICY "study_tasks_insert_coach_only"
  ON public.study_tasks FOR INSERT
  TO authenticated
  WITH CHECK (public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_tasks_update_student_or_coach" ON public.study_tasks;
CREATE POLICY "study_tasks_update_student_or_coach"
  ON public.study_tasks FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_tasks_delete_coach" ON public.study_tasks;
CREATE POLICY "study_tasks_delete_coach"
  ON public.study_tasks FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));

-- study_logs
DROP POLICY IF EXISTS "study_logs_select" ON public.study_logs;
CREATE POLICY "study_logs_select"
  ON public.study_logs FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_logs_insert_student" ON public.study_logs;
CREATE POLICY "study_logs_insert_student"
  ON public.study_logs FOR INSERT
  TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_logs_update_student_or_coach" ON public.study_logs;
CREATE POLICY "study_logs_update_student_or_coach"
  ON public.study_logs FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- study_proofs
DROP POLICY IF EXISTS "study_proofs_select" ON public.study_proofs;
CREATE POLICY "study_proofs_select"
  ON public.study_proofs FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_proofs_insert" ON public.study_proofs;
CREATE POLICY "study_proofs_insert"
  ON public.study_proofs FOR INSERT
  TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_proofs_update" ON public.study_proofs;
CREATE POLICY "study_proofs_update"
  ON public.study_proofs FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- subject_progress
DROP POLICY IF EXISTS "subject_progress_select" ON public.subject_progress;
CREATE POLICY "subject_progress_select"
  ON public.subject_progress FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "subject_progress_upsert" ON public.subject_progress;
CREATE POLICY "subject_progress_upsert"
  ON public.subject_progress FOR ALL
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- meetings (KESİNLİKLE YALNIZCA KOÇ ERİŞİMİ — private_note öğrenciye tamamen kapalıdır)
DROP POLICY IF EXISTS "meetings_coach_only_select" ON public.meetings;
CREATE POLICY "meetings_coach_only_select"
  ON public.meetings FOR SELECT
  TO authenticated
  USING (public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "meetings_coach_only_insert" ON public.meetings;
CREATE POLICY "meetings_coach_only_insert"
  ON public.meetings FOR INSERT
  TO authenticated
  WITH CHECK (public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "meetings_coach_only_update" ON public.meetings;
CREATE POLICY "meetings_coach_only_update"
  ON public.meetings FOR UPDATE
  TO authenticated
  USING (public.is_coach_of_student(student_id))
  WITH CHECK (public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "meetings_coach_only_delete" ON public.meetings;
CREATE POLICY "meetings_coach_only_delete"
  ON public.meetings FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));

-- branch_teacher_evaluations
DROP POLICY IF EXISTS "branch_eval_select" ON public.branch_teacher_evaluations;
CREATE POLICY "branch_eval_select"
  ON public.branch_teacher_evaluations FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "branch_eval_write_coach" ON public.branch_teacher_evaluations;
CREATE POLICY "branch_eval_write_coach"
  ON public.branch_teacher_evaluations FOR ALL
  TO authenticated
  USING (public.is_coach_of_student(student_id))
  WITH CHECK (public.is_coach_of_student(student_id));

-- daily_questions & daily_question_answers
DROP POLICY IF EXISTS "daily_questions_select_authenticated" ON public.daily_questions;
CREATE POLICY "daily_questions_select_authenticated"
  ON public.daily_questions FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "daily_questions_manage_coach" ON public.daily_questions;
CREATE POLICY "daily_questions_manage_coach"
  ON public.daily_questions FOR ALL
  TO authenticated
  USING (public.is_coach())
  WITH CHECK (public.is_coach());

DROP POLICY IF EXISTS "daily_question_answers_select" ON public.daily_question_answers;
CREATE POLICY "daily_question_answers_select"
  ON public.daily_question_answers FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "daily_question_answers_insert_own" ON public.daily_question_answers;
CREATE POLICY "daily_question_answers_insert_own"
  ON public.daily_question_answers FOR INSERT
  TO authenticated
  WITH CHECK (student_id = auth.uid());

-- xp_transactions
DROP POLICY IF EXISTS "xp_transactions_select" ON public.xp_transactions;
CREATE POLICY "xp_transactions_select"
  ON public.xp_transactions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_coach_of_student(user_id));

DROP POLICY IF EXISTS "xp_transactions_insert" ON public.xp_transactions;
CREATE POLICY "xp_transactions_insert"
  ON public.xp_transactions FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_coach_of_student(user_id));

-- rewards & reward_claims
DROP POLICY IF EXISTS "rewards_select_authenticated" ON public.rewards;
CREATE POLICY "rewards_select_authenticated"
  ON public.rewards FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "rewards_manage_coach" ON public.rewards;
CREATE POLICY "rewards_manage_coach"
  ON public.rewards FOR ALL
  TO authenticated
  USING (public.is_coach())
  WITH CHECK (public.is_coach());

DROP POLICY IF EXISTS "reward_claims_select" ON public.reward_claims;
CREATE POLICY "reward_claims_select"
  ON public.reward_claims FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "reward_claims_insert_student" ON public.reward_claims;
CREATE POLICY "reward_claims_insert_student"
  ON public.reward_claims FOR INSERT
  TO authenticated
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "reward_claims_update_student_or_coach" ON public.reward_claims;
CREATE POLICY "reward_claims_update_student_or_coach"
  ON public.reward_claims FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- frekans_posts
DROP POLICY IF EXISTS "frekans_posts_select_authenticated" ON public.frekans_posts;
CREATE POLICY "frekans_posts_select_authenticated"
  ON public.frekans_posts FOR SELECT
  TO authenticated
  USING (
    visibility = 'public'
    OR author_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.frekans_follows f
      WHERE f.follower_id = auth.uid()
        AND f.following_id = frekans_posts.author_id
        AND f.status = 'accepted'
    )
  );

DROP POLICY IF EXISTS "frekans_posts_insert_own" ON public.frekans_posts;
CREATE POLICY "frekans_posts_insert_own"
  ON public.frekans_posts FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_posts_update_own_or_coach" ON public.frekans_posts;
CREATE POLICY "frekans_posts_update_own_or_coach"
  ON public.frekans_posts FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid() OR public.is_coach())
  WITH CHECK (author_id = auth.uid() OR public.is_coach());

DROP POLICY IF EXISTS "frekans_posts_delete_own_or_coach" ON public.frekans_posts;
CREATE POLICY "frekans_posts_delete_own_or_coach"
  ON public.frekans_posts FOR DELETE
  TO authenticated
  USING (author_id = auth.uid() OR public.is_coach());

-- frekans_stories
DROP POLICY IF EXISTS "frekans_stories_select_authenticated" ON public.frekans_stories;
CREATE POLICY "frekans_stories_select_authenticated"
  ON public.frekans_stories FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_stories_insert_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_insert_own"
  ON public.frekans_stories FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_stories_delete_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_delete_own"
  ON public.frekans_stories FOR DELETE
  TO authenticated
  USING (author_id = auth.uid());

-- frekans_reactions
DROP POLICY IF EXISTS "frekans_reactions_select_authenticated" ON public.frekans_reactions;
CREATE POLICY "frekans_reactions_select_authenticated"
  ON public.frekans_reactions FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_reactions_manage_own" ON public.frekans_reactions;
CREATE POLICY "frekans_reactions_manage_own"
  ON public.frekans_reactions FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- frekans_follows
DROP POLICY IF EXISTS "frekans_follows_select_authenticated" ON public.frekans_follows;
CREATE POLICY "frekans_follows_select_authenticated"
  ON public.frekans_follows FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_follows_insert_follower" ON public.frekans_follows;
CREATE POLICY "frekans_follows_insert_follower"
  ON public.frekans_follows FOR INSERT
  TO authenticated
  WITH CHECK (follower_id = auth.uid());

DROP POLICY IF EXISTS "frekans_follows_update_participants" ON public.frekans_follows;
CREATE POLICY "frekans_follows_update_participants"
  ON public.frekans_follows FOR UPDATE
  TO authenticated
  USING (follower_id = auth.uid() OR following_id = auth.uid())
  WITH CHECK (follower_id = auth.uid() OR following_id = auth.uid());

DROP POLICY IF EXISTS "frekans_follows_delete_participants" ON public.frekans_follows;
CREATE POLICY "frekans_follows_delete_participants"
  ON public.frekans_follows FOR DELETE
  TO authenticated
  USING (follower_id = auth.uid() OR following_id = auth.uid());

-- messages (öğrenci-koç mesajlaşması)
DROP POLICY IF EXISTS "messages_select_student_or_coach" ON public.messages;
CREATE POLICY "messages_select_student_or_coach"
  ON public.messages FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "messages_insert_student_or_coach" ON public.messages;
CREATE POLICY "messages_insert_student_or_coach"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  );

DROP POLICY IF EXISTS "messages_update_read_status" ON public.messages;
CREATE POLICY "messages_update_read_status"
  ON public.messages FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- ----------------------------------------------------------------------------
-- 6. STORAGE BUCKET'LARI VE ERİŞİM POLİTİKALARI
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('covers', 'covers', true, 8388608, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('study-proofs', 'study-proofs', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('frekans-media', 'frekans-media', true, 20971520, ARRAY['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "mahfaza_storage_public_read" ON storage.objects;
CREATE POLICY "mahfaza_storage_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));

DROP POLICY IF EXISTS "mahfaza_storage_authenticated_upload" ON storage.objects;
CREATE POLICY "mahfaza_storage_authenticated_upload"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));

DROP POLICY IF EXISTS "mahfaza_storage_authenticated_update" ON storage.objects;
CREATE POLICY "mahfaza_storage_authenticated_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'))
  WITH CHECK (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));

DROP POLICY IF EXISTS "mahfaza_storage_authenticated_delete" ON storage.objects;
CREATE POLICY "mahfaza_storage_authenticated_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));
