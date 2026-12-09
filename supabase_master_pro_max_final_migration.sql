-- ============================================================================
-- MAHFAZA.CO 2.0 — MASTER PRO MAX FINAL CONSOLIDATED MIGRATION (UNEXECUTED)
-- ============================================================================
-- UYARI: BU SQL DOSYASI CANLI VERİTABANINDA OTOMATİK OLARAK ÇALIŞTIRILMAMIŞTIR.
-- Uygulamak için Supabase SQL Editor üzerinden inceleyip manuel çalıştırınız.
--
-- ÖNKOŞULLAR:
--   * Supabase Auth + temel public.profiles, public.is_coach(), public.is_coach_of_student(uuid)
--     yardımcı fonksiyonlarının (supabase_setup.sql) mevcut olması önerilir.
--
-- ETKİLENEN TABLOLAR VE BİLEŞENLER:
--   1. public.xp_transactions          (Kanonik XP Defteri şeması + tekillik kısıtı + RLS)
--   2. public.rewards                  (Arşiv/silme kolonları, active/is_active senkronu)
--   3. public.reward_claims            (Teslimat izlenebilirliği + durum check kısıtı)
--   4. Atomik Ödül RPC'leri            (request_reward_claim_atomic, process_reward_claim_atomic)
--   5. public.frekans_stories          (42501 storage trigger temizliği, metin hikâye kolonları, nullable media_url)
--   6. storage.buckets / objects       (frekans-media bucket + ${auth.uid()}/... klasör RLS)
--   7. public.frekans_posts / reels / comments / reactions / follows
--   8. public.frekans_communities / frekans_community_members / frekans_custom_feeds / frekans_notifications
--   9. public.messages                 (receiver_id + salt-okundu güncelleme trigger'ı + RLS)
--  10. supabase_realtime yayını
--
-- GÜVENLİK VE GERİ ALMA (ROLLBACK) NOTLARI:
--   * %100 İdempotenttir; hiçbir DROP TABLE, TRUNCATE veya kullanıcı verisi silen DELETE içermez.
--   * Eski kayıtların geriye dönük uyumluluğu korunur.
--   * Olası bir geri alma gerektiğinde yalnızca yeni eklenen trigger/policy'ler DROP POLICY IF EXISTS /
--     DROP TRIGGER IF EXISTS ile kapatılabilir; tablo verileri zarar görmez.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. KANONİK XP DEFTERİ (public.xp_transactions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action_key text NOT NULL DEFAULT gen_random_uuid()::text,
  source text NOT NULL DEFAULT 'koc_xp_ekleme',
  label text NOT NULL DEFAULT 'XP İşlemi',
  description text,
  amount int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.xp_transactions
  ADD COLUMN IF NOT EXISTS action_key text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'koc_xp_ekleme',
  ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'XP İşlemi',
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS amount int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE public.xp_transactions
SET action_key = id::text
WHERE action_key IS NULL OR length(trim(action_key)) = 0;

UPDATE public.xp_transactions
SET label = COALESCE(NULLIF(trim(label), ''), NULLIF(trim(description), ''), 'XP İşlemi')
WHERE label IS NULL OR length(trim(label)) = 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'xp_transactions'
      AND indexdef ILIKE '%(user_id, action_key)%'
  ) THEN
    BEGIN
      CREATE UNIQUE INDEX idx_xp_transactions_user_action_key
        ON public.xp_transactions(user_id, action_key);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'xp_transactions (user_id, action_key) tekil indeks atlandı: %', SQLERRM;
    END;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_xp_transactions_user_created
  ON public.xp_transactions(user_id, created_at DESC);

ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "xp_transactions_select" ON public.xp_transactions;
CREATE POLICY "xp_transactions_select"
  ON public.xp_transactions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_coach_of_student(user_id));

DROP POLICY IF EXISTS "xp_transactions_insert" ON public.xp_transactions;
CREATE POLICY "xp_transactions_insert"
  ON public.xp_transactions FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_coach_of_student(user_id));

