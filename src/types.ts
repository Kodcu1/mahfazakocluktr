export type UserRole = 'student' | 'coach';

export type ExamType = 'YKS' | 'LGS' | 'KPSS';

export type ExamFamily = 'LGS' | 'YKS_TYT' | 'YKS_AYT' | 'KPSS_GYGK' | 'KPSS_EGITIM';

export type AytField = 'sayisal' | 'esit_agirlik' | 'sozel' | 'dil';

export type LeaderboardVisibilityMode = 'hero_and_name' | 'alias_only' | 'anonymous' | 'hidden';

export interface ProfileVisibility {
  show_target: boolean;
  show_stats: boolean;
  show_activity_on_frekans: boolean;
  leaderboard_mode?: LeaderboardVisibilityMode;
}

export interface StudentProfile {
  id: string;
  role: UserRole;
  full_name: string;
  username: string;
  student_number?: string;
  grade_level?: string;
  bio: string;
  email: string;
  avatar_url?: string;
  cover_url?: string;
  website?: string;
  location?: string;
  joined_at?: string;
  is_private_profile?: boolean;
  allow_tagging?: boolean;
  allow_comments_default?: boolean;
  verified?: boolean;
  exam_type: ExamType;
  ayt_field?: AytField;
  target_university?: string;
  target_department?: string;
  target_score?: string;
  xp: number; // Harcanabilir (Net Kullanılabilir) XP
  earned_xp_total: number;
  blocked_xp: number;
  weekly_xp: number;
  gold: number;
  streak_days: number;
  league: string;
  rank: number;
  next_league_xp: number;
  coach_id?: string;
  coach_name: string;
  coach_title: string;
  coach_avatar?: string;
  achievements: string[];
  visibility: ProfileVisibility;
  hero_name?: string;
  hero_avatar?: Partial<CharacterAppearanceConfig> | Record<string, unknown>;
  leaderboard_visibility?: LeaderboardVisibilityMode;
  is_super_admin?: boolean;
  is_suspended?: boolean;
  phone?: string;
  specialty_branch?: string;
  institution?: string;
}

export interface CoachProfile {
  id: string;
  full_name: string;
  username?: string;
  title: string;
  email: string;
  avatar_url?: string;
  specialties: string[];
  bio: string;
  education?: string;
  working_hours?: string;
  phone?: string;
  specialty_branch?: string;
  institution?: string;
  is_super_admin?: boolean;
  is_suspended?: boolean;
}

export type StudyTaskStatus =
  | 'Bekliyor'
  | 'Atandı'
  | 'Başlandı'
  | 'Ertelendi'
  | 'Yardım istendi'
  | 'Kanıt Gönderildi'
  | 'Kanıt gönderildi'
  | 'İnceleme bekliyor'
  | 'Onaylandı'
  | 'Revizyon'
  | 'Revizyon istendi'
  | 'Tamamlandı'
  | 'İptal edildi';

export type TaskPedagogicalStage =
  | 'gunluk_rutin'
  | 'konu_ogrenme'
  | 'konu_tekrari'
  | 'cozumlu_ornek'
  | 'soru_cozumu'
  | 'aktif_hatirlama'
  | 'aralikli_tekrar'
  | 'yanlis_analizi'
  | 'brans_denemesi'
  | 'genel_deneme'
  | 'eksik_kapatma'
  | 'hiz_calismasi';

export type DeficitRootCauseType =
  | 'Bilgi eksiği'
  | 'Kavrama eksiği'
  | 'Soru tipi eksiği'
  | 'İşlem eksiği'
  | 'Hız eksiği'
  | 'Dikkat hatası'
  | 'Tekrar ihtiyacı';

export type StudentScheduleFeedback = 'Tamamlandı' | 'Ertelendi' | 'Yardım istiyorum';

export interface StudyTask {
  id: string;
  student_id?: string;
  title: string;
  description?: string;
  subject: string;
  unit?: string;
  topic?: string;
  subtopic?: string;
  learning_outcome?: string;
  pedagogical_type?: TaskPedagogicalStage;
  start_time?: string; // HH:MM
  source_reference?: string;
  repetition_date?: string; // YYYY-MM-DD
  published_to_student?: boolean;
  student_feedback?: StudentScheduleFeedback;
  student_feedback_note?: string;
  student_feedback_at?: string;
  duration_minutes: number;
  completed: boolean;
  xpAwarded?: boolean;
  xp_reward?: number;
  requires_proof?: boolean;
  start_date?: string;
  due_date: string;
  type: 'soru' | 'konu' | 'deneme' | 'tekrar';
  priority?: 'Düşük' | 'Orta' | 'Yüksek';
  difficulty?: 'Kolay' | 'Orta' | 'Zor';
  assigned_by?: string;
  status?: StudyTaskStatus;
  coach_note?: string;
  proof_image_url?: string;
  proof_note?: string;
  proof_submitted_at?: string;
  target_questions?: number;
  solved_questions?: number;
  created_at?: string;
  updated_at?: string;
}

export type FrekansNotificationType =
  | 'like'
  | 'reaction'
  | 'comment'
  | 'reply'
  | 'repost'
  | 'quote'
  | 'community'
  | 'follow'
  | 'follow_request'
  | 'follow_accept'
  | 'tag'
  | 'story'
  | 'share'
  | 'reel';

export interface FrekansNotification {
  id: string;
  type: FrekansNotificationType;
  actor_id?: string;
  actor_name: string;
  actor_username?: string;
  actor_avatar?: string;
  text: string;
  created_at: string;
  read?: boolean;
  target_post_id?: string;
  target_reel_id?: string;
  target_username?: string;
}

export interface BranchScore {
  subjectId: string;
  subjectName: string;
  questionCount: number;
  correct: number;
  wrong: number;
  empty: number;
  net: number;
  accuracyPercent: number;
}

