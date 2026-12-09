-- ============================================================================
-- MAHFAZA.CO 2.0 — UNEXECUTED / NON-DESTRUCTIVE COMPLETE REPAIR SQL
-- MESAJLAŞMA + FREKANS HİKÂYELERİ + REELS + STORAGE + REALTIME SENKRONİZASYONU
-- ============================================================================
-- UYARI: Bu dosya canlı veritabanında OTOMATİK OLARAK ÇALIŞTIRILMAMIŞTIR.
--   * %100 İdempotent (IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS)
--   * SIFIR yıkıcı komut (DROP TABLE / TRUNCATE / DROP COLUMN içermez)
--   * Mevcut kullanıcıları, mesajları, gönderileri, hikâyeleri ve reels kayıtlarını korur.
-- Supabase SQL Editor üzerinden inceleyip onayladıktan sonra manuel çalıştırınız.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. MESSAGES TABLOSU: ŞEMA UYUMU, RECEIVER_ID, TRIGGER VE RLS POLİTİKALARI
-- ----------------------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS receiver_id uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS content text,
  ADD COLUMN IF NOT EXISTS text text,
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

-- Mevcut mesajlarda receiver_id boş ise yalnızca WHERE receiver_id IS NULL olanları doldur
UPDATE public.messages m
SET receiver_id = CASE
  WHEN m.sender_role = 'coach' THEN m.student_id
  ELSE COALESCE(m.coach_id, p.coach_id)
END
FROM public.profiles p
WHERE p.id = m.student_id
  AND m.receiver_id IS NULL
  AND (
    CASE
      WHEN m.sender_role = 'coach' THEN m.student_id
      ELSE COALESCE(m.coach_id, p.coach_id)
    END
  ) IS NOT NULL;

-- UPDATE sırasında yalnızca okundu durumu değişebilsin; mesaj içeriği veya taraflar değiştirilemesin
CREATE OR REPLACE FUNCTION public.enforce_messages_read_only_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.coach_id IS DISTINCT FROM OLD.coach_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.receiver_id IS DISTINCT FROM OLD.receiver_id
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

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_select_student_or_coach" ON public.messages;
CREATE POLICY "messages_select_student_or_coach"
  ON public.messages FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "messages_insert_student_or_coach" ON public.messages;
CREATE POLICY "messages_insert_student_or_coach"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (receiver_id IS NULL OR receiver_id <> sender_id)
    AND (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  );

DROP POLICY IF EXISTS "messages_update_read_status" ON public.messages;
CREATE POLICY "messages_update_read_status"
  ON public.messages FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));

DROP POLICY IF EXISTS "messages_delete_student_or_coach" ON public.messages;
CREATE POLICY "messages_delete_student_or_coach"
  ON public.messages FOR DELETE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

-- ----------------------------------------------------------------------------
-- 2. FREKANS STORIES: GİZLİLİK KOLONU, SÜRE KONTROLLÜ RLS VE OWNER POLİTİKALARI
--    (KESİN KURAL: Otomatik silme/cleanup RPC oluşturulmaz)
-- ----------------------------------------------------------------------------
ALTER TABLE public.frekans_stories
  ADD COLUMN IF NOT EXISTS hidden_from_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS privacy text NOT NULL DEFAULT 'public';

ALTER TABLE public.frekans_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_stories_select_authenticated" ON public.frekans_stories;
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

DROP POLICY IF EXISTS "frekans_stories_insert_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_insert_own"
  ON public.frekans_stories
  FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_stories_update_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_update_own"
  ON public.frekans_stories
  FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_stories_delete_own" ON public.frekans_stories;
