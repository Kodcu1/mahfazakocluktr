-- ============================================================================
-- MAHFAZA.CO 2.0 — CURRICULUM & AI COACH STUDIO PERSISTENCE PROPOSAL (UNEXECUTED)
-- ============================================================================
-- KESİN KURAL: Bu SQL dosyası canlı veritabanında otomatik olarak ÇALIŞTIRILMAZ.
-- Yalnızca Supabase SQL Editor üzerinden gerektiğinde manuel çalıştırılmak üzere
-- idempotent (tekrar çalıştırılabilir) olarak tasarlanmıştır.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.coach_curriculum_deficits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject text NOT NULL,
  unit text NOT NULL DEFAULT '',
  topic text NOT NULL,
  subtopic text DEFAULT '',
  severity int NOT NULL DEFAULT 3,
  source text NOT NULL DEFAULT 'AI Röntgen',
  status text NOT NULL DEFAULT 'Aktif',
  coach_note text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coach_deficits_student ON public.coach_curriculum_deficits(student_id, status);

CREATE TABLE IF NOT EXISTS public.coach_study_plan_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Haftalık Çalışma Programı',
  status text NOT NULL DEFAULT 'Taslak',
  plan_jsonb jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_score_label text DEFAULT 'Yüksek',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_plan_drafts_student ON public.coach_study_plan_drafts(student_id, status);
