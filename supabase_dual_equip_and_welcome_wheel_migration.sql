-- ============================================================================
-- MAHFAZA.CO — UNIFIED MASTER PRO UPGRADE MIGRATION (IDEMPOTENT / SAFE)
-- 1) Live Equipment Overrides & Manual Student Sword/Shield Grants
-- 2) First-Visit Welcome Wheel Campaigns, Coupons, Funnel Stats & Atomic Redeem RPC
-- ============================================================================
-- Safe to run multiple times. Contains ZERO destructive statements (no DROP TABLE).
-- The application also includes graceful runtime fallbacks if this SQL has not
-- yet been applied in Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. EQUIPMENT CATALOG OVERRIDES (SWORDS & SHIELDS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.equipment_catalog_overrides (
  id TEXT PRIMARY KEY,
  slot TEXT NOT NULL CHECK (slot IN ('weapon', 'shield')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  rarity TEXT NOT NULL DEFAULT 'nadir',
  milestone_metric TEXT NOT NULL CHECK (milestone_metric IN ('solved_questions', 'completed_exams', 'level')),
  milestone_target INTEGER NOT NULL DEFAULT 100 CHECK (milestone_target >= 1),
  visual_variant TEXT NOT NULL DEFAULT 'sword-iron-100',
  accent_color TEXT NOT NULL DEFAULT '#0F766E',
  secondary_color TEXT NOT NULL DEFAULT '#0F172A',
  material_finish TEXT NOT NULL DEFAULT 'metallic',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 500,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. STUDENT MANUAL EQUIPMENT GRANTS (SUPER ADMIN OVERRIDE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_equipment_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  equipment_id TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'Süper Yönetici manuel yetkisi',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, equipment_id)
);

CREATE INDEX IF NOT EXISTS idx_student_equipment_grants_student
  ON public.student_equipment_grants (student_id);

-- ----------------------------------------------------------------------------
-- 3. FIRST-VISIT WELCOME WHEEL CAMPAIGNS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.welcome_wheel_campaigns (
  id TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'paused')),
  mode TEXT NOT NULL DEFAULT 'deterministic' CHECK (mode IN ('deterministic', 'weighted')),
  legal_clearance_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL DEFAULT 'MAHFAZA''YA HOŞ GELDİN!',
  subtitle TEXT NOT NULL DEFAULT 'İlk üyeliğine özel avantajını keşfet.',
  disclosure_text TEXT NOT NULL DEFAULT '',
  display_delay_seconds INTEGER NOT NULL DEFAULT 3 CHECK (display_delay_seconds BETWEEN 1 AND 30),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '365 days'),
  segments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Enforce legal compliance gate at database level
  CONSTRAINT chk_welcome_wheel_legal_gate
    CHECK (mode = 'deterministic' OR legal_clearance_confirmed = TRUE)
);

-- ----------------------------------------------------------------------------
-- 4. SERVER-VALIDATED WELCOME WHEEL COUPONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.welcome_wheel_coupons (
  code TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL DEFAULT 'welcome-wheel-primary',
  segment_id TEXT NOT NULL,
  segment_label TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed_try')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  min_order_try INTEGER NOT NULL DEFAULT 0 CHECK (min_order_try >= 0),
  max_discount_cap_try INTEGER NOT NULL DEFAULT 500 CHECK (max_discount_cap_try >= 50),
  eligible_plans JSONB NOT NULL DEFAULT '[]'::jsonb,
  excluded_plans JSONB NOT NULL DEFAULT '["student_free","coach_free"]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'expired', 'revoked')),
  visitor_hash TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  redeemed_plan_id TEXT,
  redeemed_order_id TEXT,
  redeemed_discount_try INTEGER
);

