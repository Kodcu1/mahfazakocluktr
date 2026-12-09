-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 13: FREKANS KALICI YORUMLAR, BENZERSİZ KULLANICI ADI & MESAJLAŞMA RLS
-- ============================================================================
-- Özellikler:
--   * %100 İdempotent (birden fazla kez hatasız çalıştırılabilir)
--   * SIFIR yıkıcı tablo/kolon komutu (DROP TABLE / TRUNCATE / DROP COLUMN içermez)
--   * frekans_comments tablosu ve RLS politikaları
--   * profiles.username küçük/büyük harf duyarsız benzersizlik indeksi
--   * messages tablosu RLS ve şema uyumluluk garantisi
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FREKANS_COMMENTS TABLOSU VE RLS POLİTİKALARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.frekans_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.frekans_posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name text NOT NULL DEFAULT '',
  author_username text NOT NULL DEFAULT '',
  author_avatar text,
  text text NOT NULL,
  parent_comment_id uuid REFERENCES public.frekans_comments(id) ON DELETE CASCADE,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_frekans_comments_post_created
  ON public.frekans_comments(post_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_frekans_comments_parent
  ON public.frekans_comments(parent_comment_id)
  WHERE parent_comment_id IS NOT NULL;

ALTER TABLE public.frekans_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_comments_select_authenticated" ON public.frekans_comments;
CREATE POLICY "frekans_comments_select_authenticated"
  ON public.frekans_comments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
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
  ON public.frekans_comments FOR INSERT
  TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "frekans_comments_update_own_or_post_owner" ON public.frekans_comments;
CREATE POLICY "frekans_comments_update_own_or_post_owner"
  ON public.frekans_comments FOR UPDATE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.frekans_posts p
      WHERE p.id = frekans_comments.post_id
        AND p.author_id = auth.uid()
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
  );

DROP POLICY IF EXISTS "frekans_comments_delete_own_or_post_owner" ON public.frekans_comments;
CREATE POLICY "frekans_comments_delete_own_or_post_owner"
  ON public.frekans_comments FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.frekans_posts p
      WHERE p.id = frekans_comments.post_id
        AND p.author_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 2. PROFILES.USERNAME KÜÇÜK/BÜYÜK HARF DUYARSIZ BENZERSİZLİK İNDEKSİ
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower_unique
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL AND trim(username) <> '';

-- ----------------------------------------------------------------------------
-- 3. MESSAGES TABLOSU RLS VE ŞEMA UYUMLULUĞU
-- ----------------------------------------------------------------------------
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
    AND (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  );

DROP POLICY IF EXISTS "messages_update_read_status" ON public.messages;
CREATE POLICY "messages_update_read_status"
  ON public.messages FOR UPDATE
  TO authenticated
  USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
  WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));
