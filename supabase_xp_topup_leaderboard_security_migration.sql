-- ============================================================================
-- MAHFAZA MASTER PRO 2027 — FINAL STABILIZATION & SECURITY RELEASE MIGRATION
-- ============================================================================
-- KAPSAM:
--   1. Kritik Veritabanı & XP Güvenlik Yamaları:
--      - `xp_transactions.description` kolonu garanti altına alınır
--      - Sprint 12'den kalan `xp_transactions_delete_coach` politikası kaldırılır
--      - `is_coach_of_student()` NULL coach açığı ve askıya alınmış koç engeli sıkılaştırılır
--      - `profiles` RLS & trigger koruması (`xp`, `earned_xp_total`, `blocked_xp`, `weekly_xp`, `gold`, `streak_days`, `league`, `coach_id`)
--      - PII sızdırmayan `public.frekans_public_profiles` görünümü
--      - Mevcut `request_reward_claim_atomic`, `process_reward_claim_atomic`, `confirm_student_coach_match`
--        fonksiyonları güvenli RPC bayrağı (`app.allow_balance_rpc = 'on'`) ile uyumlu hale getirilir
--   2. Sunucu Tarafı Katalog & Paket Doğrulama:
--      - `public.xp_topup_packages` + Süper Yönetici senkronizasyon RPC'si
--      - `public.character_catalog_items` (146 kozmetik ürün) + Süper Yönetici senkronizasyon RPC'si
--   3. Havale/EFT XP Paketi Siparişleri + Atomik Onay/Red/İptal + Dekont Koruması:
--      - Askıya alınmış koç reddi, banka bilgisi & paket fiyat doğrulaması, açık talep sınırı (5)
--      - Strict dekont path & storage.objects sahiplik doğrulaması; inceleme/onay sonrası silme kilidi
--   4. Atomik XP, Ters Kayıt & Karakter Mağazası RPC'leri:
--      - `adjust_student_spendable_xp_by_admin_atomic` (idempotency insert güncellemeden ÖNCE)
--      - `purchase_character_item_atomic` (sunucu fiyat/seviye/tarih/idempotency doğrulamalı)
--      - `award_verified_academic_xp_atomic` (rezerve prefix korumalı, rol ayrımlı akademik XP)
--      - `coach_adjust_student_xp_atomic`, `reverse_xp_transaction_atomic`, `update_student_streak_days_atomic`
--   5. Liderlik Tablosunda Kahraman Avatarı & Sıfır-PII Gizlilik (`get_authorized_hero_leaderboard`):
--      - Anonim satırlarda gerçek UUID maskelenir (`student_id = NULL`, opak `entry_key`)
--      - `alias_only` modunda e-posta türevi `username` veya gerçek ad asla döndürülmez
--
-- KRİTİK EKONOMİ KURALI:
--   XP Paketi yüklemeleri, Süper Yönetici doğrudan XP ayarlamaları ve koç manuel ödülleri
--   YALNIZCA `profiles.xp` (Harcanabilir XP) bakiyesini günceller; `profiles.earned_xp_total`
--   ve `profiles.weekly_xp` alanlarına ASLA dokunmaz.
--
-- NOT:
--   Bu dosya %100 idempotenttir, yıkıcı DROP TABLE/COLUMN/TRUNCATE komutu içermez ve
--   kullanıcı/yönetici onayı olmadan çalıştırılmaz.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ŞEMA BÜTÜNLÜĞÜ & SPRINT 12 RİSKLİ POLİTİKA TEMİZLİĞİ
-- ----------------------------------------------------------------------------
ALTER TABLE public.xp_transactions
  ADD COLUMN IF NOT EXISTS description text;

-- Sprint 12'den kalan koçların defter kaydı silebilme açığını kesin olarak kapat
DROP POLICY IF EXISTS "xp_transactions_delete_coach" ON public.xp_transactions;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'xp_transactions'
      AND indexdef ILIKE '%(user_id, action_key)%'
      AND indexdef ILIKE '%UNIQUE%'
  ) THEN
    BEGIN
      CREATE UNIQUE INDEX idx_xp_transactions_user_action_key
        ON public.xp_transactions(user_id, action_key);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'xp_transactions (user_id, action_key) tekil indeks oluşturma atlandı: %', SQLERRM;
    END;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. KOÇ-ÖĞRENCİ YETKİ FONKSİYONLARI (NULL AÇIĞI VE ASKIYA ALINMIŞ KOÇ ENGELİ)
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
      AND COALESCE(me.is_suspended, false) = false
      AND st.coach_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_my_coach(target_coach_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles me
    WHERE me.id = auth.uid()
      AND me.coach_id = target_coach_id
      AND COALESCE(me.is_suspended, false) = false
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. PROFILES PII GİZLİLİĞİ, BÜTÜNLÜK TETİKLEYİCİSİ & SOSYAL GÖRÜNÜM
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS hero_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hero_avatar jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS leaderboard_visibility text NOT NULL DEFAULT 'hero_and_name';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_leaderboard_visibility_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_leaderboard_visibility_check
      CHECK (leaderboard_visibility IN ('hero_and_name', 'alias_only', 'anonymous', 'hidden'));
  END IF;
END $$;

UPDATE public.profiles
SET leaderboard_visibility = 'hidden'
WHERE COALESCE((visibility->>'show_stats')::boolean, true) = false
  AND leaderboard_visibility = 'hero_and_name';

-- Ham profiles tablosuna doğrudan SELECT yetkisini yalnızca sahip, atanmış koç, öğrencinin kendi koçu ve Super Admin ile sınırla
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_authorized" ON public.profiles;
CREATE POLICY "profiles_select_own_or_authorized"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR public.is_coach_of_student(id)
    OR public.is_my_coach(id)
    OR public.is_super_admin()
  );

-- Frekans sosyal akış ve kullanıcı adı kontrolleri için SIFIR-PII sosyal profil görünümü
-- ASLA email, phone, target_*, coach_id, xp, earned_xp_total, blocked_xp, weekly_xp, gold, is_super_admin, is_suspended içermez!
CREATE OR REPLACE VIEW public.frekans_public_profiles
WITH (security_invoker = false)
AS
SELECT
  p.id,
  p.role,
  p.full_name,
  p.username,
  p.bio,
  p.avatar_url,
  p.cover_url,
  p.exam_type,
  p.ayt_field,
  p.hero_name,
  p.hero_avatar,
  p.leaderboard_visibility,
  p.created_at,
  p.updated_at
FROM public.profiles p
WHERE auth.uid() IS NOT NULL
  AND COALESCE(p.is_suspended, false) = false;

REVOKE ALL ON public.frekans_public_profiles FROM PUBLIC;
GRANT SELECT ON public.frekans_public_profiles TO authenticated;

-- Kritik profil kolonlarını doğrudan istemci manipülasyonuna kapat (yalnızca SQL Editor, Super Admin veya yetkili SECURITY DEFINER RPC)
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_is_admin boolean;
  v_allow_rpc boolean;
BEGIN
  -- SQL Editor / service_role (auth.uid() IS NULL) işlemlerine izin ver
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_allow_rpc := (current_setting('app.allow_balance_rpc', true) = 'on');
  IF v_allow_rpc THEN
    RETURN NEW;
  END IF;

  v_is_admin := public.is_super_admin();

  IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: is_super_admin alanı istemci tarafından değiştirilemez.';
    END IF;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: role alanı yalnızca Süper Yönetici tarafından değiştirilebilir.';
    END IF;
  END IF;

  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: is_suspended alanı yalnızca Süper Yönetici tarafından değiştirilebilir.';
    END IF;
  END IF;

  IF (
    NEW.xp IS DISTINCT FROM OLD.xp
    OR NEW.earned_xp_total IS DISTINCT FROM OLD.earned_xp_total
    OR NEW.blocked_xp IS DISTINCT FROM OLD.blocked_xp
    OR NEW.weekly_xp IS DISTINCT FROM OLD.weekly_xp
    OR NEW.gold IS DISTINCT FROM OLD.gold
    OR NEW.streak_days IS DISTINCT FROM OLD.streak_days
    OR NEW.league IS DISTINCT FROM OLD.league
    OR NEW.coach_id IS DISTINCT FROM OLD.coach_id
  ) THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Güvenlik ihlali: XP bakiyesi, lig, seri ve koç ataması yalnızca doğrulanmış sunucu RPC''leri üzerinden güncellenebilir.';
    END IF;
  END IF;

  IF OLD.is_suspended = true AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Hesabınız askıya alınmıştır. İşlem yapılamaz.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- Mevcut SECURITY DEFINER profil güncelleyen RPC'leri app.allow_balance_rpc = 'on' ile uyumlu tut
