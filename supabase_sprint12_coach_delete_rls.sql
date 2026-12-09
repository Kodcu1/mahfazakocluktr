-- ============================================================================
-- MAHFAZA.CO 2.0 — SPRINT 12: KOÇ PANELİ KALICI SİLME RLS POLİTİKALARI
-- ============================================================================
-- Özellikler:
--   * %100 İdempotent (birden fazla kez hatasız çalıştırılabilir)
--   * SIFIR yıkıcı tablo/kolon komutu (DROP TABLE / TRUNCATE / DROP COLUMN içermez)
--   * Koçların kendi atanmış öğrencilerine ait ödül taleplerini, mesajları,
--     XP işlem geçmişini, görevleri, veli görüşmelerini ve branş değerlendirmelerini
--     güvenli şekilde kalıcı olarak silebilmesi için eksik FOR DELETE RLS politikalarını ekler.
-- ============================================================================

-- 1. reward_claims — Koç silme yetkisi
ALTER TABLE public.reward_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reward_claims_delete_coach" ON public.reward_claims;
CREATE POLICY "reward_claims_delete_coach"
  ON public.reward_claims FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));

-- 2. messages — Koç tekil mesaj veya tüm sohbeti kalıcı silme yetkisi
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_delete_coach" ON public.messages;
CREATE POLICY "messages_delete_coach"
  ON public.messages FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));

-- 3. xp_transactions — Koç XP yönetim geçmişi silme yetkisi
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "xp_transactions_delete_coach" ON public.xp_transactions;
CREATE POLICY "xp_transactions_delete_coach"
  ON public.xp_transactions FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(user_id));

-- 4. study_tasks, meetings, branch_teacher_evaluations DELETE garantisi
ALTER TABLE public.study_tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_tasks_delete_coach" ON public.study_tasks;
CREATE POLICY "study_tasks_delete_coach"
  ON public.study_tasks FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));

ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "meetings_coach_only_delete" ON public.meetings;
CREATE POLICY "meetings_coach_only_delete"
  ON public.meetings FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));

ALTER TABLE public.branch_teacher_evaluations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "branch_eval_delete_coach" ON public.branch_teacher_evaluations;
CREATE POLICY "branch_eval_delete_coach"
  ON public.branch_teacher_evaluations FOR DELETE
  TO authenticated
  USING (public.is_coach_of_student(student_id));
