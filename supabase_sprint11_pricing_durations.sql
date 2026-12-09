-- ============================================================================
-- MAHFAZA.CO 2.0 — NİHAİ PRO MASTER SPRINT 11 SQL YAMASI
-- ============================================================================
-- KAPSAM:
--   * 3 / 6 / 9 / 12 Aylık fiyat kolonları (subscription_plans)
--   * Güncel fiyat kataloğu seed / upsert (geçmiş taleplere ve aboneliklere dokunmaz)
--   * payment_requests & user_subscriptions için duration_months ve güvenli CHECK kısıtı
--   * Çift onay korumalı, gerçek takvim ayı eklemeli & süre uzatmalı approve_payment_request_atomic()
--   * Öğrencinin bağlı koçunun ücretli paket kapsamını güvenli doğrulayan get_my_coach_subscription_status()
--
-- UYARI: Bu dosya yalnızca Süper Yönetici / Veritabanı Yöneticisi tarafından
--        incelenip onaylandıktan sonra Supabase SQL Editor'de çalıştırılmalıdır.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SUBSCRIPTION_PLANS: 3 / 6 / 9 / 12 AYLIK FİYAT KOLONLARI
-- ----------------------------------------------------------------------------
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS price_3m numeric(12,2),
  ADD COLUMN IF NOT EXISTS price_6m numeric(12,2),
  ADD COLUMN IF NOT EXISTS price_9m numeric(12,2),
  ADD COLUMN IF NOT EXISTS price_12m numeric(12,2);

-- Güncel tek kaynak TRY (₺) kataloğunu idempotent güncelle
-- (Geçmiş payment_requests.amount ve user_subscriptions kayıtlarına DOKUNULMAZ)
INSERT INTO public.subscription_plans (
  plan_key, role_target, name, tagline,
  monthly_price, yearly_price, price_3m, price_6m, price_9m, price_12m,
  currency, max_students, task_limit, exam_limit, proof_storage_mb, active, sort_order
)
VALUES
  ('student_free',     'student', 'Öğrenci Free',    'Temel çalışma takibi ve odak seansları',                         0,     0,     0,     0,     0,     0,     'TRY', NULL, 15,   5,    50,    true, 1),
  ('student_plus',     'student', 'Öğrenci Plus',    'Genişletilmiş görev, deneme ve konu ilerleme takibi',             350,   3359,  1049,  1929,  2769,  3359,  'TRY', NULL, 100,  30,   250,   true, 2),
  ('student_pro',      'student', 'Öğrenci Pro',     'Gelişmiş deneme analizi, PDF raporları ve sınırsız görevler',     500,   4799,  1499,  2759,  3959,  4799,  'TRY', NULL, NULL, NULL, 1024,  true, 3),
  ('student_elite',    'student', 'Öğrenci Elite',   'Tüm analitikler, tam arşiv ve öncelikli koçluk araçları',         700,   6719,  2099,  3869,  5539,  6719,  'TRY', NULL, NULL, NULL, 2048,  true, 4),
  ('coach_free',       'coach',   'Koç Free',        'En fazla 2 aktif öğrenci ile temel koçluk paneli',                0,     0,     0,     0,     0,     0,     'TRY', 2,    50,   15,   100,   true, 1),
  ('coach_starter',    'coach',   'Koç Başlangıç',   'En fazla 10 aktif öğrenci ve gelişmiş görüşme merkezi',           1490,  14390, 4470,  8290,  11790, 14390, 'TRY', 10,   NULL, NULL, 1024,  true, 2),
  ('coach_pro',        'coach',   'Koç Profesyonel', 'En fazla 30 aktif öğrenci, toplu PDF ve tam analitik',            2490,  23990, 7470,  13790, 19790, 23990, 'TRY', 30,   NULL, NULL, 5120,  true, 3),
  ('coach_enterprise', 'coach',   'Koç Kurumsal',    '100+ öğrenci kapasitesi ve kurumsal yönetim araçları',            4990,  47990, 14970, 27590, 39590, 47990, 'TRY', 100,  NULL, NULL, 20480, true, 4)
