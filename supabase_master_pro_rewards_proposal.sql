-- ============================================================================
-- MAHFAZA.CO 2.0 — SUPABASE MASTER PRO REWARDS & STORAGE PROPOSAL (UNEXECUTED)
-- ============================================================================
-- KESİN KURAL: Bu SQL dosyası canlı veritabanında otomatik olarak ÇALIŞTIRILMAZ.
-- Yalnızca Supabase SQL Editor üzerinden gerektiğinde manuel çalıştırılmak üzere
-- idempotent (tekrar çalıştırılabilir) olarak tasarlanmıştır.
-- Mevcut tablolara DROP, TRUNCATE veya DELETE uygulanmaz.
-- ============================================================================

-- 1. REWARDS TABLOSU İÇİN EKSİK OLABİLECEK STANDART VE İSTEĞE BAĞLI KOLONLAR
ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS xp_cost int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Özel Ödüller',
  ADD COLUMN IF NOT EXISTS image text,
  ADD COLUMN IF NOT EXISTS stock int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_student_limit int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS start_date text,
  ADD COLUMN IF NOT EXISTS end_date text,
  ADD COLUMN IF NOT EXISTS terms text DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_coach text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS visible_to_students jsonb NOT NULL DEFAULT '"all"'::jsonb,
  ADD COLUMN IF NOT EXISTS icon text DEFAULT 'gift',
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_rewards_coach_active ON public.rewards(coach_id, active);

-- Mevcut veritabanında yalnızca is_active kolonu varsa değerlerini active kolonuna senkronize et
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'rewards'
      AND column_name = 'is_active'
  ) THEN
    EXECUTE 'UPDATE public.rewards SET active = COALESCE(is_active, true) WHERE active IS DISTINCT FROM COALESCE(is_active, true)';
  END IF;
END $$;

-- 2. REWARD_CLAIMS TABLOSU İÇİN TESLİMAT İZLENEBİLİRLİK KOLONLARI
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'reward_claims'
      AND column_name = 'delivered_at'
  ) THEN
    ALTER TABLE public.reward_claims ADD COLUMN delivered_at timestamptz;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'reward_claims'
      AND column_name = 'delivered_by'
  ) THEN
    ALTER TABLE public.reward_claims ADD COLUMN delivered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. KOÇ–ÖĞRENCİ İLİŞKİSİNE DAYALI REWARDS RLS POLİTİKA ÖNERİSİ
-- Öneri: Öğrenci yalnızca kendi atanmış koçunun (profiles.coach_id) aktif ödüllerini görebilir;
-- Koç ise yalnızca kendi oluşturduğu (coach_id = auth.uid()) ödülleri görüp yönetebilir.
-- NOT: Canlı RLS değişikliği yalnızca DBA/proje sahibi onayıyla manuel uygulanmalıdır.
/*
DROP POLICY IF EXISTS "rewards_select_authenticated" ON public.rewards;
CREATE POLICY "rewards_select_scoped"
  ON public.rewards FOR SELECT
  TO authenticated
  USING (
    coach_id = auth.uid()
    OR (
      active = true
      AND coach_id = (
        SELECT p.coach_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1
      )
    )
  );

DROP POLICY IF EXISTS "rewards_manage_coach" ON public.rewards;
CREATE POLICY "rewards_manage_coach"
  ON public.rewards FOR ALL
  TO authenticated
  USING (public.is_coach() AND coach_id = auth.uid())
  WITH CHECK (public.is_coach() AND coach_id = auth.uid());
*/

