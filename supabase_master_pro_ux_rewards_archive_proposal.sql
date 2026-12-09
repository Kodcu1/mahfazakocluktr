-- ============================================================================
-- MAHFAZA.CO 2.0 — MASTER PRO UX REVOLUTION
-- Rewards Archive & Safe Delete Proposal (Idempotent)
-- IMPORTANT: Review and execute manually in Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_rewards_coach_active_archived
  ON public.rewards (coach_id, active, archived);
