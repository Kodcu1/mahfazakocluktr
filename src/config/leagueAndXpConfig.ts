import type {
  AcademicQuestBadge,
  AytField,
  BadgeMetricKey,
  CoachXpLimitConfig,
  CosmeticFrameConfig,
  CosmeticTitleConfig,
  ExamResult,
  ExamType,
  GameWorldBadgeRule,
  GameWorldConfig,
  GameWorldConfigSnapshot,
  GlobalQuestTemplate,
  LeagueSeasonConfig,
  LeagueStageConfig,
  PomodoroSession,
  RealXpEventKey,
  SeasonConfig,
  StudyLog,
  StudyProof,
  StudyTask,
  WorldRegionConfig,
  XpEconomyConfig,
  XpRuleConfig,
  XpTransaction,
} from '../types';
import {
  DEFAULT_CHARACTER_CATALOG,
  DEFAULT_XP_TOPUP_SETTINGS,
  mergeCharacterCatalog,
} from './fantasyAcademyCatalog';

export const LEAGUE_CONFIG_ANNOUNCEMENT_TITLE = '__MAHFAZA_CFG__:league_season_v1';
export const XP_ECONOMY_CONFIG_ANNOUNCEMENT_TITLE = '__MAHFAZA_CFG__:xp_economy_v1';
export const GAME_WORLD_CONFIG_ANNOUNCEMENT_TITLE = '__MAHFAZA_CFG__:game_world_v1';

export const DEFAULT_LEAGUE_STAGES: LeagueStageConfig[] = [
  {
    id: 'league-cirak',
    name: 'Çırak',
    worldTitle: 'Akademiye İlk Adım',
    description: 'Planlı çalışma ritmini kuran ve ilk onaylı görevlerini tamamlayan başlangıç seviyesi.',
    iconName: 'shield',
    accentColor: '#64748B',
    sortOrder: 1,
    minXp: 0,
    maxXp: 499,
    promotionRule: '500 Kalıcı XP barajına ulaşarak Bronz lige yükselir.',
    demotionRule: 'Alt sınır ligi olduğu için düşme uygulanmaz.',
    rewardLabel: 'Çırak Akademi Arması',
    active: true,
  },
  {
    id: 'league-bronz',
    name: 'Bronz',
    worldTitle: 'Başlangıç Çemberi',
    description: 'Düzenli çalışma alışkanlığını oturtan öğrencilerin ilk rekabet basamağı.',
    iconName: 'shield',
    accentColor: '#B45309',
    sortOrder: 2,
    minXp: 500,
    maxXp: 1199,
    promotionRule: '1.200 Kalıcı XP barajına ulaşarak Gümüş lige terfi eder.',
    demotionRule: 'Sezon içi aktiflik düşerse alt sıralama uyarısı gösterilir.',
    rewardLabel: 'Bronz Muhafız Arması',
    active: true,
  },
  {
    id: 'league-gumus',
    name: 'Gümüş',
    worldTitle: 'İstikrar Ligi',
    description: 'Haftalık programını düzenli takip eden ve kanıt onayları biriktiren öğrenciler.',
    iconName: 'award',
    accentColor: '#475569',
    sortOrder: 3,
    minXp: 1200,
    maxXp: 2499,
    promotionRule: '2.500 Kalıcı XP barajını geçerek Altın lige terfi eder.',
    demotionRule: 'Kazanılmış toplam XP korunur; sezon sonunda alt dilim düşme bölgesinde yer alır.',
    rewardLabel: 'İstikrar Ünvanı',
    active: true,
  },
  {
    id: 'league-altin',
    name: 'Altın',
    worldTitle: 'Odak ve Disiplin Ligi',
    description: 'Deneme analizini ve soru hedeflerini istikrarlı biçimde tamamlayan öğrenciler.',
    iconName: 'trophy',
    accentColor: '#D97706',
    sortOrder: 4,
    minXp: 2500,
    maxXp: 4499,
    promotionRule: '4.500 Kalıcı XP barajıyla Platin lige çıkar.',
    demotionRule: 'Sezon sonunda aktif dönem puanı alt sırada kalırsa küme uyarısı alır.',
    rewardLabel: 'Altın Madalya Arması',
    active: true,
  },
  {
    id: 'league-platin',
    name: 'Platin',
    worldTitle: 'Yüksek Tempo Ligi',
    description: 'Koç görevlerini kanıtlı biçimde tamamlayan ve haftalık hedefin üstüne çıkanlar.',
    iconName: 'gem',
    accentColor: '#0EA5E9',
    sortOrder: 5,
    minXp: 4500,
    maxXp: 6999,
    promotionRule: '7.000 Kalıcı XP ile Zümrüt ligine yükselir.',
    demotionRule: 'Haftalık minimum çalışma disiplini sağlanmazsa sıralama geriler.',
    rewardLabel: 'Platin Stratejist Arması',
    active: true,
  },
  {
    id: 'league-zumrut',
    name: 'Zümrüt',
    worldTitle: 'Derin Kavrama Ligi',
    description: 'Eksik kapatma görevleri ve aktif tekrar disipliniyle netlerini istikrarlı artıranlar.',
    iconName: 'gem',
    accentColor: '#059669',
    sortOrder: 6,
    minXp: 7000,
    maxXp: 10499,
    promotionRule: '10.500 Kalıcı XP barajında Safir ligine yükselir.',
    demotionRule: 'Sezon sonunda alt %15 dilimde yer alırsa uyarı tetiklenir.',
    rewardLabel: 'Zümrüt Analist Arması',
    active: true,
  },
  {
    id: 'league-safir',
    name: 'Safir',
    worldTitle: 'Akademik Kurmay Ligi',
    description: 'Yüksek odak blokları ve düzenli deneme analiziyle öne çıkan seçkin öğrenciler.',
    iconName: 'sparkles',
    accentColor: '#2563EB',
    sortOrder: 7,
    minXp: 10500,
    maxXp: 14999,
    promotionRule: '15.000 Kalıcı XP eşiğinde Elmas ligine yükselir.',
    demotionRule: 'Aktif sezon sıralamasında son sıradaki öğrenciler terfi/düşme bölgesine girer.',
    rewardLabel: 'Safir Kurmay Nişanı',
    active: true,
  },
  {
    id: 'league-elmas',
    name: 'Elmas',
    worldTitle: 'Derece Adayları Ligi',
    description: 'Yüksek odak süreleri ve istikrarlı deneme artışı yakalayan üst grup.',
    iconName: 'sparkles',
    accentColor: '#06B6D4',
    sortOrder: 8,
    minXp: 15000,
    maxXp: 20999,
    promotionRule: '21.000 Kalıcı XP eşiğinde Usta ligine geçer.',
    demotionRule: 'Aktif sezon sıralamasında alt dilim için küme koruma uyarısı uygulanır.',
    rewardLabel: 'Elmas Odak Nişanı',
    active: true,
  },
  {
    id: 'league-usta',
    name: 'Usta',
    worldTitle: 'Akademik Ustalar Ligi',
    description: 'Uzun soluklu seri ve yüksek soru/net disiplini gösteren lider öğrenciler.',
    iconName: 'flame',
    accentColor: '#7C3AED',
    sortOrder: 9,
    minXp: 21000,
    maxXp: 29999,
    promotionRule: '30.000 Kalıcı XP ile Efsane ligine yükselir.',
    demotionRule: 'Haftalık aktivite kesintisinde koç incelemesi tetiklenir.',
    rewardLabel: 'Usta Akademi Çerçevesi',
    active: true,
  },
  {
    id: 'league-efsane',
    name: 'Efsane',
    worldTitle: 'Kuzgun Zirve Şampiyonları',
    description: 'Mahfaza akademik ekosisteminin en üst lig kademesi.',
    iconName: 'crown',
    accentColor: '#F59E0B',
    sortOrder: 10,
    minXp: 30000,
    maxXp: null,
    promotionRule: 'En üst lig seviyesidir; sezon şampiyonluğu için yarışılır.',
    demotionRule: 'Kazanılmış kalıcı XP hiçbir zaman silinmez.',
    rewardLabel: 'Efsane Kuzgun Tacı',
    active: true,
  },
];

export const DEFAULT_SEASONS: SeasonConfig[] = [
  {
    id: 'season-1-kuzgun',
    seasonNumber: 1,
    name: 'Sezon 1: Kuzgunun Uyanışı',
    startDate: '2026-11-02',
    endDate: '2026-12-27',
    status: 'active',
    rankingScope: 'weekly_xp',
    promotionTopCount: 3,
    demotionBottomCount: 2,
    description:
      '8 haftalık aktif rekabet dönemi: yalnızca bu sezon içinde doğrulanmış çalışmalardan kazanılan puanlar sezon sıralamasını belirler.',
  },
  {
    id: 'season-2-firtina',
    seasonNumber: 2,
    name: 'Sezon 2: Odak Fırtınası',
    startDate: '2026-12-28',
    endDate: '2027-02-21',
    status: 'upcoming',
    rankingScope: 'weekly_xp',
    promotionTopCount: 3,
    demotionBottomCount: 2,
    description: 'Kış dönemi yoğun deneme ve eksik kapatma sezonu.',
  },
];

