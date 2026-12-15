-- ============================================================================
-- MAHFAZA.CO — YÖK ATLAS PROGRAMS & LEGAL / SHOPIER SETTINGS MIGRATION
-- Idempotent, non-destructive SQL migration (NO DROP TABLE).
-- Public SELECT RLS; Super Admin (mahfaza.co@gmail.com) INSERT/UPDATE/DELETE RLS.
-- ============================================================================

-- 1. YÖK ATLAS PROGRAMS TABLE
CREATE TABLE IF NOT EXISTS public.yokatlas_programs (
  id TEXT PRIMARY KEY,
  yop_kodu TEXT NOT NULL UNIQUE,
  university_name TEXT NOT NULL,
  university_type TEXT NOT NULL CHECK (university_type IN ('Devlet', 'Vakıf')),
  city TEXT NOT NULL DEFAULT 'Türkiye',
  department_name TEXT NOT NULL,
  score_type TEXT NOT NULL CHECK (score_type IN ('EA', 'SAY', 'SÖZ', 'DİL')),
  data_year INTEGER NOT NULL DEFAULT 2024 CHECK (data_year >= 2018 AND data_year <= 2035),
  base_score NUMERIC(6, 2) NOT NULL CHECK (base_score >= 100 AND base_score <= 600),
  base_rank INTEGER NOT NULL CHECK (base_rank >= 1),
  tyt_avg_net NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (tyt_avg_net >= 0 AND tyt_avg_net <= 120),
  ayt_avg_net NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (ayt_avg_net >= 0 AND ayt_avg_net <= 80),
  total_avg_net NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (total_avg_net >= 0 AND total_avg_net <= 200),
  yokatlas_url TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_yokatlas_programs_score_rank
  ON public.yokatlas_programs (score_type, base_rank)
  WHERE active = TRUE;

CREATE INDEX IF NOT EXISTS idx_yokatlas_programs_uni_dept
  ON public.yokatlas_programs (university_type, city, score_type);

ALTER TABLE public.yokatlas_programs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS yokatlas_programs_public_select ON public.yokatlas_programs;
CREATE POLICY yokatlas_programs_public_select
  ON public.yokatlas_programs
  FOR SELECT
  USING (active = TRUE);

DROP POLICY IF EXISTS yokatlas_programs_super_admin_insert ON public.yokatlas_programs;
CREATE POLICY yokatlas_programs_super_admin_insert
  ON public.yokatlas_programs
  FOR INSERT
  WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');

DROP POLICY IF EXISTS yokatlas_programs_super_admin_update ON public.yokatlas_programs;
CREATE POLICY yokatlas_programs_super_admin_update
  ON public.yokatlas_programs
  FOR UPDATE
  USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
  WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');

DROP POLICY IF EXISTS yokatlas_programs_super_admin_delete ON public.yokatlas_programs;
CREATE POLICY yokatlas_programs_super_admin_delete
  ON public.yokatlas_programs
  FOR DELETE
  USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');

-- 2. LEGAL COMPLIANCE (INDIVIDUAL PROVIDER) & SHOPIER LINK SETTINGS TABLE (SINGLETON ROW id = 1)
CREATE TABLE IF NOT EXISTS public.mahfaza_legal_payment_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider_name TEXT NOT NULL DEFAULT 'Serkan Koçak — Mahfaza Eğitim',
  provider_email TEXT NOT NULL DEFAULT 'mahfaza.co@gmail.com',
  provider_phone TEXT NOT NULL DEFAULT '0553 987 9931',
  provider_city TEXT NOT NULL DEFAULT 'Ankara, Türkiye',
  provider_address TEXT NOT NULL DEFAULT 'Ankara, Türkiye',
  tax_office TEXT NOT NULL DEFAULT '',
  tax_number TEXT NOT NULL DEFAULT '',
  shopier_links_by_package_id JSONB NOT NULL DEFAULT '{}'::JSONB,
  shopier_post_payment_note TEXT NOT NULL DEFAULT 'Shopier üzerinden kart ödemenizi tamamladıktan sonra sipariş numaranızı veya ödeme bilginizi bu ekrandan ya da WhatsApp destek hattımızdan ilettiğinizde paketiniz aynı gün içinde hesabınıza tanımlanır.',
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.mahfaza_legal_payment_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mahfaza_legal_settings_public_select ON public.mahfaza_legal_payment_settings;
CREATE POLICY mahfaza_legal_settings_public_select
  ON public.mahfaza_legal_payment_settings
  FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS mahfaza_legal_settings_super_admin_insert ON public.mahfaza_legal_payment_settings;
CREATE POLICY mahfaza_legal_settings_super_admin_insert
  ON public.mahfaza_legal_payment_settings
  FOR INSERT
  WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');

DROP POLICY IF EXISTS mahfaza_legal_settings_super_admin_update ON public.mahfaza_legal_payment_settings;
CREATE POLICY mahfaza_legal_settings_super_admin_update
  ON public.mahfaza_legal_payment_settings
  FOR UPDATE
  USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com')
  WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');

DROP POLICY IF EXISTS mahfaza_legal_settings_super_admin_delete ON public.mahfaza_legal_payment_settings;
CREATE POLICY mahfaza_legal_settings_super_admin_delete
  ON public.mahfaza_legal_payment_settings
  FOR DELETE
  USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'mahfaza.co@gmail.com');

