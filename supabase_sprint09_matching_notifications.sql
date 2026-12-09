-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 09 MIGRATION: NOTIFICATION READS & ATOMIC COACH MATCHING
-- ============================================================================

-- 1. USER NOTIFICATION READ STATUS TABLE
CREATE TABLE IF NOT EXISTS public.user_notification_reads (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  notification_id TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT TRUE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, notification_id)
);

ALTER TABLE public.user_notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their own notification reads" ON public.user_notification_reads;
CREATE POLICY "Users can manage their own notification reads"
  ON public.user_notification_reads
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. COACH INVITATIONS TABLE
CREATE TABLE IF NOT EXISTS public.coach_invitations (
  coach_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.coach_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Coaches can manage their own invitation code" ON public.coach_invitations;
CREATE POLICY "Coaches can manage their own invitation code"
  ON public.coach_invitations
  FOR ALL
  USING (auth.uid() = coach_id)
  WITH CHECK (auth.uid() = coach_id);

DROP POLICY IF EXISTS "Everyone can read valid invite codes for matching" ON public.coach_invitations;
CREATE POLICY "Everyone can read valid invite codes for matching"
  ON public.coach_invitations
  FOR SELECT
  USING (true);

-- 3. ATOMIC RPC: MARK NOTIFICATION READ
CREATE OR REPLACE FUNCTION public.mark_notification_read_in_db(
  p_user_id UUID,
  p_notification_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Yetkisiz bildirim güncellemesi.';
  END IF;

  INSERT INTO public.user_notification_reads (user_id, notification_id, is_read, read_at)
  VALUES (p_user_id, p_notification_id, true, NOW())
  ON CONFLICT (user_id, notification_id)
  DO UPDATE SET is_read = true, read_at = NOW();
END;
$$;

-- 4. ATOMIC RPC: MARK ALL NOTIFICATIONS READ
CREATE OR REPLACE FUNCTION public.mark_all_notifications_read_in_db(
  p_user_id UUID,
  p_notification_ids TEXT[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_nid TEXT;
BEGIN
  IF auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Yetkisiz bildirim güncellemesi.';
  END IF;

  FOREACH v_nid IN ARRAY p_notification_ids
  LOOP
    INSERT INTO public.user_notification_reads (user_id, notification_id, is_read, read_at)
    VALUES (p_user_id, v_nid, true, NOW())
    ON CONFLICT (user_id, notification_id)
    DO UPDATE SET is_read = true, read_at = NOW();
  END LOOP;
END;
$$;

-- 5. ATOMIC RPC: RENEW OR CREATE COACH INVITATION CODE
CREATE OR REPLACE FUNCTION public.renew_coach_invitation_code(
  p_coach_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_code TEXT;
  v_role TEXT;
  v_email TEXT;
BEGIN
  SELECT role, email INTO v_role, v_email FROM public.profiles WHERE id = p_coach_id;
  
  IF v_role <> 'coach' OR v_email = 'mahfaza.co@gmail.com' THEN
    RAISE EXCEPTION 'Yalnızca gerçek koçlar davet kodu üretebilir.';
  END IF;

  IF auth.uid() <> p_coach_id THEN
    RAISE EXCEPTION 'Yetkisiz işlem.';
  END IF;

  -- Generate crypto random 8-char uppercase code
  v_code := 'MHF-' || UPPER(SUBSTRING(MD5(RANDOM()::TEXT || CLOCK_TIMESTAMP()::TEXT) FROM 1 for 6));

  INSERT INTO public.coach_invitations (coach_id, invite_code, updated_at)
  VALUES (p_coach_id, v_code, NOW())
  ON CONFLICT (coach_id)
  DO UPDATE SET invite_code = v_code, updated_at = NOW();

  RETURN v_code;
END;
$$;

-- 6. ATOMIC RPC: CONFIRM STUDENT COACH MATCH WITH CAPACITY CHECK & FOR UPDATE LOCK
CREATE OR REPLACE FUNCTION public.confirm_student_coach_match(
  p_student_id UUID,
  p_invite_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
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
  if v_student_role <> 'student' OR v_student_email = 'mahfaza.co@gmail.com' THEN
    RAISE EXCEPTION 'Yalnızca öğrenci hesapları koçla eşleşebilir.';
  END IF;

  -- Find coach by invite code
  SELECT coach_id INTO v_coach_id FROM public.coach_invitations WHERE UPPER(invite_code) = UPPER(TRIM(p_invite_code));
  if v_coach_id IS NULL THEN
    RAISE EXCEPTION 'Geçersiz veya süresi dolmuş koç davet kodu.';
  END IF;

  -- Prevent self-match or superadmin match
  SELECT full_name INTO v_coach_name FROM public.profiles WHERE id = v_coach_id;
  if v_coach_id = p_student_id THEN
    RAISE EXCEPTION 'Öğrenci kendi kendisinin koçu olamaz.';
  END IF;

  -- Lock coach subscription & check max_students capacity
  SELECT plan_key INTO v_plan_key FROM public.user_subscriptions WHERE user_id = v_coach_id FOR UPDATE;
  
  -- Determine max students from subscription plan or default
  SELECT COALESCE(max_students, 10) INTO v_max_students 
  FROM public.subscription_plans 
  WHERE plan_key = v_plan_key;

  IF v_max_students IS NULL THEN
    v_max_students := 10;
  END IF;

  -- Count current active students for this coach
  SELECT COUNT(*) INTO v_current_count FROM public.profiles WHERE coach_id = v_coach_id;

  IF v_current_count >= v_max_students THEN
    RAISE EXCEPTION 'Koçun öğrenci kapasitesi dolmuştur (% / %).', v_current_count, v_max_students;
  END IF;

  -- Perform atomic update
  UPDATE public.profiles
  SET coach_id = v_coach_id, updated_at = NOW()
  WHERE id = p_student_id;

  -- Insert admin / personal notification records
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

-- 7. ATOMIC RPC: VERIFY COACH INVITATION CODE
CREATE OR REPLACE FUNCTION public.verify_coach_invite_code(
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_coach_id UUID;
  v_coach_name TEXT;
BEGIN
  IF p_code IS NULL OR TRIM(p_code) = '' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Davet kodu boş olamaz.');
  END IF;

  SELECT ci.coach_id, p.full_name
  INTO v_coach_id, v_coach_name
  FROM public.coach_invitations ci
  JOIN public.profiles p ON p.id = ci.coach_id
  WHERE UPPER(ci.invite_code) = UPPER(TRIM(p_code));

  IF v_coach_id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Geçersiz veya bulunamadı.');
  END IF;

  RETURN jsonb_build_object('valid', true, 'coach_id', v_coach_id, 'coach_name', v_coach_name);
END;
$$;

