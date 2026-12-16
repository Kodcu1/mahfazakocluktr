import { supabase } from '../lib/supabase';
import {
  AdminManagedProfile,
  AdminNotification,
  BillingPeriod,
  BillingTermMonths,
  CoachingBoxField,
  CoachingBoxOrderRecord,
  CoachingBoxShipmentStatus,
  CommercialAddonId,
  CommercialBasePlanId,
  CommercialBillingTerm,
  CommercialQuoteResult,
  CommercialServiceCatalog,
  ExamType,
  FeatureKey,
  GameWorldConfig,
  GameWorldConfigSnapshot,
  LeagueSeasonConfig,
  LinkedCoachCoverage,
  PaymentRequest,
  PaymentRequestStatus,
  PaymentSettings,
  PlanKey,
  SubscriptionAuditLog,
  SubscriptionEntitlement,
  SubscriptionPlan,
  SystemAnnouncement,
  SystemAnnouncementAudience,
  SystemAnnouncementPriority,
  TutoringCreditWallet,
  TutoringSessionLog,
  UserFeatureOverride,
  UserRole,
  UserSubscription,
  XpEconomyConfig,
  XpTransaction,
} from '../types';
import {
  createXpReversalEntry,
  isMissingSchemaError,
  isUuid,
  mapXpTransactionRow,
  persistXpTransaction,
} from './supabasePersistence';
import { syncXpEconomyTablesFromAdminConfig } from './xpTopUpService';
import {
  DEFAULT_GAME_WORLD_CONFIG,
  DEFAULT_LEAGUE_SEASON_CONFIG,
  DEFAULT_XP_ECONOMY_CONFIG,
  GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE,
  LEAGUE_CONFIG_ANNOUNCEMENT_TITLE,
  XP_ECONOMY_CONFIG_ANNOUNCEMENT_TITLE,
  normalizeGameWorldConfig,
  normalizeLeagueSeasonConfig,
  normalizeXpEconomyConfig,
} from '../config/leagueAndXpConfig';
import {
  addCalendarMonths,
  billingTermToPeriod,
  DEFAULT_ENTITLEMENTS,
  DEFAULT_SUBSCRIPTION_PLANS,
  getDefaultFreePlanKey,
  getPlanPriceForTerm,
  getPlanTermPricingBreakdown,
  getTermMonthsFromBillingPeriod,
  mergeWithCanonicalPlans,
  PAID_COACH_PLAN_KEYS,
  reconcilePlanWithCanonicalPricing,
  sanitizePlanFeatures,
} from './featureGate';
import {
  applyTutoringCreditDeduction,
  calculateCommercialQuote,
  COMMERCIAL_CATALOG_CFG_TITLE,
  DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  embedOrderSnapshotInUserNote,
  mapCommercialTermToDbBillingPeriod,
  normalizeCommercialServiceCatalog,
  parseCommercialOrderSnapshot,
  TUTORING_LEDGER_CFG_TITLE,
} from '../config/commercialCatalog';
import { embedWelcomeCouponInNote } from '../config/welcomeWheelConfig';

export const SUPER_ADMIN_EMAIL = 'mahfaza.co@gmail.com';
export const PAYMENT_RECEIPT_BUCKET = 'payment-receipts';
export const ALLOWED_RECEIPT_MIMES = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  id: 1,
  bank_name: '',
  account_holder: '',
  iban: '',
  payment_instruction:
    'Havale/EFT açıklama alanına yalnızca size özel Ödeme Referans Kodunu yazınız.',
  support_email: SUPER_ADMIN_EMAIL,
  support_phone: '',
};

export const USER_FEATURE_OVERRIDES_CFG_TITLE = '__MAHFAZA_CFG__:user_feature_overrides';
export const PLANS_CATALOG_CFG_TITLE = '__MAHFAZA_CFG__:subscription_plans_catalog';
export const COACHING_BOX_SHIPMENTS_CFG_TITLE = '__MAHFAZA_CFG__:coaching_box_shipments';
export const LOCAL_SYNCED_PLANS_CACHE_KEY = 'mahfaza_synced_plans_v1';

export interface CommercialStateSnapshot {
  schemaReady: boolean;
  isSuperAdmin: boolean;
  isSuspended: boolean;
  plans: SubscriptionPlan[];
  entitlements: SubscriptionEntitlement[];
  subscription: UserSubscription | null;
  linkedCoachCoverage: LinkedCoachCoverage | null;
  paymentSettings: PaymentSettings;
  myPaymentRequests: PaymentRequest[];
  announcements: SystemAnnouncement[];
  leagueSeasonConfig: LeagueSeasonConfig;
  xpEconomyConfig: XpEconomyConfig;
  gameWorldConfig: GameWorldConfig;
  commercialCatalog: CommercialServiceCatalog;
  tutoringWallet: TutoringCreditWallet | null;
  tutoringLogs: TutoringSessionLog[];
  userFeatureOverrides: UserFeatureOverride[];
  // Admin-only collections
  adminPaymentRequests: PaymentRequest[];
  adminNotifications: AdminNotification[];
  adminProfiles: AdminManagedProfile[];
  adminSubscriptions: UserSubscription[];
  adminAuditLogs: SubscriptionAuditLog[];
  adminXpTransactions: XpTransaction[];
  adminXpTransactionsError?: string | null;
  adminFeatureOverrides: UserFeatureOverride[];
  adminTutoringWallets: TutoringCreditWallet[];
  adminTutoringLogs: TutoringSessionLog[];
  adminCoachingBoxOrders: CoachingBoxOrderRecord[];
}

export function isVerifiedSuperAdminSession(
  authUser: any,
  dbIsSuperAdmin?: boolean,
  dbIsSuspended?: boolean
): boolean {
  if (!authUser || authUser.isDemo || !isUuid(authUser.id)) return false;
  const email = (authUser.email || '').trim().toLowerCase();
  const isConfirmed = Boolean(authUser.email_confirmed_at || authUser.confirmed_at);
  const appMetaAdmin = Boolean(authUser.app_metadata?.is_super_admin);
  if (email !== SUPER_ADMIN_EMAIL || !isConfirmed) return false;
  if (dbIsSuspended) return false;
  return Boolean(dbIsSuperAdmin === true || appMetaAdmin);
}

async function assertVerifiedSuperAdminSession(actorEmail: string): Promise<{ ok: boolean; error?: string }> {
  const normalizedActor = (actorEmail || '').trim().toLowerCase();
  if (normalizedActor !== SUPER_ADMIN_EMAIL) {
    return { ok: false, error: 'Bu işlem yalnızca yetkili Süper Yönetici hesabı tarafından yapılabilir.' };
  }
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      return { ok: false, error: 'Süper Yönetici oturumu doğrulanamadı.' };
    }
    const sessionEmail = (data.user.email || '').trim().toLowerCase();
    const isConfirmed = Boolean(data.user.email_confirmed_at || (data.user as { confirmed_at?: string }).confirmed_at);
    if (sessionEmail !== SUPER_ADMIN_EMAIL || !isConfirmed) {
      return { ok: false, error: 'Doğrulanmış Süper Yönetici oturumu gerekli.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Süper Yönetici yetki doğrulaması başarısız.' };
  }
}

export function generatePaymentReferenceCode(): string {
  const timePart = Date.now().toString(36).toUpperCase().slice(-5);
  const randPart = Math.random().toString(36).toUpperCase().slice(2, 6);
  return `MHF-${timePart}-${randPart}`;
}

