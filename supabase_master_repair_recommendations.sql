-- ============================================================================
-- MAHFAZA.CO 2.0 — UNEXECUTED / NON-DESTRUCTIVE MASTER REPAIR SQL RECOMMENDATIONS
-- ============================================================================
-- UYARI: Bu dosya otomatik olarak ÇALIŞTIRILMAMIŞTIR (UNEXECUTED).
-- Canlı veritabanında herhangi bir tablo/kayıt silmez; mevcut veriyi korur
-- ve tüm ifadeler idempotent (`IF NOT EXISTS` / `CREATE OR REPLACE`) yazılmıştır.
-- Supabase SQL Editor üzerinden inceleyip onayladıktan sonra manuel çalıştırınız.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. MESSAGES TABLOSU: Sütun Güncelleme Güvenliği + Realtime Yayın
-- ----------------------------------------------------------------------------
-- İstemci tarafından UPDATE atılırken yalnızca okundu bilgisi (is_read) değişebilsin;
-- mesaj içeriği, gönderen veya koç/öğrenci kimlikleri değiştirilemesin.
CREATE OR REPLACE FUNCTION public.enforce_messages_read_only_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.coach_id IS DISTINCT FROM OLD.coach_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.sender_role IS DISTINCT FROM OLD.sender_role
     OR NEW.content IS DISTINCT FROM OLD.content
     OR NEW.text IS DISTINCT FROM OLD.text
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Mesaj içeriği veya tarafları güncellenemez; yalnızca okundu durumu güncellenebilir.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_read_only_update ON public.messages;
CREATE TRIGGER trg_messages_read_only_update
  BEFORE UPDATE ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_messages_read_only_update();

-- Realtime publication (canlı anlık mesajlaşma ve Frekans güncellemeleri)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'messages',
      'frekans_posts',
      'frekans_stories',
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
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. FREKANS STORIES: Gizlilik Kolonu, Süre Kontrollü RLS ve UPDATE Politikası
-- ----------------------------------------------------------------------------
-- Not: Süresi dolmuş hikâyeler veritabanından otomatik SİLİNMEZ.
-- Başka kullanıcılar yalnızca expires_at > now() olan ve gizlilik kuralına uyan
-- hikâyeleri görür; hikâye sahibi kendi geçmiş/süresi dolmuş hikâyesini görebilir.
ALTER TABLE public.frekans_stories
  ADD COLUMN IF NOT EXISTS hidden_from_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

ALTER TABLE public.frekans_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_stories_select_policy" ON public.frekans_stories;
CREATE POLICY "frekans_stories_select_policy"
  ON public.frekans_stories
  FOR SELECT
  TO authenticated
  USING (
    author_id = auth.uid()
    OR (
      expires_at > now()
      AND NOT (auth.uid() = ANY(COALESCE(hidden_from_ids, '{}'::uuid[])))
      AND (
        privacy = 'public'
        OR (
          privacy IN ('followers', 'close_friends')
          AND EXISTS (
            SELECT 1 FROM public.frekans_follows f
            WHERE f.follower_id = auth.uid()
              AND f.following_id = frekans_stories.author_id
              AND f.status = 'accepted'
          )
        )
        OR privacy = 'hidden_some'
      )
    )
  );

DROP POLICY IF EXISTS "frekans_stories_update_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_update_own"
  ON public.frekans_stories
  FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. FREKANS EK TABLOLAR VE OPSİYONEL KOLON GENİŞLETMELERİ
-- ----------------------------------------------------------------------------
-- İstemcinin emoji kolonu fallback'i çalışmaya devam eder; istenirse doğrudan kolon eklenebilir:
ALTER TABLE public.frekans_reactions
  ADD COLUMN IF NOT EXISTS emoji text;

ALTER TABLE public.frekans_posts
  ADD COLUMN IF NOT EXISTS allow_comments boolean NOT NULL DEFAULT true;

-- İsteğe bağlı profil gizlilik/sosyal alanları
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_tagging boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_comments boolean NOT NULL DEFAULT true;

-- Hikâye görüntüleyenler tablosu (kalıcı viewer listesi)
CREATE TABLE IF NOT EXISTS public.frekans_story_views (
  story_id uuid NOT NULL REFERENCES public.frekans_stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  viewer_name text NOT NULL,
  viewer_username text NOT NULL,
  viewer_avatar text,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);

ALTER TABLE public.frekans_story_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "story_views_insert_own" ON public.frekans_story_views;
CREATE POLICY "story_views_insert_own"
  ON public.frekans_story_views
  FOR INSERT
  TO authenticated
  WITH CHECK (viewer_id = auth.uid());

DROP POLICY IF EXISTS "story_views_select_owner_or_self" ON public.frekans_story_views;
CREATE POLICY "story_views_select_owner_or_self"
  ON public.frekans_story_views
  FOR SELECT
  TO authenticated
  USING (
    viewer_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.frekans_stories s
      WHERE s.id = frekans_story_views.story_id
        AND s.author_id = auth.uid()
    )
  );

-- Reels, Koleksiyonlar ve Öne Çıkanlar için kalıcı tablo önerileri
CREATE TABLE IF NOT EXISTS public.frekans_reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  author_username text NOT NULL,
  author_avatar text,
  video_url text,
  cover_url text,
  poster_gradient text NOT NULL DEFAULT 'from-[#111827] via-[#115E59] to-[#0F766E]',
  caption text NOT NULL DEFAULT '',
  subject_tag text NOT NULL DEFAULT 'Genel',
  category text,
  hashtags text[] NOT NULL DEFAULT '{}'::text[],
  tagged_usernames text[] NOT NULL DEFAULT '{}'::text[],
  duration_label text NOT NULL DEFAULT '0:30',
  shares_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.frekans_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_private boolean NOT NULL DEFAULT true,
  post_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.frekans_highlights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Eğitim',
  cover_gradient text NOT NULL DEFAULT 'from-[#111827] to-[#0F766E]',
  story_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. STORAGE BUCKET LİMİT HİZALAMASI (20 MB)
-- ----------------------------------------------------------------------------
UPDATE storage.buckets
SET
  file_size_limit = 20971520,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm']
WHERE id = 'frekans-media';
