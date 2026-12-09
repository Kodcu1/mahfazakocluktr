-- ============================================================================
-- MAHFAZA.CO 2.0 — FREKANS SOSYAL AĞ & HİKÂYE/STORAGE FİNAL MİGRASYONU
-- ============================================================================
-- UYARI: BU SQL DOSYASI CANLI VERİTABANINDA OTOMATİK OLARAK ÇALIŞTIRILMAMIŞTIR.
-- Uygulamak için Supabase SQL Editor üzerinden inceleyip manuel çalıştırınız.
--
-- ÖZELLİKLER:
--   * %100 İdempotent (IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS)
--   * SIFIR yıkıcı veri komutu (DROP TABLE, TRUNCATE veya veri silen DELETE YOK)
--   * Sıfır sahte kullanıcı veya sahte gönderi (yalnızca 8 resmi boş topluluk odası)
--   * Metin hikâyeleri (story_type = 'text') için storage.objects 42501 kök neden temizliği
--   * Repost, Alıntı (Quote), Yanıt İzni (reply_permission), Topluluklar, Özel Akışlar ve Bildirimler
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. STORAGE.OBJECTS 42501 TRIGGER TEMİZLİĞİ (METİN HİKÂYELERİ & MEDYA ONARIMI)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  trg_rec RECORD;
  fn_def text;
BEGIN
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
    END IF;
  END LOOP;
END $$;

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
-- 2. FREKANS_COMMUNITIES & FREKANS_COMMUNITY_MEMBERS (EĞİTİM TOPLULUK ODALARI)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Eğitim',
  is_official boolean NOT NULL DEFAULT true,
  members_count int NOT NULL DEFAULT 0 CHECK (members_count >= 0),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.frekans_community_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id uuid NOT NULL REFERENCES public.frekans_communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'admin')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_frekans_communities_slug ON public.frekans_communities(slug);
CREATE INDEX IF NOT EXISTS idx_frekans_community_members_user ON public.frekans_community_members(user_id);
CREATE INDEX IF NOT EXISTS idx_frekans_community_members_comm ON public.frekans_community_members(community_id);

-- Üye sayacını otomatik senkronize eden güvenli trigger
CREATE OR REPLACE FUNCTION public.sync_frekans_community_member_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.frekans_communities
    SET members_count = (
      SELECT COUNT(*)::int FROM public.frekans_community_members WHERE community_id = NEW.community_id
    )
    WHERE id = NEW.community_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.frekans_communities
    SET members_count = (
      SELECT COUNT(*)::int FROM public.frekans_community_members WHERE community_id = OLD.community_id
    )
    WHERE id = OLD.community_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_frekans_community_members ON public.frekans_community_members;
CREATE TRIGGER trg_sync_frekans_community_members
  AFTER INSERT OR DELETE ON public.frekans_community_members
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_frekans_community_member_count();

ALTER TABLE public.frekans_communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frekans_community_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_communities_select_auth" ON public.frekans_communities;
CREATE POLICY "frekans_communities_select_auth"
  ON public.frekans_communities FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_communities_manage_coach" ON public.frekans_communities;
CREATE POLICY "frekans_communities_manage_coach"
  ON public.frekans_communities FOR ALL
  TO authenticated
  USING (public.is_coach())
  WITH CHECK (public.is_coach());

DROP POLICY IF EXISTS "frekans_community_members_select_auth" ON public.frekans_community_members;
CREATE POLICY "frekans_community_members_select_auth"
  ON public.frekans_community_members FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_community_members_insert_own" ON public.frekans_community_members;
CREATE POLICY "frekans_community_members_insert_own"
  ON public.frekans_community_members FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "frekans_community_members_delete_own" ON public.frekans_community_members;
CREATE POLICY "frekans_community_members_delete_own"
  ON public.frekans_community_members FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- 8 Resmi Eğitim Topluluğu Tohumu (Sıfır sahte üye / sıfır sahte gönderi)