export async function ensureFreeSubscriptionIdempotent(
  userId: string,
  role: UserRole
): Promise<UserSubscription | null> {
  if (!isUuid(userId)) return null;
  const freeKey = getDefaultFreePlanKey(role);
  try {
    const { data: existing, error: selErr } = await supabase
      .from('user_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (selErr) {
      return null;
    }
    if (existing) {
      return existing as UserSubscription;
    }

    const { data: inserted, error: insErr } = await supabase
      .from('user_subscriptions')
      .upsert(
        {
          user_id: userId,
          plan_key: freeKey,
          billing_period: 'free',
          status: 'active',
          started_at: new Date().toISOString(),
          expires_at: null,
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      )
      .select('*')
      .maybeSingle();

    if (insErr) return null;
    return (inserted as UserSubscription) || null;
  } catch {
    return null;
  }
}

export async function loadLinkedCoachCoverage(
  authUserId: string,
  plans: SubscriptionPlan[]
): Promise<LinkedCoachCoverage | null> {
  if (!isUuid(authUserId)) return null;
  try {
    const { data, error } = await supabase.rpc('get_my_coach_subscription_status');
    if (error || !data) {
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.coach_id) return null;

    const coachPlanKey = (row.coach_plan_key || null) as PlanKey | null;
    const isActivePaidPlan =
      Boolean(row.has_paid_coach) &&
      Boolean(coachPlanKey && PAID_COACH_PLAN_KEYS.includes(coachPlanKey)) &&
      (!row.expires_at || new Date(row.expires_at).getTime() > Date.now());

    const matchedPlan = coachPlanKey
      ? plans.find((p) => p.plan_key === coachPlanKey)
      : undefined;

    return {
      hasPaidCoach: isActivePaidPlan,
      coachId: row.coach_id,
      coachPlanKey,
      coachPlanName: row.coach_plan_name || matchedPlan?.name || null,
      expiresAt: row.expires_at || null,
    };
  } catch {
    return null;
  }
}

export async function loadCommercialState(
  authUser: any,
  role: UserRole
): Promise<CommercialStateSnapshot> {
  const emptyFallback: CommercialStateSnapshot = {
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
  };

  if (!authUser || authUser.isDemo || !isUuid(authUser.id)) {
    return emptyFallback;
  }

  try {
    const [profileRes, plansRes, entitlementsRes, settingsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, role, is_super_admin, is_suspended')
        .eq('id', authUser.id)
        .maybeSingle(),
      supabase.from('subscription_plans').select('*').order('sort_order', { ascending: true }),
      supabase.from('subscription_entitlements').select('*'),
      supabase.from('payment_settings').select('*').eq('id', 1).maybeSingle(),
    ]);

    if (plansRes.error && isMissingSchemaError(plansRes.error)) {
      return emptyFallback;
    }

    const dbIsSuperAdmin = Boolean(profileRes.data?.is_super_admin);
    const dbIsSuspended = Boolean(profileRes.data?.is_suspended);
    const superAdminVerified = isVerifiedSuperAdminSession(
      authUser,
      dbIsSuperAdmin,
      dbIsSuspended
    );

    const dbPlansList: SubscriptionPlan[] =
      Array.isArray(plansRes.data) && plansRes.data.length > 0
        ? (plansRes.data as SubscriptionPlan[])
        : [];
    let reconciledPlans: SubscriptionPlan[] = mergeWithCanonicalPlans(dbPlansList);

    let sub = await ensureFreeSubscriptionIdempotent(authUser.id, role);
    if (!sub) {
      const { data: subRow } = await supabase
        .from('user_subscriptions')
        .select('*')
        .eq('user_id', authUser.id)
        .maybeSingle();
      sub = (subRow as UserSubscription) || null;
    }

    const [myReqRes, annRes, cfgRes, linkedCoachCoverage, ownOverridesRes] = await Promise.all([
      supabase
        .from('payment_requests')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('system_announcements')
        .select('*')
        .not('title', 'like', '__MAHFAZA_CFG__:%')
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('system_announcements')
        .select('*')
        .like('title', '__MAHFAZA_CFG__:%')
        .order('created_at', { ascending: false })
        .limit(20),
      role === 'student'
        ? loadLinkedCoachCoverage(authUser.id, reconciledPlans)
        : Promise.resolve(null),
      supabase
        .from('user_feature_overrides')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false }),
    ]);

    let adminPaymentRequests: PaymentRequest[] = [];
    let adminNotifications: AdminNotification[] = [];
    let adminProfiles: AdminManagedProfile[] = [];
    let adminSubscriptions: UserSubscription[] = [];
    let adminAuditLogs: SubscriptionAuditLog[] = [];
    let adminXpTransactions: XpTransaction[] = [];
    let adminXpTransactionsError: string | null = null;
    let adminFeatureOverrides: UserFeatureOverride[] = [];

    if (superAdminVerified) {
      const [allReqRes, notifRes, profListRes, allSubRes, auditRes, xpTxRes, allOverridesRes] = await Promise.all([
        supabase
          .from('payment_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('admin_notifications')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('profiles')
          .select(
            'id, role, coach_id, full_name, username, email, exam_type, ayt_field, grade_level, xp, earned_xp_total, weekly_xp, gold, league, phone, specialty_branch, institution, is_super_admin, is_suspended, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(200),
        supabase.from('user_subscriptions').select('*'),
        supabase
          .from('subscription_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(150),
        supabase
          .from('xp_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(400),
        supabase
          .from('user_feature_overrides')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(250),
      ]);

      adminPaymentRequests = (allReqRes.data as PaymentRequest[]) || [];
      adminNotifications = (notifRes.data as AdminNotification[]) || [];
      adminProfiles = (profListRes.data as AdminManagedProfile[]) || [];
      adminSubscriptions = (allSubRes.data as UserSubscription[]) || [];
      adminAuditLogs = (auditRes.data as SubscriptionAuditLog[]) || [];
      adminFeatureOverrides =
        !allOverridesRes.error && Array.isArray(allOverridesRes.data)
          ? (allOverridesRes.data as UserFeatureOverride[])
          : [];
      if (xpTxRes.error) {
        adminXpTransactions = [];
        adminXpTransactionsError = xpTxRes.error.message || 'xp_transactions sorgusu RLS veya izin nedeniyle engellendi.';
      } else {
        adminXpTransactions = Array.isArray(xpTxRes.data)
          ? xpTxRes.data.map(mapXpTransactionRow)
          : [];
      }
    }

    const cfgRows = (cfgRes.data as SystemAnnouncement[]) || [];
    const rawAnnouncements = (annRes.data as SystemAnnouncement[]) || [];
    let leagueSeasonConfig: LeagueSeasonConfig = DEFAULT_LEAGUE_SEASON_CONFIG;
    let xpEconomyConfig: XpEconomyConfig = DEFAULT_XP_ECONOMY_CONFIG;
    let gameWorldConfig: GameWorldConfig = DEFAULT_GAME_WORLD_CONFIG;
    let commercialCatalog: CommercialServiceCatalog = DEFAULT_COMMERCIAL_SERVICE_CATALOG;
    let tutoringLedgerState: {
      wallets: TutoringCreditWallet[];
      logs: TutoringSessionLog[];
      grantedRequestIds: string[];
    } = { wallets: [], logs: [], grantedRequestIds: [] };
    let parsedLeagueLoaded = false;
    let parsedXpLoaded = false;
    let parsedGameWorldLoaded = false;
    let parsedCommercialCatalogLoaded = false;
    let parsedTutoringLedgerLoaded = false;
    let parsedPlansOverrideLoaded = false;
    let parsedPlansOverride: SubscriptionPlan[] | null = null;
    let parsedBoxShipmentsLoaded = false;
    let parsedBoxShipments: CoachingBoxOrderRecord[] = [];
    let parsedOverridesFallback: UserFeatureOverride[] = [];
    let parsedOverridesLoaded = false;
    const visibleAnnouncements: SystemAnnouncement[] = [];

    for (const row of [...cfgRows, ...rawAnnouncements]) {
      if (row.title === LEAGUE_CONFIG_ANNOUNCEMENT_TITLE) {
        if (!parsedLeagueLoaded) {
          try {
            const parsed = JSON.parse(row.body) as Partial<LeagueSeasonConfig>;
            if (Array.isArray(parsed.leagues) && parsed.leagues.length > 0) {
              leagueSeasonConfig = {
                leagues: parsed.leagues,
                seasons: Array.isArray(parsed.seasons) && parsed.seasons.length > 0 ? parsed.seasons : DEFAULT_LEAGUE_SEASON_CONFIG.seasons,
                activeSeasonId: parsed.activeSeasonId || DEFAULT_LEAGUE_SEASON_CONFIG.activeSeasonId,
                updatedAt: parsed.updatedAt || row.created_at,
                updatedBy: parsed.updatedBy || row.sent_by_name,
              };
              parsedLeagueLoaded = true;
            }
          } catch {
            // bozuk yapılandırma metninde varsayılan korunur
          }
        }
        continue;
      }
      if (row.title === XP_ECONOMY_CONFIG_ANNOUNCEMENT_TITLE) {
        if (!parsedXpLoaded) {
          try {
            const parsed = JSON.parse(row.body) as Partial<XpEconomyConfig>;
            if (Array.isArray(parsed.rules) && parsed.rules.length > 0) {
              xpEconomyConfig = {
                rules: parsed.rules,
                coachLimits: parsed.coachLimits || DEFAULT_XP_ECONOMY_CONFIG.coachLimits,
                updatedAt: parsed.updatedAt || row.created_at,
                updatedBy: parsed.updatedBy || row.sent_by_name,
              };
              parsedXpLoaded = true;
            }
          } catch {
            // bozuk yapılandırma metninde varsayılan korunur
          }
        }
        continue;
      }
      if (row.title === GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE) {
        if (!parsedGameWorldLoaded) {
          try {
            const parsed = JSON.parse(row.body) as Partial<GameWorldConfig>;
            if (parsed && typeof parsed === 'object') {
              gameWorldConfig = normalizeGameWorldConfig({
                ...parsed,
                updatedAt: parsed.updatedAt || row.created_at,
                updatedBy: parsed.updatedBy || row.sent_by_name,
              });
              parsedGameWorldLoaded = true;
            }
          } catch {
            // bozuk yapılandırma metninde varsayılan korunur
          }
        }
        continue;
      }
      if (row.title === USER_FEATURE_OVERRIDES_CFG_TITLE) {
        if (!parsedOverridesLoaded) {
          try {
            const parsed = JSON.parse(row.body);
            if (Array.isArray(parsed)) {
              parsedOverridesFallback = parsed.filter(
                (o) => o && typeof o.user_id === 'string' && typeof o.feature_key === 'string'
              ) as UserFeatureOverride[];
              parsedOverridesLoaded = true;
            }
          } catch {
            // yoksay
          }
        }
        continue;
      }
      if (row.title === COMMERCIAL_CATALOG_CFG_TITLE) {
        if (!parsedCommercialCatalogLoaded) {
          try {
            const parsed = JSON.parse(row.body) as Partial<CommercialServiceCatalog>;
            if (parsed && typeof parsed === 'object') {
              commercialCatalog = normalizeCommercialServiceCatalog({
                ...parsed,
                updatedAt: parsed.updatedAt || row.created_at,
                updatedBy: parsed.updatedBy || row.sent_by_name,
              });
              parsedCommercialCatalogLoaded = true;
            }
          } catch {
            // varsayılan korunur
          }
        }
        continue;
      }
      if (row.title === TUTORING_LEDGER_CFG_TITLE) {
        if (!parsedTutoringLedgerLoaded) {
          try {
            const parsed = JSON.parse(row.body) as {
              wallets?: TutoringCreditWallet[];
              logs?: TutoringSessionLog[];
              grantedRequestIds?: string[];
            };
            if (parsed && typeof parsed === 'object') {
              tutoringLedgerState = {
                wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
                logs: Array.isArray(parsed.logs) ? parsed.logs : [],
                grantedRequestIds: Array.isArray(parsed.grantedRequestIds)
                  ? parsed.grantedRequestIds
                  : [],
              };
              parsedTutoringLedgerLoaded = true;
            }
          } catch {
            // yoksay
          }
        }
        continue;
      }
      if (row.title === PLANS_CATALOG_CFG_TITLE) {
        if (!parsedPlansOverrideLoaded) {
          try {
            const parsed = JSON.parse(row.body);
            if (Array.isArray(parsed)) {
              parsedPlansOverride = parsed as SubscriptionPlan[];
              parsedPlansOverrideLoaded = true;
            }
          } catch {
            // yoksay
          }
        }
        continue;
      }
      if (row.title === COACHING_BOX_SHIPMENTS_CFG_TITLE) {
        if (!parsedBoxShipmentsLoaded) {
          try {
            const parsed = JSON.parse(row.body);
            if (Array.isArray(parsed)) {
              parsedBoxShipments = parsed as CoachingBoxOrderRecord[];
              parsedBoxShipmentsLoaded = true;
            }
          } catch {
            // yoksay
          }
        }
        continue;
      }
      if (row.title?.startsWith('__MAHFAZA_CFG__:')) {
        continue;
      }
      visibleAnnouncements.push(row);
    }

    if (parsedPlansOverride && parsedPlansOverride.length > 0) {
      reconciledPlans = mergeWithCanonicalPlans(dbPlansList, parsedPlansOverride);
    }
    cacheSyncedPlansLocally(reconciledPlans);

    // Try dedicated SQL tutoring tables first if available
    let dbWallets: TutoringCreditWallet[] | null = null;
    let dbLogs: TutoringSessionLog[] | null = null;
    try {
      const walletQuery = superAdminVerified
        ? supabase.from('tutoring_wallets').select('*')
        : supabase.from('tutoring_wallets').select('*').eq('student_id', authUser.id);
      const logQuery = superAdminVerified
        ? supabase.from('tutoring_session_logs').select('*').order('session_date', { ascending: false }).limit(200)
        : supabase.from('tutoring_session_logs').select('*').eq('student_id', authUser.id).order('session_date', { ascending: false }).limit(100);
      const [wRes, lRes] = await Promise.all([walletQuery, logQuery]);
      if (!wRes.error && Array.isArray(wRes.data)) {
        dbWallets = wRes.data as TutoringCreditWallet[];
      }
      if (!lRes.error && Array.isArray(lRes.data)) {
        dbLogs = lRes.data as TutoringSessionLog[];
      }
    } catch {
      // fallback ledger below
    }

    const effectiveWallets = dbWallets !== null ? dbWallets : tutoringLedgerState.wallets;
    const effectiveLogs = dbLogs !== null ? dbLogs : tutoringLedgerState.logs;
    const ownWallet = effectiveWallets.find((w) => w.student_id === authUser.id) || null;
    const ownLogs = effectiveLogs.filter((l) => l.student_id === authUser.id);

    const ownOverrides =
      !ownOverridesRes.error && Array.isArray(ownOverridesRes.data)
        ? (ownOverridesRes.data as UserFeatureOverride[])
        : parsedOverridesFallback.filter((o) => o.user_id === authUser.id);

    const resolvedAdminOverrides =
      adminFeatureOverrides.length > 0 || !superAdminVerified
        ? adminFeatureOverrides
        : parsedOverridesFallback;

    return {
      schemaReady: !plansRes.error,
      isSuperAdmin: superAdminVerified,
      isSuspended: dbIsSuspended,
      plans: reconciledPlans,
      entitlements:
        Array.isArray(entitlementsRes.data) && entitlementsRes.data.length > 0
          ? (entitlementsRes.data as SubscriptionEntitlement[])
          : DEFAULT_ENTITLEMENTS,
      subscription: sub,
      linkedCoachCoverage,
      paymentSettings: (settingsRes.data as PaymentSettings) || DEFAULT_PAYMENT_SETTINGS,
      myPaymentRequests: (myReqRes.data as PaymentRequest[]) || [],
      announcements: visibleAnnouncements,
      leagueSeasonConfig: normalizeLeagueSeasonConfig(leagueSeasonConfig),
      xpEconomyConfig: normalizeXpEconomyConfig(xpEconomyConfig),
      gameWorldConfig: normalizeGameWorldConfig(gameWorldConfig),
      commercialCatalog,
      tutoringWallet: ownWallet,
      tutoringLogs: ownLogs,
      userFeatureOverrides: ownOverrides,
      adminPaymentRequests,
      adminNotifications,
      adminProfiles,
      adminSubscriptions,
      adminAuditLogs,
      adminXpTransactions,
      adminXpTransactionsError,
      adminFeatureOverrides: resolvedAdminOverrides,
      adminTutoringWallets: superAdminVerified ? effectiveWallets : [],
      adminTutoringLogs: superAdminVerified ? effectiveLogs : [],
      adminCoachingBoxOrders: superAdminVerified ? parsedBoxShipments : [],
    };
  } catch {
    return emptyFallback;
  }
}

export async function createHavalePaymentRequest(params: {
  userId: string;
  userEmail: string;
  userName: string;
  role: UserRole;
  plan: SubscriptionPlan;
  termMonths: BillingTermMonths;
  userNote?: string;
  appliedCoupon?: {
    code: string;
    label: string;
    discountTry: number;
    originalSubtotalTry: number;
    finalTotalTry: number;
  } | null;
}): Promise<{ ok: boolean; request?: PaymentRequest; error?: string }> {
  const { userId, userEmail, userName, role, plan, termMonths, userNote, appliedCoupon } = params;
  if (!isUuid(userId)) {
    return {
      ok: false,
      error: 'Demo oturumlarında gerçek ödeme talebi oluşturulamaz.',
    };
  }

  if (plan.plan_key === 'student_free' || plan.plan_key === 'coach_free') {
    return {
      ok: false,
      error: 'Ücretsiz başlangıç paketleri için ödeme talebi açılamaz.',
    };
  }

  // Always resolve authoritative plan pricing from live catalog / canonical defaults (never trust tampered client totals)
  let authoritativePlan = reconcilePlanWithCanonicalPricing(plan);
  try {
    const livePlans = await loadPublicSubscriptionPlans();
    const matched = livePlans.find((p) => p.plan_key === plan.plan_key);
    if (matched) {
      authoritativePlan = reconcilePlanWithCanonicalPricing(matched);
    }
  } catch {
    // Fallback to reconciled canonical plan above
  }

  const authoritativeBreakdown = getPlanTermPricingBreakdown(authoritativePlan, termMonths);
  const totalPrice = authoritativeBreakdown.finalPeriodPrice ?? getPlanPriceForTerm(authoritativePlan, termMonths);
  if (totalPrice === null || Number(totalPrice) <= 0) {
    return {
      ok: false,
      error: 'Bu paket ve dönem için fiyat bilgisi henüz tanımlanmamıştır.',
    };
  }

  const billingPeriod = billingTermToPeriod(termMonths);
  const referenceCode = generatePaymentReferenceCode();
  const effectiveAmount =
    appliedCoupon && appliedCoupon.discountTry > 0
      ? Math.max(1, Number(totalPrice) - Math.min(Number(totalPrice) - 1, Math.round(appliedCoupon.discountTry)))
      : Number(totalPrice);
  const finalNote = appliedCoupon
    ? embedWelcomeCouponInNote(userNote?.trim() || '', {
        ...appliedCoupon,
        originalSubtotalTry: Number(totalPrice),
        finalTotalTry: effectiveAmount,
      })
    : userNote?.trim() || '';

  try {
    const { data, error } = await supabase
      .from('payment_requests')
      .insert({
        user_id: userId,
        user_email: userEmail,
        user_name: userName,
        role_target: role,
        plan_key: plan.plan_key,
        plan_name_snapshot: plan.name,
        billing_period: billingPeriod,
        duration_months: termMonths,
        amount: effectiveAmount,
        currency: plan.currency || 'TRY',
        reference_code: referenceCode,
        status: 'awaiting_payment',
        user_note: finalNote,
      })
      .select('*')
      .single();

    if (error) {
      const code = (error as { code?: string }).code;
      const isSprint11SchemaMissing =
        isMissingSchemaError(error) ||
        code === '23514' ||
        error.message?.includes('duration_months') ||
        error.message?.includes('billing_period');
      return {
        ok: false,
        error: isSprint11SchemaMissing
          ? 'Çoklu dönem (3/6/9/12 ay) ödeme şeması Supabase üzerinde henüz güncellenmemiş. Yönetici `supabase_sprint11_pricing_durations.sql` dosyasını çalıştırmalıdır.'
          : error.message,
      };
    }

    return { ok: true, request: data as PaymentRequest };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Ödeme talebi oluşturulamadı.',
    };
  }
}

export async function uploadPaymentReceiptFile(params: {
  userId: string;
  userName: string;
  requestId: string;
  referenceCode: string;
  file: File;
}): Promise<{ ok: boolean; updatedRequest?: PaymentRequest; error?: string }> {
  const { userId, userName, requestId, referenceCode, file } = params;

  if (!isUuid(userId)) {
    return { ok: false, error: 'Demo oturumlarında dekont yüklenemez.' };
  }

  if (!ALLOWED_RECEIPT_MIMES.includes(file.type)) {
    return {
      ok: false,
      error: 'Geçersiz dosya formatı. Yalnızca PDF, JPG, JPEG veya PNG yükleyebilirsiniz.',
    };
  }

  if (file.size > MAX_RECEIPT_BYTES) {
    return {
      ok: false,
      error: 'Dosya boyutu 10 MB sınırını aşıyor.',
    };
  }

  const ext =
    file.type === 'application/pdf'
      ? 'pdf'
      : file.type === 'image/png'
      ? 'png'
      : 'jpg';
  const objectPath = `${userId}/${requestId}_${Date.now()}.${ext}`;

  try {
    const { error: uploadErr } = await supabase.storage
      .from(PAYMENT_RECEIPT_BUCKET)
      .upload(objectPath, file, {
        upsert: false,
        contentType: file.type,
      });

    if (uploadErr) {
      return {
        ok: false,
        error: `Dekont yüklenemedi: ${uploadErr.message}`,
      };
    }

    const { data: updatedReq, error: updErr } = await supabase
      .from('payment_requests')
      .update({
        status: 'under_review',
        receipt_path: objectPath,
        receipt_mime: file.type,
        receipt_size_bytes: file.size,
      })
      .eq('id', requestId)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (updErr) {
      return { ok: false, error: updErr.message };
    }

    // Süper Yönetici bildirimini oluştur (abonelik burada ASLA aktive edilmez)
    await supabase.from('admin_notifications').insert({
      type: 'payment_receipt',
      title: `Yeni Havale/EFT Dekontu (${referenceCode})`,
      message: `${userName} adlı kullanıcı ${referenceCode} referanslı ödeme talebi için dekont yükledi.`,
      related_user_id: userId,
      related_request_id: requestId,
    });

    return { ok: true, updatedRequest: updatedReq as PaymentRequest };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Dekont yükleme sırasında hata oluştu.',
    };
  }
}