-- 4. ATOMİK ÖDÜL TALEBİ RPC (request_reward_claim_atomic)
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
  v_limit int;
  v_claim_count int;
  v_actual_cost int;
  v_has_active boolean;
  v_has_is_active boolean;
  v_reward_row jsonb;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_student_id THEN
    return jsonb_build_object('ok', false, 'error', 'Yalnızca kendi hesabınız için ödül talebi oluşturabilirsiniz.');
  END IF;

  -- Öğrenci bakiyesini ve yetkili koç bilgisini kilitle ve oku
  SELECT xp, blocked_xp, coach_id INTO v_current_xp, v_current_blocked, v_student_coach_id
  FROM public.profiles
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    return jsonb_build_object('ok', false, 'error', 'Öğrenci profili bulunamadı.');
  END IF;

  -- Ödül satırını active / is_active şema farkına dayanıklı şekilde kilitle ve oku
  SELECT to_jsonb(r) INTO v_reward_row
  FROM public.rewards r
  WHERE r.id = p_reward_id
  FOR UPDATE;

  IF v_reward_row IS NULL THEN
    return jsonb_build_object('ok', false, 'error', 'Ödül aktif değil veya bulunamadı.');
  END IF;

  v_stock := COALESCE((v_reward_row->>'stock')::int, 0);
  v_active := COALESCE((v_reward_row->>'active')::boolean, (v_reward_row->>'is_active')::boolean, true);
  v_limit := COALESCE((v_reward_row->>'per_student_limit')::int, 1);
  v_actual_cost := COALESCE((v_reward_row->>'xp_cost')::int, p_xp_cost);
  v_reward_coach_id := NULLIF(v_reward_row->>'coach_id', '')::uuid;
  v_visible_to := v_reward_row->'visible_to_students';

  IF NOT v_active THEN
    return jsonb_build_object('ok', false, 'error', 'Ödül aktif değil veya bulunamadı.');
  END IF;

  IF v_reward_coach_id IS NULL OR v_student_coach_id IS NULL OR v_reward_coach_id <> v_student_coach_id THEN
    return jsonb_build_object('ok', false, 'error', 'Bu ödül kendi yetkili koçunuza ait değil.');
  END IF;

  IF v_visible_to IS NOT NULL AND v_visible_to <> '"all"'::jsonb THEN
    IF NOT (v_visible_to @> to_jsonb(p_student_id::text)) THEN
      return jsonb_build_object('ok', false, 'error', 'Bu ödül hesabınız için görünür değil.');
    END IF;
  END IF;

  IF v_current_xp < v_actual_cost THEN
    return jsonb_build_object('ok', false, 'error', format('Yetersiz XP. Bu ödül için %s XP daha gerekiyor.', v_actual_cost - v_current_xp));
  END IF;

  IF v_stock <= 0 THEN
    return jsonb_build_object('ok', false, 'error', 'Ödül stoğu tükenmiştir.');
  END IF;

  -- Kişi başı talep sınırı kontrolü
  SELECT count(*) INTO v_claim_count
  FROM public.reward_claims
  WHERE reward_id = p_reward_id
    AND student_id = p_student_id
    AND status NOT IN ('Reddedildi', 'İptal edildi');

  IF v_claim_count >= v_limit THEN
    return jsonb_build_object('ok', false, 'error', format('Bu ödül için kişi başı limit (%s) dolmuştur.', v_limit));
  END IF;

  -- XP düş, bloke XP artır, stok azalt
  UPDATE public.profiles
  SET xp = xp - v_actual_cost,
      blocked_xp = blocked_xp + v_actual_cost,
      updated_at = now()
  WHERE id = p_student_id;

  UPDATE public.rewards
  SET stock = stock - 1,
      updated_at = now()
  WHERE id = p_reward_id;

  -- Talep kaydı oluştur
  INSERT INTO public.reward_claims (
    id, reward_id, reward_title, reward_category, student_id, student_name, xp_locked, status, requested_at, updated_at
  ) VALUES (
    p_claim_id, p_reward_id, p_reward_title, p_reward_category, p_student_id, p_student_name, v_actual_cost, 'Bekliyor', now(), now()
  );

  -- XP işlem günlüğü
  INSERT INTO public.xp_transactions (
    id, user_id, action_key, source, label, amount, created_at
  ) VALUES (
    gen_random_uuid(), p_student_id, 'reward_lock_' || p_claim_id, 'odul_bloke', 'Ödül Talebi Blokesi: ' || p_reward_title, -v_actual_cost, now()
  )
  ON CONFLICT (user_id, action_key) DO NOTHING;

  return jsonb_build_object('ok', true, 'new_xp', v_current_xp - v_actual_cost, 'new_blocked', v_current_blocked + v_actual_cost);