CREATE INDEX IF NOT EXISTS idx_welcome_wheel_coupons_status
  ON public.welcome_wheel_coupons (status, expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_welcome_wheel_one_coupon_per_user
  ON public.welcome_wheel_coupons (redeemed_by_user_id)
  WHERE redeemed_by_user_id IS NOT NULL AND status = 'redeemed';

-- ----------------------------------------------------------------------------
-- 5. PRIVACY-CONSCIOUS FUNNEL STATS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.welcome_wheel_funnel_stats (
  campaign_id TEXT PRIMARY KEY DEFAULT 'welcome-wheel-primary',
  impressions BIGINT NOT NULL DEFAULT 0,
  spins BIGINT NOT NULL DEFAULT 0,
  coupons_issued BIGINT NOT NULL DEFAULT 0,
  registration_conversions BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. ROW-LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.equipment_catalog_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_equipment_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welcome_wheel_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welcome_wheel_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welcome_wheel_funnel_stats ENABLE ROW LEVEL SECURITY;

-- Helper expression for Super Admin check
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'equipment_catalog_overrides' AND policyname = 'equipment_catalog_public_read'
  ) THEN
    CREATE POLICY equipment_catalog_public_read
      ON public.equipment_catalog_overrides FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'equipment_catalog_overrides' AND policyname = 'equipment_catalog_super_admin_write'
  ) THEN
    CREATE POLICY equipment_catalog_super_admin_write
      ON public.equipment_catalog_overrides FOR ALL
      USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
      WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'student_equipment_grants' AND policyname = 'student_equipment_grants_self_or_admin_read'
  ) THEN
    CREATE POLICY student_equipment_grants_self_or_admin_read
      ON public.student_equipment_grants FOR SELECT
      USING (
        auth.uid() = student_id
        OR LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com'
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'student_equipment_grants' AND policyname = 'student_equipment_grants_admin_write'
  ) THEN
    CREATE POLICY student_equipment_grants_admin_write
      ON public.student_equipment_grants FOR ALL
      USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
      WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'welcome_wheel_campaigns' AND policyname = 'welcome_wheel_campaigns_public_read'
  ) THEN
    CREATE POLICY welcome_wheel_campaigns_public_read
      ON public.welcome_wheel_campaigns FOR SELECT
      USING (status = 'published' AND enabled = TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'welcome_wheel_campaigns' AND policyname = 'welcome_wheel_campaigns_admin_all'
  ) THEN
    CREATE POLICY welcome_wheel_campaigns_admin_all
      ON public.welcome_wheel_campaigns FOR ALL
      USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
      WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'welcome_wheel_coupons' AND policyname = 'welcome_wheel_coupons_admin_all'
  ) THEN
    CREATE POLICY welcome_wheel_coupons_admin_all
      ON public.welcome_wheel_coupons FOR ALL
      USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
      WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'welcome_wheel_funnel_stats' AND policyname = 'welcome_wheel_funnel_admin_all'
  ) THEN
    CREATE POLICY welcome_wheel_funnel_admin_all
      ON public.welcome_wheel_funnel_stats FOR ALL
      USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
      WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 7. ATOMIC SINGLE-USE COUPON REDEMPTION RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_coupon_atomic(
  p_code TEXT,
  p_user_id UUID,
  p_plan_id TEXT,
  p_discount_try INTEGER,
  p_order_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon public.welcome_wheel_coupons%ROWTYPE;
  v_existing_user_count INTEGER;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Yetkisiz kupon kullanımı.');
  END IF;

  SELECT COUNT(*) INTO v_existing_user_count
  FROM public.welcome_wheel_coupons
  WHERE redeemed_by_user_id = p_user_id AND status = 'redeemed';

  IF v_existing_user_count > 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Bu hesap daha önce hoş geldin kuponu kullandı.');
  END IF;

  SELECT * INTO v_coupon
  FROM public.welcome_wheel_coupons
  WHERE code = UPPER(TRIM(p_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kupon kodu bulunamadı.');
  END IF;

  IF v_coupon.status <> 'active' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kupon kodu artık aktif değil.');
  END IF;

  IF v_coupon.expires_at < NOW() THEN
    UPDATE public.welcome_wheel_coupons SET status = 'expired' WHERE code = v_coupon.code;
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kupon kodunun geçerlilik süresi dolmuş.');
  END IF;

  UPDATE public.welcome_wheel_coupons
  SET
    status = 'redeemed',
    redeemed_by_user_id = p_user_id,
    redeemed_at = NOW(),
    redeemed_plan_id = p_plan_id,
    redeemed_order_id = p_order_id,
    redeemed_discount_try = GREATEST(0, LEAST(p_discount_try, v_coupon.max_discount_cap_try))
  WHERE code = v_coupon.code;

  INSERT INTO public.welcome_wheel_funnel_stats (campaign_id, registration_conversions, updated_at)
  VALUES (v_coupon.campaign_id, 1, NOW())
  ON CONFLICT (campaign_id)
  DO UPDATE SET
    registration_conversions = public.welcome_wheel_funnel_stats.registration_conversions + 1,
    updated_at = NOW();

  RETURN jsonb_build_object('ok', TRUE, 'code', v_coupon.code);
END;
$$;
