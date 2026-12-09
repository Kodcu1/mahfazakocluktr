-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 08: GÜVENLİ RLS, STORAGE SIKIŞTIRMA/İZOLASYON & İNDEKS YAMASI
-- ============================================================================
-- Özellikler:
--   * %100 İdempotent (birden fazla kez hatasız çalıştırılabilir)
--   * SIFIR yıkıcı tablo/kolon komutu (DROP TABLE / TRUNCATE / DROP COLUMN içermez)
--   * is_coach_of_student() fonksiyonundaki NULL koç açığını kapatır
--   * study_logs ve study_proofs için eksik DELETE RLS politikalarını ekler
--   * frekans_posts UPDATE/DELETE yetkisini yalnızca gönderi sahibine (author_id = auth.uid()) kısıtlar
--   * frekans_reactions beğenileri için güvenlik tanımlı (SECURITY DEFINER) likes_count senkronizasyonu ekler
--   * frekans_stories SELECT politikasında 24 saatlik TTL (expires_at > now()) kuralını sıkılaştırır
--   * storage.objects INSERT/UPDATE/DELETE işlemlerini kullanıcı klasörü (${auth.uid()}/...) ve
--     study-proofs için doğrulanmış koç-öğrenci bağı ile sınırlar
--   * Keyset sayfalandırma ve Storage URL çapraz referans kontrolleri için indeksler ekler
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. KOÇ-ÖĞRENCİ YETKİ FONKSİYONU (NULL coach_id GÜVENLİK AÇIĞI ONARIMI)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_coach_of_student(target_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles me
    JOIN public.profiles st ON st.id = target_student_id
    WHERE me.id = auth.uid()
      AND me.role = 'coach'
      AND st.coach_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. STUDY_LOGS & STUDY_PROOFS EKSİK DELETE POLİTİKALARI
-- ----------------------------------------------------------------------------
ALTER TABLE public.study_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_proofs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_logs_delete_student_or_coach" ON public.study_logs;
CREATE POLICY "study_logs_delete_student_or_coach"
  ON public.study_logs FOR DELETE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "study_proofs_delete_student_or_coach" ON public.study_proofs;
CREATE POLICY "study_proofs_delete_student_or_coach"
  ON public.study_proofs FOR DELETE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- ----------------------------------------------------------------------------
-- 3. FREKANS_POSTS & FREKANS_STORIES SAHİPLİK VE 24 SAAT TTL SIKIŞTIRMASI
-- ----------------------------------------------------------------------------
ALTER TABLE public.frekans_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_posts_update_own_or_coach" ON public.frekans_posts;
DROP POLICY IF EXISTS "frekans_posts_update_own" ON public.frekans_posts;
CREATE POLICY "frekans_posts_update_own"
  ON public.frekans_posts FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_posts_delete_own_or_coach" ON public.frekans_posts;
DROP POLICY IF EXISTS "frekans_posts_delete_own" ON public.frekans_posts;
CREATE POLICY "frekans_posts_delete_own"
  ON public.frekans_posts FOR DELETE
  TO authenticated
  USING (author_id = auth.uid());

-- Başka yazarın gönderisini beğenirken frekans_posts satırına doğrudan UPDATE gerekmemesi için
-- frekans_reactions değişikliklerinde likes_count değerini güvenli biçimde eşitleyen tetikleyici:
CREATE OR REPLACE FUNCTION public.sync_frekans_post_likes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_id uuid;
  v_reaction_type text;
  v_like_count int;
BEGIN
  v_post_id := COALESCE(NEW.post_id, OLD.post_id);
  v_reaction_type := COALESCE(NEW.reaction_type, OLD.reaction_type);

  IF v_post_id IS NULL OR v_reaction_type <> 'like' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT count(*)::int INTO v_like_count
  FROM public.frekans_reactions
  WHERE post_id = v_post_id
    AND reaction_type = 'like';

  UPDATE public.frekans_posts
  SET likes_count = COALESCE(v_like_count, 0)
  WHERE id = v_post_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_frekans_post_likes ON public.frekans_reactions;
CREATE TRIGGER trg_sync_frekans_post_likes
  AFTER INSERT OR DELETE ON public.frekans_reactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_frekans_post_likes_count();

-- Frekans Hikâyeleri: Süresi dolan hikâyelerin (24 saati aşan) genel akışta görünmesini RLS düzeyinde kapat
DROP POLICY IF EXISTS "frekans_stories_select_authenticated" ON public.frekans_stories;
CREATE POLICY "frekans_stories_select_authenticated"
  ON public.frekans_stories FOR SELECT
  TO authenticated
  USING (expires_at > now() OR author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_stories_delete_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_delete_own"
  ON public.frekans_stories FOR DELETE
  TO authenticated
  USING (author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 4. STORAGE BUCKET & NESNE İZOLASYONU (PATH-SCOPED RLS)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('covers', 'covers', true, 8388608, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('study-proofs', 'study-proofs', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('frekans-media', 'frekans-media', true, 20971520, ARRAY['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'])
ON CONFLICT (id) DO NOTHING;

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
WHERE id = 'study-proofs';

DROP POLICY IF EXISTS "mahfaza_storage_public_read" ON storage.objects;
CREATE POLICY "mahfaza_storage_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media'));

DROP POLICY IF EXISTS "mahfaza_storage_authenticated_upload" ON storage.objects;
DROP POLICY IF EXISTS "mahfaza_storage_owner_insert" ON storage.objects;
CREATE POLICY "mahfaza_storage_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('avatars', 'covers', 'study-proofs', 'frekans-media')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "mahfaza_storage_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "mahfaza_storage_owner_or_coach_update" ON storage.objects;
CREATE POLICY "mahfaza_storage_owner_or_coach_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    (
      bucket_id IN ('avatars', 'covers', 'frekans-media')
      AND (owner = auth.uid() OR (storage.foldername(name))[1] = auth.uid()::text)
    )
    OR (
      bucket_id = 'study-proofs'
      AND (
        owner = auth.uid()
        OR (storage.foldername(name))[1] = auth.uid()::text
        OR (
          (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          AND public.is_coach_of_student(((storage.foldername(name))[1])::uuid)
        )
      )
    )
  )
  WITH CHECK (
    (
      bucket_id IN ('avatars', 'covers', 'frekans-media')
      AND (owner = auth.uid() OR (storage.foldername(name))[1] = auth.uid()::text)
    )
    OR (
      bucket_id = 'study-proofs'
      AND (
        owner = auth.uid()
        OR (storage.foldername(name))[1] = auth.uid()::text
        OR (
          (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          AND public.is_coach_of_student(((storage.foldername(name))[1])::uuid)
        )
      )
    )
  );

DROP POLICY IF EXISTS "mahfaza_storage_authenticated_delete" ON storage.objects;
DROP POLICY IF EXISTS "mahfaza_storage_owner_or_coach_delete" ON storage.objects;
CREATE POLICY "mahfaza_storage_owner_or_coach_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    (
      bucket_id IN ('avatars', 'covers', 'frekans-media')
      AND (owner = auth.uid() OR (storage.foldername(name))[1] = auth.uid()::text)
    )
    OR (
      bucket_id = 'study-proofs'
      AND (
        owner = auth.uid()
        OR (storage.foldername(name))[1] = auth.uid()::text
        OR (
          (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          AND public.is_coach_of_student(((storage.foldername(name))[1])::uuid)
        )
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. KEYSET SAYFALANDIRMA VE STORAGE ÇAPRAZ REFERANS İNDEKSLERİ
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_frekans_posts_created_id
  ON public.frekans_posts(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_frekans_stories_expires_created
  ON public.frekans_stories(expires_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_logs_student_created
  ON public.study_logs(student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_logs_proof_url
  ON public.study_logs(proof_image_url)
  WHERE proof_image_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_study_proofs_image_url
  ON public.study_proofs(image_url);

CREATE INDEX IF NOT EXISTS idx_study_tasks_proof_url
  ON public.study_tasks(proof_image_url)
  WHERE proof_image_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_frekans_posts_media_url
  ON public.frekans_posts(media_url)
  WHERE media_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_frekans_posts_media_items_gin
  ON public.frekans_posts USING gin (media_items);

CREATE INDEX IF NOT EXISTS idx_frekans_stories_media_url
  ON public.frekans_stories(media_url)
  WHERE media_url <> '';