export const DEFAULT_LEAGUE_SEASON_CONFIG: LeagueSeasonConfig = {
  leagues: DEFAULT_LEAGUE_STAGES,
  seasons: DEFAULT_SEASONS,
  activeSeasonId: 'season-1-kuzgun',
  seasonArchive: [],
};

export const REAL_XP_EVENT_LABELS: Record<RealXpEventKey, string> = {
  study_log_create: 'Çalışma kaydı açma (XP vermez, onay bekler)',
  study_log_approval: 'Koç çalışma kaydı onayı (+35 XP)',
  proof_approval: 'Koç çalışma kanıtı onayı (+100 XP)',
  task_completion: 'Görev tamamlama / koç onayı (+50 XP)',
  exam_entry: 'Deneme sonucu kaydı (XP vermez, doğrulama bekler)',
  exam_analysis_verified: 'Koç deneme analizi doğrulaması (+75 XP)',
  daily_question_correct: 'Günün sorusu doğru yanıtı (+60 XP)',
  pomodoro_complete: 'Odak (Pomodoro ≥15 dk) oturumu tamamlama (+25 XP)',
  streak_milestone: 'Günlük çalışma serisi eşiği (+150 XP)',
  weekly_target_bonus: 'Haftalık hedef tamamlama bonusu (+200 XP)',
  coach_evaluation_action: 'Koç değerlendirme & görüşme aksiyonu',
  coach_portfolio_achievement: 'Koç portföy başarı / takip aksiyonu',
};