export async function getPaymentReceiptSignedUrl(
  receiptPath: string
): Promise<{ ok: boolean; url?: string; error?: string }> {
  try {
    const { data, error } = await supabase.storage
      .from(PAYMENT_RECEIPT_BUCKET)
      .createSignedUrl(receiptPath, 300);
    if (error || !data?.signedUrl) {
      return { ok: false, error: error?.message || 'İmzalı dekont bağlantısı alınamadı.' };
    }
    return { ok: true, url: data.signedUrl };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Dekont görüntülenemedi.',
    };
  }
}

// ============================================================================
// SÜPER YÖNETİCİ İŞLEMLERİ (RLS + ATOMİK RPC KORUMALI)
// ============================================================================

async function recordAdminAuditLog(params: {
  actorId: string;
  actorEmail: string;
  action: string;
  targetUserId?: string | null;
  targetEntity: string;
  targetId: string;
  reason: string;
  metadata?: Record<string, unknown>;
}) {
  await supabase.from('subscription_audit_logs').insert({
    actor_id: params.actorId,
    actor_email: params.actorEmail,
    action: params.action,
    target_user_id: params.targetUserId || null,
    target_entity: params.targetEntity,
    target_id: params.targetId,
    reason: params.reason,
    metadata: params.metadata || {},
  });
}

