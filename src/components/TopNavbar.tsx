import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Award,
  Menu,
  MessageSquare,
  Bell,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Check,
  CheckCheck,
  Moon,
  Sun,
} from 'lucide-react';
import {
  AppNotificationCategory,
  AppNotificationItem,
  CoachProfile,
  StudentProfile,
  SystemAnnouncement,
  UserRole,
} from '../types';
import { ActiveTab } from './Sidebar';
import { CoachSectionTab } from './coach/CoachDashboardView';
import { AdminModuleTab, SUPER_ADMIN_MODULES } from './admin/SuperAdminCenterView';
import { UserAvatar } from './UserAvatar';
import {
  loadUserNotificationReads,
  markNotificationReadInDb,
  markAllNotificationsReadInDb,
} from '../services/supabasePersistence';

interface TopNavbarProps {
  activeTab: ActiveTab;
  activeCoachSection?: CoachSectionTab;
  student: StudentProfile;
  coachProfile?: CoachProfile;
  activeRole: UserRole;
  unreadMessageCount?: number;
  bellBounceTrigger?: number;
  openNotificationsTrigger?: number;
  rewardUpdateKey?: string;
  isSuperAdmin?: boolean;
  activeAdminModule?: AdminModuleTab;
  isDemoSession?: boolean;
  currentUserId?: string;
  currentPlanName?: string;
  announcements?: SystemAnnouncement[];
  notifications?: AppNotificationItem[];
  notificationsReady?: boolean;
  externalReadIds?: string[];
  externalReadsLoaded?: boolean;
  onMarkNotificationRead?: (item: AppNotificationItem) => Promise<void> | void;
  onMarkAllNotificationsRead?: (ids: string[]) => Promise<void> | void;
  onNotificationClick?: (item: AppNotificationItem) => void;
  onMarkAdminNotificationRead?: (rawId: string) => void;
  onResetDemo?: () => void;
  onToggleMobileSidebar: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onSelectCoachProfile?: () => void;
  studentTheme?: 'dark' | 'light';
  onToggleStudentTheme?: () => void;
}

const NOTIFICATION_CATEGORY_META: Record<
  AppNotificationCategory,
  { label: string; badgeClass: string }
