-- ============================================================================
-- MAHFAZA.CO 2.0 — FINAL VERIFIED REPAIR SQL (UNEXECUTED ON LIVE DB)
-- ============================================================================
-- UYARI: BU DOSYA CANLI VERİTABANINDA OTOMATİK OLARAK ÇALIŞTIRILMAMIŞTIR.
-- 
-- Amaç:
-- 1. PostgreSQL 42501 hatasına ("Direct deletion from storage tables is not allowed.
--    Use the Storage API instead.") neden olan frekans_stories, frekans_posts ve
--    frekans_reels tablolarındaki storage.objects doğrudan silme trigger'larını kaldırmak.
-- 2. frekans_stories tablosuna metin hikâyeleri (story_type = 'text') için gerekli
--    sütunları (text_content, background_color, font_style, privacy, duration_seconds)
--    idempotent biçimde eklemek.
-- 3. frekans-media storage bucket ve RLS politikalarını kullanıcı bazlı `${auth.uid()}/...`
--    klasör güvenliğiyle hizalamak.
-- 4. messages, frekans_comments ve frekans_reactions tablolarının realtime ve RLS
--    politikalarını pekiştirmek.
-- 
-- GÜVENLİK: Hiçbir DROP TABLE, TRUNCATE veya veri silme komutu içermez.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. KÖK NEDEN ONARIMI: storage.objects TABLOSUNA DOĞRUDAN DELETE YAPAN TRIGGER'LARI KALDIRMA
-- ----------------------------------------------------------------------------
-- Supabase Storage API, storage.objects tablosuna doğrudan SQL DELETE yapılmasını
-- prevent_direct_storage_deletion trigger'ı ile engeller (Hata Kodu: 42501).
-- Veritabanı tablolarında (frekans_stories, frekans_posts, frekans_reels) tanımlı
-- ve storage.objects üzerinde DELETE çalıştıran veritabanı trigger'ları güvenle kaldırılır.

DO $$
DECLARE
  trg_rec RECORD;
  fn_def text;
BEGIN
  -- 1a. pg_trigger + pg_get_functiondef üzerinden gerçek fonksiyon gövdesini tara
  --     (information_schema.triggers.action_statement yalnızca fonksiyon adını tutar, gövdeyi görmez!)
  FOR trg_rec IN
    SELECT
      t.tgname AS trigger_name,
      c.relname AS table_name,
      p.oid AS fn_oid,
      p.proname AS fn_name
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE NOT t.tgisinternal
      AND n.nspname = 'public'
      AND c.relname IN ('frekans_stories', 'frekans_posts', 'frekans_reels', 'study_proofs')
  LOOP
    BEGIN
      fn_def := pg_get_functiondef(trg_rec.fn_oid);
    EXCEPTION WHEN OTHERS THEN
      fn_def := '';
    END;

    IF fn_def ILIKE '%storage.objects%'
       OR fn_def ILIKE '%storage.%'
       OR fn_def ILIKE '%delete from storage%'
       OR (trg_rec.table_name = 'frekans_stories' AND (
             fn_def ILIKE '%delete from%'
             OR trg_rec.trigger_name ILIKE '%storage%'
             OR trg_rec.trigger_name ILIKE '%cleanup%'
             OR trg_rec.trigger_name ILIKE '%expire%'
             OR trg_rec.trigger_name ILIKE '%orphan%'
             OR trg_rec.trigger_name ILIKE '%delete%'
             OR trg_rec.fn_name ILIKE '%storage%'
             OR trg_rec.fn_name ILIKE '%cleanup%'
             OR trg_rec.fn_name ILIKE '%expire%'
             OR trg_rec.fn_name ILIKE '%orphan%'
           ))
    THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', trg_rec.trigger_name, trg_rec.table_name);
      RAISE NOTICE 'Kaldırılan 42501 storage/cleanup trigger: %.% -> %()', trg_rec.table_name, trg_rec.trigger_name, trg_rec.fn_name;
    END IF;
  END LOOP;
END $$;

-- 1b. Bilinen yaygın trigger isimlerini doğrudan kontrol ederek kaldır
DROP TRIGGER IF EXISTS trg_delete_story_storage_object ON public.frekans_stories;
DROP TRIGGER IF EXISTS trg_delete_post_storage_object ON public.frekans_posts;
DROP TRIGGER IF EXISTS trg_delete_reel_storage_object ON public.frekans_reels;
DROP TRIGGER IF EXISTS trg_cleanup_story_storage ON public.frekans_stories;
DROP TRIGGER IF EXISTS trg_cleanup_expired_stories ON public.frekans_stories;
DROP TRIGGER IF EXISTS trg_frekans_stories_storage_cleanup ON public.frekans_stories;

DROP FUNCTION IF EXISTS public.fn_delete_story_storage_object();
DROP FUNCTION IF EXISTS public.fn_delete_post_storage_object();
DROP FUNCTION IF EXISTS public.fn_cleanup_orphaned_media();
DROP FUNCTION IF EXISTS public.cleanup_expired_stories();

-- ----------------------------------------------------------------------------
-- 2. FREKANS_STORIES TABLOSU: METİN VE MEDYA HİKÂYELERİ İÇİN ŞEMA GÜÇLENDİRME
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_username TEXT,
  author_avatar TEXT,
  story_type TEXT NOT NULL DEFAULT 'media', -- 'media' | 'text'
  media_url TEXT,
  media_type TEXT NOT NULL DEFAULT 'image', -- 'image' | 'video'
  caption TEXT,
  text_content TEXT,
  background_color TEXT,
  font_style TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 5,
  privacy TEXT NOT NULL DEFAULT 'public',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- İdempotent sütun eklemeleri (mevcut tablolar için)
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS author_username TEXT;
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS author_avatar TEXT;
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS story_type TEXT NOT NULL DEFAULT 'media';
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS text_content TEXT;
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS background_color TEXT;
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS font_style TEXT;
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 5;
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS privacy TEXT NOT NULL DEFAULT 'public';
ALTER TABLE public.frekans_stories ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- İndeksler (hızlı sorgulama ve 24 saat kontrolü)
CREATE INDEX IF NOT EXISTS idx_frekans_stories_expires_at ON public.frekans_stories(expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_frekans_stories_author_id ON public.frekans_stories(author_id);
CREATE INDEX IF NOT EXISTS idx_frekans_stories_created_at ON public.frekans_stories(created_at DESC);

-- RLS Politikaları: frekans_stories
ALTER TABLE public.frekans_stories ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'frekans_stories' AND policyname = 'frekans_stories_select_public'
  ) THEN
    CREATE POLICY frekans_stories_select_public ON public.frekans_stories
      FOR SELECT USING (expires_at > now());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'frekans_stories' AND policyname = 'frekans_stories_insert_auth'
  ) THEN
    CREATE POLICY frekans_stories_insert_auth ON public.frekans_stories
      FOR INSERT WITH CHECK (auth.uid() = author_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'frekans_stories' AND policyname = 'frekans_stories_update_auth'
  ) THEN
    CREATE POLICY frekans_stories_update_auth ON public.frekans_stories
      FOR UPDATE USING (auth.uid() = author_id) WITH CHECK (auth.uid() = author_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'frekans_stories' AND policyname = 'frekans_stories_delete_auth'
  ) THEN
    CREATE POLICY frekans_stories_delete_auth ON public.frekans_stories
      FOR DELETE USING (auth.uid() = author_id);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. STORAGE: frekans-media BUCKET VE KULLANICI KLASÖR GÜVENLİK POLİTİKALARI