ON CONFLICT (plan_key) DO UPDATE SET
  name             = EXCLUDED.name,
  tagline          = EXCLUDED.tagline,
  monthly_price    = EXCLUDED.monthly_price,
  yearly_price     = EXCLUDED.yearly_price,
  price_3m         = EXCLUDED.price_3m,
  price_6m         = EXCLUDED.price_6m,
  price_9m         = EXCLUDED.price_9m,
  price_12m        = EXCLUDED.price_12m,
  currency         = EXCLUDED.currency,
  max_students     = EXCLUDED.max_students,
  task_limit       = EXCLUDED.task_limit,
  exam_limit       = EXCLUDED.exam_limit,
  proof_storage_mb = EXCLUDED.proof_storage_mb,
  active           = EXCLUDED.active,
  sort_order       = EXCLUDED.sort_order,
  updated_at       = now();

-- ----------------------------------------------------------------------------
-- 2. USER_SUBSCRIPTIONS & PAYMENT_REQUESTS: DÖNEM (3M/6M/9M/12M) VE DURATION_MONTHS
-- ----------------------------------------------------------------------------
ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS duration_months int;

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS duration_months int;

-- Mevcut billing_period CHECK kısıtlarını güvenli biçimde güncelle
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname, conrelid::regclass AS tbl
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN ('public.user_subscriptions'::regclass, 'public.payment_requests'::regclass)
      AND pg_get_constraintdef(oid) ILIKE '%billing_period%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', v_con.tbl, v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.user_subscriptions
  ADD CONSTRAINT user_subscriptions_billing_period_check
  CHECK (billing_period IN ('free', '3m', '6m', '9m', '12m', 'monthly', 'yearly'));

ALTER TABLE public.payment_requests
  ADD CONSTRAINT payment_requests_billing_period_check
  CHECK (billing_period IN ('3m', '6m', '9m', '12m', 'monthly', 'yearly'));