INSERT INTO public.frekans_communities (slug, name, description, category, is_official, members_count)
VALUES
  ('yks-sayisal', 'YKS Sayısal Çalışma Odası', 'TYT-AYT Matematik, Fizik, Kimya ve Biyoloji soru tartışmaları ile strateji paylaşımları.', 'YKS', true, 0),
  ('yks-esit-agirlik', 'YKS Eşit Ağırlık', 'Edebiyat, Tarih, Coğrafya ve Matematik denge planlaması yapan adaylar için ortak alan.', 'YKS', true, 0),
  ('yks-sozel', 'YKS Sözel & Dil', 'Okuma, paragraf hızı, sözel branş analizleri ve yabancı dil çalışma notları.', 'YKS', true, 0),
  ('lgs-hazirlik', 'LGS Hazırlık Kulübü', 'Yeni nesil sorular, haftalık deneme takibi ve günlük odak disiplini.', 'LGS', true, 0),
  ('kpss-hazirlik', 'KPSS Genel Yetenek & Kültür', 'Tarih, Vatandaşlık, Türkçe ve Matematik tekrar programları.', 'KPSS', true, 0),
  ('tarih-ogretmenleri', 'Tarih Öğretmenleri Odası', 'Tarih müfredatı, kronoloji teknikleri ve örnek ders anlatım materyalleri.', 'Öğretmenler', true, 0),
  ('egitim-ve-ogretim', 'Eğitim ve Öğretim', 'Verimli ders çalışma yöntemleri, odaklanma protokolleri ve koçluk önerileri.', 'Eğitim', true, 0),
  ('kitap-ve-kaynak', 'Kitap & Kaynak Önerileri', 'Sınav branşlarına göre kaynak kitap değerlendirmeleri ve okuma notları.', 'Kitaplar', true, 0)