export interface ExamResult {
  id: string;
  student_id: string;
  exam_name: string;
  date: string; // YYYY-MM-DD
  exam_family: ExamFamily;
  session_label: string;
  ayt_field?: AytField;
  publisher?: string;
  notes?: string;
  total_questions: number;
  total_correct: number;
  total_wrong: number;
  total_empty: number;
  total_net: number;
  target_net: number;
  branches: BranchScore[];
  subjects_net: {
    [key: string]: number;
  };
  created_by_role: UserRole;
  created_by_name: string;
  created_at: string;
  updated_at?: string;
  coach_note?: string;
  ranking?: number;
}

export interface SubjectProgress {
  id: string;
  name: string;
  total_topics: number;
  completed_topics: number;
  active_unit: string;
  last_topic: string;
  icon_color: string;
}

export type RewardCategory =
  | 'Tümü'
  | 'Kitap & Eğitim'
  | 'Kırtasiye'
  | 'Sosyal Etkinlik'
  | 'Serbest Zaman'
  | 'Dijital'
  | 'Özel'
  | 'Birebir Koçluk'
  | 'Kaynak ve Kitap'
  | 'Dijital İçerik'
  | 'Fiziksel Hediyeler'
  | 'Eğitim Materyalleri'
  | 'Özel Ödüller';

export type RewardClaimStatus =
  | 'Bekliyor'
  | 'Onaylandı'
  | 'Teslim bekliyor'
  | 'Tamamlandı'
  | 'Reddedildi'
  | 'İptal edildi';

export interface RewardItem {
  id: string;
  coach_id?: string;
  title: string;
  description: string;
  xp_cost: number;
  category: Exclude<RewardCategory, 'Tümü'>;
  icon?: string;
  image?: string;
  stock: number;
  per_student_limit: number;
  active: boolean;
  archived?: boolean;
  deleted_at?: string | null;
  start_date?: string;
  end_date?: string;
  terms: string;
  created_by_coach: string;
  visible_to_students: 'all' | string[];
  created_at?: string;
  updated_at?: string;
}

export interface RewardClaim {
  id: string;
  reward_id: string;
  reward_title: string;
  reward_category: Exclude<RewardCategory, 'Tümü'>;
  student_id: string;
  student_name: string;
  xp_locked: number;
  status: RewardClaimStatus;
  requested_at: string;
  updated_at: string;
  coach_note?: string;
  delivered_at?: string;
  delivered_by?: string;
}

export interface XpTransaction {
  id: string;
  user_id?: string;
  action_key: string;
  source:
    | 'odak_oturumu'
    | 'gunluk_hedef'
    | 'haftalik_program'
    | 'koc_gorevi'
    | 'calisma_kaydi'
    | 'deneme_girisi'
    | 'odul_bloke'
    | 'odul_iade'
    | 'odul_tamamlandi'
    | 'koc_xp_ekleme'
    | 'koc_xp_geri_alma'
    | 'super_admin_xp_adjust'
    | 'xp_topup'
    | 'character_shop';
  label: string;
  amount: number; // positive = earned, negative = spent/locked
  season_points?: number; // competitive season score delta (if distinct from amount)
  created_at: string;
  actor_id?: string;
  actor_name?: string;
  actor_role?: 'student' | 'coach' | 'admin' | 'system';
  event_key?: string;
  rule_id?: string;
  reason?: string;
  related_entity_type?:
    | 'task'
    | 'proof'
    | 'study_log'
    | 'exam'
    | 'reward'
    | 'manual'
    | 'reversal'
    | 'character_item'
    | 'super_admin_xp'
    | 'xp_topup';
  related_entity_id?: string;
  reversal_of_id?: string;
}

export interface StudyLog {
  id: string;
  student_id: string;
  title?: string;
  date: string; // YYYY-MM-DD
  start_time?: string; // HH:MM
  end_time?: string; // HH:MM
  subject: string;
  topic: string;
  source_name?: string;
  solved_questions: number;
  correct_count?: number;
  wrong_count?: number;
  empty_count?: number;
  duration_minutes: number;
  efficiency: 1 | 2 | 3 | 4 | 5;
  difficulty: 'Kolay' | 'Orta' | 'Zor';
  notes: string;
  proof_image_url?: string;
  proof_title?: string;
  xp_earned?: number;
  review_status: 'İnceleniyor' | 'Onaylandı' | 'Revizyon';
  coach_feedback?: string;
  created_at: string;
  updated_at?: string;
}

