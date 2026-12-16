import React, { useState, useMemo, useEffect } from 'react';
import {
  Crown,
  Users,
  Layers,
  Landmark,
  Receipt,
  Megaphone,
  Bell,
  ShieldCheck,
  Search,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ExternalLink,
  Ban,
  Unlock,
  Copy,
  Check,
  Sparkles,
  FileClock,
  AlertTriangle,
  Trophy,
  Award,
  Eye,
  X,
  Package,
  Truck,
  MapPin,
  Plus,
  Swords,
  Gift,
  Scale,
  ClipboardCheck,
} from 'lucide-react';
import {
  AdminManagedProfile,
  AdminNotification,
  BillingPeriod,
  BillingTermMonths,
  CoachingBoxField,
  CoachingBoxOrderRecord,
  CoachingBoxShipmentStatus,
  CommercialServiceCatalog,
  FeatureKey,
  GameWorldConfig,
  LeagueSeasonConfig,
  PaymentRequest,
  PaymentRequestStatus,
  PaymentSettings,
  PlanCategory,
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
  XpTopUpOrder,
  XpTransaction,
} from '../../types';
import { AdminLeaguesSeasonsModule } from './AdminLeaguesSeasonsModule';
import { AdminXpEconomyAuditModule } from './AdminXpEconomyAuditModule';
import { AdminGameWorldControlCenter } from './AdminGameWorldControlCenter';
import { AdminEquipmentManagerTab } from './AdminEquipmentManagerTab';
import { AdminWelcomeWheelTab } from './AdminWelcomeWheelTab';
import { AdminKuzgunArenaTab } from './AdminKuzgunArenaTab';
import { AdminYokAtlasAndLegalTab } from './AdminYokAtlasAndLegalTab';
import { AdminDenemeSinaviTab } from './AdminDenemeSinaviTab';
import { mergeCharacterCatalog } from '../../config/fantasyAcademyCatalog';
import { normalizeGameWorldConfig } from '../../config/leagueAndXpConfig';
import { supabase } from '../../lib/supabase';
import {
  DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  normalizeCommercialServiceCatalog,
  parseCommercialOrderSnapshot,
  stripOrderSnapshotFromUserNote,
} from '../../config/commercialCatalog';
import {
  addCalendarMonths,
  BILLING_TERM_META,
  BILLING_TERM_OPTIONS,
  calculateDynamicPeriodPricing,
  COACHING_BOX_FIELD_OPTIONS,
  COACHING_BOX_STATUS_META,
  DEFAULT_ENTITLEMENTS,
  estimateSubscriptionMonthlyRevenueTry,
  FEATURE_METADATA,
  formatBillingPeriodLabel,
  formatPlanPrice,
  getPlanCategory,
  getPlanPriceForTerm,
  getPlanTermPricingBreakdown,
  getTermMonthsFromBillingPeriod,
  mergeWithCanonicalPlans,
  reconcilePlanWithCanonicalPricing,
} from '../../services/featureGate';
import {
  approvePaymentRequestAtomic,
  assignUserSubscriptionByAdmin,
  deductTutoringCreditSession,
  getPaymentReceiptSignedUrl,
  grantTutoringCreditsManualByAdmin,
  grantTutoringCreditsOnApproval,
  markAdminNotificationRead,
  parseCoachingBoxMetaFromNote,
  rejectOrRefundPaymentRequest,
  revokeUserFeatureOverrideByAdmin,
  saveCommercialCatalogByAdmin,
  saveGameWorldConfigByAdmin,
  savePaymentSettingsByAdmin,
  savePlanCatalogByAdmin,
  savePlanEntitlementByAdmin,
  saveUserFeatureOverrideByAdmin,
  sendSystemAnnouncementByAdmin,
  updateCoachingBoxShipmentStatusByAdmin,
  updateUserControlByAdmin,
  upsertCoachingBoxOrderByAdmin,
} from '../../services/commercialService';
import {
  approveXpTopUpOrderManual,
  getXpTopUpReceiptSignedUrl,
  markXpTopUpUnderReview,
  rejectXpTopUpOrder,
  validateBankSettingsForPayment,
  XP_TOPUP_STATUS_META,
} from '../../services/xpTopUpService';

class AdminModuleErrorBoundary extends React.Component<
  { moduleLabel: string; onRetry?: () => void; children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { moduleLabel: string; onRetry?: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'Beklenmeyen modül hatası.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white rounded-3xl border border-[#FECACA] p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-[#DC2626] mx-auto" />
          <h3 className="text-base font-bold text-[#111827]">
            {this.props.moduleLabel} modülü yüklenirken hata oluştu
          </h3>
          <p className="text-xs text-[#6B7280]">{this.state.errorMessage}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorMessage: '' });
              this.props.onRetry?.();
            }}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold transition"
          >
            Yeniden Dene
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export type AdminModuleTab =
  | 'overview'
  | 'game-world'
  | 'kuzgun-arena'
  | 'equipment'
  | 'welcome-wheel'
  | 'users'
  | 'leagues'
  | 'xp-economy'
  | 'plans'
  | 'coaching-box'
  | 'deneme-sinavi'
  | 'yokatlas-legal'
  | 'bank'
  | 'payments'
  | 'announcements'
  | 'audit';

export const SUPER_ADMIN_MODULES: Array<{ id: AdminModuleTab; label: string }> = [
  { id: 'overview', label: 'Genel Ticari Bakış' },
  { id: 'game-world', label: 'Oyun Dünyası Kontrol Merkezi' },
  { id: 'kuzgun-arena', label: 'Kuzgun Arenası Yönetimi' },
  { id: 'equipment', label: 'Kılıç & Kalkan Yönetimi' },
  { id: 'welcome-wheel', label: 'Hoş Geldin Çarkı & Kampanya' },
  { id: 'users', label: 'Kullanıcı Yönetimi' },
  { id: 'leagues', label: 'Lig ve Sezon Yönetimi' },
  { id: 'xp-economy', label: 'XP Ekonomi ve Kural Yönetimi' },
  { id: 'plans', label: 'Paket & Hizmet Yönetimi' },
  { id: 'coaching-box', label: 'Koçluk Kutusu & Kargo Takibi' },
  { id: 'deneme-sinavi', label: 'Deneme Sınavı & Optik (OMR)' },
  { id: 'yokatlas-legal', label: 'YÖK Atlas & Yasal / Shopier' },
  { id: 'bank', label: 'Banka & IBAN Ayarları' },
  { id: 'payments', label: 'Ödeme Talepleri & Dekontlar' },
  { id: 'announcements', label: 'Toplu Duyuru Merkezi' },
  { id: 'audit', label: 'Bildirimler & Audit Logs' },
];

