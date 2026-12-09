-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 04-05: SÜPER YÖNETİCİ & TİCARİLEŞTİRME SQL ŞEMASI
-- ============================================================================
-- Özellikler:
--   * Mevcut supabase_setup.sql tablolarına zarar vermeden idempotent olarak çalışır
--   * Yalnızca 'student' ve 'coach' rolleri korunur
--   * profiles.is_super_admin, role ve is_suspended alanları BEFORE UPDATE trigger
--     ile istemci kaynaklı yetki yükseltmesine karşı korunur
--   * public.is_super_admin() fonksiyonu SECURITY DEFINER + SET search_path = public, auth
--     olarak sonsuz RLS döngüsü olmadan çalışır
--   * subscription_audit_logs değiştirilemez (UPDATE/DELETE politikası yoktur)
--   * approve_payment_request_atomic() FOR UPDATE satır kilidi ile çift onayı engeller
--   * payment-receipts private Storage bucket'ı yalnızca ilgili kullanıcı ve Süper Yöneticiye açıktır
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES GENİŞLETME VE YETKİ YÜKSELTME KORUMASI (BEFORE UPDATE TRIGGER)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS phone text DEFAULT '',
  ADD COLUMN IF NOT EXISTS specialty_branch text DEFAULT '',
  ADD COLUMN IF NOT EXISTS institution text DEFAULT '';

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
      AND lower(COALESCE(u.email, '')) = 'mahfaza.co@gmail.com'
      AND (
        p.is_super_admin = true
        OR COALESCE((u.raw_app_meta_data->>'is_super_admin')::boolean, false) = true
      )
      AND p.is_suspended = false
  );
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  -- SQL Editor / service_role (auth.uid() IS NULL) işlemlerine izin ver
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_is_admin := public.is_super_admin();

  -- Hiçbir normal kullanıcı kendi is_super_admin, role veya is_suspended alanını değiştiremez
  IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: is_super_admin alanı istemci tarafından değiştirilemez.';
    END IF;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: role alanı yalnızca Süper Yönetici tarafından değiştirilebilir.';
    END IF;
  END IF;

  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: is_suspended alanı yalnızca Süper Yönetici tarafından değiştirilebilir.';
    END IF;
  END IF;

  -- Kullanıcı askıya alınmışsa kendi profilini güncelleyemez
  IF OLD.is_suspended = true AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Hesabınız askıya alınmıştır. İşlem yapılamaz.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- Yeni kayıt olan kullanıcıda is_super_admin her zaman false zorlanır ve telefon/branş/kurum metadata'sı işlenir
CREATE OR REPLACE FUNCTION public.enforce_profile_insert_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.is_super_admin := false;
    NEW.is_suspended := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_insert_defaults ON public.profiles;
CREATE TRIGGER trg_enforce_profile_insert_defaults
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_insert_defaults();

-- Doğrulanmış mahfaza.co@gmail.com hesabı mevcutsa idempotent olarak yetki tanımla
UPDATE public.profiles p
SET is_super_admin = true
FROM auth.users u
WHERE p.id = u.id
  AND lower(COALESCE(u.email, '')) = 'mahfaza.co@gmail.com'
  AND u.email_confirmed_at IS NOT NULL
  AND p.is_super_admin = false;

-- handle_new_user fonksiyonunu telefon/branş/kurum metadata desteğiyle güncelle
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
    cover_url,
    phone,
    specialty_branch,
    institution,
    is_super_admin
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
    new.raw_user_meta_data->>'cover_url',
    COALESCE(new.raw_user_meta_data->>'phone', ''),
    COALESCE(new.raw_user_meta_data->>'specialty_branch', ''),
    COALESCE(new.raw_user_meta_data->>'institution', ''),
    (lower(COALESCE(new.email, '')) = 'mahfaza.co@gmail.com' AND new.email_confirmed_at IS NOT NULL)
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    phone = COALESCE(NULLIF(EXCLUDED.phone, ''), public.profiles.phone),
    specialty_branch = COALESCE(NULLIF(EXCLUDED.specialty_branch, ''), public.profiles.specialty_branch),
    institution = COALESCE(NULLIF(EXCLUDED.institution, ''), public.profiles.institution),
    updated_at = now();

  RETURN new;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. TİCARİ PAKETLER, YETKİLER VE ABONELİK TABLOLARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_key text UNIQUE NOT NULL,
  role_target text NOT NULL CHECK (role_target IN ('student', 'coach')),
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  monthly_price numeric(12,2),
  yearly_price numeric(12,2),
  currency text NOT NULL DEFAULT 'TRY',
  max_students int,
  task_limit int,
  exam_limit int,
  proof_storage_mb int,
  active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_subscription_plans_updated_at ON public.subscription_plans;
CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.subscription_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_key text NOT NULL REFERENCES public.subscription_plans(plan_key) ON DELETE CASCADE,
  feature_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  limit_value int,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_key, feature_key)
);

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_key text NOT NULL REFERENCES public.subscription_plans(plan_key),
  billing_period text NOT NULL DEFAULT 'free' CHECK (billing_period IN ('free', 'monthly', 'yearly')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_status ON public.user_subscriptions(status);

DROP TRIGGER IF EXISTS trg_user_subscriptions_updated_at ON public.user_subscriptions;
CREATE TRIGGER trg_user_subscriptions_updated_at
  BEFORE UPDATE ON public.user_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payment_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  bank_name text NOT NULL DEFAULT '',
  account_holder text NOT NULL DEFAULT '',
  iban text NOT NULL DEFAULT '',
  payment_instruction text NOT NULL DEFAULT 'Havale/EFT açıklama alanına yalnızca size özel Ödeme Referans Kodunu yazınız.',
  support_email text NOT NULL DEFAULT 'mahfaza.co@gmail.com',
  support_phone text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_payment_settings_updated_at ON public.payment_settings;
CREATE TRIGGER trg_payment_settings_updated_at
  BEFORE UPDATE ON public.payment_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_email text NOT NULL DEFAULT '',
  user_name text NOT NULL DEFAULT '',
  role_target text NOT NULL CHECK (role_target IN ('student', 'coach')),
  plan_key text NOT NULL REFERENCES public.subscription_plans(plan_key),
  plan_name_snapshot text NOT NULL DEFAULT '',
  billing_period text NOT NULL CHECK (billing_period IN ('monthly', 'yearly')),
  amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'TRY',
  reference_code text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment', 'under_review', 'approved', 'rejected', 'refunded')),
  receipt_path text,
  receipt_mime text,
  receipt_size_bytes int,
  user_note text DEFAULT '',
  admin_note text DEFAULT '',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_requests_user ON public.payment_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status ON public.payment_requests(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_payment_requests_updated_at ON public.payment_requests;
CREATE TRIGGER trg_payment_requests_updated_at
  BEFORE UPDATE ON public.payment_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL DEFAULT 'payment_receipt',
  title text NOT NULL,
  message text NOT NULL,
  related_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  related_request_id uuid REFERENCES public.payment_requests(id) ON DELETE SET NULL,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_created ON public.admin_notifications(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'students', 'coaches', 'single')),
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  priority text NOT NULL DEFAULT 'info' CHECK (priority IN ('info', 'important', 'billing')),
  sent_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sent_by_name text NOT NULL DEFAULT 'Mahfaza Sistem Yönetimi',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_system_announcements_created ON public.system_announcements(created_at DESC);

CREATE TABLE IF NOT EXISTS public.subscription_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email text NOT NULL DEFAULT '',
  action text NOT NULL,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_entity text NOT NULL DEFAULT '',
  target_id text NOT NULL DEFAULT '',
  reason text DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_audit_logs_created ON public.subscription_audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. İDEMPOTENT VARSAYILAN KATALOG VE FREE PAKET SEED + OTOMATİK ATAMA
-- ----------------------------------------------------------------------------
INSERT INTO public.subscription_plans (
  plan_key, role_target, name, tagline, monthly_price, yearly_price, currency,
  max_students, task_limit, exam_limit, proof_storage_mb, active, sort_order
)
VALUES
  ('student_free', 'student', 'Öğrenci Free', 'Temel çalışma takibi ve odak seansları', NULL, NULL, 'TRY', NULL, 15, 5, 50, true, 1),
  ('student_plus', 'student', 'Öğrenci Plus', 'Genişletilmiş görev, deneme ve konu ilerleme takibi', NULL, NULL, 'TRY', NULL, 100, 30, 250, true, 2),
  ('student_pro', 'student', 'Öğrenci Pro', 'Gelişmiş deneme analizi, PDF raporları ve sınırsız görevler', NULL, NULL, 'TRY', NULL, NULL, NULL, 1024, true, 3),
  ('student_elite', 'student', 'Öğrenci Elite', 'Tüm analitikler, tam arşiv ve öncelikli koçluk araçları', NULL, NULL, 'TRY', NULL, NULL, NULL, 5120, true, 4),
  ('coach_free', 'coach', 'Koç Free', 'En fazla 2 aktif öğrenci ile temel koçluk paneli', NULL, NULL, 'TRY', 2, 50, 15, 100, true, 1),
  ('coach_starter', 'coach', 'Koç Başlangıç', 'En fazla 10 aktif öğrenci ve gelişmiş görüşme merkezi', NULL, NULL, 'TRY', 10, NULL, NULL, 1024, true, 2),
  ('coach_pro', 'coach', 'Koç Profesyonel', 'En fazla 30 aktif öğrenci, toplu PDF ve tam analitik', NULL, NULL, 'TRY', 30, NULL, NULL, 5120, true, 3),
  ('coach_enterprise', 'coach', 'Koç Kurumsal', '100+ öğrenci kapasitesi ve kurumsal yönetim araçları', NULL, NULL, 'TRY', 100, NULL, NULL, 20480, true, 4)
ON CONFLICT (plan_key) DO NOTHING;

INSERT INTO public.subscription_entitlements (plan_key, feature_key, enabled, limit_value)
VALUES
  -- Öğrenci Free
  ('student_free', 'student.advanced_analytics', false, NULL),
  ('student_free', 'student.pdf_reports', false, NULL),
  ('student_free', 'student.unlimited_tasks', false, 15),
  ('student_free', 'student.advanced_mock_analysis', false, 5),
  ('student_free', 'student.extended_evidence_storage', false, 50),
  ('student_free', 'student.advanced_curriculum_tracking', false, NULL),
  -- Öğrenci Plus
  ('student_plus', 'student.advanced_analytics', true, NULL),
  ('student_plus', 'student.pdf_reports', false, NULL),
  ('student_plus', 'student.unlimited_tasks', false, 100),
  ('student_plus', 'student.advanced_mock_analysis', true, 30),
  ('student_plus', 'student.extended_evidence_storage', true, 250),
  ('student_plus', 'student.advanced_curriculum_tracking', true, NULL),
  -- Öğrenci Pro
  ('student_pro', 'student.advanced_analytics', true, NULL),
  ('student_pro', 'student.pdf_reports', true, NULL),
  ('student_pro', 'student.unlimited_tasks', true, NULL),
  ('student_pro', 'student.advanced_mock_analysis', true, NULL),
  ('student_pro', 'student.extended_evidence_storage', true, 1024),
  ('student_pro', 'student.advanced_curriculum_tracking', true, NULL),
  -- Öğrenci Elite
  ('student_elite', 'student.advanced_analytics', true, NULL),
  ('student_elite', 'student.pdf_reports', true, NULL),
  ('student_elite', 'student.unlimited_tasks', true, NULL),
  ('student_elite', 'student.advanced_mock_analysis', true, NULL),
  ('student_elite', 'student.extended_evidence_storage', true, 5120),
  ('student_elite', 'student.advanced_curriculum_tracking', true, NULL),
  -- Koç Free
  ('coach_free', 'coach.student_capacity', true, 2),
  ('coach_free', 'coach.advanced_reports', false, NULL),
  ('coach_free', 'coach.bulk_student_management', false, NULL),
  ('coach_free', 'coach.meeting_evaluations', false, NULL),
  ('coach_free', 'coach.advanced_analytics', false, NULL),
  ('coach_free', 'coach.bulk_pdf_export', false, NULL),
  -- Koç Başlangıç
  ('coach_starter', 'coach.student_capacity', true, 10),
  ('coach_starter', 'coach.advanced_reports', true, NULL),
  ('coach_starter', 'coach.bulk_student_management', false, NULL),
  ('coach_starter', 'coach.meeting_evaluations', true, NULL),
  ('coach_starter', 'coach.advanced_analytics', true, NULL),
  ('coach_starter', 'coach.bulk_pdf_export', false, NULL),
  -- Koç Profesyonel
  ('coach_pro', 'coach.student_capacity', true, 30),
  ('coach_pro', 'coach.advanced_reports', true, NULL),
  ('coach_pro', 'coach.bulk_student_management', true, NULL),
  ('coach_pro', 'coach.meeting_evaluations', true, NULL),
  ('coach_pro', 'coach.advanced_analytics', true, NULL),
  ('coach_pro', 'coach.bulk_pdf_export', true, NULL),
  -- Koç Kurumsal
  ('coach_enterprise', 'coach.student_capacity', true, 100),
  ('coach_enterprise', 'coach.advanced_reports', true, NULL),
  ('coach_enterprise', 'coach.bulk_student_management', true, NULL),
  ('coach_enterprise', 'coach.meeting_evaluations', true, NULL),
  ('coach_enterprise', 'coach.advanced_analytics', true, NULL),
  ('coach_enterprise', 'coach.bulk_pdf_export', true, NULL)
ON CONFLICT (plan_key, feature_key) DO NOTHING;

INSERT INTO public.payment_settings (id, bank_name, account_holder, iban)
VALUES (1, '', '', '')
ON CONFLICT (id) DO NOTHING;

-- Yeni profile oluşturulduğunda idempotent Free paket atama trigger'ı
CREATE OR REPLACE FUNCTION public.assign_default_free_subscription()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
BEGIN
  v_plan := CASE WHEN NEW.role = 'coach' THEN 'coach_free' ELSE 'student_free' END;
  INSERT INTO public.user_subscriptions (user_id, plan_key, billing_period, status, started_at, expires_at)
  VALUES (NEW.id, v_plan, 'free', 'active', now(), NULL)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_default_free_subscription ON public.profiles;
CREATE TRIGGER trg_assign_default_free_subscription
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_default_free_subscription();

-- Mevcut kullanıcıları da idempotent biçimde Free pakete bağla
INSERT INTO public.user_subscriptions (user_id, plan_key, billing_period, status, started_at, expires_at)
SELECT
  p.id,
  CASE WHEN p.role = 'coach' THEN 'coach_free' ELSE 'student_free' END,
  'free',
  'active',
  now(),
  NULL
FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. ATOMİK ÖDEME ONAY & RED/İADE RPC FONKSİYONLARI
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_payment_request_atomic(
  p_request_id uuid,
  p_admin_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_req public.payment_requests%ROWTYPE;
  v_expires_at timestamptz;
  v_actor_email text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Yetkisiz işlem: Yalnızca doğrulanmış Süper Yönetici ödeme onaylayabilir.';
  END IF;

  -- Eşzamanlı çift onayı engellemek için satırı kilitle
  SELECT *
  INTO v_req
  FROM public.payment_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ödeme talebi bulunamadı (%).', p_request_id;
  END IF;

  IF v_req.status = 'approved' THEN
    RAISE EXCEPTION 'Bu ödeme talebi zaten onaylanmıştır (çift onay engellendi).';
  END IF;

  IF v_req.status NOT IN ('awaiting_payment', 'under_review') THEN
    RAISE EXCEPTION 'Yalnızca ödeme bekleyen veya incelenen talepler onaylanabilir (mevcut: %).', v_req.status;
  END IF;

  v_expires_at := now() + CASE
    WHEN v_req.billing_period = 'yearly' THEN interval '365 days'
    ELSE interval '30 days'
  END;

  UPDATE public.payment_requests
  SET
    status = 'approved',
    admin_note = COALESCE(NULLIF(trim(p_admin_note), ''), admin_note),
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.user_subscriptions (
    user_id, plan_key, billing_period, status, started_at, expires_at, assigned_by
  )
  VALUES (
    v_req.user_id, v_req.plan_key, v_req.billing_period, 'active', now(), v_expires_at, auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan_key = EXCLUDED.plan_key,
    billing_period = EXCLUDED.billing_period,
    status = 'active',
    started_at = now(),
    expires_at = v_expires_at,
    assigned_by = auth.uid(),
    updated_at = now();

  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.subscription_audit_logs (
    actor_id, actor_email, action, target_user_id, target_entity, target_id, reason, metadata
  )
  VALUES (
    auth.uid(),
    COALESCE(v_actor_email, 'mahfaza.co@gmail.com'),
    'payment_request_approved',
    v_req.user_id,
    'payment_requests',
    v_req.id::text,
    COALESCE(NULLIF(trim(p_admin_note), ''), 'Dekont doğrulandı ve paket aktive edildi'),
    jsonb_build_object(
      'plan_key', v_req.plan_key,
      'billing_period', v_req.billing_period,
      'amount', v_req.amount,
      'currency', v_req.currency,
      'reference_code', v_req.reference_code,
      'expires_at', v_expires_at
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'user_id', v_req.user_id,
    'plan_key', v_req.plan_key,
    'expires_at', v_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_or_refund_payment_request_atomic(
  p_request_id uuid,
  p_target_status text,
  p_admin_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_req public.payment_requests%ROWTYPE;
  v_actor_email text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Yetkisiz işlem: Yalnızca Süper Yönetici ödeme reddedebilir veya iade işleyebilir.';
  END IF;

  IF p_target_status NOT IN ('rejected', 'refunded') THEN
    RAISE EXCEPTION 'Geçersiz hedef durum: %', p_target_status;
  END IF;

  IF length(trim(COALESCE(p_admin_note, ''))) < 3 THEN
    RAISE EXCEPTION 'Reddetme veya iade işlemi için gerekçe yazılması zorunludur.';
  END IF;

  SELECT * INTO v_req FROM public.payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ödeme talebi bulunamadı.';
  END IF;

  UPDATE public.payment_requests
  SET
    status = p_target_status,
    admin_note = trim(p_admin_note),
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    updated_at = now()
  WHERE id = p_request_id;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.subscription_audit_logs (
    actor_id, actor_email, action, target_user_id, target_entity, target_id, reason, metadata
  )
  VALUES (
    auth.uid(),
    COALESCE(v_actor_email, 'mahfaza.co@gmail.com'),
    CASE WHEN p_target_status = 'refunded' THEN 'payment_request_refunded' ELSE 'payment_request_rejected' END,
    v_req.user_id,
    'payment_requests',
    v_req.id::text,
    trim(p_admin_note),
    jsonb_build_object('reference_code', v_req.reference_code, 'amount', v_req.amount)
  );

  RETURN jsonb_build_object('ok', true, 'request_id', v_req.id, 'status', p_target_status);
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RLS POLİTİKALARI (YETKİLİ İZOLASYON & DEĞİŞTİRİLEMEZ AUDIT LOG)
-- ----------------------------------------------------------------------------
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles: Süper Yönetici tüm profilleri güncelleyebilir (mevcut politikaya ek)
DROP POLICY IF EXISTS "profiles_super_admin_all" ON public.profiles;
CREATE POLICY "profiles_super_admin_all"
  ON public.profiles FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- subscription_plans & entitlements
DROP POLICY IF EXISTS "plans_select_authenticated" ON public.subscription_plans;
CREATE POLICY "plans_select_authenticated"
  ON public.subscription_plans FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "plans_manage_super_admin" ON public.subscription_plans;
CREATE POLICY "plans_manage_super_admin"
  ON public.subscription_plans FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "entitlements_select_authenticated" ON public.subscription_entitlements;
CREATE POLICY "entitlements_select_authenticated"
  ON public.subscription_entitlements FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "entitlements_manage_super_admin" ON public.subscription_entitlements;
CREATE POLICY "entitlements_manage_super_admin"
  ON public.subscription_entitlements FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- user_subscriptions
DROP POLICY IF EXISTS "user_subscriptions_select_own_or_admin" ON public.user_subscriptions;
CREATE POLICY "user_subscriptions_select_own_or_admin"
  ON public.user_subscriptions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "user_subscriptions_insert_own_free" ON public.user_subscriptions;
CREATE POLICY "user_subscriptions_insert_own_free"
  ON public.user_subscriptions FOR INSERT
  TO authenticated
  WITH CHECK (
    (user_id = auth.uid() AND plan_key IN ('student_free', 'coach_free') AND billing_period = 'free')
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "user_subscriptions_manage_super_admin" ON public.user_subscriptions;
CREATE POLICY "user_subscriptions_manage_super_admin"
  ON public.user_subscriptions FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- payment_settings
DROP POLICY IF EXISTS "payment_settings_select_authenticated" ON public.payment_settings;
CREATE POLICY "payment_settings_select_authenticated"
  ON public.payment_settings FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "payment_settings_manage_super_admin" ON public.payment_settings;
CREATE POLICY "payment_settings_manage_super_admin"
  ON public.payment_settings FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- payment_requests
DROP POLICY IF EXISTS "payment_requests_select_own_or_admin" ON public.payment_requests;
CREATE POLICY "payment_requests_select_own_or_admin"
  ON public.payment_requests FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "payment_requests_insert_own" ON public.payment_requests;
CREATE POLICY "payment_requests_insert_own"
  ON public.payment_requests FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND status IN ('awaiting_payment', 'under_review'));

DROP POLICY IF EXISTS "payment_requests_update_own_receipt_or_admin" ON public.payment_requests;
CREATE POLICY "payment_requests_update_own_receipt_or_admin"
  ON public.payment_requests FOR UPDATE
  TO authenticated
  USING (
    (user_id = auth.uid() AND status IN ('awaiting_payment', 'under_review'))
    OR public.is_super_admin()
  )
  WITH CHECK (
    (user_id = auth.uid() AND status IN ('awaiting_payment', 'under_review'))
    OR public.is_super_admin()
  );

-- admin_notifications
DROP POLICY IF EXISTS "admin_notifications_select_super_admin" ON public.admin_notifications;
CREATE POLICY "admin_notifications_select_super_admin"
  ON public.admin_notifications FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS "admin_notifications_insert_authenticated" ON public.admin_notifications;
CREATE POLICY "admin_notifications_insert_authenticated"
  ON public.admin_notifications FOR INSERT
  TO authenticated
  WITH CHECK (related_user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "admin_notifications_update_super_admin" ON public.admin_notifications;
CREATE POLICY "admin_notifications_update_super_admin"
  ON public.admin_notifications FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- system_announcements
DROP POLICY IF EXISTS "system_announcements_select_target" ON public.system_announcements;
CREATE POLICY "system_announcements_select_target"
  ON public.system_announcements FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR audience = 'all'
    OR (audience = 'students' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'student'))
    OR (audience = 'coaches' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'coach'))
    OR (audience = 'single' AND target_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "system_announcements_manage_super_admin" ON public.system_announcements;
CREATE POLICY "system_announcements_manage_super_admin"
  ON public.system_announcements FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- subscription_audit_logs (DEĞİŞTİRİLEMEZ — UPDATE & DELETE POLİTİKASI YOKTUR)
DROP POLICY IF EXISTS "audit_logs_select_super_admin" ON public.subscription_audit_logs;
CREATE POLICY "audit_logs_select_super_admin"
  ON public.subscription_audit_logs FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS "audit_logs_insert_super_admin" ON public.subscription_audit_logs;
CREATE POLICY "audit_logs_insert_super_admin"
  ON public.subscription_audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 6. PRIVATE STORAGE BUCKET: payment-receipts (Sadece Sahibi ve Süper Yönetici)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-receipts',
  'payment-receipts',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "payment_receipts_read_owner_or_admin" ON storage.objects;
CREATE POLICY "payment_receipts_read_owner_or_admin"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'payment-receipts'
    AND (
      owner = auth.uid()
      OR (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_super_admin()
    )
  );

DROP POLICY IF EXISTS "payment_receipts_upload_owner" ON storage.objects;
CREATE POLICY "payment_receipts_upload_owner"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'payment-receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "payment_receipts_admin_manage" ON storage.objects;
CREATE POLICY "payment_receipts_admin_manage"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'payment-receipts' AND public.is_super_admin());
