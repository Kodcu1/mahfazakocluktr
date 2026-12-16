import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { LeagueCrestSvg } from './components/common/LeagueCrests';
import { LandingPage } from './components/LandingPage';
import { DenemeSinaviHub } from './components/DenemeSinaviHub';
import {
  DenemePortalTab,
  isDenemeSinaviRoutePath,
  resolveInitialDenemePortalTab,
} from './config/denemeSinaviConfig';
import { AuthModal } from './components/AuthModal';
import { WizardExamTrackPrefill } from './config/netCalculatorConfig';
import { KuzgunArenaView } from './components/game/KuzgunArenaView';
import { fetchPendingDuelInviteCountWithFallback } from './services/kuzgunArenaClientService';
import {
  Sidebar,
  ActiveTab,
  FANTASY_NAV_ITEMS,
  STUDENT_NAV_ITEMS,
  COACH_NAV_GROUPS,
  CoachNavItemConfig,
  isCoachNavItemActive,
  renderCoachNavIcon,
  renderFantasyNavIcon,
  renderStudentNavIcon,
} from './components/Sidebar';
import { TopNavbar } from './components/TopNavbar';
import { GenelBakisView } from './components/views/GenelBakisView';
import { StudentStudyFocusHub, StudyFocusSubTab } from './components/views/StudentStudyFocusHub';
import { OdakOdasiView } from './components/views/OdakOdasiView';
import {
  StudentExamsDevelopmentHub,
  ExamsDevelopmentSubTab,
} from './components/views/StudentExamsDevelopmentHub';
import {
  FrekansCoachHub,
  FrekansCoachSubTab,
} from './components/views/FrekansCoachHub';
import {
  AccountBillingHub,
  AccountBillingSubTab,
} from './components/views/AccountBillingHub';
import { LiglerSiralamaView } from './components/views/LiglerSiralamaView';
import { KocMesajlasmaView } from './components/views/KocMesajlasmaView';
import { FrekansCoView } from './components/views/FrekansCoView';
import { KingdomMapScene } from './components/game/KingdomMapScene';
import { FantasyAcademyHubView } from './components/game/FantasyAcademyHubView';
import { CharacterWorkshopView } from './components/game/CharacterWorkshopView';
import { HeroCompanionChatModal } from './components/game/HeroCompanionChatModal';
import {
  StudentInventoryView,
  StudentMilestoneChestsView,
  StudentBadgesAndAchievementsView,
  StudentTransactionHistoryView,
  StudentQuestsAndAdventuresView,
} from './components/game/StudentInventoryAndChestsViews';
import {
  UnifiedAcademyStoreView,
  StudentXpWalletView,
} from './components/game/UnifiedAcademyStoreAndWalletViews';
import {
  AdminModuleTab,
  SUPER_ADMIN_MODULES,
  SuperAdminCenterView,
} from './components/admin/SuperAdminCenterView';
import { UpgradeModal } from './components/UpgradeModal';
import { CoachDashboardView, CoachSectionTab } from './components/coach/CoachDashboardView';
import { ReviewDeskTab } from './components/coach/CoachStudyReviewSection';
import { CoachAiStudioDrawer } from './components/coach/CoachAiStudioDrawer';
import { CoachReportsSubView } from './components/coach/CoachReportsCalendarSection';
import { StudentAiGuideWidget } from './components/student/StudentAiGuideWidget';
import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import { supabase, DEFAULT_STUDENT_PROFILE } from './lib/supabase';
import {
  AppNotificationItem,
  BranchTeacherEvaluation,
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  CoachMessage,
  CoachProfile,
  CoachStudentEvaluation,
  DailyQuestion,
  DailyQuestionSubmission,
  ExamResult,
  FeatureKey,
  FrekansNotification,
  LandingPreselectedPlan,
  ParentMeeting,
  PomodoroSession,
  RealXpEventKey,
  RewardClaim,
  RewardClaimStatus,
  RewardItem,
  StudentPersonalGoal,
  StudentProfile,
  StudentScheduleFeedback,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
  StudyTaskStatus,
  UserNotificationRecord,
  UserRole,
  XpManagementLog,
  XpPackageOffer,
  XpTopUpOrder,
  XpTransaction,
} from './types';
import { calculateBranchStats } from './config/exams';
import { DEFAULT_COMMERCIAL_SERVICE_CATALOG } from './config/commercialCatalog';
import { WelcomeWheelModal } from './components/WelcomeWheelModal';
import {
  DEFAULT_GAME_WORLD_CONFIG,
  DEFAULT_LEAGUE_SEASON_CONFIG,
  DEFAULT_XP_ECONOMY_CONFIG,
  checkXpRuleEligibility,
  computeAcademicLevel,
  evaluateWorldRegionsProgress,
  getXpRuleByEventKey,
  normalizeGameWorldConfig,
  normalizeLeagueSeasonConfig,
  normalizeXpEconomyConfig,
  resolveLeagueForXp,
} from './config/leagueAndXpConfig';
import {
  createDefaultCharacterAppearance,
  extractOwnedCharacterItemIds,
  mergeCharacterCatalog,
  normalizeCharacterAppearance,
  resolveHeroDisplayName,
} from './config/fantasyAcademyCatalog';
import { isCatalogItemCurrentlyAvailable } from './config/xpEconomyPricing';
import { evaluatePomodoroSessionIntegrity } from './config/pomodoroSecurity';
import { sendHeroCompanionChat } from './services/aiAssistantService';
import {
  checkSupabaseCapabilities,
  getPendingStorageCleanups,
  retryPendingStorageCleanups,
  SupabaseCapabilityReport,
  syncHeroProfileToSupabase,
} from './services/supabaseCapabilities';
import {
  checkFeatureAccess,
  consumeAiDailyQuota,
  DEFAULT_ENTITLEMENTS,
  DEFAULT_SUBSCRIPTION_PLANS,
  FeatureAccessResult,
  getAiDailyLimitForPlan,
  getAiDailyQuotaStatus,
  resolveEffectivePlan,
} from './services/featureGate';
import {
  CommercialStateSnapshot,
  DEFAULT_PAYMENT_SETTINGS,
  isVerifiedSuperAdminSession,
  loadCommercialState,
  markAdminNotificationRead,
  SUPER_ADMIN_EMAIL,
} from './services/commercialService';
import { evaluateStudyStreakRewards } from './services/semesterMilestones';
import {
  bulkClearStudyAttachmentsSafely,
  bulkDeleteStudyRecordsAndAttachmentsSafely,
  computeTotalUnreadMessages,
  createXpReversalEntry,
  deduplicateAndSortMessages,
  deleteAllMessagesForStudentSafely,
  deleteBranchEvaluationSafely,
  deleteDailyQuestionFromSupabase,
  deleteExamResultSafely,
  deleteMessageSafely,
  deleteOrArchiveRewardSafely,
  deleteParentMeetingSafely,
  deleteRewardClaimSafely,
  deleteStudyLogSafely,
  deleteStudyProofSafely,
  deleteStudyTaskSafely,
  deleteXpTransactionSafely,
  emitAdminRewardClaimNotification,
  ensureUuid,
  isIncomingUnreadMessage,
  isUuid,
  loadAuthenticatedWorkspaceData,
  loadCoachMessageThreads,
  loadCoachPortfolioBundle,
  loadMessagesForStudent,
  loadMoreStudentStudyLogs,
  loadRewardClaimsForStudent,
  loadRewardsFromSupabase,
  loadStudentActivityBundle,
  loadStudentProfilesByIds,
  loadStudentStudyLogsAndProofs,
  loadUserNotificationReads,
  markAllNotificationsReadInDb,
  markMessagesReadInSupabase,
  markNotificationReadInDb,
  persistBranchEvaluation,
  persistDailyQuestion,
  persistDailyQuestionAnswer,
  persistExamResultWithBranches,
  persistMeeting,
  persistMessage,
  persistProfileUpdate,
  persistProfileXpBalances,
  persistRewardClaim,
  persistRewardItem,
  persistStudyLog,
  persistStudyProof,
  persistStudyTask,
  persistXpTransaction,
  pickMostRecentMessageStudentId,
  processRewardClaimAtomic,
  requestRewardClaimAtomic,
  restoreArchivedRewardSafely,
  updateRewardStockSafely,
  BulkCleanupCandidateItem,
  BulkCleanupExecutionResult,
  PersistResult,
  RewardSafeMutationResult,
  SafeDeleteResult,
} from './services/supabasePersistence';
import {
  clearDemoWorkspace,
  loadDemoWorkspace,
  saveDemoWorkspace,
} from './services/demoPersistence';
import {
  approveXpTopUpOrderManual,
  awardVerifiedAcademicXpAtomic,
  cancelXpTopUpOrder,
  coachAdjustStudentXpAtomic,
  createXpTopUpOrderRequest,
  fetchAllXpTopUpOrdersForAdmin,
  fetchCoachXpTopUpOrders,
  fetchStudentXpTopUpOrders,
  fetchUserNotificationsFromDb,
  loadDemoXpTopUpOrders,
  markXpTopUpUnderReview,
  purchaseCharacterItemAtomic,
  rejectXpTopUpOrder,
  saveDemoXpTopUpOrders,
  updateStudentStreakDaysAtomic,
  uploadXpTopUpReceiptForOrder,
} from './services/xpTopUpService';
import { X, Award, Sparkles, Ban, ShieldCheck, GraduationCap, Compass } from 'lucide-react';

const NAV_STORAGE_KEY = 'mahfaza_nav_state_v3';

const STUDENT_CENTER_TABS = new Set<ActiveTab>([
  'genel-bakis',
  'calisma-odak',
  'odak-odasi',
  'deneme-gelisim',
  'ligler',
  'odul-magazasi',
  'mesajlasma',
  'frekans',
  'hesap-paketler',
  'oyun-dunyasi',
  'kahraman-merkezi',
  'karakterim',
  'karakter-atolyesi',
  'krallik-haritasi',
  'gorev-maceralar',
  'kuzgun-arena',
  'envanterim',
  'odul-sandiklarim',
  'rozetler-basarilar',
  'xp-cuzdanim',
  'islem-gecmisim',
]);

const COACH_CENTER_TABS = new Set<ActiveTab>([
  'koc-paneli',
  'mesajlar-frekans',
  'paket-profil',
]);

interface SavedNavState {
  role?: UserRole;
  activeTab?: ActiveTab;
  coachSection?: CoachSectionTab;
  studentStudySubTab?: StudyFocusSubTab;
  studentExamSubTab?: ExamsDevelopmentSubTab;
  rewardViewMode?: 'catalog' | 'my-claims';
  socialSubTab?: FrekansCoachSubTab;
  accountSubTab?: AccountBillingSubTab;
}