export async function approvePaymentRequestAtomic(
  requestId: string,
  adminNote: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.rpc('approve_payment_request_atomic', {
      p_request_id: requestId,
      p_admin_note: adminNote.trim(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Onay hatası.' };
  }
}

export async function rejectOrRefundPaymentRequest(
  requestId: string,
  targetStatus: Extract<PaymentRequestStatus, 'rejected' | 'refunded'>,
  reason: string
): Promise<{ ok: boolean; error?: string }> {
  if (reason.trim().length < 3) {
    return { ok: false, error: 'Reddetme veya iade işlemi için gerekçe zorunludur.' };
  }
  try {
    const { error } = await supabase.rpc('reject_or_refund_payment_request_atomic', {
      p_request_id: requestId,
      p_target_status: targetStatus,
      p_admin_note: reason.trim(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'İşlem başarısız.' };
  }
}

export async function savePlanCatalogByAdmin(params: {
  actorId: string;
  actorEmail: string;
  plan: SubscriptionPlan;
  allPlans?: SubscriptionPlan[];
  actorName?: string;
}): Promise<{ ok: boolean; error?: string; savedPlans?: SubscriptionPlan[] }> {
  const { actorId, actorEmail, actorName = 'Süper Yönetici', plan, allPlans } = params;
  const resolved1m =
    plan.price_1m !== undefined && plan.price_1m !== null
      ? Number(plan.price_1m)
      : plan.monthly_price !== undefined && plan.monthly_price !== null
      ? Number(plan.monthly_price)
      : plan.price_3m !== undefined && plan.price_3m !== null
      ? Math.round(Number(plan.price_3m) / 3)
      : null;
  const resolved12m =
    plan.price_12m !== undefined && plan.price_12m !== null
      ? Number(plan.price_12m)
      : plan.yearly_price;

  const normalizedPlan: SubscriptionPlan = reconcilePlanWithCanonicalPricing({
    ...plan,
    badge_label:
      plan.badge_label !== undefined && plan.badge_label !== null
        ? plan.badge_label.trim() || null
        : plan.badge_label,
    features: sanitizePlanFeatures(plan.features),
    monthly_price: resolved1m,
    price_1m: resolved1m,
    yearly_price: resolved12m,
    price_12m: resolved12m,
  });

  try {
    // 1. Try updating/upserting in subscription_plans table
    const dbRowPayload: Record<string, unknown> = {
      plan_key: normalizedPlan.plan_key,
      role_target: normalizedPlan.role_target,
      name: normalizedPlan.name,
      tagline: normalizedPlan.tagline,
      monthly_price: resolved1m,
      yearly_price: resolved12m,
      price_3m: normalizedPlan.price_3m ?? null,
      price_6m: normalizedPlan.price_6m ?? null,
      price_9m: normalizedPlan.price_9m ?? null,
      price_12m: resolved12m ?? null,
      currency: normalizedPlan.currency || 'TRY',
      max_students: normalizedPlan.max_students,
      task_limit: normalizedPlan.task_limit,
      exam_limit: normalizedPlan.exam_limit,
      proof_storage_mb: normalizedPlan.proof_storage_mb,
      active: normalizedPlan.active,
      sort_order: normalizedPlan.sort_order ?? 1,
    };

    const { error: upsertErr } = await supabase
      .from('subscription_plans')
      .upsert(dbRowPayload, { onConflict: 'plan_key' });

    if (upsertErr && !isMissingSchemaError(upsertErr)) {
      // Fallback: try plain update if upsert RLS/insert policy is restricted
      await supabase
        .from('subscription_plans')
        .update({
          name: normalizedPlan.name,
          tagline: normalizedPlan.tagline,
          monthly_price: resolved1m,
          yearly_price: resolved12m,
          price_3m: normalizedPlan.price_3m ?? null,
          price_6m: normalizedPlan.price_6m ?? null,
          price_9m: normalizedPlan.price_9m ?? null,
          price_12m: resolved12m ?? null,
          max_students: normalizedPlan.max_students,
          task_limit: normalizedPlan.task_limit,
          exam_limit: normalizedPlan.exam_limit,
          proof_storage_mb: normalizedPlan.proof_storage_mb,
          active: normalizedPlan.active,
          sort_order: normalizedPlan.sort_order ?? 1,
        })
        .eq('plan_key', normalizedPlan.plan_key);
    }

    // 2. Always persist unified plan catalog to __MAHFAZA_CFG__:subscription_plans_catalog so Landing Page & Super Admin stay 100% synchronized
    const baseList = mergeWithCanonicalPlans(allPlans && allPlans.length > 0 ? allPlans : DEFAULT_SUBSCRIPTION_PLANS);
    const mergedSavedPlans = mergeWithCanonicalPlans(baseList, [normalizedPlan]);

    const cfgRes = await upsertSystemConfigRecord({
      actorId,
      actorName,
      configTitle: PLANS_CATALOG_CFG_TITLE,
      payloadJson: JSON.stringify(mergedSavedPlans),
    });

    // 3. Push live cache update to Express API + local cache for instant Landing Page sync
    cacheSyncedPlansLocally(mergedSavedPlans);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (token) {
        await fetch('/api/public/plans', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ plans: mergedSavedPlans }),
        });
      }
    } catch {
      // ignore if offline
    }

    if (!cfgRes.ok && upsertErr) {
      return {
        ok: false,
        error: upsertErr.message || cfgRes.error || 'Paket kaydedilemedi.',
      };
    }

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'plan_catalog_updated',
      targetEntity: 'subscription_plans',
      targetId: normalizedPlan.plan_key,
      reason: `${normalizedPlan.name} paket ayarları güncellendi`,
      metadata: {
        price_1m: resolved1m,
        price_3m: normalizedPlan.price_3m ?? null,
        price_6m: normalizedPlan.price_6m ?? null,
        price_12m: resolved12m ?? null,
        discount_3m_pct: normalizedPlan.discount_3m_pct ?? null,
        discount_6m_pct: normalizedPlan.discount_6m_pct ?? null,
        discount_12m_pct: normalizedPlan.discount_12m_pct ?? null,
        badge_label: normalizedPlan.badge_label ?? null,
        sort_order: normalizedPlan.sort_order ?? null,
        max_students: normalizedPlan.max_students,
        active: normalizedPlan.active,
      },
    });
    return { ok: true, savedPlans: mergedSavedPlans };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Paket kaydedilemedi.' };
  }
}

export async function savePlanEntitlementByAdmin(params: {
  actorId: string;
  actorEmail: string;
  planKey: PlanKey;
  featureKey: FeatureKey;
  enabled: boolean;
  limitValue: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, planKey, featureKey, enabled, limitValue } = params;
  try {
    const { error } = await supabase.from('subscription_entitlements').upsert(
      {
        plan_key: planKey,
        feature_key: featureKey,
        enabled,
        limit_value: limitValue,
      },
      { onConflict: 'plan_key,feature_key' }
    );
    if (error) return { ok: false, error: error.message };

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'entitlement_updated',
      targetEntity: 'subscription_entitlements',
      targetId: `${planKey}:${featureKey}`,
      reason: `${planKey} paketi için ${featureKey} erişimi ${enabled ? 'açıldı' : 'kapatıldı'}`,
      metadata: { plan_key: planKey, feature_key: featureKey, enabled, limit_value: limitValue },
    });
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Özellik erişimi güncellenemedi.',
    };
  }
}

export async function savePaymentSettingsByAdmin(params: {
  actorId: string;
  actorEmail: string;
  settings: PaymentSettings;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, settings } = params;
  try {
    const { error } = await supabase
      .from('payment_settings')
      .upsert(
        {
          id: 1,
          bank_name: settings.bank_name.trim(),
          account_holder: settings.account_holder.trim(),
          iban: settings.iban.trim(),
          payment_instruction: settings.payment_instruction.trim(),
          support_email: settings.support_email.trim(),
          support_phone: settings.support_phone.trim(),
          updated_by: actorId,
        },
        { onConflict: 'id' }
      );
    if (error) return { ok: false, error: error.message };

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'payment_settings_updated',
      targetEntity: 'payment_settings',
      targetId: '1',
      reason: 'Banka ve Havale/EFT ayarları güncellendi',
      metadata: { bank_name: settings.bank_name, iban_configured: Boolean(settings.iban.trim()) },
    });
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Banka ayarları kaydedilemedi.' };
  }
}

export async function assignUserSubscriptionByAdmin(params: {
  actorId: string;
  actorEmail: string;
  targetUserId: string;
  planKey: PlanKey;
  billingPeriod: BillingPeriod;
  termMonths?: number | null;
  durationDays?: number | null;
  existingSubscription?: UserSubscription | null;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const {
    actorId,
    actorEmail,
    targetUserId,
    planKey,
    billingPeriod,
    termMonths,
    durationDays,
    existingSubscription,
    reason,
  } = params;
  if (!reason.trim()) {
    return { ok: false, error: 'Manuel paket ataması için açıklama girilmelidir.' };
  }

  const isFreeAssignment =
    billingPeriod === 'free' || planKey === 'student_free' || planKey === 'coach_free';
  const resolvedMonths = isFreeAssignment
    ? null
    : typeof termMonths === 'number' && termMonths > 0
    ? termMonths
    : getTermMonthsFromBillingPeriod(billingPeriod) || null;

  let expiresAt: string | null = null;
  if (!isFreeAssignment) {
    const hasActivePaidExpiry =
      Boolean(existingSubscription?.expires_at) &&
      existingSubscription?.status === 'active' &&
      existingSubscription.plan_key !== 'student_free' &&
      existingSubscription.plan_key !== 'coach_free' &&
      new Date(existingSubscription.expires_at as string).getTime() > Date.now();

    const baseDate = hasActivePaidExpiry
      ? new Date(existingSubscription!.expires_at as string)
      : new Date();

    if (resolvedMonths && resolvedMonths > 0) {
      expiresAt = addCalendarMonths(baseDate, resolvedMonths).toISOString();
    } else if (durationDays && durationDays > 0) {
      expiresAt = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    }
  }

  try {
    const { error } = await supabase.from('user_subscriptions').upsert(
      {
        user_id: targetUserId,
        plan_key: planKey,
        billing_period: isFreeAssignment ? 'free' : billingPeriod,
        duration_months: resolvedMonths,
        status: 'active',
        started_at: new Date().toISOString(),
        expires_at: expiresAt,
        assigned_by: actorId,
      },
      { onConflict: 'user_id' }
    );
    if (error) {
      const code = (error as { code?: string }).code;
      return {
        ok: false,
        error:
          isMissingSchemaError(error) ||
          code === '23514' ||
          error.message?.includes('duration_months')
            ? '3/6/9/12 aylık abonelik kolon/kısıt güncellemesi henüz Supabase üzerinde çalışmamış. `supabase_sprint11_pricing_durations.sql` dosyasını çalıştırınız.'
            : error.message,
      };
    }

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'manual_plan_assigned',
      targetUserId,
      targetEntity: 'user_subscriptions',
      targetId: targetUserId,
      reason: reason.trim(),
      metadata: {
        plan_key: planKey,
        billing_period: isFreeAssignment ? 'free' : billingPeriod,
        duration_months: resolvedMonths,
        expires_at: expiresAt,
      },
    });
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Paket atanamadı.' };
  }
}

export async function updateUserControlByAdmin(params: {
  actorId: string;
  actorEmail: string;
  targetUser: AdminManagedProfile;
  updates: {
    role?: UserRole;
    coach_id?: string | null;
    is_suspended?: boolean;
    exam_type?: ExamType;
    xpDelta?: number;
    goldDelta?: number;
    league?: string;
  };
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, targetUser, updates, reason } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;
  if (reason.trim().length < 3) {
    return { ok: false, error: 'Yönetici işlemi için gerekçe yazılması zorunludur.' };
  }

  const nextXp =
    typeof updates.xpDelta === 'number'
      ? Math.max(0, (targetUser.xp || 0) + Math.round(updates.xpDelta))
      : targetUser.xp;
  const nextGold =
    typeof updates.goldDelta === 'number'
      ? Math.max(0, (targetUser.gold || 0) + Math.round(updates.goldDelta))
      : targetUser.gold;

  const payload: Record<string, unknown> = {};
  if (updates.role && updates.role !== targetUser.role) payload.role = updates.role;
  if (updates.coach_id !== undefined) payload.coach_id = updates.coach_id || null;
  if (typeof updates.is_suspended === 'boolean') payload.is_suspended = updates.is_suspended;
  if (updates.exam_type) payload.exam_type = updates.exam_type;
  // Önemli: Ödül XP yalnızca harcanabilir `xp` bakiyesini günceller; lig puanı (`earned_xp_total`) korunur!
  if (typeof updates.xpDelta === 'number' && updates.xpDelta !== 0) payload.xp = nextXp;
  if (typeof updates.goldDelta === 'number' && updates.goldDelta !== 0) payload.gold = nextGold;
  if (updates.league) payload.league = updates.league;

  try {
    const { error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', targetUser.id);
    if (error) return { ok: false, error: error.message };

    // Eğer rol değiştiyse ve kullanıcının aktif paketi diğer role aitse güvenli Free'ye geçir
    if (updates.role && updates.role !== targetUser.role) {
      await supabase
        .from('user_subscriptions')
        .upsert(
          {
            user_id: targetUser.id,
            plan_key: getDefaultFreePlanKey(updates.role),
            billing_period: 'free',
            status: 'active',
            started_at: new Date().toISOString(),
            expires_at: null,
            assigned_by: actorId,
          },
          { onConflict: 'user_id' }
        );
    }

    // XP değişiminde öğrenci xp_transactions defterine kanonik adaptör üzerinden kaydet (lig puanına dokunmadan)
    if (typeof updates.xpDelta === 'number' && updates.xpDelta !== 0) {
      await persistXpTransaction(targetUser.id, {
        id: `xp-admin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: targetUser.id,
        action_key: `admin_xp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        source: updates.xpDelta >= 0 ? 'koc_xp_ekleme' : 'koc_xp_geri_alma',
        label: `Süper Yönetici XP Düzenlemesi: ${reason.trim()}`,
        amount: Math.round(updates.xpDelta),
        created_at: new Date().toISOString(),
        actor_id: actorId,
        actor_name: actorEmail,
        actor_role: 'admin',
        reason: reason.trim(),
        related_entity_type: 'manual',
      });
    }

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'admin_user_updated',
      targetUserId: targetUser.id,
      targetEntity: 'profiles',
      targetId: targetUser.id,
      reason: reason.trim(),
      metadata: payload,
    });

    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Kullanıcı güncellenemedi.' };
  }
}

