-- ============================================================================
-- MAHFAZA KOÇLUK — Birebir Koçluk & Mahfaza Koçluk Kutusu Senkronize Paket Şeması
-- Idempotent / Güvenli Eklemeli (Additive) Migrasyon
-- ============================================================================

-- 1. subscription_plans tablosuna 1 Aylık fiyat (price_1m) kolonu ekle
ALTER TABLE IF EXISTS public.subscription_plans
  ADD COLUMN IF NOT EXISTS price_1m NUMERIC(10, 2);

-- 2. Mevcut planların price_1m değerini monthly_price ile doldur (boşsa)
UPDATE public.subscription_plans
SET price_1m = COALESCE(price_1m, monthly_price)
WHERE price_1m IS NULL;

-- 3. Yeni amiral paketleri (Mahfaza Birebir Koçluk & Mahfaza Koçluk Kutusu) ekle / güncelle
INSERT INTO public.subscription_plans (
  plan_key,
  role_target,
  name,
  tagline,
  monthly_price,
  yearly_price,
  price_1m,
  price_3m,
  price_6m,
  price_12m,
  currency,
  max_students,
  task_limit,
  exam_limit,
  proof_storage_mb,
  active,
  sort_order
)
VALUES
  (
    'coaching_one_on_one',
    'student',
    'Mahfaza Birebir Koçluk',
    'Haftalık birebir canlı koçluk, 360° takip ve veli raporlaması',
    3990,
    38300,
    3990,
    10770,
    20340,
    38300,
    'TRY',
    NULL,
    NULL,
    NULL,
    4000,
    TRUE,
    1
  ),
  (
    'coaching_box',
    'student',
    'Mahfaza Koçluk Kutusu',
    'Birebir koçluk + her ay adrese kargo alana özel kitap & deneme kutusu',
    5490,
    52700,
    5490,
    14820,
    27990,
    52700,
    'TRY',
    NULL,
    NULL,
    NULL,
    4000,
    TRUE,
    2
  )
ON CONFLICT (plan_key) DO UPDATE SET
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  monthly_price = EXCLUDED.monthly_price,
  yearly_price = EXCLUDED.yearly_price,
  price_1m = EXCLUDED.price_1m,
  price_3m = EXCLUDED.price_3m,
  price_6m = EXCLUDED.price_6m,
  price_12m = EXCLUDED.price_12m,
  proof_storage_mb = EXCLUDED.proof_storage_mb,
  active = EXCLUDED.active,
  sort_order = EXCLUDED.sort_order;

-- 4. Yeni amiral paketlere Öğrenci Elite düzeyinde tam dijital panel yetkisi tanımla
INSERT INTO public.subscription_entitlements (plan_key, feature_key, enabled, limit_value)
SELECT
  p.plan_key,
  f.feature_key,
  TRUE,
  NULL
FROM (VALUES ('coaching_one_on_one'), ('coaching_box')) AS p(plan_key)
CROSS JOIN (
  VALUES
    ('student.advanced_analytics'),
    ('student.pdf_reports'),
    ('student.unlimited_tasks'),
    ('student.advanced_mock_analysis'),
    ('student.extended_evidence_storage'),
    ('student.advanced_curriculum_tracking'),
    ('student.ai_companion_chat'),
    ('student.pomodoro_advanced_stats'),
    ('student.character_studio'),
    ('student.advanced_cosmetics')
) AS f(feature_key)
ON CONFLICT (plan_key, feature_key) DO UPDATE SET
  enabled = TRUE;
