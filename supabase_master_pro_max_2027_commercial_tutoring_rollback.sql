-- ============================================================================
-- MAHFAZA MASTER PRO MAX 2027 — COMMERCIAL & TUTORING CREDITS ROLLBACK
-- Safe rollback ONLY for objects introduced by
-- supabase_master_pro_max_2027_commercial_tutoring_migration.sql
-- ============================================================================

REVOKE ALL ON FUNCTION public.deduct_tutoring_credit_atomic(uuid, uuid, text, text, text, text, int, int, text) FROM authenticated;
DROP FUNCTION IF EXISTS public.deduct_tutoring_credit_atomic(uuid, uuid, text, text, text, text, int, int, text);

DROP POLICY IF EXISTS "tutoring_session_logs_manage_super_admin" ON public.tutoring_session_logs;
DROP POLICY IF EXISTS "tutoring_session_logs_select_own_coach_admin" ON public.tutoring_session_logs;
DROP INDEX IF EXISTS public.idx_tutoring_session_logs_student_date;
DROP TABLE IF EXISTS public.tutoring_session_logs;

DROP POLICY IF EXISTS "tutoring_wallets_manage_super_admin" ON public.tutoring_wallets;
DROP POLICY IF EXISTS "tutoring_wallets_select_own_coach_admin" ON public.tutoring_wallets;
DROP INDEX IF EXISTS public.idx_tutoring_wallets_remaining;
DROP TABLE IF EXISTS public.tutoring_wallets;

ALTER TABLE IF EXISTS public.payment_requests
  DROP COLUMN IF EXISTS pricing_snapshot_json,
  DROP COLUMN IF EXISTS tutoring_credits_granted,
  DROP COLUMN IF EXISTS modular_plan_id;