> = {
  message: { label: 'Mesaj', badgeClass: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]' },
  task: { label: 'Görev', badgeClass: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  program: { label: 'Program', badgeClass: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]' },
  approval: { label: 'Onay', badgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]' },
  revision: { label: 'Revizyon', badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  help: { label: 'Yardım', badgeClass: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' },
  reward: { label: 'Ödül', badgeClass: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]' },
  xp_topup: { label: 'XP Paketi', badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  announcement: { label: 'Duyuru', badgeClass: 'bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]' },
  admin: { label: 'Sistem', badgeClass: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' },
};


const STUDENT_CENTER_TITLES: Partial<Record<ActiveTab, { title: string; breadcrumb: string }>> = {
  'genel-bakis': { title: 'Bugün (Genel Bakış)', breadcrumb: 'Bugün' },
  'calisma-odak': { title: 'Çalışma & Odak', breadcrumb: 'Çalışma & Odak' },
  'deneme-gelisim': { title: 'Denemeler & Gelişim', breadcrumb: 'Denemeler & Gelişim' },
  ligler: { title: 'Ligler ve Sıralamalar', breadcrumb: 'Ligler ve Sıralamalar' },
  'odul-magazasi': { title: 'Ödül ve Karakter Mağazası', breadcrumb: 'Ödül ve Karakter Mağazası' },
  'odul-taleplerim': { title: 'Ödül ve Karakter Mağazası', breadcrumb: 'Ödül ve Karakter Mağazası' },
  'oyun-dunyasi': { title: 'Oyun Dünyası', breadcrumb: 'Oyun Dünyası' },
  'kahraman-merkezi': { title: 'Kahraman Merkezi', breadcrumb: 'Kahraman Merkezi' },
  karakterim: { title: 'Kahraman Merkezi', breadcrumb: 'Kahraman Merkezi' },
  'karakter-atolyesi': { title: 'Kahraman Merkezi', breadcrumb: 'Kahraman Merkezi' },
  'krallik-haritasi': { title: 'Krallık Haritası (9 Bölge)', breadcrumb: 'Krallık Haritası' },
  'gorev-maceralar': { title: 'Görevler ve Maceralar', breadcrumb: 'Görevler ve Maceralar' },
  'kuzgun-arena': { title: 'Kuzgun Arenası', breadcrumb: 'Kuzgun Arenası' },
  envanterim: { title: 'Envanterim', breadcrumb: 'Envanterim' },
  'odul-sandiklarim': { title: 'Ödül Sandıklarım', breadcrumb: 'Ödül Sandıklarım' },
  'rozetler-basarilar': { title: 'Rozetler ve Başarılar', breadcrumb: 'Rozetler ve Başarılar' },
  'xp-cuzdanim': { title: 'XP / Gold Cüzdanım', breadcrumb: 'XP / Gold Cüzdanım' },
  'islem-gecmisim': { title: 'İşlem Geçmişim', breadcrumb: 'İşlem Geçmişim' },
  mesajlasma: { title: 'Koçumla Mesajlaşma', breadcrumb: 'Koçumla Mesajlaşma' },
  frekans: { title: 'Frekans', breadcrumb: 'Frekans' },
  'hesap-paketler': { title: 'Hesap & Paketler', breadcrumb: 'Hesap & Paketler' },
  'mesajlar-frekans': { title: 'Mesajlaşma & Frekans', breadcrumb: 'Mesajlaşma & Frekans' },
  'paket-profil': { title: 'Paketlerim & Profil', breadcrumb: 'Paketlerim & Profil' },
  'super-admin': { title: 'Süper Yönetici Merkezi', breadcrumb: 'Süper Yönetici' },
  'koc-paneli': { title: 'Mahfaza Koç Kokpiti', breadcrumb: 'Koç Kokpiti' },
};

function resolveCoachSectionTitle(section: CoachSectionTab): { title: string; breadcrumb: string } {
  switch (section) {
    case 'ogrenciler':
    case 'raporlar':
      return { title: 'Öğrencilerim (360°)', breadcrumb: 'Öğrencilerim' };
    case 'haftalik-program':
      return { title: 'Haftalık Programlar', breadcrumb: 'Haftalık Programlar' };
    case 'gorevler':
      return { title: 'Görev Yönetimi', breadcrumb: 'Görev Yönetimi' };
    case 'calismalar':
      return { title: 'Çalışma & Kanıt Onayı', breadcrumb: 'Çalışma & Kanıt Onayı' };
    case 'denemeler':
      return { title: 'Deneme Analizi', breadcrumb: 'Deneme Analizi' };
    case 'gorusmeler':
      return { title: 'Veli ve Branş Görüşmeleri', breadcrumb: 'Veli ve Branş Görüşmeleri' };
    case 'ligler':
      return { title: 'Ligler ve Sıralamalar', breadcrumb: 'Ligler ve Sıralamalar' };
    case 'xp':
      return { title: 'XP Yönetimi', breadcrumb: 'XP Yönetimi' };
    case 'oduller':
    case 'xp-odul':
      return { title: 'Ödül Yönetimi', breadcrumb: 'Ödül Yönetimi' };
    case 'profil':
      return { title: 'Paketlerim & Profil', breadcrumb: 'Paketlerim & Profil' };
    default:
      return { title: 'Mahfaza Koç Kokpiti', breadcrumb: 'Koç Kokpiti' };
  }
}

export function TopNavbar({
  activeTab,
  activeCoachSection = 'kontrol',
  student,
  coachProfile,
  activeRole,
  unreadMessageCount = 0,
  bellBounceTrigger = 0,
  openNotificationsTrigger = 0,
  rewardUpdateKey = '',
  isSuperAdmin = false,
  activeAdminModule = 'overview',
  isDemoSession = false,
  currentUserId,
  currentPlanName,
  announcements = [],
  notifications,
  notificationsReady = true,
  externalReadIds,
  externalReadsLoaded,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onNotificationClick,
  onMarkAdminNotificationRead,
  onResetDemo,
  onToggleMobileSidebar,
  onSelectTab,
  onSelectCoachProfile,
  studentTheme = 'dark',
  onToggleStudentTheme,
}: TopNavbarProps) {
  const [showAnnouncements, setShowAnnouncements] = useState(false);

  useEffect(() => {
    if (openNotificationsTrigger > 0) {
      setShowAnnouncements(true);
    }
  }, [openNotificationsTrigger]);
  const [internalReadIds, setInternalReadIds] = useState<string[]>([]);
  const [readsLoadedScope, setReadsLoadedScope] = useState<string>('');
  const readIds = externalReadIds ?? internalReadIds;
  const [isBellBouncing, setIsBellBouncing] = useState(false);
  const [bellAnimCycle, setBellAnimCycle] = useState(0);
  const bellContainerRef = useRef<HTMLDivElement | null>(null);
  const bellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBounceAtRef = useRef<number>(0);
  const prevBellTriggerRef = useRef<number>(bellBounceTrigger);
  const prevUnreadRef = useRef<number>(unreadMessageCount);
  const prevRewardKeyRef = useRef<string>(rewardUpdateKey);
  const prevUserScopeRef = useRef<string>(`${currentUserId || ''}:${activeRole}`);
  const knownUnreadIdsRef = useRef<Set<string>>(new Set());
  const bellHasBaselineRef = useRef<boolean>(false);
  const bellBaselineScopeRef = useRef<string>(`${currentUserId || ''}:${activeRole}`);

  const currentScope = `${currentUserId || ''}:${activeRole}`;

  const effectiveNotifications = useMemo<AppNotificationItem[]>(() => {
    const source: AppNotificationItem[] =
      notifications !== undefined
        ? notifications
        : announcements.map((ann) => ({
            id: String(ann.id),
            category: 'announcement',
            title: ann.title,
            body: ann.body,
            created_at: ann.created_at,
            priority: ann.priority,
            alreadyRead: false,
          }));
    const seen = new Set<string>();
    const deduped: AppNotificationItem[] = [];
    for (const item of source) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
    }
    return deduped;
  }, [notifications, announcements]);

  const triggerBellBounce = useCallback(() => {
    const now = Date.now();
    if (now - lastBounceAtRef.current < 250) return;
    lastBounceAtRef.current = now;
    if (bellTimerRef.current) {
      clearTimeout(bellTimerRef.current);
      bellTimerRef.current = null;
    }
    setBellAnimCycle((c) => c + 1);
    setIsBellBouncing(true);
    bellTimerRef.current = setTimeout(() => {
      setIsBellBouncing(false);
      bellTimerRef.current = null;
    }, 800);
  }, []);

  useEffect(() => {
    return () => {
      if (bellTimerRef.current) {
        clearTimeout(bellTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showAnnouncements) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        bellContainerRef.current &&
        !bellContainerRef.current.contains(e.target as Node)
      ) {
        setShowAnnouncements(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showAnnouncements]);

  useEffect(() => {
    if (externalReadIds !== undefined) {
      setReadsLoadedScope(externalReadsLoaded ? currentScope : '');
      return;
    }
    let cancelled = false;
    if (currentUserId && !isDemoSession) {
      setReadsLoadedScope('');
      loadUserNotificationReads(currentUserId).then((ids) => {
        if (cancelled) return;
        setInternalReadIds(ids);
        setReadsLoadedScope(currentScope);
      });
    } else {
      setInternalReadIds([]);
      setReadsLoadedScope(currentScope);
    }
    return () => {
      cancelled = true;
    };
  }, [currentUserId, isDemoSession, currentScope, externalReadIds, externalReadsLoaded]);

  const unreadNotifications = useMemo(
    () => effectiveNotifications.filter((n) => !n.alreadyRead && !readIds.includes(n.id)),
    [effectiveNotifications, readIds]
  );

  // Baseline-aware bell bounce for new unread notifications
  useEffect(() => {
    if (bellBaselineScopeRef.current !== currentScope) {
      bellBaselineScopeRef.current = currentScope;
      bellHasBaselineRef.current = false;
      knownUnreadIdsRef.current = new Set();
      setIsBellBouncing(false);
    }

    const readsReady =
      externalReadIds !== undefined
        ? Boolean(externalReadsLoaded)
        : isDemoSession || readsLoadedScope === currentScope;
    if (!notificationsReady || !readsReady) {
      return;
    }

    if (!bellHasBaselineRef.current) {
      knownUnreadIdsRef.current = new Set(unreadNotifications.map((n) => n.id));
      bellHasBaselineRef.current = true;
      return;
    }

    let hasNewUnread = false;
    for (const item of unreadNotifications) {
      if (!knownUnreadIdsRef.current.has(item.id)) {
        knownUnreadIdsRef.current.add(item.id);
        hasNewUnread = true;
      }
    }

    if (hasNewUnread) {
      triggerBellBounce();
    }
  }, [
    currentScope,
    externalReadIds,
    externalReadsLoaded,
    isDemoSession,
    notificationsReady,
    readsLoadedScope,
    triggerBellBounce,
    unreadNotifications,
  ]);

  // Fallback trigger bounce when legacy props change without unified notifications list
  useEffect(() => {
    if (prevUserScopeRef.current !== currentScope) {
      prevUserScopeRef.current = currentScope;
      prevBellTriggerRef.current = bellBounceTrigger;
      prevUnreadRef.current = unreadMessageCount;
      prevRewardKeyRef.current = rewardUpdateKey;
      setIsBellBouncing(false);
      return;
    }

    let shouldBounce = false;
    if (bellBounceTrigger > prevBellTriggerRef.current) {
      shouldBounce = true;
    }
    if (notifications === undefined) {
      if (unreadMessageCount > prevUnreadRef.current) {
        shouldBounce = true;
      }
      if (
        prevRewardKeyRef.current !== '' &&
        rewardUpdateKey !== '' &&
        rewardUpdateKey !== prevRewardKeyRef.current
      ) {
        shouldBounce = true;
      }
    }

    prevBellTriggerRef.current = bellBounceTrigger;
    prevUnreadRef.current = unreadMessageCount;
    prevRewardKeyRef.current = rewardUpdateKey;

    if (shouldBounce && notificationsReady) {
      triggerBellBounce();
    }
  }, [
    bellBounceTrigger,
    currentScope,
    notifications,
    notificationsReady,
    rewardUpdateKey,
    triggerBellBounce,
    unreadMessageCount,
  ]);

  const handleMarkRead = async (item: AppNotificationItem) => {
    if (onMarkNotificationRead) {
      await onMarkNotificationRead(item);
      return;
    }
    if (!readIds.includes(item.id)) {
      setInternalReadIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      if (currentUserId && !isDemoSession) {
        await markNotificationReadInDb(currentUserId, item.id);
      }
    }
    if (item.rawAdminNotificationId && onMarkAdminNotificationRead && !item.alreadyRead) {
      onMarkAdminNotificationRead(item.rawAdminNotificationId);
    }
  };

  const handleMarkAllRead = async () => {
    const unreadIds = unreadNotifications.map((n) => n.id);
    if (unreadIds.length === 0) return;

    if (onMarkAllNotificationsRead) {
      await onMarkAllNotificationsRead(unreadIds);
      unreadNotifications.forEach((n) => {
        if (n.rawAdminNotificationId && onMarkAdminNotificationRead && !n.alreadyRead) {
          onMarkAdminNotificationRead(n.rawAdminNotificationId);
        }
      });
      return;
    }

    setInternalReadIds((prev) => Array.from(new Set([...prev, ...unreadIds])));
    unreadNotifications.forEach((n) => {
      if (n.rawAdminNotificationId && onMarkAdminNotificationRead && !n.alreadyRead) {
        onMarkAdminNotificationRead(n.rawAdminNotificationId);
      }
    });
    if (currentUserId && !isDemoSession) {
      await markAllNotificationsReadInDb(currentUserId, unreadIds);
    }
  };

  const isSuperAdminSession = Boolean(isSuperAdmin && !isDemoSession);
  const activeAdminLabel =
    SUPER_ADMIN_MODULES.find((m) => m.id === activeAdminModule)?.label || 'Genel Ticari Bakış';

  const currentInfo = isSuperAdminSession
    ? { title: 'Süper Yönetici Merkezi', breadcrumb: activeAdminLabel }
    : activeRole === 'coach' && activeTab === 'koc-paneli'
    ? resolveCoachSectionTitle(activeCoachSection)
    : STUDENT_CENTER_TITLES[activeTab] || { title: 'Mahfaza.co', breadcrumb: 'Panel' };

  return (
    <header className="sticky top-0 z-20 bg-white/95 student-dark:bg-[#0E1528]/95 backdrop-blur-md border-b border-[#E5E7EB] student-dark:border-slate-700/50 print-hidden">
      {isDemoSession && (
        <div className="bg-[#F9FAFB] student-dark:bg-[#131B2E] border-b border-[#E5E7EB] student-dark:border-slate-700/50 text-[#111827] student-dark:text-slate-100 px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
            <span className="font-semibold text-[#0F766E] student-dark:text-sky-400">Demo Modu Aktif</span>
            <span className="hidden sm:inline text-[#6B7280] student-dark:text-slate-400">
              · Tarayıcıda kalıcıdır; gerçek hesap ve ödeme işlemlerinden izoledir.
            </span>
          </div>
          {onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              className="px-2.5 py-1 rounded-lg bg-white student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] student-dark:hover:bg-slate-700 border border-[#E5E7EB] student-dark:border-slate-600/60 text-[#111827] student-dark:text-slate-100 font-semibold inline-flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3 h-3 text-[#0F766E] student-dark:text-sky-400" />
              Demo Verilerini Sıfırla
            </button>
          )}
        </div>
      )}

      <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 lg:px-6 xl:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            aria-label="Menüyü Aç"
            className="md:hidden p-2.5 rounded-xl bg-white student-dark:bg-[#131B2E] hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-slate-100 transition shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-[#6B7280] student-dark:text-slate-400 font-medium truncate">
              <span>
                {isSuperAdminSession
                  ? 'Mahfaza Yönetim'
                  : activeRole === 'coach'
                  ? 'Mahfaza Koç'
                  : 'Mahfaza Akademi'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-[#0F766E] student-dark:text-sky-400 font-semibold truncate">{currentInfo.breadcrumb}</span>
              {!isSuperAdminSession && currentPlanName && (
                <>
                  <span aria-hidden="true" className="hidden md:inline">·</span>
                  <button
                    type="button"
                    onClick={() => onSelectTab('paketlerim')}
                    className="hidden md:inline text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white"
                  >
                    {currentPlanName}
                  </button>
                </>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#111827] student-dark:text-slate-50 truncate mt-0.5">
              {currentInfo.title}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {!isSuperAdminSession && activeRole === 'student' && onToggleStudentTheme && (
            <button
              type="button"
              onClick={onToggleStudentTheme}
              className="p-2.5 rounded-xl bg-white student-dark:bg-[#131B2E] hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-amber-300 transition shrink-0"
              title={studentTheme === 'dark' ? 'Açık Temaya Geç' : 'Karanlık Akademi Temasına Geç'}
              aria-label={studentTheme === 'dark' ? 'Açık Temaya Geç' : 'Karanlık Akademi Temasına Geç'}
            >
              {studentTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4 text-[#0F766E]" />}
            </button>
          )}

          {isSuperAdminSession ? (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>Yönetim Modu</span>
            </div>
          ) : activeRole === 'student' ? (
            <div className="hidden sm:flex items-center gap-2 bg-[#FFFBEB] student-dark:bg-amber-500/15 px-3 py-1.5 rounded-xl border border-[#FDE68A] student-dark:border-amber-400/30">
              <Award className="w-4 h-4 text-[#D97706] student-dark:text-amber-400 shrink-0" />
              <div className="text-xs leading-tight">
                <span className="text-[#6B7280] student-dark:text-amber-200/80 block text-[10px]">Harcanabilir</span>
                <span className="font-bold text-[#111827] student-dark:text-amber-300 tabular-nums">{student.xp} XP</span>
              </div>
            </div>
          ) : null}

          {/* Notifications & System Announcements Bell */}
          <div className="relative" ref={bellContainerRef}>
            <button
              type="button"
              onClick={() => setShowAnnouncements((prev) => !prev)}
              className={`relative p-2.5 rounded-xl border text-[#111827] student-dark:text-slate-100 transition-colors duration-200 shrink-0 ${
                isBellBouncing
                  ? 'bg-[#F0FDFA] student-dark:bg-sky-500/20 border-[#0F766E]/45 student-dark:border-sky-400/50'
                  : 'bg-white student-dark:bg-[#131B2E] hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60'
              }`}
              title="Bildirimler & Duyurular"
              aria-label="Bildirimler & Duyurular"
            >
              <Bell
                key={bellAnimCycle}
                className={`w-4 h-4 ${
                  isBellBouncing ? 'text-[#0F766E] student-dark:text-sky-400 animate-bell-bounce' : 'text-[#111827] student-dark:text-slate-200'
                }`}
              />
              {unreadNotifications.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications.length > 99 ? '99+' : unreadNotifications.length}
                </span>
              )}
            </button>

            {showAnnouncements && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[92vw] bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/70 shadow-xl p-4 space-y-2.5 z-40">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-2 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-xs text-[#111827] student-dark:text-slate-100">
                      Bildirimler
                      {unreadNotifications.length > 0 && (
                        <span className="ml-1.5 text-[11px] text-[#0F766E] student-dark:text-sky-400 tabular-nums">
                          ({unreadNotifications.length})
                        </span>
                      )}
                    </span>
                    {unreadNotifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="text-[10px] text-[#0F766E] font-semibold hover:underline flex items-center gap-1 whitespace-nowrap"
                      >
                        <CheckCheck className="w-3 h-3" /> Tümünü Okundu İşaretle
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAnnouncements(false)}
                    className="text-xs text-[#6B7280] hover:text-[#111827] shrink-0"
                  >
                    Kapat
                  </button>
                </div>
                {effectiveNotifications.length === 0 ? (
                  <p className="text-xs text-[#6B7280] py-4 text-center">
                    Şu anda yeni bir bildirim veya duyuru bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                    {effectiveNotifications.slice(0, 25).map((item) => {
                      const isRead = Boolean(item.alreadyRead) || readIds.includes(item.id);
                      const catMeta = NOTIFICATION_CATEGORY_META[item.category] || NOTIFICATION_CATEGORY_META.announcement;
                      const formattedDate = (() => {
                        const t = Date.parse(item.created_at);
                        if (Number.isNaN(t)) return item.created_at || '';
                        return new Date(t).toLocaleString('tr-TR', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                      })();
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border text-xs space-y-1.5 transition ${
                            !isRead
                              ? item.priority === 'important' || item.category === 'help' || item.category === 'revision' || item.category === 'xp_topup'
                                ? 'bg-[#FFFBEB] border-[#FDE68A]'
                                : item.priority === 'billing' || item.category === 'message' || item.category === 'program'
                                ? 'bg-[#F0FDFA] border-[#99F6E4]'
                                : 'bg-white border-[#CBD5E1] shadow-2xs'
                              : 'bg-[#F9FAFB] border-[#E5E7EB] opacity-85'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!isRead) void handleMarkRead(item);
                                setShowAnnouncements(false);
                                onNotificationClick?.(item);
                              }}
                              className="text-left min-w-0 flex-1 space-y-1 group"
                            >
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${catMeta.badgeClass}`}
                                >
                                  {catMeta.label}
                                </span>
                                {!isRead && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] shrink-0" />
                                )}
                              </div>
                              <div className="font-bold text-[#111827] group-hover:text-[#0F766E] transition leading-snug">
                                {item.title}
                              </div>
                              <p className="text-[#4B5563] leading-relaxed line-clamp-2">
                                {item.body}
                              </p>
                            </button>
                            {!isRead && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleMarkRead(item);
                                }}
                                className="text-[10px] text-[#0F766E] bg-white px-2 py-1 rounded border border-[#0F766E]/30 font-semibold hover:bg-[#0F766E] hover:text-white transition shrink-0"
                              >
                                Okundu
                              </button>
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[#6B7280] pt-1 border-t border-[#E5E7EB]/60 tabular-nums">
                            <span>{formattedDate}</span>
                            {isRead ? (
                              <span className="text-[#0F766E] inline-flex items-center gap-0.5 font-semibold">
                                <Check className="w-3 h-3" /> Okundu
                              </span>
                            ) : (
                              onNotificationClick && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleMarkRead(item);
                                    setShowAnnouncements(false);
                                    onNotificationClick(item);
                                  }}
                                  className="text-[#0F766E] font-semibold hover:underline"
                                >
                                  Görüntüle →
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {!isSuperAdminSession && (
            <>
              <button
                type="button"
                onClick={() => onSelectTab('koc-mesajlasma')}
                className="relative p-2.5 rounded-xl bg-white student-dark:bg-[#131B2E] hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-slate-100 transition shrink-0"
                title="Mesajlaşma Merkezi"
                aria-label="Mesajlaşma Merkezi"
              >
                <MessageSquare className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
                {unreadMessageCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0F766E] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadMessageCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeRole === 'coach') {
                    onSelectCoachProfile ? onSelectCoachProfile() : onSelectTab('paket-profil');
                  } else {
                    onSelectTab('profilim');
                  }
                }}
                className="flex items-center pl-1 border-l border-[#E5E7EB] student-dark:border-slate-700/60 shrink-0"
                aria-label={activeRole === 'coach' ? 'Koç Profilime Git' : 'Profilime Git'}
              >
                <UserAvatar
                  src={
                    activeRole === 'coach'
                      ? coachProfile?.avatar_url || student.coach_avatar
                      : student.avatar_url
                  }
                  name={
                    activeRole === 'coach'
                      ? coachProfile?.full_name || student.coach_name
                      : student.full_name
                  }
                  size="sm"
                  ringClassName="border-2 border-[#0F766E]"
                />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