export async function sendSystemAnnouncementByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  title: string;
  body: string;
  audience: SystemAnnouncementAudience;
  targetUserId?: string | null;
  priority: SystemAnnouncementPriority;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, actorName, title, body, audience, targetUserId, priority } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;
  if (!title.trim() || !body.trim()) {
    return { ok: false, error: 'Duyuru başlığı ve içeriği zorunludur.' };
  }
  if (audience === 'single' && !targetUserId) {
    return { ok: false, error: 'Tek kullanıcı duyurusu için hedef kullanıcı seçiniz.' };
  }

  try {
    const { data, error } = await supabase
      .from('system_announcements')
      .insert({
        title: title.trim(),
        body: body.trim(),
        audience,
        target_user_id: audience === 'single' ? targetUserId : null,
        priority,
        sent_by: actorId,
        sent_by_name: actorName || 'Mahfaza Sistem Yönetimi',
      })
      .select('*')
      .single();

    if (error) return { ok: false, error: error.message };

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'system_announcement_sent',
      targetUserId: audience === 'single' ? targetUserId : null,
      targetEntity: 'system_announcements',
      targetId: data.id,
      reason: title.trim(),
      metadata: { audience, priority },
    });

    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Duyuru gönderilemedi.' };
  }
}

export async function markAdminNotificationRead(
  notificationId: string
): Promise<void> {
  try {
    await supabase
      .from('admin_notifications')
      .update({ read: true })
      .eq('id', notificationId);
  } catch {
    // sessizce yut
  }
}

async function upsertSystemConfigRecord(params: {
  actorId: string;
  actorName: string;
  configTitle: string;
  payloadJson: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorName, configTitle, payloadJson } = params;
  try {
    const { data: existingRows, error: selErr } = await supabase
      .from('system_announcements')
      .select('id')
      .eq('title', configTitle)
      .order('created_at', { ascending: false })
      .limit(1);

    if (selErr) {
      return { ok: false, error: selErr.message };
    }

    const existingId = existingRows?.[0]?.id;
    if (existingId) {
      const { error: updErr } = await supabase
        .from('system_announcements')
        .update({
          body: payloadJson,
          audience: 'all',
          target_user_id: null,
          priority: 'info',
          sent_by: actorId,
          sent_by_name: actorName || 'Mahfaza Sistem Yönetimi',
          created_at: new Date().toISOString(),
        })
        .eq('id', existingId);
      if (updErr) return { ok: false, error: updErr.message };
      return { ok: true };
    }

    const { error: insErr } = await supabase
      .from('system_announcements')
      .insert({
        title: configTitle,
        body: payloadJson,
        audience: 'all',
        target_user_id: null,
        priority: 'info',
        sent_by: actorId,
        sent_by_name: actorName || 'Mahfaza Sistem Yönetimi',
      });
    if (insErr) return { ok: false, error: insErr.message };
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Yapılandırma Supabase üzerine kaydedilemedi.',
    };
  }
}

export async function saveLeagueSeasonConfigByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  config: LeagueSeasonConfig;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, actorName, config, reason } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;
  const payload: LeagueSeasonConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || actorEmail,
  };
  const res = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: LEAGUE_CONFIG_ANNOUNCEMENT_TITLE,
    payloadJson: JSON.stringify(payload),
  });
  if (!res.ok) return res;

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'league_season_config_updated',
    targetEntity: 'system_announcements',
    targetId: LEAGUE_CONFIG_ANNOUNCEMENT_TITLE,
    reason: reason?.trim() || 'Lig ve sezon yapılandırması güncellendi',
    metadata: {
      leagueCount: config.leagues.length,
      seasonCount: config.seasons.length,
      activeSeasonId: config.activeSeasonId,
    },
  });
  return { ok: true };
}

export async function saveXpEconomyConfigByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  config: XpEconomyConfig;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, actorName, config, reason } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;
  const payload: XpEconomyConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || actorEmail,
  };
  const res = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: XP_ECONOMY_CONFIG_ANNOUNCEMENT_TITLE,
    payloadJson: JSON.stringify(payload),
  });
  if (!res.ok) return res;

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'xp_economy_config_updated',
    targetEntity: 'system_announcements',
    targetId: XP_ECONOMY_CONFIG_ANNOUNCEMENT_TITLE,
    reason: reason?.trim() || 'XP ekonomi kuralları ve koç sınırları güncellendi',
    metadata: {
      rulesCount: config.rules.length,
      coachLimits: config.coachLimits,
    },
  });
  return { ok: true };
}

export async function reverseStudentXpByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  studentId: string;
  currentSpendableXp: number;
  originalTx: XpTransaction;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, actorName, studentId, currentSpendableXp, originalTx, reason } =
    params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;
  const rev = await createXpReversalEntry({
    studentId,
    originalTx,
    currentSpendableXp,
    actorId,
    actorName: actorName || actorEmail,
    actorRole: 'admin',
    reason,
  });
  if (!rev.ok) {
    return { ok: false, error: rev.error };
  }

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'xp_transaction_reversed',
    targetUserId: studentId,
    targetEntity: 'xp_transactions',
    targetId: originalTx.id,
    reason: reason.trim(),
    metadata: {
      originalAmount: originalTx.amount,
      reversalAmount: rev.reversalTx?.amount ?? -originalTx.amount,
      reversalId: rev.reversalTx?.id,
      nextSpendableXp: rev.nextSpendableXp,
    },
  });
  return { ok: true };
}