CREATE POLICY "frekans_stories_delete_own"
  ON public.frekans_stories
  FOR DELETE
  TO authenticated
  USING (author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. FREKANS REELS: TABLO, EKSİK KOLONLAR, İNDEKSLER VE RLS POLİTİKALARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name text NOT NULL DEFAULT '',
  author_username text NOT NULL DEFAULT '',
  author_avatar text,
  author_verified boolean NOT NULL DEFAULT false,
  video_url text,
  cover_url text,
  poster_gradient text NOT NULL DEFAULT 'from-[#111827] via-[#115E59] to-[#0F766E]',
  caption text NOT NULL DEFAULT '',
  subject_tag text NOT NULL DEFAULT 'Genel',
  category text,
  hashtags text[] NOT NULL DEFAULT '{}'::text[],
  tagged_usernames text[] NOT NULL DEFAULT '{}'::text[],
  duration_label text NOT NULL DEFAULT '0:30',
  likes_count integer NOT NULL DEFAULT 0,
  comments_count integer NOT NULL DEFAULT 0,
  views_count integer NOT NULL DEFAULT 0,
  shares_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.frekans_reels
  ADD COLUMN IF NOT EXISTS author_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS likes_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comments_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS views_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_frekans_reels_created_at
  ON public.frekans_reels(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_frekans_reels_author_created
  ON public.frekans_reels(author_id, created_at DESC);

ALTER TABLE public.frekans_reels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_reels_select_authenticated" ON public.frekans_reels;
CREATE POLICY "frekans_reels_select_authenticated"
  ON public.frekans_reels
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_reels_insert_own" ON public.frekans_reels;
CREATE POLICY "frekans_reels_insert_own"
  ON public.frekans_reels
  FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_reels_update_own" ON public.frekans_reels;
CREATE POLICY "frekans_reels_update_own"
  ON public.frekans_reels
  FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_reels_delete_own" ON public.frekans_reels;
CREATE POLICY "frekans_reels_delete_own"
  ON public.frekans_reels
  FOR DELETE
  TO authenticated
  USING (author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 4. FREKANS_COMMENTS & FREKANS_REACTIONS: REELS DESTEĞİ + GÜVENLİ RLS
-- ----------------------------------------------------------------------------
-- 4A. frekans_comments
ALTER TABLE public.frekans_comments
  ALTER COLUMN post_id DROP NOT NULL;

ALTER TABLE public.frekans_comments
  ADD COLUMN IF NOT EXISTS reel_id uuid REFERENCES public.frekans_reels(id) ON DELETE CASCADE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_frekans_comments_target_present'
      AND conrelid = 'public.frekans_comments'::regclass
  ) THEN
    ALTER TABLE public.frekans_comments
      ADD CONSTRAINT chk_frekans_comments_target_present
      CHECK (post_id IS NOT NULL OR reel_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_frekans_comments_reel_created
  ON public.frekans_comments(reel_id, created_at ASC)
  WHERE reel_id IS NOT NULL;

ALTER TABLE public.frekans_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_comments_select_authenticated" ON public.frekans_comments;
CREATE POLICY "frekans_comments_select_authenticated"
  ON public.frekans_comments
  FOR SELECT
  TO authenticated
  USING (
    reel_id IS NOT NULL
    OR EXISTS (
      SELECT 1
      FROM public.frekans_posts p
      WHERE p.id = frekans_comments.post_id
        AND (
          p.visibility = 'public'
          OR p.author_id = auth.uid()
          OR EXISTS (
            SELECT 1
            FROM public.frekans_follows f
            WHERE f.follower_id = auth.uid()
              AND f.following_id = p.author_id
              AND f.status = 'accepted'
          )
        )
    )
  );

DROP POLICY IF EXISTS "frekans_comments_insert_own" ON public.frekans_comments;
CREATE POLICY "frekans_comments_insert_own"
  ON public.frekans_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND (post_id IS NOT NULL OR reel_id IS NOT NULL)
  );

DROP POLICY IF EXISTS "frekans_comments_update_own_or_post_owner" ON public.frekans_comments;
CREATE POLICY "frekans_comments_update_own_or_post_owner"
  ON public.frekans_comments
  FOR UPDATE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.frekans_posts p
      WHERE p.id = frekans_comments.post_id
        AND p.author_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.frekans_reels r
      WHERE r.id = frekans_comments.reel_id
        AND r.author_id = auth.uid()
    )
  )
  WITH CHECK (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.frekans_posts p
      WHERE p.id = frekans_comments.post_id
        AND p.author_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.frekans_reels r
      WHERE r.id = frekans_comments.reel_id
        AND r.author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "frekans_comments_delete_own_or_post_owner" ON public.frekans_comments;
CREATE POLICY "frekans_comments_delete_own_or_post_owner"
  ON public.frekans_comments
  FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.frekans_posts p
      WHERE p.id = frekans_comments.post_id
        AND p.author_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.frekans_reels r
      WHERE r.id = frekans_comments.reel_id
        AND r.author_id = auth.uid()
    )
  );

-- 4B. frekans_reactions
ALTER TABLE public.frekans_reactions
  ALTER COLUMN post_id DROP NOT NULL;

ALTER TABLE public.frekans_reactions
  ADD COLUMN IF NOT EXISTS reel_id uuid REFERENCES public.frekans_reels(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS emoji text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_frekans_reactions_target_present'
      AND conrelid = 'public.frekans_reactions'::regclass
  ) THEN
    ALTER TABLE public.frekans_reactions
      ADD CONSTRAINT chk_frekans_reactions_target_present
      CHECK (post_id IS NOT NULL OR reel_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_frekans_reactions_reel
  ON public.frekans_reactions(reel_id)
  WHERE reel_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_frekans_reactions_reel_unique
  ON public.frekans_reactions(reel_id, user_id, reaction_type)
  WHERE reel_id IS NOT NULL;

ALTER TABLE public.frekans_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_reactions_select_authenticated" ON public.frekans_reactions;
CREATE POLICY "frekans_reactions_select_authenticated"
  ON public.frekans_reactions
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "frekans_reactions_manage_own" ON public.frekans_reactions;
DROP POLICY IF EXISTS "frekans_reactions_insert_own" ON public.frekans_reactions;
DROP POLICY IF EXISTS "frekans_reactions_update_own" ON public.frekans_reactions;
DROP POLICY IF EXISTS "frekans_reactions_delete_own" ON public.frekans_reactions;

CREATE POLICY "frekans_reactions_insert_own"
  ON public.frekans_reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (post_id IS NOT NULL OR reel_id IS NOT NULL)
  );

CREATE POLICY "frekans_reactions_update_own"
  ON public.frekans_reactions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "frekans_reactions_delete_own"
  ON public.frekans_reactions
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.frekans_posts p
      WHERE p.id = frekans_reactions.post_id AND p.author_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.frekans_reels r
      WHERE r.id = frekans_reactions.reel_id AND r.author_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE: FREKANS-MEDIA BUCKET (20 MB, JPEG/PNG/WEBP/MP4) & OWNER RLS
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'frekans-media',
  'frekans-media',
  true,
  20971520,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = 20971520,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4'];

DROP POLICY IF EXISTS "frekans_media_public_select" ON storage.objects;
CREATE POLICY "frekans_media_public_select"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'frekans-media');

DROP POLICY IF EXISTS "frekans_media_owner_insert" ON storage.objects;
CREATE POLICY "frekans_media_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'frekans-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "frekans_media_owner_update" ON storage.objects;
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
CREATE POLICY "frekans_media_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'frekans-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION (CANLI ANLIK SENKRONİZASYON)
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
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
