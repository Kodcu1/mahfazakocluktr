-- ============================================================================
-- MAHFAZA.CO 2.0 — MASTER PRO REWARD CLAIM FINAL MIGRATION (STATUS FIX)
-- ============================================================================
-- KESİN KURAL: Canlı veritabanında bu SQL dosyası yalnızca proje sahibi/DBA
-- tarafından Supabase SQL Editor üzerinden çalıştırılmak üzere tasarlanmıştır.
-- Mevcut verilere zarar vermez, DROP veya TRUNCATE içermez.
-- ============================================================================

-- 1. REWARDS TABLOSU KOLON GÜVENCESİ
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

-- 2. REWARD_CLAIMS TABLOSU KOLON VE CHECK KONTROLÜ
ALTER TABLE public.reward_claims
  ADD COLUMN IF NOT EXISTS reward_id uuid REFERENCES public.rewards(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reward_title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reward_category text NOT NULL DEFAULT 'Genel',
  ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS student_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS xp_locked int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS coach_note text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requested_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Esnek status kısıtı (Hem Türkçe hem İngilizce statü değerlerini kabul eder)
ALTER TABLE public.reward_claims DROP CONSTRAINT IF EXISTS reward_claims_status_check;
ALTER TABLE public.reward_claims ADD CONSTRAINT reward_claims_status_check
  CHECK (status IN (
    'Bekliyor', 'Onaylandı', 'Teslim bekliyor', 'Tamamlandı', 'Reddedildi', 'İptal edildi',
    'pending', 'approved', 'delivered', 'completed', 'rejected', 'cancelled'
  ));

CREATE INDEX IF NOT EXISTS idx_reward_claims_student ON public.reward_claims(student_id, status);
CREATE INDEX IF NOT EXISTS idx_reward_claims_reward ON public.reward_claims(reward_id);

-- 3. PROFILES BLOCKED_XP KOLON GÜVENCESİ
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS blocked_xp int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 4. YARDIMCI GÜVENLİK FONKSİYONLARI
CREATE OR REPLACE FUNCTION public.is_coach()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role = 'coach' FROM public.profiles WHERE id = auth.uid() LIMIT 1),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_coach_of_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT coach_id = auth.uid() FROM public.profiles WHERE id = p_student_id LIMIT 1),
    false
  );
$$;

-- 5. ATOMİK ÖDÜL TALEBİ RPC (request_reward_claim_atomic)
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
  v_reward_row jsonb;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_student_id THEN
    return jsonb_build_object('ok', false, 'error', 'Yalnızca kendi hesabınız için ödül talebi oluşturabilirsiniz.');
  END IF;

  SELECT xp, blocked_xp, coach_id INTO v_current_xp, v_current_blocked, v_student_coach_id
  FROM public.profiles
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    return jsonb_build_object('ok', false, 'error', 'Öğrenci profili bulunamadı.');
  END IF;

  SELECT to_jsonb(r) INTO v_reward_row
  FROM public.rewards r
  WHERE r.id = p_reward_id
  FOR UPDATE;

  IF v_reward_row IS NULL THEN
    return jsonb_build_object('ok', false, 'error', 'Ödül bulunamadı.');
  END IF;

  v_stock := COALESCE((v_reward_row->>'stock')::int, 0);
  v_active := COALESCE((v_reward_row->>'active')::boolean, (v_reward_row->>'is_active')::boolean, true);
  v_limit := COALESCE((v_reward_row->>'per_student_limit')::int, 1);
  v_actual_cost := COALESCE((v_reward_row->>'xp_cost')::int, p_xp_cost);
  v_reward_coach_id := NULLIF(v_reward_row->>'coach_id', '')::uuid;
  v_visible_to := v_reward_row->'visible_to_students';

  IF NOT v_active THEN
    return jsonb_build_object('ok', false, 'error', 'Bu ödül şu anda aktif değil.');
  END IF;

  IF v_reward_coach_id IS NULL OR v_student_coach_id IS NULL OR v_reward_coach_id <> v_student_coach_id THEN
    return jsonb_build_object('ok', false, 'error', 'Bu ödül koçunuza ait olmadığı için talep edilemez.');
  END IF;

  IF v_visible_to IS NOT NULL AND v_visible_to <> '"all"'::jsonb THEN
    IF NOT (v_visible_to @> to_jsonb(p_student_id::text)) THEN
      return jsonb_build_object('ok', false, 'error', 'Bu ödül hesabınız için görünür değil.');
    END IF;
  END IF;

  IF v_current_xp < v_actual_cost THEN
    return jsonb_build_object('ok', false, 'error', format('Yetersiz XP. Bu ödül için %s XP gerekiyor, mevcut XP: %s.', v_actual_cost, v_current_xp));
  END IF;

  IF v_stock <= 0 THEN
    return jsonb_build_object('ok', false, 'error', 'Ödülün stoğu tükenmiştir.');
  END IF;

  SELECT count(*) INTO v_claim_count
  FROM public.reward_claims
  WHERE reward_id = p_reward_id
    AND student_id = p_student_id
    AND status NOT IN ('Reddedildi', 'İptal edildi', 'rejected', 'cancelled');

  IF v_claim_count >= v_limit THEN
    return jsonb_build_object('ok', false, 'error', format('Bu ödül için kişi başı talep limiti (%s) dolmuştur.', v_limit));
  END IF;

  UPDATE public.profiles
  SET xp = xp - v_actual_cost,
      blocked_xp = blocked_xp + v_actual_cost,
      updated_at = now()
  WHERE id = p_student_id;

  UPDATE public.rewards
  SET stock = stock - 1,
      updated_at = now()
  WHERE id = p_reward_id;

  -- 'pending' durumunda talep oluştur (Constraint uyumlu)
  INSERT INTO public.reward_claims (
    id, reward_id, reward_title, reward_category, student_id, student_name, xp_locked, status, requested_at, updated_at
  ) VALUES (
    p_claim_id, p_reward_id, p_reward_title, p_reward_category, p_student_id, p_student_name, v_actual_cost, 'pending', now(), now()
  );

  INSERT INTO public.xp_transactions (
    id, user_id, action_key, source, label, amount, created_at
  ) VALUES (
    gen_random_uuid(), p_student_id, 'reward_lock_' || p_claim_id, 'odul_bloke', 'Ödül Talebi Blokesi: ' || p_reward_title, -v_actual_cost, now()
  )
  ON CONFLICT (user_id, action_key) DO NOTHING;

  return jsonb_build_object('ok', true, 'new_xp', v_current_xp - v_actual_cost, 'new_blocked', v_current_blocked + v_actual_cost);