CREATE OR REPLACE FUNCTION public.confirm_student_coach_match(
  p_student_id UUID,
  p_invite_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_coach_id UUID;
  v_student_role TEXT;
  v_student_email TEXT;
  v_max_students INT := 10;
  v_current_count INT := 0;
  v_plan_key TEXT;
  v_coach_name TEXT;
BEGIN
  IF auth.uid() <> p_student_id THEN
    RAISE EXCEPTION 'Yetkisiz eşleşme isteği.';
  END IF;

  SELECT role, email INTO v_student_role, v_student_email FROM public.profiles WHERE id = p_student_id;
  IF v_student_role <> 'student' OR lower(COALESCE(v_student_email, '')) = 'mahfaza.co@gmail.com' THEN
    RAISE EXCEPTION 'Yalnızca öğrenci hesapları koçla eşleşebilir.';
  END IF;

  SELECT coach_id INTO v_coach_id FROM public.coach_invitations WHERE UPPER(invite_code) = UPPER(TRIM(p_invite_code));
  IF v_coach_id IS NULL THEN
    RAISE EXCEPTION 'Geçersiz veya süresi dolmuş koç davet kodu.';
  END IF;

  SELECT full_name INTO v_coach_name FROM public.profiles WHERE id = v_coach_id AND COALESCE(is_suspended, false) = false;
  IF v_coach_name IS NULL THEN
    RAISE EXCEPTION 'Koç hesabı aktif değil.';
  END IF;

  IF v_coach_id = p_student_id THEN
    RAISE EXCEPTION 'Öğrenci kendi kendisinin koçu olamaz.';
  END IF;

  SELECT plan_key INTO v_plan_key FROM public.user_subscriptions WHERE user_id = v_coach_id FOR UPDATE;

  SELECT COALESCE(max_students, 10) INTO v_max_students
  FROM public.subscription_plans
  WHERE plan_key = v_plan_key;

  IF v_max_students IS NULL THEN
    v_max_students := 10;
  END IF;

  SELECT COUNT(*) INTO v_current_count FROM public.profiles WHERE coach_id = v_coach_id;

  IF v_current_count >= v_max_students THEN
    RAISE EXCEPTION 'Koçun öğrenci kapasitesi dolmuştur (% / %).', v_current_count, v_max_students;
  END IF;

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET coach_id = v_coach_id, updated_at = NOW()
  WHERE id = p_student_id;

  INSERT INTO public.admin_notifications (type, title, message, related_user_id)
  VALUES ('coach_match', 'Yeni Öğrenci Eşleşmesi', 'Bir öğrenci davet kodu ile ' || v_coach_name || ' koç ile başarıyla eşleşti.', p_student_id);

  RETURN jsonb_build_object(
    'ok', true,
    'coach_id', v_coach_id,
    'coach_name', v_coach_name,
    'message', 'Koç ile başarıyla eşleştirildiniz!'
  );
END;
$$;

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
    AND COALESCE(is_suspended, false) = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Öğrenci profili bulunamadı veya hesap askıya alınmış.');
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

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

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
    IF auth.uid() <> v_claim.student_id AND NOT public.is_coach_of_student(v_claim.student_id) AND NOT public.is_super_admin() THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Bu ödül talebini iptal etme yetkiniz yok.');
    END IF;
  ELSE
    IF NOT public.is_coach_of_student(v_claim.student_id) AND NOT public.is_super_admin() THEN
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

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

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
-- 4. YARDIMCI IBAN & BANKA DOĞRULAMA FONKSİYONU (DEMO / SAHTE IBAN ENGELİ)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_valid_tr_bank_iban(p_iban text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_clean text;
  v_rearranged text;
  v_numeric text := '';
  v_ch text;
  v_code int;
  v_mod int := 0;
  v_i int;
BEGIN
  v_clean := upper(regexp_replace(COALESCE(p_iban, ''), '\s+', '', 'g'));
  IF v_clean = '' THEN
    RETURN false;
  END IF;

  IF v_clean ~ '(DEMO|TEST|ORNEK|ÖRNEK|00000000|11111111|12345678|XXXXXX)' THEN
    RETURN false;
  END IF;

  IF length(v_clean) <> 26 OR v_clean !~ '^TR[0-9]{24}$' THEN
    RETURN false;
  END IF;

  v_rearranged := substr(v_clean, 5) || substr(v_clean, 1, 4);
  FOR v_i IN 1..length(v_rearranged) LOOP
    v_ch := substr(v_rearranged, v_i, 1);
    v_code := ascii(v_ch);
    IF v_code BETWEEN 48 AND 57 THEN
      v_numeric := v_numeric || v_ch;
    ELSIF v_code BETWEEN 65 AND 90 THEN
      v_numeric := v_numeric || (v_code - 55)::text;
    ELSE
      RETURN false;
    END IF;
  END LOOP;

  FOR v_i IN 1..length(v_numeric) LOOP
    v_mod := (v_mod * 10 + substr(v_numeric, v_i, 1)::int) % 97;
  END LOOP;

  RETURN v_mod = 1;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. KULLANICI BİLDİRİMLERİ TABLOSU (KOÇ & ÖĞRENCİ CANLI İŞLEM BİLDİRİMLERİ)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  type text NOT NULL DEFAULT 'xp_topup_order',
  title text NOT NULL,
  body text NOT NULL,
  entity_type text NOT NULL DEFAULT 'xp_topup_order',
  entity_id text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_recipient_created
  ON public.user_notifications(recipient_id, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_notifications_select_own_or_admin" ON public.user_notifications;
CREATE POLICY "user_notifications_select_own_or_admin"
  ON public.user_notifications FOR SELECT
  TO authenticated
  USING (recipient_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "user_notifications_update_own_or_admin" ON public.user_notifications;
CREATE POLICY "user_notifications_update_own_or_admin"
  ON public.user_notifications FOR UPDATE
  TO authenticated
  USING (recipient_id = auth.uid() OR public.is_super_admin())
  WITH CHECK (recipient_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "user_notifications_insert_admin_only" ON public.user_notifications;
CREATE POLICY "user_notifications_insert_admin_only"
  ON public.user_notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 6. SUNUCU TARAFINDAN YETKİLENDİRİLMİŞ XP PAKETLERİ VE KOZMETİK KATALOG TABLOLARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xp_topup_packages (
  id text PRIMARY KEY,
  name text NOT NULL,
  xp_amount int NOT NULL CHECK (xp_amount > 0),
  bonus_xp int NOT NULL DEFAULT 0 CHECK (bonus_xp >= 0),
  price_try numeric(12,2) NOT NULL CHECK (price_try > 0),
  active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.xp_topup_packages (id, name, xp_amount, bonus_xp, price_try, active, sort_order)
VALUES
  ('xp-pkg-50', 'Başlangıç XP Paketi', 500, 0, 50.00, true, 1),
  ('xp-pkg-100', 'Kaşif XP Paketi', 1000, 100, 100.00, true, 2),
  ('xp-pkg-200', 'Muhafız XP Paketi', 2000, 400, 200.00, true, 3),
  ('xp-pkg-400', 'Akademi Hazine Paketi', 4000, 1200, 400.00, true, 4)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.xp_topup_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "xp_topup_packages_select_auth" ON public.xp_topup_packages;
CREATE POLICY "xp_topup_packages_select_auth"
  ON public.xp_topup_packages FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "xp_topup_packages_manage_admin" ON public.xp_topup_packages;
CREATE POLICY "xp_topup_packages_manage_admin"
  ON public.xp_topup_packages FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.character_catalog_items (
  id text PRIMARY KEY,
  slot text NOT NULL,
  price_xp int NOT NULL DEFAULT 0 CHECK (price_xp >= 0),
  unlock_type text NOT NULL DEFAULT 'purchase' CHECK (unlock_type IN ('free', 'purchase', 'milestone')),
  min_level int NOT NULL DEFAULT 1 CHECK (min_level >= 1),
  active boolean NOT NULL DEFAULT true,
  archived boolean NOT NULL DEFAULT false,
  release_at timestamptz,
  sale_start_at timestamptz,
  sale_end_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.character_catalog_items (id, slot, price_xp, unlock_type, min_level, active, archived)
VALUES
  ('face-serene','face',0,'free',1,true,false),
  ('face-smile','face',0,'free',1,true,false),
  ('face-scholar-freckles','face',240,'purchase',1,true,false),
  ('face-strategist','face',520,'purchase',1,true,false),
  ('face-arcane-rune','face',1450,'purchase',1,true,false),
  ('face-sunfire-fierce','face',1750,'purchase',1,true,false),
  ('face-frost-glint','face',3400,'purchase',1,true,false),
  ('face-astral-celestial','face',6600,'purchase',1,true,false),
  ('hair-girl-waves','hair',0,'free',1,true,false),
  ('hair-girl-bun','hair',0,'free',1,true,false),
  ('hair-girl-ribbon','hair',280,'purchase',1,true,false),
  ('hair-girl-braid','hair',550,'purchase',1,true,false),
  ('hair-girl-jade-pins','hair',680,'purchase',1,true,false),
  ('hair-girl-celestial','hair',1650,'purchase',1,true,false),
  ('hair-girl-laurel','hair',1850,'purchase',1,true,false),
  ('hair-girl-phoenix','hair',3900,'purchase',1,true,false),
  ('hair-girl-frost-tiara','hair',7400,'purchase',1,true,false),
  ('hair-girl-raven-hood','hair',5400,'purchase',1,true,false),
  ('hair-boy-academy','hair',0,'free',1,true,false),
  ('hair-boy-spiky','hair',0,'free',1,true,false),
  ('hair-boy-scout-fade','hair',280,'purchase',1,true,false),
  ('hair-boy-noble','hair',550,'purchase',1,true,false),
  ('hair-boy-bandana','hair',680,'purchase',1,true,false),
  ('hair-boy-crown','hair',1650,'purchase',1,true,false),
  ('hair-boy-ranger-hood','hair',1900,'purchase',1,true,false),
  ('hair-boy-sunfire-mane','hair',3900,'purchase',1,true,false),
  ('hair-boy-starlight','hair',7400,'purchase',1,true,false),
  ('hair-all-kuzgun-hood','hair',5400,'purchase',1,true,false),
  ('outfit-apprentice-robe','outfit',0,'free',1,true,false),
  ('outfit-library-tunic','outfit',290,'purchase',1,true,false),
  ('outfit-atelier-vest','outfit',350,'purchase',1,true,false),
  ('outfit-academy-linen','outfit',390,'purchase',1,true,false),
  ('outfit-forest-scout','outfit',850,'purchase',1,true,false),
  ('outfit-cobalt-courier','outfit',950,'purchase',1,true,false),
  ('outfit-amber-alchemist','outfit',1050,'purchase',1,true,false),
  ('outfit-silver-sentinel','outfit',1150,'purchase',1,true,false),
  ('outfit-sapphire-scholar','outfit',1950,'purchase',1,true,false),
  ('outfit-obsidian-ranger','outfit',2200,'purchase',1,true,false),
  ('outfit-emerald-warden','outfit',2400,'purchase',1,true,false),
  ('outfit-amethyst-enchanter','outfit',2600,'purchase',1,true,false),
  ('outfit-crimson-champion','outfit',4200,'purchase',1,true,false),
  ('outfit-starlight-archmage','outfit',4800,'purchase',1,true,false),
  ('outfit-sunfire-paladin','outfit',5200,'purchase',1,true,false),
  ('outfit-frost-valkyrie','outfit',5600,'purchase',1,true,false),
  ('outfit-celestial-grandmaster','outfit',8400,'purchase',1,true,false),
  ('outfit-void-chronomancer','outfit',9600,'purchase',1,true,false),
  ('outfit-aurora-sovereign','outfit',10800,'purchase',1,true,false),
  ('outfit-raven-awakening-regalia','outfit',6800,'purchase',1,true,false),
  ('cape-none','cape',0,'free',1,true,false),
  ('cape-linen-shawl','cape',260,'purchase',1,true,false),
  ('cape-teal-traveler','cape',780,'purchase',1,true,false),
  ('cape-crimson-scout','cape',920,'purchase',1,true,false),
  ('cape-starlight-indigo','cape',2100,'purchase',1,true,false),
  ('cape-emerald-leaf','cape',2350,'purchase',1,true,false),
  ('cape-frost-fur','cape',2600,'purchase',1,true,false),
  ('cape-sunfire-royal','cape',4400,'purchase',1,true,false),
  ('cape-phoenix-ember','cape',5100,'purchase',1,true,false),
  ('cape-astral-constellation','cape',8200,'purchase',1,true,false),
  ('cape-seraph-wings','cape',9800,'purchase',1,true,false),
  ('cape-raven-banner','cape',6500,'purchase',1,true,false),
  ('armor-none','armor',0,'free',1,true,false),
  ('armor-leather-pads','armor',260,'purchase',1,true,false),
  ('armor-bronze-guards','armor',380,'purchase',1,true,false),
  ('armor-silver-pauldrons','armor',820,'purchase',1,true,false),
  ('armor-cobalt-bracers','armor',980,'purchase',1,true,false),
  ('armor-obsidian-guard','armor',1120,'purchase',1,true,false),
  ('armor-emerald-guardian','armor',2050,'purchase',1,true,false),
  ('armor-amethyst-runic','armor',2350,'purchase',1,true,false),
  ('armor-crimson-bastion','armor',2650,'purchase',1,true,false),
  ('armor-gold-aegis','armor',4500,'purchase',1,true,false),
  ('armor-frost-valkyrie','armor',4950,'purchase',1,true,false),
  ('armor-dragonscale-crest','armor',5400,'purchase',1,true,false),
  ('armor-celestial-mantle','armor',8600,'purchase',1,true,false),
  ('armor-astral-titan','armor',9900,'purchase',1,true,false),
  ('armor-raven-vanguard','armor',6700,'purchase',1,true,false),
  ('acc-none','accessory',0,'free',1,true,false),
  ('acc-round-glasses','accessory',190,'purchase',1,true,false),
  ('acc-scholar-halfglasses','accessory',240,'purchase',1,true,false),
  ('acc-leather-satchel-pin','accessory',290,'purchase',1,true,false),
  ('acc-emerald-neck-scarf','accessory',360,'purchase',1,true,false),
  ('acc-golden-monocle','accessory',640,'purchase',1,true,false),
  ('acc-silver-earcuff','accessory',720,'purchase',1,true,false),
  ('acc-sapphire-pendant','accessory',860,'purchase',1,true,false),
  ('acc-waist-lantern','accessory',1050,'purchase',1,true,false),
  ('acc-focus-crystal-tiara','accessory',1850,'purchase',1,true,false),
  ('acc-raven-medallion','accessory',1950,'purchase',1,true,false),
  ('acc-laurel-wreath','accessory',2250,'purchase',1,true,false),
  ('acc-crimson-sash','accessory',2450,'purchase',1,true,false),
  ('acc-waist-grimoire','accessory',2700,'purchase',1,true,false),
  ('acc-crescent-diadem','accessory',3900,'purchase',1,true,false),
  ('acc-sunfire-crown','accessory',4600,'purchase',1,true,false),
  ('acc-runic-armband','accessory',5200,'purchase',1,true,false),
  ('acc-celestial-halo','accessory',7800,'purchase',1,true,false),
  ('acc-orbiting-star-ring','accessory',9400,'purchase',1,true,false),
  ('acc-raven-crest-amulet','accessory',5900,'purchase',1,true,false),
  ('shoes-academy-boots','shoes',0,'free',1,true,false),
  ('shoes-leather-striders','shoes',210,'purchase',1,true,false),
  ('shoes-swift-greaves','shoes',680,'purchase',1,true,false),
  ('shoes-ranger-treads','shoes',890,'purchase',1,true,false),
  ('shoes-sunfire-boots','shoes',1750,'purchase',1,true,false),
  ('shoes-cobalt-sabatons','shoes',2100,'purchase',1,true,false),
  ('shoes-frost-walkers','shoes',3600,'purchase',1,true,false),
  ('shoes-crimson-spurs','shoes',4200,'purchase',1,true,false),
  ('shoes-astral-treads','shoes',7100,'purchase',1,true,false),
  ('shoes-raven-talons','shoes',5100,'purchase',1,true,false),
  ('comp-none','companion',0,'free',1,true,false),
  ('comp-owl-crystal','companion',0,'milestone',2,true,false),
  ('comp-forest-wisp','companion',980,'purchase',1,true,false),
  ('comp-emerald-sprite','companion',2200,'purchase',1,true,false),
  ('comp-prism-butterfly','companion',2450,'purchase',1,true,false),
  ('comp-silver-fox','companion',4600,'purchase',1,true,false),
  ('comp-golden-raven','companion',5100,'purchase',1,true,false),
  ('comp-star-dragon','companion',9600,'purchase',1,true,false),
  ('comp-kuzgun-phoenix','companion',7400,'purchase',1,true,false),
  ('frame-obsidian','frame',0,'free',1,true,false),
  ('frame-oak-scroll','frame',220,'purchase',1,true,false),
  ('frame-cobalt','frame',0,'milestone',3,true,false),
  ('frame-silver-compass','frame',760,'purchase',1,true,false),
  ('frame-emerald','frame',0,'milestone',5,true,false),
  ('frame-amethyst','frame',1950,'purchase',1,true,false),
  ('frame-crimson-arena','frame',2350,'purchase',1,true,false),
  ('frame-sunfire','frame',4200,'purchase',1,true,false),
  ('frame-frost-crown','frame',4800,'purchase',1,true,false),
  ('frame-celestial-prism','frame',7900,'purchase',1,true,false),
  ('frame-astral-nebula','frame',9200,'purchase',1,true,false),
  ('frame-kuzgun-sezon','frame',5800,'purchase',1,true,false),
  ('title-cirak','title',0,'free',1,true,false),
  ('title-okur','title',180,'purchase',1,true,false),
  ('title-planli','title',260,'purchase',1,true,false),
  ('title-soru-avcisi','title',340,'purchase',1,true,false),
  ('title-odak','title',0,'milestone',3,true,false),
  ('title-kanit','title',0,'milestone',4,true,false),
  ('title-forest-explorer','title',640,'purchase',1,true,false),
  ('title-pomodoro-monk','title',820,'purchase',1,true,false),
  ('title-analist','title',1650,'purchase',1,true,false),
  ('title-problem-slayer','title',1950,'purchase',1,true,false),
  ('title-deneme-kurmayi','title',2250,'purchase',1,true,false),
  ('title-seri-bekcisi','title',2550,'purchase',1,true,false),
  ('title-kuzgun','title',3800,'purchase',1,true,false),
  ('title-bilgelik-ustasi','title',4300,'purchase',1,true,false),
  ('title-zirve-stratejisti','title',4900,'purchase',1,true,false),
  ('title-yildiz-efendisi','title',7400,'purchase',1,true,false),
  ('title-zaman-mimari','title',8600,'purchase',1,true,false),
  ('title-mahfaza-yildizi','title',9800,'purchase',1,true,false),
  ('title-kuzgun-sezon-oncu','title',5200,'purchase',1,true,false),
  ('title-kuzgun-sampiyon','title',6900,'purchase',1,true,false)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.character_catalog_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "character_catalog_items_select_auth" ON public.character_catalog_items;
CREATE POLICY "character_catalog_items_select_auth"
  ON public.character_catalog_items FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "character_catalog_items_manage_admin" ON public.character_catalog_items;
CREATE POLICY "character_catalog_items_manage_admin"
  ON public.character_catalog_items FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.sync_xp_topup_packages_from_config(p_packages jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_elem jsonb;
  v_count int := 0;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Yetkisiz işlem: Yalnızca Süper Yönetici XP paket kataloğunu senkronize edebilir.';
  END IF;

  IF p_packages IS NULL OR jsonb_typeof(p_packages) <> 'array' THEN
    RETURN jsonb_build_object('ok', true, 'synced', 0);
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_packages) LOOP
    IF NULLIF(trim(COALESCE(v_elem->>'id', '')), '') IS NOT NULL
       AND COALESCE((v_elem->>'xpAmount')::int, 0) > 0
       AND COALESCE((v_elem->>'priceTry')::numeric, 0) > 0 THEN
      INSERT INTO public.xp_topup_packages (
        id, name, xp_amount, bonus_xp, price_try, active, sort_order, updated_at
      )
      VALUES (
        trim(v_elem->>'id'),
        COALESCE(NULLIF(trim(v_elem->>'name'), ''), 'XP Paketi'),
        (v_elem->>'xpAmount')::int,
        GREATEST(0, COALESCE((v_elem->>'bonusXp')::int, 0)),
        round((v_elem->>'priceTry')::numeric, 2),
        COALESCE((v_elem->>'active')::boolean, true),
        COALESCE((v_elem->>'sortOrder')::int, 0),
        now()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        xp_amount = EXCLUDED.xp_amount,
        bonus_xp = EXCLUDED.bonus_xp,
        price_try = EXCLUDED.price_try,
        active = EXCLUDED.active,
        sort_order = EXCLUDED.sort_order,
        updated_at = now();
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'synced', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_character_catalog_items_from_config(p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_elem jsonb;
  v_count int := 0;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Yetkisiz işlem: Yalnızca Süper Yönetici kozmetik kataloğunu senkronize edebilir.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RETURN jsonb_build_object('ok', true, 'synced', 0);
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF NULLIF(trim(COALESCE(v_elem->>'id', '')), '') IS NOT NULL THEN
      INSERT INTO public.character_catalog_items (
        id, slot, price_xp, unlock_type, min_level, active, archived,
        release_at, sale_start_at, sale_end_at, updated_at
      )
      VALUES (
        trim(v_elem->>'id'),
        COALESCE(NULLIF(trim(v_elem->>'slot'), ''), 'accessory'),
        GREATEST(0, COALESCE((v_elem->>'priceXp')::int, 0)),
        CASE
          WHEN COALESCE(v_elem->>'unlockType', 'purchase') IN ('free', 'purchase', 'milestone')
            THEN v_elem->>'unlockType'
          ELSE 'purchase'
        END,
        GREATEST(1, COALESCE((v_elem->>'minLevel')::int, 1)),
        COALESCE((v_elem->>'active')::boolean, true),
        COALESCE((v_elem->>'archived')::boolean, false),
        NULLIF(trim(COALESCE(v_elem->>'releaseAt', '')), '')::timestamptz,
        NULLIF(trim(COALESCE(v_elem->>'saleStartAt', '')), '')::timestamptz,
        NULLIF(trim(COALESCE(v_elem->>'saleEndAt', '')), '')::timestamptz,
        now()
      )
      ON CONFLICT (id) DO UPDATE SET
        slot = EXCLUDED.slot,
        price_xp = EXCLUDED.price_xp,
        unlock_type = EXCLUDED.unlock_type,
        min_level = EXCLUDED.min_level,
        active = EXCLUDED.active,
        archived = EXCLUDED.archived,
        release_at = EXCLUDED.release_at,
        sale_start_at = EXCLUDED.sale_start_at,
        sale_end_at = EXCLUDED.sale_end_at,
        updated_at = now();
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'synced', v_count);
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. HAVALE/EFT XP PAKET SİPARİŞLERİ VE DENETİM İZİ TABLOLARI
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xp_topup_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  package_id text NOT NULL,
  package_name_snapshot text NOT NULL,
  base_xp_snapshot int NOT NULL CHECK (base_xp_snapshot > 0),
  bonus_xp_snapshot int NOT NULL DEFAULT 0 CHECK (bonus_xp_snapshot >= 0),
  total_xp_snapshot int NOT NULL CHECK (total_xp_snapshot > 0),
  amount_try_snapshot numeric(12,2) NOT NULL CHECK (amount_try_snapshot > 0),
  currency text NOT NULL DEFAULT 'TRY',
  reference_code text UNIQUE NOT NULL,
  transfer_reference text NOT NULL DEFAULT '',
  student_note text NOT NULL DEFAULT '',
  receipt_path text,
  receipt_mime text,
  receipt_size_bytes int,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'bank_verified', 'xp_loaded', 'rejected', 'cancelled')),
  idempotency_key text NOT NULL,
  bank_verified_checked boolean NOT NULL DEFAULT false,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_role text CHECK (reviewer_role IS NULL OR reviewer_role IN ('coach', 'admin')),
  review_note text NOT NULL DEFAULT '',
  rejection_reason text NOT NULL DEFAULT '',
  xp_transaction_id uuid REFERENCES public.xp_transactions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  xp_loaded_at timestamptz,
  UNIQUE (student_id, idempotency_key),
  CONSTRAINT chk_xp_topup_snapshot_sum CHECK (total_xp_snapshot = base_xp_snapshot + bonus_xp_snapshot)
);

CREATE INDEX IF NOT EXISTS idx_xp_topup_orders_student_created
  ON public.xp_topup_orders(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_xp_topup_orders_coach_status
  ON public.xp_topup_orders(assigned_coach_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_xp_topup_orders_status_created
  ON public.xp_topup_orders(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_xp_topup_orders_updated_at ON public.xp_topup_orders;
CREATE TRIGGER trg_xp_topup_orders_updated_at
  BEFORE UPDATE ON public.xp_topup_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.xp_topup_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.xp_topup_orders(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'system' CHECK (actor_role IN ('student', 'coach', 'admin', 'system')),
  event_type text NOT NULL,
  note text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_xp_topup_order_events_order
  ON public.xp_topup_order_events(order_id, created_at DESC);

ALTER TABLE public.xp_topup_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_topup_order_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "xp_topup_orders_select" ON public.xp_topup_orders;
CREATE POLICY "xp_topup_orders_select"
  ON public.xp_topup_orders FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR (
      public.is_coach_of_student(student_id)
      AND (assigned_coach_id IS NULL OR assigned_coach_id = auth.uid())
    )
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "xp_topup_orders_no_direct_insert" ON public.xp_topup_orders;
CREATE POLICY "xp_topup_orders_no_direct_insert"
  ON public.xp_topup_orders FOR INSERT
  TO authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS "xp_topup_orders_no_direct_update" ON public.xp_topup_orders;
CREATE POLICY "xp_topup_orders_no_direct_update"
  ON public.xp_topup_orders FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "xp_topup_orders_no_direct_delete" ON public.xp_topup_orders;
CREATE POLICY "xp_topup_orders_no_direct_delete"
  ON public.xp_topup_orders FOR DELETE
  TO authenticated
  USING (false);

DROP POLICY IF EXISTS "xp_topup_order_events_select" ON public.xp_topup_order_events;
CREATE POLICY "xp_topup_order_events_select"
  ON public.xp_topup_order_events FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.xp_topup_orders o
      WHERE o.id = xp_topup_order_events.order_id
        AND (
          o.student_id = auth.uid()
          OR (public.is_coach_of_student(o.student_id) AND (o.assigned_coach_id IS NULL OR o.assigned_coach_id = auth.uid()))
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 8. ATOMİK XP TOP-UP RPC FONKSİYONLARI (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

-- 8.1 Öğrenci Havale/EFT Talebi Oluşturma (Sunucu paket & fiyat & banka doğrulamalı, SIFIR XP ekler)
CREATE OR REPLACE FUNCTION public.create_xp_topup_order(
  p_package_id text,
  p_package_name text,
  p_base_xp int,
  p_bonus_xp int,
  p_amount_try numeric,
  p_transfer_reference text DEFAULT '',
  p_student_note text DEFAULT '',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_student public.profiles%ROWTYPE;
  v_bank public.payment_settings%ROWTYPE;
  v_idem text;
  v_existing public.xp_topup_orders%ROWTYPE;
  v_order public.xp_topup_orders%ROWTYPE;
  v_gw_body text;
  v_gw_json jsonb;
  v_pkg_json jsonb;
  v_pkg_row public.xp_topup_packages%ROWTYPE;
  v_pkg_found boolean := false;
  v_pkg_name text;
  v_pkg_base int;
  v_pkg_bonus int;
  v_pkg_price numeric(12,2);
  v_pkg_active boolean := false;
  v_open_orders_count int := 0;
  v_total_xp int;
  v_ref_code text;
  v_admin_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR v_student.role <> 'student' THEN
    RAISE EXCEPTION 'Yalnızca öğrenci hesapları XP paketi talebi oluşturabilir.';
  END IF;

  IF COALESCE(v_student.is_suspended, false) THEN
    RAISE EXCEPTION 'Askıya alınmış hesapla ödeme talebi oluşturulamaz.';
  END IF;

  SELECT * INTO v_bank
  FROM public.payment_settings
  WHERE id = 1;

  IF NOT FOUND
     OR NOT public.is_valid_tr_bank_iban(v_bank.iban)
     OR length(trim(COALESCE(v_bank.bank_name, ''))) = 0
     OR length(trim(COALESCE(v_bank.account_holder, ''))) = 0 THEN
    RAISE EXCEPTION 'Geçerli bir alıcı banka IBAN, banka adı ve hesap sahibi yapılandırılmadığı için canlı Havale/EFT talebi oluşturulamaz.';
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), encode(gen_random_bytes(12), 'hex'));

  SELECT * INTO v_existing
  FROM public.xp_topup_orders
  WHERE student_id = v_uid
    AND idempotency_key = v_idem
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'order', to_jsonb(v_existing)
    );
  END IF;

  -- Açık talep spam koruması (en fazla 5 bekleyen/incelenen talep)
  SELECT count(*)::int INTO v_open_orders_count
  FROM public.xp_topup_orders
  WHERE student_id = v_uid
    AND status IN ('submitted', 'under_review', 'bank_verified');

  IF v_open_orders_count >= 5 THEN
    RAISE EXCEPTION 'Aynı anda en fazla 5 bekleyen XP paketi talebiniz bulunabilir.';
  END IF;

  -- Oyun Dünyası yapılandırmasında xpTopUp kapalıysa reddet; aktif paketleri çöz
  SELECT body INTO v_gw_body
  FROM public.system_announcements
  WHERE title = '__MAHFAZA_CFG__:game_world_v1'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_gw_body IS NOT NULL THEN
    BEGIN
      v_gw_json := v_gw_body::jsonb;
    EXCEPTION WHEN OTHERS THEN
      v_gw_json := NULL;
    END;
  END IF;

  IF v_gw_json IS NOT NULL AND (v_gw_json->'xpTopUp'->>'enabled') = 'false' THEN
    RAISE EXCEPTION 'XP paketi Havale/EFT talepleri Süper Yönetici tarafından geçici olarak kapatılmıştır.';
  END IF;

  IF v_gw_json IS NOT NULL AND jsonb_typeof(v_gw_json->'xpTopUp'->'packages') = 'array' THEN
    SELECT elem INTO v_pkg_json
    FROM jsonb_array_elements(v_gw_json->'xpTopUp'->'packages') AS elem
    WHERE trim(COALESCE(elem->>'id', '')) = trim(COALESCE(p_package_id, ''))
    LIMIT 1;

    IF v_pkg_json IS NOT NULL THEN
      v_pkg_found := true;
      v_pkg_name := COALESCE(NULLIF(trim(v_pkg_json->>'name'), ''), trim(p_package_name));
      v_pkg_base := COALESCE((v_pkg_json->>'xpAmount')::int, 0);
      v_pkg_bonus := GREATEST(0, COALESCE((v_pkg_json->>'bonusXp')::int, 0));
      v_pkg_price := round(COALESCE((v_pkg_json->>'priceTry')::numeric, 0), 2);
      v_pkg_active := COALESCE((v_pkg_json->>'active')::boolean, false);
    END IF;
  END IF;

  IF NOT v_pkg_found THEN
    SELECT * INTO v_pkg_row
    FROM public.xp_topup_packages
    WHERE id = trim(COALESCE(p_package_id, ''));

    IF FOUND THEN
      v_pkg_found := true;
      v_pkg_name := v_pkg_row.name;
      v_pkg_base := v_pkg_row.xp_amount;
      v_pkg_bonus := v_pkg_row.bonus_xp;
      v_pkg_price := round(v_pkg_row.price_try, 2);
      v_pkg_active := v_pkg_row.active;
    END IF;
  END IF;

  IF NOT v_pkg_found OR NOT v_pkg_active OR v_pkg_base <= 0 OR v_pkg_price <= 0 THEN
    RAISE EXCEPTION 'Seçilen XP paketi (%) sunucu kataloğunda aktif bulunamadı.', COALESCE(p_package_id, '');
  END IF;

  IF p_base_xp IS DISTINCT FROM v_pkg_base
     OR p_bonus_xp IS DISTINCT FROM v_pkg_bonus
     OR p_amount_try IS NULL
     OR round(p_amount_try, 2) IS DISTINCT FROM v_pkg_price THEN
    RAISE EXCEPTION 'Paket fiyat veya XP miktarı güncel sunucu kataloğu ile uyuşmuyor. Lütfen sayfayı yenileyin.';
  END IF;

  v_total_xp := v_pkg_base + v_pkg_bonus;
  v_ref_code := 'XPP-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8));

  INSERT INTO public.xp_topup_orders (
    student_id,
    assigned_coach_id,
    package_id,
    package_name_snapshot,
    base_xp_snapshot,
    bonus_xp_snapshot,
    total_xp_snapshot,
    amount_try_snapshot,
    currency,
    reference_code,
    transfer_reference,
    student_note,
    status,
    idempotency_key
  )
  VALUES (
    v_uid,
    v_student.coach_id,
    trim(p_package_id),
    v_pkg_name,
    v_pkg_base,
    v_pkg_bonus,
    v_total_xp,
    v_pkg_price,
    'TRY',
    v_ref_code,
    left(trim(COALESCE(p_transfer_reference, '')), 120),
    left(trim(COALESCE(p_student_note, '')), 500),
    'submitted',
    v_idem
  )
  RETURNING * INTO v_order;

  INSERT INTO public.xp_topup_order_events (
    order_id, actor_id, actor_role, event_type, note, metadata
  )
  VALUES (
    v_order.id,
    v_uid,
    'student',
    'submitted',
    'Öğrenci Havale/EFT XP paketi talebi oluşturdu (henüz XP yüklenmedi).',
    jsonb_build_object(
      'reference_code', v_order.reference_code,
      'assigned_coach_id', v_order.assigned_coach_id,
      'total_xp_snapshot', v_order.total_xp_snapshot,
      'amount_try_snapshot', v_order.amount_try_snapshot
    )
  );

  IF v_student.coach_id IS NOT NULL THEN
    INSERT INTO public.user_notifications (
      recipient_id, actor_id, type, title, body, entity_type, entity_id, metadata
    )
    VALUES (
      v_student.coach_id,
      v_uid,
      'xp_topup_order',
      'Yeni XP Paketi Havale Talebi (' || v_order.reference_code || ')',
      COALESCE(NULLIF(trim(v_student.full_name), ''), 'Öğrenci') || ' — ' ||
      v_order.package_name_snapshot || ' (' || v_order.amount_try_snapshot || ' TL / +' ||
      v_order.total_xp_snapshot || ' XP) için ödeme onayı bekliyor.',
      'xp_topup_order',
      v_order.id::text,
      jsonb_build_object(
        'student_id', v_uid,
        'order_id', v_order.id,
        'reference_code', v_order.reference_code,
        'amount_try', v_order.amount_try_snapshot,
        'total_xp', v_order.total_xp_snapshot
      )
    );
  ELSE
    INSERT INTO public.admin_notifications (
      type, title, message, related_user_id, related_request_id, read
    )
    VALUES (
      'xp_topup_order',
      'Koçsuz Öğrenci XP Paketi Talebi (' || v_order.reference_code || ')',
      COALESCE(NULLIF(trim(v_student.full_name), ''), 'Öğrenci') || ' (' || v_order.package_name_snapshot ||
      ' · ' || v_order.amount_try_snapshot || ' TL) için atanmış koç bulunamadığından yönetici kuyruğuna yönlendirildi.',
      v_uid,
      NULL,
      false
    );

    SELECT id INTO v_admin_id
    FROM public.profiles
    WHERE is_super_admin = true AND COALESCE(is_suspended, false) = false
    LIMIT 1;

    IF v_admin_id IS NOT NULL THEN
      INSERT INTO public.user_notifications (
        recipient_id, actor_id, type, title, body, entity_type, entity_id, metadata
      )
      VALUES (
        v_admin_id,
        v_uid,
        'xp_topup_order',
        'Koçsuz XP Paketi Talebi (' || v_order.reference_code || ')',
        COALESCE(NULLIF(trim(v_student.full_name), ''), 'Öğrenci') || ' — ' ||
        v_order.package_name_snapshot || ' (' || v_order.amount_try_snapshot || ' TL).',
        'xp_topup_order',
        v_order.id::text,
        jsonb_build_object('order_id', v_order.id, 'unassigned_coach', true)
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
END;
$$;

-- 8.2 Öğrenci Dekont Bağlama (SIFIR XP ekler; strict path & storage.objects varlık doğrulaması)
CREATE OR REPLACE FUNCTION public.attach_xp_topup_receipt(
  p_order_id uuid,
  p_receipt_path text,
  p_receipt_mime text,
  p_receipt_size_bytes int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, storage
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.xp_topup_orders%ROWTYPE;
  v_obj_exists boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  IF p_receipt_path IS NULL
     OR p_receipt_path LIKE '%..%'
     OR p_receipt_path LIKE '%\%'
     OR p_receipt_path !~ ('^' || v_uid::text || '/[A-Za-z0-9._-]+$') THEN
    RAISE EXCEPTION 'Geçersiz dekont dosya yolu: yalnızca kendi klasörünüzdeki güvenli dosya adı eklenebilir.';
  END IF;

  IF p_receipt_mime NOT IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp') THEN
    RAISE EXCEPTION 'Desteklenmeyen dosya biçimi (%).', p_receipt_mime;
  END IF;

  IF p_receipt_size_bytes IS NULL OR p_receipt_size_bytes <= 0 OR p_receipt_size_bytes > 10485760 THEN
    RAISE EXCEPTION 'Dekont dosya boyutu 1 byte ile 10 MB arasında olmalıdır.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM storage.objects o
    WHERE o.bucket_id = 'xp-topup-receipts'
      AND o.name = p_receipt_path
      AND (o.owner = v_uid OR (storage.foldername(o.name))[1] = v_uid::text)
  ) INTO v_obj_exists;

  IF NOT v_obj_exists THEN
    RAISE EXCEPTION 'Dekont dosyası private depolama alanında doğrulanamadı.';
  END IF;

  SELECT * INTO v_order
  FROM public.xp_topup_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'XP paketi talebi bulunamadı.';
  END IF;

  IF v_order.student_id <> v_uid THEN
    RAISE EXCEPTION 'Yetkisiz işlem: başka öğrencinin talebine dekont eklenemez.';
  END IF;

  IF v_order.status NOT IN ('submitted', 'under_review') OR v_order.xp_loaded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Bu talep durumu (%) için dekont güncellenemez.', v_order.status;
  END IF;

  UPDATE public.xp_topup_orders
  SET
    receipt_path = p_receipt_path,
    receipt_mime = p_receipt_mime,
    receipt_size_bytes = p_receipt_size_bytes,
    status = 'under_review',
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.xp_topup_order_events (
    order_id, actor_id, actor_role, event_type, note, metadata
  )
  VALUES (
    v_order.id,
    v_uid,
    'student',
    'receipt_uploaded',
    'Öğrenci banka dekontunu yükledi; koç/yönetici kontrolü bekleniyor.',
    jsonb_build_object('receipt_mime', p_receipt_mime, 'receipt_size_bytes', p_receipt_size_bytes)
  );

  RETURN jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
END;
$$;

-- 8.3 İnceleme Başlatma (Askıya alınmamış Koç veya Süper Yönetici)
CREATE OR REPLACE FUNCTION public.mark_xp_topup_under_review_atomic(
  p_order_id uuid,
  p_review_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_is_admin boolean := public.is_super_admin();
  v_order public.xp_topup_orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    IF NOT FOUND OR COALESCE(v_actor.is_suspended, false) THEN
      RAISE EXCEPTION 'Hesabınız askıya alınmıştır; ödeme talebi incelenemez.';
    END IF;
  END IF;

  SELECT * INTO v_order
  FROM public.xp_topup_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'XP paketi talebi bulunamadı.';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      public.is_coach_of_student(v_order.student_id)
      AND (v_order.assigned_coach_id IS NULL OR v_order.assigned_coach_id = v_uid)
    ) THEN
      RAISE EXCEPTION 'Yetkisiz işlem: yalnızca öğrencinin atanmış koçu veya Süper Yönetici inceleyebilir.';
    END IF;
  END IF;

  IF v_order.status NOT IN ('submitted', 'under_review') THEN
    RAISE EXCEPTION 'Yalnızca bekleyen talepler incelemeye alınabilir.';
  END IF;

  UPDATE public.xp_topup_orders
  SET
    status = 'under_review',
    review_note = COALESCE(NULLIF(trim(p_review_note), ''), review_note),
    reviewed_by = v_uid,
    reviewer_role = CASE WHEN v_is_admin THEN 'admin' ELSE 'coach' END,
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.xp_topup_order_events (
    order_id, actor_id, actor_role, event_type, note
  )
  VALUES (
    v_order.id,
    v_uid,
    CASE WHEN v_is_admin THEN 'admin' ELSE 'coach' END,
    'under_review',
    COALESCE(NULLIF(trim(p_review_note), ''), 'Dekont / havale incelemeye alındı.')
  );

  RETURN jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
END;
$$;

-- 8.4 Atomik Ödeme Onayı & XP Yükleme (ÇİFT ONAY & ASKIYA ALINMIŞ KOÇ KORUMALI, SADECE profiles.xp ARTAR)
CREATE OR REPLACE FUNCTION public.approve_xp_topup_order_atomic(
  p_order_id uuid,
  p_bank_confirmed boolean,
  p_review_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_is_admin boolean := public.is_super_admin();
  v_order public.xp_topup_orders%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_pre_xp int;
  v_post_xp int;
  v_tx_id uuid;
  v_action_key text;
  v_actor_email text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    IF NOT FOUND OR COALESCE(v_actor.is_suspended, false) THEN
      RAISE EXCEPTION 'Hesabınız askıya alınmıştır; ödeme talebi onaylanamaz.';
    END IF;
  END IF;

  IF p_bank_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Banka hesabına ödeme geçtiği onay kutusu işaretlenmeden XP yüklenemez.';
  END IF;

  SELECT * INTO v_order
  FROM public.xp_topup_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'XP paketi talebi bulunamadı (%).', p_order_id;
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      public.is_coach_of_student(v_order.student_id)
      AND (v_order.assigned_coach_id IS NULL OR v_order.assigned_coach_id = v_uid)
    ) THEN
      RAISE EXCEPTION 'Yetkisiz işlem: başka koçun veya başka öğrencinin XP talebini onaylayamazsınız.';
    END IF;
  END IF;

  IF v_order.status = 'xp_loaded' OR v_order.xp_loaded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Bu talep için XP zaten yüklenmiştir (çift yükleme engellendi).';
  END IF;

  IF v_order.status NOT IN ('submitted', 'under_review', 'bank_verified') THEN
    RAISE EXCEPTION 'Bu talep durumunda (%) XP yüklenemez.', v_order.status;
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = v_order.student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hedef öğrenci profili bulunamadı.';
  END IF;

  v_pre_xp := COALESCE(v_student.xp, 0);
  v_post_xp := v_pre_xp + v_order.total_xp_snapshot;
  v_action_key := 'xp_topup_' || v_order.id::text;

  -- İdempotency defter kilidi bakiye değişikliğinden ÖNCE
  INSERT INTO public.xp_transactions (
    user_id,
    action_key,
    source,
    label,
    amount,
    description
  )
  VALUES (
    v_order.student_id,
    v_action_key,
    'xp_topup',
    'XP Paketi Yüklendi: ' || v_order.package_name_snapshot || ' (' || v_order.reference_code || ')',
    v_order.total_xp_snapshot,
    'Havale/EFT onaylandı (' || v_order.amount_try_snapshot || ' TRY). ' || COALESCE(NULLIF(trim(p_review_note), ''), '')
  )
  ON CONFLICT (user_id, action_key) DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RAISE EXCEPTION 'Bu sipariş için XP defter kaydı zaten oluşturulmuş (çift yükleme engellendi).';
  END IF;

  -- KRİTİK KURAL: YALNIZCA profiles.xp (Harcanabilir XP) güncellenir;
  -- earned_xp_total ve weekly_xp KESİNLİKLE değiştirilmez!
  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET
    xp = v_post_xp,
    updated_at = now()
  WHERE id = v_order.student_id;

  UPDATE public.xp_topup_orders
  SET
    status = 'xp_loaded',
    bank_verified_checked = true,
    reviewed_by = v_uid,
    reviewer_role = CASE WHEN v_is_admin THEN 'admin' ELSE 'coach' END,
    review_note = COALESCE(NULLIF(trim(p_review_note), ''), review_note),
    xp_transaction_id = v_tx_id,
    xp_loaded_at = now(),
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.xp_topup_order_events (
    order_id, actor_id, actor_role, event_type, note, metadata
  )
  VALUES (
    v_order.id,
    v_uid,
    CASE WHEN v_is_admin THEN 'admin' ELSE 'coach' END,
    'xp_loaded',
    COALESCE(NULLIF(trim(p_review_note), ''), 'Banka ödemesi doğrulandı ve Harcanabilir XP yüklendi.'),
    jsonb_build_object(
      'pre_xp', v_pre_xp,
      'post_xp', v_post_xp,
      'added_spendable_xp', v_order.total_xp_snapshot,
      'earned_xp_total_unchanged', v_student.earned_xp_total,
      'weekly_xp_unchanged', v_student.weekly_xp,
      'xp_transaction_id', v_tx_id
    )
  );

  INSERT INTO public.user_notifications (
    recipient_id, actor_id, type, title, body, entity_type, entity_id, metadata
  )
  VALUES (
    v_order.student_id,
    v_uid,
    'xp_topup_approved',
    'XP Paketiniz Cüzdanınıza Yüklendi (+' || v_order.total_xp_snapshot || ' XP)',
    v_order.package_name_snapshot || ' (' || v_order.reference_code || ') ödemeniz onaylandı. Harcanabilir bakiyenize +' ||
    v_order.total_xp_snapshot || ' XP eklendi.',
    'xp_topup_order',
    v_order.id::text,
    jsonb_build_object('order_id', v_order.id, 'added_xp', v_order.total_xp_snapshot, 'post_xp', v_post_xp)
  );

  IF v_is_admin THEN
    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_uid;
    INSERT INTO public.subscription_audit_logs (
      actor_id, actor_email, action, target_user_id, target_entity, target_id, reason, metadata
    )
    VALUES (
      v_uid,
      COALESCE(v_actor_email, 'mahfaza.co@gmail.com'),
      'xp_topup_order_approved_by_admin',
      v_order.student_id,
      'xp_topup_orders',
      v_order.id::text,
      COALESCE(NULLIF(trim(p_review_note), ''), 'Süper Yönetici XP paketi talebini onayladı'),
      jsonb_build_object(
        'reference_code', v_order.reference_code,
        'amount_try', v_order.amount_try_snapshot,
        'added_xp', v_order.total_xp_snapshot,
        'pre_xp', v_pre_xp,
        'post_xp', v_post_xp
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order', to_jsonb(v_order),
    'pre_xp', v_pre_xp,
    'post_xp', v_post_xp,
    'earned_xp_total', v_student.earned_xp_total,
    'weekly_xp', v_student.weekly_xp
  );
END;
$$;

-- 8.5 Talep Reddetme (Askıya alınmamış Koç veya Süper Yönetici, zorunlu gerekçeli)
CREATE OR REPLACE FUNCTION public.reject_xp_topup_order_atomic(
  p_order_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_is_admin boolean := public.is_super_admin();
  v_order public.xp_topup_orders%ROWTYPE;
  v_actor_email text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    IF NOT FOUND OR COALESCE(v_actor.is_suspended, false) THEN
      RAISE EXCEPTION 'Hesabınız askıya alınmıştır; ödeme talebi reddedilemez.';
    END IF;
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Talep reddi için en az 3 karakter gerekçe yazılmalıdır.';
  END IF;

  SELECT * INTO v_order
  FROM public.xp_topup_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'XP paketi talebi bulunamadı.';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      public.is_coach_of_student(v_order.student_id)
      AND (v_order.assigned_coach_id IS NULL OR v_order.assigned_coach_id = v_uid)
    ) THEN
      RAISE EXCEPTION 'Yetkisiz işlem: başka öğrencinin talebini reddedemezsiniz.';
    END IF;
  END IF;

  IF v_order.status = 'xp_loaded' OR v_order.xp_loaded_at IS NOT NULL THEN
    RAISE EXCEPTION 'XP yüklenmiş bir talep reddedilemez.';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'İptal edilmiş talep reddedilemez.';
  END IF;

  UPDATE public.xp_topup_orders
  SET
    status = 'rejected',
    rejection_reason = trim(p_reason),
    review_note = trim(p_reason),
    reviewed_by = v_uid,
    reviewer_role = CASE WHEN v_is_admin THEN 'admin' ELSE 'coach' END,
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.xp_topup_order_events (
    order_id, actor_id, actor_role, event_type, note
  )
  VALUES (
    v_order.id,
    v_uid,
    CASE WHEN v_is_admin THEN 'admin' ELSE 'coach' END,
    'rejected',
    trim(p_reason)
  );

  INSERT INTO public.user_notifications (
    recipient_id, actor_id, type, title, body, entity_type, entity_id, metadata
  )
  VALUES (
    v_order.student_id,
    v_uid,
    'xp_topup_rejected',
    'XP Paketi Talebi Reddedildi (' || v_order.reference_code || ')',
    v_order.package_name_snapshot || ' talebiniz reddedildi. Gerekçe: ' || trim(p_reason),
    'xp_topup_order',
    v_order.id::text,
    jsonb_build_object('order_id', v_order.id, 'reason', trim(p_reason))
  );

  IF v_is_admin THEN
    SELECT email INTO v_actor_email FROM auth.users WHERE id = v_uid;
    INSERT INTO public.subscription_audit_logs (
      actor_id, actor_email, action, target_user_id, target_entity, target_id, reason, metadata
    )
    VALUES (
      v_uid,
      COALESCE(v_actor_email, 'mahfaza.co@gmail.com'),
      'xp_topup_order_rejected_by_admin',
      v_order.student_id,
      'xp_topup_orders',
      v_order.id::text,
      trim(p_reason),
      jsonb_build_object('reference_code', v_order.reference_code)
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
END;
$$;

-- 8.6 Öğrencinin Bekleyen Talebi İptal Etmesi
CREATE OR REPLACE FUNCTION public.cancel_xp_topup_order_atomic(
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.xp_topup_orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_order
  FROM public.xp_topup_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'XP paketi talebi bulunamadı.';
  END IF;

  IF v_order.student_id <> v_uid THEN
    RAISE EXCEPTION 'Yalnızca kendi talebinizi iptal edebilirsiniz.';
  END IF;

  IF v_order.status NOT IN ('submitted', 'under_review') OR v_order.xp_loaded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Onaylanmış veya kapatılmış talep iptal edilemez.';
  END IF;

  UPDATE public.xp_topup_orders
  SET
    status = 'cancelled',
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.xp_topup_order_events (
    order_id, actor_id, actor_role, event_type, note
  )
  VALUES (
    v_order.id,
    v_uid,
    'student',
    'cancelled',
    'Öğrenci bekleyen talebi iptal etti.'
  );

  RETURN jsonb_build_object('ok', true, 'order', to_jsonb(v_order));
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. xp_transactions GÜVENLİK YAMASI + SÜPER YÖNETİCİ / MAĞAZA / AKADEMİK RPC'LER
-- ----------------------------------------------------------------------------
-- Doğrudan istemci xp_transactions INSERT/UPDATE/DELETE kapalıdır (Super Admin INSERT hariç);
-- tüm öğrenci ve koç hareketleri sunucu doğrulamalı SECURITY DEFINER RPC'ler üzerinden akar.
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "xp_transactions_select" ON public.xp_transactions;
CREATE POLICY "xp_transactions_select"
  ON public.xp_transactions FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_coach_of_student(user_id)
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "xp_transactions_insert" ON public.xp_transactions;
CREATE POLICY "xp_transactions_insert"
  ON public.xp_transactions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "xp_transactions_no_update" ON public.xp_transactions;
CREATE POLICY "xp_transactions_no_update"
  ON public.xp_transactions FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "xp_transactions_no_delete" ON public.xp_transactions;
CREATE POLICY "xp_transactions_no_delete"
  ON public.xp_transactions FOR DELETE
  TO authenticated
  USING (false);

-- 9.1 Süper Yönetici Atomik Doğrudan XP Ayarlama RPC (İdempotency kontrolü bakiye güncellemesinden ÖNCE!)
CREATE OR REPLACE FUNCTION public.adjust_student_spendable_xp_by_admin_atomic(
  p_student_id uuid,
  p_delta int,
  p_reason text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_student public.profiles%ROWTYPE;
  v_pre_xp int;
  v_post_xp int;
  v_actor_email text;
  v_action_key text;
  v_tx_id uuid;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Yetkisiz işlem: Yalnızca Süper Yönetici doğrudan XP ayarlayabilir.';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 OR abs(p_delta) > 1000000 THEN
    RAISE EXCEPTION 'XP değişimi sıfırdan farklı ve ±1.000.000 aralığında olmalıdır.';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Süper Yönetici XP işlemi için en az 3 karakter gerekçe yazılmalıdır.';
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hedef öğrenci profili bulunamadı.';
  END IF;

  v_pre_xp := COALESCE(v_student.xp, 0);
  v_post_xp := v_pre_xp + p_delta;

  v_action_key := COALESCE(
    NULLIF(trim(p_idempotency_key), ''),
    'super_admin_xp_' || encode(gen_random_bytes(8), 'hex')
  );

  -- İdempotency kontrolü bakiye değişikliğinden ÖNCE yapılır; tekrar çağrıda bakiye kesinlikle yeniden değişmez!
  INSERT INTO public.xp_transactions (
    user_id, action_key, source, label, amount, description
  )
  VALUES (
    p_student_id,
    v_action_key,
    'super_admin_xp_adjust',
    'Süper Yönetici ' || CASE WHEN p_delta > 0 THEN 'XP Ekleme' ELSE 'XP Düşme' END || ': ' || trim(p_reason),
    p_delta,
    trim(p_reason)
  )
  ON CONFLICT (user_id, action_key) DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'pre_xp', v_pre_xp,
      'post_xp', v_pre_xp,
      'earned_xp_total', v_student.earned_xp_total,
      'weekly_xp', v_student.weekly_xp
    );
  END IF;

  IF v_post_xp < 0 THEN
    RAISE EXCEPTION 'Negatif Harcanabilir XP engellendi (mevcut: %, değişim: %).', v_pre_xp, p_delta;
  END IF;

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET xp = v_post_xp, updated_at = now()
  WHERE id = p_student_id;

  SELECT email INTO v_actor_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.subscription_audit_logs (
    actor_id, actor_email, action, target_user_id, target_entity, target_id, reason, metadata
  )
  VALUES (
    v_uid,
    COALESCE(v_actor_email, 'mahfaza.co@gmail.com'),
    CASE WHEN p_delta > 0 THEN 'super_admin_xp_added' ELSE 'super_admin_xp_removed' END,
    p_student_id,
    'profiles',
    p_student_id::text,
    trim(p_reason),
    jsonb_build_object(
      'delta', p_delta,
      'pre_xp', v_pre_xp,
      'post_xp', v_post_xp,
      'earned_xp_total_unchanged', v_student.earned_xp_total,
      'weekly_xp_unchanged', v_student.weekly_xp,
      'action_key', v_action_key,
      'xp_transaction_id', v_tx_id
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'pre_xp', v_pre_xp,
    'post_xp', v_post_xp,
    'earned_xp_total', v_student.earned_xp_total,
    'weekly_xp', v_student.weekly_xp
  );
END;
$$;

-- 9.2 Atomik Kozmetik Mağaza Satın Alma RPC (Fiyat, seviye, tarih ve tekillik sunucuda doğrulanır)
CREATE OR REPLACE FUNCTION public.purchase_character_item_atomic(
  p_item_id text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_student public.profiles%ROWTYPE;
  v_item public.character_catalog_items%ROWTYPE;
  v_gw_body text;
  v_gw_json jsonb;
  v_cfg_item jsonb;
  v_found boolean := false;
  v_price_xp int := 0;
  v_unlock_type text := 'purchase';
  v_min_level int := 1;
  v_active boolean := false;
  v_archived boolean := false;
  v_release_at timestamptz;
  v_sale_start_at timestamptz;
  v_sale_end_at timestamptz;
  v_acad_level int := 1;
  v_pre_xp int;
  v_post_xp int;
  v_action_key text;
  v_tx_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_student.role <> 'student' THEN
    RAISE EXCEPTION 'Yalnızca öğrenci hesapları kozmetik eşya satın alabilir.';
  END IF;

  IF COALESCE(v_student.is_suspended, false) THEN
    RAISE EXCEPTION 'Askıya alınmış hesapla mağaza alışverişi yapılamaz.';
  END IF;

  SELECT body INTO v_gw_body
  FROM public.system_announcements
  WHERE title = '__MAHFAZA_CFG__:game_world_v1'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_gw_body IS NOT NULL THEN
    BEGIN
      v_gw_json := v_gw_body::jsonb;
    EXCEPTION WHEN OTHERS THEN
      v_gw_json := NULL;
    END;
  END IF;

  SELECT * INTO v_item
  FROM public.character_catalog_items
  WHERE id = trim(COALESCE(p_item_id, ''));

  IF FOUND THEN
    v_found := true;
    v_price_xp := v_item.price_xp;
    v_unlock_type := v_item.unlock_type;
    v_min_level := v_item.min_level;
    v_active := v_item.active;
    v_archived := v_item.archived;
    v_release_at := v_item.release_at;
    v_sale_start_at := v_item.sale_start_at;
    v_sale_end_at := v_item.sale_end_at;
  END IF;

  IF v_gw_json IS NOT NULL AND jsonb_typeof(v_gw_json->'characterCatalog') = 'array' THEN
    SELECT elem INTO v_cfg_item
    FROM jsonb_array_elements(v_gw_json->'characterCatalog') AS elem
    WHERE trim(COALESCE(elem->>'id', '')) = trim(COALESCE(p_item_id, ''))
    LIMIT 1;

    IF v_cfg_item IS NOT NULL THEN
      v_found := true;
      v_price_xp := GREATEST(0, COALESCE((v_cfg_item->>'priceXp')::int, v_price_xp));
      v_unlock_type := COALESCE(NULLIF(trim(v_cfg_item->>'unlockType'), ''), v_unlock_type);
      v_min_level := GREATEST(1, COALESCE((v_cfg_item->>'minLevel')::int, v_min_level));
      v_active := COALESCE((v_cfg_item->>'active')::boolean, v_active);
      v_archived := COALESCE((v_cfg_item->>'archived')::boolean, v_archived);
      IF NULLIF(trim(COALESCE(v_cfg_item->>'releaseAt', '')), '') IS NOT NULL THEN
        v_release_at := (v_cfg_item->>'releaseAt')::timestamptz;
      END IF;
      IF NULLIF(trim(COALESCE(v_cfg_item->>'saleStartAt', '')), '') IS NOT NULL THEN
        v_sale_start_at := (v_cfg_item->>'saleStartAt')::timestamptz;
      END IF;
      IF NULLIF(trim(COALESCE(v_cfg_item->>'saleEndAt', '')), '') IS NOT NULL THEN
        v_sale_end_at := (v_cfg_item->>'saleEndAt')::timestamptz;
      END IF;
    END IF;
  END IF;

  IF NOT v_found THEN
    RAISE EXCEPTION 'Kozmetik eşya (%) katalogda bulunamadı.', COALESCE(p_item_id, '');
  END IF;

  IF NOT v_active OR v_archived OR v_unlock_type <> 'purchase' THEN
    RAISE EXCEPTION 'Bu eşya şu anda satın alma için aktif değil.';
  END IF;

  IF (v_release_at IS NOT NULL AND now() < v_release_at)
     OR (v_sale_start_at IS NOT NULL AND now() < v_sale_start_at)
     OR (v_sale_end_at IS NOT NULL AND now() > v_sale_end_at) THEN
    RAISE EXCEPTION 'Bu eşya satış dönemi dışındadır.';
  END IF;

  v_acad_level := GREATEST(1, floor(sqrt(GREATEST(0, COALESCE(v_student.earned_xp_total, 0))::numeric / 250.0))::int + 1);
  IF v_acad_level < v_min_level THEN
    RAISE EXCEPTION 'Bu eşya için en az Seviye % gereklidir.', v_min_level;
  END IF;

  v_pre_xp := COALESCE(v_student.xp, 0);
  v_action_key := 'char_buy_' || trim(p_item_id);

  IF v_pre_xp < v_price_xp THEN
    RAISE EXCEPTION 'Yetersiz Harcanabilir XP. Gereken: % XP, Mevcut: % XP.', v_price_xp, v_pre_xp;
  END IF;

  -- Tekillik & idempotency kontrolü bakiye düşümünden ÖNCE
  INSERT INTO public.xp_transactions (
    user_id,
    action_key,
    source,
    label,
    amount,
    description
  )
  VALUES (
    v_uid,
    v_action_key,
    'character_shop',
    'Karakter Mağazası: ' || trim(p_item_id),
    -v_price_xp,
    'Kozmetik satın alma (' || trim(p_item_id) || ')'
  )
  ON CONFLICT (user_id, action_key) DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'already_owned', true,
      'pre_xp', v_pre_xp,
      'post_xp', v_pre_xp,
      'price_xp', v_price_xp
    );
  END IF;

  v_post_xp := v_pre_xp - v_price_xp;

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET xp = v_post_xp, updated_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'already_owned', false,
    'pre_xp', v_pre_xp,
    'post_xp', v_post_xp,
    'price_xp', v_price_xp,
    'transaction_id', v_tx_id
  );
END;
$$;

-- 9.3 Atomik & Doğrulanmış Akademik XP Kazanım RPC'si
CREATE OR REPLACE FUNCTION public.award_verified_academic_xp_atomic(
  p_student_id uuid,
  p_action_key text,
  p_source text,
  p_label text,
  p_amount int,
  p_season_points int DEFAULT NULL,
  p_event_key text DEFAULT NULL,
  p_related_entity_type text DEFAULT NULL,
  p_related_entity_id text DEFAULT NULL,
  p_rule_id text DEFAULT NULL,
  p_next_league text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_is_admin boolean := public.is_super_admin();
  v_is_coach boolean := false;
  v_clean_key text := trim(COALESCE(p_action_key, ''));
  v_clean_source text := trim(COALESCE(p_source, ''));
  v_clean_event text := trim(COALESCE(p_event_key, ''));
  v_amount int := COALESCE(p_amount, 0);
  v_season_pts int := GREATEST(0, COALESCE(p_season_points, p_amount, 0));
  v_eco_body text;
  v_eco_json jsonb;
  v_rule_json jsonb;
  v_rule_cap int;
  v_rule_season int;
  v_daily_cap int;
  v_today_count int := 0;
  v_dq_answer_correct boolean;
  v_dq_reward int;
  v_pre_xp int;
  v_post_xp int;
  v_post_earned int;
  v_post_weekly int;
  v_tx_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    IF NOT FOUND OR COALESCE(v_actor.is_suspended, false) THEN
      RAISE EXCEPTION 'Askıya alınmış hesapla XP işlemi yapılamaz.';
    END IF;
  END IF;

  IF v_clean_key = '' THEN
    RAISE EXCEPTION 'İşlem anahtarı (action_key) boş olamaz.';
  END IF;

  IF v_clean_key LIKE 'xp_topup_%'
     OR v_clean_key LIKE 'super_admin_xp_%'
     OR v_clean_key LIKE 'admin_xp_%'
     OR v_clean_key LIKE 'reward_lock_%'
     OR v_clean_key LIKE 'reward_refund_%'
     OR v_clean_key LIKE 'char_buy_%'
     OR v_clean_key LIKE 'reversal_%' THEN
    RAISE EXCEPTION 'Rezerve işlem anahtarı ön eki akademik XP RPC içinde kullanılamaz.';
  END IF;

  IF v_clean_source NOT IN ('odak_oturumu', 'gunluk_hedef', 'haftalik_program', 'koc_gorevi', 'calisma_kaydi', 'deneme_girisi') THEN
    RAISE EXCEPTION 'Geçersiz akademik XP kaynağı (%).', v_clean_source;
  END IF;

  IF v_amount <= 0 OR v_amount > 500 THEN
    RAISE EXCEPTION 'Tekil akademik XP işlemi 1 ile 500 XP arasında olmalıdır.';
  END IF;

  IF v_season_pts > 500 THEN
    v_season_pts := 500;
  END IF;

  v_is_coach := public.is_coach_of_student(p_student_id);

  IF v_uid = p_student_id THEN
    IF v_clean_source = 'koc_gorevi'
       OR v_clean_event IN ('study_log_approval', 'proof_approval', 'exam_analysis_verified') THEN
      RAISE EXCEPTION 'Koç onayı gerektiren akademik XP olayları öğrenci tarafından doğrudan tetiklenemez.';
    END IF;
    IF v_clean_event NOT IN ('', 'daily_question_correct', 'task_completion', 'pomodoro_complete', 'streak_milestone') THEN
      RAISE EXCEPTION 'Öğrenci bu XP olay türünü (%) doğrudan başlatamaz.', v_clean_event;
    END IF;
  ELSIF NOT (v_is_coach OR v_is_admin) THEN
    RAISE EXCEPTION 'Yetkisiz işlem: başka öğrencinin akademik XP bakiyesini artıramazsınız.';
  END IF;

  -- Sunucu XP ekonomisi kurallarını kontrol et (varsa tavan uygula)
  SELECT body INTO v_eco_body
  FROM public.system_announcements
  WHERE title = '__MAHFAZA_CFG__:xp_economy_v1'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_eco_body IS NOT NULL THEN
    BEGIN
      v_eco_json := v_eco_body::jsonb;
    EXCEPTION WHEN OTHERS THEN
      v_eco_json := NULL;
    END;
  END IF;

  IF v_clean_event <> '' AND v_eco_json IS NOT NULL AND jsonb_typeof(v_eco_json->'rules') = 'array' THEN
    SELECT elem INTO v_rule_json
    FROM jsonb_array_elements(v_eco_json->'rules') AS elem
    WHERE trim(COALESCE(elem->>'eventKey', '')) = v_clean_event
    LIMIT 1;

    IF v_rule_json IS NOT NULL THEN
      IF COALESCE((v_rule_json->>'active')::boolean, true) = false THEN
        RAISE EXCEPTION 'Bu akademik XP kuralı (%) Süper Yönetici tarafından pasifleştirilmiştir.', v_clean_event;
      END IF;
      v_rule_cap := GREATEST(0, COALESCE((v_rule_json->>'xpAmount')::int, v_amount));
      IF v_clean_event <> 'daily_question_correct' AND v_clean_event <> 'streak_milestone' AND v_clean_event <> 'task_completion' THEN
        v_amount := LEAST(v_amount, GREATEST(v_rule_cap, 1));
      END IF;
      v_rule_season := GREATEST(0, COALESCE((v_rule_json->>'seasonPoints')::int, v_amount));
      v_season_pts := LEAST(v_season_pts, GREATEST(v_rule_season, v_amount));
      v_daily_cap := COALESCE((v_rule_json->>'dailyCap')::int, 0);
      IF v_daily_cap > 0 THEN
        SELECT count(*)::int INTO v_today_count
        FROM public.xp_transactions
        WHERE user_id = p_student_id
          AND amount > 0
          AND source = v_clean_source
          AND created_at >= date_trunc('day', now());
        IF v_today_count >= v_daily_cap THEN
          RAISE EXCEPTION 'Günlük XP kazanım sınırına (%) ulaşıldı.', v_daily_cap;
        END IF;
      END IF;
    END IF;
  END IF;

  -- Günün sorusu ise daily_question_answers / daily_questions doğrulaması
  IF v_clean_event = 'daily_question_correct' AND NULLIF(trim(COALESCE(p_related_entity_id, '')), '') IS NOT NULL THEN
    BEGIN
      SELECT a.is_correct, q.xp_reward
      INTO v_dq_answer_correct, v_dq_reward
      FROM public.daily_questions q
      LEFT JOIN public.daily_question_answers a
        ON a.question_id = q.id AND a.student_id = p_student_id
      WHERE q.id = p_related_entity_id::uuid
      LIMIT 1;

      IF FOUND THEN
        IF v_dq_answer_correct IS DISTINCT FROM true THEN
          RAISE EXCEPTION 'Doğru cevaplanmamış günlük soru için XP verilemez.';
        END IF;
        IF v_dq_reward IS NOT NULL AND v_dq_reward > 0 THEN
          v_amount := LEAST(v_amount, v_dq_reward);
          v_season_pts := LEAST(v_season_pts, v_dq_reward);
        END IF;
      END IF;
    EXCEPTION WHEN invalid_text_representation THEN
      NULL;
    END;
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Öğrenci profili bulunamadı.';
  END IF;

  v_pre_xp := COALESCE(v_student.xp, 0);

  -- İdempotency defter kilidi bakiye değişikliğinden ÖNCE
  INSERT INTO public.xp_transactions (
    user_id,
    action_key,
    source,
    label,
    amount,
    description
  )
  VALUES (
    p_student_id,
    v_clean_key,
    v_clean_source,
    left(COALESCE(NULLIF(trim(p_label), ''), 'Akademik XP'), 240),
    v_amount,
    COALESCE(NULLIF(trim(v_clean_event), ''), v_clean_source)
  )
  ON CONFLICT (user_id, action_key) DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'pre_xp', v_pre_xp,
      'post_xp', v_pre_xp,
      'earned_xp_total', COALESCE(v_student.earned_xp_total, 0),
      'weekly_xp', COALESCE(v_student.weekly_xp, 0)
    );
  END IF;

  v_post_xp := v_pre_xp + v_amount;
  v_post_earned := COALESCE(v_student.earned_xp_total, 0) + v_amount;
  v_post_weekly := COALESCE(v_student.weekly_xp, 0) + v_season_pts;

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET
    xp = v_post_xp,
    earned_xp_total = v_post_earned,
    weekly_xp = v_post_weekly,
    league = COALESCE(NULLIF(trim(p_next_league), ''), league),
    updated_at = now()
  WHERE id = p_student_id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'pre_xp', v_pre_xp,
    'post_xp', v_post_xp,
    'earned_xp_total', v_post_earned,
    'weekly_xp', v_post_weekly,
    'effective_amount', v_amount,
    'transaction_id', v_tx_id
  );
END;
$$;

-- 9.4 Koç Manuel XP Ekleme / Geri Alma RPC (Yalnızca profiles.xp değişir; günlük limit & yetki korumalı)
CREATE OR REPLACE FUNCTION public.coach_adjust_student_xp_atomic(
  p_student_id uuid,
  p_delta int,
  p_reason text,
  p_rule_id text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_is_admin boolean := public.is_super_admin();
  v_eco_body text;
  v_eco_json jsonb;
  v_max_grant int := 500;
  v_daily_cap int := 2000;
  v_allow_revoke boolean := true;
  v_today_granted int := 0;
  v_pre_xp int;
  v_post_xp int;
  v_applied_delta int;
  v_action_key text;
  v_tx_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    IF NOT FOUND OR COALESCE(v_actor.is_suspended, false) THEN
      RAISE EXCEPTION 'Askıya alınmış koç hesabı XP işlemi yapamaz.';
    END IF;
    IF NOT public.is_coach_of_student(p_student_id) THEN
      RAISE EXCEPTION 'Yetkisiz işlem: yalnızca kendi portföyünüzdeki öğrencilere manuel XP uygulayabilirsiniz.';
    END IF;
  END IF;

  IF p_delta IS NULL OR p_delta = 0 THEN
    RAISE EXCEPTION 'XP değişimi sıfırdan farklı olmalıdır.';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 2 THEN
    RAISE EXCEPTION 'Koç XP işlemi için açıklama zorunludur.';
  END IF;

  SELECT body INTO v_eco_body
  FROM public.system_announcements
  WHERE title = '__MAHFAZA_CFG__:xp_economy_v1'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_eco_body IS NOT NULL THEN
    BEGIN
      v_eco_json := v_eco_body::jsonb;
      v_max_grant := GREATEST(1, COALESCE((v_eco_json->'coachLimits'->>'maxGrantPerAction')::int, 500));
      v_daily_cap := GREATEST(1, COALESCE((v_eco_json->'coachLimits'->>'dailyGrantCap')::int, 2000));
      v_allow_revoke := COALESCE((v_eco_json->'coachLimits'->>'allowCoachRevoke')::boolean, true);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  IF p_delta > 0 AND NOT v_is_admin THEN
    IF p_delta > v_max_grant THEN
      RAISE EXCEPTION 'Tek seferde en fazla % XP tanımlanabilir.', v_max_grant;
    END IF;
    SELECT COALESCE(SUM(amount), 0)::int INTO v_today_granted
    FROM public.xp_transactions
    WHERE user_id = p_student_id
      AND source = 'koc_xp_ekleme'
      AND amount > 0
      AND created_at >= date_trunc('day', now());
    IF v_today_granted + p_delta > v_daily_cap THEN
      RAISE EXCEPTION 'Günlük koç XP tanımlama sınırı (%) aşıldı.', v_daily_cap;
    END IF;
  ELSIF p_delta < 0 AND NOT v_allow_revoke AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Koç XP geri alma yetkisi Süper Yönetici tarafından kapatılmıştır.';
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hedef öğrenci profili bulunamadı.';
  END IF;

  v_pre_xp := COALESCE(v_student.xp, 0);
  IF p_delta < 0 THEN
    v_applied_delta := -LEAST(v_pre_xp, abs(p_delta));
    IF v_applied_delta = 0 THEN
      RAISE EXCEPTION 'Öğrencinin geri alınacak harcanabilir XP bakiyesi bulunmuyor.';
    END IF;
  ELSE
    v_applied_delta := p_delta;
  END IF;

  v_post_xp := GREATEST(0, v_pre_xp + v_applied_delta);
  v_action_key := COALESCE(
    NULLIF(trim(p_idempotency_key), ''),
    'coach_xp_' || encode(gen_random_bytes(8), 'hex')
  );

  INSERT INTO public.xp_transactions (
    user_id, action_key, source, label, amount, description
  )
  VALUES (
    p_student_id,
    v_action_key,
    CASE WHEN v_applied_delta >= 0 THEN 'koc_xp_ekleme' ELSE 'koc_xp_geri_alma' END,
    CASE WHEN v_applied_delta >= 0 THEN 'Koç Ödül XP: ' ELSE 'Koç XP Geri Alma: ' END || trim(p_reason),
    v_applied_delta,
    trim(p_reason)
  )
  ON CONFLICT (user_id, action_key) DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'pre_xp', v_pre_xp,
      'post_xp', v_pre_xp,
      'applied_delta', 0
    );
  END IF;

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET xp = v_post_xp, updated_at = now()
  WHERE id = p_student_id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'pre_xp', v_pre_xp,
    'post_xp', v_post_xp,
    'applied_delta', v_applied_delta,
    'transaction_id', v_tx_id
  );
END;
$$;

-- 9.5 Atomik Ters Kayıt (Reversal) RPC
CREATE OR REPLACE FUNCTION public.reverse_xp_transaction_atomic(
  p_original_tx_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_is_admin boolean := public.is_super_admin();
  v_orig public.xp_transactions%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_delta int;
  v_pre_xp int;
  v_post_xp int;
  v_action_key text;
  v_tx_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    IF NOT FOUND OR COALESCE(v_actor.is_suspended, false) THEN
      RAISE EXCEPTION 'Askıya alınmış hesap ters kayıt oluşturamaz.';
    END IF;
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 2 THEN
    RAISE EXCEPTION 'Ters kayıt işlemi için açıklama zorunludur.';
  END IF;

  SELECT * INTO v_orig
  FROM public.xp_transactions
  WHERE id = p_original_tx_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Terslenecek XP işlemi bulunamadı.';
  END IF;

  IF v_orig.amount = 0 OR v_orig.action_key LIKE 'reversal_%' THEN
    RAISE EXCEPTION 'Bu işlem terslenemez.';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT public.is_coach_of_student(v_orig.user_id) THEN
      RAISE EXCEPTION 'Yetkisiz işlem: başka öğrencinin XP işlemini tersleyemezsiniz.';
    END IF;
    IF v_orig.source IN ('xp_topup', 'super_admin_xp_adjust') THEN
      RAISE EXCEPTION 'Ödeme paketi veya Süper Yönetici işlemleri yalnızca Süper Yönetici tarafından terslenebilir.';
    END IF;
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = v_orig.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Öğrenci profili bulunamadı.';
  END IF;

  v_pre_xp := COALESCE(v_student.xp, 0);
  v_delta := -v_orig.amount;
  v_post_xp := GREATEST(0, v_pre_xp + v_delta);
  v_action_key := 'reversal_' || p_original_tx_id::text;

  INSERT INTO public.xp_transactions (
    user_id, action_key, source, label, amount, description
  )
  VALUES (
    v_orig.user_id,
    v_action_key,
    CASE WHEN v_delta >= 0 THEN 'koc_xp_ekleme' ELSE 'koc_xp_geri_alma' END,
    'Ters Kayıt (' || left(v_orig.label, 120) || '): ' || trim(p_reason),
    v_delta,
    trim(p_reason)
  )
  ON CONFLICT (user_id, action_key) DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'pre_xp', v_pre_xp,
      'post_xp', v_pre_xp,
      'reversal_delta', 0
    );
  END IF;

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET xp = v_post_xp, updated_at = now()
  WHERE id = v_orig.user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'pre_xp', v_pre_xp,
    'post_xp', v_post_xp,
    'reversal_delta', v_delta,
    'reversal_tx_id', v_tx_id
  );
END;
$$;

-- 9.6 Öğrenci Seri Günü Güncelleme RPC
CREATE OR REPLACE FUNCTION public.update_student_streak_days_atomic(
  p_streak_days int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_student public.profiles%ROWTYPE;
  v_next_streak int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Oturum doğrulanamadı.';
  END IF;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR COALESCE(v_student.is_suspended, false) THEN
    RAISE EXCEPTION 'Aktif kullanıcı profili bulunamadı.';
  END IF;

  v_next_streak := GREATEST(COALESCE(v_student.streak_days, 0), LEAST(GREATEST(0, COALESCE(p_streak_days, 0)), 3650));

  PERFORM set_config('app.allow_balance_rpc', 'on', true);

  UPDATE public.profiles
  SET streak_days = v_next_streak, updated_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true, 'streak_days', v_next_streak);
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. STORAGE BUCKET AYRIŞTIRMA (PUBLIC KOZMETİK vs PRIVATE DEKONT)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cosmetic-assets',
  'cosmetic-assets',
  true,
  15728640,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 15728640,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary'];

DROP POLICY IF EXISTS "cosmetic_assets_public_read" ON storage.objects;
CREATE POLICY "cosmetic_assets_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'cosmetic-assets');

DROP POLICY IF EXISTS "cosmetic_assets_superadmin_write" ON storage.objects;
CREATE POLICY "cosmetic_assets_superadmin_write"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'cosmetic-assets' AND public.is_super_admin());

DROP POLICY IF EXISTS "cosmetic_assets_superadmin_update" ON storage.objects;
CREATE POLICY "cosmetic_assets_superadmin_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'cosmetic-assets' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'cosmetic-assets' AND public.is_super_admin());

DROP POLICY IF EXISTS "cosmetic_assets_superadmin_delete" ON storage.objects;
CREATE POLICY "cosmetic_assets_superadmin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'cosmetic-assets' AND public.is_super_admin());

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'xp-topup-receipts',
  'xp-topup-receipts',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "xp_topup_receipts_upload_owner" ON storage.objects;
CREATE POLICY "xp_topup_receipts_upload_owner"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'xp-topup-receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "xp_topup_receipts_read_authorized" ON storage.objects;
CREATE POLICY "xp_topup_receipts_read_authorized"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'xp-topup-receipts'
    AND (
      owner = auth.uid()
      OR (storage.foldername(name))[1] = auth.uid()::text
      OR (
        (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.is_coach_of_student(((storage.foldername(name))[1])::uuid)
      )
      OR public.is_super_admin()
    )
  );

-- İnceleme / onay / red aşamasındaki siparişe bağlı dekont öğrenciler tarafından silinemez
DROP POLICY IF EXISTS "xp_topup_receipts_delete_owner_or_admin" ON storage.objects;
CREATE POLICY "xp_topup_receipts_delete_owner_or_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'xp-topup-receipts'
    AND (
      public.is_super_admin()
      OR (
        (storage.foldername(name))[1] = auth.uid()::text
        AND NOT EXISTS (
          SELECT 1
          FROM public.xp_topup_orders o
          WHERE o.receipt_path = storage.objects.name
            AND o.status IN ('under_review', 'bank_verified', 'xp_loaded', 'rejected')
        )
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 11. SIRALAMALARDA KAHRAMAN AVATARI & SIFIR-PII GİZLİLİK RPC'Sİ
-- ----------------------------------------------------------------------------
-- Dönüş tablosu güncellendiği için önceki sürüm güvenle yenilenir
DROP FUNCTION IF EXISTS public.get_authorized_hero_leaderboard(int);

CREATE OR REPLACE FUNCTION public.get_authorized_hero_leaderboard(p_limit int DEFAULT 50)
RETURNS TABLE (
  student_id uuid,
  entry_key text,
  public_hero_name text,
  hero_avatar jsonb,
  league_badge text,
  character_level int,
  authorized_ranking_score int,
  season_id text,
  exam_type text,
  ayt_field text,
  privacy_mode text,
  is_self boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN COALESCE(p.leaderboard_visibility, 'hero_and_name') = 'anonymous' AND p.id <> auth.uid()
        THEN NULL::uuid
      ELSE p.id
    END AS student_id,
    CASE
      WHEN COALESCE(p.leaderboard_visibility, 'hero_and_name') = 'anonymous' AND p.id <> auth.uid()
        THEN 'anon-' || substr(encode(digest(p.id::text || ':anon-lb', 'sha256'), 'hex'), 1, 12)
      ELSE p.id::text
    END AS entry_key,
    CASE
      WHEN COALESCE(p.leaderboard_visibility, 'hero_and_name') = 'anonymous'
        THEN 'Gizli Kahraman #' || upper(substr(encode(digest(p.id::text || ':anon-lb', 'sha256'), 'hex'), 1, 4))
      WHEN COALESCE(p.leaderboard_visibility, 'hero_and_name') = 'alias_only'
        THEN COALESCE(
          NULLIF(trim(p.hero_name), ''),
          'Akademi Kahramanı #' || upper(substr(encode(digest(p.id::text || ':alias-lb', 'sha256'), 'hex'), 1, 4))
        )
      ELSE COALESCE(
        NULLIF(trim(p.hero_name), ''),
        NULLIF(trim(p.full_name), ''),
        'Akademi Kahramanı'
      )
    END AS public_hero_name,
    CASE
      WHEN COALESCE(p.leaderboard_visibility, 'hero_and_name') = 'anonymous'
        THEN '{}'::jsonb
      ELSE COALESCE(p.hero_avatar, '{}'::jsonb)
    END AS hero_avatar,
    COALESCE(NULLIF(trim(p.league), ''), 'Çırak') AS league_badge,
    GREATEST(1, floor(sqrt(GREATEST(0, COALESCE(p.earned_xp_total, 0))::numeric / 250.0))::int + 1) AS character_level,
    COALESCE(p.weekly_xp, 0) AS authorized_ranking_score,
    'active-season'::text AS season_id,
    COALESCE(p.exam_type, 'YKS') AS exam_type,
    CASE
      WHEN p.exam_type = 'YKS' THEN p.ayt_field
      ELSE NULL
    END AS ayt_field,
    COALESCE(p.leaderboard_visibility, 'hero_and_name') AS privacy_mode,
    (p.id = auth.uid()) AS is_self
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.role = 'student'
    AND COALESCE(p.is_suspended, false) = false
    AND (
      p.id = auth.uid()
      OR (
        COALESCE(p.leaderboard_visibility, 'hero_and_name') <> 'hidden'
        AND COALESCE((p.visibility->>'show_stats')::boolean, true) = true
      )
    )
  ORDER BY COALESCE(p.weekly_xp, 0) DESC, COALESCE(p.earned_xp_total, 0) DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$$;

-- ----------------------------------------------------------------------------
-- 12. FONKSİYON ÇALIŞTIRMA İZİNLERİ (PUBLIC KAPALI, YALNIZCA AUTHENTICATED)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.is_coach_of_student(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_coach_of_student(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_my_coach(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_my_coach(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_student_coach_match(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_student_coach_match(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.request_reward_claim_atomic(uuid, uuid, uuid, int, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_reward_claim_atomic(uuid, uuid, uuid, int, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.process_reward_claim_atomic(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_reward_claim_atomic(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.sync_xp_topup_packages_from_config(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_xp_topup_packages_from_config(jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.sync_character_catalog_items_from_config(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_character_catalog_items_from_config(jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.get_authorized_hero_leaderboard(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_authorized_hero_leaderboard(int) TO authenticated;

REVOKE ALL ON FUNCTION public.create_xp_topup_order(text, text, int, int, numeric, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_xp_topup_order(text, text, int, int, numeric, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.attach_xp_topup_receipt(uuid, text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attach_xp_topup_receipt(uuid, text, text, int) TO authenticated;

REVOKE ALL ON FUNCTION public.mark_xp_topup_under_review_atomic(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_xp_topup_under_review_atomic(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.approve_xp_topup_order_atomic(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_xp_topup_order_atomic(uuid, boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reject_xp_topup_order_atomic(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reject_xp_topup_order_atomic(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_xp_topup_order_atomic(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_xp_topup_order_atomic(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.adjust_student_spendable_xp_by_admin_atomic(uuid, int, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_student_spendable_xp_by_admin_atomic(uuid, int, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.purchase_character_item_atomic(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_character_item_atomic(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.award_verified_academic_xp_atomic(uuid, text, text, text, int, int, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.award_verified_academic_xp_atomic(uuid, text, text, text, int, int, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.coach_adjust_student_xp_atomic(uuid, int, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.coach_adjust_student_xp_atomic(uuid, int, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reverse_xp_transaction_atomic(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reverse_xp_transaction_atomic(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_student_streak_days_atomic(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_student_streak_days_atomic(int) TO authenticated;

-- ----------------------------------------------------------------------------
-- 13. REALTIME YAYINI (xp_topup_orders + user_notifications)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'xp_topup_orders'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.xp_topup_orders;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
    END IF;
  END IF;
END;
$$;