-- 3. IDEMPOTENT SINGLETON SEED FOR LEGAL & SHOPIER SETTINGS (NO FAKE VKN / MERSİS / LTD. ŞTİ.)
INSERT INTO public.mahfaza_legal_payment_settings (
  id,
  provider_name,
  provider_email,
  provider_phone,
  provider_city,
  provider_address,
  tax_office,
  tax_number,
  shopier_links_by_package_id
)
VALUES (
  1,
  'Serkan Koçak — Mahfaza Eğitim',
  'mahfaza.co@gmail.com',
  '0553 987 9931',
  'Ankara, Türkiye',
  'Ankara, Türkiye',
  '',
  '',
  '{}'::JSONB
)
ON CONFLICT (id) DO NOTHING;

-- 4. IDEMPOTENT STARTER SEED FOR HIGH-DEMAND YÖK ATLAS PROGRAMS
INSERT INTO public.yokatlas_programs (
  id, yop_kodu, university_name, university_type, city, department_name,
  score_type, data_year, base_score, base_rank, tyt_avg_net, ayt_avg_net,
  total_avg_net, yokatlas_url, active
)
VALUES
  ('yop-104010079', '104010079', 'Galatasaray Üniversitesi', 'Devlet', 'İstanbul', 'Hukuk', 'EA', 2024, 514.60, 480, 101.50, 72.50, 174.00, 'https://yokatlas.yok.gov.tr/lisans.php?y=104010079', TRUE),
  ('yop-101110356', '101110356', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Hukuk', 'EA', 2024, 468.50, 3650, 92.50, 65.50, 158.00, 'https://yokatlas.yok.gov.tr/lisans.php?y=101110356', TRUE),
  ('yop-105610621', '105610621', 'İstanbul Üniversitesi', 'Devlet', 'İstanbul', 'Hukuk', 'EA', 2024, 462.80, 4650, 91.00, 64.50, 155.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=105610621', TRUE),
  ('yop-102210065', '102210065', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'Psikoloji', 'EA', 2024, 496.50, 1180, 98.00, 69.50, 167.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=102210065', TRUE),
  ('yop-104810212', '104810212', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Psikoloji', 'EA', 2024, 452.40, 7150, 89.00, 62.50, 151.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=104810212', TRUE),
  ('yop-104110217', '104110217', 'Gazi Üniversitesi', 'Devlet', 'Ankara', 'Sınıf Öğretmenliği', 'EA', 2024, 419.60, 26800, 80.50, 56.50, 137.00, 'https://yokatlas.yok.gov.tr/lisans.php?y=104110217', TRUE),
  ('yop-107210559', '107210559', 'Marmara Üniversitesi', 'Devlet', 'İstanbul', 'İşletme', 'EA', 2024, 412.40, 34500, 79.50, 55.00, 134.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=107210559', TRUE),
  ('yop-104810627', '104810627', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Tıp', 'SAY', 2024, 536.50, 1450, 108.50, 76.00, 184.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=104810627', TRUE),
  ('yop-101110541', '101110541', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Tıp', 'SAY', 2024, 531.60, 2280, 107.00, 75.00, 182.00, 'https://yokatlas.yok.gov.tr/lisans.php?y=101110541', TRUE),
  ('yop-108410338', '108410338', 'Orta Doğu Teknik Üniversitesi (ODTÜ)', 'Devlet', 'Ankara', 'Bilgisayar Mühendisliği', 'SAY', 2024, 541.50, 920, 110.00, 76.50, 186.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=108410338', TRUE),
  ('yop-105510106', '105510106', 'İstanbul Teknik Üniversitesi (İTÜ)', 'Devlet', 'İstanbul', 'Bilgisayar Mühendisliği', 'SAY', 2024, 534.20, 1820, 108.00, 75.50, 183.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=105510106', TRUE),
  ('yop-103410101', '103410101', 'Ege Üniversitesi', 'Devlet', 'İzmir', 'Diş Hekimliği', 'SAY', 2024, 488.60, 22400, 96.00, 66.00, 162.00, 'https://yokatlas.yok.gov.tr/lisans.php?y=103410101', TRUE),
  ('yop-102210083', '102210083', 'Boğaziçi Üniversitesi', 'Devlet', 'İstanbul', 'Tarih', 'SÖZ', 2024, 469.50, 420, 90.00, 72.50, 162.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=102210083', TRUE),
  ('yop-104810821', '104810821', 'Hacettepe Üniversitesi', 'Devlet', 'Ankara', 'Özel Eğitim Öğretmenliği', 'SÖZ', 2024, 446.20, 1620, 85.00, 69.50, 154.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=104810821', TRUE),
  ('yop-101110232', '101110232', 'Ankara Üniversitesi', 'Devlet', 'Ankara', 'Okul Öncesi Öğretmenliği', 'SÖZ', 2024, 428.40, 4850, 80.00, 66.50, 146.50, 'https://yokatlas.yok.gov.tr/lisans.php?y=101110232', TRUE)
ON CONFLICT (yop_kodu) DO NOTHING;