END;
$$;

-- 6. ATOMİK ÖDÜL İŞLEME RPC (process_reward_claim_atomic)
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
  v_norm_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    return jsonb_build_object('ok', false, 'error', 'Oturum açmanız gerekiyor.');
  END IF;

  SELECT * INTO v_claim
  FROM public.reward_claims
  WHERE id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    return jsonb_build_object('ok', false, 'error', 'Ödül talebi bulunamadı.');
  END IF;

  -- Statü normalizasyonu (Türkçe <-> İngilizce)
  v_norm_status := lower(trim(COALESCE(p_next_status, '')));
  IF v_norm_status IN ('iptal edildi', 'cancelled') THEN
    v_norm_status := 'cancelled';
    IF auth.uid() <> v_claim.student_id AND NOT public.is_coach_of_student(v_claim.student_id) THEN
      return jsonb_build_object('ok', false, 'error', 'Bu talebi iptal etme yetkiniz yok.');
    END IF;
  ELSE
    IF NOT public.is_coach_of_student(v_claim.student_id) THEN
      return jsonb_build_object('ok', false, 'error', 'Yalnızca öğrencinin yetkili koçu bu talebi işleyebilir.');
    END IF;
    IF v_norm_status IN ('reddedildi', 'rejected') THEN
      v_norm_status := 'rejected';
      IF length(trim(COALESCE(p_coach_note, ''))) = 0 THEN
        return jsonb_build_object('ok', false, 'error', 'Reddetme işlemi için gerekçe notu yazılması zorunludur.');
      END IF;
    ELSIF v_norm_status IN ('onaylandı', 'approved') THEN
      v_norm_status := 'approved';
    ELSIF v_norm_status IN ('teslim bekliyor', 'delivered') THEN
      v_norm_status := 'delivered';
    ELSIF v_norm_status IN ('tamamlandı', 'completed') THEN
      v_norm_status := 'completed';
    ELSE
      v_norm_status := 'approved';
    END IF;
  END IF;

  IF lower(v_claim.status) IN ('tamamlandı', 'completed', 'reddedildi', 'rejected', 'iptal edildi', 'cancelled') THEN
    return jsonb_build_object('ok', false, 'error', 'Bu talep daha önce sonuçlandırılmıştır.');
  END IF;

  IF v_norm_status IN ('rejected', 'cancelled') THEN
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

    INSERT INTO public.xp_transactions (
      id, user_id, action_key, source, label, amount, created_at
    ) VALUES (
      gen_random_uuid(), v_claim.student_id, 'reward_refund_' || p_claim_id, 'odul_iade', 'Ödül XP İadesi (' || v_norm_status || '): ' || v_claim.reward_title, v_claim.xp_locked, now()
    )
    ON CONFLICT (user_id, action_key) DO NOTHING;
  END IF;

  IF v_norm_status IN ('completed', 'delivered') THEN
    UPDATE public.profiles
    SET blocked_xp = GREATEST(0, blocked_xp - v_claim.xp_locked),
        updated_at = now()
    WHERE id = v_claim.student_id;
  END IF;

  UPDATE public.reward_claims
  SET status = v_norm_status,
      coach_note = COALESCE(NULLIF(trim(COALESCE(p_coach_note, '')), ''), coach_note),
      delivered_at = CASE WHEN v_norm_status IN ('completed', 'delivered') THEN now() ELSE delivered_at END,
      delivered_by = CASE WHEN v_norm_status IN ('completed', 'delivered') THEN auth.uid() ELSE delivered_by END,
      updated_at = now()
  WHERE id = p_claim_id;

  return jsonb_build_object('ok', true, 'status', v_norm_status);
END;
$$;
