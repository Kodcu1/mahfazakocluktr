-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 06 İDEMPOTENT VERİTABANI, RLS, STORAGE & REALTIME YAMASI
-- ============================================================================
-- Özellikler:
--   * Tamamen idempotent (tekrar tekrar hatasız çalıştırılabilir)
--   * SIFIR yıkıcı komut (DROP veya TRUNCATE KESİNLİKLE içermez)
--   * Ticari paket fiyatlarını ve kotalarını (TRY) günceller (student_elite = 2048 MB)
--   * Super Admin canlı özellik matrisi (subscription_entitlements) RLS politikalarını garantiler
--   * Koç <-> Öğrenci study_logs ve study_proofs erişim politikalarını garantiler
--   * study-proofs Storage bucket MIME türlerine application/pdf ekler
--   * study_logs ve study_proofs tablolarını supabase_realtime yayınına ekler
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PROFILES, STUDY_LOGS & STUDY_PROOFS ŞEMA GARANTİSİ (YIKICI İŞLEM YOK)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS xp int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS earned_xp_total int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blocked_xp int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weekly_xp int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gold int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS streak_days int NOT NULL DEFAULT 0;

ALTER TABLE public.study_logs
  ADD COLUMN IF NOT EXISTS proof_image_url text,
  ADD COLUMN IF NOT EXISTS proof_title text,
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'İnceleniyor',
  ADD COLUMN IF NOT EXISTS coach_feedback text DEFAULT '';

ALTER TABLE public.study_proofs
  ADD COLUMN IF NOT EXISTS storage_persisted boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS coach_note text DEFAULT '';

-- ----------------------------------------------------------------------------
-- 2. TİCARİ PAKET KATALOĞU FİYAT VE KOTA GÜNCELLEMESİ (TRY)
-- ----------------------------------------------------------------------------
INSERT INTO public.subscription_plans (
  plan_key, role_target, name, tagline, monthly_price, yearly_price, currency,
  max_students, task_limit, exam_limit, proof_storage_mb, active, sort_order
)
VALUES
  ('student_free', 'student', 'Öğrenci Free', 'Temel çalışma takibi ve odak seansları', 0, 0, 'TRY', NULL, 15, 5, 50, true, 1),
  ('student_plus', 'student', 'Öğrenci Plus', 'Genişletilmiş görev, deneme ve konu ilerleme takibi', 99, 990, 'TRY', NULL, 100, 30, 250, true, 2),
  ('student_pro', 'student', 'Öğrenci Pro', 'Gelişmiş deneme analizi, PDF raporları ve sınırsız görevler', 179, 1790, 'TRY', NULL, NULL, NULL, 1024, true, 3),
  ('student_elite', 'student', 'Öğrenci Elite', 'Tüm analitikler, tam arşiv ve öncelikli koçluk araçları', 299, 2990, 'TRY', NULL, NULL, NULL, 2048, true, 4),
  ('coach_free', 'coach', 'Koç Free', 'En fazla 2 aktif öğrenci ile temel koçluk paneli', 0, 0, 'TRY', 2, 50, 15, 100, true, 1),
  ('coach_starter', 'coach', 'Koç Başlangıç', 'En fazla 10 aktif öğrenci ve gelişmiş görüşme merkezi', 349, 3490, 'TRY', 10, NULL, NULL, 1024, true, 2),
  ('coach_pro', 'coach', 'Koç Profesyonel', 'En fazla 30 aktif öğrenci, toplu PDF ve tam analitik', 649, 6490, 'TRY', 30, NULL, NULL, 5120, true, 3),
  ('coach_enterprise', 'coach', 'Koç Kurumsal', '100+ öğrenci kapasitesi ve kurumsal yönetim araçları', 1499, 14990, 'TRY', 100, NULL, NULL, 20480, true, 4)
ON CONFLICT (plan_key) DO UPDATE SET
  role_target = EXCLUDED.role_target,
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  monthly_price = EXCLUDED.monthly_price,
  yearly_price = EXCLUDED.yearly_price,
  currency = EXCLUDED.currency,
  max_students = EXCLUDED.max_students,
  task_limit = EXCLUDED.task_limit,
  exam_limit = EXCLUDED.exam_limit,
  proof_storage_mb = EXCLUDED.proof_storage_mb,
  active = EXCLUDED.active,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();