export interface StudyProof {
  id: string;
  student_id: string;
  title: string;
  subject: string;
  topic: string;
  date: string;
  status: 'İnceleniyor' | 'Onaylandı' | 'Revizyon';
  xp_earned: number;
  image_url: string;
  coach_note?: string;
  storage_persisted: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PomodoroSession {
  id: string;
  subject: string;
  topic: string;
  started_at: string;
  ended_at: string;
  planned_minutes: number;
  actual_minutes: number;
  completed: boolean;
  xp_earned: number;
}

export interface CoachMessage {
  id: string;
  student_id?: string;
  sender_id: string;
  sender_name: string;
  sender_role: 'student' | 'coach';
  message: string;
  created_at: string;
  created_at_iso?: string;
  read: boolean;
}

export interface LeaderboardUser {
  id: string;
  name: string;
  username?: string;
  avatar?: string;
  hero_name?: string;
  hero_avatar?: Partial<CharacterAppearanceConfig> | null;
  has_hero_avatar?: boolean;
  character_level?: number;
  privacy_mode?: LeaderboardVisibilityMode;
  season_id?: string;
  xp: number;
  weekly_xp: number;
  earned_xp_total?: number;
  season_score?: number;
  league: string;
  rank: number;
  exam: ExamType;
  ayt_field?: AytField;
  is_current_user?: boolean;
}

export type FrekansExploreCategory =
  | 'Eğitim'
  | 'YKS'
  | 'LGS'
  | 'KPSS'
  | 'Tarih'
  | 'Bilim'
  | 'Teknoloji'
  | 'Psikoloji'
  | 'Kitaplar'
  | 'Sınav hazırlığı'
  | 'Öğrenci yaşamı';

export interface FrekansUser {
  id: string;
  full_name: string;
  username: string;
  bio: string;
  avatar_url?: string;
  cover_url?: string;
  website?: string;
  location?: string;
  joined_at: string;
  exam_type: ExamType;
  verified: boolean;
  is_private: boolean;
  allow_tagging: boolean;
  allow_comments: boolean;
  followers_ids: string[];
  following_ids: string[];
  pending_request_ids: string[];
}

export interface FrekansMediaItem {
  id: string;
  url: string;
  type: 'image' | 'video';
  alt_text?: string;
  aspect_ratio?: '1:1' | '4:5' | '16:9';
}

export interface FrekansComment {
  id: string;
  target_id: string; // post_id or reel_id
  parent_id?: string;
  author_id: string;
  author_name: string;
  author_username: string;
  author_avatar?: string;
  text: string;
  created_at: string;
  created_at_iso?: string;
  edited?: boolean;
  likes_count: number;
  liked_by_me: boolean;
  hidden_by_owner?: boolean;
}

export interface FrekansPost {
  id: string;
  author_id: string;
  author_name: string;
  author_username: string;
  author_avatar?: string;
  author_verified?: boolean;
  created_at: string;
  created_at_iso?: string;
  updated_at?: string;
  text: string;
  media_url?: string;
  media_type?: 'image' | 'video';
  media_items?: FrekansMediaItem[];
  subject_tag: string;
  category?: FrekansExploreCategory;
  hashtags: string[];
  tagged_usernames?: string[];
  location?: string;
  allow_comments?: boolean;
  visibility?: 'public' | 'followers';
  archived?: boolean;
  pinned?: boolean;
  reply_permission?: FrekansReplyPermission;
  allow_quote?: boolean;
  quoted_post_id?: string;
  quoted_post?: FrekansPost;
  repost_of_id?: string;
  community_id?: string;
  community_name?: string;
  academic_share?: {
    kind: 'study' | 'exam' | 'goal' | 'league' | 'achievement';
    label: string;
    detail: string;
  };
  likes_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  comments?: FrekansComment[];
  comments_count?: number;
  shares_count?: number;
  reposts_count?: number;
  reposted_by_me?: boolean;
  reposted_from?: {
    post_id: string;
    author_name: string;
    author_username: string;
  };
  my_reaction?: string;
  reaction_counts: Record<string, number>;
  is_following_author: boolean;
}

export type FrekansReplyPermission = 'public' | 'followers' | 'mentioned';

export interface FrekansCommunity {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  icon_label?: string;
  members_count: number;
  is_member: boolean;
  is_official?: boolean;
}

export interface FrekansCustomFeed {
  id: string;
  owner_id: string;
  name: string;
  description?: string;
  subjects: string[];
  hashtags: string[];
  community_ids: string[];
  include_following_only?: boolean;
  pinned: boolean;
  created_at?: string;
}

export interface FrekansStoryViewer {
  id: string;
  name: string;
  username: string;
  avatar?: string;
  viewed_at: string;
}

export interface FrekansStory {
  id: string;
  author_id: string;
  author_name: string;
  author_username?: string;
  author_avatar?: string;
  story_type?: 'image' | 'video' | 'text';
  media_url: string;
  media_type: 'image' | 'video';
  bg_gradient?: string;
  emoji_overlay?: string;
  caption?: string;
  privacy?: 'public' | 'followers' | 'close_friends' | 'hidden_some';
  hidden_from_ids?: string[];
  viewers?: FrekansStoryViewer[];
  created_at: string;
  expires_at?: string;
  viewed: boolean;
}

export interface FrekansHighlight {
  id: string;
  owner_id: string;
  title: string;
  category: 'Eğitim' | 'Başarılar' | 'Günlük' | 'Kitaplar' | 'Özel';
  cover_url?: string;
  cover_gradient: string;
  story_ids: string[];
}

export interface FrekansReel {
  id: string;
  author_id: string;
  author_name: string;
  author_username: string;
  author_avatar?: string;
  author_verified?: boolean;
  video_url?: string;
  cover_url?: string;
  poster_gradient: string;
  caption: string;
  subject_tag: string;
  category?: FrekansExploreCategory;
  hashtags: string[];
  tagged_usernames?: string[];
  duration_label: string;
  likes_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  comments_count?: number;
  shares_count?: number;
  my_reaction?: string;
}

export interface FrekansCollection {
  id: string;
  name: string;
  is_private: boolean;
  post_ids: string[];
}

export interface FrekansReport {
  id: string;
  target_type: 'post' | 'comment' | 'story' | 'user' | 'reel';
  target_id: string;
  target_label: string;
  reporter_id: string;
  reporter_name: string;
  reason: string;
  status: 'İnceleniyor' | 'İçerik Gizlendi' | 'Reddedildi';
  created_at: string;
}

// MASTER PRO 360° Domain Models (Strict Student/Coach Role Separation — No Teacher/Parent Auth Role)

export type BranchTeacherRating = 1 | 2 | 3 | 4 | 5;

export type BranchEvaluationCriterionKey =
  | 'participation'
  | 'topic_mastery'
  | 'problem_solving'
  | 'attention_error_analysis'
  | 'homework_responsibility'
  | 'study_discipline'
  | 'exam_performance';

export interface BranchCriterionEntry {
  rating: BranchTeacherRating | null;
  comment: string;
}

export interface BranchTeacherEvaluation {
  id: string;
  student_id: string;
  branch_id: string;
  branch_name: string;
  exam_scope_label: string;
  is_custom?: boolean;
  teacher_name: string;
  teacher_title?: string;
  teacher_email?: string;
  teacher_notes?: string;
  meeting_date?: string;
  criteria: Record<BranchEvaluationCriterionKey, BranchCriterionEntry>;
  strengths: string;
  weaknesses: string;
  recommendations: string;
  next_term_goal: string;
  general_comment: string;
  evaluator_name: string;
  evaluated_at: string;
}

export type ParentMeetingMethod = 'Yüz yüze' | 'Telefon' | 'Online görüşme';

export type ParentMeetingStatus =
  | 'Planlandı'
  | 'Gerçekleştirildi'
  | 'Takip Gerekiyor'
  | 'İptal';

export interface ParentMeeting {
  id: string;
  student_id: string;
  parent_name: string;
  parent_relation: string;
  parent_phone?: string;
  parent_email?: string;
  meeting_date: string;
  meeting_time: string;
  method: ParentMeetingMethod;
  purpose: string;
  pre_note?: string;
  agenda_items: string;
  status: ParentMeetingStatus;
  discussion_summary?: string;
  parent_evaluation?: string;
  coach_evaluation?: string;
  agreed_decisions?: string;
  parent_requests?: string;
  next_steps?: string;
  next_meeting_date?: string;
  requires_followup: boolean;
  coach_name: string;
  created_at: string;
  updated_at?: string;
}

export interface CoachStudentEvaluation {
  student_id: string;
  private_note: string;
  visible_summary: string;
  strengths: string;
  improvement_areas: string;
  next_term_targets: string;
  coach_recommendations: string;
  shared_with_student: boolean;
  updated_at: string;
  updated_by: string;
}

export interface StudentSelfEvaluation {
  student_id: string;
  study_satisfaction: 1 | 2 | 3 | 4 | 5 | null;
  strong_feelings: string;
  struggle_areas: string;
  weekly_goal: string;
  reflection_note: string;
  updated_at: string;
}

export interface DailyQuestion {
  id: string;
  coach_id: string;
  coach_name: string;
  title: string;
  question_text: string;
  image_url?: string;
  exam_type: ExamType;
  subject: string;
  topic: string;
  difficulty: 'Kolay' | 'Orta' | 'Zor';
  question_type: 'Çoktan Seçmeli' | 'Yorum';
  options: string[];
  correct_answer: string;
  solution_explanation: string;
  time_limit_minutes: number;
  xp_reward: number;
  start_time: string;
  end_time: string;
  active: boolean;
  created_at: string;
}

export interface DailyQuestionSubmission {
  id: string;
  question_id: string;
  student_id: string;
  student_name: string;
  selected_answer: string;
  is_correct: boolean;
  time_spent_seconds: number;
  xp_earned: number;
  submitted_at: string;
}

export interface XpManagementLog {
  id: string;
  student_id: string;
  student_name: string;
  coach_id: string;
  coach_name: string;
  actor_role?: 'student' | 'coach' | 'admin' | 'system';
  type: 'grant' | 'revoke' | 'reversal';
  amount: number;
  reason: string;
  rule_id?: string;
  event_key?: string;
  related_entity_type?: XpTransaction['related_entity_type'];
  related_entity_id?: string;
  reversal_of_id?: string;
  created_at: string;
}

// ============================================================================
// SPRINT 04-05: COMMERCIAL, FEATURE GATING & SUPER ADMIN MODELS
// ============================================================================

export type PlanKey =
  | 'coaching_one_on_one'
  | 'coaching_box'
  | 'student_free'
  | 'student_plus'
  | 'student_pro'
  | 'student_elite'
  | 'coach_free'
  | 'coach_starter'
  | 'coach_pro'
  | 'coach_enterprise'
  | string;

export type PlanCategory = 'coaching_box' | 'digital_student' | 'coach';

export type BillingTermMonths = 1 | 3 | 6 | 12;

export type PaidBillingPeriod = '3m' | '6m' | '9m' | '12m' | 'monthly' | 'yearly';

export type BillingPeriod = 'free' | PaidBillingPeriod;

export type FeatureKey =
  | 'student.advanced_analytics'
  | 'student.pdf_reports'
  | 'student.unlimited_tasks'
  | 'student.advanced_mock_analysis'
  | 'student.extended_evidence_storage'
  | 'student.advanced_curriculum_tracking'
  | 'student.ai_companion_chat'
  | 'student.pomodoro_advanced_stats'
  | 'student.character_studio'
  | 'student.advanced_cosmetics'
  | 'coach.student_capacity'
  | 'coach.advanced_reports'
  | 'coach.bulk_student_management'
  | 'coach.meeting_evaluations'
  | 'coach.advanced_analytics'
  | 'coach.bulk_pdf_export'
  | 'coach.ai_planner'
  | 'coach.xp_topup_management';

export interface SubscriptionPlan {
  id?: string;
  plan_key: PlanKey;
  role_target: UserRole;
  plan_category?: PlanCategory;
  name: string;
  tagline: string;
  badge_label?: string | null;
  features?: string[];
  monthly_price: number | null;
  yearly_price: number | null;
  price_1m?: number | null;
  price_3m?: number | null;
  price_6m?: number | null;
  price_9m?: number | null;
  price_12m?: number | null;
  discount_3m_pct?: number | null;
  discount_6m_pct?: number | null;
  discount_12m_pct?: number | null;
  currency: string;
  max_students: number | null;
  task_limit: number | null;
  exam_limit: number | null;
  proof_storage_mb: number | null;
  active: boolean;
  sort_order: number;
}

export interface SubscriptionEntitlement {
  id?: string;
  plan_key: PlanKey;
  feature_key: FeatureKey;
  enabled: boolean;
  limit_value: number | null;
}

export interface UserFeatureOverride {
  id: string;
  user_id: string;
  feature_key: FeatureKey;
  enabled: boolean;
  limit_value?: number | null;
  expires_at: string | null;
  reason: string;
  granted_by?: string | null;
  created_at: string;
}

export interface UserSubscription {
  id?: string;
  user_id: string;
  plan_key: PlanKey;
  billing_period: BillingPeriod;
  duration_months?: number | null;
  status: 'active' | 'expired' | 'cancelled';
  started_at: string;
  expires_at: string | null;
  assigned_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface LinkedCoachCoverage {
  hasPaidCoach: boolean;
  coachId?: string | null;
  coachPlanKey?: PlanKey | null;
  coachPlanName?: string | null;
  expiresAt?: string | null;
}

export type PaymentRequestStatus =
  | 'awaiting_payment'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'refunded';

export interface PaymentRequest {
  id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  role_target: UserRole;
  plan_key: PlanKey;
  plan_name_snapshot: string;
  billing_period: PaidBillingPeriod;
  duration_months?: number | null;
  amount: number;
  currency: string;
  reference_code: string;
  status: PaymentRequestStatus;
  receipt_path?: string | null;
  receipt_mime?: string | null;
  receipt_size_bytes?: number | null;
  user_note?: string | null;
  admin_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface PaymentSettings {
  id: number;
  bank_name: string;
  account_holder: string;
  iban: string;
  payment_instruction: string;
  support_email: string;
  support_phone: string;
  updated_at?: string;
}

export interface AdminNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  related_user_id?: string | null;
  related_request_id?: string | null;
  read: boolean;
  created_at: string;
}

export type SystemAnnouncementAudience = 'all' | 'students' | 'coaches' | 'single';
export type SystemAnnouncementPriority = 'info' | 'important' | 'billing';

export interface SystemAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: SystemAnnouncementAudience;
  target_user_id?: string | null;
  priority: SystemAnnouncementPriority;
  sent_by?: string | null;
  sent_by_name: string;
  created_at: string;
}

export interface SubscriptionAuditLog {
  id: string;
  actor_id?: string | null;
  actor_email: string;
  action: string;
  target_user_id?: string | null;
  target_entity: string;
  target_id: string;
  reason?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface AdminManagedProfile {
  id: string;
  role: UserRole;
  coach_id?: string | null;
  full_name: string;
  username?: string;
  email: string;
  exam_type?: ExamType;
  ayt_field?: AytField;
  grade_level?: string;
  xp: number;
  earned_xp_total: number;
  weekly_xp: number;
  gold: number;
  league?: string;
  phone?: string;
  specialty_branch?: string;
  institution?: string;
  is_super_admin: boolean;
  is_suspended: boolean;
  created_at?: string;
}

// ============================================================================
// MASTER PRO 5.0: LEAGUE, SEASON & XP ECONOMY CONFIGURATION MODELS
// ============================================================================

export type LeagueIconKey =
  | 'shield'
  | 'award'
  | 'crown'
  | 'gem'
  | 'flame'
  | 'trophy'
  | 'sparkles';

export interface LeagueStageConfig {
  id: string;
  name: string;
  worldTitle: string;
  description: string;
  iconName: LeagueIconKey;
  accentColor: string;
  sortOrder: number;
  minXp: number;
  maxXp: number | null;
  minParticipationScore?: number;
  promotionRule: string;
  demotionRule: string;
  rewardLabel: string;
  active: boolean;
}

export interface SeasonConfig {
  id: string;
  seasonNumber?: number;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: 'active' | 'upcoming' | 'archived';
  rankingScope: 'weekly_xp' | 'earned_xp_total';
  promotionTopCount?: number;
  demotionBottomCount?: number;
  description: string;
}

export interface SeasonArchiveSnapshot {
  seasonId: string;
  seasonName: string;
  archivedAt: string;
  startDate: string;
  endDate: string;
  topStudents: Array<{
    studentId: string;
    fullName: string;
    examSummary: string;
    leagueName: string;
    seasonScore: number;
    earnedXpTotal: number;
    rank: number;
  }>;
  totalParticipants: number;
}

export interface LeagueSeasonConfig {
  leagues: LeagueStageConfig[];
  seasons: SeasonConfig[];
  activeSeasonId: string;
  seasonArchive?: SeasonArchiveSnapshot[];
  updatedAt?: string;
  updatedBy?: string;
}

export type RealXpEventKey =
  | 'study_log_create'
  | 'study_log_approval'
  | 'proof_approval'
  | 'task_completion'
  | 'exam_entry'
  | 'exam_analysis_verified'
  | 'daily_question_correct'
  | 'pomodoro_complete'
  | 'streak_milestone'
  | 'weekly_target_bonus'
  | 'coach_evaluation_action'
  | 'coach_portfolio_achievement';

export interface XpRuleConfig {
  id: string;
  eventKey: RealXpEventKey;
  title: string;
  description: string;
  role: 'student' | 'coach';
  xpAmount: number;
  seasonPoints?: number;
  dailyLimit: number | null;
  weeklyLimit: number | null;
  monthlyLimit: number | null;
  repeatable: boolean;
  requiresProofOrApproval: boolean;
  startDate?: string;
  endDate?: string;
  active: boolean;
}

export interface CoachXpLimitConfig {
  maxGrantPerAction: number;
  dailyGrantCap: number;
  allowCoachRevoke: boolean;
}

export interface XpEconomyConfig {
  rules: XpRuleConfig[];
  coachLimits: CoachXpLimitConfig;
  updatedAt?: string;
  updatedBy?: string;
}

export type AppNotificationCategory =
  | 'message'
  | 'task'
  | 'program'
  | 'approval'
  | 'revision'
  | 'help'
  | 'reward'
  | 'xp_topup'
  | 'announcement'
  | 'admin';

export interface AppNotificationItem {
  id: string;
  category: AppNotificationCategory;
  title: string;
  body: string;
  created_at: string;
  priority?: 'info' | 'important' | 'billing';
  alreadyRead?: boolean;
  studentId?: string;
  targetTab?: string;
  targetCoachSection?: string;
  targetCoachXpSubTab?: 'history' | 'grant' | 'revoke' | 'topup_requests';
  targetReviewTab?: 'all_logs' | 'pending_proofs' | 'approved' | 'revision' | 'help_requests';
  targetStudentStudySubTab?: string;
  targetRewardViewMode?: 'catalog' | 'my-claims';
  targetCoachRewardsSubTab?: 'catalog' | 'claims';
  targetAdminModule?: string;
  rawAdminNotificationId?: string;
}

export type BadgeMetricKey =
  | 'approved_total'
  | 'streak_days'
  | 'pomodoro_count'
  | 'completed_tasks'
  | 'exam_count'
  | 'earned_xp_total'
  | 'solved_questions'
  | 'total_study_minutes';

export type BadgeRarity = 'yaygin' | 'nadir' | 'epik' | 'efsanevi' | 'mitik' | 'sezon_ozel';

export interface AcademicQuestBadge {
  id: string;
  title: string;
  description: string;
  category: 'disiplin' | 'odak' | 'deneme' | 'kanit' | 'lig';
  status: 'locked' | 'in_progress' | 'earned';
  progressCurrent: number;
  progressTarget: number;
  xpReward: number;
  rarity?: BadgeRarity;
  metricKey?: BadgeMetricKey;
  active?: boolean;
}

export interface CosmeticFrameConfig {
  id: string;
  label: string;
  ringClass: string;
  requiredLevel: number;
  requiredStreak?: number;
  description: string;
}

export interface CosmeticTitleConfig {
  id: string;
  label: string;
  requiredLevel: number;
  requiredApprovedLogs?: number;
  description: string;
}

export interface StudentPersonalGoal {
  id: string;
  title: string;
  targetLabel: string;
  category: 'gunluk' | 'haftalik' | 'deneme';
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

export interface CoachAcademicAnalysisReport {
  situationSummary: string;
  kuzgunInsight: string;
  top3GrowthAreas: Array<{
    area: string;
    rootCause: DeficitRootCauseType | string;
    actionHint: string;
  }>;
  assumptionsAndUncertainty: string;
  riskLevel: 'düşük' | 'orta' | 'yüksek';
  generatedByAi: boolean;
  generatedAt: string;
}

// ============================================================================
// MAHAFAZA 7.0 — CENTRAL ACADEMY GAME WORLD CONFIGURATION
// ============================================================================

export type AnimationIntensity = 'off' | 'reduced' | 'standard' | 'cinematic';

export type WorldRegionVisualKey =
  | 'academy'
  | 'forest'
  | 'fortress'
  | 'stage'
  | 'atlas'
  | 'lab'
  | 'arena'
  | 'temple'
  | 'tower';

export interface WorldRegionConfig {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  visualKey: WorldRegionVisualKey;
  accentColor: string;
  subjectKeywords: string[];
  allowedExams: ExamType[];
  minLogs: number;
  minSolvedQuestions: number;
  minMasteryPercent: number;
  order: number;
  active: boolean;
}

export type GlobalQuestKind =
  | 'daily'
  | 'weekly'
  | 'mastery'
  | 'boss'
  | 'seasonal'
  | 'group'
  | 'challenge';

export interface GlobalQuestTemplate {
  id: string;
  title: string;
  description: string;
  kind: GlobalQuestKind;
  examTypes: ExamType[];
  subject: string;
  targetQuestions: number;
  durationMinutes: number;
  xpReward: number;
  seasonPointsReward: number;
  requiresProof: boolean;
  completionCriteria: string;
  active: boolean;
  startDate?: string;
  endDate?: string;
}

export interface GameWorldBadgeRule {
  id: string;
  title: string;
  description: string;
  category: AcademicQuestBadge['category'];
  metricKey: BadgeMetricKey;
  progressTarget: number;
  xpReward: number;
  rarity: BadgeRarity;
  active: boolean;
}

export type FocusCompanionKind = 'crystal' | 'tree' | 'fire' | 'energy';

export interface PomodoroArenaConfig {
  presetMinutes: number[];
  shortBreakMinutes: number;
  longBreakMinutes: number;
  minValidMinutes: number;
  dailySessionLimit: number;
  xpReward: number;
  seasonPointsReward: number;
  defaultCompanion: FocusCompanionKind;
  allowCustomMinutes: boolean;
}

export interface AcademicAiPolicyConfig {
  maxDailyMinutes: number;
  maxDailyQuestions: number;
  minRestDaysPerWeek: number;
  enforcePrerequisites: boolean;
  spacedRepetitionDays: number[];
  defaultDistributionMode: 'dengeli' | 'zayif_agirlikli' | 'branş_odakli';
  maxDifficulty: 'Kolay' | 'Orta' | 'Zor';
  activeStrategy: string;
  coachReviewRequiredBeforePublish: boolean;
}

export interface RankingRulesConfig {
  enabledGroups: string[];
  minCohortSizeForFairSplit: number;
  fallbackGroupLabel: string;
  allowStudentPrivacyOptOut: boolean;
  showPromotionDemotionZones: boolean;
  requireVerifiedXpOnly: boolean;
}

export interface GameWorldNotificationConfig {
  onTaskAssigned: boolean;
  onBossQuestPublished: boolean;
  onSeasonStart: boolean;
  onLeaguePromotion: boolean;
  onBadgeEarned: boolean;
  onLevelUp: boolean;
  onCoachProgramPublished: boolean;
  onProofApproved: boolean;
  onRevisionRequested: boolean;
  onMessageReceived: boolean;
  onRewardApproved: boolean;
  onWorldAnnouncement: boolean;
}

export interface ThemeAndMotionConfig {
  studentAccentColor: string;
  coachAccentColor: string;
  animationIntensity: AnimationIntensity;
  studentDefaultHomeMode: 'game_world' | 'compact_classic';
  featuredEventTitle: string;
  featuredEventSubtitle: string;
  worldAnnouncementBanner: string;
}

// ============================================================================
// MAHAFAZA FANTASTİK AKADEMİ — KARAKTER, KOSTÜM MAĞAZASI VE XP PAKETLERİ
// ============================================================================

export type CharacterGenderAppearance = 'kiz' | 'erkek';

export type CharacterFaceShape = 'oval' | 'keskin' | 'zarif' | 'bilge';

export type CharacterAnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'victory'
  | 'celebration'
  | 'equip'
  | 'level_up'
  | 'chest_reward'
  | 'greeting'
  | 'study_prepare'
  | 'study_write'
  | 'study_read'
  | 'study_think'
  | 'study_break_stretch'
  | 'study_break_drink';

export type CharacterCameraPreset = 'front' | 'three-quarter' | 'side' | 'back';

export type CharacterSlotType =
  | 'face'
  | 'hair'
  | 'outfit'
  | 'cape'
  | 'armor'
  | 'weapon'
  | 'shield'
  | 'accessory'
  | 'shoes'
  | 'frame'
  | 'title'
  | 'companion';

export type CharacterMilestoneMetric = 'level' | 'solved_questions' | 'completed_exams';

export interface CharacterAppearanceConfig {
  heroName?: string;
  genderAppearance: CharacterGenderAppearance;
  faceShape?: CharacterFaceShape;
  skinTone: string;
  eyeColor: string;
  hairColor: string;
  faceId: string;
  hairId: string;
  outfitId: string;
  capeId: string;
  armorId: string;
  weaponId?: string;
  shieldId?: string;
  equippedWeaponId?: string;
  equippedShieldId?: string;
  accessoryId: string;
  shoesId: string;
  frameId: string;
  titleId: string;
  companionId: string;
}

export type CosmeticMaterialFinish = 'matte' | 'satin' | 'metallic' | 'crystal' | 'runic' | 'celestial';

export interface CharacterCatalogItem {
  id: string;
  slot: CharacterSlotType;
  genderTarget: 'all' | CharacterGenderAppearance;
  name: string;
  description: string;
  priceXp: number;
  rarity: BadgeRarity;
  unlockType: 'free' | 'purchase' | 'milestone';
  minLevel?: number;
  milestoneMetric?: CharacterMilestoneMetric;
  milestoneTarget?: number;
  active: boolean;
  archived?: boolean;
  accentColor: string;
  secondaryColor?: string;
  visualVariant: string;
  materialFinish?: CosmeticMaterialFinish;
  modelAssetKey?: string;
  previewImageUrl?: string;
  seasonId?: string;
  seasonLabel?: string;
  releaseAt?: string;
  saleStartAt?: string;
  saleEndAt?: string;
  sortOrder?: number;
}

export type CharacterEvolutionRankId = 'cirak' | 'kasif' | 'muhafiz' | 'usta' | 'efsane';

export interface CharacterEvolutionTier {
  id: CharacterEvolutionRankId;
  title: string;
  minEarnedXp: number;
  minUnlockedItems: number;
  badgeColor: string;
  description: string;
}

export interface XpPackageOffer {
  id: string;
  name: string;
  xpAmount: number;
  bonusPercent: number;
  bonusXp: number;
  priceTry: number;
  badgeLabel?: string;
  active: boolean;
  sortOrder: number;
}

export interface XpTopUpSettings {
  enabled: boolean;
  ibanNote: string;
  packages: XpPackageOffer[];
}

export type XpTopUpOrderStatus =
  | 'submitted'
  | 'under_review'
  | 'bank_verified'
  | 'xp_loaded'
  | 'rejected'
  | 'cancelled';

export interface XpTopUpOrder {
  id: string;
  student_id: string;
  student_name?: string;
  assigned_coach_id?: string | null;
  assigned_coach_name?: string | null;
  package_id: string;
  package_name_snapshot: string;
  base_xp_snapshot: number;
  bonus_xp_snapshot: number;
  total_xp_snapshot: number;
  amount_try_snapshot: number;
  currency: string;
  reference_code: string;
  transfer_reference: string;
  student_note: string;
  receipt_path?: string | null;
  receipt_mime?: string | null;
  receipt_size_bytes?: number | null;
  receipt_preview_data_url?: string | null;
  status: XpTopUpOrderStatus;
  idempotency_key: string;
  bank_verified_checked: boolean;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  reviewer_role?: 'coach' | 'admin' | null;
  review_note: string;
  rejection_reason: string;
  xp_transaction_id?: string | null;
  created_at: string;
  updated_at?: string;
  xp_loaded_at?: string | null;
  is_demo_sandbox?: boolean;
}

export interface UserNotificationRecord {
  id: string;
  recipient_id: string;
  actor_id?: string | null;
  type: string;
  title: string;
  body: string;
  entity_type: string;
  entity_id: string;
  metadata?: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export interface GameWorldConfigSnapshot {
  version: number;
  general: {
    worldName: string;
    seasonTagline: string;
    goldEnabled: boolean;
    goldNote: string;
    coachMaxActiveBossQuests: number;
  };
  regions: WorldRegionConfig[];
  globalQuests: GlobalQuestTemplate[];
  badges: GameWorldBadgeRule[];
  pomodoro: PomodoroArenaConfig;
  aiPolicies: AcademicAiPolicyConfig;
  rankingRules: RankingRulesConfig;
  notifications: GameWorldNotificationConfig;
  themeAndMotion: ThemeAndMotionConfig;
  characterCatalog?: CharacterCatalogItem[];
  deletedEquipmentIds?: string[];
  manualEquipmentGrants?: Record<string, string[]>;
  xpTopUp?: XpTopUpSettings;
  updatedAt?: string;
  updatedBy?: string;
}

export interface GameWorldConfig extends GameWorldConfigSnapshot {
  previousSnapshot?: GameWorldConfigSnapshot | null;
}

// ============================================================================
// MAHAFAZA MASTER PRO MAX 2027 — DYNAMIC COMMERCIAL ENGINE & TUTORING CREDITS
// ============================================================================

export type CommercialBasePlanId =
  | 'mock_club_only'
  | 'coaching_base'
  | 'coaching_mock_bundle';

export type CommercialAddonId =
  | 'mock_club_addon'
  | 'tutoring_4x50'
  | 'tutoring_8x50';

export type CommercialBillingTerm = 'monthly' | '3m' | '6m' | '12m' | 'exam_until';

export interface CommercialPlanCatalogEntry {
  id: CommercialBasePlanId;
  mappedPlanKey: PlanKey;
  name: string;
  tagline: string;
  monthlyPriceTry: number;
  includesMockClub: boolean;
  includesCoaching: boolean;
  badgeLabel?: string;
  features: string[];
  active: boolean;
  visible: boolean;
  sortOrder: number;
}

export interface CommercialAddonCatalogEntry {
  id: CommercialAddonId;
  name: string;
  description: string;
  monthlyPriceTry: number;
  tutoringLessonsPerMonth: number;
  lessonDurationMinutes: number;
  badgeLabel?: string;
  active: boolean;
  visible: boolean;
  sortOrder: number;
}

export interface CommercialPeriodDiscountRule {
  term: CommercialBillingTerm;
  label: string;
  months: number | null;
  discountPercent: number;
  badgeLabel?: string;
  active: boolean;
}

export interface CommercialServiceCatalog {
  version: number;
  currency: 'TRY';
  basePlans: CommercialPlanCatalogEntry[];
  addons: CommercialAddonCatalogEntry[];
  periodRules: CommercialPeriodDiscountRule[];
  examTargetDates: Record<ExamType, string>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CommercialQuoteResult {
  basePlanId: CommercialBasePlanId;
  basePlanName: string;
  mappedPlanKey: PlanKey;
  appliedAddonIds: CommercialAddonId[];
  appliedAddonNames: string[];
  ignoredDuplicateAddonIds: CommercialAddonId[];
  billingTerm: CommercialBillingTerm;
  billingTermLabel: string;
  examType?: ExamType;
  targetExamDate?: string;
  monthsCount: number;
  baseMonthlyPriceTry: number;
  addonsMonthlyPriceTry: number;
  monthlyTotalTry: number;
  grossTotalTry: number;
  discountPercent: number;
  discountAmountTry: number;
  finalTotalTry: number;
  tutoringLessonsPerMonth: number;
  totalTutoringCredits: number;
  lessonDurationMinutes: number;
  summaryLabel: string;
  pricingSnapshotJson: string;
}

export interface TutoringCreditWallet {
  student_id: string;
  student_name?: string;
  total_credits: number;
  used_credits: number;
  remaining_credits: number;
  monthly_allowance: number;
  lesson_duration_minutes: number;
  active_bundle_label?: string;
  updated_at?: string;
}

export interface TutoringSessionLog {
  id: string;
  student_id: string;
  student_name?: string;
  coach_id?: string | null;
  coach_name: string;
  subject: string;
  topic?: string;
  session_date: string;
  duration_minutes: number;
  credits_deducted: number;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export type CoachingBoxField = 'SAY' | 'EA' | 'SOZ' | 'KPSS';

export type CoachingBoxShipmentStatus = 'preparing' | 'shipped' | 'delivered';

export interface CoachingBoxOrderRecord {
  id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  plan_key: PlanKey;
  box_field: CoachingBoxField;
  shipping_address: string;
  shipment_status: CoachingBoxShipmentStatus;
  tracking_note?: string;
  shipment_month: string;
  updated_at: string;
  updated_by?: string;
}

export interface LandingPreselectedPlan {
  planKey: PlanKey;
  roleTarget: UserRole;
  termMonths: BillingTermMonths;
  boxField?: CoachingBoxField;
  shippingAddress?: string;
}

// ============================================================================
// FIRST-VISIT WELCOME WHEEL & SERVER-VALIDATED COUPON ENGINE
// ============================================================================

export type WelcomeWheelMode = 'deterministic' | 'weighted';
export type WelcomeWheelStatus = 'draft' | 'published' | 'paused';
export type WelcomeCouponDiscountType = 'percent' | 'fixed_try';
export type WelcomeCouponStatus = 'active' | 'redeemed' | 'expired' | 'revoked';

export interface WelcomeWheelSegment {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  discountType: WelcomeCouponDiscountType;
  discountValue: number;
  minOrderTry: number;
  maxDiscountCapTry: number;
  eligiblePlans: string[];
  excludedPlans: string[];
  validityHours: number;
  totalIssuanceLimit: number;
  weight: number;
  color: string;
  textColor: string;
  isDeterministicDefault?: boolean;
  active: boolean;
  sortOrder: number;
}

export interface WelcomeWheelCampaign {
  id: string;
  enabled: boolean;
  status: WelcomeWheelStatus;
  mode: WelcomeWheelMode;
  legalClearanceConfirmed: boolean;
  title: string;
  subtitle: string;
  disclosureText: string;
  displayDelaySeconds: number;
  startsAt: string;
  endsAt: string;
  defaultValidityHours: number;
  defaultMaxDiscountCapTry: number;
  segments: WelcomeWheelSegment[];
  version: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface WelcomeCouponRecord {
  code: string;
  campaignId: string;
  segmentId: string;
  segmentLabel: string;
  description: string;
  discountType: WelcomeCouponDiscountType;
  discountValue: number;
  minOrderTry: number;
  maxDiscountCapTry: number;
  eligiblePlans: string[];
  excludedPlans: string[];
  status: WelcomeCouponStatus;
  issuedAt: string;
  expiresAt: string;
  visitorHash?: string;
  redeemedByUserId?: string | null;
  redeemedByEmail?: string | null;
  redeemedAt?: string | null;
  redeemedPlanId?: string | null;
  redeemedOrderId?: string | null;
  redeemedDiscountTry?: number | null;
}

export interface WelcomeCouponValidationResult {
  valid: boolean;
  code: string;
  label?: string;
  discountType?: WelcomeCouponDiscountType;
  discountValue?: number;
  discountTry: number;
  finalTotalTry: number;
  expiresAt?: string;
  minOrderTry?: number;
  maxDiscountCapTry?: number;
  error?: string;
}

export interface WelcomeWheelFunnelStats {
  impressions: number;
  spins: number;
  couponsIssued: number;
  registrationConversions: number;
  updatedAt?: string;
}