export async function adjustStudentXpByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  studentId: string;
  operation: 'add' | 'remove';
  amount: number;
  reason: string;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  idempotentReplay?: boolean;
  preXp?: number;
  postXp?: number;
  earnedXpTotal?: number;
  ledgerSaved?: boolean;
  ledgerWarning?: string;
  error?: string;
}> {
  const { actorId, actorEmail, actorName, studentId, operation, amount, reason, idempotencyKey } =
    params;

  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;

  if (!isUuid(studentId)) {
    return { ok: false, error: 'Geçersiz öğrenci kimliği.' };
  }
  if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
    return {
      ok: false,
      error: 'XP miktarı 1 ile 1.000.000 arasında pozitif bir tam sayı olmalıdır.',
    };
  }
  const trimmedReason = (reason || '').trim();
  if (trimmedReason.length < 3) {
    return {
      ok: false,
      error: 'Süper Yönetici XP işlemi için en az 3 karakter gerekçe yazılmalıdır.',
    };
  }

  const { data: targetRow, error: selErr } = await supabase
    .from('profiles')
    .select('id, full_name, role, xp, earned_xp_total, weekly_xp')
    .eq('id', studentId)
    .maybeSingle();

  if (selErr || !targetRow) {
    return {
      ok: false,
      error: selErr?.message || 'Hedef öğrenci profili okunamadı.',
    };
  }

  const currentXp = Number(targetRow.xp) || 0;
  const earnedXpTotal = Number(targetRow.earned_xp_total) || 0;
  const delta = operation === 'add' ? amount : -amount;
  const postXp = currentXp + delta;

  if (postXp < 0) {
    return {
      ok: false,
      error: `Negatif bakiye engellendi: Mevcut harcanabilir bakiye ${currentXp} XP, düşülmek istenen ${amount} XP.`,
    };
  }

  const actionKey =
    idempotencyKey ||
    `admin_xp_${operation}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Önce atomik SECURITY DEFINER RPC'yi dene (hem bakiye kilidi hem xp_transactions hem audit log tek atomik işlemde)
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'adjust_student_spendable_xp_by_admin_atomic',
      {
        p_student_id: studentId,
        p_delta: delta,
        p_reason: trimmedReason,
        p_idempotency_key: actionKey,
      }
    );

    if (!rpcErr && rpcData) {
      return {
        ok: true,
        idempotentReplay: Boolean(rpcData.idempotent_replay),
        preXp: typeof rpcData.pre_xp === 'number' ? rpcData.pre_xp : currentXp,
        postXp: typeof rpcData.post_xp === 'number' ? rpcData.post_xp : postXp,
        earnedXpTotal:
          typeof rpcData.earned_xp_total === 'number' ? rpcData.earned_xp_total : earnedXpTotal,
        ledgerSaved: true,
      };
    }

    if (rpcErr) {
      const code = String((rpcErr as { code?: string }).code || '');
      const msg = String(rpcErr.message || '').toLowerCase();
      const missingRpc =
        code === 'PGRST202' ||
        code === '42883' ||
        msg.includes('could not find the function') ||
        isMissingSchemaError(rpcErr);
      if (!missingRpc) {
        return { ok: false, error: rpcErr.message || 'Harcanabilir XP güncellenemedi.' };
      }
    }
  } catch {
    // RPC henüz kurulmamışsa eski fallback akışıyla devam et
  }

  // Fallback: Yalnızca Harcanabilir XP (profiles.xp) güncellenir; earned_xp_total ve weekly_xp korunur.
  const { data: updatedRow, error: updErr } = await supabase
    .from('profiles')
    .update({ xp: postXp })
    .eq('id', studentId)
    .eq('xp', currentXp)
    .select('id, xp')
    .maybeSingle();

  if (updErr) {
    return { ok: false, error: updErr.message || 'Harcanabilir XP güncellenemedi.' };
  }
  if (!updatedRow) {
    return {
      ok: false,
      error:
        'Öğrencinin XP bakiyesi aynı anda başka bir işlem tarafından değişti. Güvenlik nedeniyle işlem durduruldu; lütfen listeyi yenileyip tekrar deneyin.',
    };
  }

  const nowIso = new Date().toISOString();

  const txPayload: XpTransaction = {
    id: crypto.randomUUID ? crypto.randomUUID() : `adm-${Date.now()}`,
    user_id: studentId,
    action_key: actionKey,
    source: 'super_admin_xp_adjust',
    label: `Süper Yönetici ${operation === 'add' ? 'XP Ekleme' : 'XP Düşme'}: ${trimmedReason}`,
    amount: delta,
    created_at: nowIso,
    actor_id: actorId,
    actor_name: actorName || actorEmail,
    actor_role: 'admin',
    event_key: operation === 'add' ? 'super_admin_xp_add' : 'super_admin_xp_remove',
    reason: trimmedReason,
    related_entity_type: 'super_admin_xp',
    related_entity_id: actionKey,
  };

  const txRes = await persistXpTransaction(studentId, txPayload);

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: operation === 'add' ? 'super_admin_xp_added' : 'super_admin_xp_removed',
    targetUserId: studentId,
    targetEntity: 'profiles',
    targetId: studentId,
    reason: trimmedReason,
    metadata: {
      operation,
      amount,
      delta,
      preSpendableXp: currentXp,
      postSpendableXp: postXp,
      earnedXpTotalUnchanged: earnedXpTotal,
      actionKey,
      ledgerSaved: txRes.ok,
      ledgerError: txRes.ok ? null : txRes.error || 'xp_transactions RLS engeli',
    },
  });

  return {
    ok: true,
    preXp: currentXp,
    postXp,
    earnedXpTotal,
    ledgerSaved: txRes.ok,
    ledgerWarning: txRes.ok
      ? undefined
      : txRes.error || 'xp_transactions tablosuna yazım RLS politikası nedeniyle kaydedilemedi; işlem subscription_audit_logs üzerinde mühürlendi.',
  };
}

function toCompactSnapshot(cfg: GameWorldConfig): GameWorldConfigSnapshot {
  const { previousSnapshot: _ignored, ...rest } = normalizeGameWorldConfig(cfg);
  return rest;
}

export async function saveGameWorldConfigByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  nextConfig: GameWorldConfig;
  previousConfig?: GameWorldConfig;
  reason?: string;
  changedSectionLabels?: string[];
  affectedStudentsCount?: number;
  affectedCoachesCount?: number;
}): Promise<{ ok: boolean; savedConfig?: GameWorldConfig; error?: string }> {
  const {
    actorId,
    actorEmail,
    actorName,
    nextConfig,
    previousConfig,
    reason,
    changedSectionLabels = [],
    affectedStudentsCount = 0,
    affectedCoachesCount = 0,
  } = params;

  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;

  const normalizedNext = normalizeGameWorldConfig(nextConfig);
  const prevSnap = previousConfig ? toCompactSnapshot(previousConfig) : null;
  const nowIso = new Date().toISOString();

  const payload: GameWorldConfig = {
    ...normalizedNext,
    version: Math.max(1, (previousConfig?.version || normalizedNext.version || 0) + 1),
    updatedAt: nowIso,
    updatedBy: actorName || actorEmail,
    previousSnapshot: prevSnap,
  };

  const res = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE,
    payloadJson: JSON.stringify(payload),
  });
  if (!res.ok) return { ok: false, error: res.error };

  await syncXpEconomyTablesFromAdminConfig({
    xpPackages: payload.xpTopUp?.packages,
    characterCatalog: payload.characterCatalog,
  });

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'game_world_config_published',
    targetEntity: 'system_announcements',
    targetId: GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE,
    reason: reason?.trim() || 'Oyun Dünyası merkezi yapılandırması yayınlandı',
    metadata: {
      version: payload.version,
      changedSectionLabels,
      affectedStudentsCount,
      affectedCoachesCount,
      regionsActive: payload.regions.filter((r) => r.active).length,
      globalQuestsActive: payload.globalQuests.filter((q) => q.active).length,
      badgesActive: payload.badges.filter((b) => b.active).length,
    },
  });

  return { ok: true, savedConfig: payload };
}

export async function rollbackGameWorldConfigByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  currentConfig: GameWorldConfig;
  reason?: string;
}): Promise<{ ok: boolean; restoredConfig?: GameWorldConfig; error?: string }> {
  const { actorId, actorEmail, actorName, currentConfig, reason } = params;
  if (!currentConfig.previousSnapshot) {
    return { ok: false, error: 'Geri dönülecek önceki bir yayın sürümü bulunamadı.' };
  }

  const currentCompact = toCompactSnapshot(currentConfig);
  const restored = normalizeGameWorldConfig(currentConfig.previousSnapshot);
  const nowIso = new Date().toISOString();

  const payload: GameWorldConfig = {
    ...restored,
    version: Math.max(1, (currentConfig.version || 1) + 1),
    updatedAt: nowIso,
    updatedBy: actorName || actorEmail,
    previousSnapshot: currentCompact,
  };

  const res = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE,
    payloadJson: JSON.stringify(payload),
  });
  if (!res.ok) return { ok: false, error: res.error };

  await syncXpEconomyTablesFromAdminConfig({
    xpPackages: payload.xpTopUp?.packages,
    characterCatalog: payload.characterCatalog,
  });

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'game_world_config_rolled_back',
    targetEntity: 'system_announcements',
    targetId: GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE,
    reason: reason?.trim() || `v${currentConfig.version} sürümünden önceki sürüme geri dönüldü`,
    metadata: {
      restoredFromVersion: currentConfig.previousSnapshot.version,
      newVersion: payload.version,
    },
  });

  return { ok: true, restoredConfig: payload };
}

async function loadOverridesFallbackList(): Promise<UserFeatureOverride[]> {
  try {
    const { data } = await supabase
      .from('system_announcements')
      .select('body')
      .eq('title', USER_FEATURE_OVERRIDES_CFG_TITLE)
      .order('created_at', { ascending: false })
      .limit(1);
    const body = data?.[0]?.body;
    if (!body) return [];
    const parsed = JSON.parse(body);
    return Array.isArray(parsed) ? (parsed as UserFeatureOverride[]) : [];
  } catch {
    return [];
  }
}

export async function saveUserFeatureOverrideByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  targetUserId: string;
  featureKey: FeatureKey;
  enabled: boolean;
  limitValue?: number | null;
  expiresAt: string | null;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const {
    actorId,
    actorEmail,
    actorName,
    targetUserId,
    featureKey,
    enabled,
    limitValue = null,
    expiresAt,
    reason,
  } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;
  if (!isUuid(targetUserId)) {
    return { ok: false, error: 'Geçersiz hedef kullanıcı ID.' };
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { ok: false, error: 'Geçici özellik yetkisi için en az 3 karakterlik gerekçe yazınız.' };
  }

  const nowIso = new Date().toISOString();
  const payload = {
    user_id: targetUserId,
    feature_key: featureKey,
    enabled,
    limit_value: typeof limitValue === 'number' ? limitValue : null,
    expires_at: expiresAt,
    reason: cleanReason,
    granted_by: actorId,
    created_at: nowIso,
  };

  try {
    const { error } = await supabase
      .from('user_feature_overrides')
      .upsert(payload, { onConflict: 'user_id,feature_key' });

    if (error) {
      if (isMissingSchemaError(error)) {
        const existing = await loadOverridesFallbackList();
        const nextEntry: UserFeatureOverride = {
          id: `ovr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...payload,
        };
        const nextList = [
          nextEntry,
          ...existing.filter((o) => !(o.user_id === targetUserId && o.feature_key === featureKey)),
        ];
        const cfgRes = await upsertSystemConfigRecord({
          actorId,
          actorName,
          configTitle: USER_FEATURE_OVERRIDES_CFG_TITLE,
          payloadJson: JSON.stringify(nextList),
        });
        if (!cfgRes.ok) return { ok: false, error: cfgRes.error };
      } else {
        return { ok: false, error: error.message };
      }
    }

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'user_feature_override_saved',
      targetUserId,
      targetEntity: 'user_feature_overrides',
      targetId: `${targetUserId}:${featureKey}`,
      reason: cleanReason,
      metadata: payload,
    });

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Geçici özellik yetkisi kaydedilemedi.',
    };
  }
}

export async function revokeUserFeatureOverrideByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  targetUserId: string;
  featureKey: FeatureKey;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { actorId, actorEmail, actorName, targetUserId, featureKey, reason } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;

  try {
    const { error } = await supabase
      .from('user_feature_overrides')
      .delete()
      .eq('user_id', targetUserId)
      .eq('feature_key', featureKey);

    if (error) {
      if (isMissingSchemaError(error)) {
        const existing = await loadOverridesFallbackList();
        const nextList = existing.filter(
          (o) => !(o.user_id === targetUserId && o.feature_key === featureKey)
        );
        const cfgRes = await upsertSystemConfigRecord({
          actorId,
          actorName,
          configTitle: USER_FEATURE_OVERRIDES_CFG_TITLE,
          payloadJson: JSON.stringify(nextList),
        });
        if (!cfgRes.ok) return { ok: false, error: cfgRes.error };
      } else {
        return { ok: false, error: error.message };
      }
    }

    await recordAdminAuditLog({
      actorId,
      actorEmail,
      action: 'user_feature_override_revoked',
      targetUserId,
      targetEntity: 'user_feature_overrides',
      targetId: `${targetUserId}:${featureKey}`,
      reason: reason?.trim() || 'Süper Yönetici tarafından geçici yetki kaldırıldı',
      metadata: { feature_key: featureKey },
    });

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Geçici özellik yetkisi kaldırılamadı.',
    };
  }
}

// ============================================================================
// MAHAFAZA MASTER PRO MAX 2027 — DYNAMIC COMMERCIAL & TUTORING SERVICE
// ============================================================================

export async function saveCommercialCatalogByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  catalog: CommercialServiceCatalog;
  reason?: string;
}): Promise<{ ok: boolean; savedCatalog?: CommercialServiceCatalog; error?: string }> {
  const { actorId, actorEmail, actorName, catalog, reason } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;

  const normalized = normalizeCommercialServiceCatalog({
    ...catalog,
    version: Math.max(1, (catalog.version || 1) + 1),
    updatedAt: new Date().toISOString(),
    updatedBy: actorName || actorEmail,
  });

  // Also try syncing server endpoint first so server cache/validation stays coherent
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      const apiResp = await fetch('/api/commercial/catalog', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ catalog: normalized }),
      });
      if (apiResp.ok) {
        const json = (await apiResp.json()) as { ok?: boolean; catalog?: CommercialServiceCatalog };
        if (json.ok && json.catalog) {
          await recordAdminAuditLog({
            actorId,
            actorEmail,
            action: 'commercial_catalog_updated',
            targetEntity: 'commercial_service_catalog',
            targetId: COMMERCIAL_CATALOG_CFG_TITLE,
            reason: reason?.trim() || 'Paket ve hizmet fiyat kataloğu güncellendi',
            metadata: { version: json.catalog.version },
          });
          return { ok: true, savedCatalog: json.catalog };
        }
      }
    }
  } catch {
    // fallback direct Supabase config upsert below
  }

  const res = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: COMMERCIAL_CATALOG_CFG_TITLE,
    payloadJson: JSON.stringify(normalized),
  });
  if (!res.ok) return { ok: false, error: res.error };

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'commercial_catalog_updated',
    targetEntity: 'system_announcements',
    targetId: COMMERCIAL_CATALOG_CFG_TITLE,
    reason: reason?.trim() || 'Paket ve hizmet fiyat kataloğu güncellendi',
    metadata: { version: normalized.version },
  });

  return { ok: true, savedCatalog: normalized };
}