ON CONFLICT (slug) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. FREKANS_POSTS: REPOST, ALINTI, YANIT İZNİ VE TOPLULUK KOLONLARI
-- ----------------------------------------------------------------------------
ALTER TABLE public.frekans_posts
  ADD COLUMN IF NOT EXISTS reply_permission text NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS allow_quote boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS quoted_post_id uuid REFERENCES public.frekans_posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS repost_of_id uuid REFERENCES public.frekans_posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS community_id uuid REFERENCES public.frekans_communities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS community_name text,
  ADD COLUMN IF NOT EXISTS reposts_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allow_comments boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS media_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS academic_share jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_frekans_posts_reply_permission'
      AND conrelid = 'public.frekans_posts'::regclass
  ) THEN
    ALTER TABLE public.frekans_posts
      ADD CONSTRAINT chk_frekans_posts_reply_permission
      CHECK (reply_permission IN ('public', 'followers', 'mentioned'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_frekans_posts_community ON public.frekans_posts(community_id, created_at DESC)
  WHERE community_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_frekans_posts_quoted ON public.frekans_posts(quoted_post_id)
  WHERE quoted_post_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. FREKANS_CUSTOM_FEEDS (KULLANICIYA ÖZEL AKIŞ SEKMELERİ)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_custom_feeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  subjects text[] NOT NULL DEFAULT '{}'::text[],
  hashtags text[] NOT NULL DEFAULT '{}'::text[],
  community_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  pinned boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_frekans_custom_feeds_owner ON public.frekans_custom_feeds(owner_id, pinned DESC, created_at ASC);

ALTER TABLE public.frekans_custom_feeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_custom_feeds_manage_own" ON public.frekans_custom_feeds;
CREATE POLICY "frekans_custom_feeds_manage_own"
  ON public.frekans_custom_feeds FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 5. FREKANS_NOTIFICATIONS (REPOST / ALINTI / YORUM / BEĞENİ / TOPLULUK)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_name text NOT NULL DEFAULT '',
  actor_username text NOT NULL DEFAULT '',
  actor_avatar text,
  type text NOT NULL CHECK (type IN ('like', 'comment', 'follow', 'follow_request', 'mention', 'repost', 'quote', 'community')),
  text text NOT NULL DEFAULT '',
  target_post_id uuid REFERENCES public.frekans_posts(id) ON DELETE CASCADE,
  target_reel_id uuid,
  target_username text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_frekans_notifications_recipient ON public.frekans_notifications(recipient_id, created_at DESC);

ALTER TABLE public.frekans_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_notifications_select_own" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_select_own"
  ON public.frekans_notifications FOR SELECT
  TO authenticated
  USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "frekans_notifications_insert_actor" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_insert_actor"
  ON public.frekans_notifications FOR INSERT
  TO authenticated
  WITH CHECK (actor_id = auth.uid());

DROP POLICY IF EXISTS "frekans_notifications_update_own" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_update_own"
  ON public.frekans_notifications FOR UPDATE
  TO authenticated
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS "frekans_notifications_delete_own" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_delete_own"
  ON public.frekans_notifications FOR DELETE
  TO authenticated
  USING (recipient_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 6. FREKANS_STORIES: METİN HİKÂYESİ, NULLABLE MEDIA_URL VE RLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.frekans_stories
  ADD COLUMN IF NOT EXISTS story_type text NOT NULL DEFAULT 'image',
  ADD COLUMN IF NOT EXISTS text_content text,
  ADD COLUMN IF NOT EXISTS background_color text,
  ADD COLUMN IF NOT EXISTS bg_gradient text,
  ADD COLUMN IF NOT EXISTS emoji_overlay text,
  ADD COLUMN IF NOT EXISTS font_style text,
  ADD COLUMN IF NOT EXISTS duration_seconds int NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS privacy text NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS hidden_from_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

ALTER TABLE public.frekans_stories
  ALTER COLUMN media_url DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_frekans_stories_expires_at ON public.frekans_stories(expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_frekans_stories_author_id ON public.frekans_stories(author_id);

ALTER TABLE public.frekans_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_stories_select_authenticated" ON public.frekans_stories;
DROP POLICY IF EXISTS "frekans_stories_select_public" ON public.frekans_stories;
DROP POLICY IF EXISTS "frekans_stories_select_policy" ON public.frekans_stories;
CREATE POLICY "frekans_stories_select_policy"
  ON public.frekans_stories FOR SELECT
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

DROP POLICY IF EXISTS "frekans_stories_insert_own" ON public.frekans_stories;
DROP POLICY IF EXISTS "frekans_stories_insert_auth" ON public.frekans_stories;
CREATE POLICY "frekans_stories_insert_own"
  ON public.frekans_stories FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_stories_update_own" ON public.frekans_stories;
DROP POLICY IF EXISTS "frekans_stories_update_auth" ON public.frekans_stories;
CREATE POLICY "frekans_stories_update_own"
  ON public.frekans_stories FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_stories_delete_own" ON public.frekans_stories;
DROP POLICY IF EXISTS "frekans_stories_delete_auth" ON public.frekans_stories;
CREATE POLICY "frekans_stories_delete_own"
  ON public.frekans_stories FOR DELETE
  TO authenticated
  USING (author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 7. FREKANS_COMMENTS & FREKANS_REACTIONS (REPOST + EMOJI + REELS UYUMU)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid REFERENCES public.frekans_posts(id) ON DELETE CASCADE,
  reel_id uuid,
  parent_id uuid REFERENCES public.frekans_comments(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL DEFAULT '',
  author_username text NOT NULL DEFAULT '',
  author_avatar text,
  text text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.frekans_comments
  ADD COLUMN IF NOT EXISTS reel_id uuid,
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.frekans_comments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS author_username text DEFAULT '',
  ADD COLUMN IF NOT EXISTS author_avatar text;

ALTER TABLE public.frekans_comments
  ALTER COLUMN post_id DROP NOT NULL;

ALTER TABLE public.frekans_reactions
  ALTER COLUMN post_id DROP NOT NULL;

ALTER TABLE public.frekans_reactions
  ADD COLUMN IF NOT EXISTS reel_id uuid,
  ADD COLUMN IF NOT EXISTS emoji text;

-- Eski reaction_type check constraint varsa 'repost' dahil et
DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.frekans_reactions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%reaction_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.frekans_reactions DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  ALTER TABLE public.frekans_reactions
    ADD CONSTRAINT chk_frekans_reactions_type
    CHECK (reaction_type IN ('like', 'save', 'emoji', 'repost'));
END $$;

-- ----------------------------------------------------------------------------
-- 8. STORAGE (frekans-media) VE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'frekans-media',
  'frekans-media',
  true,
  20971520,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 20971520,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];

DROP POLICY IF EXISTS "frekans_media_public_select" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_public_read" ON storage.objects;
CREATE POLICY "frekans_media_public_select"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'frekans-media');

DROP POLICY IF EXISTS "frekans_media_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_user_insert" ON storage.objects;
CREATE POLICY "frekans_media_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'frekans-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "frekans_media_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_user_update" ON storage.objects;
CREATE POLICY "frekans_media_owner_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'frekans-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'frekans-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "frekans_media_owner_delete" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_user_delete" ON storage.objects;
CREATE POLICY "frekans_media_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'frekans-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'frekans_posts',
      'frekans_stories',
      'frekans_reels',
      'frekans_comments',
      'frekans_reactions',
      'frekans_follows',
      'frekans_communities',
      'frekans_community_members',
      'frekans_notifications'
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
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 9. DOĞRULAMA SORGULARI (Çalıştırma sonrası kontrol için)
-- ----------------------------------------------------------------------------
SELECT slug, name, members_count FROM public.frekans_communities ORDER BY slug;
SELECT column_name, is_nullable FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'frekans_stories' AND column_name IN ('media_url', 'story_type', 'text_content');
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'frekans_posts' AND column_name IN ('reply_permission', 'allow_quote', 'quoted_post_id', 'community_id', 'reposts_count');