END;
$$;

-- 5. ATOMİK ÖDÜL İŞLEME / RED / İADE / TESLİM RPC (process_reward_claim_atomic)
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
  v_current_blocked int;
BEGIN
  IF auth.uid() IS NULL THEN
    return jsonb_build_object('ok', false, 'error', 'Oturum doğrulanamadı.');
  END IF;

  SELECT * INTO v_claim
  FROM public.reward_claims
  WHERE id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    return jsonb_build_object('ok', false, 'error', 'Ödül talebi bulunamadı.');
  END IF;

  IF p_next_status = 'İptal edildi' THEN
    IF auth.uid() <> v_claim.student_id AND NOT public.is_coach_of_student(v_claim.student_id) THEN
      return jsonb_build_object('ok', false, 'error', 'Bu ödül talebini iptal etme yetkiniz yok.');
    END IF;
  ELSE
    IF NOT public.is_coach_of_student(v_claim.student_id) THEN
      return jsonb_build_object('ok', false, 'error', 'Yalnızca öğrencinin yetkili koçu ödül talebini işleyebilir.');
    END IF;
  END IF;

  IF p_next_status = 'Reddedildi' AND length(trim(COALESCE(p_coach_note, ''))) = 0 THEN
    return jsonb_build_object('ok', false, 'error', 'Reddetme işlemi için gerekçe notu zorunludur.');
  END IF;

  IF v_claim.status IN ('Tamamlandı', 'Reddedildi', 'İptal edildi') THEN
    return jsonb_build_object('ok', false, 'error', 'Bu talep daha önce sonuçlandırılmıştır.');
  END IF;

  -- Eğer Reddedildi veya İptal edildi ise XP iade et ve stok artır (tek seferlik idempotent)
  IF p_next_status IN ('Reddedildi', 'İptal edildi') THEN
    SELECT blocked_xp INTO v_current_blocked
    FROM public.profiles
    WHERE id = v_claim.student_id
    FOR UPDATE;

    UPDATE public.profiles
    SET xp = xp + v_claim.xp_locked,
        blocked_xp = GREATEST(0, blocked_xp - v_claim.xp_locked),
        updated_at = now()
    WHERE id = v_claim.student_id;

    IF v_claim.reward_id IS NOT NULL THEN
      UPDATE public.rewards
      SET stock = stock + 1,
          updated_at = now()
      WHERE id = v_claim.reward_id;
    END IF;

    -- İade işlem günlüğü
    INSERT INTO public.xp_transactions (
      id, user_id, action_key, source, label, amount, created_at
    ) VALUES (
      gen_random_uuid(), v_claim.student_id, 'reward_refund_' || p_claim_id, 'odul_iade', 'Ödül XP İadesi (' || p_next_status || '): ' || v_claim.reward_title, v_claim.xp_locked, now()
    )
    ON CONFLICT (user_id, action_key) DO NOTHING;
  END IF;

  -- Eğer Tamamlandı ise bloke XP'yi tamamen düş
  IF p_next_status = 'Tamamlandı' THEN
    UPDATE public.profiles
    SET blocked_xp = GREATEST(0, blocked_xp - v_claim.xp_locked),
        updated_at = now()
    WHERE id = v_claim.student_id;
  END IF;

  -- Talep durumunu güncelle (Tamamlandı durumunda teslimat izi ekle)
  UPDATE public.reward_claims
  SET status = p_next_status,
      coach_note = COALESCE(NULLIF(trim(COALESCE(p_coach_note, '')), ''), coach_note),
      delivered_at = CASE WHEN p_next_status = 'Tamamlandı' THEN now() ELSE delivered_at END,
      delivered_by = CASE WHEN p_next_status = 'Tamamlandı' THEN auth.uid() ELSE delivered_by END,
      updated_at = now()
  WHERE id = p_claim_id;

  return jsonb_build_object('ok', true, 'status', p_next_status);
END;
$$;
