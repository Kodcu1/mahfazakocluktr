import {
  Home,
  Timer,
  FileSpreadsheet,
  Trophy,
  Gift,
  MessageSquare,
  Globe,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Flame,
  Award,
  Compass,
  Users,
  CheckSquare,
  Crown,
  ShieldCheck,
  Layers,
  Landmark,
  Receipt,
  Megaphone,
  Bell,
  PhoneCall,
  GraduationCap,
  Sparkles,
  Calendar,
  ClipboardCheck,
  UserCheck,
  Backpack,
  Map as MapIcon,
  Palette,
  Swords,
  User,
  Wallet,
  Package,
  Scale,
} from 'lucide-react';
import { CoachProfile, StudentProfile, UserRole } from '../types';
import { CoachSectionTab } from './coach/CoachDashboardView';
import { AdminModuleTab, SUPER_ADMIN_MODULES } from './admin/SuperAdminCenterView';
import { AccountBillingSubTab } from './views/AccountBillingHub';
import { UserAvatar } from './UserAvatar';
import { LeagueCrestSvg } from './common/LeagueCrests';
import { computeAcademicLevel } from '../config/leagueAndXpConfig';

export type ActiveTab =
  // 8 Student Net Menus
  | 'genel-bakis'
  | 'calisma-odak'
  | 'deneme-gelisim'
  | 'ligler'
  | 'odul-magazasi'
  | 'mesajlasma'
  | 'frekans'
  | 'hesap-paketler'
  // Fantasy Academy Game World Student Tabs
  | 'oyun-dunyasi'
  | 'kahraman-merkezi'
  | 'krallik-haritasi'
  | 'gorev-maceralar'
  | 'kuzgun-arena'
  | 'envanterim'
  | 'odul-sandiklarim'
  | 'rozetler-basarilar'
  | 'xp-cuzdanim'
  | 'islem-gecmisim'
  // Coach Top-Level Centers (inside koc-paneli + shared hubs)
  | 'koc-paneli'
  | 'mesajlar-frekans'
  | 'paket-profil'
  | 'super-admin'
  // Legacy deep-link aliases mapped seamlessly in App.tsx
  | 'calisma-programim'
  | 'deneme-merkezi'
  | 'calisma-kaydi'
  | 'calisma-kanitlarim'
  | 'gorevlerim'
  | 'odak-odasi'
  | 'gelisim-raporum'
  | 'frekans-co'
  | 'odul-taleplerim'
  | 'koc-mesajlasma'
  | 'profilim'
  | 'paketlerim'
  | 'lig-oduller'
  | 'frekans-koc'
  | 'karakterim'
  | 'karakter-atolyesi';

export interface StudentNavItemConfig {
  id:
    | 'genel-bakis'
    | 'calisma-odak'
    | 'odak-odasi'
    | 'deneme-gelisim'
    | 'mesajlasma'
    | 'frekans'
    | 'hesap-paketler';
  label: string;
  iconName: 'home' | 'timer' | 'spreadsheet' | 'message' | 'globe' | 'settings';
}

export const STUDENT_NAV_ITEMS: StudentNavItemConfig[] = [
  { id: 'genel-bakis', label: 'Bugün (Genel Bakış)', iconName: 'home' },
  { id: 'calisma-odak', label: 'Çalışma & Odak', iconName: 'timer' },
  { id: 'odak-odasi', label: 'Odak ve Pomodoro', iconName: 'timer' },
  { id: 'deneme-gelisim', label: 'Denemeler & Gelişim', iconName: 'spreadsheet' },
  { id: 'mesajlasma', label: 'Koçumla Mesajlaşma', iconName: 'message' },
  { id: 'frekans', label: 'Frekans', iconName: 'globe' },
  { id: 'hesap-paketler', label: 'Hesap & Paketler', iconName: 'settings' },
];

