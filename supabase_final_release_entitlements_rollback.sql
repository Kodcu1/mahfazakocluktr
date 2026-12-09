-- ============================================================================
-- MAHFAZA MASTER PRO 2027 — FINAL PRODUCT RELEASE ENTITLEMENTS ROLLBACK
-- Safe rollback only for objects introduced by supabase_final_release_entitlements_migration.sql.
-- ============================================================================

DROP POLICY IF EXISTS "user_feature_overrides_manage_super_admin" ON public.user_feature_overrides;
DROP POLICY IF EXISTS "user_feature_overrides_select_own_or_admin" ON public.user_feature_overrides;
DROP TABLE IF EXISTS public.user_feature_overrides;

DELETE FROM public.subscription_entitlements
WHERE feature_key IN (
  'student.ai_companion_chat',
  'student.pomodoro_advanced_stats',
  'student.character_studio',
  'student.advanced_cosmetics',
  'coach.ai_planner',
  'coach.xp_topup_management'
);
