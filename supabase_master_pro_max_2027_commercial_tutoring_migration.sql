-- ============================================================================
-- MAHFAZA MASTER PRO MAX 2027 — COMMERCIAL ENGINE & TUTORING CREDITS MIGRATION
-- ============================================================================
-- UYARI: BU SQL DOSYASI CANLI VERİTABANINDA OTOMATİK OLARAK ÇALIŞTIRILMAMIŞTIR.
-- Uygulamak için Supabase SQL Editor üzerinden inceleyip manuel çalıştırınız.
--
-- %100 İdempotenttir; mevcut paketleri, ödemeleri, IBAN ayarlarını veya rolleri
-- bozmaz, DROP TABLE / TRUNCATE içermez.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ÖĞRENCİ ÖZEL DERS KREDİSİ CÜZDANI (public.tutoring_wallets)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutoring_wallets (
  student_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_name text NOT NULL DEFAULT '',
  total_credits int NOT NULL DEFAULT 0 CHECK (total_credits >= 0),
  used_credits int NOT NULL DEFAULT 0 CHECK (used_credits >= 0),
  remaining_credits int NOT NULL DEFAULT 0 CHECK (remaining_credits >= 0),
  monthly_allowance int NOT NULL DEFAULT 4 CHECK (monthly_allowance >= 0),
  lesson_duration_minutes int NOT NULL DEFAULT 50 CHECK (lesson_duration_minutes > 0),
  active_bundle_label text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tutoring_wallets_remaining
  ON public.tutoring_wallets(remaining_credits DESC, updated_at DESC);

ALTER TABLE public.tutoring_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tutoring_wallets_select_own_coach_admin" ON public.tutoring_wallets;
CREATE POLICY "tutoring_wallets_select_own_coach_admin"
  ON public.tutoring_wallets FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR public.is_coach_of_student(student_id)
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "tutoring_wallets_manage_super_admin" ON public.tutoring_wallets;
CREATE POLICY "tutoring_wallets_manage_super_admin"
  ON public.tutoring_wallets FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 2. TAMAMLANAN 50 DK ÖZEL DERS SEANS DEFTERİ (public.tutoring_session_logs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutoring_session_logs (
  id text PRIMARY KEY DEFAULT ('tut-' || gen_random_uuid()::text),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_name text NOT NULL DEFAULT '',
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  coach_name text NOT NULL DEFAULT 'Akademik Koç',
  subject text NOT NULL,
  topic text NOT NULL DEFAULT '',
  session_date text NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD'),
  duration_minutes int NOT NULL DEFAULT 50 CHECK (duration_minutes > 0),
  credits_deducted int NOT NULL DEFAULT 1 CHECK (credits_deducted > 0),
  notes text NOT NULL DEFAULT '',
  recorded_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tutoring_session_logs_student_date
  ON public.tutoring_session_logs(student_id, session_date DESC, created_at DESC);

ALTER TABLE public.tutoring_session_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tutoring_session_logs_select_own_coach_admin" ON public.tutoring_session_logs;
CREATE POLICY "tutoring_session_logs_select_own_coach_admin"
  ON public.tutoring_session_logs FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR public.is_coach_of_student(student_id)
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "tutoring_session_logs_manage_super_admin" ON public.tutoring_session_logs;
CREATE POLICY "tutoring_session_logs_manage_super_admin"
  ON public.tutoring_session_logs FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 3. ATOMİK ÖZEL DERS KREDİSİ DÜŞME RPC'Sİ (public.deduct_tutoring_credit_atomic)
--    * Yalnızca Süper Yönetici veya öğrencinin atanmış koçu çağırabilir.
--    * Bakiye yetersizse (remaining_credits < p_credits_to_deduct) hata fırlatır;
--      bakiye hiçbir koşulda 0'ın altına düşemez.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.deduct_tutoring_credit_atomic(
  p_student_id uuid,
  p_coach_id uuid DEFAULT NULL,
  p_coach_name text DEFAULT 'Akademik Koç',
  p_subject text DEFAULT 'Matematik',
  p_topic text DEFAULT '',
  p_session_date text DEFAULT to_char(now(), 'YYYY-MM-DD'),
  p_duration_minutes int DEFAULT 50,
  p_credits_to_deduct int DEFAULT 1,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid uuid := auth.uid();
  v_caller_email text := COALESCE(auth.jwt() ->> 'email', '');
  v_wallet public.tutoring_wallets%ROWTYPE;
  v_log_id text;
  v_deduct int := GREATEST(1, COALESCE(p_credits_to_deduct, 1));
  v_duration int := GREATEST(1, COALESCE(p_duration_minutes, 50));
BEGIN
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  IF NOT (public.is_super_admin() OR public.is_coach_of_student(p_student_id)) THEN
    RAISE EXCEPTION 'Bu öğrencinin özel ders kredisinden düşüm yapma yetkiniz bulunmuyor.';
  END IF;

  IF p_subject IS NULL OR length(trim(p_subject)) = 0 THEN
    RAISE EXCEPTION 'Ders / branş adı boş bırakılamaz.';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.tutoring_wallets
  WHERE student_id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Öğrenciye ait özel ders kredisi cüzdanı bulunamadı.';
  END IF;

  IF v_wallet.remaining_credits < v_deduct THEN
    RAISE EXCEPTION 'Yeterli özel ders kredisi yok (Kalan: %, İstenen: %).',
      v_wallet.remaining_credits, v_deduct;
  END IF;

  UPDATE public.tutoring_wallets
  SET
    used_credits = used_credits + v_deduct,
    remaining_credits = remaining_credits - v_deduct,
    updated_at = now()
  WHERE student_id = p_student_id
  RETURNING * INTO v_wallet;

  v_log_id := 'tut-' || gen_random_uuid()::text;

  INSERT INTO public.tutoring_session_logs (
    id,
    student_id,
    student_name,
    coach_id,
    coach_name,
    subject,
    topic,
    session_date,
    duration_minutes,
    credits_deducted,
    notes,
    recorded_by,
    created_at
  ) VALUES (
    v_log_id,
    p_student_id,
    COALESCE(v_wallet.student_name, ''),
    p_coach_id,
    COALESCE(NULLIF(trim(p_coach_name), ''), 'Akademik Koç'),
    trim(p_subject),
    COALESCE(trim(p_topic), ''),
    COALESCE(NULLIF(trim(p_session_date), ''), to_char(now(), 'YYYY-MM-DD')),
    v_duration,
    v_deduct,
    COALESCE(trim(p_notes), ''),
    COALESCE(NULLIF(v_caller_email, ''), v_caller_uid::text),
    now()
  );

  RETURN jsonb_build_object(
    'ok', true,
    'log_id', v_log_id,
    'student_id', p_student_id,
    'used_credits', v_wallet.used_credits,
    'remaining_credits', v_wallet.remaining_credits
  );
END;
$$;

REVOKE ALL ON FUNCTION public.deduct_tutoring_credit_atomic(uuid, uuid, text, text, text, text, int, int, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.deduct_tutoring_credit_atomic(uuid, uuid, text, text, text, text, int, int, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. PAYMENT_REQUESTS ANLIK FİYAT SNAPSHOT KOLONLARI (EKLEME / OPSİYONEL)
--    Mevcut [MHF_ORDER_SNAPSHOT]: uyumluluğunu bozmadan sorgulanabilir alanlar ekler.
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.payment_requests
  ADD COLUMN IF NOT EXISTS modular_plan_id text,
  ADD COLUMN IF NOT EXISTS tutoring_credits_granted int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pricing_snapshot_json text;