-- ----------------------------------------------------------------------------
-- 3. ATOMİK ÖDEME ONAYI: ÇİFT ONAY ENGELİ, GERÇEK TAKVİM AYI & SÜRE UZATMA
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
  v_req          public.payment_requests%ROWTYPE;
  v_plan         public.subscription_plans%ROWTYPE;
  v_existing_sub public.user_subscriptions%ROWTYPE;
  v_months       int;
  v_base_at      timestamptz;
  v_expires_at   timestamptz;
  v_actor_email  text;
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

  -- Paket & tutar tutarlılığı doğrulaması
  SELECT *
  INTO v_plan
  FROM public.subscription_plans
  WHERE plan_key = v_req.plan_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Talep edilen paket (%) bulunamadı.', v_req.plan_key;
  END IF;

  IF v_req.plan_key IN ('student_free', 'coach_free') OR COALESCE(v_req.amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Ücretsiz veya sıfır tutarlı talepler ücretli abonelik olarak onaylanamaz.';
  END IF;

  IF v_req.role_target <> v_plan.role_target THEN
    RAISE EXCEPTION 'Talep rolü (%) ile paket rolü (%) uyuşmuyor.', v_req.role_target, v_plan.role_target;
  END IF;

  v_months := COALESCE(
    NULLIF(v_req.duration_months, 0),
    CASE v_req.billing_period
      WHEN '3m' THEN 3
      WHEN '6m' THEN 6
      WHEN '9m' THEN 9
      WHEN '12m' THEN 12
      WHEN 'yearly' THEN 12
      WHEN 'monthly' THEN 1
      ELSE 0
    END
  );

  IF v_months <= 0 THEN
    RAISE EXCEPTION 'Geçersiz abonelik süresi (%).', v_req.billing_period;
  END IF;

  -- Mevcut aktif ücretli abonelik varsa kalan sürenin üzerine takvim ayı ekle; yoksa now()
  SELECT *
  INTO v_existing_sub
  FROM public.user_subscriptions
  WHERE user_id = v_req.user_id
  FOR UPDATE;

  IF FOUND
     AND v_existing_sub.status = 'active'
     AND v_existing_sub.plan_key NOT IN ('student_free', 'coach_free')
     AND v_existing_sub.expires_at IS NOT NULL
     AND v_existing_sub.expires_at > now() THEN
    v_base_at := v_existing_sub.expires_at;
  ELSE
    v_base_at := now();
  END IF;

  v_expires_at := v_base_at + make_interval(months => v_months);

  UPDATE public.payment_requests
  SET
    status          = 'approved',
    duration_months = v_months,
    admin_note      = COALESCE(NULLIF(trim(p_admin_note), ''), admin_note),
    reviewed_by     = auth.uid(),
    reviewed_at     = now(),
    updated_at      = now()
  WHERE id = p_request_id;

  INSERT INTO public.user_subscriptions (
    user_id, plan_key, billing_period, duration_months, status, started_at, expires_at, assigned_by
  )
  VALUES (
    v_req.user_id, v_req.plan_key, v_req.billing_period, v_months, 'active', now(), v_expires_at, auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan_key        = EXCLUDED.plan_key,
    billing_period  = EXCLUDED.billing_period,
    duration_months = EXCLUDED.duration_months,
    status          = 'active',
    started_at      = now(),
    expires_at      = v_expires_at,
    assigned_by     = auth.uid(),
    updated_at      = now();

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
      'duration_months', v_months,
      'amount', v_req.amount,
      'currency', v_req.currency,
      'reference_code', v_req.reference_code,
      'base_at', v_base_at,
      'expires_at', v_expires_at
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'user_id', v_req.user_id,
    'plan_key', v_req.plan_key,
    'duration_months', v_months,
    'expires_at', v_expires_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. ÇİFT ÜCRETLENDİRME KORUMASI: ÖĞRENCİNİN BAĞLI KOÇ PAKET DURUMU RPC'Sİ
-- ----------------------------------------------------------------------------
-- Öğrenci koçunun fatura/ödeme kayıtlarını göremeden yalnızca bağlı koçunun
-- aktif ücretli koç paketi kapsamında olup olmadığını güvenli şekilde sorgular.
CREATE OR REPLACE FUNCTION public.get_my_coach_subscription_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coach_id    uuid;
  v_coach_sub   public.user_subscriptions%ROWTYPE;
  v_coach_plan  public.subscription_plans%ROWTYPE;
  v_is_paid     boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('has_paid_coach', false, 'coach_id', NULL);
  END IF;

  SELECT coach_id
  INTO v_coach_id
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_coach_id IS NULL THEN
    RETURN jsonb_build_object('has_paid_coach', false, 'coach_id', NULL);
  END IF;

  SELECT *
  INTO v_coach_sub
  FROM public.user_subscriptions
  WHERE user_id = v_coach_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('has_paid_coach', false, 'coach_id', v_coach_id, 'coach_plan_key', 'coach_free', 'coach_plan_name', 'Koç Free');
  END IF;

  v_is_paid :=
    v_coach_sub.status = 'active'
    AND v_coach_sub.plan_key IN ('coach_starter', 'coach_pro', 'coach_enterprise')
    AND (v_coach_sub.expires_at IS NULL OR v_coach_sub.expires_at > now());

  SELECT *
  INTO v_coach_plan
  FROM public.subscription_plans
  WHERE plan_key = v_coach_sub.plan_key;

  RETURN jsonb_build_object(
    'has_paid_coach', v_is_paid,
    'coach_id', v_coach_id,
    'coach_plan_key', v_coach_sub.plan_key,
    'coach_plan_name', COALESCE(v_coach_plan.name, v_coach_sub.plan_key),
    'expires_at', v_coach_sub.expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_coach_subscription_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_coach_subscription_status() TO authenticated;