export interface FantasyNavItemConfig {
  id:
    | 'oyun-dunyasi'
    | 'kahraman-merkezi'
    | 'krallik-haritasi'
    | 'gorev-maceralar'
    | 'kuzgun-arena'
    | 'envanterim'
    | 'odul-sandiklarim'
    | 'odul-magazasi'
    | 'rozetler-basarilar'
    | 'xp-cuzdanim'
    | 'islem-gecmisim'
    | 'ligler';
  label: string;
  iconName:
    | 'sparkles'
    | 'user'
    | 'palette'
    | 'map'
    | 'swords'
    | 'backpack'
    | 'chest'
    | 'gift'
    | 'award'
    | 'wallet'
    | 'receipt'
    | 'trophy';
}

export const FANTASY_NAV_ITEMS: FantasyNavItemConfig[] = [
  { id: 'oyun-dunyasi', label: 'Oyun Dünyası', iconName: 'sparkles' },
  { id: 'kahraman-merkezi', label: 'Kahraman Merkezi', iconName: 'user' },
  { id: 'krallik-haritasi', label: 'Krallık Haritası', iconName: 'map' },
  { id: 'gorev-maceralar', label: 'Görevler ve Maceralar', iconName: 'swords' },
  { id: 'kuzgun-arena', label: 'Kuzgun Arenası', iconName: 'swords' },
  { id: 'envanterim', label: 'Envanterim', iconName: 'backpack' },
  { id: 'odul-sandiklarim', label: 'Ödül Sandıklarım', iconName: 'chest' },
  { id: 'odul-magazasi', label: 'Ödül ve Karakter Mağazası', iconName: 'gift' },
  { id: 'rozetler-basarilar', label: 'Rozetler ve Başarılar', iconName: 'award' },
  { id: 'xp-cuzdanim', label: 'XP / Gold Cüzdanım', iconName: 'wallet' },
  { id: 'islem-gecmisim', label: 'İşlem Geçmişim', iconName: 'receipt' },
  { id: 'ligler', label: 'Ligler ve Sıralamalar', iconName: 'trophy' },
];

export type CoachNavTarget =
  | 'kontrol'
  | 'ogrenciler'
  | 'haftalik-program'
  | 'gorevler'
  | 'calismalar'
  | 'denemeler'
  | 'gorusmeler'
  | 'ligler'
  | 'xp'
  | 'oduller'
  | 'xp-odul'
  | 'mesajlar-frekans'
  | 'bildirimler'
  | 'ai-studyo'
  | 'profilim'
  | 'paketlerim'
  | 'ayarlar'
  | 'cikis'
  | 'paket-profil';

export interface CoachNavItemConfig {
  id: string;
  label: string;
  target: CoachNavTarget;
  iconName:
    | 'compass'
    | 'users'
    | 'calendar'
    | 'tasks'
    | 'check'
    | 'spreadsheet'
    | 'phone'
    | 'award'
    | 'gift'
    | 'trophy'
    | 'message'
    | 'bell'
    | 'sparkles'
    | 'profile'
    | 'crown'
    | 'settings'
    | 'logout';
}

export interface CoachNavGroupConfig {
  id: string;
  title: string;
  items: CoachNavItemConfig[];
}