function loadSavedNavState(): SavedNavState | null {
  try {
    const raw = localStorage.getItem(NAV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function isPotentialSuperAdminUser(authUser: any): boolean {
  if (!authUser || authUser.isDemo || !isUuid(authUser.id)) return false;
  const email = (authUser.email || '').trim().toLowerCase();
  const isConfirmed = Boolean(authUser.email_confirmed_at || authUser.confirmed_at);
  return email === SUPER_ADMIN_EMAIL && isConfirmed;
}

function buildInitialTytExam(): ExamResult {
  const specs = [
    { id: 'tyt-turkce', name: 'Türkçe', q: 40, c: 34, w: 4 },
    { id: 'tyt-sosyal', name: 'Sosyal Bilimler', q: 20, c: 16, w: 3 },
    { id: 'tyt-matematik', name: 'Temel Matematik', q: 40, c: 33, w: 4 },
    { id: 'tyt-fen', name: 'Fen Bilimleri', q: 20, c: 16, w: 2 },
  ];
  const branches = specs.map((s) => {
    const st = calculateBranchStats(s.q, s.c, s.w, 4);
    return {
      subjectId: s.id,
      subjectName: s.name,
      questionCount: s.q,
      correct: s.c,
      wrong: s.w,
      empty: st.empty,
      net: st.net,
      accuracyPercent: st.accuracyPercent,
    };
  });
  const totalCorrect = branches.reduce((a, b) => a + b.correct, 0);
  const totalWrong = branches.reduce((a, b) => a + b.wrong, 0);
  const totalEmpty = branches.reduce((a, b) => a + b.empty, 0);
  const totalNet = Math.round(branches.reduce((a, b) => a + b.net, 0) * 100) / 100;
  const subjectsNet: Record<string, number> = {};
  branches.forEach((b) => {
    subjectsNet[b.subjectName] = b.net;
  });

  return {
    id: 'ex-init-01',
    student_id: DEFAULT_STUDENT_PROFILE.id,
    exam_name: 'Özdebir TYT Türkiye Geneli #04',
    date: '2026-05-08',
    exam_family: 'YKS_TYT',
    session_label: '1. Oturum (TYT)',
    publisher: 'Özdebir Yayınları',
    notes: 'Türkçe süre yönetimi dengeli, Fen optik tekrarları güçlendirilecek.',
    total_questions: 120,
    total_correct: totalCorrect,
    total_wrong: totalWrong,
    total_empty: totalEmpty,
    total_net: totalNet,
    target_net: 105,
    branches,
    subjects_net: subjectsNet,
    created_by_role: 'coach',
    created_by_name: DEFAULT_STUDENT_PROFILE.coach_name,
    created_at: '2026-05-08T14:30:00.000Z',
  };
}

function createEmptyStudentProfile(
  overrides: Partial<StudentProfile> = {}
): StudentProfile {
  return {
    id: '',
    role: 'student',
    full_name: 'Öğrenci',
    username: 'ogrenci',
    student_number: '',
    grade_level: '',
    joined_at: new Date().toISOString().split('T')[0],
    bio: '',
    email: '',
    avatar_url: '',
    cover_url: '',
    exam_type: 'YKS',
    ayt_field: undefined,
    target_university: '',
    target_department: '',
    target_score: '',
    xp: 0,
    earned_xp_total: 0,
    blocked_xp: 0,
    weekly_xp: 0,
    gold: 0,
    streak_days: 0,
    league: 'Bronz',
    rank: 0,
    next_league_xp: 500,
    coach_name: 'Atanmış Koç Yok',
    coach_title: 'Akademik Koç',
    coach_avatar: '',
    achievements: [],
    visibility: {
      show_target: true,
      show_stats: true,
      show_activity_on_frekans: false,
    },
    ...overrides,
  };
}

function createEmptyCoachProfile(
  overrides: Partial<CoachProfile> = {}
): CoachProfile {
  return {
    id: '',
    full_name: 'Akademik Koç',
    title: 'Akademik Koç',
    email: '',
    avatar_url: '',
    specialties: [],
    bio: '',
    education: '',
    working_hours: '',
    ...overrides,
  };
}

const DEMO_COACH_PROFILE: CoachProfile = {
  id: 'demo-coach-01',
  full_name: DEFAULT_STUDENT_PROFILE.coach_name,
  title: DEFAULT_STUDENT_PROFILE.coach_title,
  email: 'ahmet.koc@mahfaza.co',
  avatar_url: DEFAULT_STUDENT_PROFILE.coach_avatar || '',
  specialties: ['YKS Sayısal Strateji', 'Deneme Analizi', 'Süre Yönetimi'],
  bio: 'Öğrencilerin haftalık çalışma temposunu, deneme net gelişimini ve görev disiplinini gerçek verilere göre takip eden akademik koç.',
  education: 'ODTÜ Matematik Öğretmenliği',
  working_hours: 'Hafta içi 09:00 – 19:00',
};

function buildDemoInitialTasks(todayIso: string): StudyTask[] {
  return [
    {
      id: 't-1',
      title: '50 Soru Limit ve Türev Çözümü',
      description: 'Bileşke ve parametrik fonksiyon türevleri üzerine orta-zor seviye test.',
      subject: 'Matematik',
      duration_minutes: 45,
      completed: true,
      xpAwarded: true,
      due_date: todayIso,
      type: 'soru',
      priority: 'Yüksek',
      assigned_by: DEFAULT_STUDENT_PROFILE.coach_name,
      status: 'Onaylandı',
      coach_note: 'Doğruluk oranı harika, bir sonraki aşamada ekstremum problemlere geçebilirsin.',
      target_questions: 50,
    },
    {
      id: 't-2',
      title: 'Fizik Elektromanyetizma Konu Tekrarı',
      description: 'Manyetik akı ve indüksiyon EMK formüllerinin özet çıkarılması.',
      subject: 'Fizik',
      duration_minutes: 60,
      completed: true,
      xpAwarded: true,
      due_date: todayIso,
      type: 'konu',
      priority: 'Orta',
      assigned_by: DEFAULT_STUDENT_PROFILE.coach_name,
      status: 'Tamamlandı',
    },
    {
      id: 't-3',
      title: 'TYT Türkçe Paragraf Denemesi (30 Soru)',
      description: '35 dakika süre tutarak kesintisiz paragraf hız çalışması yap.',
      subject: 'Türkçe',
      duration_minutes: 35,
      completed: false,
      xpAwarded: false,
      due_date: todayIso,
      type: 'deneme',
      priority: 'Yüksek',
      assigned_by: DEFAULT_STUDENT_PROFILE.coach_name,
      status: 'Bekliyor',
      coach_note: 'Süre tutmayı unutma ve bitince çalışma kaydını ekle.',
      target_questions: 30,
    },
    {
      id: 't-4',
      title: 'Kimya Organik Kimya Soru Bankası',
      description: 'Alkanlar ve alkenler karma test 40 soru çözüm ve yanlış analizi.',
      subject: 'Kimya',
      duration_minutes: 50,
      completed: false,
      xpAwarded: false,
      due_date: todayIso,
      type: 'soru',
      priority: 'Orta',
      assigned_by: DEFAULT_STUDENT_PROFILE.coach_name,
      status: 'Bekliyor',
      target_questions: 40,
    },
  ];
}

function buildDemoInitialStudyLogs(todayIso: string): StudyLog[] {
  return [
    {
      id: 'log-1',
      student_id: DEFAULT_STUDENT_PROFILE.id,
      title: 'Türev Alma Kuralları & Zincir Kuralı Seti',
      date: todayIso,
      subject: 'Matematik',
      topic: 'Türev Alma Kuralları ve Zincir Kuralı',
      source_name: '3D Yayınları AYT Matematik',
      solved_questions: 65,
      correct_count: 58,
      wrong_count: 5,
      empty_count: 2,
      duration_minutes: 75,
      efficiency: 5,
      difficulty: 'Orta',
      notes: 'Bileşke fonksiyon türevindeki işaret hataları not edildi.',
      review_status: 'Onaylandı',
      coach_feedback: 'Harika net oranı, maksimum-minimum problemlerine geçebilirsin.',
      created_at: new Date().toISOString(),
    },
  ];
}

function buildDemoInitialMessages(): CoachMessage[] {
  return [
    {
      id: 'm-1',
      sender_id: 'demo-coach-01',
      sender_name: DEFAULT_STUDENT_PROFILE.coach_name,
      sender_role: 'coach',
      message:
        'Harika bir hafta geçiriyorsun Zeynep! TYT deneme netlerindeki artış çok iyi. Matematikte türev testlerini bitirdiğinde çalışma kanıtını yükle.',
      created_at: 'Dün, 14:20',
      read: true,
    },
    {
      id: 'm-2',
      sender_id: DEFAULT_STUDENT_PROFILE.id,
      sender_name: DEFAULT_STUDENT_PROFILE.full_name,
      sender_role: 'student',
      message:
        'Çok teşekkürler hocam! Bugün türev testini tamamlayıp kanıt fotoğrafını yükleyeceğim.',
      created_at: 'Dün, 15:00',
      read: true,
    },
  ];
}

function buildDemoInitialDailyQuestions(): DailyQuestion[] {
  return [
    {
      id: 'dq-1',
      coach_id: DEMO_COACH_PROFILE.id,
      coach_name: DEMO_COACH_PROFILE.full_name,
      title: 'Günün Kritik Türev Sorusu #01',
      question_text: 'f(x) = x³ - 3x² + 5 fonksiyonunun yerel minimum noktası apsisi kaçtır?',
      exam_type: 'YKS',
      subject: 'Matematik',
      topic: 'Türev ve Uygulamaları',
      difficulty: 'Orta',
      question_type: 'Çoktan Seçmeli',
      options: ['A) 0', 'B) 1', 'C) 2', 'D) 3', 'E) 4'],
      correct_answer: 'C) 2',
      solution_explanation:
        "Türev alınır: f'(x) = 3x² - 6x = 3x(x - 2) = 0. Kökler x=0 ve x=2. x=2 yerel minimum değeridir.",
      time_limit_minutes: 5,
      xp_reward: 150,
      start_time: '2026-05-01',
      end_time: '2026-05-30',
      active: true,
      created_at: new Date().toISOString(),
    },
  ];
}

const DEMO_INITIAL_XP_TRANSACTIONS: XpTransaction[] = [
  {
    id: 'xp-init-1',
    action_key: 'init_season_balance',
    source: 'haftalik_program',
    label: 'Haftalık Çalışma Programı Başarı Puanı',
    amount: 4250,
    created_at: '2026-05-09T10:00:00.000Z',
  },
];

const DEMO_INITIAL_FREKANS_NOTIFICATIONS: FrekansNotification[] = [
  {
    id: 'fn-init-1',
    type: 'reaction',
    actor_name: 'Frekans Topluluğu',
    text: 'Bugünkü çalışma oturumunu Frekans akışında paylaşarak diğer öğrencilerden motivasyon alabilirsin.',
    created_at: 'Bugün',
  },
];

const INITIAL_DEMO_REWARDS: RewardItem[] = [
  {
    id: 'rw-1',
    title: 'Birebir 45 Dk Deneme Strateji Koçluğu',
    description: 'Koçunla son 3 denemenin branş bazlı süre ve hata analizini birlikte yap.',
    xp_cost: 650,
    category: 'Birebir Koçluk',
    stock: 6,
    per_student_limit: 2,
    active: true,
    terms: 'Koç onayından sonra aynı hafta içinde görüntülü görüşme saati planlanır.',
    created_by_coach: 'Ahmet Hoca',
    visible_to_students: 'all',
  },
  {
    id: 'rw-2',
    title: 'AYT Matematik İleri Seviye Soru Bankası',
    description: 'Seçili yayınevi AYT Matematik soru bankası koç onayı ile temin edilir.',
    xp_cost: 1200,
    category: 'Kaynak ve Kitap',
    stock: 4,
    per_student_limit: 1,
    active: true,
    terms: 'Koç teslimat adresini doğruladıktan sonra 5 iş günü içinde kargolanır.',
    created_by_coach: 'Ahmet Hoca',
    visible_to_students: 'all',
  },
  {
    id: 'rw-3',
    title: 'YKS Sayısal Hızlı Tekrar Dijital PDF Seti',
    description: 'Fizik, Kimya ve Matematik kritik formül ve kavram kartları paketi.',
    xp_cost: 350,
    category: 'Dijital İçerik',
    stock: 25,
    per_student_limit: 2,
    active: true,
    terms: 'Onay sonrası mesajlaşma merkezinden indirme bağlantısı paylaşılır.',
    created_by_coach: 'Ahmet Hoca',
    visible_to_students: 'all',
  },
  {
    id: 'rw-4',
    title: 'Mahfaza Özel Çalışma Masası Termosu',
    description: 'Paslanmaz çelik 500 ml termos — uzun odak seansları için.',
    xp_cost: 1800,
    category: 'Fiziksel Hediyeler',
    stock: 3,
    per_student_limit: 1,
    active: true,
    terms: 'Stoklarla sınırlıdır; teslimat koç onayına tabidir.',
    created_by_coach: 'Ahmet Hoca',
    visible_to_students: 'all',
  },
  {
    id: 'rw-5',
    title: 'Pomodoro & Hata Analiz Defter Seti',
    description: 'Özel tasarım haftalık planlama ve yanlış soru analiz defteri.',
    xp_cost: 900,
    category: 'Eğitim Materyalleri',
    stock: 8,
    per_student_limit: 1,
    active: true,
    terms: 'Koç onayından sonra teslimat süreci başlatılır.',
    created_by_coach: 'Ahmet Hoca',
    visible_to_students: 'all',
  },
  {
    id: 'rw-6',
    title: 'VIP Haftalık Sınav Simülasyonu Paketi',
    description: 'Hedef bölümüne özel 2 adet Türkiye geneli deneme seti.',
    xp_cost: 4200,
    category: 'Özel Ödüller',
    stock: 2,
    per_student_limit: 1,
    active: true,
    terms: 'Yüksek seviye ödülüdür; eksik XP varsa kilitli görünür.',
    created_by_coach: 'Ahmet Hoca',
    visible_to_students: 'all',
  },
];

export default function App() {
  const [publicPortalPath, setPublicPortalPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => setPublicPortalPath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigatePublicPath = useCallback((nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPublicPortalPath(nextPath);
  }, []);
  const [activeRole, setActiveRole] = useState<UserRole>('student');
  const [spendableXp, setSpendableXp] = useState<number>(0);
  const [leagueXp, setLeagueXp] = useState<number>(0);
  const [studentState, setStudentState] = useState<StudentProfile>(() =>
    createEmptyStudentProfile()
  );

  const student: StudentProfile = useMemo(
    () => ({
      ...studentState,
      xp: spendableXp,
      earned_xp_total: leagueXp,
    }),
    [studentState, spendableXp, leagueXp]
  );

  const spendableXpRef = useRef<number>(0);
  spendableXpRef.current = spendableXp;
  const leagueXpRef = useRef<number>(0);
  leagueXpRef.current = leagueXp;
  const weeklyXpRef = useRef<number>(0);
  weeklyXpRef.current = studentState.weekly_xp;
  const blockedXpRef = useRef<number>(0);
  blockedXpRef.current = studentState.blocked_xp;
  const userRef = useRef<any>(null);
  userRef.current = user;
  const activeRoleRef = useRef<UserRole>('student');
  activeRoleRef.current = activeRole;
  const isRealAuthRef = useRef<boolean>(false);
  isRealAuthRef.current = Boolean(user && !user.isDemo && isUuid(user.id));
  const studentIdRef = useRef<string>('');
  studentIdRef.current = studentState.id;
  const coachIdRef = useRef<string>('');

  const setStudent = useCallback(
    (updater: StudentProfile | ((prev: StudentProfile) => StudentProfile)) => {
      setStudentState((prevState) => {
        const currentComposed: StudentProfile = {
          ...prevState,
          xp: spendableXpRef.current,
          earned_xp_total: leagueXpRef.current,
        };
        const next = typeof updater === 'function' ? updater(currentComposed) : updater;
        return next;
      });
    },
    []
  );

  const awardedActionKeysRef = useRef<Set<string>>(new Set());
  const [xpToast, setXpToast] = useState<{
    id: string;
    delta: number;
    label: string;
    newBalance: number;
  } | null>(null);
  const [xpToastEntered, setXpToastEntered] = useState(false);
  const [xpToastExiting, setXpToastExiting] = useState(false);
  const xpToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const xpToastExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!xpToast) {
      setXpToastEntered(false);
      return;
    }
    setXpToastEntered(false);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setXpToastEntered(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [xpToast?.id]);

  const dismissXpToast = useCallback(() => {
    if (xpToastTimerRef.current) {
      clearTimeout(xpToastTimerRef.current);
      xpToastTimerRef.current = null;
    }
    if (xpToastExitTimerRef.current) {
      clearTimeout(xpToastExitTimerRef.current);
      xpToastExitTimerRef.current = null;
    }
    setXpToastExiting(true);
    xpToastExitTimerRef.current = setTimeout(() => {
      setXpToast(null);
      setXpToastEntered(false);
      setXpToastExiting(false);
    }, 280);
  }, []);

  const triggerXpToast = useCallback((delta: number, label: string, newBalance: number) => {
    if (xpToastTimerRef.current) {
      clearTimeout(xpToastTimerRef.current);
      xpToastTimerRef.current = null;
    }
    if (xpToastExitTimerRef.current) {
      clearTimeout(xpToastExitTimerRef.current);
      xpToastExitTimerRef.current = null;
    }
    setXpToastExiting(false);
    setXpToastEntered(false);
    setXpToast({
      id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      delta,
      label,
      newBalance,
    });
    xpToastTimerRef.current = setTimeout(() => {
      setXpToastExiting(true);
      xpToastExitTimerRef.current = setTimeout(() => {
        setXpToast(null);
        setXpToastEntered(false);
        setXpToastExiting(false);
      }, 280);
    }, 3920);
  }, []);

  useEffect(() => {
    return () => {
      if (xpToastTimerRef.current) clearTimeout(xpToastTimerRef.current);
      if (xpToastExitTimerRef.current) clearTimeout(xpToastExitTimerRef.current);
    };
  }, []);

  const [coachProfile, setCoachProfile] = useState<CoachProfile>(() =>
    createEmptyCoachProfile()
  );
  coachIdRef.current = coachProfile.id;
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [preselectedLandingPlan, setPreselectedLandingPlan] =
    useState<LandingPreselectedPlan | null>(null);
  const [initialExamTrack, setInitialExamTrack] = useState<WizardExamTrackPrefill | null>(null);
  const [initialInviteCode, setInitialInviteCode] = useState<string | null>(null);
  const [welcomeCouponCode, setWelcomeCouponCode] = useState<string | null>(null);
  const [pendingDuelInvitesCount, setPendingDuelInvitesCount] = useState<number>(0);

  useEffect(() => {
    let code: string | null = null;
    const searchParams = new URLSearchParams(window.location.search);
    code = searchParams.get('invite');
    if (!code && window.location.hash) {
      const hash = window.location.hash;
      const qIndex = hash.indexOf('?');
      if (qIndex !== -1) {
        code = new URLSearchParams(hash.slice(qIndex + 1)).get('invite');
      } else if (hash.includes('invite=')) {
        const match = hash.match(/invite=([A-Za-z0-9_-]+)/);
        if (match) code = match[1];
      }
    }
    if (code) {
      setInitialInviteCode(code.trim().toUpperCase());
      setAuthInitialMode('register');
      setAuthModalOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!user || user.isDemo || activeRole !== 'student') {
      setPendingDuelInvitesCount(0);
      return;
    }
    let cancelled = false;
    const syncPendingInvites = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token || cancelled) return;
        const count = await fetchPendingDuelInviteCountWithFallback(token);
        if (!cancelled && typeof count === 'number') {
          setPendingDuelInvitesCount(count);
        }
      } catch {
        // ignore silent background badge refresh errors
      }
    };
    void syncPendingInvites();
    const interval = setInterval(() => {
      void syncPendingInvites();
    }, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user?.id, user?.isDemo, activeRole]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('oyun-dunyasi');
  const [studentStudySubTab, setStudentStudySubTab] = useState<StudyFocusSubTab>('logs');
  const [studentExamSubTab, setStudentExamSubTab] = useState<ExamsDevelopmentSubTab>('exams');
  const [rewardViewMode, setRewardViewMode] = useState<'catalog' | 'my-claims'>('catalog');
  const [socialSubTab, setSocialSubTab] = useState<FrekansCoachSubTab>('frekans');
  const [accountSubTab, setAccountSubTab] = useState<AccountBillingSubTab>('profile');
  const [activeAdminModule, setActiveAdminModule] = useState<AdminModuleTab>('overview');
  const [resolvingAdminSession, setResolvingAdminSession] = useState<boolean>(false);
  const [coachSection, setCoachSection] = useState<CoachSectionTab>('kontrol');
  const [coachReportsSubView, setCoachReportsSubView] = useState<CoachReportsSubView>('reports');
  const [coachRewardsSubTab, setCoachRewardsSubTab] = useState<'catalog' | 'claims'>('claims');
  const [coachStudents, setCoachStudents] = useState<Partial<StudentProfile>[]>([]);
  const coachStudentsRef = useRef<Partial<StudentProfile>[]>([]);
  coachStudentsRef.current = coachStudents;
  const [coachMessageThreads, setCoachMessageThreads] = useState<
    Record<string, { unreadCount: number; lastMessage?: CoachMessage }>
  >({});
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [coachAiStudioOpen, setCoachAiStudioOpen] = useState(false);
  const [openNotificationsTrigger, setOpenNotificationsTrigger] = useState(0);
  const [studentTheme, setStudentTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('mahfaza_student_theme_v1');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const handleToggleStudentTheme = useCallback(() => {
    setStudentTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('mahfaza_student_theme_v1', next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const [celebrationModal, setCelebrationModal] = useState<{
    id: string;
    type: 'level' | 'league';
    title: string;
    subtitle: string;
    levelNumber?: number;
    leagueName?: string;
    accentColor?: string;
  } | null>(null);
  const [personalGoals, setPersonalGoals] = useState<StudentPersonalGoal[]>([]);
  const [cosmetics, setCosmetics] = useState<{ frameId: string; titleId: string }>({
    frameId: 'frame-obsidian',
    titleId: 'title-cirak',
  });
  const [characterAppearance, setCharacterAppearance] = useState<CharacterAppearanceConfig>(() =>
    createDefaultCharacterAppearance('kiz')
  );
  const [heroChatOpen, setHeroChatOpen] = useState(false);
  const [heroChatQuotaTick, setHeroChatQuotaTick] = useState(0);
  const characterPurchaseLockRef = useRef<Set<string>>(new Set());
  const [capabilities, setCapabilities] = useState<SupabaseCapabilityReport | null>(null);
  const [commercial, setCommercial] = useState<CommercialStateSnapshot>({
    schemaReady: false,
    isSuperAdmin: false,
    isSuspended: false,
    plans: DEFAULT_SUBSCRIPTION_PLANS,
    entitlements: DEFAULT_ENTITLEMENTS,
    subscription: null,
    linkedCoachCoverage: null,
    paymentSettings: DEFAULT_PAYMENT_SETTINGS,
    myPaymentRequests: [],
    announcements: [],
    leagueSeasonConfig: DEFAULT_LEAGUE_SEASON_CONFIG,
    xpEconomyConfig: DEFAULT_XP_ECONOMY_CONFIG,
    gameWorldConfig: DEFAULT_GAME_WORLD_CONFIG,
    commercialCatalog: DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    tutoringWallet: null,
    tutoringLogs: [],
    userFeatureOverrides: [],
    adminPaymentRequests: [],
    adminNotifications: [],
    adminProfiles: [],
    adminSubscriptions: [],
    adminAuditLogs: [],
    adminXpTransactions: [],
    adminXpTransactionsError: null,
    adminFeatureOverrides: [],
    adminTutoringWallets: [],
    adminTutoringLogs: [],
    adminCoachingBoxOrders: [],
  });
  const commercialRef = useRef<CommercialStateSnapshot>(commercial);
  commercialRef.current = commercial;
  const [upgradeModalAccess, setUpgradeModalAccess] = useState<FeatureAccessResult | null>(null);
  const isSuperAdminRef = useRef<boolean>(false);
  isSuperAdminRef.current = Boolean(commercial.isSuperAdmin && !user?.isDemo);

  // Clean initial state (mock/demo data is NEVER injected into real accounts)
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [exams, setExams] = useState<ExamResult[]>([]);
  const [studyLogs, setStudyLogs] = useState<StudyLog[]>([]);
  const [hasMoreStudyLogs, setHasMoreStudyLogs] = useState(false);
  const [loadingMoreStudyLogs, setLoadingMoreStudyLogs] = useState(false);
  const [pendingStorageCleanupsCount, setPendingStorageCleanupsCount] = useState(
    () => getPendingStorageCleanups().length
  );
  const lastStudentHydrationRef = useRef<{ studentId: string; hydratedAt: number } | null>(null);
  const [proofs, setProofs] = useState<StudyProof[]>([]);
  const [pomodoroSessions, setPomodoroSessions] = useState<PomodoroSession[]>([]);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [rewardsLoadError, setRewardsLoadError] = useState<string | null>(null);
  const [claims, setClaims] = useState<RewardClaim[]>([]);
  const pendingClaimsCount = useMemo(
    () => (claims || []).filter((c) => c.status === 'Bekliyor').length,
    [claims]
  );
  const rewardRequestLockRef = useRef<Set<string>>(new Set());
  const processingClaimIdsRef = useRef<Set<string>>(new Set());
  const xpActionLockRef = useRef<number>(0);
  const [branchEvaluations, setBranchEvaluations] = useState<BranchTeacherEvaluation[]>([]);
  const [parentMeetings, setParentMeetings] = useState<ParentMeeting[]>([]);
  const [coachEvaluation, setCoachEvaluation] = useState<CoachStudentEvaluation | null>(null);
  const [studentSelfEvaluation, setStudentSelfEvaluation] = useState<StudentSelfEvaluation | null>(null);
  const [frekansNotifications, setFrekansNotifications] = useState<FrekansNotification[]>([]);
  const [xpTransactions, setXpTransactions] = useState<XpTransaction[]>([]);
  const xpTransactionsRef = useRef<XpTransaction[]>([]);
  xpTransactionsRef.current = xpTransactions;
  const [dailyQuestions, setDailyQuestions] = useState<DailyQuestion[]>([]);
  const [questionSubmissions, setQuestionSubmissions] = useState<DailyQuestionSubmission[]>([]);
  const [xpLogs, setXpLogs] = useState<XpManagementLog[]>([]);

  // Portfolio-wide Coach Collections (Master Pro 5.0)
  const [portfolioExams, setPortfolioExams] = useState<ExamResult[]>([]);
  const [portfolioTasks, setPortfolioTasks] = useState<StudyTask[]>([]);
  const [portfolioStudyLogs, setPortfolioStudyLogs] = useState<StudyLog[]>([]);
  const [portfolioProofs, setPortfolioProofs] = useState<StudyProof[]>([]);
  const [portfolioMeetings, setPortfolioMeetings] = useState<ParentMeeting[]>([]);
  const [portfolioBranchEvaluations, setPortfolioBranchEvaluations] = useState<BranchTeacherEvaluation[]>([]);
  const [portfolioXpTransactions, setPortfolioXpTransactions] = useState<XpTransaction[]>([]);
  const [portfolioClaims, setPortfolioClaims] = useState<RewardClaim[]>([]);
  const [notificationsReady, setNotificationsReady] = useState<boolean>(false);
  const [notificationReadIds, setNotificationReadIds] = useState<string[]>([]);
  const [notificationReadsLoaded, setNotificationReadsLoaded] = useState<boolean>(false);
  const [requestedCoachReviewTab, setRequestedCoachReviewTab] = useState<ReviewDeskTab | undefined>(
    undefined
  );
  const [requestedCoachXpSubTab, setRequestedCoachXpSubTab] = useState<
    'history' | 'grant' | 'revoke' | 'topup_requests' | undefined
  >(undefined);
  const [requestedCoach360StudentId, setRequestedCoach360StudentId] = useState<string | null>(null);
  const [xpTopUpOrders, setXpTopUpOrders] = useState<XpTopUpOrder[]>([]);
  const [xpTopUpSchemaReady, setXpTopUpSchemaReady] = useState<boolean>(true);
  const [userNotifications, setUserNotifications] = useState<UserNotificationRecord[]>([]);
  const portfolioXpTransactionsRef = useRef<XpTransaction[]>([]);
  portfolioXpTransactionsRef.current = portfolioXpTransactions;

  const effectivePendingClaimsCount = useMemo(() => {
    if (activeRole !== 'coach') return pendingClaimsCount;
    const map = new Map<string, RewardClaim>();
    for (const c of portfolioClaims) {
      if (c?.id) map.set(c.id, c);
    }
    for (const c of claims) {
      if (c?.id) map.set(c.id, c);
    }
    let count = 0;
    map.forEach((c) => {
      if (c.status === 'Bekliyor') count += 1;
    });
    return count;
  }, [activeRole, claims, pendingClaimsCount, portfolioClaims]);

  const handleGrantXp = (
    amount: number,
    reason: string,
    targetStudentId?: string,
    ruleId?: string
  ) => {
    const safeAmount = Math.max(0, Math.round(amount));
    const trimmedReason = reason.trim();
    if (safeAmount <= 0 || !trimmedReason) return;
    const nowMs = Date.now();
    if (nowMs - xpActionLockRef.current < 350) return;
    xpActionLockRef.current = nowMs;

    const economy = commercialRef.current.xpEconomyConfig || DEFAULT_XP_ECONOMY_CONFIG;
    const limits = economy.coachLimits;
    if (safeAmount > limits.maxGrantPerAction) return;

    const todayIso = new Date().toISOString().slice(0, 10);
    const sourceMovements =
      portfolioXpTransactionsRef.current.length > 0
        ? portfolioXpTransactionsRef.current
        : xpTransactionsRef.current;
    const todayCoachGranted = sourceMovements
      .filter(
        (tx) =>
          tx.source === 'koc_xp_ekleme' &&
          tx.amount > 0 &&
          !tx.reversal_of_id &&
          (tx.created_at || '').slice(0, 10) === todayIso
      )
      .reduce((acc, tx) => acc + tx.amount, 0);
    if (todayCoachGranted + safeAmount > limits.dailyGrantCap) return;

    const effectiveStudentId = targetStudentId || studentIdRef.current;
    if (!effectiveStudentId) return;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const targetStudentProfile = coachStudentsRef.current.find(
      (s) => s.id === effectiveStudentId
    );
    const targetStudentName =
      targetStudentProfile?.full_name || (isSelectedStudent ? student.full_name : 'Öğrenci');

    const baseBalance = isSelectedStudent
      ? spendableXpRef.current
      : Number(targetStudentProfile?.xp ?? 0);
    const nextBalance = baseBalance + safeAmount;

    if (isSelectedStudent) {
      spendableXpRef.current = nextBalance;
      setSpendableXp((prev) => prev + safeAmount);
    }
    setCoachStudents((prev) =>
      prev.map((cs) =>
        cs.id === effectiveStudentId ? { ...cs, xp: nextBalance } : cs
      )
    );

    const nowIso = new Date().toISOString();
    const txId = `xp-grant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTx: XpTransaction = {
      id: txId,
      user_id: effectiveStudentId,
      action_key: txId,
      source: 'koc_xp_ekleme',
      label: `Koç Ödül XP: ${trimmedReason}`,
      amount: safeAmount,
      created_at: nowIso,
      actor_id: coachIdRef.current || userRef.current?.id || 'coach',
      actor_name: coachProfile.full_name || 'Akademik Koç',
      actor_role: 'coach',
      event_key: 'coach_manual_grant',
      rule_id: ruleId,
      reason: trimmedReason,
      related_entity_type: 'manual',
    };

    if (isSelectedStudent) {
      setXpTransactions((prev) => [newTx, ...prev]);
    }
    setPortfolioXpTransactions((prev) => [newTx, ...prev]);
    setXpLogs((prev) => [
      {
        id: txId,
        student_id: effectiveStudentId,
        student_name: targetStudentName,
        coach_id: coachProfile.id,
        coach_name: coachProfile.full_name,
        type: 'grant',
        amount: safeAmount,
        reason: trimmedReason,
        created_at: nowIso,
        actor_role: 'coach',
        rule_id: ruleId,
        related_entity_type: 'manual',
      },
      ...prev,
    ]);
    triggerXpToast(safeAmount, `Koç XP Eklemesi: ${trimmedReason}`, nextBalance);

    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void (async () => {
        const res = await coachAdjustStudentXpAtomic({
          studentId: effectiveStudentId,
          delta: safeAmount,
          reason: trimmedReason,
          ruleId,
          idempotencyKey: txId,
        });
        if (res.rpcMissing) {
          await persistXpTransaction(effectiveStudentId, newTx);
          await persistProfileXpBalances(effectiveStudentId, { xp: nextBalance });
          return;
        }
        if (!res.ok) {
          if (isSelectedStudent) {
            spendableXpRef.current = baseBalance;
            setSpendableXp(baseBalance);
            setXpTransactions((prev) => prev.filter((t) => t.id !== txId));
          }
          setCoachStudents((prev) =>
            prev.map((cs) => (cs.id === effectiveStudentId ? { ...cs, xp: baseBalance } : cs))
          );
          setPortfolioXpTransactions((prev) => prev.filter((t) => t.id !== txId));
          setXpLogs((prev) => prev.filter((l) => l.id !== txId));
          return;
        }
        if (typeof res.postXp === 'number') {
          if (isSelectedStudent) {
            spendableXpRef.current = res.postXp;
            setSpendableXp(res.postXp);
          }
          setCoachStudents((prev) =>
            prev.map((cs) => (cs.id === effectiveStudentId ? { ...cs, xp: res.postXp! } : cs))
          );
        }
      })();
    }
  };

  const handleRevokeXp = (amount: number, reason: string, targetStudentId?: string) => {
    const safeAmount = Math.max(0, Math.round(amount));
    const trimmedReason = reason.trim();
    if (safeAmount <= 0 || !trimmedReason) return;
    const nowMs = Date.now();
    if (nowMs - xpActionLockRef.current < 350) return;
    xpActionLockRef.current = nowMs;

    const economy = commercialRef.current.xpEconomyConfig || DEFAULT_XP_ECONOMY_CONFIG;
    if (!economy.coachLimits.allowCoachRevoke) return;

    const effectiveStudentId = targetStudentId || studentIdRef.current;
    if (!effectiveStudentId) return;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const targetStudentProfile = coachStudentsRef.current.find(
      (s) => s.id === effectiveStudentId
    );
    const targetStudentName =
      targetStudentProfile?.full_name || (isSelectedStudent ? student.full_name : 'Öğrenci');

    const baseBalance = isSelectedStudent
      ? spendableXpRef.current
      : Number(targetStudentProfile?.xp ?? 0);
    const actualRevoke = Math.min(baseBalance, safeAmount);
    if (actualRevoke <= 0) return;

    const nextBalance = Math.max(0, baseBalance - actualRevoke);
    if (isSelectedStudent) {
      spendableXpRef.current = nextBalance;
      setSpendableXp((prev) => Math.max(0, prev - actualRevoke));
    }
    setCoachStudents((prev) =>
      prev.map((cs) =>
        cs.id === effectiveStudentId ? { ...cs, xp: nextBalance } : cs
      )
    );

    const nowIso = new Date().toISOString();
    const txId = `xp-revoke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTx: XpTransaction = {
      id: txId,
      user_id: effectiveStudentId,
      action_key: txId,
      source: 'koc_xp_geri_alma',
      label: `Koç XP Geri Alma: ${trimmedReason}`,
      amount: -actualRevoke,
      created_at: nowIso,
      actor_id: coachIdRef.current || userRef.current?.id || 'coach',
      actor_name: coachProfile.full_name || 'Akademik Koç',
      actor_role: 'coach',
      event_key: 'coach_manual_revoke',
      reason: trimmedReason,
      related_entity_type: 'manual',
    };

    if (isSelectedStudent) {
      setXpTransactions((prev) => [newTx, ...prev]);
    }
    setPortfolioXpTransactions((prev) => [newTx, ...prev]);
    setXpLogs((prev) => [
      {
        id: txId,
        student_id: effectiveStudentId,
        student_name: targetStudentName,
        coach_id: coachProfile.id,
        coach_name: coachProfile.full_name,
        type: 'revoke',
        amount: actualRevoke,
        reason: trimmedReason,
        created_at: nowIso,
        actor_role: 'coach',
        related_entity_type: 'manual',
      },
      ...prev,
    ]);
    triggerXpToast(-actualRevoke, `Koç XP Düzenlemesi: ${trimmedReason}`, nextBalance);

    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void (async () => {
        const res = await coachAdjustStudentXpAtomic({
          studentId: effectiveStudentId,
          delta: -actualRevoke,
          reason: trimmedReason,
          idempotencyKey: txId,
        });
        if (res.rpcMissing) {
          await persistXpTransaction(effectiveStudentId, newTx);
          await persistProfileXpBalances(effectiveStudentId, { xp: nextBalance });
          return;
        }
        if (!res.ok) {
          if (isSelectedStudent) {
            spendableXpRef.current = baseBalance;
            setSpendableXp(baseBalance);
            setXpTransactions((prev) => prev.filter((t) => t.id !== txId));
          }
          setCoachStudents((prev) =>
            prev.map((cs) => (cs.id === effectiveStudentId ? { ...cs, xp: baseBalance } : cs))
          );
          setPortfolioXpTransactions((prev) => prev.filter((t) => t.id !== txId));
          setXpLogs((prev) => prev.filter((l) => l.id !== txId));
          return;
        }
        if (typeof res.postXp === 'number') {
          if (isSelectedStudent) {
            spendableXpRef.current = res.postXp;
            setSpendableXp(res.postXp);
          }
          setCoachStudents((prev) =>
            prev.map((cs) => (cs.id === effectiveStudentId ? { ...cs, xp: res.postXp! } : cs))
          );
        }
      })();
    }
  };

  const handleReverseXpTransaction = useCallback(
    async (
      tx: XpTransaction,
      targetStudentId: string,
      reason: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const effectiveStudentId = targetStudentId || tx.user_id || studentIdRef.current;
      if (!effectiveStudentId) {
        return { ok: false, error: 'Öğrenci bilgisi bulunamadı.' };
      }
      const isSelectedStudent = effectiveStudentId === studentIdRef.current;
      const targetStudentProfile = coachStudentsRef.current.find(
        (s) => s.id === effectiveStudentId
      );
      const currentSpendable = isSelectedStudent
        ? spendableXpRef.current
        : Number(targetStudentProfile?.xp ?? 0);

      const res = await createXpReversalEntry({
        studentId: effectiveStudentId,
        originalTx: tx,
        currentSpendableXp: currentSpendable,
        actorId: coachIdRef.current || userRef.current?.id || 'coach',
        actorName: coachProfile.full_name || 'Akademik Koç',
        actorRole: 'coach',
        reason,
      });

      if (!res.ok || !res.reversalTx || typeof res.nextSpendableXp !== 'number') {
        return { ok: false, error: res.error || 'Ters kayıt oluşturulamadı.' };
      }

      if (isSelectedStudent) {
        spendableXpRef.current = res.nextSpendableXp;
        setSpendableXp(res.nextSpendableXp);
        setXpTransactions((prev) => [res.reversalTx!, ...prev]);
      }

      setCoachStudents((prev) =>
        prev.map((cs) =>
          cs.id === effectiveStudentId ? { ...cs, xp: res.nextSpendableXp! } : cs
        )
      );
      setPortfolioXpTransactions((prev) => [res.reversalTx!, ...prev]);
      setXpLogs((prev) => [
        {
          id: res.reversalTx!.id,
          student_id: effectiveStudentId,
          student_name:
            targetStudentProfile?.full_name ||
            (isSelectedStudent ? student.full_name : 'Öğrenci'),
          coach_id: coachProfile.id,
          coach_name: coachProfile.full_name,
          type: 'reversal',
          amount: Math.abs(res.reversalTx!.amount),
          reason,
          created_at: res.reversalTx!.created_at,
          actor_role: 'coach',
          related_entity_type: 'reversal',
          reversal_of_id: tx.id,
        },
        ...prev,
      ]);
      triggerXpToast(res.reversalTx.amount, res.reversalTx.label, res.nextSpendableXp);
      return { ok: true };
    },
    [coachProfile.id, coachProfile.full_name, student.full_name, triggerXpToast]
  );

  const handleAddDailyQuestion = (q: DailyQuestion) => {
    setDailyQuestions((prev) => [q, ...prev]);
    if (isRealAuthRef.current) {
      void persistDailyQuestion(q);
    }
  };

  const handleDeleteDailyQuestion = (id: string) => {
    setDailyQuestions((prev) => prev.filter((q) => q.id !== id));
    if (isRealAuthRef.current) {
      void deleteDailyQuestionFromSupabase(id);
    }
  };

  const handleSolveDailyQuestion = async (questionId: string, selectedAnswer: string) => {
    const q = dailyQuestions.find((item) => item.id === questionId);
    if (!q) return;
    if (questionSubmissions.some((s) => s.question_id === questionId && s.student_id === student.id)) {
      return;
    }
    const isCorrect = selectedAnswer === q.correct_answer;
    const xpEarned = isCorrect ? q.xp_reward : 0;

    const sub: DailyQuestionSubmission = {
      id: `dqs-${Date.now()}`,
      question_id: questionId,
      student_id: student.id,
      student_name: student.full_name,
      selected_answer: selectedAnswer,
      is_correct: isCorrect,
      time_spent_seconds: 45,
      xp_earned: xpEarned,
      submitted_at: new Date().toISOString(),
    };

    setQuestionSubmissions((prev) => [sub, ...prev]);
    if (isRealAuthRef.current) {
      await persistDailyQuestionAnswer(studentIdRef.current, sub);
    }
    if (xpEarned > 0) {
      appendXpReward(
        `daily_question_${questionId}`,
        'gunluk_hedef',
        `Günün Sorusu Doğru: ${q.title}`,
        xpEarned,
        {
          eventKey: 'daily_question_correct',
          relatedEntityType: 'task',
          relatedEntityId: questionId,
        }
      );
    }
  };

  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [activeChatStudentId, setActiveChatStudentId] = useState<string | null>(null);
  const activeChatStudentIdRef = useRef<string | null>(null);
  activeChatStudentIdRef.current = activeChatStudentId;
  const [messageSyncError, setMessageSyncError] = useState<string | null>(null);
  const sendingMessageLockRef = useRef(false);
  const refreshMessagesInFlightRef = useRef(false);
  const [bellBounceTrigger, setBellBounceTrigger] = useState(0);
  const knownCoachMsgIdsRef = useRef<Set<string>>(new Set());
  const knownClaimStatesRef = useRef<Map<string, string>>(new Map());
  const bellMsgsHydratedRef = useRef<boolean>(false);
  const bellClaimsHydratedRef = useRef<boolean>(false);

  const clearStudentAcademicStates = useCallback(
    (studentOverrides: Partial<StudentProfile> = {}) => {
      spendableXpRef.current = 0;
      leagueXpRef.current = 0;
      weeklyXpRef.current = 0;
      blockedXpRef.current = 0;
      awardedActionKeysRef.current = new Set();
      setSpendableXp(0);
      setLeagueXp(0);
      setStudentState(createEmptyStudentProfile(studentOverrides));
      setTasks([]);
      setExams([]);
      setStudyLogs([]);
      setHasMoreStudyLogs(false);
      setLoadingMoreStudyLogs(false);
      setProofs([]);
      setPomodoroSessions([]);
      setRewards([]);
      setClaims([]);
      setBranchEvaluations([]);
      setParentMeetings([]);
      setCoachEvaluation(null);
      setStudentSelfEvaluation(null);
      setFrekansNotifications([]);
      setXpTransactions([]);
      setDailyQuestions([]);
      setQuestionSubmissions([]);
      setXpLogs([]);
      setPortfolioExams([]);
      setPortfolioTasks([]);
      setPortfolioStudyLogs([]);
      setPortfolioProofs([]);
      setPortfolioMeetings([]);
      setPortfolioBranchEvaluations([]);
      setPortfolioXpTransactions([]);
      setPortfolioClaims([]);
      setMessages([]);
      setLoadingMessages(false);
      setActiveChatStudentId(null);
      setMessageSyncError(null);
      setRewardsLoadError(null);
      setNotificationsReady(false);
      knownCoachMsgIdsRef.current = new Set();
      knownClaimStatesRef.current = new Map();
      bellMsgsHydratedRef.current = false;
      bellClaimsHydratedRef.current = false;
    },
    []
  );

  const applyDemoWorkspaceSeed = useCallback(
    (demoRole: UserRole) => {
      const today = new Date().toISOString().split('T')[0];
      spendableXpRef.current = DEFAULT_STUDENT_PROFILE.xp;
      leagueXpRef.current = DEFAULT_STUDENT_PROFILE.earned_xp_total;
      weeklyXpRef.current = DEFAULT_STUDENT_PROFILE.weekly_xp;
      blockedXpRef.current = DEFAULT_STUDENT_PROFILE.blocked_xp;
      awardedActionKeysRef.current = new Set(['init_season_balance']);
      setSpendableXp(DEFAULT_STUDENT_PROFILE.xp);
      setLeagueXp(DEFAULT_STUDENT_PROFILE.earned_xp_total);
      setStudentState(DEFAULT_STUDENT_PROFILE);
      setCoachProfile(DEMO_COACH_PROFILE);
      setCoachStudents(demoRole === 'coach' ? [DEFAULT_STUDENT_PROFILE] : []);
      const demoTasks = buildDemoInitialTasks(today);
      const demoExams = [buildInitialTytExam()];
      const demoLogs = buildDemoInitialStudyLogs(today);
      const demoTx = DEMO_INITIAL_XP_TRANSACTIONS.map((tx) => ({
        ...tx,
        user_id: tx.user_id || DEFAULT_STUDENT_PROFILE.id,
      }));
      setTasks(demoTasks);
      setExams(demoExams);
      setStudyLogs(demoLogs);
      setHasMoreStudyLogs(false);
      setLoadingMoreStudyLogs(false);
      setProofs([]);
      setPomodoroSessions([]);
      setRewards(INITIAL_DEMO_REWARDS);
      setRewardsLoadError(null);
      setClaims([]);
      setBranchEvaluations([]);
      setParentMeetings([]);
      setCoachEvaluation(null);
      setStudentSelfEvaluation(null);
      setFrekansNotifications(DEMO_INITIAL_FREKANS_NOTIFICATIONS);
      setXpTransactions(demoTx);
      setDailyQuestions(buildDemoInitialDailyQuestions());
      setQuestionSubmissions([]);
      setXpLogs([]);
      if (demoRole === 'coach') {
        setPortfolioTasks(
          demoTasks.map((t) => ({ ...t, student_id: t.student_id || DEFAULT_STUDENT_PROFILE.id }))
        );
        setPortfolioExams(
          demoExams.map((e) => ({ ...e, student_id: e.student_id || DEFAULT_STUDENT_PROFILE.id }))
        );
        setPortfolioStudyLogs(
          demoLogs.map((l) => ({ ...l, student_id: l.student_id || DEFAULT_STUDENT_PROFILE.id }))
        );
        setPortfolioProofs([]);
        setPortfolioMeetings([]);
        setPortfolioBranchEvaluations([]);
        setPortfolioXpTransactions(demoTx);
      } else {
        setPortfolioTasks([]);
        setPortfolioExams([]);
        setPortfolioStudyLogs([]);
        setPortfolioProofs([]);
        setPortfolioMeetings([]);
        setPortfolioBranchEvaluations([]);
        setPortfolioXpTransactions([]);
      }
      setPortfolioClaims([]);
      const demoMsgs = buildDemoInitialMessages();
      knownCoachMsgIdsRef.current = new Set(
        demoMsgs.filter((m) => m.sender_role === 'coach').map((m) => m.id)
      );
      knownClaimStatesRef.current = new Map();
      bellMsgsHydratedRef.current = true;
      bellClaimsHydratedRef.current = true;
      setNotificationsReady(true);
      setMessages(demoMsgs);
      setLoadingMessages(false);
      setActiveChatStudentId(demoRole === 'coach' ? DEFAULT_STUDENT_PROFILE.id : null);
      if (demoRole === 'coach' && demoMsgs.length > 0) {
        setCoachMessageThreads({
          [DEFAULT_STUDENT_PROFILE.id]: {
            unreadCount: demoMsgs.filter((m) => m.sender_role === 'student' && !m.read).length,
            lastMessage: demoMsgs[demoMsgs.length - 1],
          },
        });
      } else {
        setCoachMessageThreads({});
      }
    },
    []
  );

  const hydrateWorkspaceForUser = useCallback(
    async (authUserId: string, role: UserRole, preferredStudentId?: string) => {
      const data = await loadAuthenticatedWorkspaceData(authUserId, role, preferredStudentId);
      if (!data.schemaReady) {
        setNotificationsReady(true);
        return;
      }

      const resolvedStudents = Array.isArray(data.coachStudents) ? data.coachStudents : [];
      setCoachStudents(resolvedStudents);

      if (role === 'coach') {
        const studentIds = resolvedStudents.map((s) => s.id).filter((id): id is string => Boolean(id));
        if (studentIds.length > 0) {
          void loadCoachPortfolioBundle(studentIds)
            .then((bundle) => {
              if (userRef.current?.id !== authUserId) return;
              setPortfolioExams(bundle.exams);
              setPortfolioTasks(bundle.tasks);
              setPortfolioStudyLogs(bundle.studyLogs);
              setPortfolioProofs(bundle.proofs);
              setPortfolioMeetings(bundle.meetings);
              setPortfolioBranchEvaluations(bundle.branchEvaluations);
              setPortfolioXpTransactions(bundle.xpTransactions);
              setPortfolioClaims(bundle.claims);
            })
            .finally(() => {
              if (userRef.current?.id === authUserId) {
                setNotificationsReady(true);
              }
            });
        } else {
          setPortfolioExams([]);
          setPortfolioTasks([]);
          setPortfolioStudyLogs([]);
          setPortfolioProofs([]);
          setPortfolioMeetings([]);
          setPortfolioBranchEvaluations([]);
          setPortfolioXpTransactions([]);
          setPortfolioClaims([]);
          setNotificationsReady(true);
        }
        void loadCoachMessageThreads(studentIds, authUserId, authUserId).then(async (res) => {
          if (userRef.current?.id !== authUserId) return;
          if (!res.ok) {
            if (res.error) setMessageSyncError(res.error);
            return;
          }

          const knownIds = new Set(studentIds);
          const missingThreadIds = Object.keys(res.threads).filter(
            (sid) => isUuid(sid) && !knownIds.has(sid)
          );
          let mergedStudents = resolvedStudents;
          if (missingThreadIds.length > 0) {
            const extraProfiles = await loadStudentProfilesByIds(missingThreadIds);
            if (userRef.current?.id !== authUserId) return;
            if (extraProfiles.length > 0) {
              const seen = new Set(resolvedStudents.map((s) => s.id).filter(Boolean));
              mergedStudents = [
                ...resolvedStudents,
                ...extraProfiles.filter((p) => p.id && !seen.has(p.id)),
              ];
              setCoachStudents(mergedStudents);
            }
          }

          const mergedIds = mergedStudents
            .map((s) => s.id)
            .filter((id): id is string => Boolean(id));
          setCoachMessageThreads(res.threads);

          let nextChatId: string | null = null;
          if (preferredStudentId && mergedIds.includes(preferredStudentId)) {
            nextChatId = preferredStudentId;
          } else if (
            activeChatStudentIdRef.current &&
            mergedIds.includes(activeChatStudentIdRef.current)
          ) {
            nextChatId = activeChatStudentIdRef.current;
          } else {
            const unreadEntries = Object.entries(res.threads).filter(
              ([sid, info]) => mergedIds.includes(sid) && info.unreadCount > 0
            );
            if (unreadEntries.length > 0) {
              unreadEntries.sort((a, b) => {
                const ta = a[1].lastMessage?.created_at_iso
                  ? Date.parse(a[1].lastMessage.created_at_iso)
                  : 0;
                const tb = b[1].lastMessage?.created_at_iso
                  ? Date.parse(b[1].lastMessage.created_at_iso)
                  : 0;
                return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
              });
              nextChatId = unreadEntries[0][0];
            } else {
              nextChatId = pickMostRecentMessageStudentId(res.threads, mergedIds);
            }
          }

          activeChatStudentIdRef.current = nextChatId;
          setActiveChatStudentId(nextChatId);

          if (!nextChatId) {
            setMessages([]);
            setLoadingMessages(false);
            setMessageSyncError(null);
            return;
          }

          if (nextChatId === data.resolvedStudentId && Array.isArray(data.messages)) {
            setMessages(data.messages);
            setMessageSyncError(data.messagesError || null);
            setLoadingMessages(false);
            return;
          }

          setLoadingMessages(true);
          setMessages([]);
          void loadMessagesForStudent(nextChatId)
            .then((mRes) => {
              if (userRef.current?.id !== authUserId) return;
              if (activeChatStudentIdRef.current !== nextChatId) return;
              if (mRes.ok && mRes.messages) {
                setMessages(mRes.messages);
                setMessageSyncError(null);
              } else if (!mRes.ok && mRes.error) {
                setMessageSyncError(mRes.error);
              }
            })
            .finally(() => {
              if (activeChatStudentIdRef.current === nextChatId) {
                setLoadingMessages(false);
              }
            });
        });
      } else {
        setCoachMessageThreads({});
      }

      if (data.coachPatch) {
        const cp = data.coachPatch;
        setCoachProfile((prev) => ({ ...prev, ...cp, id: cp.id || prev.id }));
      }

      if (!data.studentPatch) {
        clearStudentAcademicStates({
          id: role === 'student' ? authUserId : '',
          coach_name: data.coachPatch?.full_name || 'Atanmış Koç Yok',
          coach_title: data.coachPatch?.title || 'Akademik Koç',
          coach_avatar: data.coachPatch?.avatar_url ?? '',
        });
        setNotificationsReady(true);
        return;
      }

      const sp = data.studentPatch;
      const hydratedLogs = data.studyLogs ?? [];
      const hydratedTx = data.xpTransactions ?? [];
      awardedActionKeysRef.current = new Set(hydratedTx.map((tx) => tx.action_key));

      const hydratedStreakEval = evaluateStudyStreakRewards({
        currentStreakDays: typeof sp.streak_days === 'number' ? sp.streak_days : 0,
        studyLogs: hydratedLogs,
        pomodoroSessions: [],
        currentAchievements: Array.isArray(sp.achievements) ? sp.achievements : [],
      });

      const nextXp = typeof sp.xp === 'number' ? sp.xp : 0;
      const nextLeagueXp = typeof sp.earned_xp_total === 'number' ? sp.earned_xp_total : 0;
      const nextWeeklyXp = typeof sp.weekly_xp === 'number' ? sp.weekly_xp : 0;
      const nextBlockedXp = typeof sp.blocked_xp === 'number' ? sp.blocked_xp : 0;
      spendableXpRef.current = nextXp;
      leagueXpRef.current = nextLeagueXp;
      weeklyXpRef.current = nextWeeklyXp;
      blockedXpRef.current = nextBlockedXp;
      setSpendableXp(nextXp);
      setLeagueXp(nextLeagueXp);
      setStudentState((prev) => ({
        ...prev,
        ...sp,
        xp: nextXp,
        earned_xp_total: nextLeagueXp,
        weekly_xp: nextWeeklyXp,
        blocked_xp: nextBlockedXp,
        gold: typeof sp.gold === 'number' ? sp.gold : 0,
        streak_days: hydratedStreakEval.effectiveStreak,
        achievements: hydratedStreakEval.mergedAchievements,
        id: sp.id || prev.id,
        coach_name: data.coachPatch?.full_name || prev.coach_name,
        coach_title: data.coachPatch?.title || prev.coach_title,
        coach_avatar: data.coachPatch?.avatar_url ?? prev.coach_avatar,
        hero_name: sp.hero_name ?? prev.hero_name,
        hero_avatar: sp.hero_avatar ?? prev.hero_avatar,
        leaderboard_visibility:
          sp.leaderboard_visibility ??
          sp.visibility?.leaderboard_mode ??
          prev.leaderboard_visibility,
      }));
      if (
        role === 'student' &&
        sp.hero_avatar &&
        typeof sp.hero_avatar === 'object' &&
        Object.keys(sp.hero_avatar).length > 0
      ) {
        const mergedHero = normalizeCharacterAppearance({
          ...sp.hero_avatar,
          ...(sp.hero_name ? { heroName: sp.hero_name } : {}),
        });
        setCharacterAppearance(mergedHero);
        setCosmetics({ frameId: mergedHero.frameId, titleId: mergedHero.titleId });
      }

      setExams(data.exams ?? []);
      setTasks(data.tasks ?? []);
      setStudyLogs(hydratedLogs);
      setHasMoreStudyLogs(Boolean(data.hasMoreStudyLogs));
      setLoadingMoreStudyLogs(false);
      setProofs(data.proofs ?? []);
      lastStudentHydrationRef.current = {
        studentId: sp.id || data.resolvedStudentId || preferredStudentId || authUserId,
        hydratedAt: Date.now(),
      };
      setPendingStorageCleanupsCount(getPendingStorageCleanups().length);
      setXpTransactions(hydratedTx);
      setXpLogs(
        hydratedTx
          .filter(
            (tx) => tx.source === 'koc_xp_ekleme' || tx.source === 'koc_xp_geri_alma'
          )
          .map((tx) => ({
            id: tx.id,
            student_id: sp.id || data.resolvedStudentId || preferredStudentId || authUserId,
            student_name: sp.full_name || 'Öğrenci',
            coach_id: data.coachPatch?.id || '',
            coach_name: data.coachPatch?.full_name || 'Akademik Koç',
            type: tx.source === 'koc_xp_geri_alma' || tx.amount < 0 ? 'revoke' : 'grant',
            amount: Math.abs(tx.amount),
            reason: tx.label
              .replace(/^Koç Ödül XP:\s*/i, '')
              .replace(/^Koç XP Geri Alma:\s*/i, ''),
            created_at: tx.created_at,
          }))
      );
      setRewards(data.rewards ?? []);
      setRewardsLoadError(data.rewardsError || null);
      const hydratedClaims = data.claims ?? [];
      knownClaimStatesRef.current = new Map(
        hydratedClaims.map((c) => [
          c.id,
          `${c.status}:${c.updated_at || c.requested_at || ''}:${c.coach_note || ''}`,
        ])
      );
      bellClaimsHydratedRef.current = true;
      setClaims(hydratedClaims);
      setParentMeetings(data.meetings ?? []);
      setBranchEvaluations(data.branchEvaluations ?? []);
      setDailyQuestions(data.dailyQuestions ?? []);
      setQuestionSubmissions(data.questionSubmissions ?? []);
      if (role !== 'coach') {
        const hydratedMsgs = data.messages ?? [];
        knownCoachMsgIdsRef.current = new Set(
          hydratedMsgs.filter((m) => m.sender_role === 'coach').map((m) => m.id)
        );
        bellMsgsHydratedRef.current = true;
        setMessages(hydratedMsgs);
        setMessageSyncError(data.messagesError || null);
        setNotificationsReady(true);
      }
    },
    [clearStudentAcademicStates]
  );

  const handleSelectCoachStudent = useCallback(
    (targetStudentId: string) => {
      const u = userRef.current;
      if (targetStudentId) {
        activeChatStudentIdRef.current = targetStudentId;
        setActiveChatStudentId(targetStudentId);
        setMessages([]);
        setLoadingMessages(Boolean(u && !u.isDemo && isUuid(targetStudentId)));
      }
      if (u && !u.isDemo && isUuid(u.id)) {
        void hydrateWorkspaceForUser(u.id, 'coach', targetStudentId);
      }
    },
    [hydrateWorkspaceForUser]
  );

  const handleSelectMessageThread = useCallback(
    (targetStudentId: string) => {
      if (!targetStudentId) return;
      setActiveChatStudentId(targetStudentId);
      activeChatStudentIdRef.current = targetStudentId;
      setMessageSyncError(null);

      const matched = coachStudentsRef.current.find((s) => s.id === targetStudentId);
      if (matched) {
        studentIdRef.current = targetStudentId;
        setStudentState((prev) => ({
          ...prev,
          id: targetStudentId,
          full_name: matched.full_name || prev.full_name,
          username: matched.username || prev.username,
          avatar_url: matched.avatar_url ?? prev.avatar_url,
          exam_type: matched.exam_type || prev.exam_type,
          ayt_field: matched.ayt_field ?? prev.ayt_field,
        }));
      }

      const u = userRef.current;
      if (!u || u.isDemo || !isUuid(targetStudentId)) {
        return;
      }

      setLoadingMessages(true);
      setMessages([]);
      void loadMessagesForStudent(targetStudentId)
        .then((res) => {
          if (activeChatStudentIdRef.current !== targetStudentId) return;
          if (res.ok && res.messages) {
            setMessages(res.messages);
            setMessageSyncError(null);
          } else if (!res.ok && res.error) {
            setMessageSyncError(res.error);
          }
        })
        .finally(() => {
          if (activeChatStudentIdRef.current === targetStudentId) {
            setLoadingMessages(false);
          }
        });
    },
    []
  );

  const handleRefreshPortfolioBundle = useCallback(async () => {
    if (!isRealAuthRef.current || activeRoleRef.current !== 'coach') return;
    const studentIds = coachStudentsRef.current
      .map((s) => s.id)
      .filter((id): id is string => Boolean(id && isUuid(id)));
    if (studentIds.length === 0) return;
    const expectedUserId = userRef.current?.id;
    const bundle = await loadCoachPortfolioBundle(studentIds);
    if (userRef.current?.id !== expectedUserId) return;
    setPortfolioExams(bundle.exams);
    setPortfolioTasks(bundle.tasks);
    setPortfolioStudyLogs(bundle.studyLogs);
    setPortfolioProofs(bundle.proofs);
    setPortfolioMeetings(bundle.meetings);
    setPortfolioBranchEvaluations(bundle.branchEvaluations);
    setPortfolioXpTransactions(bundle.xpTransactions);
    setPortfolioClaims(bundle.claims);
  }, []);

  const handleRefreshStudyLogs = useCallback(async () => {
    if (!isRealAuthRef.current) return;
    if (activeRoleRef.current === 'coach') {
      void handleRefreshPortfolioBundle();
    }
    if (!isUuid(studentIdRef.current)) return;
    const res = await loadStudentStudyLogsAndProofs(studentIdRef.current);
    if (res.ok) {
      lastStudentHydrationRef.current = {
        studentId: studentIdRef.current,
        hydratedAt: Date.now(),
      };
      if (res.studyLogs) setStudyLogs(res.studyLogs);
      if (res.proofs) setProofs(res.proofs);
      if (typeof res.hasMoreStudyLogs === 'boolean') {
        setHasMoreStudyLogs(res.hasMoreStudyLogs);
      }
    }
  }, [handleRefreshPortfolioBundle]);

  const handleRefreshMessages = useCallback(async () => {
    if (!isRealAuthRef.current || refreshMessagesInFlightRef.current) return;
    const requestedStudentId =
      activeRoleRef.current === 'student'
        ? userRef.current?.id || studentIdRef.current
        : activeChatStudentIdRef.current;

    refreshMessagesInFlightRef.current = true;
    try {
      if (requestedStudentId && isUuid(requestedStudentId)) {
        const res = await loadMessagesForStudent(requestedStudentId);
        const currentStudentId =
          activeRoleRef.current === 'student'
            ? userRef.current?.id || studentIdRef.current
            : activeChatStudentIdRef.current;

        if (currentStudentId === requestedStudentId) {
          if (res.ok && res.messages) {
            let syncedMessages: CoachMessage[] = [];
            setMessages((prev) => {
              syncedMessages = sendingMessageLockRef.current
                ? deduplicateAndSortMessages([...res.messages!, ...prev])
                : deduplicateAndSortMessages(res.messages!);
              return syncedMessages;
            });
            setMessageSyncError(null);
            if (activeRoleRef.current === 'coach') {
              const unreadCount = syncedMessages.filter((m) =>
                isIncomingUnreadMessage(m, 'coach', userRef.current?.id)
              ).length;
              const lastMessage = syncedMessages[syncedMessages.length - 1];
              setCoachMessageThreads((prev) => ({
                ...prev,
                [requestedStudentId]: { unreadCount, lastMessage },
              }));
            }
          } else if (!res.ok && res.error) {
            setMessageSyncError(res.error);
          }
        }
      }
      if (activeRoleRef.current === 'coach') {
        const ids = coachStudentsRef.current
          .map((s) => s.id)
          .filter((id): id is string => Boolean(id));
        const coachUid = userRef.current?.id;
        if (ids.length > 0 || (coachUid && isUuid(coachUid))) {
          const threadsRes = await loadCoachMessageThreads(ids, coachUid, coachUid);
          if (threadsRes.ok) {
            const knownIds = new Set(ids);
            const missingIds = Object.keys(threadsRes.threads).filter(
              (sid) => isUuid(sid) && !knownIds.has(sid)
            );
            if (missingIds.length > 0) {
              const extra = await loadStudentProfilesByIds(missingIds);
              if (extra.length > 0) {
                setCoachStudents((prev) => {
                  const seen = new Set(prev.map((s) => s.id).filter(Boolean));
                  return [...prev, ...extra.filter((p) => p.id && !seen.has(p.id))];
                });
              }
            }
            setCoachMessageThreads(threadsRes.threads);
          } else if (threadsRes.error) {
            setMessageSyncError(threadsRes.error);
          }
        }
      }
    } finally {
      refreshMessagesInFlightRef.current = false;
    }
  }, []);

  const handleLoadMoreStudyLogs = useCallback(async () => {
    if (!isRealAuthRef.current || !isUuid(studentIdRef.current)) return;
    if (loadingMoreStudyLogs || !hasMoreStudyLogs || studyLogs.length === 0) return;

    let oldestCreatedAt = '';
    for (const item of studyLogs) {
      if (item.created_at && (!oldestCreatedAt || item.created_at < oldestCreatedAt)) {
        oldestCreatedAt = item.created_at;
      }
    }
    if (!oldestCreatedAt) {
      setHasMoreStudyLogs(false);
      return;
    }

    setLoadingMoreStudyLogs(true);
    try {
      const res = await loadMoreStudentStudyLogs(studentIdRef.current, oldestCreatedAt, 50);
      if (res.ok && res.studyLogs) {
        setStudyLogs((prev) => {
          const existingIds = new Set(prev.map((l) => l.id));
          const additions = res.studyLogs!.filter((l) => !existingIds.has(l.id));
          return [...prev, ...additions];
        });
        setHasMoreStudyLogs(Boolean(res.hasMore));
      }
    } finally {
      setLoadingMoreStudyLogs(false);
    }
  }, [loadingMoreStudyLogs, hasMoreStudyLogs, studyLogs]);

  const handleRetryPendingCleanups = useCallback(async () => {
    await retryPendingStorageCleanups();
    setPendingStorageCleanupsCount(getPendingStorageCleanups().length);
  }, []);

  const refreshCommercial = useCallback(
    async (targetUser?: any, targetRole?: UserRole): Promise<CommercialStateSnapshot | null> => {
      const u = targetUser ?? userRef.current;
      const r = targetRole ?? activeRoleRef.current;
      if (!u || u.isDemo || !isUuid(u.id)) {
        setCommercial((prev) => ({
          ...prev,
          isSuperAdmin: false,
          isSuspended: false,
          subscription: null,
          linkedCoachCoverage: null,
          myPaymentRequests: [],
          leagueSeasonConfig: DEFAULT_LEAGUE_SEASON_CONFIG,
          xpEconomyConfig: DEFAULT_XP_ECONOMY_CONFIG,
          gameWorldConfig: DEFAULT_GAME_WORLD_CONFIG,
          adminPaymentRequests: [],
          adminNotifications: [],
          adminProfiles: [],
          adminSubscriptions: [],
          adminAuditLogs: [],
          adminXpTransactions: [],
          adminXpTransactionsError: null,
        }));
        setResolvingAdminSession(false);
        return null;
      }
      const next = await loadCommercialState(u, r);
      setCommercial(next);
      if (next.isSuperAdmin && !u?.isDemo) {
        setActiveTab('super-admin');
      }
      setResolvingAdminSession(false);
      return next;
    },
    []
  );

  const effectivePlan = useMemo(
    () => resolveEffectivePlan(commercial.subscription, commercial.plans, activeRole),
    [commercial.subscription, commercial.plans, activeRole]
  );

  const guardFeature = useCallback(
    (featureKey: FeatureKey, currentUsage?: number): boolean => {
      const res = checkFeatureAccess({
        subscription: commercial.subscription,
        plans: commercial.plans,
        entitlements: commercial.entitlements,
        role: activeRole,
        featureKey,
        currentUsage,
        isSuperAdmin: commercial.isSuperAdmin && !user?.isDemo,
        linkedCoachCoverage: commercial.linkedCoachCoverage,
        userId: user?.id,
        userOverrides: commercial.userFeatureOverrides,
      });
      if (!res.allowed) {
        setUpgradeModalAccess(res);
        return false;
      }
      return true;
    },
    [commercial, activeRole, user]
  );

  const pomodoroAdvancedAccess = useMemo(
    () =>
      checkFeatureAccess({
        subscription: commercial.subscription,
        plans: commercial.plans,
        entitlements: commercial.entitlements,
        role: activeRole,
        featureKey: 'student.pomodoro_advanced_stats',
        isSuperAdmin: commercial.isSuperAdmin && !user?.isDemo,
        linkedCoachCoverage: commercial.linkedCoachCoverage,
        userId: user?.id,
        userOverrides: commercial.userFeatureOverrides,
      }),
    [commercial, activeRole, user]
  );

  const heroChatAccess = useMemo(
    () =>
      checkFeatureAccess({
        subscription: commercial.subscription,
        plans: commercial.plans,
        entitlements: commercial.entitlements,
        role: activeRole,
        featureKey: 'student.ai_companion_chat',
        isSuperAdmin: commercial.isSuperAdmin && !user?.isDemo,
        linkedCoachCoverage: commercial.linkedCoachCoverage,
        userId: user?.id,
        userOverrides: commercial.userFeatureOverrides,
      }),
    [commercial, activeRole, user]
  );

  const heroChatDailyLimit = useMemo(() => {
    if (commercial.isSuperAdmin && !user?.isDemo) return null;
    if (typeof heroChatAccess.limit === 'number') return heroChatAccess.limit;
    return getAiDailyLimitForPlan(effectivePlan.plan.plan_key, 'student', false);
  }, [commercial.isSuperAdmin, user?.isDemo, heroChatAccess.limit, effectivePlan.plan.plan_key]);

  const heroChatQuotaStatus = useMemo(() => {
    void heroChatQuotaTick;
    return getAiDailyQuotaStatus({
      userId: user?.id || student.id || 'student',
      role: 'student',
      subscription: commercial.subscription,
      plans: commercial.plans,
      isSuperAdmin: commercial.isSuperAdmin && !user?.isDemo,
      explicitDailyLimit: heroChatDailyLimit,
    });
  }, [heroChatQuotaTick, user?.id, user?.isDemo, student.id, commercial.subscription, commercial.plans, commercial.isSuperAdmin, heroChatDailyLimit]);

  const navigateTo = useCallback((target: ActiveTab) => {
    const role = activeRoleRef.current;
    switch (target) {
      case 'super-admin':
        if (isSuperAdminRef.current || isVerifiedSuperAdminSession(userRef.current)) {
          setActiveTab('super-admin');
        }
        break;
      case 'koc-paneli':
      case 'mesajlar-frekans':
      case 'paket-profil':
        if (role === 'coach') {
          setActiveTab(target);
        }
        break;
      case 'genel-bakis':
      case 'calisma-odak':
      case 'deneme-gelisim':
      case 'ligler':
      case 'hesap-paketler':
      case 'oyun-dunyasi':
      case 'kahraman-merkezi':
      case 'karakterim':
      case 'karakter-atolyesi':
      case 'krallik-haritasi':
      case 'gorev-maceralar':
      case 'kuzgun-arena':
      case 'envanterim':
      case 'odul-sandiklarim':
      case 'rozetler-basarilar':
      case 'xp-cuzdanim':
      case 'islem-gecmisim':
        if (role === 'student') {
          setActiveTab(target);
        }
        break;
      case 'odul-magazasi':
      case 'lig-oduller':
        if (role === 'student') {
          setRewardViewMode('catalog');
          setActiveTab('odul-magazasi');
        }
        break;
      case 'odul-taleplerim':
        if (role === 'student') {
          setRewardViewMode('my-claims');
          setActiveTab('odul-magazasi');
        }
        break;
      case 'mesajlasma':
      case 'koc-mesajlasma':
      case 'frekans-koc':
        if (role === 'coach') {
          setSocialSubTab('messages');
          setActiveTab('mesajlar-frekans');
        } else {
          setActiveTab('mesajlasma');
        }
        break;
      case 'frekans':
      case 'frekans-co':
        if (role === 'coach') {
          setSocialSubTab('frekans');
          setActiveTab('mesajlar-frekans');
        } else {
          setActiveTab('frekans');
        }
        break;
      case 'calisma-kaydi':
        if (role === 'student') {
          setStudentStudySubTab('logs');
          setActiveTab('calisma-odak');
        }
        break;
      case 'calisma-kanitlarim':
        if (role === 'student') {
          setStudentStudySubTab('proofs');
          setActiveTab('calisma-odak');
        }
        break;
      case 'calisma-programim':
        if (role === 'student') {
          setStudentStudySubTab('program');
          setActiveTab('calisma-odak');
        }
        break;
      case 'gorevlerim':
        if (role === 'student') {
          setStudentStudySubTab('tasks');
          setActiveTab('calisma-odak');
        }
        break;
      case 'odak-odasi':
        if (role === 'student') {
          setActiveTab('odak-odasi');
        }
        break;
      case 'deneme-merkezi':
        if (role === 'student') {
          setStudentExamSubTab('exams');
          setActiveTab('deneme-gelisim');
        }
        break;
      case 'gelisim-raporum':
        if (role === 'student') {
          setStudentExamSubTab('development');
          setActiveTab('deneme-gelisim');
        }
        break;
      case 'profilim':
        setAccountSubTab('profile');
        setActiveTab(role === 'coach' ? 'paket-profil' : 'hesap-paketler');
        break;
      case 'paketlerim':
        setAccountSubTab('packages');
        setActiveTab(role === 'coach' ? 'paket-profil' : 'hesap-paketler');
        break;
    }
  }, []);

  const restoreNavForRole = useCallback((role: UserRole) => {
    const saved = loadSavedNavState();
    if (saved && saved.role === role) {
      if (saved.studentStudySubTab) setStudentStudySubTab(saved.studentStudySubTab);
      if (saved.studentExamSubTab) setStudentExamSubTab(saved.studentExamSubTab);
      if (saved.rewardViewMode) setRewardViewMode(saved.rewardViewMode);
      if (saved.socialSubTab) setSocialSubTab(saved.socialSubTab);
      if (saved.accountSubTab) setAccountSubTab(saved.accountSubTab);
      if (role === 'coach' && saved.activeTab && COACH_CENTER_TABS.has(saved.activeTab)) {
        setActiveTab(saved.activeTab);
        if (saved.coachSection) setCoachSection(saved.coachSection);
        return;
      }
      if (role === 'student' && saved.activeTab && STUDENT_CENTER_TABS.has(saved.activeTab)) {
        setActiveTab(saved.activeTab);
        return;
      }
    }
    const defaultStudentTab: ActiveTab =
      commercial.gameWorldConfig?.themeAndMotion?.studentDefaultHomeMode === 'compact_classic'
        ? 'genel-bakis'
        : 'oyun-dunyasi';
    setActiveTab(role === 'coach' ? 'koc-paneli' : defaultStudentTab);
    if (role === 'coach') {
      setCoachSection('kontrol');
    }
  }, [commercial.gameWorldConfig?.themeAndMotion?.studentDefaultHomeMode]);

  useEffect(() => {
    if (!user || resolvingAdminSession || commercial.isSuperAdmin) return;
    try {
      const payload: SavedNavState = {
        role: activeRole,
        activeTab,
        coachSection,
        studentStudySubTab,
        studentExamSubTab,
        rewardViewMode,
        socialSubTab,
        accountSubTab,
      };
      localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    user,
    resolvingAdminSession,
    commercial.isSuperAdmin,
    activeRole,
    activeTab,
    coachSection,
    studentStudySubTab,
    studentExamSubTab,
    rewardViewMode,
    socialSubTab,
    accountSubTab,
  ]);

  useEffect(() => {
    let mounted = true;
    checkSupabaseCapabilities().then((rep) => {
      if (mounted) setCapabilities(rep);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        userRef.current = session.user;
        setUser(session.user);
        const meta = session.user.user_metadata || {};
        const resolvedRole: UserRole = meta.role === 'coach' ? 'coach' : 'student';
        activeRoleRef.current = resolvedRole;
        setActiveRole(resolvedRole);

        const immediateSuperAdmin = isVerifiedSuperAdminSession(session.user);
        const potentialSuperAdmin = isPotentialSuperAdminUser(session.user);
        if (immediateSuperAdmin || potentialSuperAdmin) {
          setActiveTab('super-admin');
          if (!immediateSuperAdmin) {
            setResolvingAdminSession(true);
          }
        } else {
          restoreNavForRole(resolvedRole);
        }

        setCoachStudents([]);
        if (resolvedRole === 'coach') {
          setCoachProfile(
            createEmptyCoachProfile({
              id: session.user.id || '',
              email: session.user.email || '',
              full_name: meta.full_name || session.user.email?.split('@')[0] || 'Akademik Koç',
              username: meta.username || undefined,
              title: meta.title || 'Akademik Koç',
              avatar_url: meta.avatar_url ?? '',
              bio: meta.bio ?? '',
              education: meta.education ?? '',
              working_hours: meta.working_hours ?? '',
              specialties: Array.isArray(meta.specialties) ? meta.specialties : [],
            })
          );
          clearStudentAcademicStates({
            coach_name: meta.full_name || 'Akademik Koç',
            coach_title: meta.title || 'Akademik Koç',
            coach_avatar: meta.avatar_url ?? '',
          });
        } else {
          setCoachProfile(createEmptyCoachProfile());
          clearStudentAcademicStates({
            id: session.user.id || '',
            email: session.user.email || '',
            full_name: meta.full_name || session.user.email?.split('@')[0] || 'Öğrenci',
            username: meta.username || session.user.email?.split('@')[0] || 'ogrenci',
            bio: meta.bio ?? '',
            exam_type: meta.exam_type || 'YKS',
            ayt_field: meta.ayt_field || undefined,
            target_university: meta.target_university ?? '',
            target_department: meta.target_department ?? '',
            target_score: meta.target_score ?? '',
            avatar_url: meta.avatar_url ?? '',
            cover_url: meta.cover_url ?? '',
            visibility: meta.visibility ?? {
              show_target: true,
              show_stats: true,
              show_activity_on_frekans: false,
            },
            hero_name: typeof meta.hero_name === 'string' ? meta.hero_name : undefined,
            hero_avatar:
              meta.hero_avatar && typeof meta.hero_avatar === 'object'
                ? (meta.hero_avatar as CharacterAppearanceConfig)
                : meta.mahfaza_character && typeof meta.mahfaza_character === 'object'
                ? (meta.mahfaza_character as CharacterAppearanceConfig)
                : undefined,
            leaderboard_visibility:
              meta.leaderboard_visibility ||
              meta.visibility?.leaderboard_mode ||
              (meta.visibility?.show_stats === false ? 'hidden' : 'hero_and_name'),
          });
        }
        if (isUuid(session.user.id)) {
          void hydrateWorkspaceForUser(session.user.id, resolvedRole);
          void refreshCommercial(session.user, resolvedRole).then((next) => {
            if (mounted && next && !next.isSuperAdmin && (immediateSuperAdmin || potentialSuperAdmin)) {
              const mode = next.gameWorldConfig?.themeAndMotion?.studentDefaultHomeMode;
              setActiveTab(
                resolvedRole === 'coach'
                  ? 'koc-paneli'
                  : mode === 'compact_classic'
                  ? 'genel-bakis'
                  : 'oyun-dunyasi'
              );
            }
          });
        }
      } else {
        const persistedDemo = loadDemoWorkspace();
        if (persistedDemo) {
          userRef.current = persistedDemo.user;
          activeRoleRef.current = persistedDemo.role;
          spendableXpRef.current = persistedDemo.spendableXp;
          leagueXpRef.current = persistedDemo.leagueXp;
          weeklyXpRef.current = persistedDemo.student.weekly_xp;
          blockedXpRef.current = persistedDemo.student.blocked_xp;
          setUser(persistedDemo.user);
          setActiveRole(persistedDemo.role);
          restoreNavForRole(persistedDemo.role);
          setStudentState(persistedDemo.student);
          setCoachProfile(persistedDemo.coachProfile);
          setCoachStudents(persistedDemo.role === 'coach' ? [persistedDemo.student] : []);
          setSpendableXp(persistedDemo.spendableXp);
          setLeagueXp(persistedDemo.leagueXp);
          setTasks(persistedDemo.tasks);
          setExams(persistedDemo.exams);
          setStudyLogs(persistedDemo.studyLogs);
          setProofs(persistedDemo.proofs);
          setPomodoroSessions(persistedDemo.pomodoroSessions);
          setRewards(persistedDemo.rewards);
          knownClaimStatesRef.current = new Map(
            (persistedDemo.claims || []).map((c) => [
              c.id,
              `${c.status}:${c.updated_at || c.requested_at || ''}:${c.coach_note || ''}`,
            ])
          );
          bellClaimsHydratedRef.current = true;
          setClaims(persistedDemo.claims);
          setBranchEvaluations(persistedDemo.branchEvaluations);
          setParentMeetings(persistedDemo.parentMeetings);
          setCoachEvaluation(persistedDemo.coachEvaluation);
          setStudentSelfEvaluation(persistedDemo.studentSelfEvaluation);
          setXpTransactions(persistedDemo.xpTransactions);
          setDailyQuestions(persistedDemo.dailyQuestions);
          setQuestionSubmissions(persistedDemo.questionSubmissions);
          setXpLogs(persistedDemo.xpLogs);
          knownCoachMsgIdsRef.current = new Set(
            (persistedDemo.messages || [])
              .filter((m) => m.sender_role === 'coach')
              .map((m) => m.id)
          );
          bellMsgsHydratedRef.current = true;
          setMessages(persistedDemo.messages);
          if (persistedDemo.characterAppearance) {
            const normChar = normalizeCharacterAppearance(persistedDemo.characterAppearance);
            setCharacterAppearance(normChar);
            setCosmetics({ frameId: normChar.frameId, titleId: normChar.titleId });
          }
          setPortfolioClaims(persistedDemo.role === 'coach' ? persistedDemo.claims || [] : []);
          setNotificationsReady(true);
          awardedActionKeysRef.current = new Set(
            persistedDemo.xpTransactions.map((tx) => tx.action_key)
          );
        }
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT') {
        if (!userRef.current?.isDemo) {
          userRef.current = null;
          setUser(null);
        }
        return;
      }
      if (session?.user) {
        if (userRef.current?.id !== session.user.id || event === 'USER_UPDATED') {
          userRef.current = session.user;
          setUser(session.user);
        }
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [clearStudentAcademicStates, hydrateWorkspaceForUser, refreshCommercial, restoreNavForRole]);

  const appendXpReward = useCallback(
    (
      actionKey: string,
      source: XpTransaction['source'],
      label: string,
      amount: number,
      options?: {
        targetStudentId?: string;
        eventKey?: RealXpEventKey;
        relatedEntityType?: XpTransaction['related_entity_type'];
        relatedEntityId?: string;
        seasonPoints?: number;
      }
    ) => {
      const effectiveStudentId = options?.targetStudentId || studentIdRef.current;
      if (!effectiveStudentId) return;
      const isSelectedStudent = effectiveStudentId === studentIdRef.current;

      if (isSelectedStudent && awardedActionKeysRef.current.has(actionKey)) return;
      if (
        portfolioXpTransactionsRef.current.some(
          (tx) =>
            tx.action_key === actionKey &&
            (!tx.user_id || tx.user_id === effectiveStudentId)
        )
      ) {
        return;
      }

      // Entity-level idempotency: prevent repeat XP on same verified study_log / exam / proof / task
      if (options?.relatedEntityType && options?.relatedEntityId) {
        const alreadyAwardedForEntity = [
          ...(isSelectedStudent ? xpTransactionsRef.current : []),
          ...portfolioXpTransactionsRef.current,
        ].some(
          (tx) =>
            tx.amount > 0 &&
            (!tx.user_id || tx.user_id === effectiveStudentId) &&
            tx.related_entity_type === options.relatedEntityType &&
            tx.related_entity_id === options.relatedEntityId &&
            (!options.eventKey || !tx.event_key || tx.event_key === options.eventKey)
        );
        if (alreadyAwardedForEntity) return;
      }

      const economy = normalizeXpEconomyConfig(
        commercialRef.current.xpEconomyConfig || DEFAULT_XP_ECONOMY_CONFIG
      );
      const gameWorld = normalizeGameWorldConfig(
        commercialRef.current.gameWorldConfig || DEFAULT_GAME_WORLD_CONFIG
      );
      const matchedRule = options?.eventKey
        ? getXpRuleByEventKey(economy, options.eventKey)
        : undefined;

      let effectiveAmount = Math.round(amount);
      if (matchedRule) {
        if (!matchedRule.active) return;
        const studentTxHistory = isSelectedStudent
          ? xpTransactionsRef.current
          : portfolioXpTransactionsRef.current.filter(
              (tx) => tx.user_id === effectiveStudentId
            );
        const eligibility = checkXpRuleEligibility(matchedRule, studentTxHistory);
        if (!eligibility.eligible) return;
        effectiveAmount = Math.round(eligibility.effectiveAmount || matchedRule.xpAmount);
      }
      if (effectiveAmount <= 0) return;

      const effectiveSeasonPoints = matchedRule
        ? Math.max(0, Math.round(matchedRule.seasonPoints ?? matchedRule.xpAmount))
        : Math.max(0, Math.round(options?.seasonPoints ?? effectiveAmount));

      if (isSelectedStudent) {
        awardedActionKeysRef.current.add(actionKey);
      }

      const targetProfile = coachStudentsRef.current.find(
        (cs) => cs.id === effectiveStudentId
      );
      const baseBalance = isSelectedStudent
        ? spendableXpRef.current
        : Number(targetProfile?.xp ?? 0);
      const baseLeague = isSelectedStudent
        ? leagueXpRef.current
        : Number(targetProfile?.earned_xp_total ?? 0);
      const baseWeekly = isSelectedStudent
        ? weeklyXpRef.current
        : Number(targetProfile?.weekly_xp ?? 0);

      const nextBalance = baseBalance + effectiveAmount;
      const nextLeague = baseLeague + effectiveAmount;
      const nextWeekly = baseWeekly + effectiveSeasonPoints;
      const leagueList = normalizeLeagueSeasonConfig(commercialRef.current.leagueSeasonConfig).leagues;
      const prevStage = resolveLeagueForXp(baseLeague, leagueList);
      const nextStage = resolveLeagueForXp(nextLeague, leagueList);
      const resolvedLeagueName = nextStage.name;
      const prevLevel = computeAcademicLevel(baseLeague).level;
      const nextLevel = computeAcademicLevel(nextLeague).level;

      if (isSelectedStudent) {
        spendableXpRef.current = nextBalance;
        leagueXpRef.current = nextLeague;
        weeklyXpRef.current = nextWeekly;
        setSpendableXp((prev) => prev + effectiveAmount);
        setLeagueXp((prev) => prev + effectiveAmount);
        setStudentState((s) => ({
          ...s,
          weekly_xp: s.weekly_xp + effectiveSeasonPoints,
          league: resolvedLeagueName,
        }));

        if (
          activeRoleRef.current === 'student' &&
          gameWorld.themeAndMotion.animationIntensity !== 'off'
        ) {
          if (
            gameWorld.notifications.onLeaguePromotion &&
            nextStage.id !== prevStage.id &&
            nextStage.sortOrder > prevStage.sortOrder
          ) {
            setCelebrationModal({
              id: `cel-${Date.now()}`,
              type: 'league',
              title: `${nextStage.name} Ligine Terfi Ettin!`,
              subtitle: `${nextStage.worldTitle} kapısı açıldı. Yeni arma profilinde yerini aldı.`,
              leagueName: nextStage.name,
              accentColor: nextStage.accentColor,
            });
          } else if (gameWorld.notifications.onLevelUp && nextLevel > prevLevel) {
            setCelebrationModal({
              id: `cel-${Date.now()}`,
              type: 'level',
              title: `Seviye ${nextLevel} Ulaşıldı!`,
              subtitle: `Kalıcı XP birikimin ${nextLeague} XP oldu. Akademik rütben yükseldi.`,
              levelNumber: nextLevel,
              leagueName: nextStage.name,
              accentColor: nextStage.accentColor,
            });
          }
        }
      }

      setCoachStudents((prev) =>
        prev.map((cs) =>
          cs.id === effectiveStudentId
            ? {
                ...cs,
                xp: nextBalance,
                earned_xp_total: nextLeague,
                weekly_xp: nextWeekly,
                league: resolvedLeagueName,
              }
            : cs
        )
      );

      const newTx: XpTransaction = {
        id: `xp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: effectiveStudentId,
        action_key: actionKey,
        source,
        label,
        amount: effectiveAmount,
        season_points: effectiveSeasonPoints,
        created_at: new Date().toISOString(),
        actor_id:
          activeRoleRef.current === 'coach'
            ? coachIdRef.current || userRef.current?.id
            : effectiveStudentId,
        actor_name:
          activeRoleRef.current === 'coach'
            ? coachProfile.full_name || 'Akademik Koç'
            : targetProfile?.full_name || student.full_name,
        actor_role: activeRoleRef.current === 'coach' ? 'coach' : 'system',
        event_key: options?.eventKey,
        rule_id: matchedRule?.id,
        related_entity_type: options?.relatedEntityType,
        related_entity_id: options?.relatedEntityId,
      };

      if (isSelectedStudent) {
        setXpTransactions((prev) => {
          if (prev.some((tx) => tx.action_key === actionKey)) {
            return prev;
          }
          return [newTx, ...prev];
        });
      }
      setPortfolioXpTransactions((prev) => {
        if (
          prev.some(
            (tx) =>
              tx.action_key === actionKey &&
              (!tx.user_id || tx.user_id === effectiveStudentId)
          )
        ) {
          return prev;
        }
        return [newTx, ...prev];
      });

      triggerXpToast(effectiveAmount, label, nextBalance);

      if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
        void (async () => {
          const res = await awardVerifiedAcademicXpAtomic({
            studentId: effectiveStudentId,
            actionKey,
            source,
            label,
            amount: effectiveAmount,
            seasonPoints: effectiveSeasonPoints,
            eventKey: options?.eventKey,
            relatedEntityType: options?.relatedEntityType,
            relatedEntityId: options?.relatedEntityId,
            ruleId: matchedRule?.id,
            nextLeague: resolvedLeagueName,
          });
          if (res.rpcMissing) {
            await persistXpTransaction(effectiveStudentId, newTx);
            await persistProfileXpBalances(effectiveStudentId, {
              xp: nextBalance,
              earned_xp_total: nextLeague,
              weekly_xp: nextWeekly,
              league: resolvedLeagueName,
            });
            return;
          }
          if (!res.ok || res.idempotentReplay) {
            const rollbackXp = typeof res.postXp === 'number' ? res.postXp : baseBalance;
            const rollbackEarned =
              typeof res.postEarnedXp === 'number' ? res.postEarnedXp : baseLeague;
            const rollbackWeekly =
              typeof res.postWeeklyXp === 'number' ? res.postWeeklyXp : baseWeekly;
            if (isSelectedStudent) {
              spendableXpRef.current = rollbackXp;
              leagueXpRef.current = rollbackEarned;
              weeklyXpRef.current = rollbackWeekly;
              setSpendableXp(rollbackXp);
              setLeagueXp(rollbackEarned);
              setStudentState((s) => ({
                ...s,
                weekly_xp: rollbackWeekly,
                league: prevStage.name,
              }));
              setXpTransactions((prev) => prev.filter((t) => t.action_key !== actionKey));
            }
            setCoachStudents((prev) =>
              prev.map((cs) =>
                cs.id === effectiveStudentId
                  ? {
                      ...cs,
                      xp: rollbackXp,
                      earned_xp_total: rollbackEarned,
                      weekly_xp: rollbackWeekly,
                      league: prevStage.name,
                    }
                  : cs
              )
            );
            setPortfolioXpTransactions((prev) => prev.filter((t) => t.action_key !== actionKey));
            return;
          }
          if (
            typeof res.postXp === 'number' &&
            typeof res.postEarnedXp === 'number' &&
            typeof res.postWeeklyXp === 'number'
          ) {
            const serverLeagueName = resolveLeagueForXp(res.postEarnedXp, leagueList).name;
            if (isSelectedStudent) {
              spendableXpRef.current = res.postXp;
              leagueXpRef.current = res.postEarnedXp;
              weeklyXpRef.current = res.postWeeklyXp;
              setSpendableXp(res.postXp);
              setLeagueXp(res.postEarnedXp);
              setStudentState((s) => ({
                ...s,
                weekly_xp: res.postWeeklyXp!,
                league: serverLeagueName,
              }));
            }
            setCoachStudents((prev) =>
              prev.map((cs) =>
                cs.id === effectiveStudentId
                  ? {
                      ...cs,
                      xp: res.postXp!,
                      earned_xp_total: res.postEarnedXp!,
                      weekly_xp: res.postWeeklyXp!,
                      league: serverLeagueName,
                    }
                  : cs
              )
            );
          }
        })();
      }
    },
    [coachProfile.full_name, student.full_name, triggerXpToast]
  );

  const handleLoginSuccess = (authUser: any, role?: UserRole) => {
    setUser(authUser);
    const meta = authUser?.user_metadata || {};
    const nextRole: UserRole = role || (meta.role === 'coach' ? 'coach' : 'student');
    activeRoleRef.current = nextRole;
    setActiveRole(nextRole);
    setActiveAdminModule('overview');

    const immediateSuperAdmin = isVerifiedSuperAdminSession(authUser);
    const potentialSuperAdmin = isPotentialSuperAdminUser(authUser);
    if (immediateSuperAdmin || potentialSuperAdmin) {
      setActiveTab('super-admin');
      if (!immediateSuperAdmin) {
        setResolvingAdminSession(true);
      }
    } else {
      const mode = commercial.gameWorldConfig?.themeAndMotion?.studentDefaultHomeMode;
      const defaultStudentTab: ActiveTab =
        mode === 'compact_classic' ? 'genel-bakis' : 'oyun-dunyasi';
      setActiveTab(nextRole === 'coach' ? 'koc-paneli' : defaultStudentTab);
      setCoachSection('kontrol');
      setSocialSubTab(nextRole === 'coach' ? 'messages' : 'frekans');
      setAccountSubTab(nextRole === 'coach' ? 'packages' : 'profile');
    }

    if (authUser?.isDemo) {
      isRealAuthRef.current = false;
      applyDemoWorkspaceSeed(nextRole);
      void refreshCommercial(authUser, nextRole);
      return;
    }

    setCoachStudents([]);
    if (nextRole === 'student') {
      setCoachProfile(createEmptyCoachProfile());
      clearStudentAcademicStates({
        id: authUser.id || '',
        full_name: meta.full_name || authUser.email?.split('@')[0] || 'Öğrenci',
        username: meta.username || authUser.email?.split('@')[0] || 'ogrenci',
        email: authUser.email || '',
        exam_type: meta.exam_type || 'YKS',
        ayt_field: meta.ayt_field || undefined,
      });
    } else {
      setCoachProfile(
        createEmptyCoachProfile({
          id: authUser.id || '',
          email: authUser.email || '',
          full_name: meta.full_name || authUser.email?.split('@')[0] || 'Akademik Koç',
          username: meta.username || undefined,
          title: meta.title || 'Akademik Koç',
          avatar_url: meta.avatar_url ?? '',
          bio: meta.bio ?? '',
          education: meta.education ?? '',
          working_hours: meta.working_hours ?? '',
          specialties: Array.isArray(meta.specialties) ? meta.specialties : [],
        })
      );
      clearStudentAcademicStates({
        coach_name: meta.full_name || 'Akademik Koç',
        coach_title: meta.title || 'Akademik Koç',
        coach_avatar: meta.avatar_url ?? '',
      });
    }

    if (isUuid(authUser?.id)) {
      isRealAuthRef.current = true;
      void hydrateWorkspaceForUser(authUser.id, nextRole);
      void refreshCommercial(authUser, nextRole).then((next) => {
        if (next && !next.isSuperAdmin && (immediateSuperAdmin || potentialSuperAdmin)) {
          const mode = next.gameWorldConfig?.themeAndMotion?.studentDefaultHomeMode;
          setActiveTab(
            nextRole === 'coach'
              ? 'koc-paneli'
              : mode === 'compact_classic'
              ? 'genel-bakis'
              : 'oyun-dunyasi'
          );
        }
      });
    } else {
      isRealAuthRef.current = false;
      void refreshCommercial(authUser, nextRole);
    }
  };

  const handleQuickDemo = (demoRole: UserRole) => {
    if (demoRole === 'coach') {
      handleLoginSuccess(
        {
          id: 'demo-coach-01',
          email: 'ahmet.koc@mahfaza.co',
          isDemo: true,
          user_metadata: { full_name: 'Ahmet Hoca', role: 'coach' },
        },
        'coach'
      );
    } else {
      handleLoginSuccess(
        {
          id: 'demo-student-01',
          email: 'zeynep.yilmaz@mahfaza.co',
          isDemo: true,
          user_metadata: { full_name: 'Zeynep Yılmaz', exam_type: 'YKS', role: 'student' },
        },
        'student'
      );
    }
  };

  // Isolated Demo LocalStorage Persistence (never touches Supabase tables)
  useEffect(() => {
    if (!user?.isDemo) return;
    saveDemoWorkspace({
      active: true,
      role: activeRole,
      user,
      student,
      coachProfile,
      spendableXp,
      leagueXp,
      tasks,
      exams,
      studyLogs,
      proofs,
      pomodoroSessions,
      rewards,
      claims,
      branchEvaluations,
      parentMeetings,
      coachEvaluation,
      studentSelfEvaluation,
      xpTransactions,
      dailyQuestions,
      questionSubmissions,
      xpLogs,
      messages,
      characterAppearance,
      updatedAt: new Date().toISOString(),
    });
  }, [
    user,
    activeRole,
    student,
    coachProfile,
    spendableXp,
    leagueXp,
    tasks,
    exams,
    studyLogs,
    proofs,
    pomodoroSessions,
    rewards,
    claims,
    branchEvaluations,
    parentMeetings,
    coachEvaluation,
    studentSelfEvaluation,
    xpTransactions,
    dailyQuestions,
    questionSubmissions,
    xpLogs,
    messages,
    characterAppearance,
  ]);

  // Real-time Coach Sync for study_logs & study_proofs
  useEffect(() => {
    if (activeRole !== 'coach' || !user || user.isDemo || !isUuid(studentState.id)) {
      return;
    }
    const targetId = studentState.id;
    const channel = supabase
      .channel(`coach-study-sync-${targetId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_logs', filter: `student_id=eq.${targetId}` },
        () => {
          void handleRefreshStudyLogs();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_proofs', filter: `student_id=eq.${targetId}` },
        () => {
          void handleRefreshStudyLogs();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeRole, user, studentState.id, handleRefreshStudyLogs]);

  // Real-time & Polling Sync for Coach–Student Private Messaging
  useEffect(() => {
    if (!user || user.isDemo || !isUuid(user.id)) {
      return;
    }

    let disposed = false;
    let fallbackRefreshTimer: number | null = null;
    const scheduleFallbackRefresh = () => {
      if (disposed || fallbackRefreshTimer !== null) return;
      fallbackRefreshTimer = window.setTimeout(() => {
        fallbackRefreshTimer = null;
        if (!disposed && document.visibilityState === 'visible') {
          void handleRefreshMessages();
        }
      }, 3500);
    };

    const handleChannelStatus = (status: string) => {
      if (disposed) return;
      if (status === 'SUBSCRIBED') {
        void handleRefreshMessages();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('[messages.realtime] channel status:', status);
        scheduleFallbackRefresh();
      }
    };

    const channels: ReturnType<typeof supabase.channel>[] = [];
    const targetStudentId =
      activeRole === 'student'
        ? user.id
        : isUuid(activeChatStudentId)
        ? activeChatStudentId
        : isUuid(studentState.id)
        ? studentState.id
        : '';

    if (isUuid(targetStudentId)) {
      const studentMsgChannel = supabase
        .channel(`messages-student-${targetStudentId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages', filter: `student_id=eq.${targetStudentId}` },
          () => {
            void handleRefreshMessages();
          }
        )
        .subscribe(handleChannelStatus);
      channels.push(studentMsgChannel);
    }

    if (activeRole === 'coach') {
      const coachMsgChannel = supabase
        .channel(`messages-coach-${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages', filter: `coach_id=eq.${user.id}` },
          () => {
            void handleRefreshMessages();
          }
        )
        .subscribe(handleChannelStatus);
      channels.push(coachMsgChannel);
    }

    const isMessagingOpen =
      activeTab === 'mesajlasma' ||
      activeTab === 'koc-mesajlasma' ||
      (activeTab === 'mesajlar-frekans' && socialSubTab === 'messages') ||
      (activeTab === 'koc-paneli' && coachSection === 'ogrenciler');

    if (isMessagingOpen) {
      void handleRefreshMessages();
    }

    const intervalMs = isMessagingOpen ? 5000 : 20000;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleRefreshMessages();
      }
    }, intervalMs);

    const handleFocusOrVis = () => {
      if (document.visibilityState === 'visible') {
        void handleRefreshMessages();
      }
    };
    window.addEventListener('focus', handleFocusOrVis);
    document.addEventListener('visibilitychange', handleFocusOrVis);

    return () => {
      disposed = true;
      if (fallbackRefreshTimer !== null) {
        window.clearTimeout(fallbackRefreshTimer);
      }
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusOrVis);
      document.removeEventListener('visibilitychange', handleFocusOrVis);
      channels.forEach((ch) => {
        void supabase.removeChannel(ch);
      });
    };
  }, [
    activeRole,
    activeTab,
    socialSubTab,
    coachSection,
    user,
    studentState.id,
    activeChatStudentId,
    handleRefreshMessages,
  ]);

  // Real-time + Polling Sync for Student Activity (tasks, study_logs, study_proofs, reward_claims)
  useEffect(() => {
    if (activeRole !== 'student' || !user || user.isDemo || !isUuid(user.id)) return;
    const targetStudentId = user.id;
    let disposed = false;
    let debounceTimer: number | null = null;

    const refreshStudentActivity = async () => {
      if (disposed) return;
      const bundle = await loadStudentActivityBundle(targetStudentId);
      if (disposed || !bundle.ok) return;
      if (bundle.tasks) setTasks(bundle.tasks);
      if (bundle.studyLogs) setStudyLogs(bundle.studyLogs);
      if (bundle.proofs) setProofs(bundle.proofs);
      if (bundle.claims) setClaims(bundle.claims);
      if (typeof bundle.hasMoreStudyLogs === 'boolean') {
        setHasMoreStudyLogs(bundle.hasMoreStudyLogs);
      }
    };

    const scheduleRefresh = () => {
      if (disposed || debounceTimer !== null) return;
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refreshStudentActivity();
      }, 450);
    };

    const channel = supabase
      .channel(`student-activity-sync-${targetStudentId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_tasks', filter: `student_id=eq.${targetStudentId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_proofs', filter: `student_id=eq.${targetStudentId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_logs', filter: `student_id=eq.${targetStudentId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reward_claims', filter: `student_id=eq.${targetStudentId}` },
        scheduleRefresh
      )
      .subscribe((status) => {
        if (!disposed && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
          window.setTimeout(() => {
            if (!disposed && document.visibilityState === 'visible') {
              void refreshStudentActivity();
            }
          }, 3500);
        }
      });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshStudentActivity();
      }
    }, 30000);

    const handleVisOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshStudentActivity();
      }
    };
    window.addEventListener('focus', handleVisOrFocus);
    document.addEventListener('visibilitychange', handleVisOrFocus);

    return () => {
      disposed = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisOrFocus);
      document.removeEventListener('visibilitychange', handleVisOrFocus);
      void supabase.removeChannel(channel);
    };
  }, [activeRole, user]);

  // Real-time + Polling Sync for Coach Portfolio Activity across all authorized students
  const coachPortfolioStudentIdsKey = useMemo(
    () =>
      coachStudents
        .map((cs) => cs.id || '')
        .filter((id) => isUuid(id))
        .sort()
        .join(','),
    [coachStudents]
  );

  useEffect(() => {
    if (activeRole !== 'coach' || !user || user.isDemo || !isUuid(user.id)) return;
    if (!coachPortfolioStudentIdsKey) return;

    const authorizedSet = new Set(coachPortfolioStudentIdsKey.split(','));
    let disposed = false;
    let debounceTimer: number | null = null;

    const schedulePortfolioRefresh = () => {
      if (disposed || debounceTimer !== null) return;
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) {
          void handleRefreshPortfolioBundle();
          if (isUuid(studentIdRef.current)) {
            void loadStudentActivityBundle(studentIdRef.current).then((res) => {
              if (disposed || !res.ok) return;
              if (res.tasks) setTasks(res.tasks);
              if (res.studyLogs) setStudyLogs(res.studyLogs);
              if (res.proofs) setProofs(res.proofs);
              if (res.claims) setClaims(res.claims);
            });
          }
        }
      }, 600);
    };

    const handlePayload = (payload: any) => {
      const sid = payload?.new?.student_id || payload?.old?.student_id;
      if (!sid || authorizedSet.has(sid)) {
        schedulePortfolioRefresh();
      }
    };

    const channel = supabase
      .channel(`coach-portfolio-sync-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'study_tasks' }, handlePayload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'study_logs' }, handlePayload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'study_proofs' }, handlePayload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reward_claims' }, handlePayload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_results' }, handlePayload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, handlePayload)
      .subscribe((status) => {
        if (!disposed && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
          window.setTimeout(() => {
            if (!disposed && document.visibilityState === 'visible') {
              void handleRefreshPortfolioBundle();
            }
          }, 3500);
        }
      });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleRefreshPortfolioBundle();
      }
    }, 30000);

    const handleVisOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void handleRefreshPortfolioBundle();
      }
    };
    window.addEventListener('focus', handleVisOrFocus);
    document.addEventListener('visibilitychange', handleVisOrFocus);

    return () => {
      disposed = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisOrFocus);
      document.removeEventListener('visibilitychange', handleVisOrFocus);
      void supabase.removeChannel(channel);
    };
  }, [activeRole, user, coachPortfolioStudentIdsKey, handleRefreshPortfolioBundle]);

  // Periodic + Visibility refresh for commercial announcements & admin notifications
  useEffect(() => {
    if (!user || user.isDemo || !isUuid(user.id)) return;
    const refreshCom = () => {
      if (document.visibilityState === 'visible') {
        void refreshCommercial();
      }
    };
    const intervalId = window.setInterval(refreshCom, 60000);
    window.addEventListener('focus', refreshCom);
    document.addEventListener('visibilitychange', refreshCom);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshCom);
      document.removeEventListener('visibilitychange', refreshCom);
    };
  }, [user, refreshCommercial]);

  // Real-time sync for selected student reward_claims
  useEffect(() => {
    if (!user || user.isDemo || !isUuid(user.id)) return;
    const targetStudentId = activeRole === 'student' ? user.id : studentState.id;
    if (!isUuid(targetStudentId)) return;

    const refreshClaims = async () => {
      const res = await loadRewardClaimsForStudent(targetStudentId);
      if (res.ok && res.claims) {
        setClaims(res.claims);
      }
    };

    const channel = supabase
      .channel(`reward-claims-sync-${targetStudentId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'reward_claims',
          filter: `student_id=eq.${targetStudentId}`,
        },
        () => {
          void refreshClaims();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeRole, user, studentState.id]);

  const refreshXpTopUpOrdersAndNotifs = useCallback(async () => {
    const u = userRef.current;
    if (!u) return;
    if (u.isDemo) {
      setXpTopUpOrders(loadDemoXpTopUpOrders());
      setXpTopUpSchemaReady(true);
      setUserNotifications([]);
      return;
    }
    if (!isUuid(u.id)) return;

    if (isSuperAdminRef.current || commercialRef.current.isSuperAdmin) {
      const [ordersRes, notifsRes] = await Promise.all([
        fetchAllXpTopUpOrdersForAdmin(commercialRef.current.adminProfiles),
        fetchUserNotificationsFromDb(u.id),
      ]);
      setXpTopUpOrders(ordersRes.orders);
      setXpTopUpSchemaReady(ordersRes.schemaReady);
      setUserNotifications(notifsRes.items);
      return;
    }

    if (activeRoleRef.current === 'coach') {
      const [ordersRes, notifsRes] = await Promise.all([
        fetchCoachXpTopUpOrders(u.id, coachStudentsRef.current),
        fetchUserNotificationsFromDb(u.id),
      ]);
      setXpTopUpOrders(ordersRes.orders);
      setXpTopUpSchemaReady(ordersRes.schemaReady);
      setUserNotifications(notifsRes.items);
      return;
    }

    const [ordersRes, notifsRes] = await Promise.all([
      fetchStudentXpTopUpOrders(u.id),
      fetchUserNotificationsFromDb(u.id),
    ]);
    setXpTopUpOrders(ordersRes.orders);
    setXpTopUpSchemaReady(ordersRes.schemaReady);
    setUserNotifications(notifsRes.items);
  }, []);

  useEffect(() => {
    void refreshXpTopUpOrdersAndNotifs();
  }, [
    user?.id,
    user?.isDemo,
    activeRole,
    commercial.isSuperAdmin,
    commercial.adminProfiles.length,
    coachStudents.length,
    refreshXpTopUpOrdersAndNotifs,
  ]);

  useEffect(() => {
    if (!user || user.isDemo || !isUuid(user.id)) return;
    const channel = supabase
      .channel(`xp-topup-notifs-${user.id}-${activeRole}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'xp_topup_orders',
        },
        (payload) => {
          void refreshXpTopUpOrdersAndNotifs();
          const newStatus = (payload.new as { status?: string; student_id?: string } | null)?.status;
          const orderStudentId = (payload.new as { student_id?: string } | null)?.student_id;
          if (
            activeRoleRef.current === 'student' &&
            orderStudentId === user.id &&
            newStatus === 'xp_loaded'
          ) {
            void hydrateWorkspaceForUser(user.id, 'student', user.id);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          void refreshXpTopUpOrdersAndNotifs();
        }
      )
      .subscribe();

    const onWindowFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshXpTopUpOrdersAndNotifs();
      }
    };
    window.addEventListener('focus', onWindowFocus);

    return () => {
      window.removeEventListener('focus', onWindowFocus);
      void supabase.removeChannel(channel);
    };
  }, [user, activeRole, hydrateWorkspaceForUser, refreshXpTopUpOrdersAndNotifs]);

  // Detect new incoming coach messages after baseline hydration to bounce TopNavbar bell
  useEffect(() => {
    if (!bellMsgsHydratedRef.current) return;
    if (activeRole !== 'student') return;
    let hasNewCoachMessage = false;
    for (const msg of messages) {
      if (msg.sender_role === 'coach' && !knownCoachMsgIdsRef.current.has(msg.id)) {
        knownCoachMsgIdsRef.current.add(msg.id);
        hasNewCoachMessage = true;
      }
    }
    if (hasNewCoachMessage) {
      setBellBounceTrigger((prev) => prev + 1);
    }
  }, [messages, activeRole]);

  // Detect reward claim status or note updates after baseline hydration to bounce TopNavbar bell
  useEffect(() => {
    if (!bellClaimsHydratedRef.current) return;
    let hasRewardUpdate = false;
    const nextMap = new Map<string, string>();
    for (const c of claims) {
      const sig = `${c.status}:${c.updated_at || c.requested_at || ''}:${c.coach_note || ''}`;
      nextMap.set(c.id, sig);
      const prevSig = knownClaimStatesRef.current.get(c.id);
      if (prevSig !== undefined && prevSig !== sig) {
        hasRewardUpdate = true;
      } else if (prevSig === undefined && (activeRole === 'coach' || c.status !== 'Bekliyor')) {
        hasRewardUpdate = true;
      }
    }
    knownClaimStatesRef.current = nextMap;
    if (hasRewardUpdate) {
      setBellBounceTrigger((prev) => prev + 1);
    }
  }, [claims, activeRole]);

  const rewardUpdateKey = useMemo(() => {
    if (!claims || claims.length === 0) return '';
    return [...claims]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => `${c.id}:${c.status}:${c.updated_at || c.requested_at || ''}`)
      .join('|');
  }, [claims]);

  useEffect(() => {
    if (
      activeRole === 'coach' &&
      activeTab === 'koc-paneli' &&
      (coachSection === 'calismalar' || coachSection === 'kontrol' || coachSection === 'ogrenciler')
    ) {
      const recent = lastStudentHydrationRef.current;
      if (
        recent &&
        recent.studentId === studentState.id &&
        Date.now() - recent.hydratedAt < 10_000
      ) {
        return;
      }
      void handleRefreshStudyLogs();
    }
  }, [activeRole, activeTab, coachSection, studentState.id, handleRefreshStudyLogs]);

  const handleResetDemo = () => {
    if (!user?.isDemo) return;
    clearDemoWorkspace();
    applyDemoWorkspaceSeed(activeRole);
    const mode = commercial.gameWorldConfig?.themeAndMotion?.studentDefaultHomeMode;
    const defaultStudentTab: ActiveTab =
      mode === 'compact_classic' ? 'genel-bakis' : 'oyun-dunyasi';
    setActiveTab(activeRole === 'coach' ? 'koc-paneli' : defaultStudentTab);
    setCoachSection('kontrol');
    setStudentStudySubTab('logs');
    setStudentExamSubTab('exams');
    setRewardViewMode('catalog');
    setSocialSubTab(activeRole === 'coach' ? 'messages' : 'frekans');
    setAccountSubTab(activeRole === 'coach' ? 'packages' : 'profile');
    triggerXpToast(0, 'Demo verileri başlangıç durumuna sıfırlandı', DEFAULT_STUDENT_PROFILE.xp);
  };

  const handleLogout = async () => {
    if (userRef.current?.isDemo) {
      clearDemoWorkspace();
    } else {
      await supabase.auth.signOut();
    }
    try {
      localStorage.removeItem(NAV_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    userRef.current = null;
    activeRoleRef.current = 'student';
    setUser(null);
    setActiveRole('student');
    setActiveTab('oyun-dunyasi');
    setCoachSection('kontrol');
    setCoachAiStudioOpen(false);
    setActiveAdminModule('overview');
    setResolvingAdminSession(false);
    setCoachStudents([]);
    setCoachMessageThreads({});
    setActiveChatStudentId(null);
    activeChatStudentIdRef.current = null;
    setLoadingMessages(false);
    setCoachProfile(createEmptyCoachProfile());
    clearStudentAcademicStates();
    setPortfolioClaims([]);
    setNotificationsReady(false);
    setNotificationReadIds([]);
    setNotificationReadsLoaded(false);
    setRequestedCoachReviewTab(undefined);
    setRequestedCoachXpSubTab(undefined);
    setRequestedCoach360StudentId(null);
    setXpTopUpOrders([]);
    setXpTopUpSchemaReady(true);
    setUserNotifications([]);
    setCommercial((prev) => ({
      ...prev,
      isSuperAdmin: false,
      isSuspended: false,
      subscription: null,
      linkedCoachCoverage: null,
      myPaymentRequests: [],
    }));
  };

  // Anti-cheat Task Toggle: respects proof-required tasks & awards XP at most ONCE per task
  const handleToggleTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (!target || target.status === 'Onaylandı' || target.status === 'İptal edildi') {
      return;
    }
    const nextState = !target.completed;
    if (nextState && target.requires_proof && !target.proof_image_url) {
      return;
    }

    const taskRule = getXpRuleByEventKey(commercialRef.current.xpEconomyConfig, 'task_completion');
    const isTaskRuleActive = !taskRule || taskRule.active;
    const xpReward = isTaskRuleActive
      ? Math.max(0, target.xp_reward ?? (taskRule?.xpAmount ?? 50))
      : 0;
    const shouldAward = nextState && !target.xpAwarded && xpReward > 0;

    const updatedTask: StudyTask = shouldAward
      ? { ...target, completed: true, xpAwarded: true, status: 'Tamamlandı' }
      : { ...target, completed: nextState, status: nextState ? 'Tamamlandı' : 'Bekliyor' };

    setTasks((prev) => prev.map((t) => (t.id === id ? updatedTask : t)));
    setPortfolioTasks((prev) => prev.map((t) => (t.id === id ? updatedTask : t)));

    if (isRealAuthRef.current) {
      void persistStudyTask(studentIdRef.current, updatedTask, coachIdRef.current);
    }

    if (shouldAward) {
      appendXpReward(`task_${target.id}`, 'gunluk_hedef', `Görev Tamamlandı: ${target.title}`, xpReward, {
        targetStudentId: target.student_id || studentIdRef.current,
        eventKey: 'task_completion',
        relatedEntityType: 'task',
        relatedEntityId: target.id,
      });
    }
  };

  const handleSubmitStudentScheduleFeedback = (
    taskId: string,
    feedback: StudentScheduleFeedback,
    note?: string
  ): { ok: boolean; requiresProof?: boolean; message?: string } => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'Onaylandı' || target.status === 'İptal edildi') {
      return { ok: false, message: 'Bu görev durumu şu anda güncellenemiyor.' };
    }
    if (feedback === 'Tamamlandı' && target.requires_proof && !target.proof_image_url) {
      return {
        ok: false,
        requiresProof: true,
        message:
          'Bu görev için kanıt fotoğrafı zorunludur. Görevlerim ekranından kanıt yükleyerek tamamlayabilirsiniz.',
      };
    }

    const nowIso = new Date().toISOString();
    const cleanNote = note?.trim() || undefined;

    if (feedback === 'Tamamlandı') {
      const taskRule = getXpRuleByEventKey(commercialRef.current.xpEconomyConfig, 'task_completion');
      const isTaskRuleActive = !taskRule || taskRule.active;
      const xpReward = isTaskRuleActive
        ? Math.max(0, target.xp_reward ?? (taskRule?.xpAmount ?? 50))
        : 0;
      const shouldAward = !target.xpAwarded && xpReward > 0;
      const updatedTask: StudyTask = {
        ...target,
        completed: true,
        xpAwarded: target.xpAwarded || shouldAward,
        status: 'Tamamlandı',
        student_feedback: 'Tamamlandı',
        student_feedback_note: cleanNote,
        student_feedback_at: nowIso,
      };
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
      setPortfolioTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
      if (isRealAuthRef.current) {
        void persistStudyTask(studentIdRef.current, updatedTask, coachIdRef.current);
      }
      if (shouldAward) {
        appendXpReward(`task_${target.id}`, 'gunluk_hedef', `Görev Tamamlandı: ${target.title}`, xpReward, {
          targetStudentId: target.student_id || studentIdRef.current,
          eventKey: 'task_completion',
          relatedEntityType: 'task',
          relatedEntityId: target.id,
        });
      }
      return {
        ok: true,
        message: shouldAward
          ? `"${target.title}" tamamlandı ve +${xpReward} XP eklendi.`
          : `"${target.title}" tamamlandı olarak güncellendi.`,
      };
    }

    const nextStatus: StudyTaskStatus = feedback === 'Ertelendi' ? 'Ertelendi' : 'Yardım istendi';
    const updatedTask: StudyTask = {
      ...target,
      completed: false,
      status: nextStatus,
      student_feedback: feedback,
      student_feedback_note: cleanNote,
      student_feedback_at: nowIso,
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    setPortfolioTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    if (isRealAuthRef.current) {
      void persistStudyTask(studentIdRef.current, updatedTask, coachIdRef.current);
    }
    return {
      ok: true,
      message:
        feedback === 'Ertelendi'
          ? `"${target.title}" ertelendi olarak koçuna bildirildi.`
          : `"${target.title}" için koçuna yardım talebin iletildi.`,
    };
  };

  // Tasks can ONLY be assigned by coach role
  const handleAddTask = (newTask: StudyTask) => {
    if (activeRole !== 'coach') return;
    if (!guardFeature('student.unlimited_tasks', tasks.length)) return;
    const effectiveStudentId = newTask.student_id || studentIdRef.current;
    const taskWithStudent = { ...newTask, student_id: effectiveStudentId };
    if (effectiveStudentId === studentIdRef.current) {
      setTasks((prev) => [taskWithStudent, ...prev]);
    }
    setPortfolioTasks((prev) => [taskWithStudent, ...prev]);
    if (isRealAuthRef.current) {
      void persistStudyTask(effectiveStudentId, taskWithStudent, coachIdRef.current);
    }
  };

  const handleAddBatchTasks = async (
    newTasks: StudyTask[]
  ): Promise<{ ok: boolean; addedCount?: number; failedCount?: number; message?: string }> => {
    if (activeRole !== 'coach') {
      return { ok: false, message: 'Yalnızca koç rolü görev aktarabilir.' };
    }
    if (newTasks.length === 0) return { ok: true, addedCount: 0, failedCount: 0 };
    if (!guardFeature('student.unlimited_tasks', tasks.length + Math.max(0, newTasks.length - 1))) {
      return { ok: false, message: 'Mevcut paket görev limiti aşıldığı için aktarım durduruldu.' };
    }

    if (!isRealAuthRef.current) {
      const activeStudentId = studentIdRef.current;
      const tagged = newTasks.map((t) => ({
        ...t,
        student_id: (t.student_id && t.student_id.trim()) || activeStudentId,
      }));
      setTasks((prev) => [
        ...tagged.filter((t) => t.student_id === activeStudentId),
        ...prev,
      ]);
      setPortfolioTasks((prev) => [...tagged, ...prev]);
      return { ok: true, addedCount: newTasks.length, failedCount: 0 };
    }

    const activeStudentId = studentIdRef.current;
    const resolvedCoachId = isUuid(coachIdRef.current)
      ? coachIdRef.current
      : userRef.current?.id;

    const preparedTasks = newTasks.map((t) => ({
      ...t,
      id: ensureUuid(t.id),
      student_id: (t.student_id && t.student_id.trim()) || activeStudentId,
    }));

    const results = await Promise.all(
      preparedTasks.map((t) =>
        persistStudyTask(t.student_id || activeStudentId, t, resolvedCoachId)
      )
    );

    const succeededTasks = preparedTasks.filter((_, idx) => results[idx]?.ok);
    const failedResults = results.filter((r) => !r.ok);

    if (succeededTasks.length > 0) {
      setTasks((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const uniqueNew = succeededTasks.filter(
          (t) => t.student_id === activeStudentId && !existingIds.has(t.id)
        );
        return uniqueNew.length > 0 ? [...uniqueNew, ...prev] : prev;
      });
      setPortfolioTasks((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const uniqueNew = succeededTasks.filter((t) => !existingIds.has(t.id));
        return [...uniqueNew, ...prev];
      });
    }

    if (failedResults.length > 0) {
      const sampleErr = failedResults[0]?.error || 'Görevler veritabanına yazılamadı.';
      if (succeededTasks.length === 0) {
        return {
          ok: false,
          addedCount: 0,
          failedCount: failedResults.length,
          message: `Görevler veritabanına kaydedilemedi: ${sampleErr}`,
        };
      }
      return {
        ok: false,
        addedCount: succeededTasks.length,
        failedCount: failedResults.length,
        message: `${succeededTasks.length} görev kaydedildi ancak ${failedResults.length} görev kaydedilemedi: ${sampleErr}`,
      };
    }

    return { ok: true, addedCount: succeededTasks.length, failedCount: 0 };
  };

  const handleSubmitTaskProof = (taskId: string, proofUrl: string, note: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const requiresCoachApproval = Boolean(target.requires_proof);

    // Proof submission enters coach review ('İnceleme bekliyor'); XP is granted upon coach approval
    const updatedTask: StudyTask = {
      ...target,
      completed: !requiresCoachApproval ? true : target.completed,
      status: 'İnceleme bekliyor',
      proof_image_url: proofUrl,
      proof_note: note,
      proof_submitted_at: new Date().toISOString(),
    };

    setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    setPortfolioTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));

    if (isRealAuthRef.current) {
      void persistStudyTask(studentIdRef.current, updatedTask, coachIdRef.current);
    }
  };

  const handleReviewTask = (
    taskId: string,
    status: StudyTaskStatus,
    coachNote: string,
    targetStudentId?: string
  ): { ok: boolean; message?: string } => {
    const target =
      tasks.find((t) => t.id === taskId) ||
      portfolioTasks.find((t) => t.id === taskId);
    if (!target) {
      return { ok: false, message: 'Görev kaydı bulunamadı.' };
    }
    const effectiveStudentId = targetStudentId || target.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;

    if (status === 'Onaylandı') {
      if (target.status === 'Onaylandı') {
        return { ok: false, message: 'Bu görev zaten onaylanmış (ikinci kez onaylanamaz).' };
      }
      if (target.status === 'İptal edildi') {
        return { ok: false, message: 'İptal edilmiş görev onaylanamaz.' };
      }
      const hasProof =
        Boolean(target.proof_image_url) ||
        target.status === 'Kanıt Gönderildi' ||
        target.status === 'Kanıt gönderildi' ||
        target.status === 'İnceleme bekliyor';
      if (!hasProof) {
        return {
          ok: false,
          message: 'Öğrenci kanıt göndermeden görev onaylanamaz.',
        };
      }

      let taskXpAwardedNow = false;
      if (!target.xpAwarded) {
        const taskRule = getXpRuleByEventKey(commercialRef.current.xpEconomyConfig, 'task_completion');
        const isTaskRuleActive = !taskRule || taskRule.active;
        const resolvedTaskXp = isTaskRuleActive
          ? Math.max(0, target.xp_reward ?? (taskRule?.xpAmount ?? 50))
          : 0;
        if (resolvedTaskXp > 0) {
          taskXpAwardedNow = true;
          appendXpReward(
            `task_${target.id}`,
            'koc_gorevi',
            `Koç Görev Onayı: ${target.title}`,
            resolvedTaskXp,
            {
              targetStudentId: effectiveStudentId,
              eventKey: 'task_completion',
              relatedEntityType: 'task',
              relatedEntityId: target.id,
            }
          );
        }
      }

      const approvedTask: StudyTask = {
        ...target,
        status: 'Onaylandı',
        completed: true,
        xpAwarded: target.xpAwarded || taskXpAwardedNow,
        coach_note: coachNote || target.coach_note,
      };
      if (isSelectedStudent) {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? approvedTask : t)));
      }
      setPortfolioTasks((prev) => prev.map((t) => (t.id === taskId ? approvedTask : t)));
      if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
        void persistStudyTask(effectiveStudentId, approvedTask, coachIdRef.current);
      }
      return { ok: true, message: 'Görev kanıtı doğrulandı ve onaylandı.' };
    }

    if (status === 'İptal edildi') {
      if (target.status === 'Onaylandı') {
        return { ok: false, message: 'Onaylanmış görev iptal edilemez.' };
      }
      const cancelledTask: StudyTask = {
        ...target,
        status: 'İptal edildi',
        completed: false,
        coach_note: coachNote || target.coach_note,
      };
      if (isSelectedStudent) {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? cancelledTask : t)));
      }
      setPortfolioTasks((prev) => prev.map((t) => (t.id === taskId ? cancelledTask : t)));
      if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
        void persistStudyTask(effectiveStudentId, cancelledTask, coachIdRef.current);
      }
      return { ok: true, message: 'Görev iptal edildi.' };
    }

    const nextTask: StudyTask = {
      ...target,
      status,
      completed: status === 'Tamamlandı',
      coach_note: coachNote || target.coach_note,
    };
    if (isSelectedStudent) {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? nextTask : t)));
    }
    setPortfolioTasks((prev) => prev.map((t) => (t.id === taskId ? nextTask : t)));
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistStudyTask(effectiveStudentId, nextTask, coachIdRef.current);
    }
    return { ok: true, message: `Görev durumu "${status}" olarak güncellendi.` };
  };

  const handleEmitFrekansNotification = useCallback((notification: FrekansNotification) => {
    setFrekansNotifications((prev) => {
      const filtered = prev.filter((item) => {
        if (item.id === notification.id) return false;
        if (
          (notification.type === 'follow' || notification.type === 'follow_request') &&
          item.type === notification.type &&
          item.actor_id === notification.actor_id
        ) {
          return false;
        }
        return true;
      });
      return [notification, ...filtered].slice(0, 15);
    });
  }, []);

  const syncStudyStreakAndBadges = useCallback(
    (nextLogs: StudyLog[], nextSessions: PomodoroSession[]) => {
      const evalRes = evaluateStudyStreakRewards({
        currentStreakDays: studentState.streak_days,
        studyLogs: nextLogs,
        pomodoroSessions: nextSessions,
        currentAchievements: studentState.achievements,
      });

      const streakChanged = evalRes.effectiveStreak !== studentState.streak_days;
      const achievementsChanged =
        evalRes.mergedAchievements.length !== studentState.achievements.length;

      if (streakChanged || achievementsChanged) {
        setStudentState((prev) => ({
          ...prev,
          streak_days: Math.max(prev.streak_days, evalRes.effectiveStreak),
          achievements: evalRes.mergedAchievements,
        }));
      }

      if (isRealAuthRef.current && streakChanged) {
        void (async () => {
          const streakRes = await updateStudentStreakDaysAtomic({
            streakDays: evalRes.effectiveStreak,
          });
          if (streakRes.rpcMissing) {
            await persistProfileXpBalances(studentIdRef.current, {
              streak_days: evalRes.effectiveStreak,
            });
          }
        })();
      }

      for (const badge of evalRes.newlyUnlockedBadges) {
        appendXpReward(
          `streak_badge_${badge.id}`,
          'gunluk_hedef',
          `Seri Rozeti: ${badge.title} (${badge.requiredDays} Gün)`,
          badge.xpBonus,
          {
            eventKey: 'streak_milestone',
            relatedEntityType: 'study_log',
          }
        );
      }
    },
    [studentState.streak_days, studentState.achievements, appendXpReward]
  );

  const handleAddStudyLog = async (
    log: StudyLog
  ): Promise<{ ok: boolean; error?: string }> => {
    let linkedProof: StudyProof | null = null;
    if (log.proof_image_url) {
      linkedProof = {
        id: `prf-${log.id}`,
        student_id: studentIdRef.current,
        title: log.proof_title || log.title || `${log.subject} Çalışma Kanıtı`,
        subject: log.subject,
        topic: log.topic || 'Çalışma Kaydı Eki',
        date: log.date,
        status: 'İnceleniyor',
        xp_earned: 0,
        image_url: log.proof_image_url,
        storage_persisted: !log.proof_image_url.startsWith('data:'),
      };
    }

    const logForSave: StudyLog = {
      ...log,
      xp_earned: 0,
    };

    const nextLogs = [logForSave, ...studyLogs];

    if (isRealAuthRef.current) {
      const logRes = await persistStudyLog(studentIdRef.current, logForSave);
      if (!logRes.ok) {
        return {
          ok: false,
          error: logRes.error || 'Çalışma kaydı Supabase veritabanına yazılamadı.',
        };
      }
      if (linkedProof) {
        const proofRes = await persistStudyProof(studentIdRef.current, linkedProof);
        if (!proofRes.ok) {
          setStudyLogs((prev) => [logForSave, ...prev]);
          setPortfolioStudyLogs((prev) => [logForSave, ...prev]);
          syncStudyStreakAndBadges(nextLogs, pomodoroSessions);
          return {
            ok: true,
            error: `Çalışma kaydı kaydedildi ancak kanıt galerisine eklenemedi: ${proofRes.error}`,
          };
        }
      }
    }

    setStudyLogs((prev) => [logForSave, ...prev]);
    setPortfolioStudyLogs((prev) => [logForSave, ...prev]);
    if (linkedProof) {
      setProofs((prev) => [linkedProof!, ...prev]);
      setPortfolioProofs((prev) => [linkedProof!, ...prev]);
    }
    // Anti-abuse: Self-submitted study logs award 0 XP until Coach sets review_status = 'Onaylandı'
    syncStudyStreakAndBadges(nextLogs, pomodoroSessions);
    return { ok: true };
  };

  const handleSaveExam = (exam: ExamResult, targetStudentId?: string) => {
    const effectiveStudentId = targetStudentId || exam.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const existingList = isSelectedStudent ? exams : portfolioExams;
    const isUpdate = existingList.some((e) => e.id === exam.id);
    if (!isUpdate && activeRole === 'student' && !guardFeature('student.advanced_mock_analysis', exams.length)) {
      return;
    }
    const savedExam: ExamResult = isUpdate
      ? {
          ...exam,
          student_id: effectiveStudentId,
          updated_at: exam.updated_at || new Date().toISOString(),
        }
      : { ...exam, student_id: effectiveStudentId };

    if (isSelectedStudent) {
      setExams((prev) => {
        if (prev.some((e) => e.id === savedExam.id)) {
          return prev.map((e) => (e.id === savedExam.id ? savedExam : e));
        }
        return [savedExam, ...prev];
      });
    }
    setPortfolioExams((prev) => {
      if (prev.some((e) => e.id === savedExam.id)) {
        return prev.map((e) => (e.id === savedExam.id ? savedExam : e));
      }
      return [savedExam, ...prev];
    });
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistExamResultWithBranches(effectiveStudentId, savedExam);
    }
    // Anti-abuse: Exam creation alone yields 0 XP; Coach verification awards +75 XP via handleVerifyExamAnalysis
  };

  const handleVerifyExamAnalysis = (
    exam: ExamResult,
    targetStudentId?: string
  ): { ok: boolean; message: string } => {
    if (activeRoleRef.current !== 'coach') {
      return { ok: false, message: 'Deneme doğrulama işlemi yalnızca koç tarafından yapılabilir.' };
    }
    const effectiveStudentId = targetStudentId || exam.student_id || studentIdRef.current;
    const actionKey = `exam_verified_${exam.id}`;
    const alreadyVerified =
      (exam.coach_note || '').includes('[Doğrulandı]') ||
      portfolioXpTransactionsRef.current.some(
        (tx) =>
          tx.amount > 0 &&
          (tx.action_key === actionKey ||
            (tx.related_entity_type === 'exam' && tx.related_entity_id === exam.id))
      );
    if (alreadyVerified) {
      return { ok: false, message: 'Bu deneme analizi daha önce koç tarafından doğrulanmış.' };
    }

    const updatedExam: ExamResult = {
      ...exam,
      student_id: effectiveStudentId,
      coach_note: exam.coach_note?.trim()
        ? `${exam.coach_note.trim()} [Doğrulandı]`
        : 'Koç tarafından incelendi ve doğrulandı [Doğrulandı]',
      updated_at: new Date().toISOString(),
    };

    if (effectiveStudentId === studentIdRef.current) {
      setExams((prev) => prev.map((e) => (e.id === exam.id ? updatedExam : e)));
    }
    setPortfolioExams((prev) => prev.map((e) => (e.id === exam.id ? updatedExam : e)));
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistExamResultWithBranches(effectiveStudentId, updatedExam);
    }

    const examRule = getXpRuleByEventKey(
      commercialRef.current.xpEconomyConfig,
      'exam_analysis_verified'
    );
    const examXp = examRule && examRule.active ? Math.max(0, examRule.xpAmount) : 0;

    if (examXp > 0) {
      appendXpReward(
        actionKey,
        'deneme_girisi',
        `Deneme Analizi Doğrulandı: ${exam.exam_name}`,
        examXp,
        {
          targetStudentId: effectiveStudentId,
          eventKey: 'exam_analysis_verified',
          relatedEntityType: 'exam',
          relatedEntityId: exam.id,
          seasonPoints: examRule?.seasonPoints ?? examXp,
        }
      );
    }
    return {
      ok: true,
      message:
        examXp > 0
          ? `${exam.exam_name} doğrulandı ve öğrenciye +${examXp} XP tanımlandı.`
          : `${exam.exam_name} koç tarafından doğrulandı.`,
    };
  };

  const handleCompletePomodoro = (session: PomodoroSession) => {
    const pomoCfg = normalizeGameWorldConfig(commercialRef.current.gameWorldConfig).pomodoro;
    const pomoRule = getXpRuleByEventKey(
      commercialRef.current.xpEconomyConfig,
      'pomodoro_complete'
    );
    const integrity = evaluatePomodoroSessionIntegrity({
      sessionId: session.id,
      startedAtIso: session.started_at,
      endedAtIso: session.ended_at,
      claimedMinutes: session.actual_minutes,
      minValidMinutes: pomoCfg.minValidMinutes,
      existingSessionIds: pomodoroSessions.map((s) => s.id),
    });

    if (!integrity.ok) {
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const completedToday = pomodoroSessions.filter(
      (s) => s.completed && (s.ended_at || '').slice(0, 10) === todayIso
    ).length;
    const withinDailyCap = completedToday < Math.max(1, pomoCfg.dailySessionLimit);
    const baseXp = pomoRule
      ? pomoRule.active
        ? Math.max(0, pomoRule.xpAmount)
        : 0
      : Math.max(0, pomoCfg.xpReward);
    const baseSeasonPts = pomoRule
      ? Math.max(0, pomoRule.seasonPoints ?? baseXp)
      : Math.max(0, pomoCfg.seasonPointsReward);

    const isEligibleSession = Boolean(
      session.completed &&
        integrity.isEligibleForXp &&
        withinDailyCap &&
        baseXp > 0
    );
    const verifiedSession: PomodoroSession = {
      ...session,
      actual_minutes: Math.max(1, integrity.verifiedMinutes || session.actual_minutes),
      xp_earned: isEligibleSession ? baseXp : 0,
    };
    const nextSessions = [verifiedSession, ...pomodoroSessions];
    setPomodoroSessions(nextSessions);
    if (isEligibleSession) {
      appendXpReward(
        `pomodoro_${verifiedSession.id}`,
        'odak_oturumu',
        `Odak Oturumu (${verifiedSession.actual_minutes} dk): ${verifiedSession.subject}`,
        baseXp,
        {
          eventKey: 'pomodoro_complete',
          relatedEntityType: 'study_log',
          relatedEntityId: verifiedSession.id,
          seasonPoints: baseSeasonPts,
        }
      );
    }
    syncStudyStreakAndBadges(studyLogs, nextSessions);
  };

  const handleAddProof = async (
    proof: StudyProof
  ): Promise<{ ok: boolean; error?: string }> => {
    if (proofs.length >= 10 && !guardFeature('student.extended_evidence_storage')) {
      return { ok: false, error: 'Kanıt depolama sınırına ulaşıldı.' };
    }
    if (isRealAuthRef.current) {
      const res = await persistStudyProof(studentIdRef.current, proof);
      if (!res.ok) {
        return { ok: false, error: res.error || 'Kanıt veritabanına kaydedilemedi.' };
      }
    }
    setProofs((prev) => [proof, ...prev]);
    setPortfolioProofs((prev) => [proof, ...prev]);
    return { ok: true };
  };

  const handleReviewProof = (
    proofId: string,
    status: 'Onaylandı' | 'Revizyon',
    coachNote: string,
    targetStudentId?: string
  ) => {
    const target =
      proofs.find((p) => p.id === proofId) ||
      portfolioProofs.find((p) => p.id === proofId);
    if (!target) return;
    const effectiveStudentId = targetStudentId || target.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const shouldReward = status === 'Onaylandı' && target.xp_earned === 0;
    const proofRule = getXpRuleByEventKey(commercialRef.current.xpEconomyConfig, 'proof_approval');
    const proofXp = proofRule && proofRule.active ? Math.max(0, proofRule.xpAmount) : 0;

    const updatedProof: StudyProof = {
      ...target,
      student_id: effectiveStudentId,
      status,
      coach_note: coachNote,
      xp_earned: status === 'Onaylandı' ? proofXp : target.xp_earned,
    };

    if (isSelectedStudent) {
      setProofs((prev) => prev.map((p) => (p.id === proofId ? updatedProof : p)));
    }
    setPortfolioProofs((prev) => prev.map((p) => (p.id === proofId ? updatedProof : p)));
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistStudyProof(effectiveStudentId, updatedProof);
    }

    if (shouldReward && proofXp > 0) {
      appendXpReward(
        `proof_${proofId}`,
        'koc_gorevi',
        `Koç Kanıt Onayı: ${target.title}`,
        proofXp,
        {
          targetStudentId: effectiveStudentId,
          eventKey: 'proof_approval',
          relatedEntityType: 'proof',
          relatedEntityId: proofId,
          seasonPoints: proofRule?.seasonPoints ?? proofXp,
        }
      );
    }
  };

  const handleReviewStudyLog = (
    logId: string,
    status: 'Onaylandı' | 'Revizyon',
    feedback: string,
    targetStudentId?: string
  ) => {
    const target =
      studyLogs.find((l) => l.id === logId) ||
      portfolioStudyLogs.find((l) => l.id === logId);
    const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const shouldRewardLog =
      status === 'Onaylandı' &&
      target?.review_status !== 'Onaylandı' &&
      (target?.xp_earned ?? 0) === 0;
    const logRule = getXpRuleByEventKey(
      commercialRef.current.xpEconomyConfig,
      'study_log_approval'
    );
    const logXp = logRule && logRule.active ? Math.max(0, logRule.xpAmount) : 0;

    const updatedLog = target
      ? {
          ...target,
          review_status: status,
          coach_feedback: feedback,
          xp_earned: status === 'Onaylandı' ? logXp : target.xp_earned ?? 0,
        }
      : null;
    if (isSelectedStudent) {
      setStudyLogs((prev) =>
        prev.map((l) =>
          l.id === logId
            ? {
                ...l,
                review_status: status,
                coach_feedback: feedback,
                xp_earned: status === 'Onaylandı' ? logXp : l.xp_earned ?? 0,
              }
            : l
        )
      );
    }
    setPortfolioStudyLogs((prev) =>
      prev.map((l) =>
        l.id === logId
          ? {
              ...l,
              review_status: status,
              coach_feedback: feedback,
              xp_earned: status === 'Onaylandı' ? logXp : l.xp_earned ?? 0,
            }
          : l
      )
    );
    if (isRealAuthRef.current && updatedLog && isUuid(effectiveStudentId)) {
      void persistStudyLog(effectiveStudentId, updatedLog);
    }
    if (shouldRewardLog && logXp > 0) {
      appendXpReward(
        `study_log_approved_${logId}`,
        'calisma_kaydi',
        `Koç Çalışma Kaydı Onayı: ${target?.subject || 'Ders'} (${target?.solved_questions ?? 0} soru)`,
        logXp,
        {
          targetStudentId: effectiveStudentId,
          eventKey: 'study_log_approval',
          relatedEntityType: 'study_log',
          relatedEntityId: logId,
          seasonPoints: logRule?.seasonPoints ?? logXp,
        }
      );
    }
  };

  const handleDeleteStudyLog = useCallback(
    async (logId: string, targetStudentId?: string): Promise<SafeDeleteResult> => {
      const target =
        studyLogs.find((l) => l.id === logId) ||
        portfolioStudyLogs.find((l) => l.id === logId);
      const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteStudyLogSafely(
          logId,
          effectiveStudentId,
          target?.proof_image_url,
          userRef.current?.id
        );
        setPendingStorageCleanupsCount(getPendingStorageCleanups().length);
        if (!res.ok) return res;
        setStudyLogs((prev) => prev.filter((l) => l.id !== logId));
        setPortfolioStudyLogs((prev) => prev.filter((l) => l.id !== logId));
        return res;
      }
      setStudyLogs((prev) => prev.filter((l) => l.id !== logId));
      setPortfolioStudyLogs((prev) => prev.filter((l) => l.id !== logId));
      return { ok: true };
    },
    [studyLogs, portfolioStudyLogs]
  );

  const handleDeleteProof = useCallback(
    async (proofId: string, targetStudentId?: string): Promise<SafeDeleteResult> => {
      const target =
        proofs.find((p) => p.id === proofId) ||
        portfolioProofs.find((p) => p.id === proofId);
      const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteStudyProofSafely(
          proofId,
          effectiveStudentId,
          target?.image_url,
          userRef.current?.id
        );
        setPendingStorageCleanupsCount(getPendingStorageCleanups().length);
        if (!res.ok) return res;
        setProofs((prev) => prev.filter((p) => p.id !== proofId));
        setPortfolioProofs((prev) => prev.filter((p) => p.id !== proofId));
        return res;
      }
      setProofs((prev) => prev.filter((p) => p.id !== proofId));
      setPortfolioProofs((prev) => prev.filter((p) => p.id !== proofId));
      return { ok: true };
    },
    [proofs, portfolioProofs]
  );

  const handleBulkClearAttachments = useCallback(
    async (items: BulkCleanupCandidateItem[]): Promise<BulkCleanupExecutionResult> => {
      if (items.length === 0) {
        return {
          ok: true,
          mode: 'attachments_only',
          dbSucceededCount: 0,
          dbFailedCount: 0,
          storageDeletedCount: 0,
          storagePreservedCount: 0,
          storageFailedCount: 0,
          updatedLogIds: [],
          deletedLogIds: [],
          updatedProofIds: [],
          deletedProofIds: [],
          clearedTaskIds: [],
          failures: [],
        };
      }

      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await bulkClearStudyAttachmentsSafely(items, userRef.current?.id);
        setPendingStorageCleanupsCount(getPendingStorageCleanups().length);

        const updatedLogs = new Set(res.updatedLogIds);
        const updatedProofs = new Set(res.updatedProofIds);
        const clearedTasks = new Set(res.clearedTaskIds);

        if (updatedLogs.size > 0) {
          const patchLogs = (prev: StudyLog[]) =>
            prev.map((l) =>
              updatedLogs.has(l.id) ? { ...l, proof_image_url: undefined, proof_title: undefined } : l
            );
          setStudyLogs(patchLogs);
          setPortfolioStudyLogs(patchLogs);
        }

        if (updatedProofs.size > 0) {
          const patchProofs = (prev: StudyProof[]) =>
            prev.map((p) =>
              updatedProofs.has(p.id)
                ? { ...p, image_url: '', storage_persisted: false }
                : p
            );
          setProofs(patchProofs);
          setPortfolioProofs(patchProofs);
        }

        if (clearedTasks.size > 0) {
          const patchTasks = (prev: StudyTask[]) =>
            prev.map((t) =>
              clearedTasks.has(t.id) ? { ...t, proof_image_url: undefined } : t
            );
          setTasks(patchTasks);
          setPortfolioTasks(patchTasks);
        }

        return res;
      }

      // Demo session local cleanup
      const logIds = items.filter((i) => i.kind === 'study_log').map((i) => i.rawId);
      const proofIds = items.filter((i) => i.kind === 'proof').map((i) => i.rawId);
      const taskIds = items.filter((i) => i.kind === 'task_proof').map((i) => i.rawId);
      const logIdSet = new Set(logIds);
      const proofIdSet = new Set(proofIds);
      logIds.forEach((lid) => proofIdSet.add(`prf-${lid}`));
      const taskIdSet = new Set(taskIds);

      setStudyLogs((prev) =>
        prev.map((l) =>
          logIdSet.has(l.id) ? { ...l, proof_image_url: undefined, proof_title: undefined } : l
        )
      );
      setPortfolioStudyLogs((prev) =>
        prev.map((l) =>
          logIdSet.has(l.id) ? { ...l, proof_image_url: undefined, proof_title: undefined } : l
        )
      );
      setProofs((prev) =>
        prev.map((p) =>
          proofIdSet.has(p.id) ? { ...p, image_url: '', storage_persisted: false } : p
        )
      );
      setPortfolioProofs((prev) =>
        prev.map((p) =>
          proofIdSet.has(p.id) ? { ...p, image_url: '', storage_persisted: false } : p
        )
      );
      setTasks((prev) =>
        prev.map((t) => (taskIdSet.has(t.id) ? { ...t, proof_image_url: undefined } : t))
      );
      setPortfolioTasks((prev) =>
        prev.map((t) => (taskIdSet.has(t.id) ? { ...t, proof_image_url: undefined } : t))
      );

      return {
        ok: true,
        mode: 'attachments_only',
        dbSucceededCount: items.length,
        dbFailedCount: 0,
        storageDeletedCount: items.filter((i) => Boolean(i.mediaUrl)).length,
        storagePreservedCount: 0,
        storageFailedCount: 0,
        updatedLogIds: logIds,
        deletedLogIds: [],
        updatedProofIds: Array.from(proofIdSet),
        deletedProofIds: [],
        clearedTaskIds: taskIds,
        failures: [],
      };
    },
    []
  );

  const handleBulkDeleteRecords = useCallback(
    async (items: BulkCleanupCandidateItem[]): Promise<BulkCleanupExecutionResult> => {
      if (items.length === 0) {
        return {
          ok: true,
          mode: 'records_and_attachments',
          dbSucceededCount: 0,
          dbFailedCount: 0,
          storageDeletedCount: 0,
          storagePreservedCount: 0,
          storageFailedCount: 0,
          updatedLogIds: [],
          deletedLogIds: [],
          updatedProofIds: [],
          deletedProofIds: [],
          clearedTaskIds: [],
          failures: [],
        };
      }

      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await bulkDeleteStudyRecordsAndAttachmentsSafely(items, userRef.current?.id);
        setPendingStorageCleanupsCount(getPendingStorageCleanups().length);

        const deletedLogs = new Set(res.deletedLogIds);
        const updatedLogs = new Set(res.updatedLogIds);
        const deletedProofs = new Set(res.deletedProofIds);
        const clearedTasks = new Set(res.clearedTaskIds);

        if (deletedLogs.size > 0 || updatedLogs.size > 0) {
          const patchLogs = (prev: StudyLog[]) =>
            prev
              .filter((l) => !deletedLogs.has(l.id))
              .map((l) =>
                updatedLogs.has(l.id)
                  ? { ...l, proof_image_url: undefined, proof_title: undefined }
                  : l
              );
          setStudyLogs(patchLogs);
          setPortfolioStudyLogs(patchLogs);
        }

        if (deletedProofs.size > 0) {
          setProofs((prev) => prev.filter((p) => !deletedProofs.has(p.id)));
          setPortfolioProofs((prev) => prev.filter((p) => !deletedProofs.has(p.id)));
        }

        if (clearedTasks.size > 0) {
          const patchTasks = (prev: StudyTask[]) =>
            prev.map((t) =>
              clearedTasks.has(t.id) ? { ...t, proof_image_url: undefined } : t
            );
          setTasks(patchTasks);
          setPortfolioTasks(patchTasks);
        }

        return res;
      }

      // Demo session local delete
      const logIds = items.filter((i) => i.kind === 'study_log').map((i) => i.rawId);
      const proofIds = items.filter((i) => i.kind === 'proof').map((i) => i.rawId);
      const taskIds = items.filter((i) => i.kind === 'task_proof').map((i) => i.rawId);
      const logIdSet = new Set(logIds);
      const proofIdSet = new Set(proofIds);
      logIds.forEach((lid) => proofIdSet.add(`prf-${lid}`));
      const taskIdSet = new Set(taskIds);

      setStudyLogs((prev) => prev.filter((l) => !logIdSet.has(l.id)));
      setPortfolioStudyLogs((prev) => prev.filter((l) => !logIdSet.has(l.id)));
      setProofs((prev) => prev.filter((p) => !proofIdSet.has(p.id)));
      setPortfolioProofs((prev) => prev.filter((p) => !proofIdSet.has(p.id)));
      setTasks((prev) =>
        prev.map((t) => (taskIdSet.has(t.id) ? { ...t, proof_image_url: undefined } : t))
      );
      setPortfolioTasks((prev) =>
        prev.map((t) => (taskIdSet.has(t.id) ? { ...t, proof_image_url: undefined } : t))
      );

      return {
        ok: true,
        mode: 'records_and_attachments',
        dbSucceededCount: items.length,
        dbFailedCount: 0,
        storageDeletedCount: items.filter((i) => Boolean(i.mediaUrl)).length,
        storagePreservedCount: 0,
        storageFailedCount: 0,
        updatedLogIds: [],
        deletedLogIds: logIds,
        updatedProofIds: [],
        deletedProofIds: Array.from(proofIdSet),
        clearedTaskIds: taskIds,
        failures: [],
      };
    },
    []
  );

  const handleDeleteExam = useCallback(
    async (examId: string, targetStudentId?: string): Promise<SafeDeleteResult> => {
      const target =
        exams.find((e) => e.id === examId) ||
        portfolioExams.find((e) => e.id === examId);
      const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteExamResultSafely(
          examId,
          effectiveStudentId,
          userRef.current?.id
        );
        if (!res.ok) return res;
        setExams((prev) => prev.filter((e) => e.id !== examId));
        setPortfolioExams((prev) => prev.filter((e) => e.id !== examId));
        return res;
      }
      setExams((prev) => prev.filter((e) => e.id !== examId));
      setPortfolioExams((prev) => prev.filter((e) => e.id !== examId));
      return { ok: true };
    },
    [exams, portfolioExams]
  );

  const handleDeleteTask = useCallback(
    async (taskId: string, targetStudentId?: string): Promise<SafeDeleteResult> => {
      const target =
        tasks.find((t) => t.id === taskId) ||
        portfolioTasks.find((t) => t.id === taskId);
      const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteStudyTaskSafely(
          taskId,
          effectiveStudentId,
          target?.proof_image_url,
          userRef.current?.id
        );
        setPendingStorageCleanupsCount(getPendingStorageCleanups().length);
        if (!res.ok) return res;
        setTasks((prev) => prev.filter((t) => t.id !== taskId));
        setPortfolioTasks((prev) => prev.filter((t) => t.id !== taskId));
        return res;
      }
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setPortfolioTasks((prev) => prev.filter((t) => t.id !== taskId));
      return { ok: true };
    },
    [tasks, portfolioTasks]
  );

  const handleDeleteParentMeeting = useCallback(
    async (meetingId: string, targetStudentId?: string): Promise<SafeDeleteResult> => {
      const target =
        parentMeetings.find((m) => m.id === meetingId) ||
        portfolioMeetings.find((m) => m.id === meetingId);
      const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteParentMeetingSafely(
          meetingId,
          effectiveStudentId,
          userRef.current?.id
        );
        if (!res.ok) return res;
        setParentMeetings((prev) => prev.filter((m) => m.id !== meetingId));
        setPortfolioMeetings((prev) => prev.filter((m) => m.id !== meetingId));
        return res;
      }
      setParentMeetings((prev) => prev.filter((m) => m.id !== meetingId));
      setPortfolioMeetings((prev) => prev.filter((m) => m.id !== meetingId));
      return { ok: true };
    },
    [parentMeetings, portfolioMeetings]
  );

  const handleDeleteBranchEvaluation = useCallback(
    async (evalId: string, branchId: string, targetStudentId?: string): Promise<SafeDeleteResult> => {
      const target =
        branchEvaluations.find((ev) => ev.id === evalId || ev.branch_id === branchId) ||
        portfolioBranchEvaluations.find((ev) => ev.id === evalId || ev.branch_id === branchId);
      const effectiveStudentId = targetStudentId || target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteBranchEvaluationSafely(
          evalId,
          branchId,
          effectiveStudentId,
          userRef.current?.id
        );
        if (!res.ok) return res;
        setBranchEvaluations((prev) =>
          prev.filter((ev) => ev.id !== evalId && ev.branch_id !== branchId)
        );
        setPortfolioBranchEvaluations((prev) =>
          prev.filter((ev) => ev.id !== evalId)
        );
        return res;
      }
      setBranchEvaluations((prev) =>
        prev.filter((ev) => ev.id !== evalId && ev.branch_id !== branchId)
      );
      setPortfolioBranchEvaluations((prev) =>
        prev.filter((ev) => ev.id !== evalId)
      );
      return { ok: true };
    },
    [branchEvaluations, portfolioBranchEvaluations]
  );

  const handleDeleteRewardClaim = useCallback(
    async (claimId: string): Promise<SafeDeleteResult> => {
      const target =
        claims.find((c) => c.id === claimId) ||
        portfolioClaims.find((c) => c.id === claimId);
      const targetStudentId = target?.student_id || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteRewardClaimSafely(
          claimId,
          targetStudentId,
          userRef.current?.id
        );
        if (!res.ok) return res;
      }

      if (
        target &&
        (target.status === 'Bekliyor' ||
          target.status === 'Onaylandı' ||
          target.status === 'Teslim bekliyor')
      ) {
        const isSelectedStudent = targetStudentId === studentIdRef.current;
        if (isSelectedStudent) {
          const nextSpendable = spendableXpRef.current + target.xp_locked;
          const nextBlocked = Math.max(0, blockedXpRef.current - target.xp_locked);
          spendableXpRef.current = nextSpendable;
          blockedXpRef.current = nextBlocked;
          setSpendableXp(nextSpendable);
          setStudentState((s) => ({
            ...s,
            blocked_xp: nextBlocked,
          }));
        }
        setCoachStudents((prev) =>
          prev.map((cs) =>
            cs.id === targetStudentId
              ? {
                  ...cs,
                  xp: (cs.xp ?? 0) + target.xp_locked,
                  blocked_xp: Math.max(0, (cs.blocked_xp ?? 0) - target.xp_locked),
                }
              : cs
          )
        );
        setRewards((prev) =>
          prev.map((r) => (r.id === target.reward_id ? { ...r, stock: r.stock + 1 } : r))
        );
      }

      setClaims((prev) => prev.filter((c) => c.id !== claimId));
      setPortfolioClaims((prev) => prev.filter((c) => c.id !== claimId));
      return { ok: true };
    },
    [claims, portfolioClaims]
  );

  const handleDeleteXpLog = useCallback(
    async (logId: string): Promise<SafeDeleteResult> => {
      const target =
        xpLogs.find((l) => l.id === logId) ||
        portfolioXpTransactionsRef.current.find((tx) => tx.id === logId);
      const effectiveStudentId =
        (target && 'student_id' in target ? target.student_id : target?.user_id) ||
        studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteXpTransactionSafely(
          logId,
          effectiveStudentId,
          userRef.current?.id
        );
        if (!res.ok) return res;
      }
      setXpLogs((prev) => prev.filter((l) => l.id !== logId));
      setXpTransactions((prev) => prev.filter((tx) => tx.id !== logId));
      setPortfolioXpTransactions((prev) => prev.filter((tx) => tx.id !== logId));
      return { ok: true };
    },
    [xpLogs]
  );

  const handleDeleteMessage = useCallback(
    async (messageId: string): Promise<SafeDeleteResult> => {
      const targetStudentId =
        activeRoleRef.current === 'student'
          ? userRef.current?.id || studentIdRef.current
          : activeChatStudentIdRef.current || studentIdRef.current;
      if (isRealAuthRef.current && !userRef.current?.isDemo) {
        const res = await deleteMessageSafely(
          messageId,
          targetStudentId,
          userRef.current?.id
        );
        if (!res.ok) return res;
      }
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== messageId);
        if (activeRoleRef.current === 'coach' && targetStudentId) {
          const unreadCount = next.filter((m) =>
            isIncomingUnreadMessage(m, 'coach', userRef.current?.id)
          ).length;
          const lastMessage = next[next.length - 1];
          setCoachMessageThreads((threads) => ({
            ...threads,
            [targetStudentId]: { unreadCount, lastMessage },
          }));
        }
        return next;
      });
      return { ok: true };
    },
    []
  );

  const handleClearMessages = useCallback(async (): Promise<SafeDeleteResult> => {
    const targetStudentId =
      studentIdRef.current || (activeRoleRef.current === 'student' ? userRef.current?.id || '' : '');
    if (isRealAuthRef.current && !userRef.current?.isDemo) {
      const res = await deleteAllMessagesForStudentSafely(
        targetStudentId,
        userRef.current?.id
      );
      if (!res.ok) return res;
    }
    setMessages([]);
    if (activeRoleRef.current === 'coach' && targetStudentId) {
      setCoachMessageThreads((threads) => ({
        ...threads,
        [targetStudentId]: { unreadCount: 0, lastMessage: undefined },
      }));
    }
    return { ok: true };
  }, []);

  const handleRequestReward = async (
    reward: RewardItem
  ): Promise<{ ok: boolean; message: string }> => {
    if (activeRoleRef.current !== 'student') {
      return { ok: false, message: 'Ödül talebi yalnızca öğrenci hesabı üzerinden oluşturulabilir.' };
    }
    if (rewardRequestLockRef.current.has(reward.id)) {
      return { ok: false, message: 'Ödül talebiniz işleniyor, lütfen bekleyin.' };
    }
    if (isRealAuthRef.current) {
      if (!student.coach_id || (reward.coach_id && reward.coach_id !== student.coach_id)) {
        return {
          ok: false,
          message: 'Bu ödül bağlı olduğunuz koçun aktif kataloğuna ait değil.',
        };
      }
    }
    if (!reward.active || reward.archived) {
      return { ok: false, message: 'Bu ödül şu anda aktif değil.' };
    }
    if (reward.stock <= 0) {
      return { ok: false, message: 'Ödül stoğu tükenmiştir.' };
    }
    if (spendableXpRef.current < reward.xp_cost) {
      return {
        ok: false,
        message: `Yetersiz XP. Bu ödül için ${reward.xp_cost - spendableXpRef.current} XP daha gerekiyor.`,
      };
    }

    const activeCount = claims.filter(
      (c) =>
        c.reward_id === reward.id &&
        c.student_id === student.id &&
        c.status !== 'Reddedildi' &&
        c.status !== 'İptal edildi'
    ).length;

    if (activeCount >= reward.per_student_limit) {
      return {
        ok: false,
        message: `Bu ödül için kişi başı limit (${reward.per_student_limit}) dolmuştur.`,
      };
    }

    rewardRequestLockRef.current.add(reward.id);

    const claimId = isRealAuthRef.current
      ? ensureUuid(`clm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
      : `clm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    const newClaim: RewardClaim = {
      id: claimId,
      reward_id: reward.id,
      reward_title: reward.title,
      reward_category: reward.category,
      student_id: student.id,
      student_name: student.full_name,
      xp_locked: reward.xp_cost,
      status: 'Bekliyor',
      requested_at: nowIso,
      updated_at: nowIso,
    };

    const prevSpendable = spendableXpRef.current;
    const prevBlocked = blockedXpRef.current;
    const nextSpendable = Math.max(0, prevSpendable - reward.xp_cost);
    const nextBlocked = prevBlocked + reward.xp_cost;
    const lockTx: XpTransaction = {
      id: `xp-lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action_key: `reward_lock_${claimId}`,
      source: 'odul_bloke',
      label: `Ödül Talebi Blokesi: ${reward.title}`,
      amount: -reward.xp_cost,
      created_at: nowIso,
    };

    const rollbackOptimisticRequest = () => {
      spendableXpRef.current = prevSpendable;
      blockedXpRef.current = prevBlocked;
      setSpendableXp(prevSpendable);
      setStudentState((s) => ({ ...s, blocked_xp: prevBlocked }));
      setRewards((prev) =>
        prev.map((r) => (r.id === reward.id ? { ...r, stock: reward.stock } : r))
      );
      setClaims((prev) => prev.filter((c) => c.id !== claimId));
      setXpTransactions((prev) => prev.filter((x) => x.id !== lockTx.id));
    };

    try {
      spendableXpRef.current = nextSpendable;
      blockedXpRef.current = nextBlocked;
      setSpendableXp(nextSpendable);
      setStudentState((s) => ({
        ...s,
        blocked_xp: nextBlocked,
      }));
      setRewards((prev) =>
        prev.map((r) => (r.id === reward.id ? { ...r, stock: Math.max(0, r.stock - 1) } : r))
      );
      setClaims((prev) => [newClaim, ...prev]);
      setPortfolioClaims((prev) => [newClaim, ...prev]);
      setXpTransactions((prev) => [lockTx, ...prev]);

      if (isRealAuthRef.current) {
        const targetStudentId = studentIdRef.current;
        const rpcRes = await requestRewardClaimAtomic({
          studentId: targetStudentId,
          rewardId: reward.id,
          claimId,
          xpCost: reward.xp_cost,
          rewardTitle: reward.title,
          rewardCategory: reward.category,
          studentName: student.full_name,
        });
        if (!rpcRes.ok) {
          rollbackOptimisticRequest();
          setPortfolioClaims((prev) => prev.filter((c) => c.id !== claimId));
          return {
            ok: false,
            message:
              rpcRes.error ||
              'Atomik ödül talebi veritabanı tarafından reddedildi veya şema eksik.',
          };
        }

        void emitAdminRewardClaimNotification({
          studentId: targetStudentId,
          studentName: student.full_name,
          rewardTitle: reward.title,
          xpCost: reward.xp_cost,
        });

        if (typeof rpcRes.newXp === 'number') {
          spendableXpRef.current = rpcRes.newXp;
          setSpendableXp(rpcRes.newXp);
        }
        if (typeof rpcRes.newBlocked === 'number') {
          blockedXpRef.current = rpcRes.newBlocked;
          setStudentState((s) => ({ ...s, blocked_xp: rpcRes.newBlocked! }));
        }
        if (typeof rpcRes.newStock === 'number') {
          setRewards((prev) =>
            prev.map((r) => (r.id === reward.id ? { ...r, stock: rpcRes.newStock! } : r))
          );
        }
      }

      return {
        ok: true,
        message: `"${reward.title}" için talebiniz oluşturuldu ve ${reward.xp_cost} XP koç onayı sürecinde bloke edildi.`,
      };
    } finally {
      setTimeout(() => {
        rewardRequestLockRef.current.delete(reward.id);
      }, 600);
    }
  };

  const handleCancelOrRejectClaim = async (
    claimId: string,
    targetStatus: 'İptal edildi' | 'Reddedildi',
    coachNote?: string
  ): Promise<PersistResult> => {
    if (processingClaimIdsRef.current.has(claimId)) {
      return { ok: false, error: 'Bu talep üzerinde zaten işlem yapılıyor.' };
    }
    if (targetStatus === 'Reddedildi' && !coachNote?.trim()) {
      return { ok: false, error: 'Reddetme işlemi için gerekçe zorunludur.' };
    }
    const target =
      claims.find((c) => c.id === claimId) ||
      portfolioClaims.find((c) => c.id === claimId);
    if (
      !target ||
      target.status === 'Reddedildi' ||
      target.status === 'İptal edildi' ||
      target.status === 'Tamamlandı'
    ) {
      return { ok: false, error: 'Sonuçlanmış veya bulunamayan talep tekrar işlenemez.' };
    }

    const targetStudentId = target.student_id || studentIdRef.current;
    const isSelectedStudent = targetStudentId === studentIdRef.current;
    const alreadyRefunded = xpTransactions.some(
      (tx) => tx.action_key === `reward_refund_${claimId}`
    );
    processingClaimIdsRef.current.add(claimId);

    const prevSpendable = spendableXpRef.current;
    const prevBlocked = blockedXpRef.current;
    const nextSpendable = alreadyRefunded
      ? prevSpendable
      : prevSpendable + target.xp_locked;
    const nextBlocked = alreadyRefunded
      ? prevBlocked
      : Math.max(0, prevBlocked - target.xp_locked);

    const targetReward = rewards.find((r) => r.id === target.reward_id);
    const prevRewardStock = targetReward?.stock ?? 0;
    const prevCoachStudents = coachStudentsRef.current;
    const updatedClaim: RewardClaim = {
      ...target,
      status: targetStatus,
      coach_note: coachNote?.trim() || target.coach_note,
      updated_at: new Date().toISOString(),
    };
    const refundTx: XpTransaction = {
      id: `xp-refund-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action_key: `reward_refund_${claimId}`,
      source: 'odul_iade',
      label: `Ödül XP İadesi (${targetStatus}): ${target.reward_title}`,
      amount: target.xp_locked,
      created_at: new Date().toISOString(),
    };

    const rollbackClaimCancel = () => {
      if (isSelectedStudent) {
        spendableXpRef.current = prevSpendable;
        blockedXpRef.current = prevBlocked;
        setSpendableXp(prevSpendable);
        setStudentState((s) => ({ ...s, blocked_xp: prevBlocked }));
      }
      setCoachStudents(prevCoachStudents);
      if (!alreadyRefunded) {
        setRewards((prev) =>
          prev.map((r) =>
            r.id === target.reward_id ? { ...r, stock: prevRewardStock } : r
          )
        );
        if (isSelectedStudent) {
          setXpTransactions((prev) => prev.filter((tx) => tx.id !== refundTx.id));
        }
      }
      setClaims((prev) => prev.map((c) => (c.id === claimId ? target : c)));
      setPortfolioClaims((prev) => prev.map((c) => (c.id === claimId ? target : c)));
    };

    try {
      if (!alreadyRefunded) {
        if (isSelectedStudent) {
          spendableXpRef.current = nextSpendable;
          blockedXpRef.current = nextBlocked;
          setSpendableXp(nextSpendable);
          setStudentState((s) => ({
            ...s,
            blocked_xp: nextBlocked,
          }));
          setXpTransactions((prev) => [refundTx, ...prev]);
        }
        setCoachStudents((prev) =>
          prev.map((cs) =>
            cs.id === targetStudentId
              ? {
                  ...cs,
                  xp: (cs.xp ?? 0) + target.xp_locked,
                  blocked_xp: Math.max(0, (cs.blocked_xp ?? 0) - target.xp_locked),
                }
              : cs
          )
        );
        setRewards((prev) =>
          prev.map((r) => (r.id === target.reward_id ? { ...r, stock: r.stock + 1 } : r))
        );
      }
      setClaims((prev) => prev.map((c) => (c.id === claimId ? updatedClaim : c)));
      setPortfolioClaims((prev) => prev.map((c) => (c.id === claimId ? updatedClaim : c)));

      if (isRealAuthRef.current) {
        const rpcRes = await processRewardClaimAtomic({
          claimId,
          nextStatus: targetStatus,
          coachNote: coachNote?.trim() || target.coach_note,
        });
        if (!rpcRes.ok) {
          rollbackClaimCancel();
          return {
            ok: false,
            code: rpcRes.code,
            schemaMismatch: rpcRes.schemaMismatch,
            error: rpcRes.error || 'Atomik ödül talebi güncellemesi veritabanında tamamlanamadı.',
          };
        }

        if (isSelectedStudent) {
          if (typeof rpcRes.newXp === 'number') {
            spendableXpRef.current = rpcRes.newXp;
            setSpendableXp(rpcRes.newXp);
          }
          if (typeof rpcRes.newBlocked === 'number') {
            blockedXpRef.current = rpcRes.newBlocked;
            setStudentState((s) => ({ ...s, blocked_xp: rpcRes.newBlocked! }));
          }
        }
        if (typeof rpcRes.newXp === 'number' || typeof rpcRes.newBlocked === 'number') {
          setCoachStudents((prev) =>
            prev.map((cs) =>
              cs.id === targetStudentId
                ? {
                    ...cs,
                    ...(typeof rpcRes.newXp === 'number' ? { xp: rpcRes.newXp } : {}),
                    ...(typeof rpcRes.newBlocked === 'number' ? { blocked_xp: rpcRes.newBlocked } : {}),
                  }
                : cs
            )
          );
        }
        if (typeof rpcRes.newStock === 'number') {
          setRewards((prev) =>
            prev.map((r) => (r.id === target.reward_id ? { ...r, stock: rpcRes.newStock! } : r))
          );
        }
      }
      return { ok: true };
    } finally {
      setTimeout(() => {
        processingClaimIdsRef.current.delete(claimId);
      }, 600);
    }
  };

  const handleProcessClaim = async (
    claimId: string,
    nextStatus: RewardClaimStatus,
    coachNote?: string
  ): Promise<PersistResult> => {
    if (processingClaimIdsRef.current.has(claimId)) {
      return { ok: false, error: 'Bu talep üzerinde zaten işlem yapılıyor.' };
    }
    const target =
      claims.find((c) => c.id === claimId) ||
      portfolioClaims.find((c) => c.id === claimId);
    if (
      !target ||
      target.status === 'Tamamlandı' ||
      target.status === 'Reddedildi' ||
      target.status === 'İptal edildi'
    ) {
      return { ok: false, error: 'Sonuçlanmış talep üzerinde tekrar işlem yapılamaz.' };
    }

    if (nextStatus === 'Reddedildi' || nextStatus === 'İptal edildi') {
      if (nextStatus === 'Reddedildi' && !coachNote?.trim()) {
        return { ok: false, error: 'Reddetme için gerekçe yazılması zorunludur.' };
      }
      return handleCancelOrRejectClaim(claimId, nextStatus, coachNote);
    }

    if (
      nextStatus === 'Onaylandı' &&
      (target.status === 'Onaylandı' || target.status === 'Teslim bekliyor')
    ) {
      return { ok: false, error: 'Bu talep zaten onaylanmış.' };
    }

    if (nextStatus === 'Teslim bekliyor' && target.status === 'Teslim bekliyor') {
      return { ok: false, error: 'Bu talep zaten teslimat aşamasında.' };
    }

    processingClaimIdsRef.current.add(claimId);
    const nowIso = new Date().toISOString();
    const resolvedCoachActorId = isUuid(userRef.current?.id)
      ? userRef.current.id
      : isUuid(coachIdRef.current)
      ? coachIdRef.current
      : undefined;

    const targetStudentId = target.student_id || studentIdRef.current;
    const isSelectedStudent = targetStudentId === studentIdRef.current;
    const prevCoachStudents = coachStudentsRef.current;

    const updatedClaim: RewardClaim = {
      ...target,
      status: nextStatus,
      coach_note: coachNote?.trim() || target.coach_note,
      updated_at: nowIso,
      delivered_at: nextStatus === 'Tamamlandı' ? nowIso : target.delivered_at,
      delivered_by:
        nextStatus === 'Tamamlandı' ? resolvedCoachActorId || target.delivered_by : target.delivered_by,
    };

    const prevBlocked = blockedXpRef.current;
    let nextBlocked = prevBlocked;

    const rollbackClaimProcess = () => {
      setClaims((prev) => prev.map((c) => (c.id === claimId ? target : c)));
      setPortfolioClaims((prev) => prev.map((c) => (c.id === claimId ? target : c)));
      setCoachStudents(prevCoachStudents);
      if (nextStatus === 'Tamamlandı' && isSelectedStudent) {
        blockedXpRef.current = prevBlocked;
        setStudentState((s) => ({ ...s, blocked_xp: prevBlocked }));
      }
    };

    try {
      setClaims((prev) => prev.map((c) => (c.id === claimId ? updatedClaim : c)));
      setPortfolioClaims((prev) => prev.map((c) => (c.id === claimId ? updatedClaim : c)));

      if (nextStatus === 'Tamamlandı') {
        if (isSelectedStudent) {
          nextBlocked = Math.max(0, prevBlocked - target.xp_locked);
          blockedXpRef.current = nextBlocked;
          setStudentState((s) => ({
            ...s,
            blocked_xp: nextBlocked,
          }));
        }
        setCoachStudents((prev) =>
          prev.map((cs) =>
            cs.id === targetStudentId
              ? {
                  ...cs,
                  blocked_xp: Math.max(0, (cs.blocked_xp ?? 0) - target.xp_locked),
                }
              : cs
          )
        );
      }

      if (isRealAuthRef.current) {
        const rpcRes = await processRewardClaimAtomic({
          claimId,
          nextStatus,
          coachNote: coachNote?.trim() || target.coach_note,
        });
        if (!rpcRes.ok) {
          rollbackClaimProcess();
          return {
            ok: false,
            code: rpcRes.code,
            schemaMismatch: rpcRes.schemaMismatch,
            error: rpcRes.error || 'Atomik ödül talebi güncellemesi veritabanında tamamlanamadı.',
          };
        }

        if (typeof rpcRes.newBlocked === 'number') {
          if (isSelectedStudent) {
            blockedXpRef.current = rpcRes.newBlocked;
            setStudentState((s) => ({ ...s, blocked_xp: rpcRes.newBlocked! }));
          }
          setCoachStudents((prev) =>
            prev.map((cs) =>
              cs.id === targetStudentId ? { ...cs, blocked_xp: rpcRes.newBlocked! } : cs
            )
          );
        }
      }
      return { ok: true };
    } finally {
      setTimeout(() => {
        processingClaimIdsRef.current.delete(claimId);
      }, 600);
    }
  };

  const handleSaveReward = async (
    reward: RewardItem
  ): Promise<PersistResult<RewardItem>> => {
    const resolvedCoachId = isUuid(userRef.current?.id)
      ? userRef.current.id
      : isUuid(coachIdRef.current)
      ? coachIdRef.current
      : undefined;

    const preparedReward: RewardItem = {
      ...reward,
      id: isRealAuthRef.current ? ensureUuid(reward.id) : reward.id,
      coach_id: resolvedCoachId || reward.coach_id,
    };

    if (!isRealAuthRef.current) {
      setRewards((prev) => {
        const exists = prev.some((r) => r.id === preparedReward.id);
        return exists
          ? prev.map((r) => (r.id === preparedReward.id ? preparedReward : r))
          : [preparedReward, ...prev];
      });
      return { ok: true, data: preparedReward };
    }

    const res = await persistRewardItem(preparedReward, resolvedCoachId);
    if (!res.ok) {
      return res;
    }

    const savedItem = res.data || preparedReward;
    const verifyRes = await loadRewardsFromSupabase({
      userId: savedItem.coach_id || resolvedCoachId,
      role: 'coach',
    });
    if (verifyRes.ok) {
      setRewards(verifyRes.rewards);
      setRewardsLoadError(null);
    } else {
      setRewards((prev) => {
        const exists = prev.some((r) => r.id === savedItem.id);
        return exists
          ? prev.map((r) => (r.id === savedItem.id ? savedItem : r))
          : [savedItem, ...prev];
      });
    }
    return { ok: true, data: savedItem };
  };

  const handleToggleRewardActive = async (
    rewardId: string
  ): Promise<PersistResult<RewardItem>> => {
    const target = rewards.find((r) => r.id === rewardId);
    if (!target) {
      return { ok: false, error: 'Ödül kaydı bulunamadı.' };
    }
    const nextItem: RewardItem = { ...target, active: !target.active };
    const resolvedCoachId = isUuid(userRef.current?.id)
      ? userRef.current.id
      : isUuid(coachIdRef.current)
      ? coachIdRef.current
      : undefined;

    setRewards((prev) => prev.map((r) => (r.id === rewardId ? nextItem : r)));

    if (!isRealAuthRef.current) {
      return { ok: true, data: nextItem };
    }

    const res = await persistRewardItem(nextItem, resolvedCoachId);
    if (!res.ok) {
      setRewards((prev) => prev.map((r) => (r.id === rewardId ? target : r)));
      return res;
    }
    return { ok: true, data: res.data || nextItem };
  };

  const handleArchiveReward = async (
    reward: RewardItem
  ): Promise<RewardSafeMutationResult> => {
    const resolvedCoachId = isUuid(userRef.current?.id)
      ? userRef.current.id
      : isUuid(coachIdRef.current)
      ? coachIdRef.current
      : undefined;

    if (!isRealAuthRef.current) {
      const archivedItem: RewardItem = {
        ...reward,
        archived: true,
        deleted_at: new Date().toISOString(),
        active: false,
      };
      setRewards((prev) => prev.map((r) => (r.id === reward.id ? archivedItem : r)));
      return { ok: true, action: 'archived', reward: archivedItem };
    }

    const res = await deleteOrArchiveRewardSafely(reward, resolvedCoachId, { archiveOnly: true });
    if (!res.ok) return res;
    if (res.reward) {
      setRewards((prev) => prev.map((r) => (r.id === reward.id ? res.reward! : r)));
    }
    return res;
  };

  const handleRestoreReward = async (
    reward: RewardItem
  ): Promise<RewardSafeMutationResult> => {
    const resolvedCoachId = isUuid(userRef.current?.id)
      ? userRef.current.id
      : isUuid(coachIdRef.current)
      ? coachIdRef.current
      : undefined;

    if (!isRealAuthRef.current) {
      const restoredItem: RewardItem = {
        ...reward,
        archived: false,
        deleted_at: null,
        active: true,
      };
      setRewards((prev) => prev.map((r) => (r.id === reward.id ? restoredItem : r)));
      return { ok: true, action: 'restored', reward: restoredItem };
    }

    const res = await restoreArchivedRewardSafely(reward, resolvedCoachId, true);
    if (!res.ok) return res;
    if (res.reward) {
      setRewards((prev) => prev.map((r) => (r.id === reward.id ? res.reward! : r)));
    }
    return res;
  };

  const handleDeleteReward = async (
    reward: RewardItem
  ): Promise<RewardSafeMutationResult> => {
    const resolvedCoachId = isUuid(userRef.current?.id)
      ? userRef.current.id
      : isUuid(coachIdRef.current)
      ? coachIdRef.current
      : undefined;

    if (!isRealAuthRef.current) {
      const hasClaims = claims.some((c) => c.reward_id === reward.id);
      if (hasClaims) {
        const archivedItem: RewardItem = {
          ...reward,
          archived: true,
          deleted_at: new Date().toISOString(),
          active: false,
        };
        setRewards((prev) => prev.map((r) => (r.id === reward.id ? archivedItem : r)));
        return { ok: true, action: 'archived', claimCount: 1, reward: archivedItem };
      }
      setRewards((prev) => prev.filter((r) => r.id !== reward.id));
      return { ok: true, action: 'deleted', claimCount: 0 };
    }

    const res = await deleteOrArchiveRewardSafely(reward, resolvedCoachId);
    if (!res.ok) return res;
    if (res.action === 'deleted') {
      setRewards((prev) => prev.filter((r) => r.id !== reward.id));
    } else if (res.action === 'archived' && res.reward) {
      setRewards((prev) => prev.map((r) => (r.id === reward.id ? res.reward! : r)));
    }
    return res;
  };

  const handleSendMessage = async (text: string): Promise<PersistResult> => {
    const trimmed = text.trim();
    if (!trimmed) {
      return { ok: false, error: 'Mesaj metni boş olamaz.' };
    }
    if (sendingMessageLockRef.current) {
      return { ok: false, error: 'Önceki mesaj gönderiliyor, lütfen bekleyin.' };
    }
    const targetStudentId =
      activeRole === 'student'
        ? userRef.current?.id || studentIdRef.current
        : activeChatStudentIdRef.current || studentIdRef.current;
    const targetCoachId =
      activeRole === 'coach'
        ? userRef.current?.id || coachIdRef.current
        : studentState.coach_id || coachIdRef.current;
    const senderId =
      activeRole === 'coach'
        ? userRef.current?.id || coachIdRef.current
        : userRef.current?.id || targetStudentId;

    if (isRealAuthRef.current && (!isUuid(targetStudentId) || !isUuid(senderId))) {
      const errMsg = 'Mesaj gönderebilmek için geçerli oturum veya öğrenci kimliği bulunamadı.';
      setMessageSyncError(errMsg);
      return { ok: false, error: errMsg };
    }
    if (isRealAuthRef.current && activeRole === 'student' && !isUuid(targetCoachId)) {
      const errMsg = 'Henüz size atanmış bir koç bulunamadığı için mesaj gönderilemedi.';
      setMessageSyncError(errMsg);
      return { ok: false, error: errMsg };
    }
    const receiverId = activeRole === 'coach' ? targetStudentId : targetCoachId;
    if (isRealAuthRef.current && (!isUuid(receiverId) || senderId === receiverId)) {
      const errMsg =
        senderId === receiverId
          ? 'Kendinize mesaj gönderemezsiniz.'
          : 'Mesaj gönderebilmek için geçerli bir alıcı bulunamadı.';
      setMessageSyncError(errMsg);
      return { ok: false, error: errMsg };
    }

    const nowIso = new Date().toISOString();
    const msgId = isRealAuthRef.current
      ? ensureUuid(`m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
      : `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const newMsg: CoachMessage = {
      id: msgId,
      sender_id: senderId,
      sender_name: activeRole === 'coach' ? coachProfile.full_name : student.full_name,
      sender_role: activeRole,
      message: trimmed,
      created_at: new Date(nowIso).toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      created_at_iso: nowIso,
      read: false,
    };

    if (!isRealAuthRef.current) {
      setMessages((prev) => deduplicateAndSortMessages([...prev, newMsg]));
      if (activeRole === 'coach' && targetStudentId) {
        setCoachMessageThreads((prev) => ({
          ...prev,
          [targetStudentId]: {
            unreadCount: prev[targetStudentId]?.unreadCount ?? 0,
            lastMessage: newMsg,
          },
        }));
      }
      return { ok: true };
    }

    sendingMessageLockRef.current = true;
    try {
      setMessageSyncError(null);
      const res = await persistMessage(targetStudentId, newMsg, targetCoachId);
      if (!res.ok) {
        setMessageSyncError(res.error || 'Mesaj veritabanına kaydedilemedi.');
        return res;
      }
      let nextMsgs: CoachMessage[] = [];
      setMessages((prev) => {
        nextMsgs = deduplicateAndSortMessages([...prev, newMsg]);
        return nextMsgs;
      });
      if (activeRole === 'coach' && targetStudentId) {
        const unreadCount = nextMsgs.filter((m) =>
          isIncomingUnreadMessage(m, 'coach', userRef.current?.id)
        ).length;
        setCoachMessageThreads((prev) => ({
          ...prev,
          [targetStudentId]: {
            unreadCount,
            lastMessage: newMsg,
          },
        }));
      }
      void handleRefreshMessages();
    } finally {
      sendingMessageLockRef.current = false;
    }
    return { ok: true };
  };

  const handleMarkMessagesRead = useCallback(
    (threadStudentId?: string) => {
      const currentUserId = userRef.current?.id;
      const targetStudentId =
        activeRole === 'student'
          ? currentUserId || studentIdRef.current
          : threadStudentId || activeChatStudentIdRef.current || studentIdRef.current;
      if (!targetStudentId) return;

      const isActiveDisplayedThread =
        activeRole === 'student' ||
        targetStudentId === (activeChatStudentIdRef.current || studentIdRef.current);

      if (isActiveDisplayedThread) {
        setMessages((prev) => {
          const hasUnread = prev.some((m) =>
            isIncomingUnreadMessage(m, activeRole, currentUserId)
          );
          if (!hasUnread) return prev;
          return prev.map((m) =>
            isIncomingUnreadMessage(m, activeRole, currentUserId)
              ? { ...m, read: true }
              : m
          );
        });
      }

      if (activeRole === 'coach') {
        setCoachMessageThreads((prev) => {
          const cur = prev[targetStudentId];
          if (!cur || cur.unreadCount === 0) return prev;
          return {
            ...prev,
            [targetStudentId]: {
              ...cur,
              unreadCount: 0,
              lastMessage:
                cur.lastMessage &&
                isIncomingUnreadMessage(cur.lastMessage, 'coach', currentUserId)
                  ? { ...cur.lastMessage, read: true }
                  : cur.lastMessage,
            },
          };
        });
      }

      if (isRealAuthRef.current && isUuid(targetStudentId)) {
        void markMessagesReadInSupabase(
          targetStudentId,
          activeRole === 'coach' ? 'student' : 'coach'
        ).then((res) => {
          if (!res.ok && res.error) {
            setMessageSyncError(res.error);
          }
        });
      }
    },
    [activeRole]
  );

  const handleUpdateStudent = (updated: Partial<StudentProfile>) => {
    setStudent((prev) => ({ ...prev, ...updated }));
    if (isRealAuthRef.current) {
      void persistProfileUpdate(studentIdRef.current, updated, 'student');
      if (
        activeRoleRef.current === 'student' &&
        (updated.hero_name !== undefined ||
          updated.hero_avatar !== undefined ||
          updated.leaderboard_visibility !== undefined ||
          updated.visibility !== undefined)
      ) {
        void syncHeroProfileToSupabase({
          userId: studentIdRef.current,
          isDemoUser: Boolean(userRef.current?.isDemo),
          heroName: updated.hero_name,
          heroAvatar: updated.hero_avatar
            ? normalizeCharacterAppearance(updated.hero_avatar as Partial<CharacterAppearanceConfig>)
            : undefined,
          leaderboardVisibility:
            updated.leaderboard_visibility || updated.visibility?.leaderboard_mode,
          visibility: updated.visibility,
        });
      }
    }
  };

  const handleUpdateCoachProfile = (updated: Partial<CoachProfile>) => {
    setCoachProfile((prev) => ({ ...prev, ...updated }));
    setStudent((prev) => ({
      ...prev,
      coach_name: updated.full_name ?? prev.coach_name,
      coach_title: updated.title ?? prev.coach_title,
      coach_avatar: updated.avatar_url !== undefined ? updated.avatar_url : prev.coach_avatar,
    }));
    if (isRealAuthRef.current) {
      void persistProfileUpdate(coachIdRef.current, updated, 'coach');
    }
  };

  const handleSaveBranchEvaluation = (
    evalItem: BranchTeacherEvaluation,
    targetStudentId?: string
  ) => {
    const effectiveStudentId = targetStudentId || evalItem.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const nextEval: BranchTeacherEvaluation = {
      ...evalItem,
      student_id: effectiveStudentId,
    };
    if (isSelectedStudent) {
      setBranchEvaluations((prev) => {
        const idx = prev.findIndex((item) => item.branch_id === nextEval.branch_id);
        if (idx >= 0) {
          return prev.map((item, i) => (i === idx ? nextEval : item));
        }
        return [nextEval, ...prev];
      });
    }
    setPortfolioBranchEvaluations((prev) => {
      const idx = prev.findIndex(
        (item) =>
          item.id === nextEval.id ||
          (item.student_id === effectiveStudentId && item.branch_id === nextEval.branch_id)
      );
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? nextEval : item));
      }
      return [nextEval, ...prev];
    });
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistBranchEvaluation(effectiveStudentId, nextEval, coachIdRef.current);
    }
  };

  const handleAddParentMeeting = (meeting: ParentMeeting, targetStudentId?: string) => {
    if (activeRole !== 'coach') return;
    const effectiveStudentId = targetStudentId || meeting.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const nextMeeting: ParentMeeting = {
      ...meeting,
      student_id: effectiveStudentId,
    };
    if (isSelectedStudent) {
      setParentMeetings((prev) => [nextMeeting, ...prev]);
    }
    setPortfolioMeetings((prev) => [nextMeeting, ...prev]);
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistMeeting(
        effectiveStudentId,
        nextMeeting,
        coachIdRef.current,
        isSelectedStudent ? coachEvaluation?.private_note : undefined
      );
    }
  };

  const handleUpdateParentMeeting = (meeting: ParentMeeting, targetStudentId?: string) => {
    if (activeRole !== 'coach') return;
    const effectiveStudentId = targetStudentId || meeting.student_id || studentIdRef.current;
    const isSelectedStudent = effectiveStudentId === studentIdRef.current;
    const nextMeeting: ParentMeeting = {
      ...meeting,
      student_id: effectiveStudentId,
    };
    if (isSelectedStudent) {
      setParentMeetings((prev) => prev.map((m) => (m.id === nextMeeting.id ? nextMeeting : m)));
    }
    setPortfolioMeetings((prev) => prev.map((m) => (m.id === nextMeeting.id ? nextMeeting : m)));
    if (isRealAuthRef.current && isUuid(effectiveStudentId)) {
      void persistMeeting(
        effectiveStudentId,
        nextMeeting,
        coachIdRef.current,
        isSelectedStudent ? coachEvaluation?.private_note : undefined
      );
    }
  };

  const handleSaveCoachEvaluation = (evalData: CoachStudentEvaluation) => {
    if (activeRole !== 'coach') return;
    setCoachEvaluation(evalData);
  };

  const handleSaveStudentSelfEvaluation = (selfEval: StudentSelfEvaluation) => {
    setStudentSelfEvaluation(selfEval);
  };

  const handleSelectCoachNavItem = (item: CoachNavItemConfig) => {
    if (activeRole !== 'coach') return;
    if (item.target === 'mesajlar-frekans') {
      setActiveTab('mesajlar-frekans');
      setSocialSubTab('messages');
    } else if (item.target === 'bildirimler') {
      setOpenNotificationsTrigger((c) => c + 1);
    } else if (item.target === 'ai-studyo') {
      setCoachAiStudioOpen(true);
    } else if (item.target === 'profilim' || item.target === 'ayarlar') {
      setActiveTab('paket-profil');
      setAccountSubTab('profile');
    } else if (item.target === 'paketlerim' || item.target === 'paket-profil') {
      setActiveTab('paket-profil');
      setAccountSubTab('packages');
    } else if (item.target === 'cikis') {
      void handleLogout();
    } else {
      setActiveTab('koc-paneli');
      if (item.target === 'haftalik-program') {
        setCoachReportsSubView('calendar');
      }
      setCoachSection(item.target as CoachSectionTab);
    }
    setMobileSidebarOpen(false);
  };

  // Draft isolation: Unpublished coach drafts never leak onto student views
  const studentVisibleTasks = useMemo(
    () => tasks.filter((t) => t.published_to_student !== false),
    [tasks]
  );

  const isSuperAdminSession = Boolean(commercial.isSuperAdmin && !user?.isDemo);

  const appNotifications = useMemo<AppNotificationItem[]>(() => {
    const items: AppNotificationItem[] = [];
    const nowMs = Date.now();
    const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
    const isWithinWindow = (iso?: string, keepAlways = false) => {
      if (keepAlways) return true;
      if (!iso) return false;
      const t = Date.parse(iso);
      if (Number.isNaN(t)) return true;
      return nowMs - t <= maxAgeMs;
    };
    const studentNameById = new Map<string, string>();
    coachStudents.forEach((cs) => {
      if (cs.id && cs.full_name) studentNameById.set(cs.id, cs.full_name);
    });
    if (student.id && student.full_name) {
      studentNameById.set(student.id, student.full_name);
    }

    const gameWorldCfg = normalizeGameWorldConfig(commercial.gameWorldConfig);
    const notifCfg = gameWorldCfg.notifications;

    // System announcements (always preserved with original String(ann.id) for existing DB read state)
    if (notifCfg.onWorldAnnouncement) {
      commercial.announcements.forEach((ann) => {
        items.push({
          id: String(ann.id),
          category: 'announcement',
          title: ann.title,
          body: ann.body,
          created_at: ann.created_at,
          priority: ann.priority,
        });
      });

      if (gameWorldCfg.themeAndMotion.worldAnnouncementBanner.trim()) {
        items.push({
          id: `world-banner:v${gameWorldCfg.version}`,
          category: 'announcement',
          title: gameWorldCfg.general.worldName,
          body: gameWorldCfg.themeAndMotion.worldAnnouncementBanner.trim(),
          created_at: gameWorldCfg.updatedAt || new Date().toISOString(),
          priority: 'important',
        });
      }
    }

    const hasAttachment = (url?: string | null) =>
      Boolean(url && url.trim().length > 0 && url.trim() !== 'none');

    if (isSuperAdminSession) {
      commercial.adminNotifications.forEach((n) => {
        items.push({
          id: `admin-notif:${n.id}`,
          category: n.type === 'reward_claim' ? 'reward' : 'admin',
          title: n.title,
          body: n.message,
          created_at: n.created_at,
          priority: n.type === 'payment_request' ? 'billing' : 'important',
          alreadyRead: Boolean(n.read),
          rawAdminNotificationId: n.id,
          targetTab: 'super-admin',
          targetAdminModule: n.type === 'payment_request' ? 'payments' : 'audit',
        });
      });
    } else if (activeRole === 'coach') {
      // 1. Student sends message -> Coach
      if (notifCfg.onMessageReceived) {
        const seenMsgIds = new Set<string>();
        Object.entries(coachMessageThreads).forEach(([sid, thread]) => {
          const lm = thread.lastMessage;
          if (!lm || !isIncomingUnreadMessage(lm, 'coach', user?.id)) return;
          seenMsgIds.add(lm.id);
          const sName = studentNameById.get(sid) || 'Öğrenci';
          items.push({
            id: `msg:${lm.id}`,
            category: 'message',
            title: `${sName} size mesaj gönderdi`,
            body: lm.message,
            created_at: lm.created_at_iso || new Date().toISOString(),
            priority: 'billing',
            alreadyRead: Boolean(lm.read),
            studentId: sid,
            targetTab: 'mesajlar-frekans',
          });
        });
        messages.forEach((m) => {
          if (seenMsgIds.has(m.id)) return;
          if (!isIncomingUnreadMessage(m, 'coach', user?.id)) return;
          const sid = m.student_id || activeChatStudentId || student.id;
          const sName = (sid && studentNameById.get(sid)) || 'Öğrenci';
          items.push({
            id: `msg:${m.id}`,
            category: 'message',
            title: `${sName} size mesaj gönderdi`,
            body: m.message,
            created_at: m.created_at_iso || new Date().toISOString(),
            priority: 'billing',
            alreadyRead: Boolean(m.read),
            studentId: sid,
            targetTab: 'mesajlar-frekans',
          });
        });
      }

      // 2. Student requests help -> Coach
      const taskMap = new Map<string, StudyTask>();
      portfolioTasks.forEach((t) => {
        if (t?.id) taskMap.set(t.id, t);
      });
      tasks.forEach((t) => {
        if (t?.id) taskMap.set(t.id, t);
      });
      taskMap.forEach((t) => {
        const isHelp =
          t.status === 'Yardım istendi' ||
          t.student_feedback === 'Yardım istiyorum';
        if (isHelp) {
          const sid = t.student_id || student.id;
          const sName = (sid && studentNameById.get(sid)) || 'Öğrenci';
          const ts = t.student_feedback_at || t.updated_at || t.created_at || t.due_date;
          items.push({
            id: `coach-help:${t.id}`,
            category: 'help',
            title: `${sName} yardım istedi`,
            body: `${t.title}${t.student_feedback_note ? ` — ${t.student_feedback_note}` : ''}`,
            created_at: ts,
            priority: 'important',
            studentId: sid,
            targetTab: 'koc-paneli',
            targetCoachSection: 'calismalar',
            targetReviewTab: 'help_requests',
          });
        }

        // 3a. Student uploads task proof -> Coach
        if (
          hasAttachment(t.proof_image_url) &&
          (t.status === 'Kanıt Gönderildi' ||
            t.status === 'Kanıt gönderildi' ||
            t.status === 'İnceleme bekliyor')
        ) {
          const sid = t.student_id || student.id;
          const sName = (sid && studentNameById.get(sid)) || 'Öğrenci';
          const ts = t.proof_submitted_at || t.updated_at || t.created_at || t.due_date;
          items.push({
            id: `coach-task-proof:${t.id}`,
            category: 'approval',
            title: `${sName} görev kanıtı yükledi`,
            body: `${t.title} (${t.subject})`,
            created_at: ts,
            priority: 'important',
            studentId: sid,
            targetTab: 'koc-paneli',
            targetCoachSection: 'calismalar',
            targetReviewTab: 'pending_proofs',
          });
        }
      });

      // 3b. Student uploads study proof -> Coach
      const proofMap = new Map<string, StudyProof>();
      portfolioProofs.forEach((p) => {
        if (p?.id) proofMap.set(p.id, p);
      });
      proofs.forEach((p) => {
        if (p?.id) proofMap.set(p.id, p);
      });
      const pendingShadowProofLogIds = new Set<string>();
      proofMap.forEach((p) => {
        if (!hasAttachment(p.image_url)) return;
        if (p.status !== 'İnceleniyor') return;
        if (p.id.startsWith('prf-')) {
          pendingShadowProofLogIds.add(p.id.slice(4));
        }
        const sid = p.student_id || student.id;
        const sName = (sid && studentNameById.get(sid)) || 'Öğrenci';
        const ts = p.created_at || p.date;
        if (!isWithinWindow(ts, true)) return;
        items.push({
          id: `coach-proof:${p.id}`,
          category: 'approval',
          title: `${sName} kanıt yükledi`,
          body: `${p.title} · ${p.subject || 'Çalışma Kanıtı'}`,
          created_at: ts,
          priority: 'important',
          studentId: sid,
          targetTab: 'koc-paneli',
          targetCoachSection: 'calismalar',
          targetReviewTab: 'pending_proofs',
        });
      });

      // 4. Student creates study log -> Coach (avoid duplicate alert if pending shadow proof already alerted)
      const logMap = new Map<string, StudyLog>();
      portfolioStudyLogs.forEach((l) => {
        if (l?.id) logMap.set(l.id, l);
      });
      studyLogs.forEach((l) => {
        if (l?.id) logMap.set(l.id, l);
      });
      logMap.forEach((l) => {
        if (pendingShadowProofLogIds.has(l.id)) return;
        const ts = l.created_at || l.date;
        const isReviewed = l.review_status === 'Onaylandı' || l.review_status === 'Revizyon';
        if (!isWithinWindow(ts, !isReviewed)) return;
        const sid = l.student_id || student.id;
        const sName = (sid && studentNameById.get(sid)) || 'Öğrenci';
        items.push({
          id: `coach-study:${l.id}`,
          category: 'task',
          title: `${sName} yeni çalışma kaydı ekledi`,
          body: `${l.subject}${l.topic ? ` · ${l.topic}` : ''} (${l.duration_minutes || 0} dk${l.solved_questions ? `, ${l.solved_questions} soru` : ''})`,
          created_at: ts,
          priority: 'info',
          alreadyRead: isReviewed ? true : undefined,
          studentId: sid,
          targetTab: 'koc-paneli',
          targetCoachSection: 'calismalar',
          targetReviewTab: 'all_logs',
        });
      });

      // 5. Reward claim created -> Coach
      const claimMap = new Map<string, RewardClaim>();
      portfolioClaims.forEach((c) => {
        if (c?.id) claimMap.set(c.id, c);
      });
      claims.forEach((c) => {
        if (c?.id) claimMap.set(c.id, c);
      });
      claimMap.forEach((c) => {
        if (c.status !== 'Bekliyor') return;
        const sName = c.student_name || studentNameById.get(c.student_id) || 'Öğrenci';
        items.push({
          id: `coach-claim:${c.id}`,
          category: 'reward',
          title: `Yeni Ödül Talebi: ${sName}`,
          body: `${c.reward_title} (${c.xp_locked} XP)`,
          created_at: c.requested_at,
          priority: 'important',
          studentId: c.student_id,
          targetTab: 'koc-paneli',
          targetCoachSection: 'oduller',
          targetCoachRewardsSubTab: 'claims',
        });
      });

      // 6. XP package Havale/EFT top-up requests -> Coach
      xpTopUpOrders.forEach((order) => {
        if (
          order.status !== 'submitted' &&
          order.status !== 'under_review' &&
          order.status !== 'bank_verified'
        ) {
          return;
        }
        const sName =
          order.student_name || studentNameById.get(order.student_id) || 'Öğrenci';
        items.push({
          id: `coach-xp-topup:${order.id}:${order.status}`,
          category: 'xp_topup',
          title: `Yeni XP Paketi Talebi: ${sName}`,
          body: `${order.package_name_snapshot} · ${order.amount_try_snapshot} TL (${order.total_xp_snapshot} XP) — Dekont ve banka doğrulaması bekliyor`,
          created_at: order.updated_at || order.created_at,
          priority: 'billing',
          studentId: order.student_id,
          targetTab: 'koc-paneli',
          targetCoachSection: 'xp-odul',
          targetCoachXpSubTab: 'topup_requests',
        });
      });
    } else {
      // Student Role
      if (notifCfg.onSeasonStart) {
        const leagueCfg = commercial.leagueSeasonConfig;
        const activeSeason =
          leagueCfg.seasons.find((s) => s.id === leagueCfg.activeSeasonId) ||
          leagueCfg.seasons.find((s) => s.status === 'active');
        if (activeSeason && isWithinWindow(activeSeason.startDate, true)) {
          items.push({
            id: `season-start:${activeSeason.id}`,
            category: 'announcement',
            title: `Aktif Sezon: ${activeSeason.name}`,
            body: `${activeSeason.description ? `${activeSeason.description} · ` : ''}${activeSeason.startDate} – ${activeSeason.endDate}`,
            created_at: activeSeason.startDate || gameWorldCfg.updatedAt || new Date().toISOString(),
            priority: 'important',
            targetTab: 'ligler',
          });
        }
      }

      if (notifCfg.onBadgeEarned && Array.isArray(student.achievements) && student.achievements.length > 0) {
        student.achievements.slice(0, 5).forEach((badgeLabel) => {
          items.push({
            id: `badge-earned:${student.id || 'me'}:${badgeLabel}`,
            category: 'approval',
            title: `Rozet Kazanıldı: ${badgeLabel}`,
            body: 'Akademik çalışma disiplininle yeni bir başarı rozeti açtın.',
            created_at: gameWorldCfg.updatedAt || new Date().toISOString(),
            priority: 'info',
            targetTab: 'ligler',
          });
        });
      }

      if (notifCfg.onBossQuestPublished) {
        gameWorldCfg.globalQuests
          .filter((gq) => gq.active && (gq.kind === 'boss' || gq.kind === 'seasonal') && gq.examTypes.includes(student.exam_type))
          .forEach((gq) => {
            items.push({
              id: `global-quest:${gq.id}:v${gameWorldCfg.version}`,
              category: 'task',
              title: `Dünya Etkinliği: ${gq.title}`,
              body: `${gq.completionCriteria} (+${gq.xpReward} XP · +${gq.seasonPointsReward} Sezon Puanı)`,
              created_at: gameWorldCfg.updatedAt || new Date().toISOString(),
              priority: 'important',
              targetTab: 'genel-bakis',
            });
          });
      }

      // 2. Coach sends message -> Student
      if (notifCfg.onMessageReceived) {
        messages.forEach((m) => {
          if (m.sender_role !== 'coach') return;
          const ts = m.created_at_iso || new Date().toISOString();
          if (!isWithinWindow(ts, !m.read)) return;
          items.push({
            id: `coach-msg:${m.id}`,
            category: 'message',
            title: `${coachProfile.full_name || 'Koçunuz'} size mesaj gönderdi`,
            body: m.message,
            created_at: ts,
            priority: 'billing',
            alreadyRead: Boolean(m.read),
            targetTab: 'mesajlasma',
          });
        });
      }

      // 3 & 9. Coach assigns task OR publishes weekly program -> Student
      const programBatches = new Map<string, StudyTask[]>();
      const singleTasks: StudyTask[] = [];
      studentVisibleTasks.forEach((t) => {
        if (t.pedagogical_type) {
          const batchKey = (t.created_at || t.start_date || t.due_date || 'program').slice(0, 13);
          const list = programBatches.get(batchKey) || [];
          list.push(t);
          programBatches.set(batchKey, list);
        } else {
          singleTasks.push(t);
        }
      });

      if (notifCfg.onCoachProgramPublished) {
        programBatches.forEach((batchTasks, batchKey) => {
          const newestTs = batchTasks
            .map((t) => t.created_at || t.due_date)
            .sort((a, b) => b.localeCompare(a))[0];
          if (!isWithinWindow(newestTs, batchTasks.some((t) => !t.completed))) return;
          items.push({
            id: `program:${student.id || 'me'}:${batchKey}`,
            category: 'program',
            title: 'Yeni Çalışma Programı Yayınlandı',
            body: `${batchTasks.length} görev içeren haftalık çalışma planınız yayınlandı.`,
            created_at: newestTs,
            priority: 'billing',
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'program',
          });
        });
      }

      if (notifCfg.onTaskAssigned) {
        singleTasks.forEach((t) => {
          const ts = t.created_at || t.due_date;
          const isPending = !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi';
          if (!isWithinWindow(ts, isPending)) return;
          items.push({
            id: `task-assigned:${t.id}`,
            category: 'task',
            title: `Yeni Görev: ${t.title}`,
            body: `${t.subject} · Son tarih: ${t.due_date}`,
            created_at: ts,
            alreadyRead: Boolean(t.completed || t.status === 'Onaylandı'),
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'tasks',
          });
        });
      }

      // 4 & 5. Coach approves study/proof OR requests revision -> Student
      proofs.forEach((p) => {
        const ts = p.updated_at || p.created_at || p.date;
        if (notifCfg.onProofApproved && p.status === 'Onaylandı' && isWithinWindow(ts)) {
          items.push({
            id: `proof-approved:${p.id}`,
            category: 'approval',
            title: 'Kanıtınız Onaylandı',
            body: p.xp_earned > 0 ? `${p.title} (+${p.xp_earned} XP)` : p.title,
            created_at: ts,
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'proofs',
          });
        } else if (notifCfg.onRevisionRequested && p.status === 'Revizyon' && isWithinWindow(ts, true)) {
          items.push({
            id: `proof-revision:${p.id}`,
            category: 'revision',
            title: 'Kanıt İçin Revizyon İstendi',
            body: `${p.title}${p.coach_note ? ` — ${p.coach_note}` : ''}`,
            created_at: ts,
            priority: 'important',
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'proofs',
          });
        }
      });

      studyLogs.forEach((l) => {
        const ts = l.created_at || l.date;
        if (notifCfg.onProofApproved && l.review_status === 'Onaylandı' && isWithinWindow(ts)) {
          const matchedTx = xpTransactions.find(
            (tx) =>
              tx.amount > 0 &&
              (tx.action_key === `log_approve_${l.id}` ||
                tx.action_key === `study_log_${l.id}` ||
                (tx.related_entity_type === 'study_log' && tx.related_entity_id === l.id))
          );
          const xpSuffix = matchedTx ? ` (+${matchedTx.amount} XP)` : '';
          items.push({
            id: `log-approved:${l.id}`,
            category: 'approval',
            title: 'Çalışma Kaydınız Onaylandı',
            body: `${l.subject} (${l.topic || l.title || 'Çalışma'})${xpSuffix}`,
            created_at: ts,
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'logs',
          });
        } else if (notifCfg.onRevisionRequested && l.review_status === 'Revizyon' && isWithinWindow(ts, true)) {
          items.push({
            id: `log-revision:${l.id}`,
            category: 'revision',
            title: 'Çalışma İçin Revizyon İstendi',
            body: `${l.subject}${l.coach_feedback ? ` — ${l.coach_feedback}` : ''}`,
            created_at: ts,
            priority: 'important',
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'logs',
          });
        }
      });

      studentVisibleTasks.forEach((t) => {
        const ts = t.updated_at || t.proof_submitted_at || t.created_at || t.due_date;
        if (notifCfg.onProofApproved && t.status === 'Onaylandı' && isWithinWindow(ts)) {
          const xpSuffix = t.xpAwarded && (t.xp_reward ?? 0) > 0 ? ` (+${t.xp_reward} XP)` : '';
          items.push({
            id: `task-approved:${t.id}`,
            category: 'approval',
            title: 'Göreviniz Onaylandı',
            body: `${t.title}${xpSuffix}${t.coach_note ? ` — ${t.coach_note}` : ''}`,
            created_at: ts,
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'tasks',
          });
        } else if (notifCfg.onRevisionRequested && t.status === 'Revizyon' && isWithinWindow(ts, true)) {
          items.push({
            id: `task-revision:${t.id}`,
            category: 'revision',
            title: 'Görev İçin Revizyon İstendi',
            body: `${t.title}${t.coach_note ? ` — ${t.coach_note}` : ''}`,
            created_at: ts,
            priority: 'important',
            targetTab: 'calisma-odak',
            targetStudentStudySubTab: 'tasks',
          });
        }
      });

      // 8. Reward claim approved/rejected/delivered -> Student
      if (notifCfg.onRewardApproved) {
        claims.forEach((c) => {
          if (
            c.status !== 'Onaylandı' &&
            c.status !== 'Teslim bekliyor' &&
            c.status !== 'Tamamlandı' &&
            c.status !== 'Reddedildi'
          ) {
            return;
          }
          const ts = c.updated_at || c.requested_at;
          if (!isWithinWindow(ts, c.status === 'Onaylandı' || c.status === 'Teslim bekliyor')) return;
          items.push({
            id: `claim-student:${c.id}:${c.status}`,
            category: 'reward',
            title: `Ödül Talebi: ${c.status}`,
            body: `${c.reward_title}${c.coach_note ? ` — ${c.coach_note}` : ''}`,
            created_at: ts,
            priority: c.status === 'Reddedildi' ? 'important' : 'info',
            targetTab: 'odul-magazasi',
            targetRewardViewMode: 'my-claims',
          });
        });
      }

      // 9. XP package top-up order status updates -> Student
      xpTopUpOrders.forEach((order) => {
        if (
          order.status !== 'xp_loaded' &&
          order.status !== 'rejected' &&
          order.status !== 'under_review'
        ) {
          return;
        }
        const ts = order.xp_loaded_at || order.updated_at || order.created_at;
        if (!isWithinWindow(ts, order.status === 'xp_loaded' || order.status === 'rejected')) return;
        items.push({
          id: `student-xp-topup:${order.id}:${order.status}`,
          category: 'xp_topup',
          title:
            order.status === 'xp_loaded'
              ? 'XP Paketin Hesabına Yüklendi!'
              : order.status === 'rejected'
              ? 'XP Paketi Talebi Reddedildi'
              : 'XP Paketi Talebin İnceleniyor',
          body:
            order.status === 'xp_loaded'
              ? `${order.package_name_snapshot} (+${order.total_xp_snapshot} XP) harcanabilir bakiyene eklendi.`
              : order.status === 'rejected'
              ? `${order.package_name_snapshot} — ${order.rejection_reason || 'Koç tarafından reddedildi.'}`
              : `${order.package_name_snapshot} (${order.reference_code}) koçun tarafından inceleniyor.`,
          created_at: ts,
          priority:
            order.status === 'rejected'
              ? 'important'
              : order.status === 'xp_loaded'
              ? 'billing'
              : 'info',
          targetTab: 'xp-cuzdanim',
        });
      });
    }

    // Also include unassigned XP top-up requests for Super Admin oversight
    if (isSuperAdminSession) {
      xpTopUpOrders.forEach((order) => {
        if (
          order.status !== 'submitted' &&
          order.status !== 'under_review' &&
          order.status !== 'bank_verified'
        ) {
          return;
        }
        if (order.assigned_coach_id) return;
        items.push({
          id: `admin-xp-topup:${order.id}:${order.status}`,
          category: 'xp_topup',
          title: `Koçsuz Öğrenci XP Paketi Talebi: ${order.student_name || 'Öğrenci'}`,
          body: `${order.package_name_snapshot} · ${order.amount_try_snapshot} TL (${order.total_xp_snapshot} XP)`,
          created_at: order.updated_at || order.created_at,
          priority: 'billing',
          targetTab: 'super-admin',
          targetAdminModule: 'payments',
        });
      });
    }

    // Persisted DB user_notifications fallback/supplement
    userNotifications.forEach((un) => {
      const targetTabResolved: ActiveTab = isSuperAdminSession
        ? 'super-admin'
        : activeRole === 'coach'
        ? 'koc-paneli'
        : 'xp-cuzdanim';
      items.push({
        id: `db-unotif:${un.id}`,
        category: un.type.includes('xp_topup') ? 'xp_topup' : 'announcement',
        title: un.title,
        body: un.body,
        created_at: un.created_at,
        priority: un.type.includes('rejected') ? 'important' : 'billing',
        alreadyRead: Boolean(un.is_read),
        targetTab: targetTabResolved,
        targetCoachSection: activeRole === 'coach' ? 'xp-odul' : undefined,
        targetCoachXpSubTab: activeRole === 'coach' ? 'topup_requests' : undefined,
        targetAdminModule: isSuperAdminSession ? 'payments' : undefined,
      });
    });

    const dedup = new Map<string, AppNotificationItem>();
    items.forEach((it) => {
      if (it.id && !dedup.has(it.id)) {
        dedup.set(it.id, it);
      }
    });
    return Array.from(dedup.values())
      .sort((a, b) => {
        const ta = Date.parse(a.created_at);
        const tb = Date.parse(b.created_at);
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      })
      .slice(0, 40);
  }, [
    activeChatStudentId,
    activeRole,
    claims,
    coachMessageThreads,
    coachProfile.full_name,
    coachStudents,
    commercial.adminNotifications,
    commercial.announcements,
    commercial.gameWorldConfig,
    commercial.leagueSeasonConfig,
    isSuperAdminSession,
    messages,
    portfolioClaims,
    portfolioProofs,
    portfolioStudyLogs,
    portfolioTasks,
    proofs,
    student.achievements,
    student.exam_type,
    student.full_name,
    student.id,
    studentVisibleTasks,
    studyLogs,
    tasks,
    user?.id,
    userNotifications,
    xpTopUpOrders,
    xpTransactions,
  ]);

  useEffect(() => {
    let cancelled = false;
    const uid = user?.id;
    const demoMode = Boolean(user?.isDemo);
    if (!uid) {
      setNotificationReadIds([]);
      setNotificationReadsLoaded(false);
      return;
    }
    if (demoMode) {
      const storageKey = `mahfaza_demo_notif_reads_${activeRole}`;
      try {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw ? JSON.parse(raw) : [];
        setNotificationReadIds(Array.isArray(parsed) ? parsed : []);
      } catch {
        setNotificationReadIds([]);
      }
      setNotificationReadsLoaded(true);
      return;
    }
    setNotificationReadsLoaded(false);
    loadUserNotificationReads(uid).then((ids) => {
      if (cancelled) return;
      setNotificationReadIds(ids);
      setNotificationReadsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.isDemo, activeRole]);

  const handleMarkNotificationRead = useCallback(
    async (item: AppNotificationItem) => {
      const uid = userRef.current?.id;
      const demoMode = Boolean(userRef.current?.isDemo);
      setNotificationReadIds((prev) => {
        const next = prev.includes(item.id) ? prev : [...prev, item.id];
        if (demoMode) {
          try {
            localStorage.setItem(
              `mahfaza_demo_notif_reads_${activeRoleRef.current}`,
              JSON.stringify(next.slice(-150))
            );
          } catch {
            // ignore
          }
        }
        return next;
      });
      if (uid && !demoMode) {
        await markNotificationReadInDb(uid, item.id);
      }
      if (item.rawAdminNotificationId && !item.alreadyRead) {
        void markAdminNotificationRead(item.rawAdminNotificationId).then(() => {
          void refreshCommercial();
        });
      }
    },
    [refreshCommercial]
  );

  const handleMarkAllNotificationsRead = useCallback(async (ids: string[]) => {
    const uid = userRef.current?.id;
    const demoMode = Boolean(userRef.current?.isDemo);
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return;
    setNotificationReadIds((prev) => {
      const next = Array.from(new Set([...prev, ...uniqueIds]));
      if (demoMode) {
        try {
          localStorage.setItem(
            `mahfaza_demo_notif_reads_${activeRoleRef.current}`,
            JSON.stringify(next.slice(-150))
          );
        } catch {
          // ignore
        }
      }
      return next;
    });
    if (uid && !demoMode) {
      await markAllNotificationsReadInDb(uid, uniqueIds);
    }
  }, []);

  const unreadNotificationsCount = useMemo(
    () =>
      appNotifications.filter(
        (n) => !n.alreadyRead && !notificationReadIds.includes(n.id)
      ).length,
    [appNotifications, notificationReadIds]
  );

  const handleNotificationClick = useCallback(
    (item: AppNotificationItem) => {
      if (isSuperAdminSession && item.targetAdminModule) {
        setActiveTab('super-admin');
        setActiveAdminModule(item.targetAdminModule as AdminModuleTab);
        return;
      }
      if (activeRoleRef.current === 'coach') {
        if (item.targetTab === 'mesajlar-frekans') {
          if (item.studentId) {
            handleSelectMessageThread(item.studentId);
          }
          setSocialSubTab('messages');
          setActiveTab('mesajlar-frekans');
          return;
        }
        if (item.targetCoachSection === 'calismalar') {
          setRequestedCoachReviewTab(
            item.targetReviewTab || (item.category === 'help' ? 'help_requests' : 'pending_proofs')
          );
          setActiveTab('koc-paneli');
          setCoachSection('calismalar');
          return;
        }
        if (item.targetCoachSection === 'oduller') {
          setCoachRewardsSubTab(item.targetCoachRewardsSubTab || 'claims');
          setActiveTab('koc-paneli');
          setCoachSection('oduller');
          return;
        }
        if (item.targetCoachSection === 'xp-odul') {
          if (item.targetCoachXpSubTab) {
            setRequestedCoachXpSubTab(item.targetCoachXpSubTab);
          }
          setActiveTab('koc-paneli');
          setCoachSection('xp-odul');
          return;
        }
        if (item.studentId) {
          handleSelectCoachStudent(item.studentId);
          setRequestedCoach360StudentId(item.studentId);
          setActiveTab('koc-paneli');
          setCoachSection('ogrenciler');
        }
        return;
      }

      if (item.targetTab === 'mesajlasma') {
        navigateTo('mesajlasma');
        return;
      }
      if (item.targetTab === 'xp-cuzdanim') {
        navigateTo('xp-cuzdanim');
        return;
      }
      if (item.targetTab === 'calisma-odak') {
        if (item.targetStudentStudySubTab) {
          setStudentStudySubTab(item.targetStudentStudySubTab as StudyFocusSubTab);
        }
        setActiveTab('calisma-odak');
        return;
      }
      if (item.targetTab === 'odul-magazasi') {
        setRewardViewMode(item.targetRewardViewMode || 'my-claims');
        setActiveTab('odul-magazasi');
      }
    },
    [handleSelectCoachStudent, handleSelectMessageThread, isSuperAdminSession, navigateTo]
  );

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Dosya okunamadı.'));
      reader.readAsDataURL(file);
    });

  const handleCreateXpTopUpOrder = useCallback(
    async (params: {
      pkg: XpPackageOffer;
      transferReference: string;
      studentNote?: string;
      receiptFile?: File | null;
      idempotencyKey?: string;
    }): Promise<{ ok: boolean; order?: XpTopUpOrder; receiptWarning?: string; error?: string }> => {
      const u = userRef.current;
      if (!u) {
        return { ok: false, error: 'Oturum bulunamadı.' };
      }

      if (u.isDemo) {
        const nowIso = new Date().toISOString();
        const existing = loadDemoXpTopUpOrders();
        if (params.idempotencyKey) {
          const dup = existing.find((o) => o.idempotency_key === params.idempotencyKey);
          if (dup) return { ok: true, order: dup };
        }
        let receiptPreviewUrl: string | null = null;
        if (params.receiptFile) {
          try {
            receiptPreviewUrl = await readFileAsDataUrl(params.receiptFile);
          } catch {
            receiptPreviewUrl = null;
          }
        }
        const totalXp = Math.round(params.pkg.xpAmount + (params.pkg.bonusXp || 0));
        const newOrder: XpTopUpOrder = {
          id: `demo-topup-${Date.now()}`,
          student_id: studentIdRef.current || DEFAULT_STUDENT_PROFILE.id,
          student_name: student.full_name,
          assigned_coach_id: coachProfile.id || null,
          assigned_coach_name: coachProfile.full_name || 'Demo Akademik Koç',
          package_id: params.pkg.id,
          package_name_snapshot: params.pkg.name,
          base_xp_snapshot: Math.round(params.pkg.xpAmount),
          bonus_xp_snapshot: Math.round(params.pkg.bonusXp || 0),
          total_xp_snapshot: totalXp,
          amount_try_snapshot: Number(params.pkg.priceTry),
          currency: 'TRY',
          reference_code: `XP-DEMO-${Math.floor(100000 + Math.random() * 900000)}`,
          transfer_reference: params.transferReference.trim(),
          student_note: (params.studentNote || '').trim(),
          receipt_path: params.receiptFile ? `demo/${params.receiptFile.name}` : null,
          receipt_mime: params.receiptFile ? params.receiptFile.type : null,
          receipt_size_bytes: params.receiptFile ? params.receiptFile.size : null,
          receipt_preview_data_url: receiptPreviewUrl,
          status: 'submitted',
          bank_verified_checked: false,
          review_note: '',
          rejection_reason: '',
          idempotency_key: params.idempotencyKey || `demo-${Date.now()}`,
          created_at: nowIso,
          updated_at: nowIso,
          is_demo_sandbox: true,
        };
        const nextList = [newOrder, ...existing];
        saveDemoXpTopUpOrders(nextList);
        setXpTopUpOrders(nextList);
        return { ok: true, order: newOrder };
      }

      const res = await createXpTopUpOrderRequest({
        studentId: studentIdRef.current,
        pkg: params.pkg,
        paymentSettings: commercialRef.current.paymentSettings,
        transferReference: params.transferReference,
        studentNote: params.studentNote,
        receiptFile: params.receiptFile,
        idempotencyKey: params.idempotencyKey,
      });

      if (res.schemaMissing) {
        setXpTopUpSchemaReady(false);
      }
      if (res.ok && res.order) {
        setXpTopUpOrders((prev) => [
          res.order!,
          ...prev.filter((o) => o.id !== res.order!.id),
        ]);
      }
      return res;
    },
    [coachProfile.full_name, coachProfile.id, student.full_name]
  );

  const handleUploadXpTopUpReceipt = useCallback(
    async (orderId: string, file: File): Promise<{ ok: boolean; error?: string }> => {
      const u = userRef.current;
      if (!u) return { ok: false, error: 'Oturum bulunamadı.' };

      if (u.isDemo) {
        const nowIso = new Date().toISOString();
        const preview = await readFileAsDataUrl(file);
        const nextList = loadDemoXpTopUpOrders().map((o) =>
          o.id === orderId
            ? {
                ...o,
                receipt_path: `demo/${file.name}`,
                receipt_mime: file.type,
                receipt_size_bytes: file.size,
                receipt_preview_data_url: preview,
                status: o.status === 'submitted' ? ('under_review' as const) : o.status,
                updated_at: nowIso,
              }
            : o
        );
        saveDemoXpTopUpOrders(nextList);
        setXpTopUpOrders(nextList);
        return { ok: true };
      }

      const res = await uploadXpTopUpReceiptForOrder({
        studentId: studentIdRef.current,
        orderId,
        file,
      });
      if (res.ok && res.order) {
        setXpTopUpOrders((prev) =>
          prev.map((o) => (o.id === res.order!.id ? res.order! : o))
        );
      }
      return { ok: res.ok, error: res.error };
    },
    []
  );

  const handleCancelXpTopUpOrder = useCallback(
    async (orderId: string): Promise<{ ok: boolean; error?: string }> => {
      const u = userRef.current;
      if (!u) return { ok: false, error: 'Oturum bulunamadı.' };

      if (u.isDemo) {
        const nowIso = new Date().toISOString();
        const nextList = loadDemoXpTopUpOrders().map((o) =>
          o.id === orderId && (o.status === 'submitted' || o.status === 'under_review')
            ? { ...o, status: 'cancelled' as const, updated_at: nowIso }
            : o
        );
        saveDemoXpTopUpOrders(nextList);
        setXpTopUpOrders(nextList);
        return { ok: true };
      }

      const res = await cancelXpTopUpOrder(orderId);
      if (res.ok && res.order) {
        setXpTopUpOrders((prev) =>
          prev.map((o) => (o.id === res.order!.id ? res.order! : o))
        );
      }
      return { ok: res.ok, error: res.error };
    },
    []
  );

  const handleMarkXpTopUpUnderReview = useCallback(
    async (orderId: string, note?: string): Promise<{ ok: boolean; error?: string }> => {
      const u = userRef.current;
      if (!u) return { ok: false, error: 'Oturum bulunamadı.' };

      if (u.isDemo) {
        const nowIso = new Date().toISOString();
        const nextList = loadDemoXpTopUpOrders().map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'under_review' as const,
                review_note: note?.trim() || o.review_note,
                reviewed_at: nowIso,
                updated_at: nowIso,
              }
            : o
        );
        saveDemoXpTopUpOrders(nextList);
        setXpTopUpOrders(nextList);
        return { ok: true };
      }

      const res = await markXpTopUpUnderReview(orderId, note || '');
      if (res.ok && res.order) {
        setXpTopUpOrders((prev) =>
          prev.map((o) => (o.id === res.order!.id ? res.order! : o))
        );
      }
      return { ok: res.ok, error: res.error };
    },
    []
  );

  const handleApproveXpTopUpOrder = useCallback(
    async (
      orderId: string,
      bankConfirmed: boolean,
      note?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!bankConfirmed) {
        return {
          ok: false,
          error: 'Ödemenin banka hesabınıza geçtiğini doğrulama kutusunu işaretlemelisiniz.',
        };
      }
      const u = userRef.current;
      if (!u) return { ok: false, error: 'Oturum bulunamadı.' };

      if (u.isDemo) {
        const nowIso = new Date().toISOString();
        const existing = loadDemoXpTopUpOrders();
        const target = existing.find((o) => o.id === orderId);
        if (!target) {
          return { ok: false, error: 'XP paketi talebi bulunamadı.' };
        }
        if (
          target.status === 'xp_loaded' ||
          target.status === 'rejected' ||
          target.status === 'cancelled'
        ) {
          return { ok: false, error: 'Bu talep daha önce sonuçlandırılmış (çift yükleme engellendi).' };
        }

        const nextList = existing.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'xp_loaded' as const,
                bank_verified_checked: true,
                xp_loaded_at: nowIso,
                reviewed_at: nowIso,
                reviewed_by: u.id,
                review_note: note?.trim() || o.review_note || '',
                updated_at: nowIso,
              }
            : o
        );
        saveDemoXpTopUpOrders(nextList);
        setXpTopUpOrders(nextList);

        // KRİTİK: Sadece Harcanabilir XP (profiles.xp) artırılır; earned_xp_total ve weekly_xp DEĞİŞMEZ!
        const nextSpendable = spendableXpRef.current + target.total_xp_snapshot;
        spendableXpRef.current = nextSpendable;
        setSpendableXp(nextSpendable);
        setStudentState((prev) => ({
          ...prev,
          xp: nextSpendable,
        }));

        const ledgerTx: XpTransaction = {
          id: `demo-topup-tx-${orderId}`,
          user_id: target.student_id,
          action_key: `xp_topup_${orderId}`,
          source: 'xp_topup',
          label: `XP Paketi Yükleme: ${target.package_name_snapshot} (${target.reference_code})`,
          amount: target.total_xp_snapshot,
          created_at: nowIso,
          actor_id: u.id,
          actor_name: coachProfile.full_name || 'Demo Koç',
          actor_role: 'coach',
          event_key: 'xp_topup',
          related_entity_type: 'xp_topup',
          related_entity_id: target.id,
          season_points: 0,
        };
        setXpTransactions((prev) => [ledgerTx, ...prev]);
        if (activeRoleRef.current === 'coach') {
          setPortfolioXpTransactions((prev) => [ledgerTx, ...prev]);
        }
        return { ok: true };
      }

      const res = await approveXpTopUpOrderManual({
        orderId,
        bankConfirmed,
        reviewNote: note,
      });
      if (res.ok && res.order) {
        setXpTopUpOrders((prev) =>
          prev.map((o) => (o.id === res.order!.id ? res.order! : o))
        );
        if (
          typeof res.postXp === 'number' &&
          res.order.student_id === studentIdRef.current
        ) {
          spendableXpRef.current = res.postXp;
          setSpendableXp(res.postXp);
          setStudentState((prev) => ({ ...prev, xp: res.postXp! }));
        }
        if (activeRoleRef.current === 'coach' || isSuperAdminRef.current) {
          void hydrateWorkspaceForUser(u.id, activeRoleRef.current, res.order.student_id);
        }
        if (isSuperAdminRef.current) {
          void refreshCommercial();
        }
      }
      return { ok: res.ok, error: res.error };
    },
    [coachProfile.full_name, hydrateWorkspaceForUser, refreshCommercial]
  );

  const handleRejectXpTopUpOrder = useCallback(
    async (orderId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmed = reason.trim();
      if (trimmed.length < 3) {
        return { ok: false, error: 'Reddetme için en az 3 karakter gerekçe yazılmalıdır.' };
      }
      const u = userRef.current;
      if (!u) return { ok: false, error: 'Oturum bulunamadı.' };

      if (u.isDemo) {
        const nowIso = new Date().toISOString();
        const nextList = loadDemoXpTopUpOrders().map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'rejected' as const,
                rejection_reason: trimmed,
                reviewed_at: nowIso,
                reviewed_by: u.id,
                updated_at: nowIso,
              }
            : o
        );
        saveDemoXpTopUpOrders(nextList);
        setXpTopUpOrders(nextList);
        return { ok: true };
      }

      const res = await rejectXpTopUpOrder({ orderId, reason: trimmed });
      if (res.ok && res.order) {
        setXpTopUpOrders((prev) =>
          prev.map((o) => (o.id === res.order!.id ? res.order! : o))
        );
      }
      return { ok: res.ok, error: res.error };
    },
    []
  );

  // Hydration effect for student personal goals & equipped cosmetics
  const studentMetaKey = student.id ? `mahfaza_student_meta_${student.id}` : 'mahfaza_student_meta_guest';
  useEffect(() => {
    try {
      const raw = localStorage.getItem(studentMetaKey);
      const localParsed = raw ? JSON.parse(raw) : null;
      const authMeta = user?.user_metadata || {};
      const goalsFromMeta = Array.isArray(authMeta.mahfaza_personal_goals)
        ? (authMeta.mahfaza_personal_goals as StudentPersonalGoal[])
        : null;
      const cosFromMeta =
        authMeta.mahfaza_cosmetics && typeof authMeta.mahfaza_cosmetics === 'object'
          ? (authMeta.mahfaza_cosmetics as { frameId?: string; titleId?: string })
          : null;
      if (goalsFromMeta && goalsFromMeta.length > 0) {
        setPersonalGoals(goalsFromMeta);
      } else if (Array.isArray(localParsed?.goals)) {
        setPersonalGoals(localParsed.goals);
      } else {
        setPersonalGoals([]);
      }
      if (cosFromMeta?.frameId || cosFromMeta?.titleId) {
        setCosmetics({
          frameId: cosFromMeta.frameId || 'frame-obsidian',
          titleId: cosFromMeta.titleId || 'title-cirak',
        });
      } else if (localParsed?.cosmetics) {
        setCosmetics({
          frameId: localParsed.cosmetics.frameId || 'frame-obsidian',
          titleId: localParsed.cosmetics.titleId || 'title-cirak',
        });
      }
      const charFromMeta =
        authMeta.mahfaza_character && typeof authMeta.mahfaza_character === 'object'
          ? (authMeta.mahfaza_character as Partial<CharacterAppearanceConfig>)
          : null;
      if (charFromMeta) {
        setCharacterAppearance(normalizeCharacterAppearance(charFromMeta));
      } else if (localParsed?.characterAppearance) {
        setCharacterAppearance(normalizeCharacterAppearance(localParsed.characterAppearance));
      }
    } catch {
      // ignore
    }
  }, [studentMetaKey, user?.id]);

  const handleSavePersonalGoals = useCallback(
    (nextGoals: StudentPersonalGoal[]) => {
      setPersonalGoals(nextGoals);
      try {
        localStorage.setItem(
          studentMetaKey,
          JSON.stringify({ goals: nextGoals, cosmetics, characterAppearance })
        );
      } catch {
        // ignore
      }
      if (isRealAuthRef.current && activeRoleRef.current === 'student') {
        void supabase.auth.updateUser({
          data: { mahfaza_personal_goals: nextGoals.slice(0, 25) },
        });
      }
    },
    [studentMetaKey, cosmetics, characterAppearance]
  );

  const handleEquipCosmetic = useCallback(
    (nextCosmetics: { frameId: string; titleId: string }) => {
      setCosmetics(nextCosmetics);
      const nextChar: CharacterAppearanceConfig = {
        ...characterAppearance,
        frameId: nextCosmetics.frameId,
        titleId: nextCosmetics.titleId,
      };
      setCharacterAppearance(nextChar);
      try {
        localStorage.setItem(
          studentMetaKey,
          JSON.stringify({ goals: personalGoals, cosmetics: nextCosmetics, characterAppearance: nextChar })
        );
      } catch {
        // ignore
      }
      if (isRealAuthRef.current && activeRoleRef.current === 'student') {
        void supabase.auth.updateUser({
          data: { mahfaza_cosmetics: nextCosmetics, mahfaza_character: nextChar },
        });
      }
    },
    [studentMetaKey, personalGoals, characterAppearance]
  );

  const handleSaveCharacterAppearance = useCallback(
    (nextRaw: CharacterAppearanceConfig) => {
      const nextChar = normalizeCharacterAppearance(nextRaw);
      const nextCosmetics = { frameId: nextChar.frameId, titleId: nextChar.titleId };
      setCharacterAppearance(nextChar);
      setCosmetics(nextCosmetics);
      setStudentState((prev) => ({
        ...prev,
        hero_name: nextChar.heroName || '',
        hero_avatar: nextChar,
      }));
      try {
        localStorage.setItem(
          studentMetaKey,
          JSON.stringify({ goals: personalGoals, cosmetics: nextCosmetics, characterAppearance: nextChar })
        );
      } catch {
        // ignore
      }
      if (isRealAuthRef.current && activeRoleRef.current === 'student') {
        void supabase.auth.updateUser({
          data: {
            mahfaza_cosmetics: nextCosmetics,
            mahfaza_character: nextChar,
            hero_name: nextChar.heroName || '',
            hero_avatar: nextChar,
          },
        });
        void syncHeroProfileToSupabase({
          userId: studentIdRef.current,
          isDemoUser: Boolean(userRef.current?.isDemo),
          heroName: nextChar.heroName || '',
          heroAvatar: nextChar,
        });
      }
    },
    [studentMetaKey, personalGoals]
  );

  const handlePurchaseCharacterItem = useCallback(
    async (item: CharacterCatalogItem): Promise<{ ok: boolean; message: string }> => {
      if (activeRoleRef.current !== 'student') {
        return { ok: false, message: 'Karakter mağazası yalnızca öğrenci hesabı üzerinden kullanılabilir.' };
      }
      if (!isCatalogItemCurrentlyAvailable(item) || item.unlockType !== 'purchase') {
        return { ok: false, message: 'Bu eşya şu anda satın alma için aktif değil veya satış dönemi dışında.' };
      }
      if (characterPurchaseLockRef.current.has(item.id)) {
        return { ok: false, message: 'Satın alma işlemi sürüyor, lütfen bekleyin.' };
      }

      const gw = normalizeGameWorldConfig(commercialRef.current.gameWorldConfig);
      const catalog = mergeCharacterCatalog(gw.characterCatalog);
      const academicLevel = computeAcademicLevel(leagueXpRef.current).level;
      const owned = extractOwnedCharacterItemIds({
        catalog,
        xpTransactions,
        academicLevel,
      });

      if (owned.has(item.id)) {
        return { ok: false, message: `${item.name} zaten envanterinde bulunuyor.` };
      }
      const price = Math.max(0, Math.round(item.priceXp || 0));
      if (spendableXpRef.current < price) {
        return {
          ok: false,
          message: `Yetersiz Harcanabilir XP. Bu eşya için ${price - spendableXpRef.current} XP daha gerekiyor.`,
        };
      }

      characterPurchaseLockRef.current.add(item.id);
      const prevSpendable = spendableXpRef.current;
      const nextSpendable = Math.max(0, prevSpendable - price);
      const nowIso = new Date().toISOString();
      const actionKey = `char_buy_${item.id}`;
      const purchaseTx: XpTransaction = {
        id: isRealAuthRef.current
          ? ensureUuid(`char-${studentIdRef.current}-${item.id}`)
          : `char-${Date.now()}-${item.id}`,
        user_id: studentIdRef.current,
        action_key: actionKey,
        source: 'odul_tamamlandi',
        label: `Karakter Mağazası: ${item.name}`,
        amount: -price,
        created_at: nowIso,
        actor_id: studentIdRef.current,
        actor_name: student.full_name,
        actor_role: 'student',
        event_key: 'character_item_purchase',
        related_entity_type: 'character_item',
        related_entity_id: item.id,
      };

      const rollback = () => {
        spendableXpRef.current = prevSpendable;
        setSpendableXp(prevSpendable);
        setXpTransactions((prev) => prev.filter((tx) => tx.id !== purchaseTx.id));
      };

      try {
        spendableXpRef.current = nextSpendable;
        setSpendableXp(nextSpendable);
        setXpTransactions((prev) => [purchaseTx, ...prev]);

        if (isRealAuthRef.current && isUuid(studentIdRef.current)) {
          const rpcRes = await purchaseCharacterItemAtomic({ itemId: item.id });
          if (rpcRes.rpcMissing) {
            const txRes = await persistXpTransaction(studentIdRef.current, purchaseTx);
            if (!txRes.ok) {
              rollback();
              return { ok: false, message: txRes.error || 'Satın alma kaydı sunucuya yazılamadı.' };
            }
            const profRes = await persistProfileXpBalances(studentIdRef.current, { xp: nextSpendable });
            if (!profRes.ok) {
              rollback();
              return { ok: false, message: profRes.error || 'XP bakiyesi sunucuda güncellenemedi.' };
            }
          } else if (!rpcRes.ok) {
            rollback();
            return {
              ok: false,
              message: rpcRes.error || 'Satın alma işlemi sunucu tarafından reddedildi.',
            };
          } else if (typeof rpcRes.postXp === 'number') {
            spendableXpRef.current = rpcRes.postXp;
            setSpendableXp(rpcRes.postXp);
          }
        }

        return {
          ok: true,
          message: `${item.name} başarıyla satın alındı ve envanterine eklendi!`,
        };
      } finally {
        characterPurchaseLockRef.current.delete(item.id);
      }
    },
    [xpTransactions, student.full_name]
  );

  // Direct public Deneme Sınavı portal routes (/deneme-sinavi, /deneme-sinavi-giris, /deneme-sinavi-sonuc, /bursluluk)
  if (isDenemeSinaviRoutePath(publicPortalPath)) {
    return (
      <DenemeSinaviHub
        initialTab={resolveInitialDenemePortalTab(publicPortalPath)}
        onBackToHome={() => navigatePublicPath('/')}
        onTabChangePath={(tab: DenemePortalTab) => {
          const targetPath =
            tab === 'sinava-gir'
              ? '/deneme-sinavi-giris'
              : tab === 'sonuc'
              ? '/deneme-sinavi-sonuc'
              : '/deneme-sinavi';
          navigatePublicPath(targetPath);
        }}
      />
    );
  }

  // Unauthenticated Landing Page (no external Frekans redirect modal)
  if (!user) {
    return (
      <>
        <LandingPage
          plans={commercial.plans}
          onOpenDenemeSinavi={() => navigatePublicPath('/deneme-sinavi')}
          onOpenAuth={(mode, preselected, examTrack) => {
            setAuthInitialMode(mode);
            setPreselectedLandingPlan(preselected ?? null);
            setInitialExamTrack(examTrack ?? null);
            setAuthModalOpen(true);
          }}
          onOpenFrekans={() => {
            setAuthInitialMode('login');
            setPreselectedLandingPlan(null);
            setInitialExamTrack(null);
            setAuthModalOpen(true);
          }}
        />

        <WelcomeWheelModal
          enabled={!authModalOpen}
          suppressed={authModalOpen}
          onClaimAndRegister={(couponCode) => {
            setWelcomeCouponCode(couponCode);
            setAuthInitialMode('register');
            setPreselectedLandingPlan(null);
            setInitialExamTrack(null);
            setAuthModalOpen(true);
          }}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => {
            setAuthModalOpen(false);
            setPreselectedLandingPlan(null);
            setInitialExamTrack(null);
          }}
          initialMode={authInitialMode}
          initialInviteCode={initialInviteCode}
          initialCouponCode={welcomeCouponCode}
          initialExamTrack={initialExamTrack}
          preselectedPlan={preselectedLandingPlan}
          plans={commercial.plans}
          onLoginSuccess={handleLoginSuccess}
          onQuickDemo={handleQuickDemo}
        />
      </>
    );
  }

  if (commercial.isSuspended && !user.isDemo) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#FECACA] p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center mx-auto">
            <Ban className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-[#111827]">Hesabınız Askıya Alındı</h2>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Bu hesap Süper Yönetici tarafından geçici olarak pasife alınmıştır. Destek için
            yöneticinizle iletişime geçebilirsiniz.
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full py-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold transition"
          >
            Çıkış Yap
          </button>
        </div>
      </div>
    );
  }

  if (resolvingAdminSession && !commercial.isSuperAdmin && !user?.isDemo) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-3xl border border-[#E5E7EB] p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#111827]">
            Süper Yönetici Oturumu Açılıyor
          </h2>
          <p className="text-xs text-[#6B7280]">
            Yetki doğrulaması tamamlandığında doğrudan Süper Yönetici Merkezi açılacaktır...
          </p>
        </div>
      </div>
    );
  }

  const pendingPaymentsCount = commercial.adminPaymentRequests.filter(
    (r) => r.status === 'under_review' || r.status === 'awaiting_payment'
  ).length;
  const unreadAdminNotifications = commercial.adminNotifications.filter((n) => !n.read).length;

  const tables = capabilities?.tablesAvailable || {};
  const unreadMessageCount = computeTotalUnreadMessages({
    activeRole,
    currentUserId: user?.id,
    activeThreadId: activeRole === 'coach' ? activeChatStudentId : student.id,
    activeMessages: messages,
    threadSummaries: coachMessageThreads,
  });

  // Strict privacy projection: Student NEVER receives private_note or parentMeetings
  const sharedCoachEvaluationForStudent =
    coachEvaluation && coachEvaluation.shared_with_student
      ? (() => {
          const { private_note: _omitted, ...publicPart } = coachEvaluation;
          return publicPart;
        })()
      : null;

  const isStudentDarkShell =
    activeRole === 'student' && !isSuperAdminSession && studentTheme === 'dark';
  const activeGameWorld = normalizeGameWorldConfig(commercial.gameWorldConfig);
  const resolvedAccentColor =
    activeRole === 'coach'
      ? activeGameWorld.themeAndMotion.coachAccentColor
      : activeGameWorld.themeAndMotion.studentAccentColor;

  return (
    <MotionConfig
      reducedMotion={
        activeGameWorld.themeAndMotion.animationIntensity === 'off' ? 'always' : 'user'
      }
    >
    <div
      style={{ ['--mhfz-accent' as string]: resolvedAccentColor }}
      className={`min-h-screen flex w-full overflow-x-hidden transition-colors duration-200 ${
        isStudentDarkShell
          ? 'student-dark bg-[#0B1020] text-[#F8FAFC]'
          : 'bg-[#F9FAFB] text-[#111827]'
      }`}
    >
      <Sidebar
        activeTab={isSuperAdminSession ? 'super-admin' : activeTab}
        onSelectTab={navigateTo}
        student={student}
        coachProfile={coachProfile}
        activeRole={activeRole}
        activeCoachSection={coachSection}
        activeAccountSubTab={accountSubTab}
        unreadMessageCount={unreadMessageCount}
        pendingDuelInvitesCount={pendingDuelInvitesCount}
        pendingClaimsCount={effectivePendingClaimsCount}
        unreadNotificationsCount={unreadNotificationsCount}
        isSuperAdmin={isSuperAdminSession}
        isDemoSession={Boolean(user?.isDemo)}
        adminEmail={user?.email}
        activeAdminModule={activeAdminModule}
        onSelectAdminModule={setActiveAdminModule}
        pendingPaymentsCount={pendingPaymentsCount}
        unreadAdminNotifications={unreadAdminNotifications}
        currentPlanName={effectivePlan.plan.name}
        onSelectCoachNavItem={handleSelectCoachNavItem}
        onOpenAiStudio={
          activeRole === 'coach' && !isSuperAdminSession
            ? () => setCoachAiStudioOpen(true)
            : undefined
        }
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen overflow-x-hidden">
        <TopNavbar
          activeTab={isSuperAdminSession ? 'super-admin' : activeTab}
          activeCoachSection={coachSection}
          student={student}
          coachProfile={coachProfile}
          activeRole={activeRole}
          unreadMessageCount={unreadMessageCount}
          bellBounceTrigger={bellBounceTrigger}
          openNotificationsTrigger={openNotificationsTrigger}
          rewardUpdateKey={rewardUpdateKey}
          isSuperAdmin={isSuperAdminSession}
          activeAdminModule={activeAdminModule}
          isDemoSession={Boolean(user?.isDemo)}
          currentUserId={user?.id}
          currentPlanName={effectivePlan.plan.name}
          announcements={commercial.announcements}
          notifications={appNotifications}
          notificationsReady={notificationsReady}
          externalReadIds={notificationReadIds}
          externalReadsLoaded={notificationReadsLoaded}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onNotificationClick={handleNotificationClick}
          onMarkAdminNotificationRead={(rawId) => {
            void markAdminNotificationRead(rawId).then(() => {
              void refreshCommercial();
            });
          }}
          onResetDemo={handleResetDemo}
          onToggleMobileSidebar={() => setMobileSidebarOpen(!mobileSidebarOpen)}
          onSelectTab={navigateTo}
          onSelectCoachProfile={() => {
            setActiveTab('paket-profil');
            setAccountSubTab('profile');
          }}
          studentTheme={studentTheme}
          onToggleStudentTheme={handleToggleStudentTheme}
        />

        <main className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 xl:px-8 py-4 sm:py-5 lg:py-6 overflow-x-hidden">
          <AppErrorBoundary
            boundaryName="Ana İçerik Alanı"
            variant="section"
            resetKeys={[activeRole, activeTab, coachSection, activeAdminModule, student.id]}
          >
          {isSuperAdminSession ? (
            <SuperAdminCenterView
              actorId={user.id}
              actorEmail={user.email}
              actorName={activeRole === 'coach' ? coachProfile.full_name : student.full_name}
              plans={commercial.plans}
              entitlements={commercial.entitlements}
              paymentSettings={commercial.paymentSettings}
              allProfiles={commercial.adminProfiles}
              allSubscriptions={commercial.adminSubscriptions}
              allPaymentRequests={commercial.adminPaymentRequests}
              adminNotifications={commercial.adminNotifications}
              announcements={commercial.announcements}
              auditLogs={commercial.adminAuditLogs}
              leagueSeasonConfig={commercial.leagueSeasonConfig}
              xpEconomyConfig={commercial.xpEconomyConfig}
              gameWorldConfig={commercial.gameWorldConfig}
              commercialCatalog={commercial.commercialCatalog}
              tutoringWallets={commercial.adminTutoringWallets}
              tutoringLogs={commercial.adminTutoringLogs}
              coachingBoxOrders={commercial.adminCoachingBoxOrders}
              adminXpTransactions={commercial.adminXpTransactions}
              adminXpTransactionsError={commercial.adminXpTransactionsError}
              allXpTopUpOrders={xpTopUpOrders}
              xpTopUpSchemaReady={xpTopUpSchemaReady}
              allFeatureOverrides={commercial.adminFeatureOverrides}
              onMarkXpTopUpUnderReview={handleMarkXpTopUpUnderReview}
              onApproveXpTopUpOrder={handleApproveXpTopUpOrder}
              onRejectXpTopUpOrder={handleRejectXpTopUpOrder}
              activeModule={activeAdminModule}
              onChangeModule={setActiveAdminModule}
              onRefreshCommercial={async () => {
                await refreshCommercial();
                await refreshXpTopUpOrdersAndNotifs();
              }}
            />
          ) : activeRole === 'coach' ? (
            <>
              {activeTab === 'koc-paneli' && (
                <CoachDashboardView
                  student={student}
                  coachStudents={coachStudents}
                  onSelectStudent={handleSelectCoachStudent}
                  onRefreshStudyLogs={handleRefreshStudyLogs}
                  coachProfile={coachProfile}
                  isDemoSession={Boolean(user?.isDemo)}
                  maxStudentCapacity={effectivePlan.plan.max_students}
                  onGuardFeature={guardFeature}
                  activeSection={coachSection}
                  onSelectSection={setCoachSection}
                  reportsSubView={coachReportsSubView}
                  onChangeReportsSubView={setCoachReportsSubView}
                  rewardsSubTab={coachRewardsSubTab}
                  onChangeRewardsSubTab={setCoachRewardsSubTab}
                  tasks={tasks}
                  exams={exams}
                  rewards={rewards}
                  claims={claims}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  pomodoroSessions={pomodoroSessions}
                  messages={messages}
                  branchEvaluations={branchEvaluations}
                  parentMeetings={parentMeetings}
                  coachEvaluation={coachEvaluation}
                  studentSelfEvaluation={studentSelfEvaluation}
                  portfolioExams={portfolioExams}
                  portfolioTasks={portfolioTasks}
                  portfolioStudyLogs={portfolioStudyLogs}
                  portfolioProofs={portfolioProofs}
                  portfolioMeetings={portfolioMeetings}
                  portfolioBranchEvaluations={portfolioBranchEvaluations}
                  portfolioXpTransactions={portfolioXpTransactions}
                  portfolioClaims={portfolioClaims}
                  requestedReviewTab={requestedCoachReviewTab}
                  onConsumeRequestedReviewTab={() => setRequestedCoachReviewTab(undefined)}
                  requested360StudentId={requestedCoach360StudentId}
                  onConsumeRequested360Student={() => setRequestedCoach360StudentId(null)}
                  requestedXpSubTab={requestedCoachXpSubTab}
                  onConsumeRequestedXpSubTab={() => setRequestedCoachXpSubTab(undefined)}
                  xpTopUpOrders={xpTopUpOrders}
                  xpTopUpSchemaReady={xpTopUpSchemaReady}
                  onMarkTopUpUnderReview={handleMarkXpTopUpUnderReview}
                  onApproveTopUpOrder={handleApproveXpTopUpOrder}
                  onRejectTopUpOrder={handleRejectXpTopUpOrder}
                  leagueSeasonConfig={commercial.leagueSeasonConfig}
                  xpEconomyConfig={commercial.xpEconomyConfig}
                  gameWorldConfig={commercial.gameWorldConfig}
                  schemaAvailable={Boolean(tables.exam_results && tables.rewards)}
                  hasCalendarTable={Boolean(tables.study_tasks)}
                  hasBranchEvalTable={Boolean(tables.branch_teacher_evaluations)}
                  hasParentMeetingsTable={Boolean(tables.meetings)}
                  hasCoachEvalTable={Boolean(tables.meetings)}
                  onAddTask={handleAddTask}
                  onAddBatchTasks={handleAddBatchTasks}
                  onReviewTask={handleReviewTask}
                  onSaveExam={handleSaveExam}
                  onVerifyExamAnalysis={handleVerifyExamAnalysis}
                  rewardsError={rewardsLoadError}
                  onSaveReward={handleSaveReward}
                  onToggleRewardActive={handleToggleRewardActive}
                  onArchiveReward={handleArchiveReward}
                  onRestoreReward={handleRestoreReward}
                  onDeleteReward={handleDeleteReward}
                  onProcessClaim={handleProcessClaim}
                  onReviewProof={handleReviewProof}
                  onReviewStudyLog={handleReviewStudyLog}
                  onDeleteStudyLog={handleDeleteStudyLog}
                  onDeleteProof={handleDeleteProof}
                  onBulkClearAttachments={handleBulkClearAttachments}
                  onBulkDeleteRecords={handleBulkDeleteRecords}
                  onDeleteExam={handleDeleteExam}
                  onDeleteTask={handleDeleteTask}
                  onDeleteParentMeeting={handleDeleteParentMeeting}
                  onDeleteBranchEvaluation={handleDeleteBranchEvaluation}
                  onDeleteRewardClaim={handleDeleteRewardClaim}
                  onDeleteXpLog={handleDeleteXpLog}
                  onDeleteMessage={handleDeleteMessage}
                  onClearMessages={handleClearMessages}
                  hasMoreStudyLogs={hasMoreStudyLogs}
                  loadingMoreStudyLogs={loadingMoreStudyLogs}
                  onLoadMoreStudyLogs={handleLoadMoreStudyLogs}
                  pendingCleanupsCount={pendingStorageCleanupsCount}
                  onRetryPendingCleanups={handleRetryPendingCleanups}
                  onUpdateCoachProfile={handleUpdateCoachProfile}
                  onSaveBranchEvaluation={handleSaveBranchEvaluation}
                  onAddParentMeeting={handleAddParentMeeting}
                  onUpdateParentMeeting={handleUpdateParentMeeting}
                  onSaveCoachEvaluation={handleSaveCoachEvaluation}
                  messageSyncError={messageSyncError}
                  loadingMessages={loadingMessages}
                  threadSummaries={coachMessageThreads}
                  currentUserId={user?.id}
                  currentPlanName={effectivePlan.plan.name}
                  onSendMessage={handleSendMessage}
                  onMarkMessagesRead={handleMarkMessagesRead}
                  onRetryMessageSync={() => void handleRefreshMessages()}
                  onOpenMessagingCenter={() => {
                    setActiveTab('mesajlar-frekans');
                    setSocialSubTab('messages');
                  }}
                  onOpenAiStudio={() => setCoachAiStudioOpen(true)}
                  onOpenCoachProfile={() => {
                    setActiveTab('paket-profil');
                    setAccountSubTab('profile');
                  }}
                  dailyQuestions={dailyQuestions}
                  questionSubmissions={questionSubmissions}
                  xpLogs={xpLogs}
                  onGrantXp={handleGrantXp}
                  onRevokeXp={handleRevokeXp}
                  onReverseXpTransaction={handleReverseXpTransaction}
                  onAddDailyQuestion={handleAddDailyQuestion}
                  onDeleteDailyQuestion={handleDeleteDailyQuestion}
                />
              )}

              {activeTab === 'mesajlar-frekans' && (
                <FrekansCoachHub
                  activeSubTab={socialSubTab}
                  onChangeSubTab={setSocialSubTab}
                  activeRole="coach"
                  student={student}
                  coachProfile={coachProfile}
                  coachStudents={coachStudents}
                  selectedThreadId={activeChatStudentId}
                  onSelectStudent={handleSelectMessageThread}
                  threadSummaries={coachMessageThreads}
                  currentUserId={user?.id}
                  isDemoSession={Boolean(user?.isDemo)}
                  studyLogs={studyLogs}
                  exams={exams}
                  messages={messages}
                  loadingMessages={loadingMessages}
                  unreadMessageCount={unreadMessageCount}
                  hasFrekansTable={Boolean(tables.frekans_posts)}
                  hasMessagesTable={Boolean(tables.messages)}
                  messageSyncError={messageSyncError}
                  onUpdateStudent={handleUpdateStudent}
                  onUpdateCoachProfile={handleUpdateCoachProfile}
                  onEmitFrekansNotification={handleEmitFrekansNotification}
                  onSendMessage={handleSendMessage}
                  onMarkMessagesRead={handleMarkMessagesRead}
                  onDeleteMessage={handleDeleteMessage}
                  onClearMessages={handleClearMessages}
                  onRetryMessageSync={() => void handleRefreshMessages()}
                />
              )}

              {activeTab === 'paket-profil' && (
                <AccountBillingHub
                  activeSubTab={accountSubTab}
                  onChangeSubTab={setAccountSubTab}
                  user={user}
                  activeRole="coach"
                  student={student}
                  coachProfile={coachProfile}
                  isDemoSession={Boolean(user?.isDemo)}
                  plans={commercial.plans}
                  entitlements={commercial.entitlements}
                  subscription={commercial.subscription}
                  linkedCoachCoverage={commercial.linkedCoachCoverage}
                  paymentSettings={commercial.paymentSettings}
                  paymentRequests={commercial.myPaymentRequests}
                  currentTaskCount={tasks.length}
                  currentExamCount={exams.length}
                  currentActiveStudentsCount={coachStudents.length}
                  onUpdateStudent={handleUpdateStudent}
                  onUpdateCoachProfile={handleUpdateCoachProfile}
                  onRefreshCommercial={async () => {
                    await refreshCommercial();
                  }}
                />
              )}
            </>
          ) : (
            <>
              {activeTab === 'genel-bakis' && (
                <GenelBakisView
                  student={student}
                  tasks={studentVisibleTasks}
                  exams={exams}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  pomodoroSessions={pomodoroSessions}
                  xpTransactions={xpTransactions}
                  rewards={rewards}
                  claims={claims}
                  frekansNotifications={frekansNotifications}
                  dailyQuestions={dailyQuestions}
                  questionSubmissions={questionSubmissions}
                  leagueSeasonConfig={commercial.leagueSeasonConfig}
                  xpEconomyConfig={commercial.xpEconomyConfig}
                  gameWorldConfig={commercial.gameWorldConfig}
                  personalGoals={personalGoals}
                  equippedFrameId={cosmetics.frameId}
                  equippedTitleId={cosmetics.titleId}
                  onSavePersonalGoals={handleSavePersonalGoals}
                  onToggleTask={handleToggleTask}
                  onNavigate={navigateTo}
                  onSolveDailyQuestion={handleSolveDailyQuestion}
                />
              )}

              {activeTab === 'calisma-odak' && (
                <StudentStudyFocusHub
                  activeSubTab={studentStudySubTab}
                  onChangeSubTab={setStudentStudySubTab}
                  student={student}
                  tasks={studentVisibleTasks}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  pomodoroSessions={pomodoroSessions}
                  xpEconomyConfig={commercial.xpEconomyConfig}
                  gameWorldConfig={commercial.gameWorldConfig}
                  schemaAvailable={Boolean(tables.study_logs)}
                  appearance={characterAppearance}
                  canUseAdvancedStats={pomodoroAdvancedAccess.allowed}
                  onTalkToHero={() => setHeroChatOpen(true)}
                  onAddStudyLog={handleAddStudyLog}
                  onAddProof={handleAddProof}
                  onDeleteStudyLog={handleDeleteStudyLog}
                  onDeleteProof={handleDeleteProof}
                  hasMoreStudyLogs={hasMoreStudyLogs}
                  loadingMoreStudyLogs={loadingMoreStudyLogs}
                  onLoadMoreStudyLogs={handleLoadMoreStudyLogs}
                  pendingCleanupsCount={pendingStorageCleanupsCount}
                  onRetryPendingCleanups={handleRetryPendingCleanups}
                  onToggleTask={handleToggleTask}
                  onSubmitTaskProof={handleSubmitTaskProof}
                  onSubmitScheduleFeedback={handleSubmitStudentScheduleFeedback}
                  onCompletePomodoro={handleCompletePomodoro}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'odak-odasi' && (
                <OdakOdasiView
                  student={student}
                  sessions={pomodoroSessions}
                  pomodoroConfig={activeGameWorld.pomodoro}
                  xpEconomyConfig={commercial.xpEconomyConfig}
                  gameWorldConfig={activeGameWorld}
                  appearance={characterAppearance}
                  animationIntensity={activeGameWorld.themeAndMotion.animationIntensity}
                  canUseAdvancedStats={pomodoroAdvancedAccess.allowed}
                  onCompleteSession={handleCompletePomodoro}
                  onTransferToStudyLog={handleAddStudyLog}
                  onTalkToHero={() => setHeroChatOpen(true)}
                />
              )}

              {activeTab === 'deneme-gelisim' && (
                <StudentExamsDevelopmentHub
                  activeSubTab={studentExamSubTab}
                  onChangeSubTab={setStudentExamSubTab}
                  student={student}
                  tasks={studentVisibleTasks}
                  exams={exams}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  pomodoroSessions={pomodoroSessions}
                  xpTransactions={xpTransactions}
                  branchEvaluations={branchEvaluations}
                  sharedCoachEvaluation={sharedCoachEvaluationForStudent}
                  studentSelfEvaluation={studentSelfEvaluation}
                  hasExamTable={Boolean(tables.exam_results)}
                  hasSelfEvalTable={Boolean(tables.profiles)}
                  onSaveExam={handleSaveExam}
                  onDeleteExam={handleDeleteExam}
                  onGuardFeature={guardFeature}
                  onSaveSelfEvaluation={handleSaveStudentSelfEvaluation}
                />
              )}

              {activeTab === 'ligler' && (
                <LiglerSiralamaView
                  student={student}
                  appearance={characterAppearance}
                  leagueSeasonConfig={commercial.leagueSeasonConfig}
                  gameWorldConfig={commercial.gameWorldConfig}
                  xpTransactions={xpTransactions}
                />
              )}

              {activeTab === 'oyun-dunyasi' && (
                <FantasyAcademyHubView
                  student={student}
                  appearance={characterAppearance}
                  tasks={studentVisibleTasks}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  exams={exams}
                  pomodoroSessions={pomodoroSessions}
                  xpTransactions={xpTransactions}
                  gameWorldConfig={commercial.gameWorldConfig}
                  leagueSeasonConfig={commercial.leagueSeasonConfig}
                  onNavigate={navigateTo}
                  onTalkToHero={() => setHeroChatOpen(true)}
                />
              )}

              {(activeTab === 'kahraman-merkezi' ||
                activeTab === 'karakterim' ||
                activeTab === 'karakter-atolyesi') && (
                <CharacterWorkshopView
                  mode={activeTab === 'karakter-atolyesi' ? 'workshop' : 'overview'}
                  student={student}
                  appearance={characterAppearance}
                  xpTransactions={xpTransactions}
                  studyLogs={studyLogs}
                  exams={exams}
                  gameWorldConfig={commercial.gameWorldConfig}
                  onSaveAppearance={handleSaveCharacterAppearance}
                  onPurchaseItem={handlePurchaseCharacterItem}
                  onUpdateStudent={handleUpdateStudent}
                  onNavigate={navigateTo}
                  onTalkToHero={() => setHeroChatOpen(true)}
                />
              )}

              {activeTab === 'krallik-haritasi' && (
                <KingdomMapScene
                  regions={evaluateWorldRegionsProgress({
                    examType: student.exam_type,
                    aytField: student.ayt_field,
                    regions: normalizeGameWorldConfig(commercial.gameWorldConfig).regions,
                    studyLogs,
                    exams,
                    pomodoroSessions,
                    tasks: studentVisibleTasks,
                    streakDays: student.streak_days,
                  })}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'gorev-maceralar' && (
                <StudentQuestsAndAdventuresView
                  student={student}
                  tasks={studentVisibleTasks}
                  studyLogs={studyLogs}
                  exams={exams}
                  pomodoroSessions={pomodoroSessions}
                  proofs={proofs}
                  gameWorldConfig={commercial.gameWorldConfig}
                  onToggleTask={handleToggleTask}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'kuzgun-arena' && (
                <KuzgunArenaView
                  student={student}
                  isDemoSession={Boolean(user?.isDemo)}
                  onNavigate={navigateTo}
                  onPendingInviteCountChange={setPendingDuelInvitesCount}
                  onRefreshXp={(updatedSpendableXp) => {
                    if (typeof updatedSpendableXp === 'number' && Number.isFinite(updatedSpendableXp)) {
                      const nextVal = Math.max(0, Math.floor(updatedSpendableXp));
                      spendableXpRef.current = nextVal;
                      setSpendableXp(nextVal);
                    }
                    void refreshCommercial();
                    if (supabase && user && !user.isDemo) {
                      void supabase
                        .from('profiles')
                        .select('xp')
                        .eq('id', user.id)
                        .maybeSingle()
                        .then(({ data }) => {
                          if (data && typeof data.xp === 'number') {
                            spendableXpRef.current = data.xp;
                            setSpendableXp(data.xp);
                          }
                        });
                    }
                  }}
                />
              )}

              {activeTab === 'envanterim' && (
                <StudentInventoryView
                  student={student}
                  appearance={characterAppearance}
                  xpTransactions={xpTransactions}
                  studyLogs={studyLogs}
                  exams={exams}
                  gameWorldConfig={commercial.gameWorldConfig}
                  onSaveAppearance={handleSaveCharacterAppearance}
                  onNavigate={navigateTo}
                  onTalkToHero={() => setHeroChatOpen(true)}
                />
              )}

              {activeTab === 'odul-sandiklarim' && (
                <StudentMilestoneChestsView
                  student={student}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  exams={exams}
                  pomodoroSessions={pomodoroSessions}
                  tasks={studentVisibleTasks}
                  xpTransactions={xpTransactions}
                  gameWorldConfig={commercial.gameWorldConfig}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'rozetler-basarilar' && (
                <StudentBadgesAndAchievementsView
                  student={student}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  exams={exams}
                  pomodoroSessions={pomodoroSessions}
                  tasks={studentVisibleTasks}
                  xpTransactions={xpTransactions}
                  gameWorldConfig={commercial.gameWorldConfig}
                />
              )}

              {activeTab === 'xp-cuzdanim' && (
                <StudentXpWalletView
                  student={student}
                  gameWorldConfig={commercial.gameWorldConfig}
                  paymentSettings={commercial.paymentSettings}
                  xpTransactions={xpTransactions}
                  isDemoSession={Boolean(user?.isDemo)}
                  xpTopUpOrders={xpTopUpOrders}
                  ordersSchemaReady={xpTopUpSchemaReady}
                  onCreateTopUpOrder={handleCreateXpTopUpOrder}
                  onUploadReceiptForOrder={handleUploadXpTopUpReceipt}
                  onCancelTopUpOrder={handleCancelXpTopUpOrder}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'islem-gecmisim' && (
                <StudentTransactionHistoryView
                  student={student}
                  xpTransactions={xpTransactions}
                  claims={claims}
                />
              )}

              {(activeTab === 'odul-magazasi' || activeTab === 'odul-taleplerim') && (
                <UnifiedAcademyStoreView
                  student={student}
                  appearance={characterAppearance}
                  rewards={rewards}
                  claims={claims}
                  xpTransactions={xpTransactions}
                  studyLogs={studyLogs}
                  exams={exams}
                  gameWorldConfig={commercial.gameWorldConfig}
                  isDemoSession={Boolean(user?.isDemo)}
                  rewardsError={rewardsLoadError}
                  schemaAvailable={Boolean(tables.rewards && tables.reward_claims)}
                  initialViewMode={activeTab === 'odul-taleplerim' ? 'my-claims' : rewardViewMode}
                  onSaveAppearance={handleSaveCharacterAppearance}
                  onRequestReward={handleRequestReward}
                  onCancelClaim={(id) =>
                    handleCancelOrRejectClaim(id, 'İptal edildi', 'Öğrenci tarafından iptal edildi.')
                  }
                  onPurchaseCharacterItem={handlePurchaseCharacterItem}
                  onNavigate={navigateTo}
                />
              )}

              {(activeTab === 'mesajlasma' || activeTab === 'koc-mesajlasma') && (
                <KocMesajlasmaView
                  student={student}
                  coachProfile={coachProfile}
                  currentUserId={user?.id}
                  isDemoSession={Boolean(user?.isDemo)}
                  activeRole="student"
                  messages={messages}
                  loadingMessages={loadingMessages}
                  schemaAvailable={Boolean(tables.messages)}
                  syncError={messageSyncError}
                  onSendMessage={handleSendMessage}
                  onMarkMessagesRead={handleMarkMessagesRead}
                  onRetrySync={() => void handleRefreshMessages()}
                />
              )}

              {(activeTab === 'frekans' || activeTab === 'frekans-co') && (
                <FrekansCoView
                  student={student}
                  activeRole="student"
                  isDemoSession={Boolean(user?.isDemo)}
                  studyLogs={studyLogs}
                  exams={exams}
                  schemaAvailable={Boolean(tables.frekans_posts)}
                  onUpdateStudent={handleUpdateStudent}
                  onUpdateVisibility={(allow) =>
                    handleUpdateStudent({
                      visibility: { ...student.visibility, show_activity_on_frekans: allow },
                    })
                  }
                  onEmitNotification={handleEmitFrekansNotification}
                />
              )}

              {activeTab === 'hesap-paketler' && (
                <AccountBillingHub
                  activeSubTab={accountSubTab}
                  onChangeSubTab={setAccountSubTab}
                  user={user}
                  activeRole="student"
                  student={student}
                  coachProfile={coachProfile}
                  isDemoSession={Boolean(user?.isDemo)}
                  plans={commercial.plans}
                  entitlements={commercial.entitlements}
                  subscription={commercial.subscription}
                  linkedCoachCoverage={commercial.linkedCoachCoverage}
                  paymentSettings={commercial.paymentSettings}
                  paymentRequests={commercial.myPaymentRequests}
                  currentTaskCount={tasks.length}
                  currentExamCount={exams.length}
                  currentActiveStudentsCount={1}
                  studyLogs={studyLogs}
                  proofs={proofs}
                  pomodoroSessions={pomodoroSessions}
                  xpTransactions={xpTransactions}
                  gameWorldConfig={commercial.gameWorldConfig}
                  commercialCatalog={commercial.commercialCatalog}
                  tutoringWallet={commercial.tutoringWallet}
                  tutoringLogs={commercial.tutoringLogs}
                  equippedFrameId={cosmetics.frameId}
                  equippedTitleId={cosmetics.titleId}
                  onEquipCosmetic={handleEquipCosmetic}
                  onUpdateStudent={handleUpdateStudent}
                  onUpdateCoachProfile={handleUpdateCoachProfile}
                  onRefreshCommercial={async () => {
                    await refreshCommercial();
                  }}
                />
              )}
            </>
          )}
          </AppErrorBoundary>
        </main>
      </div>

      {/* Mobile Sidebar Drawer Overlay */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden print-hidden">
          <div className="w-[272px] max-w-[85vw] bg-white student-dark:bg-[#0E1528] text-[#6B7280] student-dark:text-slate-300 border-r border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col h-full shadow-2xl relative z-10">
            <div className="p-4 border-b border-[#E5E7EB] student-dark:border-slate-700/60 flex items-center justify-between bg-white student-dark:bg-[#0E1528]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#111827] student-dark:bg-gradient-to-br student-dark:from-sky-500 student-dark:to-violet-600 flex items-center justify-center font-extrabold text-white shrink-0">
                  M
                </div>
                <div className="min-w-0">
                  <div className="font-extrabold text-base leading-tight text-[#111827] student-dark:text-white">
                    MAHFAZA<span className="text-[#0F766E] student-dark:text-sky-400">.CO</span>
                  </div>
                  {isSuperAdminSession ? (
                    <div className="text-[10px] font-semibold tracking-wider uppercase text-[#D97706]">
                      SÜPER YÖNETİCİ
                    </div>
                  ) : (
                    <div className="text-[10px] font-semibold tracking-wider uppercase text-[#0F766E]">
                      {activeRole === 'coach' ? 'AKADEMİK KOÇ PANELİ' : 'ÖĞRENCİ PANELİ'}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Menüyü Kapat"
                className="p-2 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Static Role Identity Label — strict role isolation (no role switcher) */}
            {!isSuperAdminSession && (
              <div className="p-3 border-b border-[#E5E7EB] bg-[#F9FAFB]">
                <div
                  className={`px-3 py-2 rounded-xl border text-[11px] font-bold tracking-wider uppercase flex items-center gap-2 ${
                    activeRole === 'coach'
                      ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                      : 'bg-white border-[#E5E7EB] text-[#111827]'
                  }`}
                >
                  {activeRole === 'coach' ? (
                    <Compass className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  ) : (
                    <GraduationCap className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  )}
                  <span className="truncate">
                    {activeRole === 'coach' ? 'AKADEMİK KOÇ PANELİ' : 'ÖĞRENCİ PANELİ'}
                  </span>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {isSuperAdminSession ? (
                <div className="space-y-1">
                  <div className="px-3 text-[11px] font-semibold text-[#6B7280]">
                    Süper Yönetici Merkezi
                  </div>
                  {SUPER_ADMIN_MODULES.map((mod) => (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('super-admin');
                        setActiveAdminModule(mod.id);
                        setMobileSidebarOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition flex items-center justify-between gap-2 border ${
                        activeAdminModule === mod.id
                          ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E] font-semibold'
                          : 'border-transparent text-[#6B7280] font-medium hover:bg-[#F3F4F6] hover:text-[#111827]'
                      }`}
                    >
                      <span className="truncate">{mod.label}</span>
                      {mod.id === 'payments' && pendingPaymentsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                          {pendingPaymentsCount}
                        </span>
                      )}
                      {mod.id === 'audit' && unreadAdminNotifications > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                          {unreadAdminNotifications}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              ) : activeRole === 'coach' ? (
                <div className="space-y-4">
                  {COACH_NAV_GROUPS.map((group) => (
                    <div key={group.id} className="space-y-1">
                      <div className="px-3 mb-1 text-[10px] font-bold tracking-wider uppercase text-[#94A3B8]">
                        {group.title}
                      </div>
                      {group.items.map((item) => {
                        const active = isCoachNavItemActive(
                          item,
                          activeTab,
                          coachSection,
                          accountSubTab
                        );
                        if (item.target === 'ai-studyo') {
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleSelectCoachNavItem(item)}
                              className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-[#6D28D9] flex items-center gap-2.5 transition"
                            >
                              <Sparkles className="w-4 h-4 shrink-0 text-[#7C3AED]" />
                              <span>{item.label}</span>
                            </button>
                          );
                        }
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectCoachNavItem(item)}
                            className={`w-full text-left px-3 py-2 rounded-xl text-sm transition flex items-center gap-2.5 border ${
                              active
                                ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E] font-semibold'
                                : item.target === 'cikis'
                                ? 'border-transparent text-[#DC2626] font-medium hover:bg-[#FEF2F2]'
                                : 'border-transparent text-[#64748B] font-medium hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                            }`}
                          >
                            <span className={`shrink-0 ${active ? 'text-[#0F766E]' : 'text-[#64748B]'}`}>
                              {renderCoachNavIcon(item.iconName)}
                            </span>
                            <span className="truncate flex-1">{item.label}</span>
                            {item.target === 'mesajlar-frekans' && unreadMessageCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#0F766E] text-white text-[10px] font-bold tabular-nums">
                                {unreadMessageCount}
                              </span>
                            )}
                            {item.target === 'oduller' && pendingClaimsCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                                {pendingClaimsCount}
                              </span>
                            )}
                            {item.target === 'bildirimler' && unreadNotificationsCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#0F766E] text-white text-[10px] font-bold tabular-nums">
                                {unreadNotificationsCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-sky-600 student-dark:text-sky-400">
                      MAHFAZA AKADEMİ EVRENİ
                    </div>
                    {FANTASY_NAV_ITEMS.map((item) => {
                      const active =
                        activeTab === item.id ||
                        (item.id === 'odul-magazasi' && activeTab === 'odul-taleplerim');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            navigateTo(item.id);
                            setMobileSidebarOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition flex items-center gap-2.5 border ${
                            active
                              ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 border-[#99F6E4] student-dark:border-sky-400/35 text-[#0F766E] student-dark:text-sky-300 font-semibold'
                              : 'border-transparent text-[#6B7280] student-dark:text-slate-300 font-medium hover:bg-[#F3F4F6] student-dark:hover:bg-[#131B2E] hover:text-[#111827] student-dark:hover:text-white'
                          }`}
                        >
                          <span className="shrink-0">{renderFantasyNavIcon(item.iconName)}</span>
                          <span className="truncate flex-1">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#94A3B8]">
                      AKADEMİK TAKİP
                    </div>
                    {STUDENT_NAV_ITEMS.map((item) => {
                      const active =
                        activeTab === item.id ||
                        (item.id === 'mesajlasma' && activeTab === 'koc-mesajlasma') ||
                        (item.id === 'frekans' && activeTab === 'frekans-co');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            navigateTo(item.id);
                            setMobileSidebarOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition flex items-center gap-2.5 border ${
                            active
                              ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 border-[#99F6E4] student-dark:border-sky-400/35 text-[#0F766E] student-dark:text-sky-300 font-semibold'
                              : 'border-transparent text-[#6B7280] student-dark:text-slate-300 font-medium hover:bg-[#F3F4F6] student-dark:hover:bg-[#131B2E] hover:text-[#111827] student-dark:hover:text-white'
                          }`}
                        >
                          <span className={`shrink-0 ${active ? 'text-[#0F766E] student-dark:text-sky-400' : 'text-[#6B7280] student-dark:text-slate-400'}`}>
                            {renderStudentNavIcon(item.iconName)}
                          </span>
                          <span className="truncate flex-1">{item.label}</span>
                          {item.id === 'mesajlasma' && unreadMessageCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#0F766E] text-white text-[10px] font-bold tabular-nums">
                              {unreadMessageCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 border-t border-[#E5E7EB] space-y-2 bg-white">
              {!isSuperAdminSession && activeRole === 'coach' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('paket-profil');
                    setAccountSubTab('profile');
                    setMobileSidebarOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] hover:border-[#0F766E] text-left transition"
                >
                  <div className="text-xs font-semibold text-[#111827] truncate">
                    {coachProfile.full_name}
                  </div>
                  <div className="text-[10px] text-[#6B7280] truncate">{coachProfile.title}</div>
                </button>
              )}
              {(isSuperAdminSession || activeRole !== 'coach') && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    void handleLogout();
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#FEF2F2] hover:bg-[#FECACA]/50 text-[#DC2626] border border-[#FECACA] font-semibold text-sm text-center transition"
                >
                  Çıkış Yap
                </button>
              )}
            </div>
          </div>
          <div
            className="flex-1 bg-[#111827]/30 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
        </div>
      )}

      {/* Global Floating XP Synchronization Toast */}
      <AnimatePresence>
        {xpToast && (
          <motion.div
            key={xpToast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 32, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className={`fixed ${
              activeRole === 'student' && !isSuperAdminSession ? 'bottom-20' : 'bottom-5'
            } right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-slate-100 rounded-2xl border border-[#E5E7EB] student-dark:border-amber-400/35 shadow-xl p-4 flex items-center gap-3.5`}
          >
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-bold text-sm ${
                xpToast.delta >= 0
                  ? 'bg-[#FFFBEB] student-dark:bg-amber-500/20 text-[#D97706] student-dark:text-amber-300 border border-[#FDE68A] student-dark:border-amber-400/35'
                  : 'bg-[#FEF2F2] student-dark:bg-rose-500/20 text-[#DC2626] student-dark:text-rose-300 border border-[#FECACA] student-dark:border-rose-400/35'
              }`}
            >
              {xpToast.delta >= 0 ? <Sparkles className="w-5 h-5" /> : <Award className="w-5 h-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold tabular-nums ${
                    xpToast.delta >= 0 ? 'text-[#D97706] student-dark:text-amber-300' : 'text-[#DC2626]'
                  }`}
                >
                  {xpToast.delta >= 0 ? `+${xpToast.delta} XP` : `${xpToast.delta} XP`}
                </span>
                <span className="text-[11px] font-semibold text-[#0F766E] student-dark:text-sky-400 tabular-nums">
                  Bakiye: {xpToast.newBalance} XP
                </span>
              </div>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-300 truncate mt-0.5">{xpToast.label}</p>
            </div>
            <button
              type="button"
              onClick={dismissXpToast}
              aria-label="Bildirimi Kapat"
              className="p-1 rounded-lg text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Level-Up & League Promotion Celebration Modal */}
      <AnimatePresence>
        {celebrationModal && (
          <motion.div
            key={celebrationModal.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="aq-celebration-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.86, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 10 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="w-full max-w-md rounded-3xl bg-[#131B2E] text-white border border-amber-400/35 shadow-2xl p-6 text-center space-y-4"
            >
              <div className="mx-auto w-20 h-20 rounded-2xl bg-[#1D2742] border border-amber-400/30 flex items-center justify-center">
                {celebrationModal.leagueName ? (
                  <LeagueCrestSvg
                    leagueName={celebrationModal.leagueName}
                    accentColor={celebrationModal.accentColor}
                    size="lg"
                  />
                ) : (
                  <Sparkles className="w-9 h-9 text-amber-400" />
                )}
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                  {celebrationModal.type === 'league' ? 'Lig Yükselmesi' : 'Akademik Seviye Atlandı'}
                </div>
                <h3 id="aq-celebration-title" className="text-xl font-extrabold text-white">
                  {celebrationModal.title}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {celebrationModal.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCelebrationModal(null)}
                className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs transition"
              >
                Yolculuğa Devam Et
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Feature Gating Upgrade Modal */}
      <UpgradeModal
        accessResult={upgradeModalAccess}
        isDemoSession={Boolean(user?.isDemo)}
        onClose={() => setUpgradeModalAccess(null)}
        onGoToPackages={() => navigateTo('paketlerim')}
      />

      {/* Coach AI Studio Slide-over Drawer */}
      {activeRole === 'coach' && !isSuperAdminSession && (
        <AppErrorBoundary
          boundaryName="AI Koç Stüdyosu"
          variant="section"
          resetKeys={[coachAiStudioOpen, student.id]}
          onReset={() => setCoachAiStudioOpen(false)}
        >
          <CoachAiStudioDrawer
            isOpen={coachAiStudioOpen}
            onClose={() => setCoachAiStudioOpen(false)}
            userId={user.id || coachProfile.id || 'coach'}
            isSuperAdmin={false}
            subscription={commercial.subscription}
            plans={commercial.plans}
            student={student}
            coachStudents={coachStudents}
            onSelectStudent={handleSelectCoachStudent}
            coachProfile={coachProfile}
            tasks={tasks}
            exams={exams}
            studyLogs={studyLogs}
            pomodoroSessions={pomodoroSessions}
            aiPolicies={commercial.gameWorldConfig.aiPolicies}
            onAddBatchTasks={handleAddBatchTasks}
            onJumpToAddExam={() => {
              setActiveTab('koc-paneli');
              setCoachSection('denemeler');
            }}
            onGoToPackages={() => navigateTo('paketlerim')}
          />
        </AppErrorBoundary>
      )}

      {/* Student AI Guide Floating Widget (Mahfaza KoçBot) */}
      {activeRole === 'student' && !isSuperAdminSession && (
        <>
          <StudentAiGuideWidget
            userId={user.id || student.id || 'student'}
            isSuperAdmin={false}
            subscription={commercial.subscription}
            plans={commercial.plans}
            student={student}
            tasks={studentVisibleTasks}
            exams={exams}
            studyLogs={studyLogs}
            onGoToPackages={() => navigateTo('paketlerim')}
          />
          <HeroCompanionChatModal
            open={heroChatOpen}
            onClose={() => setHeroChatOpen(false)}
            student={student}
            appearance={characterAppearance}
            heroDisplayName={resolveHeroDisplayName(characterAppearance, student.full_name)}
            onRenameHero={(nextName) =>
              handleSaveCharacterAppearance({
                ...characterAppearance,
                heroName: nextName,
              })
            }
            onGoToPackages={() => {
              setHeroChatOpen(false);
              navigateTo('paketlerim');
            }}
            canUseChat={heroChatAccess.allowed}
            dailyLimit={heroChatDailyLimit}
            usedToday={heroChatQuotaStatus.used}
            isDemoSession={Boolean(user?.isDemo)}
            onSendMessage={async ({ prompt, history, privacyPrivate }) => {
              const res = await sendHeroCompanionChat({
                userId: user.id || student.id || 'student',
                planKey: effectivePlan.plan.plan_key,
                planDailyLimit: heroChatDailyLimit,
                heroName: resolveHeroDisplayName(characterAppearance, student.full_name),
                privacyPrivate,
                prompt,
                history,
                student,
                tasks: studentVisibleTasks,
                exams,
                studyLogs,
              });
              if (res.ok !== false && !res.quotaExceeded && !res.safetyTriggered && res.reply) {
                consumeAiDailyQuota({
                  userId: user.id || student.id || 'student',
                  role: 'student',
                  subscription: commercial.subscription,
                  plans: commercial.plans,
                  isSuperAdmin: false,
                  explicitDailyLimit: heroChatDailyLimit,
                });
                setHeroChatQuotaTick((v) => v + 1);
              }
              return res;
            }}
          />
        </>
      )}
    </div>
    </MotionConfig>
  );
}
