import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Bot,
  CheckCircle2,
  Compass,
  FileClock,
  Flame,
  Globe,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Users,
  Wallet,
  Shirt,
} from 'lucide-react';
import type {
  AcademicQuestBadge,
  AdminManagedProfile,
  AnimationIntensity,
  BadgeMetricKey,
  BadgeRarity,
  CharacterCatalogItem,
  CharacterGenderAppearance,
  CharacterSlotType,
  ExamType,
  FocusCompanionKind,
  GameWorldBadgeRule,
  GameWorldConfig,
  GameWorldNotificationConfig,
  GlobalQuestKind,
  GlobalQuestTemplate,
  LeagueSeasonConfig,
  PaymentSettings,
  SubscriptionAuditLog,
  WorldRegionConfig,
  WorldRegionVisualKey,
  XpEconomyConfig,
  XpPackageOffer,
  XpTransaction,
} from '../../types';
import {
  DEFAULT_GAME_WORLD_CONFIG,
  DEFAULT_LEAGUE_SEASON_CONFIG,
  DEFAULT_XP_ECONOMY_CONFIG,
  normalizeGameWorldConfig,
} from '../../config/leagueAndXpConfig';
import {
  CHARACTER_SLOT_LABELS,
  DEFAULT_CHARACTER_CATALOG,
  DEFAULT_XP_TOPUP_SETTINGS,
  mergeCharacterCatalog,
} from '../../config/fantasyAcademyCatalog';
import { validateBankSettingsForPayment } from '../../services/xpTopUpService';
import {
  rollbackGameWorldConfigByAdmin,
  saveGameWorldConfigByAdmin,
} from '../../services/commercialService';
import { AdminLeaguesSeasonsModule } from './AdminLeaguesSeasonsModule';
import { AdminXpEconomyAuditModule } from './AdminXpEconomyAuditModule';
import { SuperAdminCosmeticCatalogTab } from './SuperAdminCosmeticCatalogTab';

export type GameWorldControlTab =
  | 'general'
  | 'leagues'
  | 'xp-economy'
  | 'quests'
  | 'badges'
  | 'pomodoro'
  | 'ai-policies'
  | 'world-regions'
  | 'ranking'
  | 'notifications'
  | 'theme'
  | 'character-catalog'
  | 'xp-topup'
  | 'audit';

const GAME_WORLD_TABS: Array<{ id: GameWorldControlTab; label: string; icon: React.ReactNode }> = [
  { id: 'general', label: '1. Genel Oyun Ayarları', icon: <Globe className="w-3.5 h-3.5" /> },
  { id: 'leagues', label: '2. Lig ve Sezon Yönetimi', icon: <Trophy className="w-3.5 h-3.5" /> },
  { id: 'xp-economy', label: '3. XP Ekonomi Yönetimi', icon: <Award className="w-3.5 h-3.5" /> },
  { id: 'quests', label: '4. Görev ve Boss Görevleri', icon: <Swords className="w-3.5 h-3.5" /> },
  { id: 'badges', label: '5. Başarı ve Rozet Yönetimi', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'pomodoro', label: '6. Pomodoro ve Odak Arenası', icon: <Timer className="w-3.5 h-3.5" /> },
  { id: 'ai-policies', label: '7. Akademik AI Politikaları', icon: <Bot className="w-3.5 h-3.5" /> },
  { id: 'world-regions', label: '8. Öğrenci Oyun Dünyası (9 Bölge)', icon: <Compass className="w-3.5 h-3.5" /> },
  { id: 'ranking', label: '9. Sıralama ve Rekabet', icon: <Users className="w-3.5 h-3.5" /> },
  { id: 'notifications', label: '10. Bildirim ve Etkinlikler', icon: <Bell className="w-3.5 h-3.5" /> },
  { id: 'theme', label: '11. Görsel Tema ve Animasyon', icon: <Palette className="w-3.5 h-3.5" /> },
  { id: 'character-catalog', label: '12. Karakter & Kostüm Kataloğu', icon: <Shirt className="w-3.5 h-3.5" /> },
  { id: 'xp-topup', label: '13. XP Paketleri & Havale Kuralları', icon: <Wallet className="w-3.5 h-3.5" /> },
  { id: 'audit', label: '14. Denetim & Yayın Geçmişi', icon: <FileClock className="w-3.5 h-3.5" /> },
];

const QUEST_KIND_LABELS: Record<GlobalQuestKind, string> = {
  daily: 'Günlük Görev',
  weekly: 'Haftalık Görev',
  mastery: 'Ustalık Görevi',
  boss: 'Boss Görevi',
  seasonal: 'Sezon Görevi',
  group: 'Grup Görevi',
  challenge: 'Özel Challenge',
};

const METRIC_LABELS: Record<BadgeMetricKey, string> = {
  approved_total: 'Onaylanan Kayıt + Kanıt Sayısı',
  streak_days: 'Kesintisiz Çalışma Serisi (Gün)',
  pomodoro_count: 'Geçerli Pomodoro Oturumu',
  completed_tasks: 'Tamamlanan Koç Görevi',
  exam_count: 'Kaydedilen Deneme Sınavı',
  earned_xp_total: 'Kalıcı XP Eşiği',
  solved_questions: 'Toplam Çözülen Soru',
  total_study_minutes: 'Toplam Çalışma Dakikası',
};

export const RARITY_LABELS: Record<BadgeRarity, string> = {
  yaygin: 'Sıradan',
  nadir: 'Nadir',
  epik: 'Destansı',
  efsanevi: 'Efsanevi',
  mitik: 'Mitik',
  sezon_ozel: 'Sezon Özel',
};

const VISUAL_KEY_LABELS: Record<WorldRegionVisualKey, string> = {
  academy: 'Akademi Şehri',
  forest: 'Bilgi Ormanı',
  fortress: 'Problem Kalesi',
  stage: 'Türkçe/Edebiyat Sahnesi',
  atlas: 'Tarih Atlası',
  lab: 'Fen Laboratuvarı',
  arena: 'Sınav Arenası',
  temple: 'Odak Tapınağı',
  tower: 'Ustalık Kulesi',
};

const RANKING_GROUP_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'ALL', label: 'Tüm Öğrenciler (Genel)' },
  { id: 'LGS', label: 'LGS Grubu' },
  { id: 'KPSS', label: 'KPSS Grubu' },
  { id: 'YKS', label: 'Tüm YKS' },
  { id: 'YKS_sayisal', label: 'YKS Sayısal' },
  { id: 'YKS_esit_agirlik', label: 'YKS Eşit Ağırlık' },
  { id: 'YKS_sozel', label: 'YKS Sözel' },
  { id: 'YKS_dil', label: 'YKS Dil' },
];

const NOTIFICATION_TOGGLE_LABELS: Array<{
  key: keyof GameWorldNotificationConfig;
  label: string;
  desc: string;
}> = [
  { key: 'onTaskAssigned', label: 'Yeni Görev Atandığında', desc: 'Koç öğrenciye görev atadığında bildirim üretir.' },
  { key: 'onBossQuestPublished', label: 'Yeni Boss Görevi Açıldığında', desc: 'Boss veya etkinlik görevi yayınlandığında bildirir.' },
  { key: 'onSeasonStart', label: 'Yeni Sezon Başladığında', desc: 'Aktif sezon geçişlerinde duyuru/bildirim gösterir.' },
  { key: 'onLeaguePromotion', label: 'Lig Yükseldiğinde', desc: 'Öğrenci yeni lige terfi ettiğinde bildirim ve kutlama açar.' },
  { key: 'onBadgeEarned', label: 'Rozet Kazanıldığında', desc: 'Başarı rozetleri açıldığında bildirim gösterir.' },
  { key: 'onLevelUp', label: 'Seviye Atlandığında', desc: 'Kalıcı XP ile akademik seviye yükselince kutlama açar.' },
  { key: 'onCoachProgramPublished', label: 'Koç Programı Yayınladığında', desc: 'Haftalık program öğrenciye yayınlandığında bildirir.' },
  { key: 'onProofApproved', label: 'Kanıt / Çalışma Onaylandığında', desc: 'Koç çalışma veya kanıtı onaylayınca öğrenciye iletir.' },
  { key: 'onRevisionRequested', label: 'Revizyon İstendiğinde', desc: 'Koç düzeltme istediğinde öğrenciye uyarısı düşer.' },
  { key: 'onMessageReceived', label: 'Yeni Mesaj Geldiğinde', desc: 'Öğrenci-koç mesajlaşmasında canlı bildirim üretir.' },
  { key: 'onRewardApproved', label: 'Ödül Talebi Güncellendiğinde', desc: 'Ödül onay/red işlemlerinde öğrenciye bildirim gider.' },
  { key: 'onWorldAnnouncement', label: 'Oyun Dünyası Duyurularında', desc: 'Süper Yönetici dünya duyurusu veya banner yayınladığında.' },
];