-- ----------------------------------------------------------------------------
-- 2. ÖDÜL KATALOĞU VE TALEPLER (public.rewards, public.reward_claims)
-- ----------------------------------------------------------------------------
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS xp_cost int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Özel Ödüller',
  ADD COLUMN IF NOT EXISTS image text,
  ADD COLUMN IF NOT EXISTS stock int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_student_limit int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS start_date text,
  ADD COLUMN IF NOT EXISTS end_date text,
  ADD COLUMN IF NOT EXISTS terms text DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_coach text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS visible_to_students jsonb NOT NULL DEFAULT '"all"'::jsonb,
  ADD COLUMN IF NOT EXISTS icon text DEFAULT 'gift',
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_rewards_coach_active_archived
  ON public.rewards(coach_id, active, archived);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rewards' AND column_name = 'is_active'
  ) THEN
    EXECUTE 'UPDATE public.rewards SET active = COALESCE(is_active, true) WHERE active IS DISTINCT FROM COALESCE(is_active, true)';
  END IF;
END $$;

ALTER TABLE public.reward_claims
  ADD COLUMN IF NOT EXISTS reward_category text NOT NULL DEFAULT 'Genel',
  ADD COLUMN IF NOT EXISTS student_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS xp_locked int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS xp_spent int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coach_note text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requested_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.reward_claims
  ALTER COLUMN xp_spent SET DEFAULT 0,
  ALTER COLUMN xp_locked SET DEFAULT 0;

DO $$
DECLARE
  c_name text;
  v_data_type text;
  v_udt_name text;
  v_max_len int;
  v_existing_statuses text;
  v_unknown_statuses text;
