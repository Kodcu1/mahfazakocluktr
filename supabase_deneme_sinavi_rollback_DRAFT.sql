-- ============================================================================
-- MAHFAZA.CO — DENEME SINAVI & OPTİK OKUYUCU ROLLBACK DRAFT
-- WARNING: DESTRUCTIVE ROLLBACK DRAFT — DO NOT AUTO-EXECUTE IN PRODUCTION!
-- Review and take a full database snapshot before manual execution.
-- ============================================================================

-- 1. Drop RPC Functions
DROP FUNCTION IF EXISTS public.admin_update_scholarship_status(uuid, text, text);
DROP FUNCTION IF EXISTS public.admin_score_omr_sheet(uuid, uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.admin_regenerate_candidate_pin(uuid, text);
DROP FUNCTION IF EXISTS public.admin_reset_exam_attempt(uuid, text);
DROP FUNCTION IF EXISTS public.admin_pause_exam(uuid, text, text);
DROP FUNCTION IF EXISTS public.admin_publish_exam_version(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.get_private_exam_result(text, text);
DROP FUNCTION IF EXISTS public.submit_scholarship_exam_attempt(text, text, jsonb, integer);
DROP FUNCTION IF EXISTS public.save_scholarship_exam_progress(text, text, jsonb, integer);
DROP FUNCTION IF EXISTS public.start_scholarship_exam_attempt(text, text);
DROP FUNCTION IF EXISTS public.lookup_scholarship_exam_status(text, text);
DROP FUNCTION IF EXISTS public.reserve_exam_session_seat(uuid, uuid, text, text, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.get_public_exam_configuration();
DROP FUNCTION IF EXISTS public._finalize_scholarship_exam_scoring(uuid);

-- 2. Drop OMR Tables (reverse FK order)
DROP TABLE IF EXISTS public.omr_review_events;
DROP TABLE IF EXISTS public.omr_recognized_answers;
DROP TABLE IF EXISTS public.omr_scanned_sheets;
DROP TABLE IF EXISTS public.omr_scan_batches;
DROP TABLE IF EXISTS public.omr_templates;

-- 3. Drop Exam Tables (reverse FK order)
DROP TABLE IF EXISTS public.scholarship_exam_audit_logs;
DROP TABLE IF EXISTS public.scholarship_exam_results;
DROP TABLE IF EXISTS public.scholarship_exam_attempt_answers;
DROP TABLE IF EXISTS public.scholarship_exam_attempts;
DROP TABLE IF EXISTS public.scholarship_exam_registrations;
DROP TABLE IF EXISTS public.scholarship_exam_answer_keys;
DROP TABLE IF EXISTS public.scholarship_exam_question_options;
DROP TABLE IF EXISTS public.scholarship_exam_questions;
DROP TABLE IF EXISTS public.scholarship_exam_question_versions;
DROP TABLE IF EXISTS public.scholarship_exam_sessions;
DROP TABLE IF EXISTS public.scholarship_exams;

-- 4. Drop Storage Policy (objects inside exam-assets must be manually emptied first if bucket removal desired)
DROP POLICY IF EXISTS "exam_assets_super_admin_all" ON storage.objects;