interface ConfigDiffRow {
  section: string;
  field: string;
  currentValue: string;
  newValue: string;
}

function computeGameWorldDiffs(
  live: GameWorldConfig,
  draft: GameWorldConfig
): ConfigDiffRow[] {
  const diffs: ConfigDiffRow[] = [];
  const push = (section: string, field: string, a: unknown, b: unknown) => {
    const sa = typeof a === 'string' ? a : JSON.stringify(a);
    const sb = typeof b === 'string' ? b : JSON.stringify(b);
    if (sa !== sb) {
      diffs.push({ section, field, currentValue: sa, newValue: sb });
    }
  };

  push('Genel Oyun Ayarları', 'Dünya Başlığı', live.general.worldName, draft.general.worldName);
  push('Genel Oyun Ayarları', 'Sezon Sloganı', live.general.seasonTagline, draft.general.seasonTagline);
  push(
    'Genel Oyun Ayarları',
    'Altın (Gold) Ekonomisi',
    live.general.goldEnabled ? 'Açık' : 'Kapalı',
    draft.general.goldEnabled ? 'Açık' : 'Kapalı'
  );
  push(
    'Genel Oyun Ayarları',
    'Koç Maks. Aktif Boss Görevi',
    String(live.general.coachMaxActiveBossQuests),
    String(draft.general.coachMaxActiveBossQuests)
  );

  push(
    'Görev ve Boss',
    'Küresel Görev Sayısı / Aktif',
    `${live.globalQuests.length} toplam (${live.globalQuests.filter((q) => q.active).length} aktif)`,
    `${draft.globalQuests.length} toplam (${draft.globalQuests.filter((q) => q.active).length} aktif)`
  );
  if (JSON.stringify(live.globalQuests) !== JSON.stringify(draft.globalQuests)) {
    diffs.push({
      section: 'Görev ve Boss',
      field: 'Görev İçerikleri / Ödülleri',
      currentValue: `${live.globalQuests.map((q) => q.title).slice(0, 2).join(', ')}...`,
      newValue: `${draft.globalQuests.map((q) => q.title).slice(0, 2).join(', ')}...`,
    });
  }

  if (JSON.stringify(live.badges) !== JSON.stringify(draft.badges)) {
    diffs.push({
      section: 'Başarı ve Rozet',
      field: 'Rozet Kataloğu',
      currentValue: `${live.badges.filter((b) => b.active).length}/${live.badges.length} aktif`,
      newValue: `${draft.badges.filter((b) => b.active).length}/${draft.badges.length} aktif`,
    });
  }

  push('Pomodoro Arenası', 'Ön Tanımlı Süreler (dk)', live.pomodoro.presetMinutes.join(', '), draft.pomodoro.presetMinutes.join(', '));
  push('Pomodoro Arenası', 'Kısa / Uzun Mola (dk)', `${live.pomodoro.shortBreakMinutes}/${live.pomodoro.longBreakMinutes}`, `${draft.pomodoro.shortBreakMinutes}/${draft.pomodoro.longBreakMinutes}`);
  push('Pomodoro Arenası', 'Min. Geçerli Süre / Günlük Limit', `${live.pomodoro.minValidMinutes} dk · ${live.pomodoro.dailySessionLimit}/gün`, `${draft.pomodoro.minValidMinutes} dk · ${draft.pomodoro.dailySessionLimit}/gün`);
  push('Pomodoro Arenası', 'Ödül (XP / Sezon Puanı)', `+${live.pomodoro.xpReward} / +${live.pomodoro.seasonPointsReward}`, `+${draft.pomodoro.xpReward} / +${draft.pomodoro.seasonPointsReward}`);
  push('Pomodoro Arenası', 'Varsayılan Eşlikçi', live.pomodoro.defaultCompanion, draft.pomodoro.defaultCompanion);

  push('AI Politikaları', 'Maks. Günlük Süre / Soru', `${live.aiPolicies.maxDailyMinutes} dk · ${live.aiPolicies.maxDailyQuestions} soru`, `${draft.aiPolicies.maxDailyMinutes} dk · ${draft.aiPolicies.maxDailyQuestions} soru`);
  push('AI Politikaları', 'Min. Dinlenme / Zorluk / Mod', `${live.aiPolicies.minRestDaysPerWeek} gün · ${live.aiPolicies.maxDifficulty} · ${live.aiPolicies.defaultDistributionMode}`, `${draft.aiPolicies.minRestDaysPerWeek} gün · ${draft.aiPolicies.maxDifficulty} · ${draft.aiPolicies.defaultDistributionMode}`);
  push('AI Politikaları', 'Ön Koşul & Aralıklı Tekrar', `${live.aiPolicies.enforcePrerequisites ? 'Zorunlu' : 'Esnek'} · [${live.aiPolicies.spacedRepetitionDays.join(',')}]`, `${draft.aiPolicies.enforcePrerequisites ? 'Zorunlu' : 'Esnek'} · [${draft.aiPolicies.spacedRepetitionDays.join(',')}]`);

  if (JSON.stringify(live.regions) !== JSON.stringify(draft.regions)) {
    diffs.push({
      section: 'Oyun Dünyası (8 Bölge)',
      field: 'Bölge Yapılandırması',
      currentValue: `${live.regions.filter((r) => r.active).length} aktif bölge`,
      newValue: `${draft.regions.filter((r) => r.active).length} aktif bölge`,
    });
  }

  push('Sıralama Kuralları', 'Etkin Sınav Grupları', live.rankingRules.enabledGroups.join(', '), draft.rankingRules.enabledGroups.join(', '));
  push('Sıralama Kuralları', 'Min. Adil Grup / Gizlilik İzni', `${live.rankingRules.minCohortSizeForFairSplit} kişi · ${live.rankingRules.allowStudentPrivacyOptOut ? 'Gizlilik Açık' : 'Gizlilik Kapalı'}`, `${draft.rankingRules.minCohortSizeForFairSplit} kişi · ${draft.rankingRules.allowStudentPrivacyOptOut ? 'Gizlilik Açık' : 'Gizlilik Kapalı'}`);

  if (JSON.stringify(live.notifications) !== JSON.stringify(draft.notifications)) {
    const liveOn = Object.values(live.notifications).filter(Boolean).length;
    const draftOn = Object.values(draft.notifications).filter(Boolean).length;
    diffs.push({
      section: 'Bildirim Kuralları',
      field: 'Aktif Olay Tetikleyicileri',
      currentValue: `${liveOn}/12 aktif`,
      newValue: `${draftOn}/12 aktif`,
    });
  }

  push('Tema & Hareket', 'Öğrenci / Koç Vurgu Rengi', `${live.themeAndMotion.studentAccentColor} / ${live.themeAndMotion.coachAccentColor}`, `${draft.themeAndMotion.studentAccentColor} / ${draft.themeAndMotion.coachAccentColor}`);
  push('Tema & Hareket', 'Animasyon Yoğunluğu & Ana Mod', `${live.themeAndMotion.animationIntensity} · ${live.themeAndMotion.studentDefaultHomeMode}`, `${draft.themeAndMotion.animationIntensity} · ${draft.themeAndMotion.studentDefaultHomeMode}`);
  push('Tema & Hareket', 'Öne Çıkan Etkinlik / Duyuru Şeridi', `${live.themeAndMotion.featuredEventTitle} | ${live.themeAndMotion.worldAnnouncementBanner || '—'}`, `${draft.themeAndMotion.featuredEventTitle} | ${draft.themeAndMotion.worldAnnouncementBanner || '—'}`);

  if (JSON.stringify(live.characterCatalog || []) !== JSON.stringify(draft.characterCatalog || [])) {
    const lc = (live.characterCatalog || []).filter((i) => i.active).length;
    const dc = (draft.characterCatalog || []).filter((i) => i.active).length;
    diffs.push({
      section: 'Karakter Kataloğu',
      field: 'Kostüm & Eşya Kataloğu',
      currentValue: `${lc} aktif eşya`,
      newValue: `${dc} aktif eşya`,
    });
  }

  if (JSON.stringify(live.xpTopUp || {}) !== JSON.stringify(draft.xpTopUp || {})) {
    const lp = live.xpTopUp?.packages?.length || 0;
    const dp = draft.xpTopUp?.packages?.length || 0;
    diffs.push({
      section: 'XP Paketleri & Havale',
      field: 'Paketler & IBAN Kuralları',
      currentValue: `${live.xpTopUp?.enabled ? 'Açık' : 'Kapalı'} · ${lp} paket`,
      newValue: `${draft.xpTopUp?.enabled ? 'Açık' : 'Kapalı'} · ${dp} paket`,
    });
  }

  return diffs;
}