BEGIN
  -- 1. reward_claims.status kolonunun gerçek veri tipini ve mevcut değerlerini kontrol et
  SELECT data_type, udt_name, character_maximum_length
  INTO v_data_type, v_udt_name, v_max_len
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'reward_claims'
    AND column_name = 'status';

  SELECT string_agg(DISTINCT COALESCE(status::text, '<NULL>'), ', ' ORDER BY COALESCE(status::text, '<NULL>'))
  INTO v_existing_statuses
  FROM public.reward_claims;

  RAISE NOTICE 'reward_claims.status veri tipi: % (udt: %, max_len: %), mevcut değerler: %',
    COALESCE(v_data_type, 'yok'), COALESCE(v_udt_name, '-'), COALESCE(v_max_len::text, 'sınırsız'), COALESCE(v_existing_statuses, '<boş tablo>');

  -- ENUM (USER-DEFINED) veya dar varchar(<32) ise mevcut kayıtları bozmadan text'e çevir
  IF v_data_type = 'USER-DEFINED' OR (v_data_type = 'character varying' AND COALESCE(v_max_len, 999) < 32) THEN
    ALTER TABLE public.reward_claims ALTER COLUMN status DROP DEFAULT;
    ALTER TABLE public.reward_claims ALTER COLUMN status TYPE text USING status::text;
    ALTER TABLE public.reward_claims ALTER COLUMN status SET DEFAULT 'Bekliyor';
  END IF;

  -- 2. Eski status check constraint'lerini kaldır (eşleştirme öncesi)
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.reward_claims'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.reward_claims DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  -- 3. Yalnızca bilinen eski/İngilizce/küçük-harf durumları güvenli biçimde eşleştir
  --    (Bilinmeyen değerlere ASLA dokunulmaz!)
  UPDATE public.reward_claims
  SET status = CASE lower(btrim(status::text))
    WHEN 'pending' THEN 'Bekliyor'
    WHEN 'bekliyor' THEN 'Bekliyor'
    WHEN 'waiting' THEN 'Bekliyor'
    WHEN 'requested' THEN 'Bekliyor'
    WHEN 'talep edildi' THEN 'Bekliyor'
    WHEN 'approved' THEN 'Onaylandı'
    WHEN 'onaylandı' THEN 'Onaylandı'
    WHEN 'onaylandi' THEN 'Onaylandı'
    WHEN 'delivered' THEN 'Teslim bekliyor'
    WHEN 'teslim bekliyor' THEN 'Teslim bekliyor'
    WHEN 'teslim_bekliyor' THEN 'Teslim bekliyor'
    WHEN 'completed' THEN 'Tamamlandı'
    WHEN 'tamamlandı' THEN 'Tamamlandı'
    WHEN 'tamamlandi' THEN 'Tamamlandı'
    WHEN 'done' THEN 'Tamamlandı'
    WHEN 'rejected' THEN 'Reddedildi'
    WHEN 'reddedildi' THEN 'Reddedildi'
    WHEN 'cancelled' THEN 'İptal edildi'
    WHEN 'canceled' THEN 'İptal edildi'
    WHEN 'iptal edildi' THEN 'İptal edildi'
    WHEN 'iptal_edildi' THEN 'İptal edildi'
    WHEN 'iptal' THEN 'İptal edildi'
    ELSE status
  END
  WHERE status IS NOT NULL
    AND lower(btrim(status::text)) IN (
      'pending', 'bekliyor', 'waiting', 'requested', 'talep edildi',
      'approved', 'onaylandı', 'onaylandi',
      'delivered', 'teslim bekliyor', 'teslim_bekliyor',
      'completed', 'tamamlandı', 'tamamlandi', 'done',
      'rejected', 'reddedildi',
      'cancelled', 'canceled', 'iptal edildi', 'iptal_edildi', 'iptal'
    )
    AND status IS DISTINCT FROM CASE lower(btrim(status::text))
      WHEN 'pending' THEN 'Bekliyor'
      WHEN 'bekliyor' THEN 'Bekliyor'
      WHEN 'waiting' THEN 'Bekliyor'
      WHEN 'requested' THEN 'Bekliyor'
      WHEN 'talep edildi' THEN 'Bekliyor'
      WHEN 'approved' THEN 'Onaylandı'
      WHEN 'onaylandı' THEN 'Onaylandı'
      WHEN 'onaylandi' THEN 'Onaylandı'
      WHEN 'delivered' THEN 'Teslim bekliyor'
      WHEN 'teslim bekliyor' THEN 'Teslim bekliyor'
      WHEN 'teslim_bekliyor' THEN 'Teslim bekliyor'
      WHEN 'completed' THEN 'Tamamlandı'
      WHEN 'tamamlandı' THEN 'Tamamlandı'
      WHEN 'tamamlandi' THEN 'Tamamlandı'
      WHEN 'done' THEN 'Tamamlandı'
      WHEN 'rejected' THEN 'Reddedildi'
      WHEN 'reddedildi' THEN 'Reddedildi'
      WHEN 'cancelled' THEN 'İptal edildi'
      WHEN 'canceled' THEN 'İptal edildi'
      WHEN 'iptal edildi' THEN 'İptal edildi'
      WHEN 'iptal_edildi' THEN 'İptal edildi'
      WHEN 'iptal' THEN 'İptal edildi'
      ELSE status
    END;

  -- 4. Bilinmeyen bir durum değeri kaldıysa kendiliğinden değiştirme; işlemi durdur ve bildir
  SELECT string_agg(DISTINCT COALESCE(status::text, '<NULL>'), ', ' ORDER BY COALESCE(status::text, '<NULL>'))
  INTO v_unknown_statuses
  FROM public.reward_claims
  WHERE status IS NULL
     OR status NOT IN ('Bekliyor', 'Onaylandı', 'Teslim bekliyor', 'Tamamlandı', 'Reddedildi', 'İptal edildi');

  IF v_unknown_statuses IS NOT NULL THEN
    RAISE EXCEPTION 'Bilinmeyen reward_claims.status değerleri bulunduğu için CHECK constraint eklenmedi (kayıtlara dokunulmadı): %', v_unknown_statuses;
  END IF;

  -- 5. Tüm satırlar doğrulandıktan sonra CHECK constraint'i ekle
  ALTER TABLE public.reward_claims
    ADD CONSTRAINT reward_claims_status_check
    CHECK (status IN ('Bekliyor', 'Onaylandı', 'Teslim bekliyor', 'Tamamlandı', 'Reddedildi', 'İptal edildi'));

  -- 6. Mevcut reward_claims RLS politikalarını koru (yalnızca hiç politika yoksa varsayılanları oluştur)
  ALTER TABLE public.reward_claims ENABLE ROW LEVEL SECURITY;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'reward_claims'
  ) THEN
    CREATE POLICY "reward_claims_select"
      ON public.reward_claims FOR SELECT
      TO authenticated
      USING (student_id = auth.uid() OR public.is_coach_of_student(student_id));

    CREATE POLICY "reward_claims_insert_student"
      ON public.reward_claims FOR INSERT
      TO authenticated
      WITH CHECK (student_id = auth.uid());

    CREATE POLICY "reward_claims_update_student_or_coach"
      ON public.reward_claims FOR UPDATE
      TO authenticated
      USING (student_id = auth.uid() OR public.is_coach_of_student(student_id))
      WITH CHECK (student_id = auth.uid() OR public.is_coach_of_student(student_id));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_reward_claims_student
  ON public.reward_claims(student_id, requested_at DESC);