-- Öğrenci Elite kanıt depolama sınırını 2048 MB olarak hizala (diğer yönetici ayarlarını koru)
INSERT INTO public.subscription_entitlements (plan_key, feature_key, enabled, limit_value)
VALUES ('student_elite', 'student.extended_evidence_storage', true, 2048)
ON CONFLICT (plan_key, feature_key) DO UPDATE SET
  enabled = EXCLUDED.enabled,
  limit_value = EXCLUDED.limit_value;

-- ----------------------------------------------------------------------------
-- 3. RLS POLİTİKALARI (DROP KULLANMADAN EKSİK POLİTİKALARI TAMAMLAR)
-- ----------------------------------------------------------------------------
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_proofs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- subscription_plans
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subscription_plans' AND policyname = 'plans_select_authenticated'
  ) THEN
    CREATE POLICY "plans_select_authenticated"
      ON public.subscription_plans FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subscription_plans' AND policyname = 'plans_manage_super_admin'
  ) THEN
    CREATE POLICY "plans_manage_super_admin"
      ON public.subscription_plans FOR ALL
      TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());
  END IF;

  -- subscription_entitlements
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subscription_entitlements' AND policyname = 'entitlements_select_authenticated'
  ) THEN
    CREATE POLICY "entitlements_select_authenticated"
      ON public.subscription_entitlements FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subscription_entitlements' AND policyname = 'entitlements_manage_super_admin'
  ) THEN
    CREATE POLICY "entitlements_manage_super_admin"
      ON public.subscription_entitlements FOR ALL
      TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());
  END IF;

  -- study_logs (Öğrenci kendi kaydını ekler/görür, koç öğrencisinin kayıtlarını görür ve günceller)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'study_logs' AND policyname = 'study_logs_select'
  ) THEN
    CREATE POLICY "study_logs_select"
      ON public.study_logs FOR SELECT
      TO authenticated
      USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'study_logs' AND policyname = 'study_logs_insert_student'
  ) THEN
    CREATE POLICY "study_logs_insert_student"
      ON public.study_logs FOR INSERT
      TO authenticated
      WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'study_logs' AND policyname = 'study_logs_update_student_or_coach'
  ) THEN
    CREATE POLICY "study_logs_update_student_or_coach"
      ON public.study_logs FOR UPDATE
      TO authenticated
      USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
      WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;

  -- study_proofs
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'study_proofs' AND policyname = 'study_proofs_select'
  ) THEN
    CREATE POLICY "study_proofs_select"
      ON public.study_proofs FOR SELECT
      TO authenticated
      USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'study_proofs' AND policyname = 'study_proofs_insert'
  ) THEN
    CREATE POLICY "study_proofs_insert"
      ON public.study_proofs FOR INSERT
      TO authenticated
      WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'study_proofs' AND policyname = 'study_proofs_update'
  ) THEN
    CREATE POLICY "study_proofs_update"
      ON public.study_proofs FOR UPDATE
      TO authenticated
      USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
      WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 4. STORAGE BUCKET (study-proofs -> PNG, JPG, WEBP, PDF)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'study-proofs',
  'study-proofs',
  true,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = GREATEST(COALESCE(storage.buckets.file_size_limit, 0), 10485760),
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mahfaza_storage_public_read'
  ) THEN
    CREATE POLICY "mahfaza_storage_public_read"
      ON storage.objects FOR SELECT
      TO public
      USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mahfaza_storage_authenticated_upload'
  ) THEN
    CREATE POLICY "mahfaza_storage_authenticated_upload"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mahfaza_storage_authenticated_update'
  ) THEN
    CREATE POLICY "mahfaza_storage_authenticated_update"
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'))
      WITH CHECK (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mahfaza_storage_authenticated_delete'
  ) THEN
    CREATE POLICY "mahfaza_storage_authenticated_delete"
      ON storage.objects FOR DELETE
      TO authenticated
      USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME YAYINI (study_logs & study_proofs)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_logs'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.study_logs;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_proofs'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.study_proofs;
    END IF;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;