interface AdminGameWorldControlCenterProps {
  actorId: string;
  actorEmail: string;
  actorName: string;
  gameWorldConfig?: GameWorldConfig;
  leagueSeasonConfig?: LeagueSeasonConfig;
  xpEconomyConfig?: XpEconomyConfig;
  paymentSettings?: PaymentSettings;
  allProfiles: AdminManagedProfile[];
  adminXpTransactions?: XpTransaction[];
  adminXpTransactionsError?: string | null;
  auditLogs: SubscriptionAuditLog[];
  onRefreshCommercial: () => Promise<void>;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

export function AdminGameWorldControlCenter({
  actorId,
  actorEmail,
  actorName,
  gameWorldConfig = DEFAULT_GAME_WORLD_CONFIG,
  leagueSeasonConfig = DEFAULT_LEAGUE_SEASON_CONFIG,
  xpEconomyConfig = DEFAULT_XP_ECONOMY_CONFIG,
  paymentSettings,
  allProfiles,
  adminXpTransactions = [],
  adminXpTransactionsError = null,
  auditLogs,
  onRefreshCommercial,
  onFeedback,
}: AdminGameWorldControlCenterProps) {
  const normalizedLive = useMemo(
    () => normalizeGameWorldConfig(gameWorldConfig),
    [gameWorldConfig]
  );

  const [activeTab, setActiveTab] = useState<GameWorldControlTab>('general');
  const [draft, setDraft] = useState<GameWorldConfig>(normalizedLive);
  const [publishReason, setPublishReason] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const diffs = useMemo(
    () => computeGameWorldDiffs(normalizedLive, draft),
    [normalizedLive, draft]
  );
  const hasDraftChanges = diffs.length > 0;

  useEffect(() => {
    if (!hasDraftChanges) {
      setDraft(normalizedLive);
    }
  }, [normalizedLive, hasDraftChanges]);

  const studentsCount = useMemo(
    () => allProfiles.filter((p) => p.role === 'student' && !p.is_suspended).length,
    [allProfiles]
  );
  const coachesCount = useMemo(
    () => allProfiles.filter((p) => p.role === 'coach' && !p.is_suspended).length,
    [allProfiles]
  );

  const gameWorldAuditLogs = useMemo(
    () =>
      auditLogs.filter(
        (l) =>
          l.action.startsWith('game_world_') ||
          l.action.includes('league_season') ||
          l.action.includes('xp_economy') ||
          l.action.includes('xp_transaction')
      ),
    [auditLogs]
  );

  const handlePublishDraft = async () => {
    if (publishing) return;
    setPublishing(true);
    const changedSections = Array.from(new Set(diffs.map((d) => d.section)));
    const res = await saveGameWorldConfigByAdmin({
      actorId,
      actorEmail,
      actorName,
      nextConfig: draft,
      previousConfig: normalizedLive,
      reason: publishReason,
      changedSectionLabels: changedSections,
      affectedStudentsCount: studentsCount,
      affectedCoachesCount: coachesCount,
    });
    setPublishing(false);
    if (!res.ok) {
      onFeedback({ type: 'error', text: res.error || 'Oyun Dünyası ayarları yayınlanamadı.' });
      return;
    }
    setPreviewModalOpen(false);
    setPublishReason('');
    if (res.savedConfig) {
      setDraft(res.savedConfig);
    }
    onFeedback({
      type: 'success',
      text: `Mahfaza Akademi Dünyası v${res.savedConfig?.version ?? normalizedLive.version + 1} yayına alındı ve denetim günlüğüne işlendi.`,
    });
    await onRefreshCommercial();
  };

  const handleRollback = async () => {
    if (!normalizedLive.previousSnapshot || rollingBack) return;
    setRollingBack(true);
    const res = await rollbackGameWorldConfigByAdmin({
      actorId,
      actorEmail,
      actorName,
      currentConfig: normalizedLive,
      reason: `v${normalizedLive.version} sürümünden önceki sürüme geri dönüş`,
    });
    setRollingBack(false);
    if (!res.ok) {
      onFeedback({ type: 'error', text: res.error || 'Önceki sürüme geri dönülemedi.' });
      return;
    }
    if (res.restoredConfig) {
      setDraft(res.restoredConfig);
    }
    onFeedback({
      type: 'success',
      text: 'Önceki Oyun Dünyası sürümü geri yüklendi ve aktif hâle getirildi.',
    });
    await onRefreshCommercial();
  };

  const handleAddGlobalQuest = () => {
    const newQ: GlobalQuestTemplate = {
      id: `gq-custom-${Date.now()}`,
      title: 'Yeni Akademi Görevi',
      description: 'Hedef odaklı çalışma ve doğrulama görevi.',
      kind: 'weekly',
      examTypes: ['YKS', 'LGS', 'KPSS'],
      subject: 'Genel',
      targetQuestions: 50,
      durationMinutes: 90,
      xpReward: 75,
      seasonPointsReward: 90,
      requiresProof: true,
      completionCriteria: 'Çalışma kaydı ve kanıt onayı',
      active: true,
    };
    setDraft((prev) => ({ ...prev, globalQuests: [newQ, ...prev.globalQuests] }));
  };

  const handleAddBadge = () => {
    const newB: GameWorldBadgeRule = {
      id: `badge-custom-${Date.now()}`,
      title: 'Yeni Akademi Rozeti',
      description: 'Gerçek akademik metrikle otomatik açılan rozet.',
      category: 'disiplin',
      metricKey: 'approved_total',
      progressTarget: 10,
      xpReward: 50,
      rarity: 'nadir',
      active: true,
    };
    setDraft((prev) => ({ ...prev, badges: [newB, ...prev.badges] }));
  };

  const toggleExamInList = (list: ExamType[], exam: ExamType): ExamType[] => {
    if (list.includes(exam)) {
      return list.length > 1 ? list.filter((e) => e !== exam) : list;
    }
    return [...list, exam];
  };

  return (
    <div className="space-y-6">
      {/* Persistent Draft -> Preview -> Publish Command Bar */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#D97706]" />
              MAHAFAZA GAME WORLD CONTROL CENTER · v{normalizedLive.version}
            </div>
            <h3 className="text-xl font-extrabold text-[#111827] mt-1">
              Merkezi Oyunlaştırma, AI Politikaları ve Ekonomi Yönetim Stüdyosu
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Tüm değişiklikler önce taslakta birikir, Önizleme ekranında mevcut ve yeni değerleri
              karşılaştırdıktan sonra tek tıkla yayına alınır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {normalizedLive.previousSnapshot && (
              <button
                type="button"
                disabled={rollingBack}
                onClick={() => void handleRollback()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#D97706] text-xs font-bold text-[#111827] inline-flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#D97706]" />
                {rollingBack ? 'Geri Dönülüyor...' : 'Önceki Sürüme Geri Dön'}
              </button>
            )}
            {hasDraftChanges && (
              <button
                type="button"
                onClick={() => setDraft(normalizedLive)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-bold text-[#6B7280] hover:text-[#111827] transition"
              >
                Taslağı Sıfırla
              </button>
            )}
            <button
              type="button"
              disabled={!hasDraftChanges}
              onClick={() => setPreviewModalOpen(true)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                hasDraftChanges
                  ? 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                  : 'bg-[#F3F4F6] text-[#9CA3AF] cursor-not-allowed'
              }`}
            >
              <Save className="w-4 h-4" />
              {hasDraftChanges
                ? `Önizle & Yayınla (${diffs.length} değişiklik)`
                : 'Canlı Sürüm Güncel'}
            </button>
          </div>
        </div>

        {/* 12-Tab Horizontal Sub-Navigation */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-[#F3F4F6] pb-1">
          {GAME_WORLD_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                activeTab === t.id
                  ? 'bg-[#111827] text-white'
                  : 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: GENEL OYUN AYARLARI */}
      {activeTab === 'general' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Genel Oyun Dünyası ve Ekonomi Politikaları
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Akademi Dünyası başlığı, Altın (Gold) biriminin aktifliği ve koç görev kotalarını yönetin.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Akademi Dünyası Başlığı</label>
              <input
                type="text"
                value={draft.general.worldName}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, general: { ...p.general, worldName: e.target.value } }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827] font-semibold"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Koç Başına Maks. Aktif Boss Görevi
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={draft.general.coachMaxActiveBossQuests}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    general: {
                      ...p.general,
                      coachMaxActiveBossQuests: Math.max(1, Number(e.target.value) || 3),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827] font-bold tabular-nums"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-[#111827] mb-1">Dünya Sloganı / Alt Başlık</label>
              <input
                type="text"
                value={draft.general.seasonTagline}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    general: { ...p.general, seasonTagline: e.target.value },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827]"
              />
            </div>
            <div className="md:col-span-2 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-[#111827]">
                  Altın (Gold) İkincil Para Birimi Durumu
                </div>
                <p className="text-[11px] text-[#6B7280]">{draft.general.goldNote}</p>
              </div>
              <label className="inline-flex items-center gap-2 font-bold text-[#111827] px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] shrink-0">
                <input
                  type="checkbox"
                  checked={draft.general.goldEnabled}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      general: { ...p.general, goldEnabled: e.target.checked },
                    }))
                  }
                  className="accent-[#0F766E] w-4 h-4"
                />
                {draft.general.goldEnabled ? 'Gold Aktif' : 'Gold Pasif (XP Odaklı)'}
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LİG VE SEZON YÖNETİMİ */}
      {activeTab === 'leagues' && (
        <AdminLeaguesSeasonsModule
          actorId={actorId}
          actorEmail={actorEmail}
          actorName={actorName}
          config={leagueSeasonConfig}
          allProfiles={allProfiles}
          adminXpTransactions={adminXpTransactions}
          onRefreshCommercial={onRefreshCommercial}
          onFeedback={onFeedback}
        />
      )}

      {/* TAB 3: XP EKONOMİ YÖNETİMİ */}
      {activeTab === 'xp-economy' && (
        <AdminXpEconomyAuditModule
          actorId={actorId}
          actorEmail={actorEmail}
          actorName={actorName}
          config={xpEconomyConfig}
          leagues={leagueSeasonConfig.leagues}
          goldEnabled={draft.general.goldEnabled}
          allProfiles={allProfiles}
          adminXpTransactions={adminXpTransactions}
          adminXpTransactionsError={adminXpTransactionsError}
          gameWorldConfig={draft}
          onApplyGameWorldCatalogPrices={async (nextCatalog, reason) => {
            const nextConfig: GameWorldConfig = {
              ...normalizedLive,
              characterCatalog: nextCatalog,
            };
            const res = await saveGameWorldConfigByAdmin({
              actorId,
              actorEmail,
              actorName,
              nextConfig,
              previousConfig: normalizedLive,
              reason,
            });
            if (res.ok) {
              setDraft((prev) => ({ ...prev, characterCatalog: nextCatalog }));
              await onRefreshCommercial();
            }
            return res;
          }}
          auditLogs={auditLogs}
          onRefreshCommercial={onRefreshCommercial}
          onFeedback={onFeedback}
        />
      )}

      {/* TAB 4: GÖREV VE BOSS GÖREVLERİ */}
      {activeTab === 'quests' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-extrabold text-[#111827]">
                Küresel Görevler, Boss Görevleri ve Etkinlik Şablonları ({draft.globalQuests.length})
              </h4>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Yayınlanan aktif görevler hedef sınav türündeki öğrencilerin Bugün &amp; Görevlerim ekranlarında görünür.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddGlobalQuest}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Yeni Görev / Boss Ekle
            </button>
          </div>

          <div className="space-y-3">
            {draft.globalQuests.map((q) => (
              <div
                key={q.id}
                className={`rounded-2xl border p-4 space-y-3 text-xs ${
                  q.active ? 'bg-[#F9FAFB] border-[#E5E7EB]' : 'bg-white border-dashed border-[#D1D5DB] opacity-70'
                }`}
              >
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-[#111827] mb-1">Görev Başlığı</label>
                    <input
                      type="text"
                      value={q.title}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id ? { ...item, title: e.target.value } : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-bold text-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Görev Türü</label>
                    <select
                      value={q.kind}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id
                              ? { ...item, kind: e.target.value as GlobalQuestKind }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                    >
                      {(Object.keys(QUEST_KIND_LABELS) as GlobalQuestKind[]).map((k) => (
                        <option key={k} value={k}>
                          {QUEST_KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Ders / Odak</label>
                    <input
                      type="text"
                      value={q.subject}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id ? { ...item, subject: e.target.value } : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Hedef Soru</label>
                    <input
                      type="number"
                      min={0}
                      value={q.targetQuestions}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id
                              ? { ...item, targetQuestions: Math.max(0, Number(e.target.value) || 0) }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Süre (dk)</label>
                    <input
                      type="number"
                      min={0}
                      value={q.durationMinutes}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id
                              ? { ...item, durationMinutes: Math.max(0, Number(e.target.value) || 0) }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Kalıcı XP Ödülü</label>
                    <input
                      type="number"
                      min={0}
                      value={q.xpReward}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id
                              ? { ...item, xpReward: Math.max(0, Number(e.target.value) || 0) }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-bold text-[#0F766E]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Sezon Puanı</label>
                    <input
                      type="number"
                      min={0}
                      value={q.seasonPointsReward}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id
                              ? {
                                  ...item,
                                  seasonPointsReward: Math.max(0, Number(e.target.value) || 0),
                                }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-bold text-[#D97706]"
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-1.5">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                      <input
                        type="checkbox"
                        checked={q.requiresProof}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            globalQuests: p.globalQuests.map((item) =>
                              item.id === q.id
                                ? { ...item, requiresProof: e.target.checked }
                                : item
                            ),
                          }))
                        }
                        className="accent-[#0F766E]"
                      />
                      Kanıt Gerekli
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                      <input
                        type="checkbox"
                        checked={q.active}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            globalQuests: p.globalQuests.map((item) =>
                              item.id === q.id ? { ...item, active: e.target.checked } : item
                            ),
                          }))
                        }
                        className="accent-[#0F766E]"
                      />
                      Aktif
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">
                      Açıklama (Neden verildiği &amp; ne yapılacağı)
                    </label>
                    <input
                      type="text"
                      value={q.description}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id ? { ...item, description: e.target.value } : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Tamamlama Ölçütü</label>
                    <input
                      type="text"
                      value={q.completionCriteria}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          globalQuests: p.globalQuests.map((item) =>
                            item.id === q.id
                              ? { ...item, completionCriteria: e.target.value }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#6B7280]">Hedef Sınavlar:</span>
                    {(['YKS', 'LGS', 'KPSS'] as ExamType[]).map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            globalQuests: p.globalQuests.map((item) =>
                              item.id === q.id
                                ? { ...item, examTypes: toggleExamInList(item.examTypes, ex) }
                                : item
                            ),
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg font-bold border transition ${
                          q.examTypes.includes(ex)
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#6B7280] border-[#E5E7EB]'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        globalQuests: p.globalQuests.filter((item) => item.id !== q.id),
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg text-[#DC2626] hover:bg-[#FEF2F2] font-semibold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Kaldır
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: BAŞARI VE ROZET YÖNETİMİ */}
      {activeTab === 'badges' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-extrabold text-[#111827]">
                Başarı Rozetleri ve İlerleme Eşikleri ({draft.badges.length})
              </h4>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Rozetler yalnızca öğrencinin gerçek akademik kayıtları eşiği geçtiğinde açılır; sahte açılmış rozet üretilmez.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddBadge}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Yeni Rozet Ekle
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {draft.badges.map((b) => (
              <div
                key={b.id}
                className={`rounded-2xl border p-4 space-y-3 text-xs ${
                  b.active ? 'bg-[#F9FAFB] border-[#E5E7EB]' : 'bg-white border-dashed border-[#D1D5DB] opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={b.title}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        badges: p.badges.map((item) =>
                          item.id === b.id ? { ...item, title: e.target.value } : item
                        ),
                      }))
                    }
                    className="font-extrabold text-sm text-[#111827] bg-white rounded-xl border border-[#E5E7EB] px-3 py-1.5 flex-1"
                  />
                  <label className="inline-flex items-center gap-1.5 font-bold text-[#111827] px-2.5 py-1.5 rounded-xl bg-white border border-[#E5E7EB]">
                    <input
                      type="checkbox"
                      checked={b.active}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          badges: p.badges.map((item) =>
                            item.id === b.id ? { ...item, active: e.target.checked } : item
                          ),
                        }))
                      }
                      className="accent-[#0F766E]"
                    />
                    Aktif
                  </label>
                </div>

                <input
                  type="text"
                  value={b.description}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      badges: p.badges.map((item) =>
                        item.id === b.id ? { ...item, description: e.target.value } : item
                      ),
                    }))
                  }
                  className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#4B5563]"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Ölçülen Gerçek Metrik</label>
                    <select
                      value={b.metricKey}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          badges: p.badges.map((item) =>
                            item.id === b.id
                              ? { ...item, metricKey: e.target.value as BadgeMetricKey }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827]"
                    >
                      {(Object.keys(METRIC_LABELS) as BadgeMetricKey[]).map((mk) => (
                        <option key={mk} value={mk}>
                          {METRIC_LABELS[mk]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Nadirlik</label>
                    <select
                      value={b.rarity}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          badges: p.badges.map((item) =>
                            item.id === b.id
                              ? { ...item, rarity: e.target.value as BadgeRarity }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827]"
                    >
                      {(Object.keys(RARITY_LABELS) as BadgeRarity[]).map((rk) => (
                        <option key={rk} value={rk}>
                          {RARITY_LABELS[rk]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Hedef Eşik</label>
                    <input
                      type="number"
                      min={1}
                      value={b.progressTarget}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          badges: p.badges.map((item) =>
                            item.id === b.id
                              ? { ...item, progressTarget: Math.max(1, Number(e.target.value) || 1) }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 font-bold text-[#111827] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#111827] mb-1">Kategori</label>
                    <select
                      value={b.category}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          badges: p.badges.map((item) =>
                            item.id === b.id
                              ? {
                                  ...item,
                                  category: e.target.value as AcademicQuestBadge['category'],
                                }
                              : item
                          ),
                        }))
                      }
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-[#111827]"
                    >
                      <option value="disiplin">Disiplin</option>
                      <option value="odak">Odak</option>
                      <option value="deneme">Deneme</option>
                      <option value="kanit">Kanıt</option>
                      <option value="lig">Lig</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: POMODORO VE ODAK ARENASI */}
      {activeTab === 'pomodoro' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Pomodoro ve Odak Arenası Merkezi Kuralları
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Öğrenci Odak Arenası süre seçeneklerini, mola sürelerini, günlük limiti ve eşlikçi görselini tek yerden yönetin.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs tabular-nums">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#111827] mb-1">
                Hazır Odak Süreleri (dk, virgülle ayırın)
              </label>
              <input
                type="text"
                value={draft.pomodoro.presetMinutes.join(', ')}
                onChange={(e) => {
                  const nums = e.target.value
                    .split(',')
                    .map((s) => Math.max(5, Math.min(180, Number(s.trim()) || 0)))
                    .filter((n) => n >= 5);
                  if (nums.length > 0) {
                    setDraft((p) => ({
                      ...p,
                      pomodoro: { ...p.pomodoro, presetMinutes: nums },
                    }));
                  }
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Kısa Mola (dk)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={draft.pomodoro.shortBreakMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      shortBreakMinutes: Math.max(1, Number(e.target.value) || 5),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Uzun Mola (dk)</label>
              <input
                type="number"
                min={5}
                max={60}
                value={draft.pomodoro.longBreakMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      longBreakMinutes: Math.max(5, Number(e.target.value) || 15),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#111827] mb-1">Min. Geçerli Süre (dk)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={draft.pomodoro.minValidMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      minValidMinutes: Math.max(5, Number(e.target.value) || 15),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Günlük Oturum Limiti</label>
              <input
                type="number"
                min={1}
                max={24}
                value={draft.pomodoro.dailySessionLimit}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      dailySessionLimit: Math.max(1, Number(e.target.value) || 8),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Oturum Kalıcı XP</label>
              <input
                type="number"
                min={0}
                value={draft.pomodoro.xpReward}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      xpReward: Math.max(0, Number(e.target.value) || 0),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#0F766E]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Oturum Sezon Puanı</label>
              <input
                type="number"
                min={0}
                value={draft.pomodoro.seasonPointsReward}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      seasonPointsReward: Math.max(0, Number(e.target.value) || 0),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#D97706]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Varsayılan Odak Eşlikçisi
              </label>
              <select
                value={draft.pomodoro.defaultCompanion}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    pomodoro: {
                      ...p.pomodoro,
                      defaultCompanion: e.target.value as FocusCompanionKind,
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-semibold text-[#111827]"
              >
                <option value="crystal">Odak Kristali (Crystal)</option>
                <option value="tree">Akademi Ağacı (Tree)</option>
                <option value="fire">Bilgi Ateşi (Fire)</option>
                <option value="energy">Gelişim Enerjisi (Energy)</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between font-semibold text-[#111827]">
                <span>Öğrenci Özel Süre (Kronometre) Kullanabilsin</span>
                <input
                  type="checkbox"
                  checked={draft.pomodoro.allowCustomMinutes}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      pomodoro: { ...p.pomodoro, allowCustomMinutes: e.target.checked },
                    }))
                  }
                  className="accent-[#0F766E] w-4 h-4"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: AKADEMİK AI POLİTİKALARI */}
      {activeTab === 'ai-policies' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              AI Koç Stüdyosu Akademik Planlama Sınırları ve Politikaları
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              AI destekli haftalık program oluşturucu burada belirlenen maksimum günlük çalışma yükü, dinlenme günü ve tekrar aralıklarına uyar.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs tabular-nums">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Günlük Maks. Çalışma Süresi (dk)
              </label>
              <input
                type="number"
                min={60}
                max={720}
                step={30}
                value={draft.aiPolicies.maxDailyMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: {
                      ...p.aiPolicies,
                      maxDailyMinutes: Math.max(60, Number(e.target.value) || 360),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Günlük Maks. Soru Hedefi
              </label>
              <input
                type="number"
                min={20}
                max={600}
                step={10}
                value={draft.aiPolicies.maxDailyQuestions}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: {
                      ...p.aiPolicies,
                      maxDailyQuestions: Math.max(20, Number(e.target.value) || 220),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Haftalık Min. Dinlenme Günü
              </label>
              <input
                type="number"
                min={0}
                max={3}
                value={draft.aiPolicies.minRestDaysPerWeek}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: {
                      ...p.aiPolicies,
                      minRestDaysPerWeek: Math.max(0, Math.min(3, Number(e.target.value) || 0)),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Varsayılan Dağılım Modu</label>
              <select
                value={draft.aiPolicies.defaultDistributionMode}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: {
                      ...p.aiPolicies,
                      defaultDistributionMode: e.target.value as 'dengeli' | 'zayif_agirlikli' | 'branş_odakli',
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-semibold text-[#111827]"
              >
                <option value="zayif_agirlikli">Zayıf Branş Ağırlıklı</option>
                <option value="dengeli">Dengeli Dağılım</option>
                <option value="branş_odakli">Branş Odaklı</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Maksimum Zorluk Seviyesi</label>
              <select
                value={draft.aiPolicies.maxDifficulty}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: {
                      ...p.aiPolicies,
                      maxDifficulty: e.target.value as 'Kolay' | 'Orta' | 'Zor',
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-semibold text-[#111827]"
              >
                <option value="Kolay">Kolay</option>
                <option value="Orta">Orta</option>
                <option value="Zor">Zor (Tam Müfredat)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Aralıklı Tekrar Günleri (virgülle)
              </label>
              <input
                type="text"
                value={draft.aiPolicies.spacedRepetitionDays.join(', ')}
                onChange={(e) => {
                  const arr = e.target.value
                    .split(',')
                    .map((s) => Math.max(1, Number(s.trim()) || 0))
                    .filter((n) => n >= 1);
                  if (arr.length > 0) {
                    setDraft((p) => ({
                      ...p,
                      aiPolicies: { ...p.aiPolicies, spacedRepetitionDays: arr },
                    }));
                  }
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between font-semibold text-[#111827]">
              <span>Müfredat Ön Koşul Sıralamasını Zorunlu Tut</span>
              <input
                type="checkbox"
                checked={draft.aiPolicies.enforcePrerequisites}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: { ...p.aiPolicies, enforcePrerequisites: e.target.checked },
                  }))
                }
                className="accent-[#0F766E] w-4 h-4"
              />
            </label>
            <label className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between font-semibold text-[#111827]">
              <span>Yayın Öncesi Koç Onayı Zorunlu</span>
              <input
                type="checkbox"
                checked={draft.aiPolicies.coachReviewRequiredBeforePublish}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiPolicies: {
                      ...p.aiPolicies,
                      coachReviewRequiredBeforePublish: e.target.checked,
                    },
                  }))
                }
                className="accent-[#0F766E] w-4 h-4"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 8: ÖĞRENCİ OYUN DÜNYASI (8 BÖLGE) */}
      {activeTab === 'world-regions' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Akademi Dünyası Harita Bölgeleri ({draft.regions.length})
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Öğrenci ana sayfasındaki bölgelerin başlıklarını, hangi sınavlara görüneceğini ve kilit açılma eşiklerini belirleyin.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[...draft.regions]
              .sort((a, b) => a.order - b.order)
              .map((reg) => (
                <div
                  key={reg.id}
                  className={`rounded-2xl border p-4 space-y-3 text-xs ${
                    reg.active ? 'bg-[#F9FAFB] border-[#E5E7EB]' : 'bg-white border-dashed border-[#D1D5DB] opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: reg.accentColor }}
                      />
                      <input
                        type="text"
                        value={reg.title}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id ? { ...r, title: e.target.value } : r
                            ),
                          }))
                        }
                        className="font-extrabold text-sm text-[#111827] bg-white rounded-xl border border-[#E5E7EB] px-2.5 py-1.5 flex-1"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 font-bold text-[#111827]">
                      <input
                        type="checkbox"
                        checked={reg.active}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id ? { ...r, active: e.target.checked } : r
                            ),
                          }))
                        }
                        className="accent-[#0F766E]"
                      />
                      Aktif
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Alt Başlık</label>
                      <input
                        type="text"
                        value={reg.subtitle}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id ? { ...r, subtitle: e.target.value } : r
                            ),
                          }))
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Bölge Tipi &amp; Renk</label>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#4B5563] flex-1 truncate">
                          {VISUAL_KEY_LABELS[reg.visualKey]}
                        </span>
                        <input
                          type="color"
                          value={reg.accentColor}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              regions: p.regions.map((r) =>
                                r.id === reg.id ? { ...r, accentColor: e.target.value } : r
                              ),
                            }))
                          }
                          className="w-9 h-[32px] rounded-lg border border-[#E5E7EB] bg-white p-0.5"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 tabular-nums">
                    <div>
                      <label className="block font-semibold text-[#6B7280] mb-1">Min. Kayıt</label>
                      <input
                        type="number"
                        min={0}
                        value={reg.minLogs}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id
                                ? { ...r, minLogs: Math.max(0, Number(e.target.value) || 0) }
                                : r
                            ),
                          }))
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#6B7280] mb-1">Min. Soru</label>
                      <input
                        type="number"
                        min={0}
                        value={reg.minSolvedQuestions}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id
                                ? {
                                    ...r,
                                    minSolvedQuestions: Math.max(0, Number(e.target.value) || 0),
                                  }
                                : r
                            ),
                          }))
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#6B7280] mb-1">Min. Hakimiyet %</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={reg.minMasteryPercent}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id
                                ? {
                                    ...r,
                                    minMasteryPercent: Math.max(
                                      0,
                                      Math.min(100, Number(e.target.value) || 0)
                                    ),
                                  }
                                : r
                            ),
                          }))
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#111827]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#6B7280]">Sınavlar:</span>
                    {(['YKS', 'LGS', 'KPSS'] as ExamType[]).map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            regions: p.regions.map((r) =>
                              r.id === reg.id
                                ? { ...r, allowedExams: toggleExamInList(r.allowedExams, ex) }
                                : r
                            ),
                          }))
                        }
                        className={`px-2 py-1 rounded-lg font-bold border transition ${
                          reg.allowedExams.includes(ex)
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#6B7280] border-[#E5E7EB]'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TAB 9: SIRALAMA VE REKABET KURALLARI */}
      {activeTab === 'ranking' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Sıralama Grupları, Adil Havuz ve Gizlilik Kuralları
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              YKS alan kırılımları, küçük kohort durumunda Genel Sıralama birleştirme eşiği ve öğrenci gizlilik ayarlarını yönetin.
            </p>
          </div>

          <div>
            <div className="text-xs font-bold text-[#111827] mb-2">Etkin Rekabet Grupları</div>
            <div className="flex flex-wrap gap-2">
              {RANKING_GROUP_OPTIONS.map((opt) => {
                const enabled = draft.rankingRules.enabledGroups.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setDraft((p) => {
                        const cur = p.rankingRules.enabledGroups;
                        const next = enabled
                          ? cur.length > 1
                            ? cur.filter((x) => x !== opt.id)
                            : cur
                          : [...cur, opt.id];
                        return { ...p, rankingRules: { ...p.rankingRules, enabledGroups: next } };
                      })
                    }
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                      enabled
                        ? 'bg-[#0F766E] border-[#0F766E] text-white'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#6B7280]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Adil Alt Grup Minimum Öğrenci Eşiği
              </label>
              <input
                type="number"
                min={2}
                max={30}
                value={draft.rankingRules.minCohortSizeForFairSplit}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rankingRules: {
                      ...p.rankingRules,
                      minCohortSizeForFairSplit: Math.max(2, Number(e.target.value) || 4),
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-bold text-[#111827] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Yetersiz Kohort Birleşik Havuz Etiketi
              </label>
              <input
                type="text"
                value={draft.rankingRules.fallbackGroupLabel}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rankingRules: { ...p.rankingRules, fallbackGroupLabel: e.target.value },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between font-semibold text-[#111827]">
              <span>Öğrenci Sıralama Gizliliği İzni</span>
              <input
                type="checkbox"
                checked={draft.rankingRules.allowStudentPrivacyOptOut}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rankingRules: {
                      ...p.rankingRules,
                      allowStudentPrivacyOptOut: e.target.checked,
                    },
                  }))
                }
                className="accent-[#0F766E] w-4 h-4"
              />
            </label>
            <label className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between font-semibold text-[#111827]">
              <span>Terfi / Düşme Bölgelerini Göster</span>
              <input
                type="checkbox"
                checked={draft.rankingRules.showPromotionDemotionZones}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rankingRules: {
                      ...p.rankingRules,
                      showPromotionDemotionZones: e.target.checked,
                    },
                  }))
                }
                className="accent-[#0F766E] w-4 h-4"
              />
            </label>
            <label className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between font-semibold text-[#111827]">
              <span>Yalnızca Doğrulanmış XP Say</span>
              <input
                type="checkbox"
                checked={draft.rankingRules.requireVerifiedXpOnly}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rankingRules: {
                      ...p.rankingRules,
                      requireVerifiedXpOnly: e.target.checked,
                    },
                  }))
                }
                className="accent-[#0F766E] w-4 h-4"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 10: BİLDİRİM VE ETKİNLİK YÖNETİMİ */}
      {activeTab === 'notifications' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Gerçek Bildirim Tetikleyicileri &amp; Etkinlik Bildirim Kuralları
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Hangi akademik ve oyun olaylarının kullanıcı bildirim merkezine canlı düşeceğini seçin. Okundu durumu tüm cihazlarda kalıcı saklanır.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {NOTIFICATION_TOGGLE_LABELS.map((item) => (
              <label
                key={item.key}
                className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 flex items-start justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="font-bold text-[#111827]">{item.label}</div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.notifications[item.key]}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      notifications: { ...p.notifications, [item.key]: e.target.checked },
                    }))
                  }
                  className="accent-[#0F766E] w-4 h-4 mt-1 shrink-0"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* TAB 11: GÖRSEL TEMA VE ANİMASYON YÖNETİMİ */}
      {activeTab === 'theme' && (
        <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
          <div>
            <h4 className="text-base font-extrabold text-[#111827]">
              Görsel Tema, Hareket Yoğunluğu ve Öne Çıkan Etkinlik Kartı
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Öğrenci ve koç arayüz vurgularını, animasyon seviyesini (reduced-motion uyumlu) ve dünya duyuru şeridini ayarlayın.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Öğrenci Vurgu Rengi</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={draft.themeAndMotion.studentAccentColor}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      themeAndMotion: { ...p.themeAndMotion, studentAccentColor: e.target.value },
                    }))
                  }
                  className="w-12 h-[42px] rounded-xl border border-[#E5E7EB] bg-white p-1"
                />
                <span className="font-mono font-bold text-[#111827]">
                  {draft.themeAndMotion.studentAccentColor}
                </span>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Koç Vurgu Rengi</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={draft.themeAndMotion.coachAccentColor}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      themeAndMotion: { ...p.themeAndMotion, coachAccentColor: e.target.value },
                    }))
                  }
                  className="w-12 h-[42px] rounded-xl border border-[#E5E7EB] bg-white p-1"
                />
                <span className="font-mono font-bold text-[#111827]">
                  {draft.themeAndMotion.coachAccentColor}
                </span>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">Animasyon Yoğunluğu</label>
              <select
                value={draft.themeAndMotion.animationIntensity}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    themeAndMotion: {
                      ...p.themeAndMotion,
                      animationIntensity: e.target.value as AnimationIntensity,
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-semibold text-[#111827]"
              >
                <option value="off">Kapalı (Sıfır Animasyon)</option>
                <option value="reduced">Azaltılmış (Hafif Geçiş)</option>
                <option value="standard">Standart (Dengeli)</option>
                <option value="cinematic">Sinematik (Tam Kutlama)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Öğrenci Varsayılan Ana Ekran
              </label>
              <select
                value={draft.themeAndMotion.studentDefaultHomeMode}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    themeAndMotion: {
                      ...p.themeAndMotion,
                      studentDefaultHomeMode: e.target.value as 'game_world' | 'compact_classic',
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 font-semibold text-[#111827]"
              >
                <option value="game_world">Akademi Oyun Dünyası (Harita Açık)</option>
                <option value="compact_classic">Kompakt Klasik Mod</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Öne Çıkan Etkinlik Başlığı
              </label>
              <input
                type="text"
                value={draft.themeAndMotion.featuredEventTitle}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    themeAndMotion: { ...p.themeAndMotion, featuredEventTitle: e.target.value },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827] font-semibold"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111827] mb-1">
                Öne Çıkan Etkinlik Alt Metni
              </label>
              <input
                type="text"
                value={draft.themeAndMotion.featuredEventSubtitle}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    themeAndMotion: { ...p.themeAndMotion, featuredEventSubtitle: e.target.value },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-[#111827] mb-1">
                Üst Dünya Duyuru Şeridi (Boş bırakılırsa gizlenir)
              </label>
              <input
                type="text"
                value={draft.themeAndMotion.worldAnnouncementBanner}
                placeholder="Örn: Bu hafta sonu Tüm Deneme Analizleri +100 Sezon Puanı kazandırıyor!"
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    themeAndMotion: {
                      ...p.themeAndMotion,
                      worldAnnouncementBanner: e.target.value,
                    },
                  }))
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827]"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 12: KARAKTER & KOSTÜM KATALOĞU */}
      {activeTab === 'character-catalog' && (
        <SuperAdminCosmeticCatalogTab
          rawCatalog={draft.characterCatalog}
          xpEconomyConfig={xpEconomyConfig}
          adminXpTransactions={adminXpTransactions}
          onChangeCatalog={(nextCatalog) =>
            setDraft((prev) => ({ ...prev, characterCatalog: nextCatalog }))
          }
          onFeedback={onFeedback}
        />
      )}

      {/* TAB 13: XP PAKETLERİ & HAVALE KURALLARI */}
      {activeTab === 'xp-topup' && (() => {
        const xpTopUp = draft.xpTopUp || DEFAULT_XP_TOPUP_SETTINGS;
        const updateTopUp = (patch: Partial<typeof xpTopUp>) => {
          setDraft((p) => ({
            ...p,
            xpTopUp: { ...(p.xpTopUp || DEFAULT_XP_TOPUP_SETTINGS), ...patch },
          }));
        };
        const updatePkg = (id: string, patch: Partial<XpPackageOffer>) => {
          updateTopUp({
            packages: xpTopUp.packages.map((pkg) => (pkg.id === id ? { ...pkg, ...patch } : pkg)),
          });
        };
        const addPkg = () => {
          const nextOrder = xpTopUp.packages.length + 1;
          updateTopUp({
            packages: [
              ...xpTopUp.packages,
              {
                id: `xp-pkg-${Date.now().toString(36)}`,
                name: 'Yeni XP Paketi',
                xpAmount: 1000,
                bonusPercent: 15,
                bonusXp: 150,
                priceTry: 100,
                badgeLabel: '+%15 Bonus',
                active: true,
                sortOrder: nextOrder,
              },
            ],
          });
        };

        return (
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  XP Paketleri &amp; Havale / IBAN Kuralları
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Harcanabilir XP paket fiyatlarını ve IBAN yönergesini düzenleyin. Satın alınan XP paketleri akademik lig puanını etkilemez.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-bold text-[#111827]">
                  <input
                    type="checkbox"
                    checked={xpTopUp.enabled}
                    onChange={(e) => updateTopUp({ enabled: e.target.checked })}
                    className="accent-[#0F766E]"
                  />
                  Paket Vitrinini Göster
                </label>
                <button
                  type="button"
                  onClick={addPkg}
                  className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#111827] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Yeni Paket
                </button>
              </div>
            </div>

            {(() => {
              const bankValidation = validateBankSettingsForPayment(paymentSettings);
              return (
                <div
                  className={`rounded-2xl border p-4 text-xs space-y-1 ${
                    bankValidation.valid
                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                      : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                  }`}
                >
                  <div className="font-extrabold">
                    Mevcut IBAN Durumu:{' '}
                    {bankValidation.valid && paymentSettings?.iban
                      ? `${paymentSettings.bank_name} · ${paymentSettings.iban} (Mod-97 Geçerli)`
                      : bankValidation.reason}
                  </div>
                  <p>
                    Öğrencilerin canlı sipariş oluşturabilmesi ve Koçların ödeme doğrulayarak atomik XP yüklemesi için onaylı veritabanı geçişi (<code className="font-mono">supabase_xp_topup_leaderboard_security_migration.sql</code>) çalıştırılmış olmalıdır.
                  </p>
                </div>
              );
            })()}

            <div>
              <label className="block text-xs font-semibold text-[#111827] mb-1">
                Öğrenci Cüzdanı Havale / IBAN Açıklama Metni
              </label>
              <textarea
                rows={2}
                value={xpTopUp.ibanNote}
                onChange={(e) => updateTopUp({ ibanNote: e.target.value })}
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#111827]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {xpTopUp.packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={pkg.name}
                      onChange={(e) => updatePkg(pkg.id, { name: e.target.value })}
                      className="font-extrabold text-sm text-[#111827] bg-white rounded-xl border border-[#E5E7EB] px-3 py-1.5 flex-1"
                    />
                    <label className="inline-flex items-center gap-1.5 font-bold text-[#111827]">
                      <input
                        type="checkbox"
                        checked={pkg.active}
                        onChange={(e) => updatePkg(pkg.id, { active: e.target.checked })}
                        className="accent-[#0F766E]"
                      />
                      Aktif
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Fiyat (TL)</label>
                      <input
                        type="number"
                        min={1}
                        value={pkg.priceTry}
                        onChange={(e) =>
                          updatePkg(pkg.id, { priceTry: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Ana XP</label>
                      <input
                        type="number"
                        min={1}
                        value={pkg.xpAmount}
                        onChange={(e) =>
                          updatePkg(pkg.id, { xpAmount: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#0F766E]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Bonus XP</label>
                      <input
                        type="number"
                        min={0}
                        value={pkg.bonusXp}
                        onChange={(e) =>
                          updatePkg(pkg.id, { bonusXp: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 font-bold text-[#D97706]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#111827] mb-1">Etiket</label>
                      <input
                        type="text"
                        value={pkg.badgeLabel || ''}
                        onChange={(e) => updatePkg(pkg.id, { badgeLabel: e.target.value })}
                        placeholder="+%10 Bonus"
                        className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[#111827]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* TAB 14: İŞLEM GEÇMİŞİ VE YÖNETİM DENETİMİ */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Taslak Karşılaştırma &amp; Sürüm Durumu (v{normalizedLive.version})
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Etkilenen aktif kullanıcılar: {studentsCount} öğrenci, {coachesCount} koç.
                </p>
              </div>
              {hasDraftChanges && (
                <button
                  type="button"
                  onClick={() => setPreviewModalOpen(true)}
                  className="min-h-[38px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold"
                >
                  Önizle &amp; Yayınla ({diffs.length})
                </button>
              )}
            </div>

            {diffs.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Taslak ile canlı sürüm (v{normalizedLive.version}) tamamen eşleşiyor.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F9FAFB] text-[#6B7280]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-bold">Modül</th>
                      <th className="px-3.5 py-2.5 font-bold">Alan</th>
                      <th className="px-3.5 py-2.5 font-bold">Mevcut Değer</th>
                      <th className="px-3.5 py-2.5 font-bold">Yeni Değer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {diffs.map((d, idx) => (
                      <tr key={`${d.section}-${d.field}-${idx}`}>
                        <td className="px-3.5 py-2.5 font-bold text-[#111827]">{d.section}</td>
                        <td className="px-3.5 py-2.5 text-[#4B5563]">{d.field}</td>
                        <td className="px-3.5 py-2.5 text-[#6B7280] break-all">{d.currentValue}</td>
                        <td className="px-3.5 py-2.5 font-bold text-[#0F766E] break-all">{d.newValue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-3">
            <h4 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
              <FileClock className="w-4 h-4 text-[#0F766E]" />
              Oyun Dünyası Yayın &amp; Denetim Kayıtları ({gameWorldAuditLogs.length})
            </h4>
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {gameWorldAuditLogs.length === 0 ? (
                <p className="text-xs text-[#6B7280]">Henüz Oyun Dünyası denetim kaydı bulunmuyor.</p>
              ) : (
                gameWorldAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F766E]">{log.action}</span>
                      <span className="text-[11px] text-[#6B7280] tabular-nums">
                        {new Date(log.created_at).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    {log.reason && <div className="font-semibold text-[#111827]">{log.reason}</div>}
                    <div className="text-[11px] text-[#6B7280]">
                      Yönetici: {log.actor_email}
                      {log.metadata && typeof log.metadata.version === 'number'
                        ? ` · Sürüm v${log.metadata.version}`
                        : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW & PUBLISH CONFIRM MODAL */}
      {previewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E5E7EB] max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#0F766E] inline-flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-[#D97706]" />
                  Yayın Önizlemesi · v{normalizedLive.version} → v{normalizedLive.version + 1}
                </div>
                <h4 className="text-lg font-extrabold text-[#111827] mt-0.5">
                  Değişiklikleri Onayla ve Yayına Al
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-bold text-[#6B7280]"
              >
                Kapat
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                <div className="text-[#6B7280]">Değişen Alan</div>
                <div className="text-lg font-extrabold text-[#111827]">{diffs.length}</div>
              </div>
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                <div className="text-[#6B7280]">Etkilenen Öğrenci</div>
                <div className="text-lg font-extrabold text-[#0F766E]">{studentsCount}</div>
              </div>
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                <div className="text-[#6B7280]">Etkilenen Koç</div>
                <div className="text-lg font-extrabold text-[#111827]">{coachesCount}</div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F9FAFB] text-[#6B7280] sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-bold">Modül</th>
                    <th className="px-3 py-2 font-bold">Mevcut</th>
                    <th className="px-3 py-2 font-bold">Yeni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {diffs.map((d, idx) => (
                    <tr key={`modal-diff-${idx}`}>
                      <td className="px-3 py-2 font-semibold text-[#111827]">
                        {d.section} · {d.field}
                      </td>
                      <td className="px-3 py-2 text-[#6B7280] break-all">{d.currentValue}</td>
                      <td className="px-3 py-2 font-bold text-[#0F766E] break-all">{d.newValue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827] mb-1">
                Yayın Notu (Audit Log)
              </label>
              <input
                type="text"
                value={publishReason}
                onChange={(e) => setPublishReason(e.target.value)}
                placeholder="Örn: Sezon 1 Boss görevleri ve Pomodoro 45 dk preset eklendi..."
                className="w-full min-h-[40px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#111827]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-bold text-[#111827]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublishDraft()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                {publishing ? 'Yayınlanıyor...' : 'Onayla ve Tüm Platformda Yayınla'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