export async function createModularHavaleOrder(params: {
  userId: string;
  userEmail: string;
  userName: string;
  basePlanId: CommercialBasePlanId;
  addonIds: CommercialAddonId[];
  billingTerm: CommercialBillingTerm;
  examType?: ExamType;
  userNote?: string;
  catalog?: CommercialServiceCatalog;
  couponCode?: string;
}): Promise<{
  ok: boolean;
  quote?: CommercialQuoteResult;
  request?: PaymentRequest;
  error?: string;
}> {
  const {
    userId,
    userEmail,
    userName,
    basePlanId,
    addonIds,
    billingTerm,
    examType = 'YKS',
    userNote = '',
    catalog,
    couponCode,
  } = params;

  if (!isUuid(userId)) {
    return {
      ok: false,
      error: 'Demo oturumlarında gerçek Havale/EFT siparişi oluşturulamaz.',
    };
  }

  // Prefer server-side authoritative quote & checkout (with server-validated coupon redemption)
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      const apiResp = await fetch('/api/commercial/checkout-havale', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          basePlanId,
          addonIds,
          billingTerm,
          examType,
          userName,
          userNote,
          couponCode: couponCode?.trim() || undefined,
        }),
      });
      const json = (await apiResp.json().catch(() => null)) as {
        ok?: boolean;
        quote?: CommercialQuoteResult;
        request?: PaymentRequest;
        error?: string;
      } | null;
      if (apiResp.ok && json?.ok && json.request) {
        return { ok: true, quote: json.quote, request: json.request };
      }
      if (apiResp.status === 400 && couponCode && json?.error) {
        return { ok: false, error: json.error };
      }
    }
  } catch {
    // Fallback to deterministic quote + direct Supabase insert if API route unreachable
  }

  const quote = calculateCommercialQuote({
    catalog: catalog || DEFAULT_COMMERCIAL_SERVICE_CATALOG,
    basePlanId,
    addonIds,
    billingTerm,
    examType,
  });

  if (quote.finalTotalTry <= 0) {
    return { ok: false, error: 'Seçilen paket için geçerli bir tutar hesaplanamadı.' };
  }

  const referenceCode = generatePaymentReferenceCode();
  const dbBillingPeriod = mapCommercialTermToDbBillingPeriod(quote.billingTerm, quote.monthsCount);

  try {
    const { data, error } = await supabase
      .from('payment_requests')
      .insert({
        user_id: userId,
        user_email: userEmail,
        user_name: userName,
        role_target: 'student',
        plan_key: quote.mappedPlanKey,
        plan_name_snapshot: `${quote.summaryLabel} (${quote.billingTermLabel})`,
        billing_period: dbBillingPeriod,
        duration_months: quote.monthsCount,
        amount: quote.finalTotalTry,
        currency: 'TRY',
        reference_code: referenceCode,
        status: 'awaiting_payment',
        user_note: embedOrderSnapshotInUserNote(userNote, quote.pricingSnapshotJson),
      })
      .select('*')
      .single();

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true, quote, request: data as PaymentRequest };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Havale/EFT siparişi oluşturulamadı.',
    };
  }
}

interface TutoringLedgerPayload {
  wallets: TutoringCreditWallet[];
  logs: TutoringSessionLog[];
  grantedRequestIds: string[];
}

async function loadTutoringLedgerFallback(): Promise<TutoringLedgerPayload> {
  try {
    const { data } = await supabase
      .from('system_announcements')
      .select('body')
      .eq('title', TUTORING_LEDGER_CFG_TITLE)
      .order('created_at', { ascending: false })
      .limit(1);
    const body = data?.[0]?.body;
    if (!body) return { wallets: [], logs: [], grantedRequestIds: [] };
    const parsed = JSON.parse(body) as Partial<TutoringLedgerPayload>;
    return {
      wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      grantedRequestIds: Array.isArray(parsed.grantedRequestIds) ? parsed.grantedRequestIds : [],
    };
  } catch {
    return { wallets: [], logs: [], grantedRequestIds: [] };
  }
}

export async function grantTutoringCreditsOnApproval(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  request: PaymentRequest;
}): Promise<{ ok: boolean; creditsAdded: number; error?: string }> {
  const { actorId, actorEmail, actorName, request } = params;
  const snapshot = parseCommercialOrderSnapshot(request);
  const creditsToGrant = Number(snapshot?.totalTutoringCredits || 0);
  if (!Number.isFinite(creditsToGrant) || creditsToGrant <= 0) {
    return { ok: true, creditsAdded: 0 };
  }

  const nowIso = new Date().toISOString();
  const monthlyAllowance = Number(snapshot?.tutoringLessonsPerMonth || 0);
  const lessonMinutes = Number(snapshot?.lessonDurationMinutes || 50);
  const bundleLabel = request.plan_name_snapshot || snapshot?.basePlanName || 'Özel Ders Paketi';

  // Try dedicated tutoring_wallets table first
  try {
    const { data: existingWallet, error: selErr } = await supabase
      .from('tutoring_wallets')
      .select('*')
      .eq('student_id', request.user_id)
      .maybeSingle();

    if (!selErr) {
      const prevTotal = Number((existingWallet as TutoringCreditWallet | null)?.total_credits || 0);
      const prevUsed = Number((existingWallet as TutoringCreditWallet | null)?.used_credits || 0);
      const prevRem = Number((existingWallet as TutoringCreditWallet | null)?.remaining_credits || 0);

      const { error: upsertErr } = await supabase.from('tutoring_wallets').upsert(
        {
          student_id: request.user_id,
          student_name: request.user_name,
          total_credits: prevTotal + creditsToGrant,
          used_credits: prevUsed,
          remaining_credits: prevRem + creditsToGrant,
          monthly_allowance: monthlyAllowance || (existingWallet as TutoringCreditWallet | null)?.monthly_allowance || 4,
          lesson_duration_minutes: lessonMinutes,
          active_bundle_label: bundleLabel,
          updated_at: nowIso,
        },
        { onConflict: 'student_id' }
      );
      if (!upsertErr) {
        return { ok: true, creditsAdded: creditsToGrant };
      }
    }
  } catch {
    // Fallback below
  }

  const ledger = await loadTutoringLedgerFallback();
  if (ledger.grantedRequestIds.includes(request.id)) {
    return { ok: true, creditsAdded: 0 };
  }

  const existing = ledger.wallets.find((w) => w.student_id === request.user_id);
  const nextWallet: TutoringCreditWallet = existing
    ? {
        ...existing,
        student_name: request.user_name || existing.student_name,
        total_credits: existing.total_credits + creditsToGrant,
        remaining_credits: existing.remaining_credits + creditsToGrant,
        monthly_allowance: monthlyAllowance || existing.monthly_allowance,
        lesson_duration_minutes: lessonMinutes,
        active_bundle_label: bundleLabel,
        updated_at: nowIso,
      }
    : {
        student_id: request.user_id,
        student_name: request.user_name,
        total_credits: creditsToGrant,
        used_credits: 0,
        remaining_credits: creditsToGrant,
        monthly_allowance: monthlyAllowance,
        lesson_duration_minutes: lessonMinutes,
        active_bundle_label: bundleLabel,
        updated_at: nowIso,
      };

  const nextLedger: TutoringLedgerPayload = {
    wallets: [nextWallet, ...ledger.wallets.filter((w) => w.student_id !== request.user_id)],
    logs: ledger.logs,
    grantedRequestIds: [request.id, ...ledger.grantedRequestIds],
  };

  const cfgRes = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: TUTORING_LEDGER_CFG_TITLE,
    payloadJson: JSON.stringify(nextLedger),
  });
  if (!cfgRes.ok) return { ok: false, creditsAdded: 0, error: cfgRes.error };

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'tutoring_credits_granted_on_approval',
    targetUserId: request.user_id,
    targetEntity: 'tutoring_wallets',
    targetId: request.id,
    reason: `Ödeme onayıyla ${creditsToGrant} adet (${lessonMinutes} dk) özel ders hakkı tanımlandı`,
    metadata: { creditsToGrant, monthlyAllowance, reference_code: request.reference_code },
  });

  return { ok: true, creditsAdded: creditsToGrant };
}

export async function grantTutoringCreditsManualByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  studentId: string;
  studentName: string;
  credits: number;
  monthlyAllowance?: number;
  bundleLabel?: string;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const {
    actorId,
    actorEmail,
    actorName,
    studentId,
    studentName,
    credits,
    monthlyAllowance = 4,
    bundleLabel = 'Yönetici Özel Ders Tanımlaması',
    reason,
  } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;

  const grantCount = Math.round(Number(credits));
  if (!Number.isFinite(grantCount) || grantCount <= 0) {
    return { ok: false, error: 'Tanımlanacak ders kredisi 1 veya daha büyük tam sayı olmalıdır.' };
  }
  if (reason.trim().length < 3) {
    return { ok: false, error: 'Lütfen kredi tanımlama gerekçesini yazınız.' };
  }

  const nowIso = new Date().toISOString();

  try {
    const { data: existingWallet, error: selErr } = await supabase
      .from('tutoring_wallets')
      .select('*')
      .eq('student_id', studentId)
      .maybeSingle();

    if (!selErr) {
      const prevTotal = Number((existingWallet as TutoringCreditWallet | null)?.total_credits || 0);
      const prevUsed = Number((existingWallet as TutoringCreditWallet | null)?.used_credits || 0);
      const prevRem = Number((existingWallet as TutoringCreditWallet | null)?.remaining_credits || 0);
      const { error: upsertErr } = await supabase.from('tutoring_wallets').upsert(
        {
          student_id: studentId,
          student_name: studentName,
          total_credits: prevTotal + grantCount,
          used_credits: prevUsed,
          remaining_credits: prevRem + grantCount,
          monthly_allowance: monthlyAllowance,
          lesson_duration_minutes: 50,
          active_bundle_label: bundleLabel,
          updated_at: nowIso,
        },
        { onConflict: 'student_id' }
      );
      if (!upsertErr) {
        await recordAdminAuditLog({
          actorId,
          actorEmail,
          action: 'tutoring_credits_manual_grant',
          targetUserId: studentId,
          targetEntity: 'tutoring_wallets',
          targetId: studentId,
          reason: reason.trim(),
          metadata: { grantCount, monthlyAllowance },
        });
        return { ok: true };
      }
    }
  } catch {
    // fallback below
  }

  const ledger = await loadTutoringLedgerFallback();
  const existing = ledger.wallets.find((w) => w.student_id === studentId);
  const nextWallet: TutoringCreditWallet = existing
    ? {
        ...existing,
        student_name: studentName || existing.student_name,
        total_credits: existing.total_credits + grantCount,
        remaining_credits: existing.remaining_credits + grantCount,
        monthly_allowance: monthlyAllowance || existing.monthly_allowance,
        active_bundle_label: bundleLabel || existing.active_bundle_label,
        updated_at: nowIso,
      }
    : {
        student_id: studentId,
        student_name: studentName,
        total_credits: grantCount,
        used_credits: 0,
        remaining_credits: grantCount,
        monthly_allowance: monthlyAllowance,
        lesson_duration_minutes: 50,
        active_bundle_label: bundleLabel,
        updated_at: nowIso,
      };

  const cfgRes = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: TUTORING_LEDGER_CFG_TITLE,
    payloadJson: JSON.stringify({
      ...ledger,
      wallets: [nextWallet, ...ledger.wallets.filter((w) => w.student_id !== studentId)],
    }),
  });
  if (!cfgRes.ok) return { ok: false, error: cfgRes.error };

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'tutoring_credits_manual_grant',
    targetUserId: studentId,
    targetEntity: 'tutoring_wallets',
    targetId: studentId,
    reason: reason.trim(),
    metadata: { grantCount, monthlyAllowance },
  });
  return { ok: true };
}

