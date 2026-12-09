-- ============================================================================
-- MAHFAZA MASTER PRO 2027 — GÜVENLİK, YETKİ VE EKONOMİ SQL DOĞRULAMA SENARYOLARI
-- ============================================================================
-- NOT:
--   Bu dosya manuel doğrulama / negatif test şablonudur.
--   Otomatik çalıştırılmaz; `supabase_xp_topup_leaderboard_security_migration.sql`
--   uygulandıktan sonra Supabase SQL Editor veya izole test oturumunda çalıştırılabilir.
-- ============================================================================

-- 1. ŞEMA & FONKSİYON VARLIĞI KONTROLÜ
SELECT
  to_regclass('public.xp_topup_orders') AS xp_topup_orders_table,
  to_regclass('public.xp_topup_order_events') AS xp_topup_order_events_table,
  to_regclass('public.user_notifications') AS user_notifications_table,
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name IN ('hero_name', 'hero_avatar', 'leaderboard_visibility')
    HAVING count(*) = 3
  ) AS hero_leaderboard_columns_ready;

-- 2. STORAGE BUCKET VE GİZLİLİK KONTROLÜ
-- Beklenen: cosmetic-assets public=true, xp-topup-receipts public=false
SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('cosmetic-assets', 'xp-topup-receipts', 'payment-receipts')
ORDER BY id;

-- Beklenen: cosmetic-assets içinde 'image/svg+xml' veya 'application/octet-stream' olmamalıdır
SELECT
  id,
  ('image/svg+xml' = ANY(allowed_mime_types)) AS has_svg_xss_risk,
  ('application/octet-stream' = ANY(allowed_mime_types)) AS has_octet_risk
FROM storage.buckets
WHERE id = 'cosmetic-assets';

-- 3. TR IBAN VE DEMO IBAN DOĞRULAMA TESTLERİ
SELECT
  public.is_valid_tr_bank_iban('') AS empty_iban_false,
  public.is_valid_tr_bank_iban('TRDEMOBANK0000000000000001') AS demo_iban_false,
  public.is_valid_tr_bank_iban('TR000000000000000000000000') AS zero_iban_false,
  public.is_valid_tr_bank_iban('TR330006100519786457841326') AS valid_mod97_tr_iban_true;

-- 4. NEGATİF YETKİ & SAHTE XP ENJEKSİYONU TESTİ (ROL SİMÜLASYONU)
-- Örnek: Authenticated öğrenci bağlamında sahte 'xp_topup' satırı ekleme başarısız olmalıdır.
DO $$
DECLARE
  v_student_id uuid;
BEGIN
  SELECT id INTO v_student_id FROM public.profiles WHERE role = 'student' LIMIT 1;
  IF v_student_id IS NULL THEN
    RAISE NOTICE 'Test atlandı: Öğrenci kaydı bulunamadı.';
    RETURN;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_student_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  BEGIN
    INSERT INTO public.xp_transactions (user_id, action_key, source, label, amount)
    VALUES (v_student_id, 'forged_topup_test_' || gen_random_uuid()::text, 'xp_topup', 'Sahte Topup', 99999);
    RAISE EXCEPTION 'GÜVENLİK HATASI: Öğrenci doğrudan xp_topup satırı ekleyebildi!';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'BAŞARILI: Öğrencinin doğrudan sahte xp_topup satırı eklemesi RLS tarafından engellendi.';
  END;

  BEGIN
    INSERT INTO public.xp_topup_orders (
      student_id, package_id, package_name_snapshot, base_xp_snapshot, bonus_xp_snapshot,
      total_xp_snapshot, amount_try_snapshot, reference_code, idempotency_key, status
    )
    VALUES (
      v_student_id, 'forged', 'Sahte Paket', 1000, 0, 1000, 10,
      'XPP-FORGED', 'forged-key', 'xp_loaded'
    );
    RAISE EXCEPTION 'GÜVENLİK HATASI: Öğrenci doğrudan xp_loaded durumunda sipariş oluşturabildi!';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'BAŞARILI: Doğrudan xp_topup_orders INSERT RLS tarafından engellendi.';
  END;
END;
$$;

-- 5. SIRALAMA RPC PII SIZINTI DENETİMİ
-- Beklenen: Dönen kolon listesinde avatar_url, email, phone, target_university olmamalıdır
SELECT
  p.proname,
  pg_get_function_result(p.oid) AS return_columns
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'get_authorized_hero_leaderboard';

-- 6. EKONOMİ DEĞİŞMEZLİĞİ KONTROLÜ (xp_topup sonrası earned_xp_total ve weekly_xp değişmemeli)
SELECT
  o.id AS order_id,
  o.reference_code,
  o.status,
  o.total_xp_snapshot,
  (e.metadata->>'pre_xp')::int AS pre_xp,
  (e.metadata->>'post_xp')::int AS post_xp,
  ((e.metadata->>'post_xp')::int - (e.metadata->>'pre_xp')::int) = o.total_xp_snapshot AS spendable_delta_exact,
  (e.metadata->>'earned_xp_total_unchanged')::int = p.earned_xp_total AS earned_xp_invariant,
  (e.metadata->>'weekly_xp_unchanged')::int = p.weekly_xp AS weekly_xp_invariant
FROM public.xp_topup_orders o
JOIN public.xp_topup_order_events e ON e.order_id = o.id AND e.event_type = 'xp_loaded'
JOIN public.profiles p ON p.id = o.student_id
ORDER BY o.xp_loaded_at DESC
LIMIT 20;