export const COACH_NAV_GROUPS: CoachNavGroupConfig[] = [
  {
    id: 'genel',
    title: 'GENEL',
    items: [
      { id: 'coach-kokpit', label: 'Koç Kokpiti', target: 'kontrol', iconName: 'compass' },
      { id: 'coach-ogrenciler', label: 'Öğrencilerim', target: 'ogrenciler', iconName: 'users' },
    ],
  },
  {
    id: 'akademik',
    title: 'AKADEMİK YÖNETİM',
    items: [
      {
        id: 'coach-haftalik',
        label: 'Haftalık Programlar',
        target: 'haftalik-program',
        iconName: 'calendar',
      },
      { id: 'coach-gorevler', label: 'Görev Yönetimi', target: 'gorevler', iconName: 'tasks' },
      {
        id: 'coach-calismalar',
        label: 'Çalışma & Kanıt Onayı',
        target: 'calismalar',
        iconName: 'check',
      },
      { id: 'coach-denemeler', label: 'Deneme Analizi', target: 'denemeler', iconName: 'spreadsheet' },
      {
        id: 'coach-gorusmeler',
        label: 'Veli ve Branş Görüşmeleri',
        target: 'gorusmeler',
        iconName: 'phone',
      },
    ],
  },
  {
    id: 'gelisim',
    title: 'ÖĞRENCİ GELİŞİMİ',
    items: [
      { id: 'coach-ligler', label: 'Ligler ve Sıralamalar', target: 'ligler', iconName: 'trophy' },
      { id: 'coach-xp', label: 'XP Yönetimi', target: 'xp', iconName: 'award' },
      { id: 'coach-oduller', label: 'Ödül Yönetimi', target: 'oduller', iconName: 'gift' },
    ],
  },
  {
    id: 'iletisim',
    title: 'İLETİŞİM',
    items: [
      {
        id: 'coach-mesajlar',
        label: 'Mesajlaşma & Frekans',
        target: 'mesajlar-frekans',
        iconName: 'message',
      },
      { id: 'coach-bildirimler', label: 'Bildirimler', target: 'bildirimler', iconName: 'bell' },
    ],
  },
  {
    id: 'yapay-zeka',
    title: 'YAPAY ZEKÂ',
    items: [
      { id: 'coach-ai-studyo', label: 'AI Koç Stüdyosu', target: 'ai-studyo', iconName: 'sparkles' },
    ],
  },
  {
    id: 'hesap',
    title: 'HESAP',
    items: [
      { id: 'coach-profilim', label: 'Profilim', target: 'profilim', iconName: 'profile' },
      { id: 'coach-paketlerim', label: 'Paketlerim', target: 'paketlerim', iconName: 'crown' },
      { id: 'coach-ayarlar', label: 'Ayarlar', target: 'ayarlar', iconName: 'settings' },
      { id: 'coach-cikis', label: 'Güvenli Çıkış', target: 'cikis', iconName: 'logout' },
    ],
  },
];

export const COACH_NAV_ITEMS: CoachNavItemConfig[] = COACH_NAV_GROUPS.flatMap((g) => g.items);

export function renderStudentNavIcon(iconName: StudentNavItemConfig['iconName']) {
  switch (iconName) {
    case 'home':
      return <Home className="w-4 h-4" />;
    case 'timer':
      return <Timer className="w-4 h-4" />;
    case 'spreadsheet':
      return <FileSpreadsheet className="w-4 h-4" />;
    case 'message':
      return <MessageSquare className="w-4 h-4" />;
    case 'globe':
      return <Globe className="w-4 h-4" />;
    case 'settings':
      return <Settings className="w-4 h-4" />;
  }
}

export function renderFantasyNavIcon(iconName: FantasyNavItemConfig['iconName']) {
  switch (iconName) {
    case 'sparkles':
      return <Sparkles className="w-4 h-4 text-[#38BDF8]" />;
    case 'user':
      return <User className="w-4 h-4 text-[#38BDF8]" />;
    case 'palette':
      return <Palette className="w-4 h-4 text-[#A78BFA]" />;
    case 'map':
      return <MapIcon className="w-4 h-4 text-[#10B981]" />;
    case 'swords':
      return <Swords className="w-4 h-4 text-[#F59E0B]" />;
    case 'backpack':
      return <Backpack className="w-4 h-4 text-[#38BDF8]" />;
    case 'chest':
      return <Gift className="w-4 h-4 text-[#F59E0B]" />;
    case 'gift':
      return <Gift className="w-4 h-4 text-[#D97706]" />;
    case 'award':
      return <Award className="w-4 h-4 text-[#10B981]" />;
    case 'wallet':
      return <Wallet className="w-4 h-4 text-[#F59E0B]" />;
    case 'receipt':
      return <Receipt className="w-4 h-4" />;
    case 'trophy':
      return <Trophy className="w-4 h-4 text-[#D97706]" />;
  }
}