export const DEFAULT_XP_RULES: XpRuleConfig[] = [
  {
    id: 'rule-study-log-create',
    eventKey: 'study_log_create',
    title: 'Çalışma Kaydı Girişi (Onaysız)',
    description: 'Öğrenci çalışma kaydı açtığında XP verilmez; koç inceleyip onayladığında ödül tanımlanır.',
    role: 'student',
    xpAmount: 0,
    dailyLimit: null,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
  {
    id: 'rule-study-log-approval',
    eventKey: 'study_log_approval',
    title: 'Koç Çalışma Kaydı Onayı',
    description: 'Koç öğrencinin çalışma kaydını "Onaylandı" olarak işaretlediğinde yalnızca bir kez verilir.',
    role: 'student',
    xpAmount: 35,
    dailyLimit: 6,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
  {
    id: 'rule-proof-approval',
    eventKey: 'proof_approval',
    title: 'Kanıt Onayı Ödülü',
    description: 'Koç öğrencinin yüklediği çalışma kanıtını onayladığında bir kez tanımlanır.',
    role: 'student',
    xpAmount: 100,
    dailyLimit: 6,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
  {
    id: 'rule-task-completion',
    eventKey: 'task_completion',
    title: 'Koç Görevi Tamamlama',
    description: 'Kanıt gerektiriyorsa koç onayında, gerektirmiyorsa tamamlandığında bir kez verilir.',
    role: 'student',
    xpAmount: 50,
    dailyLimit: 10,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: false,
    active: true,
  },
  {
    id: 'rule-exam-entry',
    eventKey: 'exam_entry',
    title: 'Deneme Sonucu Girişi (Doğrulama Bekler)',
    description: 'Deneme sonucu kaydetmek tek başına XP vermez; koç analizi doğruladığında XP tanımlanır.',
    role: 'student',
    xpAmount: 0,
    dailyLimit: null,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
  {
    id: 'rule-exam-verified',
    eventKey: 'exam_analysis_verified',
    title: 'Koç Deneme Analizi Doğrulaması',
    description: 'Koç öğrencinin deneme sonucunu inceleyip doğruladığında deneme başına bir kez verilir.',
    role: 'student',
    xpAmount: 75,
    dailyLimit: 2,
    weeklyLimit: 7,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
  {
    id: 'rule-daily-question',
    eventKey: 'daily_question_correct',
    title: 'Günün Sorusu Doğru Yanıtı',
    description: 'Günün sorusu doğru çözüldüğünde soru bazlı ödül veya varsayılan XP uygulanır.',
    role: 'student',
    xpAmount: 60,
    dailyLimit: 3,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: false,
    active: true,
  },
  {
    id: 'rule-pomodoro',
    eventKey: 'pomodoro_complete',
    title: 'Odak Oturumu Tamamlama',
    description: 'En az 15 dakika kesintisiz tamamlanan odak/pomodoro çalışma blokları için taban XP.',
    role: 'student',
    xpAmount: 25,
    dailyLimit: 8,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: false,
    active: true,
  },
  {
    id: 'rule-streak',
    eventKey: 'streak_milestone',
    title: 'Çalışma Serisi Eşiği',
    description: '3, 7, 14, 30 günlük çalışma serisi rozeti kazanıldığında tanımlanır.',
    role: 'student',
    xpAmount: 150,
    dailyLimit: 1,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: false,
    active: true,
  },
  {
    id: 'rule-weekly-target',
    eventKey: 'weekly_target_bonus',
    title: 'Haftalık Hedef Bonusu',
    description: 'Öğrenci haftalık çalışma veya soru hedefine ulaştığında verilen bonus.',
    role: 'student',
    xpAmount: 200,
    dailyLimit: 1,
    weeklyLimit: 1,
    monthlyLimit: 4,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
  {
    id: 'rule-coach-eval',
    eventKey: 'coach_evaluation_action',
    title: 'Koç Değerlendirme Aksiyonu',
    description: 'Koçun öğrenci veli/branş değerlendirme kaydı için referans kural puanı.',
    role: 'coach',
    xpAmount: 40,
    dailyLimit: 15,
    weeklyLimit: null,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: false,
    active: true,
  },
  {
    id: 'rule-coach-portfolio',
    eventKey: 'coach_portfolio_achievement',
    title: 'Koç Portföy Başarı Ödülü',
    description: 'Koçun öğrencilerine hedeflerini tutturan haftalarda tanımlanabilen kural puanı.',
    role: 'coach',
    xpAmount: 120,
    dailyLimit: 3,
    weeklyLimit: 10,
    monthlyLimit: null,
    repeatable: true,
    requiresProofOrApproval: true,
    active: true,
  },
];

export const DEFAULT_COACH_XP_LIMITS: CoachXpLimitConfig = {
  maxGrantPerAction: 500,
  dailyGrantCap: 2000,
  allowCoachRevoke: true,
};

export const DEFAULT_XP_ECONOMY_CONFIG: XpEconomyConfig = {
  rules: DEFAULT_XP_RULES,
  coachLimits: DEFAULT_COACH_XP_LIMITS,
};

/**
 * Ensures any previously stored 7-tier config upgrades cleanly to the 10-tier catalog
 * without discarding admin custom seasons or archives.
 */
export function normalizeLeagueSeasonConfig(cfg?: LeagueSeasonConfig | null): LeagueSeasonConfig {
  if (!cfg) return DEFAULT_LEAGUE_SEASON_CONFIG;
  const savedLeagues = Array.isArray(cfg.leagues) ? cfg.leagues : [];
  const hasTenTiers = savedLeagues.length >= 10 && savedLeagues.some((l) => l.name === 'Çırak') && savedLeagues.some((l) => l.name === 'Zümrüt');
  const leagues = hasTenTiers ? savedLeagues : DEFAULT_LEAGUE_STAGES;
  const seasons = Array.isArray(cfg.seasons) && cfg.seasons.length > 0
    ? cfg.seasons.map((s, idx) => ({
        ...s,
        seasonNumber: s.seasonNumber ?? idx + 1,
        promotionTopCount: s.promotionTopCount ?? 3,
        demotionBottomCount: s.demotionBottomCount ?? 2,
      }))
    : DEFAULT_SEASONS;
  const activeSeasonId =
    seasons.some((s) => s.id === cfg.activeSeasonId)
      ? cfg.activeSeasonId
      : seasons.find((s) => s.status === 'active')?.id || seasons[0]?.id || DEFAULT_LEAGUE_SEASON_CONFIG.activeSeasonId;

  return {
    ...cfg,
    leagues,
    seasons,
    activeSeasonId,
    seasonArchive: Array.isArray(cfg.seasonArchive) ? cfg.seasonArchive : [],
  };
}

/**
 * Ensures anti-abuse XP economy rules are present and prevents legacy client-side farming rules.
 */
export function normalizeXpEconomyConfig(cfg?: XpEconomyConfig | null): XpEconomyConfig {
  if (!cfg) {
    return {
      ...DEFAULT_XP_ECONOMY_CONFIG,
      rules: DEFAULT_XP_RULES.map((r) => ({ ...r, seasonPoints: r.seasonPoints ?? r.xpAmount })),
    };
  }
  const savedRules = Array.isArray(cfg.rules) ? cfg.rules : [];
  const merged = DEFAULT_XP_RULES.map((defRule) => {
    const existing = savedRules.find((r) => r.eventKey === defRule.eventKey);
    if (!existing) {
      return { ...defRule, seasonPoints: defRule.seasonPoints ?? defRule.xpAmount };
    }
    // Anti-abuse lock: self-logged study_log_create & exam_entry are strictly 0 XP until coach verification
    if (defRule.eventKey === 'study_log_create' || defRule.eventKey === 'exam_entry') {
      return {
        ...existing,
        xpAmount: 0,
        seasonPoints: 0,
        requiresProofOrApproval: true,
      };
    }
    return {
      ...existing,
      seasonPoints:
        typeof existing.seasonPoints === 'number'
          ? existing.seasonPoints
          : existing.xpAmount,
    };
  });
  return {
    ...cfg,
    rules: merged,
    coachLimits: cfg.coachLimits || DEFAULT_COACH_XP_LIMITS,
  };
}

export function sortActiveLeagues(leagues: LeagueStageConfig[]): LeagueStageConfig[] {
  return [...leagues]
    .filter((l) => l.active)
    .sort((a, b) => a.minXp - b.minXp || a.sortOrder - b.sortOrder);
}

export function resolveLeagueForXp(
  earnedXpTotal: number,
  leagues: LeagueStageConfig[] = DEFAULT_LEAGUE_STAGES
): LeagueStageConfig {
  const ordered = sortActiveLeagues(leagues);
  const safeOrdered = ordered.length > 0 ? ordered : DEFAULT_LEAGUE_STAGES;
  let matched = safeOrdered[0];
  for (const stage of safeOrdered) {
    if (earnedXpTotal >= stage.minXp) {
      matched = stage;
    }
  }
  return matched;
}

export function getNextLeagueInfo(
  earnedXpTotal: number,
  leagues: LeagueStageConfig[] = DEFAULT_LEAGUE_STAGES
): {
  current: LeagueStageConfig;
  next: LeagueStageConfig | null;
  remainingXp: number;
  progressPercent: number;
} {
  const ordered = sortActiveLeagues(leagues);
  const safeOrdered = ordered.length > 0 ? ordered : DEFAULT_LEAGUE_STAGES;
  const current = resolveLeagueForXp(earnedXpTotal, safeOrdered);
  const currentIndex = safeOrdered.findIndex((l) => l.id === current.id);
  const next = currentIndex >= 0 && currentIndex < safeOrdered.length - 1 ? safeOrdered[currentIndex + 1] : null;
  if (!next) {
    return { current, next: null, remainingXp: 0, progressPercent: 100 };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const gainedInStage = Math.max(0, earnedXpTotal - current.minXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round((gainedInStage / span) * 100)));
  const remainingXp = Math.max(0, next.minXp - earnedXpTotal);
  return { current, next, remainingXp, progressPercent };
}

export function getXpRuleByEventKey(
  config: XpEconomyConfig | undefined,
  eventKey: RealXpEventKey
): XpRuleConfig | undefined {
  const rules = config?.rules && config.rules.length > 0 ? config.rules : DEFAULT_XP_RULES;
  return rules.find((r) => r.eventKey === eventKey) || DEFAULT_XP_RULES.find((r) => r.eventKey === eventKey);
}

export function checkXpRuleEligibility(
  rule: XpRuleConfig | undefined,
  transactions: XpTransaction[],
  nowDate: Date = new Date()
): { eligible: boolean; reason?: string; effectiveAmount: number } {
  if (!rule) {
    return { eligible: true, effectiveAmount: 0 };
  }
  if (!rule.active) {
    return { eligible: false, reason: `${rule.title} kuralı yönetici tarafından pasife alınmış.`, effectiveAmount: 0 };
  }
  const todayIso = nowDate.toISOString().slice(0, 10);
  if (rule.startDate && todayIso < rule.startDate) {
    return { eligible: false, reason: 'Kural başlangıç tarihi henüz gelmedi.', effectiveAmount: 0 };
  }
  if (rule.endDate && todayIso > rule.endDate) {
    return { eligible: false, reason: 'Kural geçerlilik süresi sona erdi.', effectiveAmount: 0 };
  }

  const matchingTx = transactions.filter(
    (t) =>
      t.amount > 0 &&
      (t.rule_id === rule.id || t.event_key === rule.eventKey)
  );

  if (!rule.repeatable && matchingTx.length > 0) {
    return { eligible: false, reason: 'Tek seferlik kural daha önce uygulanmış.', effectiveAmount: 0 };
  }

  if (typeof rule.dailyLimit === 'number' && rule.dailyLimit > 0) {
    const todayCount = matchingTx.filter((t) => (t.created_at || '').slice(0, 10) === todayIso).length;
    if (todayCount >= rule.dailyLimit) {
      return { eligible: false, reason: `Günlük ${rule.dailyLimit} işlem sınırına ulaşıldı.`, effectiveAmount: 0 };
    }
  }

  if (typeof rule.weeklyLimit === 'number' && rule.weeklyLimit > 0) {
    const sevenDaysAgoMs = nowDate.getTime() - 7 * 86400_000;
    const weekCount = matchingTx.filter((t) => {
      const ts = Date.parse(t.created_at);
      return !Number.isNaN(ts) && ts >= sevenDaysAgoMs;
    }).length;
    if (weekCount >= rule.weeklyLimit) {
      return { eligible: false, reason: `Haftalık ${rule.weeklyLimit} işlem sınırına ulaşıldı.`, effectiveAmount: 0 };
    }
  }

  if (typeof rule.monthlyLimit === 'number' && rule.monthlyLimit > 0) {
    const monthPrefix = todayIso.slice(0, 7);
    const monthCount = matchingTx.filter((t) => (t.created_at || '').slice(0, 7) === monthPrefix).length;
    if (monthCount >= rule.monthlyLimit) {
      return { eligible: false, reason: `Aylık ${rule.monthlyLimit} işlem sınırına ulaşıldı.`, effectiveAmount: 0 };
    }
  }

  return { eligible: true, effectiveAmount: Math.max(0, Math.round(rule.xpAmount)) };
}

/**
 * Computes Academic Level purely from Permanent XP (earned_xp_total).
 * Never affected by reward store spending.
 */
export function computeAcademicLevel(earnedXpTotal: number): {
  level: number;
  title: string;
  currentLevelMinXp: number;
  nextLevelMinXp: number;
  progressPercent: number;
  remainingXp: number;
} {
  const safeXp = Math.max(0, Math.floor(earnedXpTotal || 0));
  // Progressive quadratic curve: level n starts at 120 * (n-1) * n / 2 (0, 120, 360, 720, 1200...)
  let level = 1;
  while (level < 60) {
    const nextThreshold = 120 * level * (level + 1) / 2;
    if (safeXp < nextThreshold) {
      break;
    }
    level += 1;
  }
  const currentLevelMinXp = 120 * (level - 1) * level / 2;
  const nextLevelMinXp = 120 * level * (level + 1) / 2;
  const span = Math.max(1, nextLevelMinXp - currentLevelMinXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round(((safeXp - currentLevelMinXp) / span) * 100)));
  const remainingXp = Math.max(0, nextLevelMinXp - safeXp);

  const title =
    level >= 25
      ? 'Kuzgun Bilgesi'
      : level >= 18
      ? 'Akademik Stratejist'
      : level >= 12
      ? 'Disiplin Kurmayı'
      : level >= 7
      ? 'Odak Savaşçısı'
      : level >= 4
      ? 'Kararlı Araştırmacı'
      : 'Akademi Çırağı';

  return {
    level,
    title,
    currentLevelMinXp,
    nextLevelMinXp,
    progressPercent,
    remainingXp,
  };
}

/**
 * Derives Season Score from verified positive XP transactions within active season date window.
 * If transaction ledger isn't synced for a peer, caller can fall back cleanly and surface disclosure.
 */
export function computeActiveSeasonScore(
  transactions: XpTransaction[],
  activeSeason: SeasonConfig | null
): { seasonScore: number; verifiedTxCount: number } {
  if (!activeSeason || transactions.length === 0) {
    return { seasonScore: 0, verifiedTxCount: 0 };
  }
  const startIso = activeSeason.startDate;
  const endIso = activeSeason.endDate;
  let seasonScore = 0;
  let verifiedTxCount = 0;

  for (const tx of transactions) {
    if (!tx || typeof tx.amount !== 'number' || tx.amount <= 0) continue;
    // Exclude reward refunds from competitive season score
    if (tx.source === 'odul_iade') continue;
    const datePart = (tx.created_at || '').slice(0, 10);
    if (!datePart) continue;
    if (datePart >= startIso && datePart <= endIso) {
      const pts =
        typeof tx.season_points === 'number' && tx.season_points >= 0
          ? tx.season_points
          : tx.amount;
      seasonScore += pts;
      verifiedTxCount += 1;
    }
  }
  return { seasonScore, verifiedTxCount };
}

export interface DecodedQuestMeta {
  questKind: 'standard' | 'boss' | 'weekly_event';
  completionCriteria: string;
  cleanDescription: string;
  cleanCoachNote: string;
}

const BOSS_TAG = '[MHFZ_BOSS]';
const EVENT_TAG = '[MHFZ_EVENT]';
const CRITERIA_REGEX = /\[MHFZ_CRITERIA:(.*?)\]/;

export function encodeQuestTagMeta(params: {
  description?: string;
  coachNote?: string;
  questKind?: 'standard' | 'boss' | 'weekly_event';
  completionCriteria?: string;
}): { description: string; coach_note: string } {
  const baseDesc = (params.description || '')
    .replace(BOSS_TAG, '')
    .replace(EVENT_TAG, '')
    .replace(CRITERIA_REGEX, '')
    .trim();
  const baseNote = (params.coachNote || '')
    .replace(BOSS_TAG, '')
    .replace(EVENT_TAG, '')
    .replace(CRITERIA_REGEX, '')
    .trim();

  const tags: string[] = [];
  if (params.questKind === 'boss') tags.push(BOSS_TAG);
  if (params.questKind === 'weekly_event') tags.push(EVENT_TAG);
  if (params.completionCriteria?.trim()) {
    tags.push(`[MHFZ_CRITERIA:${params.completionCriteria.trim().slice(0, 140)}]`);
  }

  const nextDesc = [baseDesc, ...tags].filter(Boolean).join(' ').trim();
  return {
    description: nextDesc,
    coach_note: baseNote,
  };
}

export function decodeQuestTagMeta(task: Pick<StudyTask, 'description' | 'coach_note' | 'pedagogical_type' | 'target_questions'>): DecodedQuestMeta {
  const combined = `${task.description || ''} ${task.coach_note || ''}`;
  const isBoss = combined.includes(BOSS_TAG);
  const isEvent = combined.includes(EVENT_TAG);
  const criteriaMatch = combined.match(CRITERIA_REGEX);
  const cleanDescription = (task.description || '')
    .replace(BOSS_TAG, '')
    .replace(EVENT_TAG, '')
    .replace(CRITERIA_REGEX, '')
    .trim();
  const cleanCoachNote = (task.coach_note || '')
    .replace(BOSS_TAG, '')
    .replace(EVENT_TAG, '')
    .replace(CRITERIA_REGEX, '')
    .trim();

  let completionCriteria = criteriaMatch?.[1]?.trim() || '';
  if (!completionCriteria) {
    if (task.target_questions && task.target_questions > 0) {
      completionCriteria = `${task.target_questions} soru çözümü + kontrol`;
    } else if (task.pedagogical_type === 'yanlis_analizi') {
      completionCriteria = 'Yanlış defterine not alma ve çözüm tekrarı';
    } else if (task.pedagogical_type === 'brans_denemesi' || task.pedagogical_type === 'genel_deneme') {
      completionCriteria = 'Süreli deneme çözümü ve net/konu analizi';
    }
  }

  return {
    questKind: isBoss ? 'boss' : isEvent ? 'weekly_event' : 'standard',
    completionCriteria,
    cleanDescription,
    cleanCoachNote,
  };
}

export const COSMETIC_FRAMES: CosmeticFrameConfig[] = [
  {
    id: 'frame-obsidian',
    label: 'Kuzgun Çeliği',
    ringClass: 'ring-2 ring-slate-400/70',
    requiredLevel: 1,
    description: 'Akademiye ilk katılan tüm öğrencilere açık standart çerçeve.',
  },
  {
    id: 'frame-oak-scroll',
    label: 'Meşe Parşömeni',
    ringClass: 'ring-2 ring-amber-700/75 shadow-[0_0_12px_rgba(180,83,9,0.3)]',
    requiredLevel: 1,
    description: 'Sıcak parşömen dokulu klasik akademi çerçevesi.',
  },
  {
    id: 'frame-cobalt',
    label: 'Elektrik Safir',
    ringClass: 'ring-2 ring-sky-400 shadow-[0_0_16px_rgba(14,165,233,0.45)]',
    requiredLevel: 3,
    description: 'Seviye 3 ve üzerine ulaşan odak savaşçıları için.',
  },
  {
    id: 'frame-silver-compass',
    label: 'Gümüş Pusula',
    ringClass: 'ring-2 ring-slate-300 shadow-[0_0_16px_rgba(203,213,225,0.45)]',
    requiredLevel: 2,
    description: 'Yolunu kaybetmeyen kaşifler için gümüş pusula halkası.',
  },
  {
    id: 'frame-emerald',
    label: 'Zümrüt Disiplin',
    ringClass: 'ring-2 ring-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.45)]',
    requiredLevel: 5,
    requiredStreak: 5,
    description: 'Seviye 5 veya 5 günlük kesintisiz çalışma serisi gerektirir.',
  },
  {
    id: 'frame-amethyst',
    label: 'Ametist Kurmay',
    ringClass: 'ring-2 ring-violet-400 shadow-[0_0_20px_rgba(124,58,237,0.55)]',
    requiredLevel: 8,
    description: 'Seviye 8 ve üzeri akademik kurmaylar için açılır.',
  },
  {
    id: 'frame-crimson-arena',
    label: 'Kızıl Arena Mührü',
    ringClass: 'ring-2 ring-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.55)]',
    requiredLevel: 6,
    description: 'Sınav Arenası meydan okuyucularına özel alev kızılı çerçeve.',
  },
  {
    id: 'frame-sunfire',
    label: 'Kuzgun Altın Halesi',
    ringClass: 'ring-2 ring-amber-400 shadow-[0_0_22px_rgba(245,158,11,0.55)]',
    requiredLevel: 12,
    requiredStreak: 14,
    description: 'Seviye 12 veya 14 günlük seri ile açılan prestij çerçevesi.',
  },
  {
    id: 'frame-frost-crown',
    label: 'Ayaz Kristali Tacı',
    ringClass: 'ring-2 ring-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.6)]',
    requiredLevel: 10,
    description: 'Buz kristali yansımalı efsanevi odak çerçevesi.',
  },
  {
    id: 'frame-celestial-prism',
    label: 'Göksel Prizma Halesi',
    ringClass: 'ring-2 ring-fuchsia-400 shadow-[0_0_26px_rgba(232,121,249,0.65)]',
    requiredLevel: 15,
    description: 'Prizmatik ışık kıran mitik akademi çerçevesi.',
  },
  {
    id: 'frame-astral-nebula',
    label: 'Astral Nebula Mührü',
    ringClass: 'ring-2 ring-indigo-400 shadow-[0_0_28px_rgba(129,140,248,0.7)]',
    requiredLevel: 18,
    description: 'Kozmik yıldız tozu parıltılı mitik zirve çerçevesi.',
  },
  {
    id: 'frame-kuzgun-sezon',
    label: 'Kuzgunun Uyanışı Çerçevesi',
    ringClass: 'ring-2 ring-teal-300 shadow-[0_0_24px_rgba(20,184,166,0.65)]',
    requiredLevel: 1,
    description: 'Sezon 1: Kuzgunun Uyanışı dönemine özel koleksiyon çerçevesi.',
  },
];

export const COSMETIC_TITLES: CosmeticTitleConfig[] = [
  { id: 'title-cirak', label: 'Akademi Yolcusu', requiredLevel: 1, description: 'Başlangıç ünvanı.' },
  { id: 'title-okur', label: 'Akademi Kitap Kurdu', requiredLevel: 1, description: 'Mağazadan alınabilir başlangıç ünvanı.' },
  { id: 'title-planli', label: 'Sabah Planlayıcısı', requiredLevel: 1, description: 'Günlük plan disiplini kuranlar için.' },
  { id: 'title-soru-avcisi', label: 'İlk Adım Çözücüsü', requiredLevel: 1, description: 'Düzenli soru çözmeye başlayanların nişanı.' },
  { id: 'title-odak', label: 'Derin Odak Kaşifi', requiredLevel: 3, description: 'Seviye 3 ile açılır.' },
  { id: 'title-kanit', label: 'Doğrulanmış Çalışkan', requiredLevel: 4, requiredApprovedLogs: 5, description: '5 onaylı çalışma kaydı veya Seviye 4 ile açılır.' },
  { id: 'title-forest-explorer', label: 'Bilgi Ormanı Kaşifi', requiredLevel: 2, description: 'Mağazadan açılabilen kaşif ünvanı.' },
  { id: 'title-pomodoro-monk', label: 'Tapınak Odakçısı', requiredLevel: 3, description: 'Derin odak seanslarının koruyucusu.' },
  { id: 'title-analist', label: 'Net Avcısı', requiredLevel: 7, description: 'Deneme analizlerinde net avlayanlar için.' },
  { id: 'title-problem-slayer', label: 'Problem Kalesi Şövalyesi', requiredLevel: 5, description: 'Zorlu soruları deviren şövalye ünvanı.' },
  { id: 'title-deneme-kurmayi', label: 'Deneme Arenası Kurmayı', requiredLevel: 6, description: 'Sınav stratejisi kuran kurmay ünvanı.' },
  { id: 'title-seri-bekcisi', label: 'Demir Seri Bekçisi', requiredLevel: 6, description: 'Çalışma zincirini kırmayanların nişanı.' },
  { id: 'title-kuzgun', label: 'Kuzgun Muhafızı', requiredLevel: 12, description: 'Efsanevi Kuzgun Muhafızı ünvanı.' },
  { id: 'title-bilgelik-ustasi', label: 'Ustalık Kulesi Bilgesi', requiredLevel: 10, description: 'Ustalık Kulesine ulaşan bilgeler için.' },
  { id: 'title-zirve-stratejisti', label: 'Akademi Baş Stratejisti', requiredLevel: 12, description: 'Hedef odaklı liderlerin nişanı.' },
  { id: 'title-yildiz-efendisi', label: 'Yıldız Işığı Efsanesi', requiredLevel: 15, description: 'Mitik yıldız ışığı ünvanı.' },
  { id: 'title-zaman-mimari', label: 'Odak ve Zaman Mimarı', requiredLevel: 16, description: 'Zaman yönetiminde zirve ünvanı.' },
  { id: 'title-mahfaza-yildizi', label: 'Mahfaza Zirve İmparatoru', requiredLevel: 18, description: 'Mahfaza evreninin mitik zirve ünvanı.' },
  { id: 'title-kuzgun-sezon-oncu', label: 'Kuzgunun Uyanışı Öncüsü', requiredLevel: 1, description: 'Sezon 1: Kuzgunun Uyanışı özel ünvanı.' },
  { id: 'title-kuzgun-sampiyon', label: 'Sezon 1 Kuzgun Şampiyonu', requiredLevel: 1, description: 'Sezon 1 prestij şampiyonluk ünvanı.' },
];

export const DEFAULT_GAME_WORLD_BADGES: GameWorldBadgeRule[] = [
  {
    id: 'badge-first-approved',
    title: 'İlk Onaylı Adım',
    description: 'Koç tarafından onaylanmış 3 çalışma kaydı veya kanıt biriktir.',
    category: 'kanit',
    metricKey: 'approved_total',
    progressTarget: 3,
    xpReward: 35,
    rarity: 'yaygin',
    active: true,
  },
  {
    id: 'badge-streak-7',
    title: '7 Günlük Demir Seri',
    description: '7 gün kesintisiz onaylı veya odaklı çalışma ritmi yakala.',
    category: 'disiplin',
    metricKey: 'streak_days',
    progressTarget: 7,
    xpReward: 150,
    rarity: 'nadir',
    active: true,
  },
  {
    id: 'badge-pomodoro-5',
    title: 'Kristal Odak Ustası',
    description: 'En az 5 kez geçerli odak oturumu tamamla.',
    category: 'odak',
    metricKey: 'pomodoro_count',
    progressTarget: 5,
    xpReward: 25,
    rarity: 'yaygin',
    active: true,
  },
  {
    id: 'badge-tasks-10',
    title: 'Görev Tamamlayıcı',
    description: '10 akademik görevi başarıyla tamamla veya koç onayından geçir.',
    category: 'disiplin',
    metricKey: 'completed_tasks',
    progressTarget: 10,
    xpReward: 50,
    rarity: 'nadir',
    active: true,
  },
  {
    id: 'badge-exam-3',
    title: 'Deneme Takipçisi',
    description: '3 deneme sınavı analizi kaydet ve gelişim trendini oluştur.',
    category: 'deneme',
    metricKey: 'exam_count',
    progressTarget: 3,
    xpReward: 75,
    rarity: 'epik',
    active: true,
  },
  {
    id: 'badge-gold-league',
    title: 'Altın Lig Eşiği',
    description: '2.500 Kalıcı XP eşiğine ulaşarak Altın Lige adım at.',
    category: 'lig',
    metricKey: 'earned_xp_total',
    progressTarget: 2500,
    xpReward: 0,
    rarity: 'efsanevi',
    active: true,
  },
  {
    id: 'badge-questions-500',
    title: '500 Soru Avcısı',
    description: 'Çalışma kayıtlarında toplam 500 soru çözümünü geride bırak.',
    category: 'disiplin',
    metricKey: 'solved_questions',
    progressTarget: 500,
    xpReward: 100,
    rarity: 'epik',
    active: true,
  },
];

export const ACADEMIC_BADGE_CATALOG: Array<
  Omit<AcademicQuestBadge, 'status' | 'progressCurrent'>
> = DEFAULT_GAME_WORLD_BADGES.map(({ active: _a, ...rest }) => rest);

export function evaluateAcademicBadges(params: {
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions: PomodoroSession[];
  tasks: StudyTask[];
  exams: ExamResult[];
  streakDays: number;
  earnedXpTotal: number;
  badgeCatalog?: GameWorldBadgeRule[];
  minPomodoroMinutes?: number;
}): AcademicQuestBadge[] {
  const minPomo = Math.max(5, params.minPomodoroMinutes ?? 15);
  const approvedLogsCount = params.studyLogs.filter((l) => l.review_status === 'Onaylandı').length;
  const approvedProofsCount = params.proofs.filter((p) => p.status === 'Onaylandı').length;
  const approvedTotal = approvedLogsCount + approvedProofsCount;
  const validPomodoros = params.pomodoroSessions.filter(
    (s) => s.completed && s.actual_minutes >= minPomo
  ).length;
  const completedTasks = params.tasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  ).length;
  const solvedQuestions = params.studyLogs.reduce(
    (acc, l) => acc + Math.max(0, Number(l.solved_questions) || 0),
    0
  );
  const totalMinutes =
    params.studyLogs.reduce((acc, l) => acc + Math.max(0, Number(l.duration_minutes) || 0), 0) +
    params.pomodoroSessions.reduce((acc, s) => acc + Math.max(0, Number(s.actual_minutes) || 0), 0);

  const metrics: Record<BadgeMetricKey, number> = {
    approved_total: approvedTotal,
    streak_days: Math.max(0, params.streakDays || 0),
    pomodoro_count: validPomodoros,
    completed_tasks: completedTasks,
    exam_count: params.exams.length,
    earned_xp_total: Math.max(0, params.earnedXpTotal || 0),
    solved_questions: solvedQuestions,
    total_study_minutes: totalMinutes,
  };

  const catalog: GameWorldBadgeRule[] =
    params.badgeCatalog && params.badgeCatalog.length > 0
      ? params.badgeCatalog.filter((b) => b.active !== false)
      : DEFAULT_GAME_WORLD_BADGES;

  return catalog.map((def) => {
    const metricVal = metrics[def.metricKey] ?? 0;
    const current = Math.min(Math.max(1, def.progressTarget), metricVal);
    const status: AcademicQuestBadge['status'] =
      current >= def.progressTarget
        ? 'earned'
        : current > 0
        ? 'in_progress'
        : 'locked';
    return {
      id: def.id,
      title: def.title,
      description: def.description,
      category: def.category,
      progressTarget: def.progressTarget,
      xpReward: def.xpReward,
      rarity: def.rarity,
      metricKey: def.metricKey,
      active: def.active,
      progressCurrent: current,
      status,
    };
  });
}

// ============================================================================
// MAHAFAZA 7.0 — DEFAULT ACADEMY GAME WORLD CONFIG & EVALUATORS
// ============================================================================

export const DEFAULT_WORLD_REGIONS: WorldRegionConfig[] = [
  {
    id: 'region-akademi-sehri',
    title: 'Akademi Şehri',
    subtitle: 'Başlangıç Meydanı & Karakter Üssü',
    description: 'Karakterinin yolculuğuna başladığı, görev panosu ve lonca meydanının yer aldığı ana şehir.',
    visualKey: 'academy',
    accentColor: '#38BDF8',
    subjectKeywords: ['akademi', 'başlangıç', 'genel', 'plan'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 0,
    minSolvedQuestions: 0,
    minMasteryPercent: 0,
    order: 1,
    active: true,
  },
  {
    id: 'region-bilgi-ormani',
    title: 'Bilgi Ormanı',
    subtitle: 'Temel Kavrama & Konu Keşfi',
    description: 'Yeni konuların temellerini attığın, günlük rutin ve özet tekrarların merkezi.',
    visualKey: 'forest',
    accentColor: '#059669',
    subjectKeywords: ['temel', 'tekrar', 'konu', 'genel'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 0,
    minSolvedQuestions: 0,
    minMasteryPercent: 0,
    order: 2,
    active: true,
  },
  {
    id: 'region-problem-kalesi',
    title: 'Problem Kalesi',
    subtitle: 'Matematik & Analitik Güç',
    description: 'TYT/AYT/LGS/KPSS Matematik ve Geometri soru kamplarının kurulduğu strateji kalesi.',
    visualKey: 'fortress',
    accentColor: '#0EA5E9',
    subjectKeywords: ['matematik', 'geometri', 'problem', 'sayısal'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 1,
    minSolvedQuestions: 30,
    minMasteryPercent: 10,
    order: 3,
    active: true,
  },
  {
    id: 'region-turkce-sahnesi',
    title: 'Türkçe ve Edebiyat Sahnesi',
    subtitle: 'Paragraf, Anlam & Sözel Hız',
    description: 'Paragraf hızı, dil bilgisi ve edebiyat yorum gücünü geliştiren okuma sahnesi.',
    visualKey: 'stage',
    accentColor: '#7C3AED',
    subjectKeywords: ['türkçe', 'edebiyat', 'paragraf', 'dil', 'ydt'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 1,
    minSolvedQuestions: 25,
    minMasteryPercent: 10,
    order: 4,
    active: true,
  },
  {
    id: 'region-tarih-atlasi',
    title: 'Tarih Atlası',
    subtitle: 'Sosyal Bilimler & Vatandaşlık',
    description: 'Tarih, Coğrafya, İnkılap, Felsefe, Din ve Vatandaşlık haritalarını tamamladığın bölge.',
    visualKey: 'atlas',
    accentColor: '#D97706',
    subjectKeywords: ['tarih', 'coğrafya', 'inkılap', 'sosyal', 'felsefe', 'din', 'vatandaşlık', 'güncel'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 1,
    minSolvedQuestions: 20,
    minMasteryPercent: 10,
    order: 5,
    active: true,
  },
  {
    id: 'region-fen-laboratuvari',
    title: 'Fen Laboratuvarı',
    subtitle: 'Fizik, Kimya, Biyoloji & Fen',
    description: 'Deneysel yorumlama, formül uygulaması ve branş denemelerinin yapıldığı laboratuvar.',
    visualKey: 'lab',
    accentColor: '#0F766E',
    subjectKeywords: ['fen', 'fizik', 'kimya', 'biyoloji'],
    allowedExams: ['YKS', 'LGS'],
    minLogs: 1,
    minSolvedQuestions: 20,
    minMasteryPercent: 10,
    order: 6,
    active: true,
  },
  {
    id: 'region-sinav-arenasi',
    title: 'Sınav Arenası',
    subtitle: 'Deneme Simülasyonu & Net Artışı',
    description: 'Genel ve branş denemeleriyle gerçek sınav temposunu ölçtüğün rekabet arenası.',
    visualKey: 'arena',
    accentColor: '#DC2626',
    subjectKeywords: ['deneme', 'sınav', 'tyt', 'ayt', 'lgs', 'kpss'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 1,
    minSolvedQuestions: 40,
    minMasteryPercent: 20,
    order: 7,
    active: true,
  },
  {
    id: 'region-odak-tapinagi',
    title: 'Odak Tapınağı',
    subtitle: 'Derin Pomodoro & Zihinsel Dayanıklılık',
    description: 'Kesintisiz odak blokları ve nefes/mola ritmiyle konsantrasyonunu güçlendirdiğin tapınak.',
    visualKey: 'temple',
    accentColor: '#2563EB',
    subjectKeywords: ['odak', 'pomodoro'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 0,
    minSolvedQuestions: 0,
    minMasteryPercent: 15,
    order: 8,
    active: true,
  },
  {
    id: 'region-ustalik-kulesi',
    title: 'Ustalık Kulesi',
    subtitle: 'Boss Görevleri & Şampiyonluk Zirvesi',
    description: 'Yüksek disiplin serisi ve koç onaylı boss görevlerini tamamlayanların ulaştığı zirve.',
    visualKey: 'tower',
    accentColor: '#F59E0B',
    subjectKeywords: ['boss', 'ustalık', 'hedef'],
    allowedExams: ['YKS', 'LGS', 'KPSS'],
    minLogs: 3,
    minSolvedQuestions: 100,
    minMasteryPercent: 45,
    order: 9,
    active: true,
  },
];

export const DEFAULT_GLOBAL_QUESTS: GlobalQuestTemplate[] = [
  {
    id: 'gq-daily-focus',
    title: 'Günlük Odak Rutini (2 Blok)',
    description: 'Bugün kesintisiz odak oturumlarını tamamla ve çalışma kaydına aktar.',
    kind: 'daily',
    examTypes: ['YKS', 'LGS', 'KPSS'],
    subject: 'Genel Odak',
    targetQuestions: 0,
    durationMinutes: 50,
    xpReward: 25,
    seasonPointsReward: 25,
    requiresProof: false,
    completionCriteria: '2 geçerli odak oturumu tamamla',
    active: true,
  },
  {
    id: 'gq-weekly-boss-deneme',
    title: 'Haftalık Boss Görevi: Deneme & Yanlış Analizi',
    description: 'Tam süreli bir deneme çöz, netlerini gir ve yanlış sorularını analiz ederek koç onayına sun.',
    kind: 'boss',
    examTypes: ['YKS', 'LGS', 'KPSS'],
    subject: 'Deneme Analizi',
    targetQuestions: 40,
    durationMinutes: 120,
    xpReward: 150,
    seasonPointsReward: 180,
    requiresProof: true,
    completionCriteria: 'Deneme analizi + yanlış defteri kanıtı koç tarafından doğrulanmalı',
    active: true,
  },
  {
    id: 'gq-seasonal-marathon',
    title: 'Sezon Maratonu: 7 Günlük İstikrar',
    description: 'Hafta boyunca en az 6 gün planlı çalışma ritmini koru ve kanıtlı kayıt ekle.',
    kind: 'seasonal',
    examTypes: ['YKS', 'LGS', 'KPSS'],
    subject: 'Disiplin & Seri',
    targetQuestions: 200,
    durationMinutes: 300,
    xpReward: 200,
    seasonPointsReward: 250,
    requiresProof: true,
    completionCriteria: '6+ aktif gün ve koç onaylı kayıtlar',
    active: true,
  },
];

export const DEFAULT_GAME_WORLD_CONFIG_SNAPSHOT: GameWorldConfigSnapshot = {
  version: 1,
  general: {
    worldName: 'MAHAFAZA — AKADEMİ DÜNYASI',
    seasonTagline: 'Her onaylı çalışma ve deneme analizi Akademi Dünyasında yeni bir kapı açar.',
    goldEnabled: false,
    goldNote: 'Ödül ekonomisi harcanabilir XP üzerinden yürütülür; Altın (Gold) bakiyesi istenirse açılabilir.',
    coachMaxActiveBossQuests: 3,
  },
  regions: DEFAULT_WORLD_REGIONS,
  globalQuests: DEFAULT_GLOBAL_QUESTS,
  badges: DEFAULT_GAME_WORLD_BADGES,
  pomodoro: {
    presetMinutes: [25, 40, 50, 60],
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    minValidMinutes: 15,
    dailySessionLimit: 8,
    xpReward: 25,
    seasonPointsReward: 25,
    defaultCompanion: 'crystal',
    allowCustomMinutes: true,
  },
  aiPolicies: {
    maxDailyMinutes: 360,
    maxDailyQuestions: 220,
    minRestDaysPerWeek: 1,
    enforcePrerequisites: true,
    spacedRepetitionDays: [1, 3, 7, 14],
    defaultDistributionMode: 'zayif_agirlikli',
    maxDifficulty: 'Zor',
    activeStrategy: 'eksik_konu',
    coachReviewRequiredBeforePublish: true,
  },
  rankingRules: {
    enabledGroups: ['ALL', 'LGS', 'KPSS', 'YKS', 'YKS_sayisal', 'YKS_esit_agirlik', 'YKS_sozel', 'YKS_dil'],
    minCohortSizeForFairSplit: 4,
    fallbackGroupLabel: 'Genel Sıralama (Adil Havuz)',
    allowStudentPrivacyOptOut: true,
    showPromotionDemotionZones: true,
    requireVerifiedXpOnly: true,
  },
  notifications: {
    onTaskAssigned: true,
    onBossQuestPublished: true,
    onSeasonStart: true,
    onLeaguePromotion: true,
    onBadgeEarned: true,
    onLevelUp: true,
    onCoachProgramPublished: true,
    onProofApproved: true,
    onRevisionRequested: true,
    onMessageReceived: true,
    onRewardApproved: true,
    onWorldAnnouncement: true,
  },
  themeAndMotion: {
    studentAccentColor: '#0F766E',
    coachAccentColor: '#0F766E',
    animationIntensity: 'standard',
    studentDefaultHomeMode: 'game_world',
    featuredEventTitle: 'Sezon 1 Akademi Keşfi',
    featuredEventSubtitle: 'Doğrulanmış çalışmalarınla bölgeleri aç, liglerde yüksel.',
    worldAnnouncementBanner: '',
  },
  characterCatalog: DEFAULT_CHARACTER_CATALOG,
  xpTopUp: DEFAULT_XP_TOPUP_SETTINGS,
};

export const DEFAULT_GAME_WORLD_CONFIG: GameWorldConfig = {
  ...DEFAULT_GAME_WORLD_CONFIG_SNAPSHOT,
  previousSnapshot: null,
};

export function normalizeGameWorldConfig(raw?: Partial<GameWorldConfig> | null): GameWorldConfig {
  const def = DEFAULT_GAME_WORLD_CONFIG_SNAPSHOT;
  if (!raw || typeof raw !== 'object') {
    return { ...def, previousSnapshot: null };
  }
  const rawRegions =
    Array.isArray(raw.regions) && raw.regions.length > 0
      ? raw.regions
      : def.regions;
  const hasAcademyRegion = rawRegions.some((r) => r.visualKey === 'academy' || r.id === 'region-akademi-sehri');
  const regions = hasAcademyRegion
    ? rawRegions
    : [def.regions[0], ...rawRegions.map((r) => ({ ...r, order: r.order + 1 }))];

  const globalQuests =
    Array.isArray(raw.globalQuests) && raw.globalQuests.length > 0
      ? raw.globalQuests
      : def.globalQuests;
  const badges =
    Array.isArray(raw.badges) && raw.badges.length > 0
      ? raw.badges
      : def.badges;
  const deletedEquipmentIds = Array.isArray(raw.deletedEquipmentIds)
    ? Array.from(
        new Set(
          raw.deletedEquipmentIds
            .map((id) => String(id).trim())
            .filter((id) => id && id !== 'weapon-none' && id !== 'shield-none')
        )
      )
    : [];
  const manualEquipmentGrants: Record<string, string[]> = {};
  if (raw.manualEquipmentGrants && typeof raw.manualEquipmentGrants === 'object') {
    for (const [uid, itemIds] of Object.entries(raw.manualEquipmentGrants)) {
      if (uid && Array.isArray(itemIds)) {
        const cleanIds = Array.from(new Set(itemIds.map((x) => String(x).trim()).filter(Boolean)));
        if (cleanIds.length > 0) {
          manualEquipmentGrants[uid] = cleanIds;
        }
      }
    }
  }
  const characterCatalog = mergeCharacterCatalog(raw.characterCatalog, deletedEquipmentIds);
  const xpTopUp = {
    enabled:
      typeof raw.xpTopUp?.enabled === 'boolean'
        ? raw.xpTopUp.enabled
        : DEFAULT_XP_TOPUP_SETTINGS.enabled,
    ibanNote: raw.xpTopUp?.ibanNote || DEFAULT_XP_TOPUP_SETTINGS.ibanNote,
    packages:
      Array.isArray(raw.xpTopUp?.packages) && raw.xpTopUp.packages.length > 0
        ? raw.xpTopUp.packages
        : DEFAULT_XP_TOPUP_SETTINGS.packages,
  };

  return {
    version: typeof raw.version === 'number' && raw.version > 0 ? raw.version : 1,
    general: { ...def.general, ...(raw.general || {}) },
    regions,
    globalQuests,
    badges,
    pomodoro: {
      ...def.pomodoro,
      ...(raw.pomodoro || {}),
      presetMinutes:
        Array.isArray(raw.pomodoro?.presetMinutes) && raw.pomodoro.presetMinutes.length > 0
          ? raw.pomodoro.presetMinutes
          : def.pomodoro.presetMinutes,
    },
    aiPolicies: {
      ...def.aiPolicies,
      ...(raw.aiPolicies || {}),
      spacedRepetitionDays:
        Array.isArray(raw.aiPolicies?.spacedRepetitionDays) &&
        raw.aiPolicies.spacedRepetitionDays.length > 0
          ? raw.aiPolicies.spacedRepetitionDays
          : def.aiPolicies.spacedRepetitionDays,
    },
    rankingRules: {
      ...def.rankingRules,
      ...(raw.rankingRules || {}),
      enabledGroups:
        Array.isArray(raw.rankingRules?.enabledGroups) &&
        raw.rankingRules.enabledGroups.length > 0
          ? raw.rankingRules.enabledGroups
          : def.rankingRules.enabledGroups,
    },
    notifications: { ...def.notifications, ...(raw.notifications || {}) },
    themeAndMotion: { ...def.themeAndMotion, ...(raw.themeAndMotion || {}) },
    characterCatalog,
    deletedEquipmentIds,
    manualEquipmentGrants,
    xpTopUp,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
    previousSnapshot: raw.previousSnapshot ?? null,
  };
}

export interface EvaluatedWorldRegion extends WorldRegionConfig {
  status: 'locked' | 'unlocked' | 'mastered';
  masteryPercent: number;
  matchedLogsCount: number;
  matchedQuestionsCount: number;
  nextHint: string;
}

export function evaluateWorldRegionsProgress(params: {
  examType: ExamType;
  aytField?: AytField;
  regions?: WorldRegionConfig[];
  studyLogs: StudyLog[];
  exams: ExamResult[];
  pomodoroSessions: PomodoroSession[];
  tasks: StudyTask[];
  streakDays: number;
}): EvaluatedWorldRegion[] {
  const sourceRegions = (params.regions && params.regions.length > 0
    ? params.regions
    : DEFAULT_WORLD_REGIONS
  )
    .filter((r) => r.active)
    .filter((r) => {
      if (!r.allowedExams.includes(params.examType)) return false;
      // If YKS non-sayisal student, keep Fen Laboratuvarı visible for TYT Fen unless explicitly empty,
      // and keep all allowed regions sorted cleanly.
      return true;
    })
    .sort((a, b) => a.order - b.order);

  const approvedOrLogged = params.studyLogs;
  const completedTasksCount = params.tasks.filter(
    (t) => t.completed || t.status === 'Onaylandı' || t.status === 'Tamamlandı'
  ).length;
  const validPomodoroCount = params.pomodoroSessions.filter((s) => s.completed).length;

  return sourceRegions.map((region) => {
    const kws = region.subjectKeywords.map((k) => k.toLowerCase());
    let matchedLogs = 0;
    let matchedQuestions = 0;
    let masteryPercent = 0;

    if (region.visualKey === 'academy') {
      matchedLogs = approvedOrLogged.length + completedTasksCount;
      matchedQuestions = approvedOrLogged.reduce((acc, l) => acc + (l.solved_questions || 0), 0);
      masteryPercent = Math.min(
        100,
        Math.max(20, completedTasksCount * 10 + approvedOrLogged.length * 8 + params.exams.length * 10)
      );
    } else if (region.visualKey === 'arena') {
      matchedLogs = params.exams.length;
      matchedQuestions = params.exams.reduce(
        (acc, ex) => acc + ex.branches.reduce((bAcc, b) => bAcc + (b.correct + b.wrong), 0),
        0
      );
      const latestNetRatio = params.exams[0]?.target_net
        ? Math.min(100, Math.round((params.exams[0].total_net / Math.max(1, params.exams[0].target_net)) * 100))
        : Math.min(100, params.exams.length * 25);
      masteryPercent = Math.min(100, latestNetRatio);
    } else if (region.visualKey === 'temple') {
      matchedLogs = validPomodoroCount;
      matchedQuestions = params.pomodoroSessions.reduce(
        (acc, s) => acc + Math.max(0, s.actual_minutes),
        0
      );
      masteryPercent = Math.min(100, validPomodoroCount * 15);
    } else if (region.visualKey === 'tower') {
      matchedLogs = completedTasksCount;
      matchedQuestions = approvedOrLogged.reduce((acc, l) => acc + (l.solved_questions || 0), 0);
      masteryPercent = Math.min(
        100,
        Math.round((completedTasksCount * 8 + params.streakDays * 6) / 1.5)
      );
    } else if (region.visualKey === 'forest') {
      matchedLogs = approvedOrLogged.length;
      matchedQuestions = approvedOrLogged.reduce((acc, l) => acc + (l.solved_questions || 0), 0);
      masteryPercent = Math.min(100, approvedOrLogged.length * 14 + completedTasksCount * 6);
    } else {
      const relevant = approvedOrLogged.filter((l) => {
        const hay = `${l.subject} ${l.topic} ${l.title}`.toLowerCase();
        return kws.some((kw) => hay.includes(kw));
      });
      matchedLogs = relevant.length;
      matchedQuestions = relevant.reduce((acc, l) => acc + (l.solved_questions || 0), 0);
      const targetQ = Math.max(40, region.minSolvedQuestions * 4);
      masteryPercent = Math.min(
        100,
        Math.round((matchedQuestions / targetQ) * 75 + Math.min(25, matchedLogs * 8))
      );
    }

    const meetsUnlock =
      region.order === 1 ||
      (matchedLogs >= region.minLogs &&
        matchedQuestions >= region.minSolvedQuestions &&
        masteryPercent >= region.minMasteryPercent);

    const status: EvaluatedWorldRegion['status'] =
      masteryPercent >= 80 && meetsUnlock
        ? 'mastered'
        : meetsUnlock
        ? 'unlocked'
        : 'locked';

    let nextHint = 'Bölge aktif — günlük görevlerle ustalığını artır.';
    if (status === 'locked') {
      if (region.visualKey === 'arena') {
        nextHint = 'En az 1 deneme sonucu ekleyerek Sınav Arenasını aç.';
      } else if (region.visualKey === 'temple') {
        nextHint = 'İlk odak oturumunu tamamlayarak Odak Tapınağını aktive et.';
      } else {
        nextHint = `${Math.max(1, region.minLogs)} çalışma kaydı ve ${region.minSolvedQuestions}+ soru ile kilidi aç.`;
      }
    } else if (status === 'mastered') {
      nextHint = 'Ustalık tamamlandı (%80+ hakimiyet).';
    }

    return {
      ...region,
      status,
      masteryPercent,
      matchedLogsCount: matchedLogs,
      matchedQuestionsCount: matchedQuestions,
      nextHint,
    };
  });
}

export function simulateXpEconomyImpact(params: {
  economy: XpEconomyConfig;
  leagues: LeagueStageConfig[];
  dailyLogsApproved: number;
  dailyProofsApproved: number;
  dailyTasksCompleted: number;
  dailyPomodoros: number;
  dailyQuestionsSolved: number;
  examsVerifiedPerWeek: number;
  currentLifetimeXp: number;
}): {
  dailyLifetimeXp: number;
  dailySeasonPoints: number;
  weeklyLifetimeXp: number;
  weeklySeasonPoints: number;
  monthlyLifetimeXp: number;
  monthlySeasonPoints: number;
  projectedEndOfMonthXp: number;
  currentLeagueName: string;
  projectedLeagueName: string;
} {
  const getEff = (key: RealXpEventKey, requestedCount: number, isWeeklyDirect = false) => {
    const rule = getXpRuleByEventKey(params.economy, key);
    if (!rule || !rule.active) return { xp: 0, sp: 0 };
    const dailyCapCount =
      typeof rule.dailyLimit === 'number' && rule.dailyLimit > 0
        ? Math.min(requestedCount, rule.dailyLimit)
        : requestedCount;
    const countPerWeek = isWeeklyDirect ? requestedCount : dailyCapCount * 7;
    const weeklyCapCount =
      typeof rule.weeklyLimit === 'number' && rule.weeklyLimit > 0
        ? Math.min(countPerWeek, rule.weeklyLimit)
        : countPerWeek;
    const spPerUnit =
      typeof rule.seasonPoints === 'number' ? rule.seasonPoints : rule.xpAmount;

    const dCount = isWeeklyDirect ? Math.min(requestedCount, rule.dailyLimit || requestedCount) : dailyCapCount;
    return {
      dailyXp: dCount * rule.xpAmount,
      dailySp: dCount * spPerUnit,
      weeklyXp: weeklyCapCount * rule.xpAmount,
      weeklySp: weeklyCapCount * spPerUnit,
      rule,
    };
  };

  const parts = [
    getEff('study_log_approval', params.dailyLogsApproved),
    getEff('proof_approval', params.dailyProofsApproved),
    getEff('task_completion', params.dailyTasksCompleted),
    getEff('pomodoro_complete', params.dailyPomodoros),
    getEff('daily_question_correct', params.dailyQuestionsSolved),
    getEff('exam_analysis_verified', params.examsVerifiedPerWeek, true),
  ];

  const dailyLifetimeXp = parts.reduce((a, p) => a + (p.dailyXp || 0), 0);
  const dailySeasonPoints = parts.reduce((a, p) => a + (p.dailySp || 0), 0);
  const weeklyLifetimeXp = parts.reduce((a, p) => a + (p.weeklyXp || 0), 0);
  const weeklySeasonPoints = parts.reduce((a, p) => a + (p.weeklySp || 0), 0);
  const monthlyLifetimeXp = weeklyLifetimeXp * 4;
  const monthlySeasonPoints = weeklySeasonPoints * 4;
  const projectedEndOfMonthXp = Math.max(0, params.currentLifetimeXp) + monthlyLifetimeXp;

  const currentLeagueName = resolveLeagueForXp(params.currentLifetimeXp, params.leagues).name;
  const projectedLeagueName = resolveLeagueForXp(projectedEndOfMonthXp, params.leagues).name;

  return {
    dailyLifetimeXp,
    dailySeasonPoints,
    weeklyLifetimeXp,
    weeklySeasonPoints,
    monthlyLifetimeXp,
    monthlySeasonPoints,
    projectedEndOfMonthXp,
    currentLeagueName,
    projectedLeagueName,
  };
}

export interface XpMetaTag {
  a?: string; // actor_id
  n?: string; // actor_name
  r?: 'student' | 'coach' | 'admin' | 'system'; // actor_role
  e?: string; // event_key
  u?: string; // rule_id
  w?: string; // reason
  t?: XpTransaction['related_entity_type']; // related_entity_type
  i?: string; // related_entity_id
  v?: string; // reversal_of_id
  s?: number; // season_points
}

const XP_META_REGEX = /<!--mhfz_xp:([\s\S]*?)-->/;

export function encodeXpLabelWithMeta(
  humanLabel: string,
  meta?: Partial<XpTransaction>
): string {
  const cleanLabel = (humanLabel || 'XP İşlemi').replace(XP_META_REGEX, '').trim().slice(0, 180);
  if (!meta) return cleanLabel;
  const compact: XpMetaTag = {};
  if (meta.actor_id) compact.a = meta.actor_id;
  if (meta.actor_name) compact.n = meta.actor_name.slice(0, 48);
  if (meta.actor_role) compact.r = meta.actor_role;
  if (meta.event_key) compact.e = meta.event_key;
  if (meta.rule_id) compact.u = meta.rule_id;
  if (meta.reason) compact.w = meta.reason.slice(0, 120);
  if (meta.related_entity_type) compact.t = meta.related_entity_type;
  if (meta.related_entity_id) compact.i = meta.related_entity_id;
  if (meta.reversal_of_id) compact.v = meta.reversal_of_id;
  if (typeof meta.season_points === 'number') compact.s = meta.season_points;

  if (Object.keys(compact).length === 0) return cleanLabel;
  return `${cleanLabel} <!--mhfz_xp:${JSON.stringify(compact)}-->`;
}

export function decodeXpLabelWithMeta(
  rawLabel: string,
  rawDescription?: string | null
): { cleanLabel: string; meta: Partial<XpTransaction> } {
  const combinedSource = [rawLabel || '', rawDescription || ''].join(' ');
  const match = combinedSource.match(XP_META_REGEX);
  const cleanLabel = (rawLabel || rawDescription || 'XP İşlemi').replace(XP_META_REGEX, '').trim() || 'XP İşlemi';
  if (!match?.[1]) {
    return { cleanLabel, meta: {} };
  }
  try {
    const parsed = JSON.parse(match[1]) as XpMetaTag;
    return {
      cleanLabel,
      meta: {
        actor_id: parsed.a,
        actor_name: parsed.n,
        actor_role: parsed.r,
        event_key: parsed.e,
        rule_id: parsed.u,
        reason: parsed.w,
        related_entity_type: parsed.t,
        related_entity_id: parsed.i,
        reversal_of_id: parsed.v,
        season_points: typeof parsed.s === 'number' ? parsed.s : undefined,
      },
    };
  } catch {
    return { cleanLabel, meta: {} };
  }
}
