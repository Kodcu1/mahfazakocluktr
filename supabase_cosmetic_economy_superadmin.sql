-- ============================================================================
-- MAHFAZA MASTER PRO 2027 — ÖNERİLEN SQL YAMASI (OTOMATİK ÇALIŞTIRILMAZ)
-- ============================================================================
-- AMAÇ:
-- 1. Süper Yöneticinin `public.xp_transactions` tablosunu çapraz öğrenci
--    bazında okuyabilmesi (Ekonomi Raporları) ve doğrudan XP ekleme/çıkarma
--    işlemlerini ledger'a yazabilmesi (Süper Yönetici XP Yönetimi).
-- 2. Özel kozmetik görselleri / ikon / 3D önizleme assetleri için `cosmetic-assets`
--    Supabase Storage bucket'ı ve yalnızca Süper Yönetici yazma politikası.
--
-- NOT:
-- * Mevcut kodda bu SQL çalıştırılana kadar Süper Yönetici XP işlemleri
--   `profiles.xp` ve `subscription_audit_logs` üzerinden güvenli biçimde
--   çalışmaya devam eder; `xp_transactions` erişim kısıtlıysa arayüz şeffaf
--   biçimde uyarı gösterir.
-- * Bu dosyadaki hiçbir ifade otomatik çalıştırılmaz; Süper Yönetici onayı ile
--   Supabase SQL Editor üzerinden manuel uygulanmalıdır.
-- ============================================================================

-- 1. xp_transactions tablosu için Süper Yönetici RLS politikaları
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
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_coach_of_student(user_id)
    OR public.is_super_admin()
  );

-- 2. Kozmetik varlıklar için public okuma + Süper Yönetici yazma Storage bucket'ı
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cosmetic-assets',
  'cosmetic-assets',
  true,
  15728640,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'model/gltf-binary', 'application/octet-stream']
)
ON CONFLICT (id) DO NOTHING;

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