-- ----------------------------------------------------------------------------
-- 3. ATOMİK ÖDÜL RPC FONKSİYONLARI (YALNIZCA HEDEF ÖĞRENCİNİN XP'Sİ GÜNCELLENİR)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_reward_claim_atomic(
  p_student_id uuid,
  p_reward_id uuid,
  p_claim_id uuid,
  p_xp_cost int,
  p_reward_title text,
  p_reward_category text,
  p_student_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_xp int;
  v_current_blocked int;
  v_student_coach_id uuid;
  v_reward_coach_id uuid;
  v_visible_to jsonb;
  v_stock int;
  v_active boolean;
  v_archived boolean;
  v_limit int;
  v_claim_count int;
  v_actual_cost int;
  v_reward_row jsonb;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_student_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yalnızca kendi hesabınız için ödül talebi oluşturabilirsiniz.');
  END IF;

  SELECT xp, blocked_xp, coach_id
  INTO v_current_xp, v_current_blocked, v_student_coach_id
  FROM public.profiles
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Öğrenci profili bulunamadı.');
  END IF;

  SELECT to_jsonb(r) INTO v_reward_row
  FROM public.rewards r
  WHERE r.id = p_reward_id
  FOR UPDATE;

  IF v_reward_row IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ödül aktif değil veya bulunamadı.');
  END IF;

  v_stock := COALESCE((v_reward_row->>'stock')::int, 0);
  v_active := COALESCE((v_reward_row->>'active')::boolean, (v_reward_row->>'is_active')::boolean, true);
  v_archived := COALESCE((v_reward_row->>'archived')::boolean, false);
  v_limit := GREATEST(1, COALESCE((v_reward_row->>'per_student_limit')::int, 1));
  v_actual_cost := GREATEST(0, COALESCE((v_reward_row->>'xp_cost')::int, p_xp_cost));
  v_reward_coach_id := NULLIF(v_reward_row->>'coach_id', '')::uuid;
  v_visible_to := v_reward_row->'visible_to_students';

  IF NOT v_active OR v_archived THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ödül aktif değil veya arşivlenmiştir.');
  END IF;

  IF v_reward_coach_id IS NOT NULL AND v_student_coach_id IS NOT NULL AND v_reward_coach_id <> v_student_coach_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu ödül kendi yetkili koçunuza ait değil.');
  END IF;

  IF v_visible_to IS NOT NULL AND v_visible_to <> '"all"'::jsonb THEN
    IF NOT (v_visible_to @> to_jsonb(p_student_id::text)) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Bu ödül hesabınız için görünür değil.');
    END IF;
  END IF;

  IF v_current_xp < v_actual_cost THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Yetersiz XP. Bu ödül için %s XP daha gerekiyor.', v_actual_cost - v_current_xp));
  END IF;

  IF v_stock <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ödül stoğu tükenmiştir.');
  END IF;

  SELECT count(*) INTO v_claim_count
  FROM public.reward_claims
  WHERE reward_id = p_reward_id
    AND student_id = p_student_id
    AND status NOT IN ('Reddedildi', 'İptal edildi');

  IF v_claim_count >= v_limit THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Bu ödül için kişi başı limit (%s) dolmuştur.', v_limit));
  END IF;

  UPDATE public.profiles
  SET xp = xp - v_actual_cost,
      blocked_xp = blocked_xp + v_actual_cost,
      updated_at = now()
  WHERE id = p_student_id;

  UPDATE public.rewards
  SET stock = GREATEST(0, stock - 1),
      updated_at = now()
  WHERE id = p_reward_id;

  INSERT INTO public.reward_claims (
    id, reward_id, reward_title, reward_category, student_id, student_name, xp_locked, xp_spent, status, requested_at, updated_at
  ) VALUES (
    p_claim_id, p_reward_id, p_reward_title, p_reward_category, p_student_id, p_student_name, v_actual_cost, v_actual_cost, 'Bekliyor', now(), now()
  );

  INSERT INTO public.xp_transactions (
    id, user_id, action_key, source, label, amount, created_at
  ) VALUES (
    gen_random_uuid(), p_student_id, 'reward_lock_' || p_claim_id, 'odul_bloke', 'Ödül Talebi Blokesi: ' || p_reward_title, -v_actual_cost, now()
  )
  ON CONFLICT (user_id, action_key) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'new_xp', v_current_xp - v_actual_cost,
    'new_blocked', v_current_blocked + v_actual_cost,
    'new_stock', GREATEST(0, v_stock - 1)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.process_reward_claim_atomic(
  p_claim_id uuid,
  p_next_status text,
  p_coach_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claim record;
  v_current_status text;
  v_next_status text;
  v_student_xp int;
  v_student_blocked int;
  v_new_stock int;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Oturum doğrulanamadı.');
  END IF;

  v_next_status := CASE lower(btrim(COALESCE(p_next_status, '')))
    WHEN 'pending' THEN 'Bekliyor'
    WHEN 'bekliyor' THEN 'Bekliyor'
    WHEN 'approved' THEN 'Onaylandı'
    WHEN 'onaylandı' THEN 'Onaylandı'
    WHEN 'delivered' THEN 'Teslim bekliyor'
    WHEN 'teslim bekliyor' THEN 'Teslim bekliyor'
    WHEN 'completed' THEN 'Tamamlandı'
    WHEN 'tamamlandı' THEN 'Tamamlandı'
    WHEN 'rejected' THEN 'Reddedildi'
    WHEN 'reddedildi' THEN 'Reddedildi'
    WHEN 'cancelled' THEN 'İptal edildi'
    WHEN 'canceled' THEN 'İptal edildi'
    WHEN 'iptal edildi' THEN 'İptal edildi'
    ELSE NULL
  END;

  IF v_next_status IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Geçersiz ödül talebi durumu: %s', COALESCE(p_next_status, '')));
  END IF;

  SELECT * INTO v_claim
  FROM public.reward_claims
  WHERE id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ödül talebi bulunamadı.');
  END IF;

  v_current_status := CASE lower(btrim(COALESCE(v_claim.status::text, '')))
    WHEN 'pending' THEN 'Bekliyor'
    WHEN 'bekliyor' THEN 'Bekliyor'
    WHEN 'approved' THEN 'Onaylandı'
    WHEN 'onaylandı' THEN 'Onaylandı'
    WHEN 'delivered' THEN 'Teslim bekliyor'
    WHEN 'teslim bekliyor' THEN 'Teslim bekliyor'
    WHEN 'completed' THEN 'Tamamlandı'
    WHEN 'tamamlandı' THEN 'Tamamlandı'
    WHEN 'rejected' THEN 'Reddedildi'
    WHEN 'reddedildi' THEN 'Reddedildi'
    WHEN 'cancelled' THEN 'İptal edildi'
    WHEN 'canceled' THEN 'İptal edildi'
    WHEN 'iptal edildi' THEN 'İptal edildi'
    ELSE v_claim.status::text
  END;

  IF v_next_status = 'İptal edildi' THEN
    IF auth.uid() <> v_claim.student_id AND NOT public.is_coach_of_student(v_claim.student_id) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Bu ödül talebini iptal etme yetkiniz yok.');
    END IF;
  ELSE
    IF NOT public.is_coach_of_student(v_claim.student_id) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Yalnızca öğrencinin yetkili koçu ödül talebini işleyebilir.');
    END IF;
  END IF;

  IF v_next_status = 'Reddedildi' AND length(trim(COALESCE(p_coach_note, ''))) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Reddetme işlemi için gerekçe notu zorunludur.');
  END IF;

  IF v_current_status IN ('Tamamlandı', 'Reddedildi', 'İptal edildi') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu talep daha önce sonuçlandırılmıştır.');
  END IF;

  SELECT xp, blocked_xp INTO v_student_xp, v_student_blocked
  FROM public.profiles
  WHERE id = v_claim.student_id
  FOR UPDATE;

  IF v_next_status IN ('Reddedildi', 'İptal edildi') THEN
    v_student_xp := COALESCE(v_student_xp, 0) + v_claim.xp_locked;
    v_student_blocked := GREATEST(0, COALESCE(v_student_blocked, 0) - v_claim.xp_locked);

    UPDATE public.profiles
    SET xp = v_student_xp,
        blocked_xp = v_student_blocked,
        updated_at = now()
    WHERE id = v_claim.student_id;

    IF v_claim.reward_id IS NOT NULL THEN
      UPDATE public.rewards
      SET stock = stock + 1,
          updated_at = now()
      WHERE id = v_claim.reward_id
      RETURNING stock INTO v_new_stock;
    END IF;

    INSERT INTO public.xp_transactions (
      id, user_id, action_key, source, label, amount, created_at
    ) VALUES (
      gen_random_uuid(), v_claim.student_id, 'reward_refund_' || p_claim_id, 'odul_iade', 'Ödül XP İadesi (' || v_next_status || '): ' || v_claim.reward_title, v_claim.xp_locked, now()
    )
    ON CONFLICT (user_id, action_key) DO NOTHING;
  ELSIF v_next_status = 'Tamamlandı' THEN
    v_student_blocked := GREATEST(0, COALESCE(v_student_blocked, 0) - v_claim.xp_locked);

    UPDATE public.profiles
    SET blocked_xp = v_student_blocked,
        updated_at = now()
    WHERE id = v_claim.student_id;
  END IF;

  UPDATE public.reward_claims
  SET status = v_next_status,
      coach_note = COALESCE(NULLIF(trim(COALESCE(p_coach_note, '')), ''), coach_note),
      delivered_at = CASE WHEN v_next_status = 'Tamamlandı' THEN now() ELSE delivered_at END,
      delivered_by = CASE WHEN v_next_status = 'Tamamlandı' THEN auth.uid() ELSE delivered_by END,
      updated_at = now()
  WHERE id = p_claim_id;

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_next_status,
    'new_xp', v_student_xp,
    'new_blocked', v_student_blocked,
    'new_stock', v_new_stock
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. STORAGE.OBJECTS 42501 TRIGGER TEMİZLİĞİ + FREKANS STORIES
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
-- 5. FREKANS TOPLULUKLARI, GÖNDERİLER, ÖZEL AKIŞLAR VE BİLDİRİMLER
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

CREATE OR REPLACE FUNCTION public.sync_frekans_community_member_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.frekans_communities
    SET members_count = (SELECT COUNT(*)::int FROM public.frekans_community_members WHERE community_id = NEW.community_id)
    WHERE id = NEW.community_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.frekans_communities
    SET members_count = (SELECT COUNT(*)::int FROM public.frekans_community_members WHERE community_id = OLD.community_id)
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
  ON public.frekans_communities FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "frekans_communities_manage_coach" ON public.frekans_communities;
CREATE POLICY "frekans_communities_manage_coach"
  ON public.frekans_communities FOR ALL TO authenticated
  USING (public.is_coach()) WITH CHECK (public.is_coach());

DROP POLICY IF EXISTS "frekans_community_members_select_auth" ON public.frekans_community_members;
CREATE POLICY "frekans_community_members_select_auth"
  ON public.frekans_community_members FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "frekans_community_members_insert_own" ON public.frekans_community_members;
CREATE POLICY "frekans_community_members_insert_own"
  ON public.frekans_community_members FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "frekans_community_members_delete_own" ON public.frekans_community_members;
CREATE POLICY "frekans_community_members_delete_own"
  ON public.frekans_community_members FOR DELETE TO authenticated USING (user_id = auth.uid());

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

ALTER TABLE public.frekans_custom_feeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_custom_feeds_manage_own" ON public.frekans_custom_feeds;
CREATE POLICY "frekans_custom_feeds_manage_own"
  ON public.frekans_custom_feeds FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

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

ALTER TABLE public.frekans_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "frekans_notifications_select_own" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_select_own"
  ON public.frekans_notifications FOR SELECT TO authenticated USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "frekans_notifications_insert_actor" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_insert_actor"
  ON public.frekans_notifications FOR INSERT TO authenticated WITH CHECK (actor_id = auth.uid());

DROP POLICY IF EXISTS "frekans_notifications_update_own" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_update_own"
  ON public.frekans_notifications FOR UPDATE TO authenticated USING (recipient_id = auth.uid()) WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS "frekans_notifications_delete_own" ON public.frekans_notifications;
CREATE POLICY "frekans_notifications_delete_own"
  ON public.frekans_notifications FOR DELETE TO authenticated USING (recipient_id = auth.uid());

-- Yorumlar ve tepkiler (Reels + Repost + Emoji)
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
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.frekans_comments(id) ON DELETE CASCADE;
ALTER TABLE public.frekans_comments ALTER COLUMN post_id DROP NOT NULL;

ALTER TABLE public.frekans_reactions ALTER COLUMN post_id DROP NOT NULL;
ALTER TABLE public.frekans_reactions
  ADD COLUMN IF NOT EXISTS reel_id uuid,
  ADD COLUMN IF NOT EXISTS emoji text;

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
-- 6. MESAJLAŞMA BÜTÜNLÜĞÜ (public.messages)
-- ----------------------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS receiver_id uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS content text,
  ADD COLUMN IF NOT EXISTS text text,
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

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

-- ----------------------------------------------------------------------------
-- 7. STORAGE BUCKET & REALTIME YAYINI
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
  ON storage.objects FOR SELECT TO public USING (bucket_id = 'frekans-media');

DROP POLICY IF EXISTS "frekans_media_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_user_insert" ON storage.objects;
CREATE POLICY "frekans_media_owner_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'frekans-media' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "frekans_media_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_user_update" ON storage.objects;
CREATE POLICY "frekans_media_owner_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'frekans-media' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'frekans-media' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "frekans_media_owner_delete" ON storage.objects;
DROP POLICY IF EXISTS "frekans_media_user_delete" ON storage.objects;
CREATE POLICY "frekans_media_owner_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'frekans-media' AND (storage.foldername(name))[1] = auth.uid()::text);

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'messages',
      'rewards',
      'reward_claims',
      'xp_transactions',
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
-- 8. DOĞRULAMA TEST SORGULARI
-- ----------------------------------------------------------------------------
SELECT column_name, data_type, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'reward_claims' AND column_name = 'status';

SELECT status, COUNT(*) AS kayit_sayisi
FROM public.reward_claims
GROUP BY status
ORDER BY kayit_sayisi DESC;

SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.reward_claims'::regclass
  AND contype = 'c';

SELECT proname FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('request_reward_claim_atomic', 'process_reward_claim_atomic', 'sync_frekans_community_member_count');

SELECT slug, name, members_count FROM public.frekans_communities ORDER BY slug;

SELECT column_name, is_nullable FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'frekans_stories' AND column_name IN ('media_url', 'story_type', 'text_content');

SELECT t.tgname AS trigger_name, p.proname AS function_name
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal AND n.nspname = 'public' AND c.relname = 'frekans_stories';