export function renderCoachNavIcon(iconName: CoachNavItemConfig['iconName']) {
  switch (iconName) {
    case 'compass':
      return <Compass className="w-4 h-4" />;
    case 'users':
      return <Users className="w-4 h-4" />;
    case 'calendar':
      return <Calendar className="w-4 h-4" />;
    case 'tasks':
      return <ClipboardCheck className="w-4 h-4" />;
    case 'check':
      return <CheckSquare className="w-4 h-4" />;
    case 'spreadsheet':
      return <FileSpreadsheet className="w-4 h-4" />;
    case 'phone':
      return <PhoneCall className="w-4 h-4" />;
    case 'award':
      return <Award className="w-4 h-4 text-[#D97706]" />;
    case 'gift':
      return <Gift className="w-4 h-4 text-[#D97706]" />;
    case 'trophy':
      return <Trophy className="w-4 h-4 text-[#D97706]" />;
    case 'message':
      return <MessageSquare className="w-4 h-4" />;
    case 'bell':
      return <Bell className="w-4 h-4" />;
    case 'sparkles':
      return <Sparkles className="w-4 h-4 text-[#7C3AED]" />;
    case 'profile':
      return <UserCheck className="w-4 h-4" />;
    case 'crown':
      return <Crown className="w-4 h-4 text-[#D97706]" />;
    case 'settings':
      return <Settings className="w-4 h-4" />;
    case 'logout':
      return <LogOut className="w-4 h-4 text-[#DC2626]" />;
  }
}

export function isCoachNavItemActive(
  item: CoachNavItemConfig,
  activeTab: ActiveTab,
  activeCoachSection: CoachSectionTab,
  activeAccountSubTab?: AccountBillingSubTab
): boolean {
  if (item.target === 'mesajlar-frekans') {
    return (
      activeTab === 'mesajlar-frekans' ||
      activeTab === 'koc-mesajlasma' ||
      activeTab === 'frekans-co' ||
      activeTab === 'mesajlasma' ||
      activeTab === 'frekans'
    );
  }
  if (item.target === 'paket-profil') {
    return (
      activeTab === 'paket-profil' ||
      activeTab === 'paketlerim' ||
      (activeTab === 'koc-paneli' && activeCoachSection === 'profil')
    );
  }
  if (item.target === 'profilim') {
    return (
      (activeTab === 'paket-profil' && activeAccountSubTab === 'profile') ||
      (activeTab === 'koc-paneli' && activeCoachSection === 'profil')
    );
  }
  if (item.target === 'paketlerim') {
    return (
      activeTab === 'paketlerim' ||
      (activeTab === 'paket-profil' && activeAccountSubTab === 'packages')
    );
  }
  if (item.target === 'ayarlar' || item.target === 'bildirimler' || item.target === 'ai-studyo' || item.target === 'cikis') {
    return false;
  }
  if (activeTab !== 'koc-paneli') return false;
  if (item.target === 'xp') {
    return activeCoachSection === 'xp' || activeCoachSection === 'xp-odul';
  }
  if (item.target === 'oduller') {
    return activeCoachSection === 'oduller' || activeCoachSection === 'xp-odul';
  }
  if (item.target === 'gorusmeler') {
    return activeCoachSection === 'gorusmeler';
  }
  if (item.target === 'ogrenciler') {
    return activeCoachSection === 'ogrenciler' || activeCoachSection === 'raporlar';
  }
  if (item.target === 'haftalik-program') {
    return activeCoachSection === 'haftalik-program';
  }
  if (item.target === 'gorevler') {
    return activeCoachSection === 'gorevler';
  }
  if (item.target === 'kontrol') {
    return activeCoachSection === 'kontrol' || activeCoachSection === 'sorular';
  }
  return activeCoachSection === item.target;
}

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  student: StudentProfile;
  coachProfile?: CoachProfile;
  activeRole: UserRole;
  activeCoachSection?: CoachSectionTab;
  activeAccountSubTab?: AccountBillingSubTab;
  unreadMessageCount?: number;
  pendingDuelInvitesCount?: number;
  pendingClaimsCount?: number;
  unreadNotificationsCount?: number;
  isSuperAdmin?: boolean;
  isDemoSession?: boolean;
  adminEmail?: string;
  activeAdminModule?: AdminModuleTab;
  onSelectAdminModule?: (module: AdminModuleTab) => void;
  pendingPaymentsCount?: number;
  unreadAdminNotifications?: number;
  currentPlanName?: string;
  onSelectCoachNavItem?: (item: CoachNavItemConfig) => void;
  onOpenAiStudio?: () => void;
  onLogout: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function renderAdminModuleIcon(moduleId: AdminModuleTab) {
  switch (moduleId) {
    case 'overview':
      return <Crown className="w-4 h-4 text-[#D97706]" />;
    case 'game-world':
      return <Sparkles className="w-4 h-4 text-[#0F766E]" />;
    case 'kuzgun-arena':
      return <Swords className="w-4 h-4 text-[#5B21B6]" />;
    case 'equipment':
      return <Swords className="w-4 h-4 text-[#D97706]" />;
    case 'welcome-wheel':
      return <Gift className="w-4 h-4 text-[#10B981]" />;
    case 'users':
      return <Users className="w-4 h-4" />;
    case 'leagues':
      return <Trophy className="w-4 h-4 text-[#D97706]" />;
    case 'xp-economy':
      return <Award className="w-4 h-4 text-[#0F766E]" />;
    case 'plans':
      return <Layers className="w-4 h-4" />;
    case 'coaching-box':
      return <Package className="w-4 h-4 text-[#0F766E]" />;
    case 'yokatlas-legal':
      return <Scale className="w-4 h-4 text-[#5B21B6]" />;
    case 'bank':
      return <Landmark className="w-4 h-4" />;
    case 'payments':
      return <Receipt className="w-4 h-4" />;
    case 'announcements':
      return <Megaphone className="w-4 h-4" />;
    case 'audit':
      return <Bell className="w-4 h-4" />;
  }
}