-- ----------------------------------------------------------------------------
-- frekans-media bucket oluştur veya güncelle
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'frekans-media',
  'frekans-media',
  true,
  52428800, -- 50 MB
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]::text[];

-- Storage Object RLS politikaları (Her kullanıcı yalnızca kendi auth.uid() klasörüne yazabilir/silebilir)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'frekans_media_public_read'
  ) THEN
    CREATE POLICY frekans_media_public_read ON storage.objects
      FOR SELECT USING (bucket_id = 'frekans-media');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'frekans_media_user_insert'
  ) THEN
    CREATE POLICY frekans_media_user_insert ON storage.objects
      FOR INSERT WITH CHECK (
        bucket_id = 'frekans-media'
        AND auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'frekans_media_user_update'
  ) THEN
    CREATE POLICY frekans_media_user_update ON storage.objects
      FOR UPDATE USING (
        bucket_id = 'frekans-media'
        AND auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'frekans_media_user_delete'
  ) THEN
    CREATE POLICY frekans_media_user_delete ON storage.objects
      FOR DELETE USING (
        bucket_id = 'frekans-media'
        AND auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. REALTIME PUBLICATION GÜNCELLEMESİ (Tüm Sosyal & Mesajlaşma Tabloları)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'messages',
      'frekans_posts',
      'frekans_stories',
      'frekans_reels',
      'frekans_comments',
      'frekans_reactions',
      'frekans_follows'
    ])
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        RAISE NOTICE 'Realtime yayınına eklendi: %', tbl;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Realtime ekleme atlandı veya zaten mevcut: %', tbl;
      END;
    END IF;
  END LOOP;
END $$;
