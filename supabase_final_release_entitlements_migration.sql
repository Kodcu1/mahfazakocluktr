-- ============================================================================
-- MAHFAZA MASTER PRO 2027 — FINAL PRODUCT RELEASE ENTITLEMENTS MIGRATION
-- Additive, non-destructive & idempotent SQL migration.
-- DO NOT run automatically from code; apply manually in Supabase SQL Editor.
-- ============================================================================

-- 1. Seed new FeatureKey entitlements for all 8 canonical subscription plans
INSERT INTO public.subscription_entitlements (plan_key, feature_key, enabled, limit_value)
VALUES
  -- Öğrenci Free
  ('student_free', 'student.ai_companion_chat', true, 8),
  ('student_free', 'student.pomodoro_advanced_stats', false, NULL),
  ('student_free', 'student.character_studio', true, NULL),
  ('student_free', 'student.advanced_cosmetics', false, NULL),
  -- Öğrenci Plus
  ('student_plus', 'student.ai_companion_chat', true, 25),
  ('student_plus', 'student.pomodoro_advanced_stats', true, NULL),
  ('student_plus', 'student.character_studio', true, NULL),
  ('student_plus', 'student.advanced_cosmetics', true, NULL),
  -- Öğrenci Pro
  ('student_pro', 'student.ai_companion_chat', true, 50),
  ('student_pro', 'student.pomodoro_advanced_stats', true, NULL),
  ('student_pro', 'student.character_studio', true, NULL),
  ('student_pro', 'student.advanced_cosmetics', true, NULL),
  -- Öğrenci Elite
  ('student_elite', 'student.ai_companion_chat', true, 100),
  ('student_elite', 'student.pomodoro_advanced_stats', true, NULL),
  ('student_elite', 'student.character_studio', true, NULL),
  ('student_elite', 'student.advanced_cosmetics', true, NULL),
  -- Koç Free
  ('coach_free', 'coach.ai_planner', true, 15),
  ('coach_free', 'coach.xp_topup_management', true, NULL),
  -- Koç Başlangıç
  ('coach_starter', 'coach.ai_planner', true, 30),
  ('coach_starter', 'coach.xp_topup_management', true, NULL),
  -- Koç Profesyonel
  ('coach_pro', 'coach.ai_planner', true, 60),
  ('coach_pro', 'coach.xp_topup_management', true, NULL),
  -- Koç Kurumsal
  ('coach_enterprise', 'coach.ai_planner', true, 120),
  ('coach_enterprise', 'coach.xp_topup_management', true, NULL)
ON CONFLICT (plan_key, feature_key) DO NOTHING;

-- 2. Layer 3: Temporary Per-User Feature Overrides (Super Admin Managed)
CREATE TABLE IF NOT EXISTS public.user_feature_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  limit_value int,
  expires_at timestamptz,
  reason text NOT NULL DEFAULT '',
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, feature_key)
);

CREATE INDEX IF NOT EXISTS idx_user_feature_overrides_user
  ON public.user_feature_overrides(user_id, expires_at);

ALTER TABLE public.user_feature_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_feature_overrides_select_own_or_admin" ON public.user_feature_overrides;
CREATE POLICY "user_feature_overrides_select_own_or_admin"
  ON public.user_feature_overrides FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "user_feature_overrides_manage_super_admin" ON public.user_feature_overrides;
CREATE POLICY "user_feature_overrides_manage_super_admin"
  ON public.user_feature_overrides FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());