export async function deductTutoringCreditSession(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  studentId: string;
  studentName: string;
  coachId?: string | null;
  coachName: string;
  subject: string;
  topic?: string;
  sessionDate?: string;
  durationMinutes?: number;
  creditsToDeduct?: number;
  notes?: string;
}): Promise<{ ok: boolean; updatedWallet?: TutoringCreditWallet; sessionLog?: TutoringSessionLog; error?: string }> {
  const {
    actorId,
    actorEmail,
    actorName,
    studentId,
    studentName,
    coachId = null,
    coachName,
    subject,
    topic = '',
    sessionDate = new Date().toISOString().slice(0, 10),
    durationMinutes = 50,
    creditsToDeduct = 1,
    notes = '',
  } = params;

  // Try atomic SQL RPC first if deployed
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('deduct_tutoring_credit_atomic', {
      p_student_id: studentId,
      p_coach_id: coachId,
      p_coach_name: coachName,
      p_subject: subject.trim(),
      p_topic: topic.trim(),
      p_session_date: sessionDate,
      p_duration_minutes: durationMinutes,
      p_credits_to_deduct: creditsToDeduct,
      p_notes: notes.trim(),
    });
    if (!rpcErr && rpcData) {
      return { ok: true };
    }
    if (rpcErr && !isMissingSchemaError(rpcErr) && !rpcErr.message.includes('deduct_tutoring_credit_atomic')) {
      return { ok: false, error: rpcErr.message };
    }
  } catch {
    // Fallback ledger below
  }

  const ledger = await loadTutoringLedgerFallback();
  const existingWallet = ledger.wallets.find((w) => w.student_id === studentId);
  if (!existingWallet) {
    return {
      ok: false,
      error: 'Öğrencinin aktif özel ders kredisi cüzdanı bulunamadı.',
    };
  }

  const res = applyTutoringCreditDeduction({
    wallet: existingWallet,
    coachId,
    coachName,
    subject,
    topic,
    sessionDate,
    durationMinutes,
    creditsToDeduct,
    notes,
    recordedBy: actorEmail || actorName,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  const nextLedger: TutoringLedgerPayload = {
    wallets: [
      res.updatedWallet,
      ...ledger.wallets.filter((w) => w.student_id !== studentId),
    ],
    logs: [res.sessionLog, ...ledger.logs].slice(0, 500),
    grantedRequestIds: ledger.grantedRequestIds,
  };

  const cfgRes = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: TUTORING_LEDGER_CFG_TITLE,
    payloadJson: JSON.stringify(nextLedger),
  });
  if (!cfgRes.ok) return { ok: false, error: cfgRes.error };

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'tutoring_credit_session_logged',
    targetUserId: studentId,
    targetEntity: 'tutoring_session_logs',
    targetId: res.sessionLog.id,
    reason: `${studentName} için 1×${durationMinutes} dk ${subject} dersi işlendi (-${creditsToDeduct} kredi)`,
    metadata: {
      subject,
      sessionDate,
      remaining_credits: res.updatedWallet.remaining_credits,
    },
  });

  return {
    ok: true,
    updatedWallet: res.updatedWallet,
    sessionLog: res.sessionLog,
  };
}

// ============================================================================
// PUBLIC PLAN SYNC + COACHING BOX & CARGO TRACKING
// ============================================================================

export function cacheSyncedPlansLocally(plans: SubscriptionPlan[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_SYNCED_PLANS_CACHE_KEY, JSON.stringify(plans));
  } catch {
    // ignore storage errors
  }
}

export function readCachedSyncedPlansLocally(): SubscriptionPlan[] | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_SYNCED_PLANS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as SubscriptionPlan[]) : null;
  } catch {
    return null;
  }
}

export async function loadPublicSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const localCached = readCachedSyncedPlansLocally();
  let serverPlans: SubscriptionPlan[] | null = null;
  try {
    const resp = await fetch('/api/public/plans');
    if (resp.ok) {
      const json = (await resp.json()) as { ok?: boolean; plans?: SubscriptionPlan[] };
      if (json.ok && Array.isArray(json.plans) && json.plans.length > 0) {
        serverPlans = json.plans;
      }
    }
  } catch {
    // ignore network fallback
  }

  let dbPlans: SubscriptionPlan[] | null = null;
  let cfgPlans: SubscriptionPlan[] | null = null;
  try {
    const [plansRes, cfgRes] = await Promise.all([
      supabase.from('subscription_plans').select('*').order('sort_order', { ascending: true }),
      supabase
        .from('system_announcements')
        .select('body')
        .eq('title', PLANS_CATALOG_CFG_TITLE)
        .order('created_at', { ascending: false })
        .limit(1),
    ]);
    if (!plansRes.error && Array.isArray(plansRes.data) && plansRes.data.length > 0) {
      dbPlans = plansRes.data as SubscriptionPlan[];
    }
    if (!cfgRes.error && cfgRes.data?.[0]?.body) {
      const parsed = JSON.parse(cfgRes.data[0].body);
      if (Array.isArray(parsed)) cfgPlans = parsed as SubscriptionPlan[];
    }
  } catch {
    // ignore unauthenticated RLS fallback
  }

  const overrides = cfgPlans || serverPlans || localCached;
  const merged = mergeWithCanonicalPlans(dbPlans, overrides);
  cacheSyncedPlansLocally(merged);
  return merged;
}

export const COACHING_BOX_NOTE_MARKER = '[MHF_BOX]:';

export function embedCoachingBoxMetaInNote(
  cleanNote: string,
  meta: { boxField: CoachingBoxField; shippingAddress?: string }
): string {
  const payload = JSON.stringify({
    field: meta.boxField,
    address: (meta.shippingAddress || '').trim(),
  });
  const base = cleanNote.trim();
  return base
    ? `${base}\n${COACHING_BOX_NOTE_MARKER}${payload}`
    : `${COACHING_BOX_NOTE_MARKER}${payload}`;
}

export function parseCoachingBoxMetaFromNote(
  note?: string | null
): { boxField: CoachingBoxField; shippingAddress: string } | null {
  if (!note) return null;
  const idx = note.indexOf(COACHING_BOX_NOTE_MARKER);
  if (idx === -1) return null;
  const line = note.slice(idx + COACHING_BOX_NOTE_MARKER.length).split('\n')[0]?.trim();
  if (!line) return null;
  try {
    const parsed = JSON.parse(line) as { field?: string; address?: string };
    const field = (['SAY', 'EA', 'SOZ', 'KPSS'].includes(String(parsed.field))
      ? parsed.field
      : 'SAY') as CoachingBoxField;
    return {
      boxField: field,
      shippingAddress: typeof parsed.address === 'string' ? parsed.address.trim() : '',
    };
  } catch {
    return null;
  }
}

async function loadCoachingBoxOrdersRaw(): Promise<CoachingBoxOrderRecord[]> {
  try {
    const { data } = await supabase
      .from('system_announcements')
      .select('body')
      .eq('title', COACHING_BOX_SHIPMENTS_CFG_TITLE)
      .order('created_at', { ascending: false })
      .limit(1);
    const body = data?.[0]?.body;
    if (!body) return [];
    const parsed = JSON.parse(body);
    return Array.isArray(parsed) ? (parsed as CoachingBoxOrderRecord[]) : [];
  } catch {
    return [];
  }
}

export async function upsertCoachingBoxOrderByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  record: Omit<CoachingBoxOrderRecord, 'id' | 'updated_at' | 'updated_by'> & { id?: string };
  reason?: string;
}): Promise<{ ok: boolean; saved?: CoachingBoxOrderRecord[]; error?: string }> {
  const { actorId, actorEmail, actorName, record, reason } = params;
  const authCheck = await assertVerifiedSuperAdminSession(actorEmail);
  if (!authCheck.ok) return authCheck;

  const existing = await loadCoachingBoxOrdersRaw();
  const nowIso = new Date().toISOString();
  const currentMonth = record.shipment_month || nowIso.slice(0, 7);
  const matchIdx = existing.findIndex(
    (item) =>
      (record.id && item.id === record.id) ||
      (item.student_id === record.student_id && item.shipment_month === currentMonth)
  );

  const nextEntry: CoachingBoxOrderRecord = {
    id: record.id || (matchIdx >= 0 ? existing[matchIdx].id : `box-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    student_id: record.student_id,
    student_name: record.student_name,
    student_email: record.student_email,
    plan_key: record.plan_key || 'coaching_box',
    box_field: record.box_field,
    shipping_address: record.shipping_address.trim(),
    shipment_status: record.shipment_status,
    tracking_note: (record.tracking_note || '').trim(),
    shipment_month: currentMonth,
    updated_at: nowIso,
    updated_by: actorEmail,
  };

  const nextList =
    matchIdx >= 0
      ? existing.map((item, idx) => (idx === matchIdx ? nextEntry : item))
      : [nextEntry, ...existing];

  const res = await upsertSystemConfigRecord({
    actorId,
    actorName,
    configTitle: COACHING_BOX_SHIPMENTS_CFG_TITLE,
    payloadJson: JSON.stringify(nextList),
  });
  if (!res.ok) return { ok: false, error: res.error };

  await recordAdminAuditLog({
    actorId,
    actorEmail,
    action: 'coaching_box_shipment_updated',
    targetUserId: isUuid(record.student_id) ? record.student_id : null,
    targetEntity: 'coaching_box_shipments',
    targetId: nextEntry.id,
    reason:
      reason?.trim() ||
      `${record.student_name} (${record.box_field}) kutu kargo durumu "${record.shipment_status}" olarak güncellendi`,
    metadata: {
      box_field: record.box_field,
      shipment_status: record.shipment_status,
      shipment_month: currentMonth,
    },
  });

  return { ok: true, saved: nextList };
}

export async function updateCoachingBoxShipmentStatusByAdmin(params: {
  actorId: string;
  actorEmail: string;
  actorName: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  boxField: CoachingBoxField;
  shippingAddress: string;
  shipmentStatus: CoachingBoxShipmentStatus;
  shipmentMonth?: string;
  trackingNote?: string;
}): Promise<{ ok: boolean; saved?: CoachingBoxOrderRecord[]; error?: string }> {
  return upsertCoachingBoxOrderByAdmin({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    actorName: params.actorName,
    record: {
      student_id: params.studentId,
      student_name: params.studentName,
      student_email: params.studentEmail,
      plan_key: 'coaching_box',
      box_field: params.boxField,
      shipping_address: params.shippingAddress,
      shipment_status: params.shipmentStatus,
      shipment_month: params.shipmentMonth || new Date().toISOString().slice(0, 7),
      tracking_note: params.trackingNote || '',
    },
  });
}