interface SuperAdminCenterViewProps {
  actorId: string;
  actorEmail: string;
  actorName: string;
  plans: SubscriptionPlan[];
  entitlements?: SubscriptionEntitlement[];
  paymentSettings: PaymentSettings;
  allProfiles: AdminManagedProfile[];
  allSubscriptions: UserSubscription[];
  allPaymentRequests: PaymentRequest[];
  adminNotifications: AdminNotification[];
  announcements: SystemAnnouncement[];
  auditLogs: SubscriptionAuditLog[];
  leagueSeasonConfig?: LeagueSeasonConfig;
  xpEconomyConfig?: XpEconomyConfig;
  gameWorldConfig?: GameWorldConfig;
  commercialCatalog?: CommercialServiceCatalog;
  tutoringWallets?: TutoringCreditWallet[];
  tutoringLogs?: TutoringSessionLog[];
  coachingBoxOrders?: CoachingBoxOrderRecord[];
  adminXpTransactions?: XpTransaction[];
  adminXpTransactionsError?: string | null;
  allXpTopUpOrders?: XpTopUpOrder[];
  xpTopUpSchemaReady?: boolean;
  allFeatureOverrides?: UserFeatureOverride[];
  onMarkXpTopUpUnderReview?: (orderId: string, note?: string) => Promise<{ ok: boolean; error?: string }>;
  onApproveXpTopUpOrder?: (
    orderId: string,
    bankConfirmed: boolean,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRejectXpTopUpOrder?: (orderId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  activeModule?: AdminModuleTab;
  onChangeModule?: (module: AdminModuleTab) => void;
  onRefreshCommercial: () => Promise<void>;
}

export function SuperAdminCenterView({
  actorId,
  actorEmail,
  actorName,
  plans,
  entitlements = DEFAULT_ENTITLEMENTS,
  paymentSettings,
  allProfiles,
  allSubscriptions,
  allPaymentRequests,
  adminNotifications,
  announcements,
  auditLogs,
  leagueSeasonConfig,
  xpEconomyConfig,
  gameWorldConfig,
  commercialCatalog = DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  tutoringWallets = [],
  tutoringLogs = [],
  coachingBoxOrders = [],
  adminXpTransactions = [],
  adminXpTransactionsError = null,
  allXpTopUpOrders = [],
  xpTopUpSchemaReady = true,
  allFeatureOverrides = [],
  onMarkXpTopUpUnderReview,
  onApproveXpTopUpOrder,
  onRejectXpTopUpOrder,
  activeModule: controlledModule,
  onChangeModule,
  onRefreshCommercial,
}: SuperAdminCenterViewProps) {
  const [internalModule, setInternalModule] = useState<AdminModuleTab>('overview');
  const activeModule = controlledModule ?? internalModule;
  const setActiveModule = (module: AdminModuleTab) => {
    setInternalModule(module);
    onChangeModule?.(module);
  };
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Module 2: User management state
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [selectedUser, setSelectedUser] = useState<AdminManagedProfile | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('student');
  const [editCoachId, setEditCoachId] = useState<string>('');
  const [editXpDelta, setEditXpDelta] = useState<string>('0');
  const [editGoldDelta, setEditGoldDelta] = useState<string>('0');
  const [editLeague, setEditLeague] = useState<string>('');
  const [userActionReason, setUserActionReason] = useState<string>('');
  const [assignPlanKey, setAssignPlanKey] = useState<PlanKey>('coaching_box');
  const [assignBillingPeriod, setAssignBillingPeriod] = useState<BillingPeriod>('3m');
  const [assignReason, setAssignReason] = useState<string>('');
  const [assignBoxField, setAssignBoxField] = useState<CoachingBoxField>('SAY');
  const [assignBoxAddress, setAssignBoxAddress] = useState<string>('');
  const [overrideFeatureKey, setOverrideFeatureKey] = useState<FeatureKey>('student.ai_companion_chat');
  const [overrideEnabled, setOverrideEnabled] = useState<boolean>(true);
  const [overrideDurationDays, setOverrideDurationDays] = useState<'7' | '30' | '90' | 'forever'>('30');
  const [overrideLimitValue, setOverrideLimitValue] = useState<string>('');
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Module 3B: Koçluk Kutusu & Kargo Takibi state
  const [boxStatusFilter, setBoxStatusFilter] = useState<'all' | CoachingBoxShipmentStatus>('all');
  const [boxFieldFilter, setBoxFieldFilter] = useState<'all' | CoachingBoxField>('all');
  const [boxSearch, setBoxSearch] = useState('');
  const [newBoxStudentId, setNewBoxStudentId] = useState('');
  const [newBoxField, setNewBoxField] = useState<CoachingBoxField>('SAY');
  const [newBoxAddress, setNewBoxAddress] = useState('');
  const [newBoxMonth, setNewBoxMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [newBoxTracking, setNewBoxTracking] = useState('');
  const [boxAddressDrafts, setBoxAddressDrafts] = useState<Record<string, string>>({});
  const [boxTrackingDrafts, setBoxTrackingDrafts] = useState<Record<string, string>>({});

  // Module 3: Plan catalog editor, dynamic modular commercial catalog & tutoring credits
  const [planDrafts, setPlanDrafts] = useState<Record<string, SubscriptionPlan>>({});
  const [catalogDraft, setCatalogDraft] = useState<CommercialServiceCatalog>(() =>
    normalizeCommercialServiceCatalog(commercialCatalog)
  );
  const [catalogDirty, setCatalogDirty] = useState(false);
  const [catalogSaveReason, setCatalogSaveReason] = useState('');
  const [tutorStudentId, setTutorStudentId] = useState('');
  const [tutorActionMode, setTutorActionMode] = useState<'deduct' | 'grant'>('deduct');
  const [tutorCreditsAmount, setTutorCreditsAmount] = useState('1');
  const [tutorSubject, setTutorSubject] = useState('Matematik');
  const [tutorTopic, setTutorTopic] = useState('');
  const [tutorCoachName, setTutorCoachName] = useState('');
  const [tutorSessionDate, setTutorSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tutorNotes, setTutorNotes] = useState('');

  useEffect(() => {
    if (!catalogDirty) {
      setCatalogDraft(normalizeCommercialServiceCatalog(commercialCatalog));
    }
  }, [commercialCatalog, catalogDirty]);

  // Module 4: Bank settings
  const [bankDraft, setBankDraft] = useState<PaymentSettings>(paymentSettings);
  const [bankDirty, setBankDirty] = useState(false);

  useEffect(() => {
    if (!bankDirty) {
      setBankDraft(paymentSettings);
    }
  }, [paymentSettings, bankDirty]);

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshCommercial();
    } finally {
      setIsRefreshing(false);
    }
  };

  // Module 5: Payment requests filter & review notes
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | PaymentRequestStatus>(
    'all'
  );
  const [paymentNotes, setPaymentNotes] = useState<Record<string, string>>({});
  const [xpTopUpFilter, setXpTopUpFilter] = useState<'pending' | 'unassigned' | 'all'>('pending');
  const [xpTopUpBankConfirmed, setXpTopUpBankConfirmed] = useState<Record<string, boolean>>({});
  const [xpTopUpNotes, setXpTopUpNotes] = useState<Record<string, string>>({});
  const [adminReceiptPreview, setAdminReceiptPreview] = useState<{
    title: string;
    url: string;
    mime?: string | null;
  } | null>(null);

  // Module 6: System announcements
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<SystemAnnouncementAudience>('all');
  const [annTargetUserId, setAnnTargetUserId] = useState('');
  const [annPriority, setAnnPriority] = useState<SystemAnnouncementPriority>('info');

  const coaches = useMemo(() => allProfiles.filter((p) => p.role === 'coach'), [allProfiles]);
  const unreadNotifications = useMemo(
    () => adminNotifications.filter((n) => !n.read).length,
    [adminNotifications]
  );

  const syncedPlans = useMemo(() => mergeWithCanonicalPlans(plans), [plans]);
  const students = useMemo(() => allProfiles.filter((p) => p.role === 'student'), [allProfiles]);
  const currentMonthKey = useMemo(() => new Date().toISOString().slice(0, 7), []);

  // Reconcile stored cargo records + active coaching_box subscribers + coaching_box payment requests
  const resolvedBoxOrders = useMemo<CoachingBoxOrderRecord[]>(() => {
    const byStudentKey = new Map<string, CoachingBoxOrderRecord>();
    for (const rec of coachingBoxOrders) {
      byStudentKey.set(`${rec.student_id}:${rec.shipment_month}`, rec);
    }

    const boxSubs = allSubscriptions.filter(
      (s) =>
        s.plan_key === 'coaching_box' &&
        s.status === 'active' &&
        (!s.expires_at || new Date(s.expires_at).getTime() > Date.now())
    );

    for (const sub of boxSubs) {
      const hasAnyRecord = coachingBoxOrders.some((r) => r.student_id === sub.user_id);
      if (hasAnyRecord) continue;
      const profile = allProfiles.find((p) => p.id === sub.user_id);
      const latestReq = allPaymentRequests.find(
        (r) => r.user_id === sub.user_id && r.plan_key === 'coaching_box'
      );
      const parsedMeta = parseCoachingBoxMetaFromNote(latestReq?.user_note);
      const synthetic: CoachingBoxOrderRecord = {
        id: `box_${sub.user_id}_${currentMonthKey}`,
        student_id: sub.user_id,
        student_name: profile?.full_name || latestReq?.user_name || 'Koçluk Kutusu Öğrencisi',
        student_email: profile?.email || latestReq?.user_email || '',
        plan_key: 'coaching_box',
        box_field: parsedMeta?.boxField || 'SAY',
        shipping_address: parsedMeta?.shippingAddress || '',
        shipment_month: currentMonthKey,
        shipment_status: 'preparing',
        tracking_note: '',
        updated_at: sub.updated_at || new Date().toISOString(),
      };
      byStudentKey.set(`${synthetic.student_id}:${synthetic.shipment_month}`, synthetic);
    }

    return Array.from(byStudentKey.values()).sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
  }, [coachingBoxOrders, allSubscriptions, allProfiles, allPaymentRequests, currentMonthKey]);

  const filteredBoxOrders = useMemo(() => {
    const q = boxSearch.trim().toLowerCase();
    return resolvedBoxOrders.filter((rec) => {
      if (boxStatusFilter !== 'all' && rec.shipment_status !== boxStatusFilter) return false;
      if (boxFieldFilter !== 'all' && rec.box_field !== boxFieldFilter) return false;
      if (!q) return true;
      return (
        rec.student_name.toLowerCase().includes(q) ||
        rec.student_email.toLowerCase().includes(q) ||
        (rec.shipping_address || '').toLowerCase().includes(q) ||
        (rec.tracking_note || '').toLowerCase().includes(q)
      );
    });
  }, [resolvedBoxOrders, boxStatusFilter, boxFieldFilter, boxSearch]);

  // KPIs strictly from real DB records (revenue ONLY from status === 'approved' + active MRR from synced plans)
  const metrics = useMemo(() => {
    const totalUsers = allProfiles.length;
    const studentCount = allProfiles.filter((p) => p.role === 'student').length;
    const coachCount = allProfiles.filter((p) => p.role === 'coach').length;
    const activePaidSubs = allSubscriptions.filter(
      (s) =>
        s.status === 'active' &&
        s.plan_key !== 'student_free' &&
        s.plan_key !== 'coach_free' &&
        (!s.expires_at || new Date(s.expires_at).getTime() > Date.now())
    );
    const paidActiveCount = activePaidSubs.length;
    const estimatedActiveMrr = activePaidSubs.reduce(
      (sum, s) => sum + estimateSubscriptionMonthlyRevenueTry(s, syncedPlans),
      0
    );
    const activeBoxCount = resolvedBoxOrders.length;
    const preparingBoxCount = resolvedBoxOrders.filter(
      (b) => b.shipment_status === 'preparing'
    ).length;

    const pendingReviewCount = allPaymentRequests.filter(
      (r) => r.status === 'under_review' || r.status === 'awaiting_payment'
    ).length;
    const pendingXpTopUpCount = allXpTopUpOrders.filter(
      (o) =>
        o.status === 'submitted' || o.status === 'under_review' || o.status === 'bank_verified'
    ).length;

    const approvedRequests = allPaymentRequests.filter((r) => r.status === 'approved');
    const totalApprovedRevenue = approvedRequests.reduce(
      (sum, r) => sum + (Number(r.amount) || 0),
      0
    );

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const monthlyApprovedRevenue = approvedRequests
      .filter((r) => {
        const ts = new Date(r.reviewed_at || r.created_at).getTime();
        return ts >= monthStart;
      })
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    return {
      totalUsers,
      studentCount,
      coachCount,
      paidActiveCount,
      estimatedActiveMrr,
      activeBoxCount,
      preparingBoxCount,
      pendingReviewCount,
      pendingXpTopUpCount,
      totalApprovedRevenue,
      monthlyApprovedRevenue,
    };
  }, [allProfiles, allSubscriptions, allPaymentRequests, allXpTopUpOrders, syncedPlans, resolvedBoxOrders]);

  const bankDraftCheck = useMemo(() => validateBankSettingsForPayment(bankDraft), [bankDraft]);

  const filteredXpTopUpOrders = useMemo(() => {
    return allXpTopUpOrders.filter((o) => {
      const isPending =
        o.status === 'submitted' || o.status === 'under_review' || o.status === 'bank_verified';
      if (xpTopUpFilter === 'pending') return isPending;
      if (xpTopUpFilter === 'unassigned') return isPending && !o.assigned_coach_id;
      return true;
    });
  }, [allXpTopUpOrders, xpTopUpFilter]);

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allProfiles.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (!q) return true;
      return (
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.username || '').toLowerCase().includes(q)
      );
    });
  }, [allProfiles, userSearch, roleFilter]);

  const filteredPayments = useMemo(() => {
    if (paymentStatusFilter === 'all') return allPaymentRequests;
    return allPaymentRequests.filter((r) => r.status === paymentStatusFilter);
  }, [allPaymentRequests, paymentStatusFilter]);

  const selectUserForEdit = (u: AdminManagedProfile) => {
    setSelectedUser(u);
    setEditRole(u.role);
    setEditCoachId(u.coach_id || '');
    setEditXpDelta('0');
    setEditGoldDelta('0');
    setEditLeague(u.league || 'Bronz');
    setUserActionReason('');
    setAssignPlanKey(u.role === 'coach' ? 'coach_starter' : 'student_pro');
    setAssignReason('');
  };

  const handleSaveUserControl = async () => {
    if (!selectedUser) return;
    setFeedback(null);
    setBusyKey('save-user');
    const res = await updateUserControlByAdmin({
      actorId,
      actorEmail,
      targetUser: selectedUser,
      updates: {
        role: editRole,
        coach_id: editRole === 'student' ? editCoachId || null : null,
        xpDelta: Number(editXpDelta) || 0,
        goldDelta: Number(editGoldDelta) || 0,
        league: editLeague || undefined,
      },
      reason: userActionReason,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Kullanıcı güncellenemedi.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${selectedUser.full_name} için yönetici güncellemesi kaydedildi ve denetim günlüğüne işlendi.`,
    });
    setUserActionReason('');
    setEditXpDelta('0');
    setEditGoldDelta('0');
    await onRefreshCommercial();
  };

  const handleToggleSuspend = async (u: AdminManagedProfile) => {
    const reason = userActionReason.trim() || (u.is_suspended ? 'Hesap yeniden aktifleştirildi' : 'Yönetici tarafından askıya alındı');
    setBusyKey(`suspend-${u.id}`);
    const res = await updateUserControlByAdmin({
      actorId,
      actorEmail,
      targetUser: u,
      updates: { is_suspended: !u.is_suspended },
      reason,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Askıya alma işlemi başarısız.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${u.full_name} hesabı ${u.is_suspended ? 'aktifleştirildi' : 'askıya alındı'}.`,
    });
    await onRefreshCommercial();
  };

  const handleAssignManualPlan = async () => {
    if (!selectedUser) return;
    setFeedback(null);
    setBusyKey('assign-plan');
    const isFree =
      assignBillingPeriod === 'free' ||
      assignPlanKey === 'student_free' ||
      assignPlanKey === 'coach_free';
    const months = isFree ? null : getTermMonthsFromBillingPeriod(assignBillingPeriod) || 3;
    const existingSub = allSubscriptions.find((s) => s.user_id === selectedUser.id) || null;
    const res = await assignUserSubscriptionByAdmin({
      actorId,
      actorEmail,
      targetUserId: selectedUser.id,
      planKey: assignPlanKey,
      billingPeriod: isFree ? 'free' : assignBillingPeriod,
      termMonths: months,
      existingSubscription: existingSub,
      reason: assignReason,
    });
    if (!res.ok) {
      setBusyKey(null);
      setFeedback({ type: 'error', text: res.error || 'Paket atanamadı.' });
      return;
    }

    if (assignPlanKey === 'coaching_box') {
      await upsertCoachingBoxOrderByAdmin({
        actorId,
        actorEmail,
        actorName,
        record: {
          student_id: selectedUser.id,
          student_name: selectedUser.full_name,
          student_email: selectedUser.email,
          plan_key: 'coaching_box',
          box_field: assignBoxField,
          shipping_address: assignBoxAddress.trim(),
          shipment_month: currentMonthKey,
          shipment_status: 'preparing',
          tracking_note: '',
        },
      });
    }

    setBusyKey(null);
    const assignedPlanLabel =
      syncedPlans.find((p) => p.plan_key === assignPlanKey)?.name || assignPlanKey;
    setFeedback({
      type: 'success',
      text: `${selectedUser.full_name} için ${assignedPlanLabel} (${
        isFree ? 'Free' : `${months} Aylık`
      }) paketi atandı${
        assignPlanKey === 'coaching_box' ? ` ve ${assignBoxField} kargo takip kaydı oluşturuldu` : ''
      }.`,
    });
    setAssignReason('');
    setAssignBoxAddress('');
    await onRefreshCommercial();
  };

  const handleUpdateBoxShipmentStatus = async (
    order: CoachingBoxOrderRecord,
    nextStatus: CoachingBoxShipmentStatus
  ) => {
    setFeedback(null);
    setBusyKey(`box-status-${order.id}-${nextStatus}`);
    const draftAddr = boxAddressDrafts[order.id] ?? order.shipping_address;
    const draftTrack = boxTrackingDrafts[order.id] ?? order.tracking_note ?? '';

    const res = await updateCoachingBoxShipmentStatusByAdmin({
      actorId,
      actorEmail,
      actorName,
      studentId: order.student_id,
      studentName: order.student_name,
      studentEmail: order.student_email,
      boxField: order.box_field,
      shippingAddress: draftAddr,
      shipmentStatus: nextStatus,
      shipmentMonth: order.shipment_month,
      trackingNote: draftTrack || undefined,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Kargo durumu güncellenemedi.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${order.student_name} (${order.box_field}) kargo durumu "${COACHING_BOX_STATUS_META[nextStatus].label}" olarak güncellendi.`,
    });
    await onRefreshCommercial();
  };

  const handleSaveBoxOrderDetails = async (
    order: CoachingBoxOrderRecord,
    nextField: CoachingBoxField
  ) => {
    setFeedback(null);
    setBusyKey(`box-save-${order.id}`);
    const draftAddr = boxAddressDrafts[order.id] ?? order.shipping_address;
    const draftTrack = boxTrackingDrafts[order.id] ?? order.tracking_note ?? '';
    const res = await upsertCoachingBoxOrderByAdmin({
      actorId,
      actorEmail,
      actorName,
      record: {
        id: order.id,
        student_id: order.student_id,
        student_name: order.student_name,
        student_email: order.student_email,
        plan_key: 'coaching_box',
        box_field: nextField,
        shipping_address: draftAddr,
        shipment_month: order.shipment_month,
        shipment_status: order.shipment_status,
        tracking_note: draftTrack || '',
      },
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Kutu bilgileri kaydedilemedi.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${order.student_name} için alan (${nextField}) ve kargo adresi kaydedildi.`,
    });
    await onRefreshCommercial();
  };

  const handleCreateBoxOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const targetStudent = students.find((s) => s.id === newBoxStudentId);
    if (!targetStudent) {
      setFeedback({ type: 'error', text: 'Lütfen listeden bir öğrenci seçiniz.' });
      return;
    }
    setBusyKey('create-box-order');
    const res = await upsertCoachingBoxOrderByAdmin({
      actorId,
      actorEmail,
      actorName,
      record: {
        student_id: targetStudent.id,
        student_name: targetStudent.full_name,
        student_email: targetStudent.email,
        plan_key: 'coaching_box',
        box_field: newBoxField,
        shipping_address: newBoxAddress.trim(),
        shipment_month: newBoxMonth || currentMonthKey,
        shipment_status: 'preparing',
        tracking_note: newBoxTracking.trim(),
      },
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Kutu gönderim kaydı eklenemedi.' });
      return;
    }
    setNewBoxAddress('');
    setNewBoxTracking('');
    setFeedback({
      type: 'success',
      text: `${targetStudent.full_name} için ${newBoxMonth} dönemi (${newBoxField}) Koçluk Kutusu kargo kaydı eklendi.`,
    });
    await onRefreshCommercial();
  };

  const handleSaveUserOverride = async () => {
    if (!selectedUser) return;
    setFeedback(null);
    setBusyKey('save-override');
    const expiresAt =
      overrideDurationDays === 'forever'
        ? null
        : new Date(Date.now() + Number(overrideDurationDays) * 86_400_000).toISOString();
    const parsedLimit =
      overrideLimitValue.trim() !== '' && Number.isFinite(Number(overrideLimitValue))
        ? Math.max(0, Math.round(Number(overrideLimitValue)))
        : null;
    const res = await saveUserFeatureOverrideByAdmin({
      actorId,
      actorEmail,
      actorName,
      targetUserId: selectedUser.id,
      featureKey: overrideFeatureKey,
      enabled: overrideEnabled,
      limitValue: parsedLimit,
      expiresAt,
      reason: overrideReason,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Geçici yetki kaydedilemedi.' });
      return;
    }
    setOverrideReason('');
    setOverrideLimitValue('');
    setFeedback({
      type: 'success',
      text: `${selectedUser.full_name} için "${FEATURE_METADATA[overrideFeatureKey].title}" geçici yetkisi kaydedildi.`,
    });
    await onRefreshCommercial();
  };

  const handleRevokeUserOverride = async (ovr: UserFeatureOverride) => {
    setFeedback(null);
    setBusyKey(`revoke-ovr-${ovr.feature_key}`);
    const res = await revokeUserFeatureOverrideByAdmin({
      actorId,
      actorEmail,
      actorName,
      targetUserId: ovr.user_id,
      featureKey: ovr.feature_key,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Geçici yetki kaldırılamadı.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `"${FEATURE_METADATA[ovr.feature_key]?.title || ovr.feature_key}" geçici yetkisi kaldırıldı.`,
    });
    await onRefreshCommercial();
  };

  const getPlanDraft = (plan: SubscriptionPlan): SubscriptionPlan => {
    const base = reconcilePlanWithCanonicalPricing(plan);
    return planDrafts[plan.plan_key] || base;
  };

  const updatePlanDraft = (planKey: string, patch: Partial<SubscriptionPlan>, base: SubscriptionPlan) => {
    const reconciledBase = reconcilePlanWithCanonicalPricing(base);
    setPlanDrafts((prev) => ({
      ...prev,
      [planKey]: { ...(prev[planKey] || reconciledBase), ...patch },
    }));
  };

  const handleSavePlan = async (plan: SubscriptionPlan) => {
    const draft = getPlanDraft(plan);
    setBusyKey(`plan-${plan.plan_key}`);
    const res = await savePlanCatalogByAdmin({
      actorId,
      actorEmail,
      actorName,
      plan: draft,
      allPlans: syncedPlans,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Paket kaydedilemedi.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${draft.name} güncellendi — Ana Sayfa ve Paketlerim ekranında canlı olarak senkronize edildi.`,
    });
    await onRefreshCommercial();
  };

  const handleToggleEntitlement = async (
    planKey: PlanKey,
    featureKey: FeatureKey,
    nextEnabled: boolean,
    limitValue: number | null
  ) => {
    const opKey = `ent-${planKey}-${featureKey}`;
    setBusyKey(opKey);
    const res = await savePlanEntitlementByAdmin({
      actorId,
      actorEmail,
      planKey,
      featureKey,
      enabled: nextEnabled,
      limitValue,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Özellik erişimi güncellenemedi.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${planKey} paketi için "${FEATURE_METADATA[featureKey].title}" ${
        nextEnabled ? 'açıldı' : 'kapatıldı'
      }.`,
    });
    await onRefreshCommercial();
  };

  const handleSaveBankSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save-bank');
    const res = await savePaymentSettingsByAdmin({
      actorId,
      actorEmail,
      settings: bankDraft,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Banka ayarları kaydedilemedi.' });
      return;
    }
    setBankDirty(false);
    setFeedback({ type: 'success', text: 'Havale/EFT banka & IBAN ayarları kaydedildi.' });
    await onRefreshCommercial();
  };

  const handleApprovePayment = async (req: PaymentRequest) => {
    setBusyKey(`approve-${req.id}`);
    const note = paymentNotes[req.id] || '';
    const res = await approvePaymentRequestAtomic(req.id, note);
    if (!res.ok) {
      setBusyKey(null);
      setFeedback({ type: 'error', text: res.error || 'Ödeme onaylanamadı.' });
      return;
    }
    const creditRes = await grantTutoringCreditsOnApproval({
      actorId,
      actorEmail,
      actorName,
      request: req,
    });
    if (req.plan_key === 'coaching_box') {
      const boxMeta = parseCoachingBoxMetaFromNote(req.user_note);
      await upsertCoachingBoxOrderByAdmin({
        actorId,
        actorEmail,
        actorName,
        record: {
          student_id: req.user_id,
          student_name: req.user_name || 'Koçluk Kutusu Öğrencisi',
          student_email: req.user_email || '',
          plan_key: 'coaching_box',
          box_field: boxMeta?.boxField || 'SAY',
          shipping_address: boxMeta?.shippingAddress || '',
          shipment_month: currentMonthKey,
          shipment_status: 'preparing',
          tracking_note: '',
        },
      });
    }
    setBusyKey(null);
    setFeedback({
      type: 'success',
      text:
        creditRes.creditsAdded > 0
          ? `${req.reference_code} talebi onaylandı, abonelik aktive edildi ve öğrenciye ${creditRes.creditsAdded} adet (50 dk) özel ders kredisi tanımlandı.`
          : req.plan_key === 'coaching_box'
          ? `${req.reference_code} talebi onaylandı, abonelik aktive edildi ve Koçluk Kutusu kargo takip listesine eklendi.`
          : `${req.reference_code} talebi atomik olarak onaylandı ve abonelik aktive edildi.`,
    });
    await onRefreshCommercial();
  };

  const handleSaveCommercialCatalog = async () => {
    setFeedback(null);
    setBusyKey('save-commercial-catalog');
    const res = await saveCommercialCatalogByAdmin({
      actorId,
      actorEmail,
      actorName,
      catalog: catalogDraft,
      reason: catalogSaveReason,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Ticari katalog kaydedilemedi.' });
      return;
    }
    setCatalogDirty(false);
    setCatalogSaveReason('');
    if (res.savedCatalog) {
      setCatalogDraft(res.savedCatalog);
    }
    setFeedback({
      type: 'success',
      text: 'Modüler Paket ve Hizmet Kataloğu güncellendi. Kayıt sihirbazı ve Paketlerim ekranında canlı olarak yayında.',
    });
    await onRefreshCommercial();
  };

  const handleTutoringWalletAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const targetStudent = allProfiles.find((p) => p.id === tutorStudentId && p.role === 'student');
    if (!targetStudent) {
      setFeedback({ type: 'error', text: 'Lütfen listeden bir öğrenci seçiniz.' });
      return;
    }
    const qty = Math.max(1, Math.round(Number(tutorCreditsAmount) || 1));
    setBusyKey('tutor-action');
    if (tutorActionMode === 'grant') {
      const res = await grantTutoringCreditsManualByAdmin({
        actorId,
        actorEmail,
        actorName,
        studentId: targetStudent.id,
        studentName: targetStudent.full_name,
        credits: qty,
        monthlyAllowance: qty >= 8 ? 8 : 4,
        reason: tutorNotes.trim() || `Süper Yönetici tarafından ${qty} adet özel ders kredisi tanımlandı`,
      });
      setBusyKey(null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Özel ders kredisi tanımlanamadı.' });
        return;
      }
      setTutorNotes('');
      setFeedback({
        type: 'success',
        text: `${targetStudent.full_name} hesabına ${qty} adet 50 dk özel ders kredisi tanımlandı.`,
      });
    } else {
      const res = await deductTutoringCreditSession({
        actorId,
        actorEmail,
        actorName,
        studentId: targetStudent.id,
        studentName: targetStudent.full_name,
        coachName: tutorCoachName.trim() || actorName || 'Akademik Öğretmen',
        subject: tutorSubject,
        topic: tutorTopic,
        sessionDate: tutorSessionDate,
        durationMinutes: 50,
        creditsToDeduct: qty,
        notes: tutorNotes,
      });
      setBusyKey(null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Özel ders kredisi düşülemedi.' });
        return;
      }
      setTutorTopic('');
      setTutorNotes('');
      setFeedback({
        type: 'success',
        text: `${targetStudent.full_name} için ${qty}×50 dk (${tutorSubject}) özel ders oturumu işlendi ve bakiyeden düşüldü.`,
      });
    }
    await onRefreshCommercial();
  };

  const handleRejectOrRefund = async (
    req: PaymentRequest,
    status: 'rejected' | 'refunded'
  ) => {
    const reason = (paymentNotes[req.id] || '').trim();
    if (reason.length < 3) {
      setFeedback({
        type: 'error',
        text: 'Reddetme veya iade işlemi için önce gerekçe notu yazınız.',
      });
      return;
    }
    setBusyKey(`${status}-${req.id}`);
    const res = await rejectOrRefundPaymentRequest(req.id, status, reason);
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'İşlem başarısız.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${req.reference_code} talebi "${status === 'refunded' ? 'İade Edildi' : 'Reddedildi'}" olarak işaretlendi.`,
    });
    await onRefreshCommercial();
  };

  const handleInspectReceipt = async (path: string) => {
    const res = await getPaymentReceiptSignedUrl(path);
    if (!res.ok || !res.url) {
      setFeedback({ type: 'error', text: res.error || 'Dekont açılamadı.' });
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = res.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('send-ann');
    const res = await sendSystemAnnouncementByAdmin({
      actorId,
      actorEmail,
      actorName,
      title: annTitle,
      body: annBody,
      audience: annAudience,
      targetUserId: annAudience === 'single' ? annTargetUserId : null,
      priority: annPriority,
    });
    setBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Duyuru gönderilemedi.' });
      return;
    }
    setAnnTitle('');
    setAnnBody('');
    setFeedback({ type: 'success', text: 'Sistem duyurusu hedef kitleye yayınlandı.' });
    await onRefreshCommercial();
  };

  const MODULE_TABS: Array<{ id: AdminModuleTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Genel Ticari Bakış', icon: <Crown className="w-4 h-4" /> },
    { id: 'game-world', label: 'Oyun Dünyası Kontrol Merkezi', icon: <Sparkles className="w-4 h-4 text-[#0F766E]" /> },
    { id: 'kuzgun-arena', label: 'Kuzgun Arenası Yönetimi', icon: <Swords className="w-4 h-4 text-[#5B21B6]" /> },
    { id: 'equipment', label: 'Kılıç & Kalkan Yönetimi', icon: <Swords className="w-4 h-4 text-[#D97706]" /> },
    { id: 'welcome-wheel', label: 'Hoş Geldin Çarkı & Kampanya', icon: <Gift className="w-4 h-4 text-[#10B981]" /> },
    { id: 'users', label: 'Kullanıcı Yönetimi', icon: <Users className="w-4 h-4" /> },
    { id: 'leagues', label: 'Lig ve Sezon Yönetimi', icon: <Trophy className="w-4 h-4 text-[#D97706]" /> },
    { id: 'xp-economy', label: 'XP Ekonomi ve Kural Yönetimi', icon: <Award className="w-4 h-4 text-[#0F766E]" /> },
    { id: 'plans', label: 'Paket & Hizmet Yönetimi', icon: <Layers className="w-4 h-4" /> },
    {
      id: 'coaching-box',
      label: 'Koçluk Kutusu & Kargo Takibi',
      icon: <Package className="w-4 h-4 text-[#0F766E]" />,
      badge: metrics.preparingBoxCount,
    },
    {
      id: 'deneme-sinavi',
      label: 'Deneme Sınavı & Optik (OMR)',
      icon: <ClipboardCheck className="w-4 h-4 text-[#0B6E75]" />,
    },
    {
      id: 'yokatlas-legal',
      label: 'YÖK Atlas & Yasal / Shopier',
      icon: <Scale className="w-4 h-4 text-[#5B21B6]" />,
    },
    { id: 'bank', label: 'Banka & IBAN Ayarları', icon: <Landmark className="w-4 h-4" /> },
    {
      id: 'payments',
      label: 'Ödeme Talepleri & Dekontlar',
      icon: <Receipt className="w-4 h-4" />,
      badge: metrics.pendingReviewCount + metrics.pendingXpTopUpCount,
    },
    { id: 'announcements', label: 'Toplu Duyuru Merkezi', icon: <Megaphone className="w-4 h-4" /> },
    {
      id: 'audit',
      label: 'Bildirimler & Audit Logs',
      icon: <Bell className="w-4 h-4" />,
      badge: unreadNotifications,
    },
  ];

  const activeModuleMeta = MODULE_TABS.find((m) => m.id === activeModule) || MODULE_TABS[0];

  if (actorEmail.trim().toLowerCase() !== 'mahfaza.co@gmail.com') {
    return (
      <div className="bg-white border border-[#FECACA] rounded-2xl p-8 text-center space-y-2 max-w-xl mx-auto">
        <AlertTriangle className="w-7 h-7 text-[#DC2626] mx-auto" />
        <h3 className="text-base font-bold text-[#111827]">Süper Yönetici Yetkisi Gerekli</h3>
        <p className="text-xs text-[#6B7280]">
          Bu kontrol merkezi yalnızca doğrulanmış Süper Yönetici hesabı tarafından görüntülenebilir.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner — Warm Editorial */}
      <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#D97706]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Doğrulanmış Süper Yönetici · {actorEmail}</span>
          </div>
          <h2 className="text-2xl font-extrabold text-[#111827] mt-1.5">
            Süper Yönetici Merkezi
          </h2>
          <p className="text-xs text-[#6B7280] mt-1">
            Ticari paketler, canlı özellik erişim matrisi, Havale/EFT dekont onayları, kullanıcı
            kontrolü ve denetim kayıtları.
          </p>
        </div>

        <button
          type="button"
          disabled={isRefreshing}
          onClick={() => void handleManualRefresh()}
          className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 self-start lg:self-auto transition"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          {isRefreshing ? 'Yenileniyor...' : 'Canlı Verileri Yenile'}
        </button>
      </div>

      {/* Sub-module Navigation */}
      <nav className="flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-[#E5E7EB] overflow-x-auto">
        {MODULE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveModule(t.id)}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
              activeModule === t.id
                ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
                : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827] border border-transparent'
            }`}
          >
            {t.icon}
            {t.label}
            {typeof t.badge === 'number' && t.badge > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#D97706] text-white text-[10px] font-extrabold tabular-nums">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-bold">
            ✕
          </button>
        </div>
      )}

      <AdminModuleErrorBoundary
        key={activeModule}
        moduleLabel={activeModuleMeta.label}
        onRetry={() => void handleManualRefresh()}
      >
        {/* MODULE 1: OVERVIEW */}
        {activeModule === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
            <div className="bg-white p-5 rounded-2xl border border-[#E5E7EB]">
              <div className="text-xs text-[#6B7280]">Toplam Kayıtlı Hesap</div>
              <div className="text-2xl font-extrabold text-[#111827] mt-1">
                {metrics.totalUsers}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                {metrics.studentCount} Öğrenci · {metrics.coachCount} Koç
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E5E7EB]">
              <div className="text-xs text-[#6B7280]">Aktif Ücretli &amp; Tahmini MRR</div>
              <div className="text-xl font-extrabold text-[#0F766E] mt-1">
                {formatPlanPrice(metrics.estimatedActiveMrr)}/ay
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                {metrics.paidActiveCount} aktif ücretli abonelik
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E5E7EB]">
              <div className="text-xs text-[#6B7280]">Koçluk Kutusu Kargo</div>
              <div className="text-2xl font-extrabold text-[#0F766E] mt-1">
                {metrics.activeBoxCount}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                {metrics.preparingBoxCount} hazırlanıyor · aylık kargo
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E5E7EB]">
              <div className="text-xs text-[#6B7280]">Onay Bekleyen Havale/EFT</div>
              <div className="text-2xl font-extrabold text-[#D97706] mt-1">
                {metrics.pendingReviewCount}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">İnceleme / ödeme bekleyen</div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E5E7EB]">
              <div className="text-xs text-[#6B7280]">Onaylı Gelir (Bu Ay / Toplam)</div>
              <div className="text-xl font-extrabold text-[#0F766E] mt-1">
                {formatPlanPrice(metrics.monthlyApprovedRevenue)}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                Toplam: {formatPlanPrice(metrics.totalApprovedRevenue)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setActiveModule('coaching-box')}
              className="p-5 rounded-2xl bg-white border border-[#99F6E4] hover:border-[#0F766E] text-left transition"
            >
              <Package className="w-5 h-5 text-[#0F766E] mb-2" />
              <div className="font-bold text-sm text-[#111827]">Koçluk Kutusu &amp; Kargo Takibi</div>
              <p className="text-xs text-[#6B7280] mt-1">
                SAY/EA/SÖZ/KPSS kutu öğrencilerinin aylık kargo durumlarını tek tıkla güncelle.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('payments')}
              className="p-5 rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-left transition"
            >
              <Receipt className="w-5 h-5 text-[#0F766E] mb-2" />
              <div className="font-bold text-sm text-[#111827]">Dekont İnceleme Kuyruğu</div>
              <p className="text-xs text-[#6B7280] mt-1">
                Bekleyen {metrics.pendingReviewCount} ödeme talebini incele veya onayla.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('plans')}
              className="p-5 rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-left transition"
            >
              <Layers className="w-5 h-5 text-[#0F766E] mb-2" />
              <div className="font-bold text-sm text-[#111827]">Paket Fiyatlarını Yapılandır</div>
              <p className="text-xs text-[#6B7280] mt-1">
                1/3/6/12 aylık fiyatları düzenle — Ana Sayfa ile anında senkronize olur.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('bank')}
              className="p-5 rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-left transition"
            >
              <Landmark className="w-5 h-5 text-[#D97706] mb-2" />
              <div className="font-bold text-sm text-[#111827]">Banka &amp; IBAN Ayarları</div>
              <p className="text-xs text-[#6B7280] mt-1">
                {paymentSettings.iban ? 'IBAN tanımlı' : 'Henüz IBAN tanımlanmadı'} · Buradan yönet.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* MODULE 2: USERS & ACCOUNT MANAGEMENT */}
      {activeModule === 'users' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white rounded-3xl border border-[#E5E7EB] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-3" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Ad, e-posta veya kullanıcı adı ara..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E7EB] text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div className="flex gap-1.5 text-xs">
                {(['all', 'student', 'coach'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-3 py-2 rounded-xl font-bold transition ${
                      roleFilter === r
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-[#F3F4F6] text-[#6B7280] hover:bg-[#E5E7EB] hover:text-[#111827]'
                    }`}
                  >
                    {r === 'all' ? 'Tümü' : r === 'student' ? 'Öğrenci' : 'Koç'}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#111827]">Yeni Kullanıcı Davet Bağlantısı</div>
                <p className="text-[#6B7280] text-[11px] mt-0.5">
                  Kullanıcılar ücretsiz kayıt ekranından şifre ve rol seçerek katılabilir; yönetici
                  buradan koç eşleştirmesi ve paket ataması yapar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.origin);
                  setCopiedInvite(true);
                  setTimeout(() => setCopiedInvite(false), 1800);
                }}
                className="px-3 py-2 rounded-xl bg-white border border-[#99F6E4] text-[#0F766E] font-bold inline-flex items-center gap-1.5 shrink-0 transition"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedInvite ? 'Bağlantı Kopyalandı' : 'Kayıt Linkini Kopyala'}
              </button>
            </div>

            <div className="divide-y divide-[#E5E7EB] max-h-[540px] overflow-y-auto">
              {filteredProfiles.map((p) => {
                const sub = allSubscriptions.find((s) => s.user_id === p.id);
                const isSelected = selectedUser?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`py-3 px-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                      isSelected ? 'bg-[#F0FDFA]' : 'hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#111827] truncate">
                          {p.full_name}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            p.role === 'coach'
                              ? 'bg-[#F0FDFA] text-[#0F766E]'
                              : 'bg-[#F0FDFA] text-[#0F766E]'
                          }`}
                        >
                          {p.role === 'coach' ? 'Koç' : 'Öğrenci'}
                        </span>
                        {p.is_super_admin && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-[10px] font-bold">
                            Süper Yönetici
                          </span>
                        )}
                        {p.is_suspended && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-[10px] font-bold">
                            Askıda
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#6B7280] truncate mt-0.5">
                        {p.email} · Paket: <strong>{sub?.plan_key || 'free'}</strong> · Ödül XP:{' '}
                        {p.xp} · Lig XP: {p.earned_xp_total} · Altın: {p.gold}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => selectUserForEdit(p)}
                        className="px-3 py-1.5 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold transition"
                      >
                        Yönet
                      </button>
                      {!p.is_super_admin && (
                        <button
                          type="button"
                          disabled={busyKey === `suspend-${p.id}`}
                          onClick={() => void handleToggleSuspend(p)}
                          className={`p-1.5 rounded-xl border text-xs transition ${
                            p.is_suspended
                              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                          }`}
                          title={p.is_suspended ? 'Hesabı Aktifleştir' : 'Hesabı Askıya Al'}
                        >
                          {p.is_suspended ? (
                            <Unlock className="w-4 h-4" />
                          ) : (
                            <Ban className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 space-y-5">
            {!selectedUser ? (
              <div className="py-12 text-center text-xs text-[#6B7280]">
                Düzenlemek, koç eşleştirmek, paket veya XP atamak için soldan bir kullanıcı seçiniz.
              </div>
            ) : (
              <>
                <div className="border-b border-[#E5E7EB] pb-3">
                  <div className="font-extrabold text-base text-[#111827]">
                    {selectedUser.full_name}
                  </div>
                  <div className="text-xs text-[#6B7280]">{selectedUser.email}</div>
                </div>

                {/* Role, Coach Link & XP/Gold/League */}
                <div className="space-y-3 text-xs">
                  <div className="font-bold text-[#111827]">Hesap, Koç & Ekonomi Yönetimi</div>

                  <div>
                    <label className="block text-[#6B7280] mb-1">Hesap Rolü (Kontrollü Geçiş)</label>
                    <select
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as UserRole)}
                      disabled={selectedUser.is_super_admin}
                      className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                    >
                      <option value="student">Öğrenci</option>
                      <option value="coach">Akademik Koç</option>
                    </select>
                  </div>

                  {editRole === 'student' && (
                    <div>
                      <label className="block text-[#6B7280] mb-1">Bağlı Akademik Koç</label>
                      <select
                        value={editCoachId}
                        onChange={(e) => setEditCoachId(e.target.value)}
                        className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                      >
                        <option value="">Koç Atanmadı</option>
                        {coaches.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} ({c.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[#6B7280] mb-1">Ödül XP (+/-)</label>
                      <input
                        type="number"
                        value={editXpDelta}
                        onChange={(e) => setEditXpDelta(e.target.value)}
                        className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#6B7280] mb-1">Altın (+/-)</label>
                      <input
                        type="number"
                        value={editGoldDelta}
                        onChange={(e) => setEditGoldDelta(e.target.value)}
                        className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#6B7280]">
                    Not: Ödül XP ekleme/çıkarma yalnızca harcanabilir bakiyeyi değiştirir; öğrencinin
                    gerçek akademik çalışma lig puanını (`earned_xp_total`) bozmaz.
                  </p>

                  <div>
                    <label className="block text-[#6B7280] mb-1">Lig Seviyesi</label>
                    <input
                      type="text"
                      value={editLeague}
                      onChange={(e) => setEditLeague(e.target.value)}
                      className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>

                  <div>
                    <label className="block text-[#6B7280] mb-1">İşlem Gerekçesi (Zorunlu)</label>
                    <input
                      type="text"
                      value={userActionReason}
                      onChange={(e) => setUserActionReason(e.target.value)}
                      placeholder="Audit log için gerekçe yazınız..."
                      className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busyKey === 'save-user'}
                    onClick={() => void handleSaveUserControl()}
                    className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition"
                  >
                    {busyKey === 'save-user' ? 'Kaydediliyor...' : 'Kullanıcı Değişikliklerini Kaydet'}
                  </button>
                </div>

                {/* Manual Package Assignment */}
                <div className="pt-4 border-t border-[#E5E7EB] space-y-3 text-xs">
                  <div className="font-bold text-[#111827] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#0F766E]" />
                    Manuel Paket / Abonelik Ata
                  </div>

                  <select
                    value={assignPlanKey}
                    onChange={(e) => {
                      const nextKey = e.target.value as PlanKey;
                      setAssignPlanKey(nextKey);
                      if (nextKey === 'student_free' || nextKey === 'coach_free') {
                        setAssignBillingPeriod('free');
                      } else if (assignBillingPeriod === 'free') {
                        setAssignBillingPeriod('3m');
                      }
                    }}
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <optgroup label="Birebir Koçluk & Kutu">
                      {syncedPlans
                        .filter((pl) => getPlanCategory(pl) === 'coaching_box')
                        .map((pl) => (
                          <option key={pl.plan_key} value={pl.plan_key}>
                            {pl.name}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Dijital Panel (Öğrenci)">
                      {syncedPlans
                        .filter((pl) => getPlanCategory(pl) === 'digital_student')
                        .map((pl) => (
                          <option key={pl.plan_key} value={pl.plan_key}>
                            {pl.name}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Akademik Koçlar">
                      {syncedPlans
                        .filter((pl) => getPlanCategory(pl) === 'coach')
                        .map((pl) => (
                          <option key={pl.plan_key} value={pl.plan_key}>
                            {pl.name}
                          </option>
                        ))}
                    </optgroup>
                  </select>

                  <div className="grid grid-cols-2 gap-2 items-center">
                    <select
                      value={assignBillingPeriod}
                      onChange={(e) => setAssignBillingPeriod(e.target.value as BillingPeriod)}
                      disabled={assignPlanKey === 'student_free' || assignPlanKey === 'coach_free'}
                      className="rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] bg-white disabled:bg-[#F9FAFB] focus:outline-none focus:border-[#0F766E]"
                    >
                      <option value="free">Free (Süresiz)</option>
                      <option value="monthly">Tek Seferlik (1 Ay)</option>
                      <option value="3m">3 Aylık (%10 İndirim)</option>
                      <option value="6m">6 Aylık (%15 İndirim)</option>
                      <option value="12m">12 Aylık (%20 İndirim)</option>
                    </select>
                    <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[11px] text-[#6B7280] tabular-nums">
                      {(() => {
                        if (
                          assignBillingPeriod === 'free' ||
                          assignPlanKey === 'student_free' ||
                          assignPlanKey === 'coach_free'
                        ) {
                          return 'Süresiz Free';
                        }
                        const months = getTermMonthsFromBillingPeriod(assignBillingPeriod) || 3;
                        const existingSub = allSubscriptions.find(
                          (s) => s.user_id === selectedUser.id
                        );
                        const hasActivePaid =
                          Boolean(existingSub?.expires_at) &&
                          existingSub?.status === 'active' &&
                          existingSub.plan_key !== 'student_free' &&
                          existingSub.plan_key !== 'coach_free' &&
                          new Date(existingSub.expires_at as string).getTime() > Date.now();
                        const baseDate = hasActivePaid
                          ? new Date(existingSub!.expires_at as string)
                          : new Date();
                        const projected = addCalendarMonths(baseDate, months);
                        return `Bitiş: ${projected.toLocaleDateString('tr-TR')}`;
                      })()}
                    </div>
                  </div>

                  {assignPlanKey === 'coaching_box' && (
                    <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] space-y-2">
                      <div className="text-[11px] font-bold text-[#0F766E]">
                        Koçluk Kutusu Alan &amp; Kargo Adresi
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {COACHING_BOX_FIELD_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAssignBoxField(opt.id)}
                            className={`py-1.5 rounded-lg text-[11px] font-bold border transition ${
                              assignBoxField === opt.id
                                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                : 'bg-white text-[#111827] border-[#E5E7EB]'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={assignBoxAddress}
                        onChange={(e) => setAssignBoxAddress(e.target.value)}
                        placeholder="Kargo teslimat adresi (opsiyonel)"
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={assignReason}
                    onChange={(e) => setAssignReason(e.target.value)}
                    placeholder="Manuel atama açıklaması (Zorunlu)..."
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />

                  <button
                    type="button"
                    disabled={busyKey === 'assign-plan'}
                    onClick={() => void handleAssignManualPlan()}
                    className="w-full py-2.5 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-bold text-xs transition"
                  >
                    {busyKey === 'assign-plan' ? 'Atanıyor...' : 'Paketi Manuel Ata'}
                  </button>
                </div>

                {/* Temporary User Feature Override */}
                <div className="pt-4 border-t border-[#E5E7EB] space-y-3 text-xs">
                  <div className="font-bold text-[#111827] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                    Geçici Özellik Yetkisi (Override)
                  </div>

                  <select
                    value={overrideFeatureKey}
                    onChange={(e) => setOverrideFeatureKey(e.target.value as FeatureKey)}
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    {(Object.keys(FEATURE_METADATA) as FeatureKey[])
                      .filter((fk) => FEATURE_METADATA[fk].role === selectedUser.role)
                      .map((fk) => (
                        <option key={fk} value={fk}>
                          {FEATURE_METADATA[fk].title}
                        </option>
                      ))}
                  </select>

                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={overrideEnabled ? 'allow' : 'deny'}
                      onChange={(e) => setOverrideEnabled(e.target.value === 'allow')}
                      className="rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                    >
                      <option value="allow">Aç (Yetki Ver)</option>
                      <option value="deny">Kısıtla</option>
                    </select>
                    <select
                      value={overrideDurationDays}
                      onChange={(e) =>
                        setOverrideDurationDays(e.target.value as '7' | '30' | '90' | 'forever')
                      }
                      className="rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                    >
                      <option value="7">7 Gün</option>
                      <option value="30">30 Gün</option>
                      <option value="90">90 Gün</option>
                      <option value="forever">Süresiz</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={overrideLimitValue}
                      onChange={(e) => setOverrideLimitValue(e.target.value)}
                      placeholder="Özel limit"
                      className="rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>

                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Override gerekçesi (Zorunlu)..."
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />

                  <button
                    type="button"
                    disabled={busyKey === 'save-override'}
                    onClick={() => void handleSaveUserOverride()}
                    className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition"
                  >
                    {busyKey === 'save-override' ? 'Kaydediliyor...' : 'Geçici Yetki Tanımla'}
                  </button>

                  {(() => {
                    const userOvrs = allFeatureOverrides.filter((o) => o.user_id === selectedUser.id);
                    if (userOvrs.length === 0) return null;
                    return (
                      <div className="space-y-1.5 pt-1">
                        {userOvrs.map((ovr) => (
                          <div
                            key={`${ovr.user_id}-${ovr.feature_key}`}
                            className="p-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[11px] text-[#111827] truncate">
                                {FEATURE_METADATA[ovr.feature_key]?.title || ovr.feature_key}
                              </div>
                              <div className="text-[10px] text-[#6B7280] truncate">
                                {ovr.enabled ? 'Açık' : 'Kısıtlı'}
                                {typeof ovr.limit_value === 'number' ? ` · Limit: ${ovr.limit_value}` : ''} ·{' '}
                                {ovr.expires_at
                                  ? `Bitiş: ${new Date(ovr.expires_at).toLocaleDateString('tr-TR')}`
                                  : 'Süresiz'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busyKey === `revoke-ovr-${ovr.feature_key}`}
                              onClick={() => void handleRevokeUserOverride(ovr)}
                              className="px-2 py-1 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-[10px] font-bold shrink-0"
                            >
                              Kaldır
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Manual Sword & Shield Grant Override for Student Card */}
                {selectedUser.role === 'student' && (() => {
                  const gwNorm = normalizeGameWorldConfig(gameWorldConfig);
                  const eqItems = mergeCharacterCatalog(
                    gwNorm.characterCatalog,
                    gwNorm.deletedEquipmentIds
                  ).filter(
                    (i) => (i.slot === 'weapon' || i.slot === 'shield') && i.visualVariant !== 'none'
                  );
                  const currentGrants = gwNorm.manualEquipmentGrants?.[selectedUser.id] || [];
                  const toggleGrant = async (itemId: string) => {
                    setBusyKey(`eq-grant-${itemId}`);
                    try {
                      const nextSet = new Set(currentGrants);
                      if (nextSet.has(itemId)) nextSet.delete(itemId);
                      else nextSet.add(itemId);
                      const nextGrantsMap: Record<string, string[]> = {
                        ...(gwNorm.manualEquipmentGrants || {}),
                      };
                      if (nextSet.size === 0) delete nextGrantsMap[selectedUser.id];
                      else nextGrantsMap[selectedUser.id] = Array.from(nextSet);
                      const nextGw = {
                        ...gwNorm,
                        manualEquipmentGrants: nextGrantsMap,
                      };
                      const res = await saveGameWorldConfigByAdmin({
                        actorId,
                        actorEmail,
                        actorName,
                        previousConfig: gwNorm,
                        nextConfig: nextGw,
                        reason: `${selectedUser.full_name} için manuel Kılıç/Kalkan yetkisi güncellendi.`,
                        changedSectionLabels: ['Manuel Kılıç & Kalkan Yetkisi'],
                      });
                      const { data: sess } = await supabase.auth.getSession();
                      if (sess?.session?.access_token) {
                        await fetch('/api/equipment/catalog', {
                          method: 'PUT',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${sess.session.access_token}`,
                          },
                          body: JSON.stringify({
                            items: eqItems,
                            deletedEquipmentIds: gwNorm.deletedEquipmentIds || [],
                            manualEquipmentGrants: nextGrantsMap,
                          }),
                        }).catch(() => {});
                      }
                      if (res.ok) {
                        await onRefreshCommercial();
                        setFeedback({
                          type: 'success',
                          text: `${selectedUser.full_name} için manuel ekipman yetkisi güncellendi.`,
                        });
                      } else {
                        setFeedback({
                          type: 'error',
                          text: res.error || 'Ekipman yetkisi güncellenemedi.',
                        });
                      }
                    } finally {
                      setBusyKey(null);
                    }
                  };
                  return (
                    <div className="pt-3 border-t border-[#F3F4F6] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#111827] flex items-center gap-1.5">
                          <Swords className="w-3.5 h-3.5 text-[#D97706]" />
                          Manuel Kılıç &amp; Kalkan Yetkisi
                        </span>
                        <span className="text-[10px] font-bold text-[#0F766E]">
                          {currentGrants.length} Açık
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 max-h-48 overflow-y-auto">
                        {eqItems.map((eq) => {
                          const isGranted = currentGrants.includes(eq.id);
                          return (
                            <button
                              key={eq.id}
                              type="button"
                              disabled={busyKey === `eq-grant-${eq.id}`}
                              onClick={() => void toggleGrant(eq.id)}
                              className={`px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 text-[11px] transition ${
                                isGranted
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                                  : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#374151] hover:border-[#0F766E]/50'
                              }`}
                            >
                              <span className="truncate">{eq.name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                                  isGranted
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {isGranted ? 'Geri Al' : 'Kilidi Aç'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODULE 3: PAKET VE HİZMET YÖNETİMİ + LEGACY PLAN CATALOG & ENTITLEMENT MATRIX */}
      {activeModule === 'plans' && (
        <div className="space-y-6">
          {/* Dynamic Modular Commercial Catalog Editor */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E] uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>PAKET VE HİZMET YÖNETİMİ · v{catalogDraft.version}</span>
                </div>
                <h3 className="text-lg font-extrabold text-[#111827] mt-1">
                  Modüler Paket, Eklenti, Özel Ders ve &ldquo;Sınava Kadar&rdquo; Fiyat Motoru
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Buradan yapılan tüm fiyat, eklenti, dönem indirimi ve sınav tarihi değişiklikleri anında kayıt sihirbazına ve Paketlerim ekranına yansır; geçmiş sipariş tutarları değişmez.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCatalogDraft(normalizeCommercialServiceCatalog(DEFAULT_COMMERCIAL_SERVICE_CATALOG));
                    setCatalogDirty(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] hover:border-[#0F766E] text-xs font-semibold text-[#111827] transition"
                >
                  Varsayılanlara Dön
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'save-commercial-catalog'}
                  onClick={() => void handleSaveCommercialCatalog()}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-bold transition"
                >
                  {busyKey === 'save-commercial-catalog'
                    ? 'Yayınlanıyor...'
                    : 'Kataloğu Yayınla'}
                </button>
              </div>
            </div>

            {/* Base Plans */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#6B7280]">
                Ana Paketler (Aylık Fiyatlar)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {catalogDraft.basePlans.map((bp, idx) => (
                  <div
                    key={bp.id}
                    className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-[#0F766E] uppercase">
                        {bp.id}
                      </span>
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1 font-semibold text-[#111827]">
                          <input
                            type="checkbox"
                            checked={bp.active}
                            onChange={(e) => {
                              setCatalogDirty(true);
                              setCatalogDraft((prev) => ({
                                ...prev,
                                basePlans: prev.basePlans.map((item, i) =>
                                  i === idx ? { ...item, active: e.target.checked } : item
                                ),
                              }));
                            }}
                            className="accent-[#0F766E]"
                          />
                          Aktif
                        </label>
                        <label className="inline-flex items-center gap-1 font-semibold text-[#111827]">
                          <input
                            type="checkbox"
                            checked={bp.visible}
                            onChange={(e) => {
                              setCatalogDirty(true);
                              setCatalogDraft((prev) => ({
                                ...prev,
                                basePlans: prev.basePlans.map((item, i) =>
                                  i === idx ? { ...item, visible: e.target.checked } : item
                                ),
                              }));
                            }}
                            className="accent-[#0F766E]"
                          />
                          Görünür
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                        Paket Adı
                      </label>
                      <input
                        type="text"
                        value={bp.name}
                        onChange={(e) => {
                          setCatalogDirty(true);
                          setCatalogDraft((prev) => ({
                            ...prev,
                            basePlans: prev.basePlans.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            ),
                          }));
                        }}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold text-[#111827]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                          Aylık Fiyat (₺)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={bp.monthlyPriceTry}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setCatalogDraft((prev) => ({
                              ...prev,
                              basePlans: prev.basePlans.map((item, i) =>
                                i === idx ? { ...item, monthlyPriceTry: v } : item
                              ),
                            }));
                          }}
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold tabular-nums text-[#111827]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                          Kampanya Etiketi
                        </label>
                        <input
                          type="text"
                          value={bp.badgeLabel || ''}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            setCatalogDraft((prev) => ({
                              ...prev,
                              basePlans: prev.basePlans.map((item, i) =>
                                i === idx ? { ...item, badgeLabel: e.target.value } : item
                              ),
                            }));
                          }}
                          placeholder="Örn: En Avantajlı"
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Addons */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#6B7280]">
                Modüler Eklentiler & Birebir Özel Ders Paketleri
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {catalogDraft.addons.map((addon, idx) => (
                  <div
                    key={addon.id}
                    className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-[#0F766E] uppercase">
                        {addon.id}
                      </span>
                      <label className="inline-flex items-center gap-1 font-semibold text-[#111827]">
                        <input
                          type="checkbox"
                          checked={addon.active}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            setCatalogDraft((prev) => ({
                              ...prev,
                              addons: prev.addons.map((item, i) =>
                                i === idx ? { ...item, active: e.target.checked } : item
                              ),
                            }));
                          }}
                          className="accent-[#0F766E]"
                        />
                        Aktif
                      </label>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                        Eklenti Adı
                      </label>
                      <input
                        type="text"
                        value={addon.name}
                        onChange={(e) => {
                          setCatalogDirty(true);
                          setCatalogDraft((prev) => ({
                            ...prev,
                            addons: prev.addons.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            ),
                          }));
                        }}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold text-[#111827]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                          Aylık Ek (₺)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={addon.monthlyPriceTry}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setCatalogDraft((prev) => ({
                              ...prev,
                              addons: prev.addons.map((item, i) =>
                                i === idx ? { ...item, monthlyPriceTry: v } : item
                              ),
                            }));
                          }}
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold tabular-nums text-[#111827]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">
                          Aylık Ders Kredisi
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={addon.tutoringLessonsPerMonth}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setCatalogDraft((prev) => ({
                              ...prev,
                              addons: prev.addons.map((item, i) =>
                                i === idx ? { ...item, tutoringLessonsPerMonth: v } : item
                              ),
                            }));
                          }}
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold tabular-nums text-[#111827]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Period Discounts & Exam Target Dates */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3 text-xs">
                <h4 className="font-extrabold text-[#111827]">Dönem İndirim Oranları (%)</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {catalogDraft.periodRules.map((rule, idx) => (
                    <div key={rule.term} className="p-2.5 rounded-xl bg-white border border-[#E5E7EB] space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[11px] text-[#111827]">{rule.label}</span>
                        <input
                          type="checkbox"
                          checked={rule.active}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            setCatalogDraft((prev) => ({
                              ...prev,
                              periodRules: prev.periodRules.map((r, i) =>
                                i === idx ? { ...r, active: e.target.checked } : r
                              ),
                            }));
                          }}
                          className="accent-[#0F766E]"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-[#6B7280]">%</span>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={rule.discountPercent}
                          onChange={(e) => {
                            setCatalogDirty(true);
                            const v = Math.min(60, Math.max(0, Number(e.target.value) || 0));
                            setCatalogDraft((prev) => ({
                              ...prev,
                              periodRules: prev.periodRules.map((r, i) =>
                                i === idx ? { ...r, discountPercent: v } : r
                              ),
                            }));
                          }}
                          className="w-full rounded-lg border border-[#E5E7EB] px-2 py-1 text-xs font-bold tabular-nums"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3 text-xs">
                <h4 className="font-extrabold text-[#111827]">
                  &ldquo;Sınava Kadar&rdquo; Hedef Sınav Tarihleri
                </h4>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['YKS', 'LGS', 'KPSS'] as const).map((ex) => (
                    <div key={ex}>
                      <label className="block text-[11px] font-bold text-[#6B7280] mb-1">
                        {ex} Tarihi
                      </label>
                      <input
                        type="date"
                        value={catalogDraft.examTargetDates[ex]}
                        onChange={(e) => {
                          setCatalogDirty(true);
                          setCatalogDraft((prev) => ({
                            ...prev,
                            examTargetDates: {
                              ...prev.examTargetDates,
                              [ex]: e.target.value,
                            },
                          }));
                        }}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs text-[#111827]"
                      />
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={catalogSaveReason}
                  onChange={(e) => setCatalogSaveReason(e.target.value)}
                  placeholder="Değişiklik notu / kampanya açıklaması (Audit Log için)..."
                  className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827]"
                />
              </div>
            </div>
          </div>

          {/* Tutoring Credits Management Panel */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-5">
            <div>
              <h3 className="text-lg font-extrabold text-[#111827]">
                Özel Ders Kredisi &amp; 50 dk Seans Defteri Yönetimi
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Öğrencilere özel ders kredisi tanımlayın veya tamamlanan 1×50 dk birebir dersi bakiyeden atomik olarak düşün (bakiye 0&apos;ın altına inemez).
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form
                onSubmit={handleTutoringWalletAction}
                className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3 text-xs"
              >
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTutorActionMode('deduct')}
                    className={`py-2 rounded-xl font-bold border transition ${
                      tutorActionMode === 'deduct'
                        ? 'bg-[#111827] text-white border-[#111827]'
                        : 'bg-white text-[#6B7280] border-[#E5E7EB]'
                    }`}
                  >
                    İşlenen Dersi Düş (-1 Kredi)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTutorActionMode('grant')}
                    className={`py-2 rounded-xl font-bold border transition ${
                      tutorActionMode === 'grant'
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-white text-[#6B7280] border-[#E5E7EB]'
                    }`}
                  >
                    Ders Kredisi Tanımla (+)
                  </button>
                </div>

                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Öğrenci</label>
                  <select
                    value={tutorStudentId}
                    onChange={(e) => setTutorStudentId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827]"
                  >
                    <option value="">Öğrenci seçiniz...</option>
                    {allProfiles
                      .filter((p) => p.role === 'student')
                      .map((st) => {
                        const w = tutoringWallets.find((tw) => tw.student_id === st.id);
                        return (
                          <option key={st.id} value={st.id}>
                            {st.full_name} ({st.email}) · Kalan: {w?.remaining_credits ?? 0} ders
                          </option>
                        );
                      })}
                  </select>
                </div>

                {tutorActionMode === 'deduct' ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-[#111827] mb-1">Branş / Ders</label>
                        <input
                          type="text"
                          required
                          value={tutorSubject}
                          onChange={(e) => setTutorSubject(e.target.value)}
                          placeholder="Örn: Matematik"
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#111827] mb-1">Ders Tarihi</label>
                        <input
                          type="date"
                          required
                          value={tutorSessionDate}
                          onChange={(e) => setTutorSessionDate(e.target.value)}
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-[#111827] mb-1">Öğretmen / Koç</label>
                        <input
                          type="text"
                          value={tutorCoachName}
                          onChange={(e) => setTutorCoachName(e.target.value)}
                          placeholder="Öğretmen Adı"
                          className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#111827] mb-1">Konu &amp; Düşülecek Kredi</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={tutorTopic}
                            onChange={(e) => setTutorTopic(e.target.value)}
                            placeholder="Konu..."
                            className="flex-1 min-w-0 rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs"
                          />
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={tutorCreditsAmount}
                            onChange={(e) => setTutorCreditsAmount(e.target.value)}
                            className="w-16 rounded-xl border border-[#E5E7EB] bg-white px-2 py-2 text-xs font-bold text-center"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">
                      Tanımlanacak 50 dk Ders Kredisi Adedi
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={tutorCreditsAmount}
                      onChange={(e) => setTutorCreditsAmount(e.target.value)}
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold tabular-nums"
                    />
                  </div>
                )}

                <input
                  type="text"
                  value={tutorNotes}
                  onChange={(e) => setTutorNotes(e.target.value)}
                  placeholder={
                    tutorActionMode === 'grant'
                      ? 'Kredi tanımlama gerekçesi...'
                      : 'Seans notu (opsiyonel)...'
                  }
                  className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs"
                />

                <button
                  type="submit"
                  disabled={busyKey === 'tutor-action'}
                  className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition"
                >
                  {busyKey === 'tutor-action'
                    ? 'İşleniyor...'
                    : tutorActionMode === 'grant'
                    ? 'Özel Ders Kredisi Ekle'
                    : '50 dk Dersi Onayla & Krediden Düş'}
                </button>
              </form>

              <div className="space-y-3 text-xs">
                <div className="font-bold text-[#111827]">
                  Aktif Özel Ders Bakiyeleri ({tutoringWallets.length})
                </div>
                {tutoringWallets.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-[#F9FAFB] border border-dashed border-[#E5E7EB] text-[#6B7280]">
                    Henüz özel ders bakiyesi olan öğrenci kaydı bulunmuyor.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {tutoringWallets.map((w) => (
                      <div
                        key={w.student_id}
                        className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#111827] truncate">
                            {w.student_name || w.student_id}
                          </div>
                          <div className="text-[11px] text-[#6B7280] truncate">
                            {w.active_bundle_label || `${w.monthly_allowance}×50 dk/ay`} · Kullanılan: {w.used_credits} / {w.total_credits}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] font-extrabold tabular-nums shrink-0">
                          Kalan: {w.remaining_credits}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {tutoringLogs.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[#E5E7EB]">
                    <div className="font-bold text-[#111827]">Son İşlenen Özel Dersler</div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {tutoringLogs.slice(0, 8).map((log) => (
                        <div
                          key={log.id}
                          className="p-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#111827] truncate">
                              {log.student_name || 'Öğrenci'} · {log.subject}
                              {log.topic ? ` (${log.topic})` : ''}
                            </div>
                            <div className="text-[10px] text-[#6B7280]">
                              {log.session_date} · {log.duration_minutes} dk · {log.coach_name}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-[#DC2626] shrink-0">
                            -{log.credits_deducted} kredi
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Categorized Synchronized Plan Editor (Synced 1:1 with Landing Page) */}
          {(
            [
              {
                cat: 'coaching_box' as PlanCategory,
                title: 'Birebir Koçluk & Mahfaza Koçluk Kutusu (Amiral Paketler)',
                subtitle:
                  'Burada yaptığınız fiyat veya açıklama değişiklikleri Ana Sayfa 1. sekmesiyle anında senkronize olur.',
              },
              {
                cat: 'digital_student' as PlanCategory,
                title: 'Dijital Panel (Öğrenci) Paketleri',
                subtitle: 'Free, Plus, Pro ve Elite dijital öğrenci paketleri.',
              },
              {
                cat: 'coach' as PlanCategory,
                title: 'Akademik Koç Paketleri',
                subtitle: 'Koç Free, Başlangıç, Profesyonel ve Kurumsal paketleri.',
              },
            ] as const
          ).map((group) => {
            const groupPlans = syncedPlans
              .filter((p) => getPlanCategory(p) === group.cat)
              .sort((a, b) => a.sort_order - b.sort_order);
            if (groupPlans.length === 0) return null;
            return (
              <div key={group.cat} className="space-y-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#111827]">{group.title}</h3>
                  <p className="text-xs text-[#6B7280]">{group.subtitle}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {groupPlans.map((plan) => {
                    const draft = getPlanDraft(plan);
                    return (
                      <div
                        key={plan.plan_key}
                        className={`bg-white rounded-3xl border p-5 space-y-4 ${
                          plan.plan_key === 'coaching_box'
                            ? 'border-[#0F766E]/60'
                            : 'border-[#E5E7EB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                              {group.cat === 'coaching_box'
                                ? 'Amiral Paket'
                                : plan.role_target === 'coach'
                                ? 'Koç Paketi'
                                : 'Öğrenci Dijital'}{' '}
                              · {plan.plan_key}
                            </span>
                            <input
                              type="text"
                              value={draft.name}
                              onChange={(e) =>
                                updatePlanDraft(plan.plan_key, { name: e.target.value }, plan)
                              }
                              className="block w-full font-extrabold text-base text-[#111827] border-b border-transparent focus:border-[#0F766E] focus:outline-none mt-0.5"
                            />
                          </div>
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] shrink-0">
                            <input
                              type="checkbox"
                              checked={draft.active}
                              onChange={(e) =>
                                updatePlanDraft(plan.plan_key, { active: e.target.checked }, plan)
                              }
                              className="accent-[#0F766E]"
                            />
                            Aktif
                          </label>
                        </div>

                        <input
                          type="text"
                          value={draft.tagline}
                          onChange={(e) =>
                            updatePlanDraft(plan.plan_key, { tagline: e.target.value }, plan)
                          }
                          placeholder="Paket alt başlığı..."
                          className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                        />

                        {/* Rozet & Sıralama */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <div className="sm:col-span-2">
                            <label className="block text-[#6B7280] font-semibold mb-1">
                              Öne Çıkan Rozet (Opsiyonel)
                            </label>
                            <input
                              type="text"
                              value={draft.badge_label ?? ''}
                              onChange={(e) =>
                                updatePlanDraft(
                                  plan.plan_key,
                                  { badge_label: e.target.value || null },
                                  plan
                                )
                              }
                              placeholder="Örn: EN ÇOK TERCİH EDİLEN"
                              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                            />
                          </div>
                          <div>
                            <label className="block text-[#6B7280] font-semibold mb-1">
                              Görüntüleme Sırası
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={draft.sort_order ?? 1}
                              onChange={(e) =>
                                updatePlanDraft(
                                  plan.plan_key,
                                  { sort_order: Number(e.target.value) || 1 },
                                  plan
                                )
                              }
                              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                            />
                          </div>
                        </div>

                        {/* Dönem İndirim Oranları (%) — Aylık Liste Fiyatı veya İndirim Değişince Otomatik Hesaplar */}
                        {plan.plan_key !== 'student_free' && plan.plan_key !== 'coach_free' && (
                          <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-3 space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0F172A]">
                                Otomatik Dönem İndirim Oranları (%)
                              </span>
                              <span className="text-[10px] font-semibold text-[#0F766E]">
                                Liste fiyatı veya oran değişince dönem toplamları güncellenir
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              {(
                                [
                                  { term: 3 as BillingTermMonths, field: 'discount_3m_pct' as const, fallback: 10 },
                                  { term: 6 as BillingTermMonths, field: 'discount_6m_pct' as const, fallback: 15 },
                                  { term: 12 as BillingTermMonths, field: 'discount_12m_pct' as const, fallback: 20 },
                                ] as const
                              ).map(({ term, field, fallback }) => {
                                const pctVal =
                                  draft[field] !== undefined && draft[field] !== null
                                    ? Number(draft[field])
                                    : fallback;
                                return (
                                  <div key={field}>
                                    <label className="block text-[11px] text-[#64748B] font-semibold mb-1">
                                      {term} Ay İndirim (%)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={90}
                                      step="1"
                                      value={pctVal}
                                      onChange={(e) => {
                                        const nextPct = Math.min(90, Math.max(0, Number(e.target.value) || 0));
                                        const monthlyBase = Number(
                                          getPlanPriceForTerm(draft, 1) ?? draft.monthly_price ?? 0
                                        );
                                        const calc = calculateDynamicPeriodPricing(
                                          monthlyBase,
                                          term,
                                          nextPct / 100
                                        );
                                        const patch: Partial<SubscriptionPlan> =
                                          term === 3
                                            ? { discount_3m_pct: nextPct, price_3m: calc.finalPeriodPrice }
                                            : term === 6
                                            ? { discount_6m_pct: nextPct, price_6m: calc.finalPeriodPrice }
                                            : {
                                                discount_12m_pct: nextPct,
                                                price_12m: calc.finalPeriodPrice,
                                                yearly_price: calc.finalPeriodPrice,
                                              };
                                        updatePlanDraft(plan.plan_key, patch, plan);
                                      }}
                                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                          {(BILLING_TERM_OPTIONS as BillingTermMonths[]).map((term) => {
                            const val = getPlanPriceForTerm(draft, term);
                            const bd = getPlanTermPricingBreakdown(draft, term);
                            return (
                              <div key={term} className="space-y-1">
                                <label className="block text-[#6B7280] font-semibold">
                                  {term === 1 ? '1 Ay Liste (₺)' : `${term} Ay Toplam (₺)`}
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="1"
                                  disabled={
                                    plan.plan_key === 'student_free' ||
                                    plan.plan_key === 'coach_free'
                                  }
                                  value={val ?? ''}
                                  placeholder="0"
                                  onChange={(e) => {
                                    const nextPrice =
                                      e.target.value === '' ? null : Number(e.target.value);
                                    if (term === 1) {
                                      const d3 = Number(draft.discount_3m_pct ?? 10) / 100;
                                      const d6 = Number(draft.discount_6m_pct ?? 15) / 100;
                                      const d12 = Number(draft.discount_12m_pct ?? 20) / 100;
                                      const p3 =
                                        nextPrice !== null && nextPrice > 0
                                          ? calculateDynamicPeriodPricing(nextPrice, 3, d3).finalPeriodPrice
                                          : null;
                                      const p6 =
                                        nextPrice !== null && nextPrice > 0
                                          ? calculateDynamicPeriodPricing(nextPrice, 6, d6).finalPeriodPrice
                                          : null;
                                      const p12 =
                                        nextPrice !== null && nextPrice > 0
                                          ? calculateDynamicPeriodPricing(nextPrice, 12, d12).finalPeriodPrice
                                          : null;
                                      updatePlanDraft(
                                        plan.plan_key,
                                        {
                                          price_1m: nextPrice,
                                          monthly_price: nextPrice,
                                          price_3m: p3,
                                          price_6m: p6,
                                          price_12m: p12,
                                          yearly_price: p12,
                                        },
                                        plan
                                      );
                                      return;
                                    }
                                    const patch: Partial<SubscriptionPlan> =
                                      term === 3
                                        ? { price_3m: nextPrice }
                                        : term === 6
                                        ? { price_6m: nextPrice }
                                        : { price_12m: nextPrice, yearly_price: nextPrice };
                                    updatePlanDraft(plan.plan_key, patch, plan);
                                  }}
                                  className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] tabular-nums disabled:bg-[#F9FAFB] focus:outline-none focus:border-[#0F766E]"
                                />
                                {!bd.isFree && bd.effectiveMonthlyPrice !== null && (
                                  <div className="text-[10px] text-[#0F766E] font-semibold tabular-nums leading-snug">
                                    <div>{formatPlanPrice(bd.effectiveMonthlyPrice)}/ay</div>
                                    {term > 1 && bd.discountAmount > 0 && (
                                      <div className="text-[#047857]">
                                        %{bd.discountPercent} · {formatPlanPrice(bd.discountAmount)} avantaj
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Paket Özellik Maddeleri (Her Satır Bir Madde) */}
                        <div className="space-y-1 text-xs">
                          <label className="block text-[#6B7280] font-semibold">
                            Paket Özellik Maddeleri (Her satır bir madde)
                          </label>
                          <textarea
                            rows={4}
                            value={(draft.features || []).join('\n')}
                            onChange={(e) => {
                              const nextLines = e.target.value.split('\n');
                              updatePlanDraft(plan.plan_key, { features: nextLines }, plan);
                            }}
                            placeholder="Her satıra bir özellik yazın (Örn: Mahfaza Topluluk Erişimi)..."
                            className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] leading-relaxed focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          {plan.role_target === 'coach' && (
                            <div>
                              <label className="block text-[#6B7280] mb-1">Max Öğrenci</label>
                              <input
                                type="number"
                                value={draft.max_students ?? ''}
                                onChange={(e) =>
                                  updatePlanDraft(
                                    plan.plan_key,
                                    {
                                      max_students:
                                        e.target.value === '' ? null : Number(e.target.value),
                                    },
                                    plan
                                  )
                                }
                                className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                              />
                            </div>
                          )}
                          <div>
                            <label className="block text-[#6B7280] mb-1">Görev Limiti</label>
                            <input
                              type="number"
                              value={draft.task_limit ?? ''}
                              placeholder="Sınırsız"
                              onChange={(e) =>
                                updatePlanDraft(
                                  plan.plan_key,
                                  {
                                    task_limit:
                                      e.target.value === '' ? null : Number(e.target.value),
                                  },
                                  plan
                                )
                              }
                              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                            />
                          </div>
                          <div>
                            <label className="block text-[#6B7280] mb-1">Deneme Limiti</label>
                            <input
                              type="number"
                              value={draft.exam_limit ?? ''}
                              placeholder="Sınırsız"
                              onChange={(e) =>
                                updatePlanDraft(
                                  plan.plan_key,
                                  {
                                    exam_limit:
                                      e.target.value === '' ? null : Number(e.target.value),
                                  },
                                  plan
                                )
                              }
                              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                            />
                          </div>
                          <div>
                            <label className="block text-[#6B7280] mb-1">Depolama (MB)</label>
                            <input
                              type="number"
                              value={draft.proof_storage_mb ?? ''}
                              placeholder="MB"
                              onChange={(e) =>
                                updatePlanDraft(
                                  plan.plan_key,
                                  {
                                    proof_storage_mb:
                                      e.target.value === '' ? null : Number(e.target.value),
                                  },
                                  plan
                                )
                              }
                              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey === `plan-${plan.plan_key}`}
                          onClick={() => void handleSavePlan(plan)}
                          className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition"
                        >
                          {busyKey === `plan-${plan.plan_key}`
                            ? 'Kaydediliyor...'
                            : 'Paketi Kaydet & Ana Sayfayla Senkronize Et'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Live Feature Entitlement Matrix */}
          {(['student', 'coach'] as const).map((roleTarget) => {
            const rolePlans = syncedPlans.filter((p) => p.role_target === roleTarget);
            const roleFeatures = (Object.keys(FEATURE_METADATA) as FeatureKey[]).filter(
              (fk) => FEATURE_METADATA[fk].role === roleTarget
            );
            return (
              <div
                key={roleTarget}
                className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4"
              >
                <div>
                  <h3 className="text-base font-extrabold text-[#111827]">
                    {roleTarget === 'student'
                      ? 'Öğrenci Paketleri — Canlı Özellik Erişim Matrisi'
                      : 'Koç Paketleri — Canlı Özellik Erişim Matrisi'}
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Açık/Kapalı anahtarları doğrudan <code className="font-mono">subscription_entitlements</code>{' '}
                    tablosunu günceller ve geçmiş ödeme taleplerini etkilemez.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-[#6B7280] bg-[#F9FAFB]">
                        <th className="py-3 px-3 font-semibold">Özellik</th>
                        {rolePlans.map((rp) => (
                          <th key={rp.plan_key} className="py-3 px-3 text-center font-bold text-[#111827]">
                            {rp.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {roleFeatures.map((fk) => (
                        <tr key={fk} className="hover:bg-[#F9FAFB]/70">
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#111827]">
                              {FEATURE_METADATA[fk].title}
                            </div>
                            <div className="text-[11px] text-[#6B7280]">{fk}</div>
                          </td>
                          {rolePlans.map((rp) => {
                            const ent =
                              entitlements.find(
                                (e) => e.plan_key === rp.plan_key && e.feature_key === fk
                              ) ||
                              DEFAULT_ENTITLEMENTS.find(
                                (e) => e.plan_key === rp.plan_key && e.feature_key === fk
                              );
                            const enabled = Boolean(ent?.enabled);
                            const opKey = `ent-${rp.plan_key}-${fk}`;
                            return (
                              <td key={rp.plan_key} className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  disabled={busyKey === opKey}
                                  onClick={() =>
                                    void handleToggleEntitlement(
                                      rp.plan_key,
                                      fk,
                                      !enabled,
                                      ent?.limit_value ?? null
                                    )
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition whitespace-nowrap ${
                                    enabled
                                      ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4] hover:bg-[#99F6E4]/60'
                                      : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB] hover:border-[#0F766E]'
                                  }`}
                                >
                                  {busyKey === opKey
                                    ? '...'
                                    : enabled
                                    ? 'Açık'
                                    : 'Kapalı'}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODULE 3B: KOÇLUK KUTUSU & KARGO TAKİBİ */}
      {activeModule === 'coaching-box' && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white p-5 rounded-2xl border border-[#E5E7EB]">
              <div className="text-xs text-[#6B7280]">Toplam Kutu Öğrencisi</div>
              <div className="text-2xl font-extrabold text-[#111827] mt-1">
                {resolvedBoxOrders.length}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Aktif kutu &amp; gönderi kaydı</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-[#FDE68A]">
              <div className="text-xs text-[#B45309] font-semibold">Hazırlanıyor</div>
              <div className="text-2xl font-extrabold text-[#D97706] mt-1">
                {resolvedBoxOrders.filter((o) => o.shipment_status === 'preparing').length}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Paketleme sırasındaki kutular</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-[#BFDBFE]">
              <div className="text-xs text-[#1D4ED8] font-semibold">Kargolandı</div>
              <div className="text-2xl font-extrabold text-[#1D4ED8] mt-1">
                {resolvedBoxOrders.filter((o) => o.shipment_status === 'shipped').length}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Kargoya teslim edilenler</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-[#99F6E4]">
              <div className="text-xs text-[#0F766E] font-semibold">Teslim Edildi</div>
              <div className="text-2xl font-extrabold text-[#0F766E] mt-1">
                {resolvedBoxOrders.filter((o) => o.shipment_status === 'delivered').length}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">Öğrenciye ulaşan kutular</div>
            </div>
          </div>

          {/* Quick Add Monthly Box Order */}
          <form
            onSubmit={handleCreateBoxOrder}
            className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-sm font-extrabold text-[#111827]">
                Yeni Aylık Koçluk Kutusu Kargo Kaydı Ekle
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <select
                value={newBoxStudentId}
                onChange={(e) => setNewBoxStudentId(e.target.value)}
                className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-[#111827] focus:border-[#0F766E] focus:outline-none"
              >
                <option value="">Öğrenci seçiniz...</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} ({st.email})
                  </option>
                ))}
              </select>
              <select
                value={newBoxField}
                onChange={(e) => setNewBoxField(e.target.value as CoachingBoxField)}
                className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-[#111827] font-semibold focus:border-[#0F766E] focus:outline-none"
              >
                {COACHING_BOX_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="month"
                value={newBoxMonth}
                onChange={(e) => setNewBoxMonth(e.target.value)}
                className="rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:border-[#0F766E] focus:outline-none"
              />
              <input
                type="text"
                value={newBoxAddress}
                onChange={(e) => setNewBoxAddress(e.target.value)}
                placeholder="Teslimat adresi..."
                className="rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:border-[#0F766E] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyKey === 'create-box-order'}
                className="py-2.5 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold transition"
              >
                {busyKey === 'create-box-order' ? 'Ekleniyor...' : 'Kargo Kaydı Ekle'}
              </button>
            </div>
          </form>

          {/* Filter & Cargo List */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
                  <Truck className="w-5 h-5 text-[#0F766E]" />
                  <span>Aylık Koçluk Kutusu Kargo Takip Listesi</span>
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Kutu alanını (SAY/EA/SÖZ/KPSS), teslimat adresini ve kargo durumunu tek tıkla
                  güncelleyin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={boxSearch}
                    onChange={(e) => setBoxSearch(e.target.value)}
                    placeholder="Öğrenci veya adres ara..."
                    className="pl-8 pr-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <select
                  value={boxFieldFilter}
                  onChange={(e) => setBoxFieldFilter(e.target.value as 'all' | CoachingBoxField)}
                  className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-semibold text-[#111827]"
                >
                  <option value="all">Tüm Alanlar</option>
                  {COACHING_BOX_FIELD_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={boxStatusFilter}
                  onChange={(e) =>
                    setBoxStatusFilter(e.target.value as 'all' | CoachingBoxShipmentStatus)
                  }
                  className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-semibold text-[#111827]"
                >
                  <option value="all">Tüm Durumlar</option>
                  <option value="preparing">Hazırlanıyor</option>
                  <option value="shipped">Kargolandı</option>
                  <option value="delivered">Teslim Edildi</option>
                </select>
              </div>
            </div>

            {filteredBoxOrders.length === 0 ? (
              <div className="p-10 text-center rounded-2xl bg-[#F9FAFB] border border-dashed border-[#E5E7EB] text-xs text-[#6B7280]">
                Henüz filtrelere uyan Mahfaza Koçluk Kutusu kargo kaydı bulunmuyor. Öğrenciler
                Koçluk Kutusu paketini satın aldığında veya yukarıdan manuel kayıt eklendiğinde
                burada otomatik listelenir.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredBoxOrders.map((order) => {
                  const statusMeta = COACHING_BOX_STATUS_META[order.shipment_status];
                  const addrVal = boxAddressDrafts[order.id] ?? order.shipping_address ?? '';
                  const trackVal = boxTrackingDrafts[order.id] ?? order.tracking_note ?? '';
                  return (
                    <div
                      key={order.id}
                      className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-sm text-[#111827]">
                              {order.student_name}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#111827] text-white text-[10px] font-bold">
                              {order.box_field}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${statusMeta.colorCls}`}
                            >
                              {statusMeta.label}
                            </span>
                            <span className="text-[11px] font-mono text-[#6B7280]">
                              Dönem: {order.shipment_month}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6B7280] mt-0.5">
                            {order.student_email}
                          </div>
                        </div>

                        {/* One-Click Shipment Status Controls */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(['preparing', 'shipped', 'delivered'] as CoachingBoxShipmentStatus[]).map(
                            (st) => {
                              const active = order.shipment_status === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={busyKey === `box-status-${order.id}-${st}`}
                                  onClick={() => void handleUpdateBoxShipmentStatus(order, st)}
                                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                                    active
                                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                      : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#0F766E]'
                                  }`}
                                >
                                  {COACHING_BOX_STATUS_META[st].label}
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs">
                        <div className="md:col-span-2">
                          <select
                            value={order.box_field}
                            onChange={(e) =>
                              void handleSaveBoxOrderDetails(
                                order,
                                e.target.value as CoachingBoxField
                              )
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs font-bold text-[#111827]"
                          >
                            {COACHING_BOX_FIELD_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="md:col-span-6 relative">
                          <MapPin className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-2.5" />
                          <input
                            type="text"
                            value={addrVal}
                            onChange={(e) =>
                              setBoxAddressDrafts((prev) => ({
                                ...prev,
                                [order.id]: e.target.value,
                              }))
                            }
                            placeholder="Teslimat adresi giriniz..."
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#111827]"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <input
                            type="text"
                            value={trackVal}
                            onChange={(e) =>
                              setBoxTrackingDrafts((prev) => ({
                                ...prev,
                                [order.id]: e.target.value,
                              }))
                            }
                            placeholder="Kargo takip no"
                            className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#111827] font-mono"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <button
                            type="button"
                            disabled={busyKey === `box-save-${order.id}`}
                            onClick={() => void handleSaveBoxOrderDetails(order, order.box_field)}
                            className="w-full py-2 px-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-bold text-xs transition"
                          >
                            {busyKey === `box-save-${order.id}` ? 'Kaydediliyor...' : 'Bilgileri Kaydet'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 4: BANK & IBAN SETTINGS */}
      {activeModule === 'bank' && (
        <form
          onSubmit={handleSaveBankSettings}
          className="bg-white rounded-3xl border border-[#E5E7EB] p-6 max-w-2xl space-y-4"
        >
          <h3 className="text-lg font-extrabold text-[#111827]">
            Havale / EFT Banka & IBAN Ayarları
          </h3>
          <p className="text-xs text-[#6B7280]">
            Burada girilen banka bilgileri tüm kullanıcıların Paketlerim ekranında gösterilir.
            Boş bırakılırsa asla sahte IBAN gösterilmez.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Banka Adı</label>
              <input
                type="text"
                value={bankDraft.bank_name}
                onChange={(e) => {
                  setBankDirty(true);
                  setBankDraft({ ...bankDraft, bank_name: e.target.value });
                }}
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Hesap Sahibi</label>
              <input
                type="text"
                value={bankDraft.account_holder}
                onChange={(e) => {
                  setBankDirty(true);
                  setBankDraft({ ...bankDraft, account_holder: e.target.value });
                }}
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-[#111827] mb-1">IBAN</label>
            <input
              type="text"
              value={bankDraft.iban}
              onChange={(e) => {
                setBankDirty(true);
                setBankDraft({ ...bankDraft, iban: e.target.value });
              }}
              placeholder="TR..."
              className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 font-mono text-[#111827] focus:outline-none focus:border-[#0F766E]"
            />
            <div
              className={`mt-2 rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                bankDraftCheck.valid
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
              }`}
            >
              {bankDraftCheck.valid
                ? 'TR IBAN Mod-97 doğrulaması geçti — canlı Havale/EFT ve XP Paketi talepleri için aktif.'
                : bankDraftCheck.reason}
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-[#111827] mb-1">Ödeme Talimatı</label>
            <textarea
              rows={3}
              value={bankDraft.payment_instruction}
              onChange={(e) => {
                setBankDirty(true);
                setBankDraft({ ...bankDraft, payment_instruction: e.target.value });
              }}
              className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Destek E-posta</label>
              <input
                type="email"
                value={bankDraft.support_email}
                onChange={(e) => setBankDraft({ ...bankDraft, support_email: e.target.value })}
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Destek Telefon</label>
              <input
                type="text"
                value={bankDraft.support_phone}
                onChange={(e) => setBankDraft({ ...bankDraft, support_phone: e.target.value })}
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busyKey === 'save-bank'}
            className="px-6 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition"
          >
            {busyKey === 'save-bank' ? 'Kaydediliyor...' : 'Banka Ayarlarını Kaydet'}
          </button>
        </form>
      )}

      {/* MODULE 5: PAYMENT REQUESTS & RECEIPT APPROVAL */}
      {activeModule === 'payments' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#111827]">
                  Abonelik Ödeme Talepleri & Atomik Dekont Onayı
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Çift onay korumalı RPC ile güvenli onay, gerekçeli reddetme ve iade yönetimi.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  ['all', 'under_review', 'awaiting_payment', 'approved', 'rejected', 'refunded'] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPaymentStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition ${
                      paymentStatusFilter === st
                        ? 'bg-[#111827] text-white'
                        : 'bg-[#F3F4F6] text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                Seçili filtrede abonelik ödeme talebi bulunmuyor.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPayments.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#111827] text-white">
                            {req.reference_code}
                          </span>
                          <span className="text-xs font-bold text-[#111827]">
                            {req.user_name} ({req.user_email})
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] text-[#0F766E] text-[10px] font-bold uppercase">
                            {req.status}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B7280]">
                          Paket: <strong className="text-[#111827]">{req.plan_name_snapshot || req.plan_key}</strong> ·{' '}
                          {formatBillingPeriodLabel(req.billing_period, req.duration_months)} ·{' '}
                          <strong className="text-[#111827] tabular-nums">
                            {formatPlanPrice(req.amount, req.currency)}
                          </strong>
                          {(() => {
                            const months = getTermMonthsFromBillingPeriod(
                              req.billing_period,
                              req.duration_months
                            );
                            const existingSub = allSubscriptions.find((s) => s.user_id === req.user_id);
                            const hasActivePaid =
                              Boolean(existingSub?.expires_at) &&
                              existingSub?.status === 'active' &&
                              existingSub.plan_key !== 'student_free' &&
                              existingSub.plan_key !== 'coach_free' &&
                              new Date(existingSub.expires_at as string).getTime() > Date.now();
                            const baseDate = hasActivePaid
                              ? new Date(existingSub!.expires_at as string)
                              : new Date();
                            const projected =
                              months > 0 ? addCalendarMonths(baseDate, months) : null;
                            return projected ? (
                              <span className="ml-1.5 text-[11px] text-[#0F766E] font-medium">
                                · Onayda Bitiş: {projected.toLocaleDateString('tr-TR')}
                                {hasActivePaid ? ' (Mevcut sürenin üzerine eklenir)' : ''}
                              </span>
                            ) : null;
                          })()}
                          {(() => {
                            const snap = parseCommercialOrderSnapshot(req);
                            const cleanUserNote = stripOrderSnapshotFromUserNote(req.user_note);
                            return (
                              <>
                                {snap && snap.totalTutoringCredits ? (
                                  <span className="ml-1.5 px-2 py-0.5 rounded-md bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] text-[10px] font-bold">
                                    +{snap.totalTutoringCredits} Ders ({snap.lessonDurationMinutes || 50} dk)
                                  </span>
                                ) : null}
                                {cleanUserNote && ` · Kullanıcı Notu: "${cleanUserNote}"`}
                              </>
                            );
                          })()}
                        </div>
                      </div>

                      {req.receipt_path && (
                        <button
                          type="button"
                          onClick={() => void handleInspectReceipt(req.receipt_path!)}
                          className="px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F3F4F6] text-xs font-bold text-[#0F766E] inline-flex items-center gap-1.5 self-start transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Dekontu İmzalı Linkle Aç
                        </button>
                      )}
                    </div>

                    {(req.status === 'awaiting_payment' || req.status === 'under_review' || req.status === 'approved') && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#E5E7EB]">
                        <input
                          type="text"
                          value={paymentNotes[req.id] ?? req.admin_note ?? ''}
                          onChange={(e) =>
                            setPaymentNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Yönetici notu / Red veya İade gerekçesi..."
                          className="flex-1 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                        />
                        {req.status !== 'approved' && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey === `approve-${req.id}`}
                              onClick={() => void handleApprovePayment(req)}
                              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Onayla & Aktive Et
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `rejected-${req.id}`}
                              onClick={() => void handleRejectOrRefund(req, 'rejected')}
                              className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reddet
                            </button>
                          </>
                        )}
                        {req.status === 'approved' && (
                          <button
                            type="button"
                            disabled={busyKey === `refunded-${req.id}`}
                            onClick={() => void handleRejectOrRefund(req, 'refunded')}
                            className="px-4 py-2 rounded-xl bg-[#6B7280] hover:bg-[#4B5563] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            İade İşle
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* XP Top-Up Havale/EFT Orders Oversight */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#111827]">
                  XP Paketi Havale/EFT Talepleri (Koç &amp; Yönetici Denetimi)
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Atanmamış koçu olmayan öğrencilerin talepleri doğrudan buraya düşer; Süper Yönetici gerektiğinde tüm talepleri denetleyip onaylayabilir (yalnızca Harcanabilir XP yükler).
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    { id: 'pending', label: `Bekleyen (${metrics.pendingXpTopUpCount})` },
                    { id: 'unassigned', label: 'Koçu Atanmamış' },
                    { id: 'all', label: `Tümü (${allXpTopUpOrders.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setXpTopUpFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition ${
                      xpTopUpFilter === f.id
                        ? 'bg-[#111827] text-white'
                        : 'bg-[#F3F4F6] text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {!xpTopUpSchemaReady && (
              <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                `xp_topup_orders` tablosu henüz Supabase üzerinde oluşturulmamış (`supabase_xp_topup_leaderboard_security_migration.sql`).
              </div>
            )}

            {filteredXpTopUpOrders.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6B7280] bg-[#F9FAFB] rounded-2xl border border-dashed border-[#E5E7EB]">
                Seçili filtrede XP paketi talebi bulunmuyor.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredXpTopUpOrders.map((order) => {
                  const statusMeta =
                    XP_TOPUP_STATUS_META[order.status] || XP_TOPUP_STATUS_META.submitted;
                  const canProcess =
                    order.status === 'submitted' ||
                    order.status === 'under_review' ||
                    order.status === 'bank_verified';
                  const hasReceipt = Boolean(order.receipt_path || order.receipt_preview_data_url);
                  return (
                    <div
                      key={order.id}
                      className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3 text-xs"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold px-2.5 py-1 rounded-lg bg-[#111827] text-white text-[11px]">
                            {order.reference_code}
                          </span>
                          <span className="font-bold text-[#111827]">
                            {order.student_name || 'Öğrenci'}
                          </span>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusMeta.badgeClass}`}>
                            {statusMeta.label}
                          </span>
                          <span className="text-[11px] text-[#6B7280]">
                            · Koç: {order.assigned_coach_name || 'Atanmamış (Yönetici Kuyruğu)'}
                          </span>
                        </div>
                        <div className="font-extrabold text-[#111827] tabular-nums">
                          {order.package_name_snapshot} · +{order.total_xp_snapshot.toLocaleString('tr-TR')} XP ({order.amount_try_snapshot} TRY)
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280]">
                        <span>Tarih: {new Date(order.created_at).toLocaleString('tr-TR')}</span>
                        {order.transfer_reference && (
                          <span>· Havale Ref: {order.transfer_reference}</span>
                        )}
                        {order.student_note && <span>· Not: "{order.student_note}"</span>}
                        {order.rejection_reason && (
                          <span className="text-[#DC2626] font-semibold">
                            · Red: {order.rejection_reason}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {hasReceipt && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (order.receipt_preview_data_url) {
                                setAdminReceiptPreview({
                                  title: `${order.student_name || 'Öğrenci'} · ${order.reference_code}`,
                                  url: order.receipt_preview_data_url,
                                  mime: order.receipt_mime,
                                });
                                return;
                              }
                              const res = await getXpTopUpReceiptSignedUrl(order.receipt_path!);
                              if (!res.ok || !res.url) {
                                setFeedback({ type: 'error', text: res.error || 'Dekont açılamadı.' });
                                return;
                              }
                              setAdminReceiptPreview({
                                title: `${order.student_name || 'Öğrenci'} · ${order.reference_code}`,
                                url: res.url,
                                mime: order.receipt_mime,
                              });
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F3F4F6] text-xs font-bold text-[#0F766E] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" /> Dekontu İncele
                          </button>
                        )}
                        {order.status === 'submitted' && (
                          <button
                            type="button"
                            disabled={busyKey === `xp-review-${order.id}`}
                            onClick={async () => {
                              setBusyKey(`xp-review-${order.id}`);
                              const res = onMarkXpTopUpUnderReview
                                ? await onMarkXpTopUpUnderReview(order.id, xpTopUpNotes[order.id] || '')
                                : await markXpTopUpUnderReview(order.id, xpTopUpNotes[order.id] || '');
                              setBusyKey(null);
                              if (!res.ok) {
                                setFeedback({ type: 'error', text: res.error || 'Güncellenemedi.' });
                              } else {
                                setFeedback({ type: 'success', text: `${order.reference_code} incelemeye alındı.` });
                                await onRefreshCommercial();
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-bold text-xs"
                          >
                            İncelemeye Al
                          </button>
                        )}
                      </div>

                      {canProcess && (
                        <div className="pt-2 border-t border-[#E5E7EB] space-y-2">
                          <label className="flex items-center gap-2 font-semibold text-[#111827] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(xpTopUpBankConfirmed[order.id])}
                              onChange={(e) =>
                                setXpTopUpBankConfirmed((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 accent-[#0F766E]"
                            />
                            <span>
                              Ödeme tutarının ({order.amount_try_snapshot} TL) banka hesabına geçtiğini doğruladım
                            </span>
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={xpTopUpNotes[order.id] ?? order.review_note ?? ''}
                              onChange={(e) =>
                                setXpTopUpNotes((prev) => ({ ...prev, [order.id]: e.target.value }))
                              }
                              placeholder="Yönetici inceleme notu veya red gerekçesi..."
                              className="flex-1 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827]"
                            />
                            <button
                              type="button"
                              disabled={!xpTopUpBankConfirmed[order.id] || busyKey === `xp-approve-${order.id}`}
                              onClick={async () => {
                                setBusyKey(`xp-approve-${order.id}`);
                                const res = onApproveXpTopUpOrder
                                  ? await onApproveXpTopUpOrder(order.id, true, xpTopUpNotes[order.id] || '')
                                  : await approveXpTopUpOrderManual({
                                      orderId: order.id,
                                      bankConfirmed: true,
                                      reviewNote: xpTopUpNotes[order.id] || '',
                                    });
                                setBusyKey(null);
                                if (!res.ok) {
                                  setFeedback({ type: 'error', text: res.error || 'Onaylanamadı.' });
                                } else {
                                  setFeedback({
                                    type: 'success',
                                    text: `${order.reference_code} onaylandı ve ${order.total_xp_snapshot} Harcanabilir XP yüklendi.`,
                                  });
                                  await onRefreshCommercial();
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Ödeme Hesaba Geçti — XP Yükle
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `xp-reject-${order.id}`}
                              onClick={async () => {
                                const reasonText = (xpTopUpNotes[order.id] || '').trim();
                                if (reasonText.length < 3) {
                                  setFeedback({
                                    type: 'error',
                                    text: 'XP paketi reddi için önce en az 3 karakter gerekçe yazınız.',
                                  });
                                  return;
                                }
                                setBusyKey(`xp-reject-${order.id}`);
                                const res = onRejectXpTopUpOrder
                                  ? await onRejectXpTopUpOrder(order.id, reasonText)
                                  : await rejectXpTopUpOrder({ orderId: order.id, reason: reasonText });
                                setBusyKey(null);
                                if (!res.ok) {
                                  setFeedback({ type: 'error', text: res.error || 'Reddedilemedi.' });
                                } else {
                                  setFeedback({ type: 'success', text: `${order.reference_code} reddedildi.` });
                                  await onRefreshCommercial();
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-xs inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reddet
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {adminReceiptPreview && (
            <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true">
              <div className="bg-white rounded-2xl max-w-2xl w-full border border-[#E5E7EB] shadow-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
                  <div className="font-bold text-sm text-[#111827] truncate">{adminReceiptPreview.title}</div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={adminReceiptPreview.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-bold"
                    >
                      Yeni Sekmede Aç
                    </a>
                    <button
                      type="button"
                      onClick={() => setAdminReceiptPreview(null)}
                      className="p-1.5 rounded-lg hover:bg-[#F3F4F6] text-[#6B7280]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="p-4 bg-[#F9FAFB] flex items-center justify-center max-h-[70vh] overflow-auto">
                  {adminReceiptPreview.mime === 'application/pdf' ? (
                    <iframe
                      src={adminReceiptPreview.url}
                      title={adminReceiptPreview.title}
                      className="w-full h-[60vh] rounded-xl border border-[#E5E7EB] bg-white"
                    />
                  ) : (
                    <img
                      src={adminReceiptPreview.url}
                      alt={adminReceiptPreview.title}
                      className="max-h-[60vh] w-auto rounded-xl object-contain"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODULE 6: SYSTEM ANNOUNCEMENTS */}
      {activeModule === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSendAnnouncement}
            className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4"
          >
            <h3 className="text-lg font-extrabold text-[#111827]">
              Toplu veya Tekil Sistem Duyurusu Gönder
            </h3>
            <p className="text-xs text-[#6B7280]">
              Duyurular kullanıcıların üst bildirim alanında gösterilir (Frekans sosyal akışından
              bağımsızdır).
            </p>

            <div className="text-xs space-y-3">
              <div>
                <label className="block font-semibold text-[#111827] mb-1">Duyuru Başlığı</label>
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Örn: Haftalık Sistem Bakımı veya Paket Kampanyası"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Hedef Kitle</label>
                  <select
                    value={annAudience}
                    onChange={(e) =>
                      setAnnAudience(e.target.value as SystemAnnouncementAudience)
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="all">Tüm Kullanıcılar</option>
                    <option value="students">Yalnızca Öğrenciler</option>
                    <option value="coaches">Yalnızca Akademik Koçlar</option>
                    <option value="single">Tek Kullanıcı</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Öncelik</label>
                  <select
                    value={annPriority}
                    onChange={(e) =>
                      setAnnPriority(e.target.value as SystemAnnouncementPriority)
                    }
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="info">Bilgilendirme</option>
                    <option value="important">Önemli</option>
                    <option value="billing">Ödeme / Paket</option>
                  </select>
                </div>
              </div>

              {annAudience === 'single' && (
                <div>
                  <label className="block font-semibold text-[#111827] mb-1">Hedef Kullanıcı</label>
                  <select
                    value={annTargetUserId}
                    onChange={(e) => setAnnTargetUserId(e.target.value)}
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="">Kullanıcı seçiniz...</option>
                    {allProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#111827] mb-1">Mesaj İçeriği</label>
                <textarea
                  rows={4}
                  required
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Duyuru metnini yazınız..."
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <button
                type="submit"
                disabled={busyKey === 'send-ann'}
                className="w-full py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold transition"
              >
                {busyKey === 'send-ann' ? 'Gönderiliyor...' : 'Duyuruyu Yayınla'}
              </button>
            </div>
          </form>

          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-3">
            <h4 className="font-extrabold text-base text-[#111827]">Gönderilen Sistem Duyuruları</h4>
            <div className="space-y-2.5 max-h-[440px] overflow-y-auto">
              {announcements.length === 0 ? (
                <p className="text-xs text-[#6B7280]">Henüz sistem duyurusu yayınlanmadı.</p>
              ) : (
                announcements.map((a) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#111827]">{a.title}</strong>
                      <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] text-[#0F766E] text-[10px] font-bold uppercase">
                        {a.audience}
                      </span>
                    </div>
                    <p className="text-[#6B7280]">{a.body}</p>
                    <div className="text-[10px] text-[#6B7280]">
                      {new Date(a.created_at).toLocaleString('tr-TR')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODULE 7: ADMIN NOTIFICATIONS & IMMUTABLE AUDIT LOGS */}
      {activeModule === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#0F766E]" /> Yönetici Bildirimleri ({unreadNotifications}{' '}
              okunmamış)
            </h3>
            <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
              {adminNotifications.length === 0 ? (
                <p className="text-xs text-[#6B7280]">Bildirim bulunmuyor.</p>
              ) : (
                adminNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
                      n.read ? 'bg-[#F9FAFB] border-[#E5E7EB]' : 'bg-[#FFFBEB] border-[#FDE68A]'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-[#111827]">{n.title}</div>
                      <div className="text-[#6B7280] mt-0.5">{n.message}</div>
                      <div className="text-[10px] text-[#6B7280] mt-1">
                        {new Date(n.created_at).toLocaleString('tr-TR')}
                      </div>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await markAdminNotificationRead(n.id);
                          await onRefreshCommercial();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-bold text-[#0F766E] shrink-0"
                      >
                        Okundu
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
              <FileClock className="w-4 h-4 text-[#0F766E]" /> Değiştirilemez Denetim Günlüğü (Audit
              Logs)
            </h3>
            <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-[#6B7280]">Henüz denetim kaydı bulunmuyor.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F766E]">{log.action}</span>
                      <span className="text-[10px] text-[#6B7280]">
                        {new Date(log.created_at).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    {log.reason && (
                      <div className="text-[#111827] font-medium">Gerekçe: {log.reason}</div>
                    )}
                    <div className="text-[11px] text-[#6B7280]">
                      İşlem Yapan: {log.actor_email} · Hedef: {log.target_entity} ({log.target_id})
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* MODULE: GAME WORLD CONTROL CENTER (14 TABS) */}
      {activeModule === 'game-world' && (
        <AdminGameWorldControlCenter
          actorId={actorId}
          actorEmail={actorEmail}
          actorName={actorName}
          gameWorldConfig={gameWorldConfig}
          leagueSeasonConfig={leagueSeasonConfig}
          xpEconomyConfig={xpEconomyConfig}
          paymentSettings={paymentSettings}
          allProfiles={allProfiles}
          adminXpTransactions={adminXpTransactions}
          adminXpTransactionsError={adminXpTransactionsError}
          auditLogs={auditLogs}
          onRefreshCommercial={onRefreshCommercial}
          onFeedback={setFeedback}
        />
      )}

      {/* MODULE: EQUIPMENT MANAGEMENT (SWORDS & SHIELDS LIVE SYNC) */}
      {activeModule === 'equipment' && (
        <AdminEquipmentManagerTab
          actorId={actorId}
          actorEmail={actorEmail}
          actorName={actorName}
          gameWorldConfig={gameWorldConfig}
          allProfiles={allProfiles}
          onRefreshCommercial={onRefreshCommercial}
        />
      )}

      {/* MODULE: KUZGUN ARENASI MANAGEMENT */}
      {activeModule === 'kuzgun-arena' && <AdminKuzgunArenaTab allProfiles={allProfiles} />}

      {/* MODULE: FIRST-VISIT WELCOME WHEEL & COUPON CAMPAIGN ENGINE */}
      {activeModule === 'welcome-wheel' && <AdminWelcomeWheelTab />}

      {/* MODULE: DENEME SINAVI & OPTİK OKUYUCU (OMR) COMMAND CENTER */}
      {activeModule === 'deneme-sinavi' && <AdminDenemeSinaviTab />}

      {/* MODULE: YÖK ATLAS DATA & LEGAL / SHOPIER SETTINGS */}
      {activeModule === 'yokatlas-legal' && <AdminYokAtlasAndLegalTab />}

      {/* MODULE: LEAGUES & SEASONS */}
      {activeModule === 'leagues' && (
        <AdminLeaguesSeasonsModule
          actorId={actorId}
          actorEmail={actorEmail}
          actorName={actorName}
          config={leagueSeasonConfig}
          allProfiles={allProfiles}
          adminXpTransactions={adminXpTransactions}
          onRefreshCommercial={onRefreshCommercial}
          onFeedback={setFeedback}
        />
      )}

      {/* MODULE: XP ECONOMY RULES & AUDIT */}
      {activeModule === 'xp-economy' && (
        <AdminXpEconomyAuditModule
          actorId={actorId}
          actorEmail={actorEmail}
          actorName={actorName}
          config={xpEconomyConfig}
          leagues={leagueSeasonConfig?.leagues}
          goldEnabled={gameWorldConfig?.general?.goldEnabled}
          allProfiles={allProfiles}
          adminXpTransactions={adminXpTransactions}
          adminXpTransactionsError={adminXpTransactionsError}
          gameWorldConfig={gameWorldConfig}
          onApplyGameWorldCatalogPrices={async (nextCatalog, reason) => {
            if (!gameWorldConfig) return { ok: false, error: 'Oyun Dünyası yapılandırması yüklenmedi.' };
            const res = await saveGameWorldConfigByAdmin({
              actorId,
              actorEmail,
              actorName,
              nextConfig: { ...gameWorldConfig, characterCatalog: nextCatalog },
              previousConfig: gameWorldConfig,
              reason,
              changedSectionLabels: ['Karakter Kataloğu (Ekonomi Fiyatlandırma)'],
              affectedStudentsCount: allProfiles.filter((p) => p.role === 'student' && !p.is_suspended).length,
              affectedCoachesCount: allProfiles.filter((p) => p.role === 'coach' && !p.is_suspended).length,
            });
            if (res.ok) await onRefreshCommercial();
            return { ok: res.ok, error: res.error };
          }}
          auditLogs={auditLogs}
          onRefreshCommercial={onRefreshCommercial}
          onFeedback={setFeedback}
        />
      )}
      </AdminModuleErrorBoundary>
    </div>
  );
}