export function Sidebar({
  activeTab,
  onSelectTab,
  student,
  coachProfile,
  activeRole,
  activeCoachSection = 'kontrol',
  activeAccountSubTab,
  unreadMessageCount = 0,
  pendingDuelInvitesCount = 0,
  pendingClaimsCount = 0,
  unreadNotificationsCount = 0,
  isSuperAdmin = false,
  isDemoSession = false,
  adminEmail,
  activeAdminModule = 'overview',
  onSelectAdminModule,
  pendingPaymentsCount = 0,
  unreadAdminNotifications = 0,
  currentPlanName,
  onSelectCoachNavItem,
  onOpenAiStudio,
  onLogout,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const isSuperAdminSession = Boolean(isSuperAdmin && !isDemoSession);
  const coachName = coachProfile?.full_name || student.coach_name;
  const coachTitle = coachProfile?.title || student.coach_title || 'Akademik Koç';
  const coachAvatar = coachProfile?.avatar_url || student.coach_avatar;

  return (
    <aside
      className={`sticky top-0 h-dvh min-h-0 z-30 bg-white student-dark:bg-[#0E1528] text-[#6B7280] student-dark:text-slate-400 transition-all duration-200 hidden md:flex flex-col border-r border-[#E5E7EB] student-dark:border-slate-700/50 shrink-0 print-hidden ${
        collapsed ? 'w-[72px]' : 'w-[236px] xl:w-[260px]'
      }`}
    >
      {/* Top Brand & Collapse Toggle */}
      <div className="px-4 py-4 border-b border-[#E5E7EB] student-dark:border-slate-700/50 flex items-center justify-between gap-2">
        {!collapsed ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#111827] student-dark:bg-gradient-to-br student-dark:from-sky-500 student-dark:to-violet-600 flex items-center justify-center font-extrabold text-white text-sm shrink-0">
              M
            </div>
            <div className="min-w-0">
              <div className="truncate font-extrabold text-[15px] tracking-tight leading-tight text-[#111827] student-dark:text-white">
                MAHFAZA<span className="mhfz-accent-text student-dark:text-sky-400">.CO</span>
              </div>
              {isSuperAdminSession ? (
                <div className="text-[10px] font-semibold tracking-wider uppercase text-[#D97706] leading-tight">
                  Süper Yönetici
                </div>
              ) : (
                <div className="text-[10px] font-semibold tracking-wider uppercase mhfz-accent-text student-dark:text-sky-400 leading-tight">
                  {activeRole === 'coach' ? 'Akademik Koç Paneli' : 'Academy Quest World'}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto w-8 h-8 rounded-xl bg-[#111827] student-dark:bg-gradient-to-br student-dark:from-sky-500 student-dark:to-violet-600 flex items-center justify-center font-extrabold text-white text-sm">
            M
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
          className="p-1.5 rounded-lg bg-[#F9FAFB] student-dark:bg-[#131B2E] hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] text-[#6B7280] student-dark:text-slate-300 hover:text-[#111827] student-dark:hover:text-white border border-[#E5E7EB] student-dark:border-slate-700/60 transition shrink-0"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Role & User Summary */}
      {isSuperAdminSession ? (
        !collapsed ? (
          <div className="px-4 py-3.5 border-b border-[#E5E7EB] space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[#D97706]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#111827] truncate">Süper Yönetici</div>
                <div className="text-[11px] text-[#6B7280] truncate">
                  {adminEmail || 'mahfaza.co@gmail.com'}
                </div>
              </div>
            </div>
            <div className="text-[11px] font-medium text-[#0F766E] inline-flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-[#D97706]" />
              Doğrulanmış Yetkili Oturumu
            </div>
          </div>
        ) : (
          <div className="py-3 flex flex-col items-center gap-1.5 border-b border-[#E5E7EB]">
            <div className="w-8 h-8 rounded-xl bg-[#F9FAFB] text-[#D97706] border border-[#E5E7EB] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <span className="text-[10px] font-bold text-[#111827]">ADMİN</span>
          </div>
        )
      ) : !collapsed ? (
        <div className="px-4 py-3.5 border-b border-[#E5E7EB] student-dark:border-slate-700/50 space-y-3">
          <div className="flex items-center gap-3">
            <UserAvatar
              src={activeRole === 'coach' ? coachAvatar : student.avatar_url}
              name={activeRole === 'coach' ? coachName : student.full_name}
              size="md"
              ringClassName="border border-[#E5E7EB] student-dark:border-sky-400/50"
            />
            <div className="min-w-0 flex-1">
              <h4 className="font-semibold text-sm text-[#111827] student-dark:text-slate-100 truncate">
                {activeRole === 'coach' ? coachName : student.full_name}
              </h4>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400 truncate">
                {activeRole === 'coach'
                  ? coachTitle
                  : `Sv. ${computeAcademicLevel(student.earned_xp_total).level} · ${student.league} Ligi`}
              </p>
            </div>
            {activeRole === 'student' && (
              <LeagueCrestSvg leagueName={student.league} size="sm" />
            )}
          </div>

          {currentPlanName && (
            <div className="flex items-center justify-between text-[11px] text-[#6B7280] student-dark:text-slate-400">
              <span>Aktif Plan</span>
              <span className="font-semibold text-[#0F766E] student-dark:text-sky-400 truncate max-w-[140px]">
                {currentPlanName}
              </span>
            </div>
          )}

          {activeRole === 'student' && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/50 text-xs">
              <div className="flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400 shrink-0" />
                <span className="font-bold text-[#111827] student-dark:text-amber-300 tabular-nums">{student.xp} XP</span>
              </div>
              <span aria-hidden="true" className="text-[#E5E7EB] student-dark:text-slate-700">·</span>
              <div className="flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400 animate-flame shrink-0" />
                <span className="font-bold text-[#111827] student-dark:text-slate-100 tabular-nums">{student.streak_days} Gün</span>
              </div>
            </div>
          )}

          <div
            className={`px-3 py-2 rounded-xl border text-[11px] font-bold tracking-wider uppercase flex items-center gap-2 ${
              activeRole === 'coach'
                ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                : 'bg-[#F9FAFB] student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-sky-500/25 text-[#111827] student-dark:text-sky-200'
            }`}
          >
            {activeRole === 'coach' ? (
              <Compass className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
            ) : (
              <GraduationCap className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400 shrink-0" />
            )}
            <span className="truncate">
              {activeRole === 'coach' ? 'AKADEMİK KOÇ PANELİ' : 'ÖĞRENCİ PANELİ'}
            </span>
          </div>
        </div>
      ) : (
        <div className="py-3 flex flex-col items-center gap-1.5 border-b border-[#E5E7EB] student-dark:border-slate-700/50">
          <UserAvatar
            src={activeRole === 'coach' ? coachAvatar : student.avatar_url}
            name={activeRole === 'coach' ? coachName : student.full_name}
            size="sm"
            ringClassName="border border-[#E5E7EB] student-dark:border-sky-400/50"
          />
          <span className="text-[10px] font-bold text-[#0F766E] student-dark:text-sky-400">
            {activeRole === 'coach' ? 'KOÇ' : student.exam_type}
          </span>
        </div>
      )}

      {/* Navigation Menus — Clean 6+6 Center Architecture */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3.5 space-y-4">
        {isSuperAdminSession ? (
          <div className="space-y-3">
            <div>
              {!collapsed && (
                <div className="px-3 mb-1.5 text-[11px] font-semibold text-[#6B7280]">
                  Yönetim Merkezi
                </div>
              )}
              <nav className="space-y-1" aria-label="Süper Yönetici Modülleri">
                {SUPER_ADMIN_MODULES.map((mod) => {
                  const badge =
                    mod.id === 'payments' && pendingPaymentsCount > 0
                      ? pendingPaymentsCount
                      : mod.id === 'audit' && unreadAdminNotifications > 0
                      ? unreadAdminNotifications
                      : undefined;
                  return (
                    <NavItem
                      key={mod.id}
                      icon={renderAdminModuleIcon(mod.id)}
                      label={mod.label}
                      active={activeTab === 'super-admin' && activeAdminModule === mod.id}
                      collapsed={collapsed}
                      badge={badge}
                      onClick={() => {
                        onSelectTab('super-admin');
                        onSelectAdminModule?.(mod.id);
                      }}
                    />
                  );
                })}
              </nav>
            </div>
          </div>
        ) : activeRole === 'coach' ? (
          <div className="space-y-4">
            {COACH_NAV_GROUPS.map((group) => (
              <div key={group.id}>
                {!collapsed && (
                  <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#94A3B8]">
                    {group.title}
                  </div>
                )}
                <nav className="space-y-0.5" aria-label={group.title}>
                  {group.items.map((item) => {
                    const active = isCoachNavItemActive(
                      item,
                      activeTab,
                      activeCoachSection,
                      activeAccountSubTab
                    );
                    const badge =
                      item.target === 'mesajlar-frekans' && unreadMessageCount > 0
                        ? unreadMessageCount
                        : item.target === 'oduller' && (pendingClaimsCount || 0) > 0
                        ? pendingClaimsCount
                        : item.target === 'bildirimler' && unreadNotificationsCount > 0
                        ? unreadNotificationsCount
                        : undefined;
                    const badgeColor = item.target === 'oduller' ? 'amber' : 'teal';

                    if (item.target === 'ai-studyo' && onOpenAiStudio) {
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={onOpenAiStudio}
                          title={collapsed ? item.label : undefined}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-[#6D28D9] transition group relative ${
                            collapsed ? 'justify-center px-2' : ''
                          }`}
                        >
                          <Sparkles className="w-4 h-4 shrink-0 text-[#7C3AED]" />
                          {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
                          {collapsed && (
                            <div className="absolute left-full ml-2 px-2.5 py-1 bg-[#111827] text-white text-xs rounded-lg shadow-lg opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition">
                              {item.label}
                            </div>
                          )}
                        </button>
                      );
                    }

                    return (
                      <NavItem
                        key={item.id}
                        icon={renderCoachNavIcon(item.iconName)}
                        label={item.label}
                        active={active}
                        collapsed={collapsed}
                        badge={badge}
                        badgeColor={badgeColor}
                        danger={item.target === 'cikis'}
                        onClick={() => {
                          if (item.target === 'cikis') {
                            onLogout();
                            return;
                          }
                          if (onSelectCoachNavItem) {
                            onSelectCoachNavItem(item);
                          } else if (
                            item.target === 'mesajlar-frekans' ||
                            item.target === 'paket-profil'
                          ) {
                            onSelectTab(item.target);
                          } else {
                            onSelectTab('koc-paneli');
                          }
                        }}
                      />
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              {!collapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-sky-600 student-dark:text-sky-400">
                  MAHFAZA AKADEMİ EVRENİ
                </div>
              )}
              <nav className="space-y-1" aria-label="Mahfaza Akademi Evreni">
                {FANTASY_NAV_ITEMS.map((item) => {
                  const isActive =
                    activeTab === item.id ||
                    (item.id === 'odul-magazasi' && activeTab === 'odul-taleplerim');
                  const badge =
                    item.id === 'kuzgun-arena' && pendingDuelInvitesCount > 0
                      ? pendingDuelInvitesCount
                      : undefined;
                  return (
                    <NavItem
                      key={item.id}
                      icon={renderFantasyNavIcon(item.iconName)}
                      label={item.label}
                      active={isActive}
                      collapsed={collapsed}
                      badge={badge}
                      onClick={() => onSelectTab(item.id)}
                    />
                  );
                })}
              </nav>
            </div>

            <div>
              {!collapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#94A3B8]">
                  AKADEMİK TAKİP
                </div>
              )}
              <nav className="space-y-1" aria-label="Akademik Takip">
                {STUDENT_NAV_ITEMS.map((item) => {
                  const badge =
                    item.id === 'mesajlasma' && unreadMessageCount > 0
                      ? unreadMessageCount
                      : undefined;
                  const isActive =
                    activeTab === item.id ||
                    (item.id === 'mesajlasma' && activeTab === 'koc-mesajlasma') ||
                    (item.id === 'frekans' && activeTab === 'frekans-co');
                  return (
                    <NavItem
                      key={item.id}
                      icon={renderStudentNavIcon(item.iconName)}
                      label={item.label}
                      active={isActive}
                      collapsed={collapsed}
                      badge={badge}
                      onClick={() => onSelectTab(item.id)}
                    />
                  );
                })}
              </nav>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Logout (Student & Super Admin; Coach has Güvenli Çıkış under HESAP) */}
      {(isSuperAdminSession || activeRole !== 'coach') && (
        <div className="p-3 border-t border-[#E5E7EB] student-dark:border-slate-700/50">
          <button
            type="button"
            onClick={onLogout}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-medium text-xs text-[#DC2626] student-dark:text-rose-400 hover:bg-[#FEF2F2] student-dark:hover:bg-rose-500/10 transition ${
              collapsed ? 'justify-center' : ''
            }`}
            title="Çıkış Yap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Çıkış Yap</span>}
          </button>
        </div>
      )}
    </aside>
  );
}

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  collapsed: boolean;
  badge?: number;
  badgeColor?: 'teal' | 'amber';
  danger?: boolean;
  onClick: () => void;
}

function NavItem({
  icon,
  label,
  active,
  collapsed,
  badge,
  badgeColor = 'teal',
  danger = false,
  onClick,
}: NavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition group relative border ${
        active
          ? 'mhfz-accent-soft student-dark:bg-sky-500/15 student-dark:border-sky-400/35 student-dark:text-sky-300 font-semibold'
          : danger
          ? 'border-transparent text-[#DC2626] font-medium hover:bg-[#FEF2F2]'
          : 'border-transparent text-[#64748B] student-dark:text-slate-300 font-medium hover:bg-[#F8FAFC] student-dark:hover:bg-[#131B2E] hover:text-[#0F172A] student-dark:hover:text-white'
      } ${collapsed ? 'justify-center px-2' : ''}`}
    >
      <span className={`shrink-0 ${active ? 'mhfz-accent-text student-dark:text-sky-400' : ''}`}>{icon}</span>
      {!collapsed && <span className="truncate flex-1 text-left">{label}</span>}
      {!collapsed && badge !== undefined && badge > 0 && (
        <span
          className={`px-1.5 py-0.5 rounded-md text-white text-[10px] font-bold tabular-nums ${
            badgeColor === 'amber' ? 'bg-[#D97706]' : 'mhfz-accent-bg'
          }`}
        >
          {badge}
        </span>
      )}
      {collapsed && (
        <div className="absolute left-full ml-2 px-2.5 py-1 bg-[#111827] text-white text-xs rounded-lg shadow-lg opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition">
          {label}
        </div>
      )}
    </button>
  );
}
