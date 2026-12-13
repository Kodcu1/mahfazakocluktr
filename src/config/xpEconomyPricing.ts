import type {
  AdminManagedProfile,
  BadgeRarity,
  CharacterCatalogItem,
  CharacterGenderAppearance,
  CharacterSlotType,
  CosmeticMaterialFinish,
  XpEconomyConfig,
  XpRuleConfig,
  XpTransaction,
} from '../types';
import { DEFAULT_XP_RULES } from './leagueAndXpConfig';

// ============================================================================
// GERÇEK AKADEMİK XP KAZANIM MODELİ & MAĞAZA FİYATLANDIRMA MOTORU
// ============================================================================

export type XpTransactionClassification =
  | 'academic'
  | 'topup'
  | 'admin_adjust'
  | 'store_spend'
  | 'reward_spend'
  | 'refund'
  | 'reversal';

export interface AcademicIncomeProfile {
  lowDailyXp: number;
  medianDailyXp: number;
  highDailyXp: number;
  low30DayXp: number;
  median30DayXp: number;
  high30DayXp: number;
  theoreticalMaxDailyXp: number;
  observedStudentMedianDailyXp: number | null;
  observedActiveStudents: number;
  dataBasisNote: string;
}

export interface RarityPricingTarget {
  rarity: BadgeRarity;
  label: string;
  minEarnDays: number;
  maxEarnDays: number;
  targetEarnDays: number;
  minPriceFloor: number;
  maxPriceCap: number;
}

export const RARITY_PRICING_TARGETS: Record<BadgeRarity, RarityPricingTarget> = {
  yaygin: {
    rarity: 'yaygin',
    label: 'Sıradan',
    minEarnDays: 1.0,
    maxEarnDays: 2.0,
    targetEarnDays: 1.25,
    minPriceFloor: 150,
    maxPriceCap: 450,
  },
  nadir: {
    rarity: 'nadir',
    label: 'Nadir',
    minEarnDays: 2.0,
    maxEarnDays: 4.0,
    targetEarnDays: 2.6,
    minPriceFloor: 500,
    maxPriceCap: 1200,
  },
  epik: {
    rarity: 'epik',
    label: 'Destansı',
    minEarnDays: 4.0,
    maxEarnDays: 8.0,
    targetEarnDays: 5.5,
    minPriceFloor: 1400,
    maxPriceCap: 2800,
  },
  efsanevi: {
    rarity: 'efsanevi',
    label: 'Efsanevi',
    minEarnDays: 8.0,
    maxEarnDays: 16.0,
    targetEarnDays: 11.2,
    minPriceFloor: 3200,
    maxPriceCap: 5800,
  },
  mitik: {
    rarity: 'mitik',
    label: 'Mitik',
    minEarnDays: 16.0,
    maxEarnDays: 30.0,
    targetEarnDays: 22.0,
    minPriceFloor: 6500,
    maxPriceCap: 11500,
  },
  sezon_ozel: {
    rarity: 'sezon_ozel',
    label: 'Sezon Özel',
    minEarnDays: 12.0,
    maxEarnDays: 25.0,
    targetEarnDays: 17.5,
    minPriceFloor: 4800,
    maxPriceCap: 9500,
  },
};

export const SLOT_PRICE_MULTIPLIERS: Record<CharacterSlotType, number> = {
  face: 0.72,
  shoes: 0.78,
  title: 0.82,
  frame: 0.88,
  accessory: 0.92,
  hair: 0.96,
  cape: 1.05,
  armor: 1.08,
  weapon: 1.12,
  shield: 1.1,
  outfit: 1.15,
  companion: 1.18,
};

export const MATERIAL_FINISH_LABELS: Record<CosmeticMaterialFinish, string> = {
  matte: 'Mat Kumaş / Deri',
  satin: 'İpek / Saten',
  metallic: 'Zırh / Metalik',
  crystal: 'Kristal / Parlak',
  runic: 'Rünik / Parıltılı',
  celestial: 'Göksel / Mitik',
};

export function roundCleanXp(raw: number, step = 50): number {
  const safe = Math.max(0, Math.round(raw));
  if (safe === 0) return 0;
  const effectiveStep = safe < 500 ? 10 : step;
  return Math.max(effectiveStep, Math.round(safe / effectiveStep) * effectiveStep);
}

/**
 * Ürünün mağazada şu anda satın alınabilir / vitrinde gösterilebilir olup olmadığını kontrol eder.
 */
export function isCatalogItemCurrentlyAvailable(
  item: CharacterCatalogItem,
  nowMs = Date.now()
): boolean {
  if (!item.active || item.archived) return false;
  if (item.releaseAt) {
    const rel = Date.parse(item.releaseAt);
    if (Number.isFinite(rel) && nowMs < rel) return false;
  }
  if (item.saleStartAt) {
    const start = Date.parse(item.saleStartAt);
    if (Number.isFinite(start) && nowMs < start) return false;
  }
  if (item.saleEndAt) {
    const end = Date.parse(item.saleEndAt);
    if (Number.isFinite(end) && nowMs > end) return false;
  }
  return true;
}

/**
 * Bir XP işlemini gerçek kaynağına göre sınıflandırır.
 * Akademik kazanım kesinlikle top-up, süper yönetici manuel müdahalesi ve mağaza harcamasından ayrılır.
 */
export function classifyXpTransaction(tx: XpTransaction): XpTransactionClassification {
  const ak = (tx.action_key || '').toLowerCase();
  const src = (tx.source || '').toLowerCase();
  const relType = (tx.related_entity_type || '').toLowerCase();

  if (ak.startsWith('reversal_') || tx.reversal_of_id || src === 'reversal') {
    return 'reversal';
  }
  if (
    ak.startsWith('admin_xp_') ||
    src === 'super_admin_xp_adjust' ||
    src === 'super_admin_adjust' ||
    relType === 'super_admin_xp'
  ) {
    return 'admin_adjust';
  }
  if (
    ak.startsWith('xp_topup_') ||
    src === 'xp_topup' ||
    relType === 'xp_topup' ||
    src.includes('paket')
  ) {
    return 'topup';
  }
  if (
    ak.startsWith('char_buy_') ||
    relType === 'character_item' ||
    src === 'character_shop'
  ) {
    return 'store_spend';
  }
  if (ak.startsWith('odul_iade') || src.includes('iade')) {
    return 'refund';
  }
  if (tx.amount < 0 || relType === 'reward_request' || src.includes('odul')) {
    return 'reward_spend';
  }
  return 'academic';
}

export function extractCatalogItemIdFromTransaction(tx: XpTransaction): string | null {
  if (tx.related_entity_type === 'character_item' && tx.related_entity_id) {
    return tx.related_entity_id;
  }
  if (tx.action_key?.startsWith('char_buy_')) {
    return tx.action_key.replace(/^char_buy_/, '').split('__')[0] || null;
  }
  return null;
}

/**
 * Mevcut aktif XP kuralları ve gerçek gözlenen `xp_transactions` verisinden
 * akademik günlük ve 30 günlük kazanım profillerini çıkarır.
 */
export function analyzeAcademicIncomeRates(params: {
  economy?: XpEconomyConfig | null;
  transactions?: XpTransaction[];
}): AcademicIncomeProfile {
  const rules: XpRuleConfig[] = (params.economy?.rules?.length
    ? params.economy.rules
    : DEFAULT_XP_RULES
  ).filter((r) => r.role === 'student' && r.active && r.xpAmount > 0);

  const byKey = new Map<string, XpRuleConfig>();
  for (const r of rules) byKey.set(r.eventKey, r);

  const xp = (key: string, fallback: number) => byKey.get(key)?.xpAmount ?? fallback;
  const studyXp = xp('study_log_approval', 35);
  const proofXp = xp('proof_approval', 100);
  const taskXp = xp('task_completion', 50);
  const examXp = xp('exam_analysis_verified', 75);
  const dailyQXp = xp('daily_question_correct', 60);
  const pomoXp = xp('pomodoro_complete', 25);
  const streakXp = xp('streak_milestone', 150);
  const weeklyBonusXp = xp('weekly_target_bonus', 200);

  // Düşük aktivite (~1 çalışma, 1 görev, 1 pomodoro + haftalık 1 soru/deneme katkısı)
  const lowDailyXp = Math.round(studyXp * 1 + taskXp * 1 + pomoXp * 1.4 + dailyQXp * 0.4 + examXp * 0.15);
  // Medyan / düzenli öğrenci (~2 çalışma, 1 kanıt, 2 görev, 3 pomodoro, 1 günün sorusu, haftalık deneme/seri payı)
  const medianDailyXp = Math.round(
    studyXp * 2 +
      proofXp * 1 +
      taskXp * 2 +
      pomoXp * 3 +
      dailyQXp * 1 +
      examXp * 0.35 +
      weeklyBonusXp / 7 +
      streakXp / 14
  );
  // Yüksek aktivite (~3 çalışma, 2 kanıt, 3 görev, 5 pomodoro, 2 günün sorusu, haftalık seri & hedef payı)
  const highDailyXp = Math.round(
    studyXp * 3 +
      proofXp * 2 +
      taskXp * 3 +
      pomoXp * 5 +
      dailyQXp * 1.6 +
      examXp * 0.55 +
      weeklyBonusXp / 7 +
      streakXp / 7
  );

  // Teorik günlük kural tavanı
  const theoreticalMaxDailyXp = rules.reduce((sum, rule) => {
    const cap = rule.dailyLimit ?? 2;
    return sum + rule.xpAmount * cap;
  }, 0);

  // Gerçek gözlenen öğrenci akademik XP hızı (varsa)
  const academicTxs = (params.transactions || []).filter(
    (t) => classifyXpTransaction(t) === 'academic' && t.amount > 0
  );

  let observedStudentMedianDailyXp: number | null = null;
  const studentSet = new Set<string>();
  if (academicTxs.length > 0) {
    const perUser = new Map<string, { total: number; minTs: number; maxTs: number }>();
    for (const tx of academicTxs) {
      const uid = tx.user_id || '';
      if (!uid) continue;
      studentSet.add(uid);
      const ts = Date.parse(tx.created_at) || Date.now();
      const cur = perUser.get(uid) || { total: 0, minTs: ts, maxTs: ts };
      cur.total += tx.amount;
      cur.minTs = Math.min(cur.minTs, ts);
      cur.maxTs = Math.max(cur.maxTs, ts);
      perUser.set(uid, cur);
    }
    const rates = Array.from(perUser.values())
      .map((u) => {
        const spanDays = Math.max(1, (u.maxTs - u.minTs) / 86400000 + 1);
        return u.total / Math.min(30, spanDays);
      })
      .sort((a, b) => a - b);
    if (rates.length > 0) {
      const mid = Math.floor(rates.length / 2);
      observedStudentMedianDailyXp = Math.round(
        rates.length % 2 === 1 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2
      );
    }
  }

  return {
    lowDailyXp,
    medianDailyXp,
    highDailyXp,
    low30DayXp: lowDailyXp * 30,
    median30DayXp: medianDailyXp * 30,
    high30DayXp: highDailyXp * 30,
    theoreticalMaxDailyXp,
    observedStudentMedianDailyXp,
    observedActiveStudents: studentSet.size,
    dataBasisNote:
      observedStudentMedianDailyXp !== null
        ? `Hesaplama aktif XP kuralları (${rules.length} kural) ve doğrulanmış ${academicTxs.length} akademik işlem verisiyle kalibre edilmiştir.`
        : `Hesaplama aktif XP kuralları (${rules.length} öğrenci kuralı) ve günlük tavan limitlerinden türetilmiştir.`,
  };
}

/**
 * Tek bir kozmetik ürün için matematiksel önerilen XP fiyatını hesaplar.
 */
export function calculateRecommendedItemPriceXp(params: {
  rarity: BadgeRarity;
  slot: CharacterSlotType;
  unlockType?: CharacterCatalogItem['unlockType'];
  medianDailyXp?: number;
}): number {
  if (params.unlockType === 'free' || params.unlockType === 'milestone') {
    return 0;
  }
  const target = RARITY_PRICING_TARGETS[params.rarity] || RARITY_PRICING_TARGETS.yaygin;
  const baselineDaily = Math.max(180, params.medianDailyXp || 400);
  const slotMult = SLOT_PRICE_MULTIPLIERS[params.slot] || 1;
  const raw = baselineDaily * target.targetEarnDays * slotMult;
  const clamped = Math.min(target.maxPriceCap, Math.max(target.minPriceFloor, raw));
  return roundCleanXp(clamped, 50);
}

export function estimateItemEarnDays(priceXp: number, medianDailyXp = 400): number {
  if (priceXp <= 0) return 0;
  return Number((priceXp / Math.max(100, medianDailyXp)).toFixed(1));
}

export interface EconomySimulationReport {
  incomeProfile: AcademicIncomeProfile;
  totalCatalogItems: number;
  activePurchasableCount: number;
  totalPurchasableCatalogValueXp: number;
  averagePaidItemPriceXp: number;
  medianPaidItemPriceXp: number;
  rarityBreakdown: Array<{
    rarity: BadgeRarity;
    label: string;
    count: number;
    avgPriceXp: number;
    recommendedAvgXp: number;
    medianEarnDays: number;
    targetRangeLabel: string;
  }>;
  inflationRisk: 'Düşük' | 'Dengeli' | 'Orta Enflasyon' | 'Yüksek Enflasyon';
  sinkToInflowRatio30d: number;
  summaryText: string;
  realObservedStats: {
    hasTransactionData: boolean;
    hasCrossStudentAccess: boolean;
    totalSpendableXpInCirculation: number;
    medianStudentSpendableXp: number;
    totalAcademicXpIssued: number;
    totalTopUpXpIssued: number;
    totalAdminAdjustedXpNet: number;
    totalStoreSpendXp: number;
    totalRewardSpendXp: number;
    totalRefundOrReversalXp: number;
    netLedgerFlowXp: number;
    topPurchasedItems: Array<{ itemId: string; name: string; count: number; totalXp: number }>;
    leastPurchasedActiveItems: Array<{ itemId: string; name: string; priceXp: number; rarity: BadgeRarity }>;
    purchaseShareByRarity: Array<{ rarity: BadgeRarity; label: string; count: number; totalXp: number }>;
  };
}

export function simulate30DayEconomyBalance(params: {
  catalog: CharacterCatalogItem[];
  economy?: XpEconomyConfig | null;
  transactions: XpTransaction[];
  profiles: AdminManagedProfile[];
  hasCrossStudentAccess: boolean;
}): EconomySimulationReport {
  const incomeProfile = analyzeAcademicIncomeRates({
    economy: params.economy,
    transactions: params.transactions,
  });

  const activeCatalog = params.catalog.filter((it) => it.active && !it.archived);
  const purchasable = activeCatalog.filter((it) => it.unlockType === 'purchase' && it.priceXp > 0);
  const totalCatalogValue = purchasable.reduce((s, it) => s + it.priceXp, 0);
  const sortedPrices = purchasable.map((it) => it.priceXp).sort((a, b) => a - b);
  const avgPrice = purchasable.length > 0 ? Math.round(totalCatalogValue / purchasable.length) : 0;
  const medianPrice =
    sortedPrices.length > 0
      ? sortedPrices[Math.floor(sortedPrices.length / 2)]
      : 0;

  const rarityOrder: BadgeRarity[] = ['yaygin', 'nadir', 'epik', 'efsanevi', 'mitik', 'sezon_ozel'];
  const rarityBreakdown = rarityOrder.map((rk) => {
    const target = RARITY_PRICING_TARGETS[rk];
    const items = purchasable.filter((i) => i.rarity === rk);
    const avg =
      items.length > 0 ? Math.round(items.reduce((s, x) => s + x.priceXp, 0) / items.length) : 0;
    const recAvg =
      items.length > 0
        ? Math.round(
            items.reduce(
              (s, x) =>
                s +
                calculateRecommendedItemPriceXp({
                  rarity: x.rarity,
                  slot: x.slot,
                  unlockType: x.unlockType,
                  medianDailyXp: incomeProfile.medianDailyXp,
                }),
              0
            ) / items.length
          )
        : calculateRecommendedItemPriceXp({
            rarity: rk,
            slot: 'outfit',
            unlockType: 'purchase',
            medianDailyXp: incomeProfile.medianDailyXp,
          });
    return {
      rarity: rk,
      label: target.label,
      count: items.length,
      avgPriceXp: avg,
      recommendedAvgXp: recAvg,
      medianEarnDays: avg > 0 ? estimateItemEarnDays(avg, incomeProfile.medianDailyXp) : 0,
      targetRangeLabel: `${target.minPriceFloor.toLocaleString('tr-TR')}–${target.maxPriceCap.toLocaleString('tr-TR')} XP`,
    };
  });

  // 30 günlük ekonomik soğurma (sink / inflow):
  // Tüm vitrin değeri vs 30 günlük medyan öğrenci geliri
  const sinkToInflowRatio30d =
    incomeProfile.median30DayXp > 0
      ? Number((totalCatalogValue / incomeProfile.median30DayXp).toFixed(2))
      : 0;

  let inflationRisk: EconomySimulationReport['inflationRisk'] = 'Dengeli';
  let summaryText =
    '30 günlük akademik kazanım hızı ile kozmetik mağaza havuzu dengeli; öğrenciler düzenli emekle yüksek nadirliklere ilerleyebiliyor.';

  if (sinkToInflowRatio30d < 3.5) {
    inflationRisk = 'Yüksek Enflasyon';
    summaryText =
      'Mağaza toplam XP havuzu medyan 30 günlük kazanıma göre fazla ucuz. Öğrenciler içerikleri hızla tüketip XP fazlası biriktirebilir.';
  } else if (sinkToInflowRatio30d < 7) {
    inflationRisk = 'Orta Enflasyon';
    summaryText =
      'Üst nadirlik fiyatları hafif düşük kalıyor; aktif öğrenciler ilk ayda koleksiyonun büyük kısmını kapatabilir.';
  } else if (sinkToInflowRatio30d > 24) {
    inflationRisk = 'Düşük';
    summaryText =
      'Mağaza havuzu uzun vadeli koleksiyon derinliği sunuyor (deflasyonist baskı düşük fiyatlı Sıradan/Nadir ürünlerle dengelenmeli).';
  }

  // Gerçek profil ve işlem istatistikleri
  const studentProfiles = params.profiles.filter((p) => p.role === 'student');
  const totalSpendableXpInCirculation = studentProfiles.reduce((s, p) => s + (p.xp || 0), 0);
  const sortedBalances = studentProfiles.map((p) => p.xp || 0).sort((a, b) => a - b);
  const medianStudentSpendableXp =
    sortedBalances.length > 0 ? sortedBalances[Math.floor(sortedBalances.length / 2)] : 0;

  let totalAcademicXpIssued = 0;
  let totalTopUpXpIssued = 0;
  let totalAdminAdjustedXpNet = 0;
  let totalStoreSpendXp = 0;
  let totalRewardSpendXp = 0;
  let totalRefundOrReversalXp = 0;

  const itemPurchaseMap = new Map<string, { itemId: string; name: string; count: number; totalXp: number }>();
  const catalogById = new Map(params.catalog.map((c) => [c.id, c]));
  const raritySpendMap = new Map<BadgeRarity, { count: number; totalXp: number }>();
  for (const rk of rarityOrder) raritySpendMap.set(rk, { count: 0, totalXp: 0 });

  for (const tx of params.transactions) {
    const kind = classifyXpTransaction(tx);
    if (kind === 'academic') {
      totalAcademicXpIssued += tx.amount;
    } else if (kind === 'topup') {
      totalTopUpXpIssued += tx.amount;
    } else if (kind === 'admin_adjust') {
      totalAdminAdjustedXpNet += tx.amount;
    } else if (kind === 'store_spend') {
      const absAmt = Math.abs(tx.amount);
      totalStoreSpendXp += absAmt;
      const itemId = extractCatalogItemIdFromTransaction(tx);
      if (itemId) {
        const item = catalogById.get(itemId);
        const cur = itemPurchaseMap.get(itemId) || {
          itemId,
          name: item?.name || itemId,
          count: 0,
          totalXp: 0,
        };
        cur.count += 1;
        cur.totalXp += absAmt;
        itemPurchaseMap.set(itemId, cur);

        if (item) {
          const rs = raritySpendMap.get(item.rarity) || { count: 0, totalXp: 0 };
          rs.count += 1;
          rs.totalXp += absAmt;
          raritySpendMap.set(item.rarity, rs);
        }
      }
    } else if (kind === 'reward_spend') {
      totalRewardSpendXp += Math.abs(tx.amount);
    } else if (kind === 'refund' || kind === 'reversal') {
      totalRefundOrReversalXp += tx.amount;
    }
  }

  const topPurchasedItems = Array.from(itemPurchaseMap.values())
    .sort((a, b) => b.count - a.count || b.totalXp - a.totalXp)
    .slice(0, 8);

  const leastPurchasedActiveItems = purchasable
    .filter((it) => !itemPurchaseMap.has(it.id))
    .slice(0, 8)
    .map((it) => ({ itemId: it.id, name: it.name, priceXp: it.priceXp, rarity: it.rarity }));

  const purchaseShareByRarity = rarityOrder.map((rk) => {
    const rec = raritySpendMap.get(rk) || { count: 0, totalXp: 0 };
    return {
      rarity: rk,
      label: RARITY_PRICING_TARGETS[rk].label,
      count: rec.count,
      totalXp: rec.totalXp,
    };
  });

  const netLedgerFlowXp =
    totalAcademicXpIssued +
    totalTopUpXpIssued +
    totalAdminAdjustedXpNet +
    totalRefundOrReversalXp -
    totalStoreSpendXp -
    totalRewardSpendXp;

  return {
    incomeProfile,
    totalCatalogItems: params.catalog.length,
    activePurchasableCount: purchasable.length,
    totalPurchasableCatalogValueXp: totalCatalogValue,
    averagePaidItemPriceXp: avgPrice,
    medianPaidItemPriceXp: medianPrice,
    rarityBreakdown,
    inflationRisk,
    sinkToInflowRatio30d,
    summaryText,
    realObservedStats: {
      hasTransactionData: params.transactions.length > 0,
      hasCrossStudentAccess: params.hasCrossStudentAccess,
      totalSpendableXpInCirculation,
      medianStudentSpendableXp,
      totalAcademicXpIssued,
      totalTopUpXpIssued,
      totalAdminAdjustedXpNet,
      totalStoreSpendXp,
      totalRewardSpendXp,
      totalRefundOrReversalXp,
      netLedgerFlowXp,
      topPurchasedItems,
      leastPurchasedActiveItems,
      purchaseShareByRarity,
    },
  };
}

/**
 * Silme / Arşivleme güvenlik kontrolü:
 * Çekirdek başlangıç parçası, herhangi bir öğrencinin cüzdan işleminde geçen ürün veya kuşanılmış ürün
 * kalıcı olarak SİLİNEMEZ; yalnızca Arşivlenir (archived: true, active: false).
 */
export function checkCatalogItemDeletionSafety(params: {
  item: CharacterCatalogItem;
  transactions: XpTransaction[];
  starterIds: Set<string>;
}): { canPermanentDelete: boolean; reason: string } {
  if (params.starterIds.has(params.item.id) || params.item.unlockType === 'free') {
    return {
      canPermanentDelete: false,
      reason: 'Başlangıç veya ücretsiz çekirdek parça kalıcı silinemez. Bunun yerine Arşivle seçeneğini kullanın.',
    };
  }
  const hasTxRef = params.transactions.some(
    (tx) => extractCatalogItemIdFromTransaction(tx) === params.item.id
  );
  if (hasTxRef) {
    return {
      canPermanentDelete: false,
      reason: 'Bu ürün geçmiş XP işlemlerinde yer aldığı için sahiplik bütünlüğü adına kalıcı silinemez; Arşivle kullanılmalıdır.',
    };
  }
  return {
    canPermanentDelete: true,
    reason: 'Hiçbir öğrenci işleminde referansı bulunmayan özel ürün kalıcı olarak silinebilir.',
  };
}

// ============================================================================
// CSV / JSON İÇE-DIŞA AKTARIM YARDIMCILARI
// ============================================================================

const CSV_HEADERS = [
  'id',
  'slot',
  'genderTarget',
  'name',
  'description',
  'priceXp',
  'rarity',
  'unlockType',
  'minLevel',
  'active',
  'archived',
  'accentColor',
  'secondaryColor',
  'visualVariant',
  'materialFinish',
  'seasonId',
  'seasonLabel',
  'releaseAt',
  'saleStartAt',
  'saleEndAt',
];

function escapeCsvCell(val: unknown): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCatalogCsv(catalog: CharacterCatalogItem[]): string {
  const rows = [CSV_HEADERS.join(',')];
  for (const item of catalog) {
    rows.push(
      [
        item.id,
        item.slot,
        item.genderTarget,
        item.name,
        item.description,
        item.priceXp,
        item.rarity,
        item.unlockType,
        item.minLevel ?? '',
        item.active,
        item.archived ?? false,
        item.accentColor,
        item.secondaryColor ?? '',
        item.visualVariant,
        item.materialFinish ?? '',
        item.seasonId ?? '',
        item.seasonLabel ?? '',
        item.releaseAt ?? '',
        item.saleStartAt ?? '',
        item.saleEndAt ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return rows.join('\n');
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

const VALID_SLOTS = new Set<CharacterSlotType>([
  'face',
  'hair',
  'outfit',
  'cape',
  'armor',
  'weapon',
  'shield',
  'accessory',
  'shoes',
  'frame',
  'title',
  'companion',
]);
const VALID_RARITIES = new Set<BadgeRarity>([
  'yaygin',
  'nadir',
  'epik',
  'efsanevi',
  'mitik',
  'sezon_ozel',
]);

export function parseCatalogImportText(rawText: string): {
  ok: boolean;
  items: CharacterCatalogItem[];
  error?: string;
} {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { ok: false, items: [], error: 'İçe aktarılacak JSON veya CSV metni boş.' };
  }

  try {
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : null;
      if (!arr) {
        return { ok: false, items: [], error: 'JSON verisi bir ürün dizisi içermiyor.' };
      }
      const valid: CharacterCatalogItem[] = [];
      for (const row of arr) {
        if (!row || typeof row !== 'object') continue;
        const slot = VALID_SLOTS.has(row.slot) ? row.slot : null;
        const rarity = VALID_RARITIES.has(row.rarity) ? row.rarity : 'nadir';
        if (!row.id || !slot || !row.name) continue;
        valid.push({
          id: String(row.id).trim(),
          slot,
          genderTarget:
            row.genderTarget === 'kiz' || row.genderTarget === 'erkek'
              ? (row.genderTarget as CharacterGenderAppearance)
              : 'all',
          name: String(row.name).trim(),
          description: String(row.description || ''),
          priceXp: Math.max(0, Number(row.priceXp) || 0),
          rarity,
          unlockType:
            row.unlockType === 'free' || row.unlockType === 'milestone'
              ? row.unlockType
              : 'purchase',
          minLevel: row.minLevel ? Number(row.minLevel) : undefined,
          active: row.active !== false,
          archived: Boolean(row.archived),
          accentColor: String(row.accentColor || '#0EA5E9'),
          secondaryColor: row.secondaryColor ? String(row.secondaryColor) : undefined,
          visualVariant: String(row.visualVariant || 'default'),
          materialFinish: row.materialFinish || undefined,
          seasonId: row.seasonId ? String(row.seasonId) : undefined,
          seasonLabel: row.seasonLabel ? String(row.seasonLabel) : undefined,
          releaseAt: row.releaseAt ? String(row.releaseAt) : undefined,
          saleStartAt: row.saleStartAt ? String(row.saleStartAt) : undefined,
          saleEndAt: row.saleEndAt ? String(row.saleEndAt) : undefined,
        });
      }
      if (valid.length === 0) {
        return { ok: false, items: [], error: 'JSON içinde geçerli katalog ürünü bulunamadı.' };
      }
      return { ok: true, items: valid };
    }

    const matrix = parseCsvLines(trimmed);
    if (matrix.length < 2) {
      return { ok: false, items: [], error: 'CSV başlık satırı ve en az bir veri satırı içermelidir.' };
    }
    const headers = matrix[0].map((h) => h.trim());
    const idxOf = (h: string) => headers.indexOf(h);
    const items: CharacterCatalogItem[] = [];
    for (let r = 1; r < matrix.length; r++) {
      const cols = matrix[r];
      const get = (h: string) => {
        const idx = idxOf(h);
        return idx >= 0 ? (cols[idx] || '').trim() : '';
      };
      const id = get('id');
      const slot = get('slot') as CharacterSlotType;
      const name = get('name');
      if (!id || !VALID_SLOTS.has(slot) || !name) continue;
      const rarityRaw = get('rarity') as BadgeRarity;
      const rarity = VALID_RARITIES.has(rarityRaw) ? rarityRaw : 'nadir';
      const genderRaw = get('genderTarget');
      const unlockRaw = get('unlockType');
      items.push({
        id,
        slot,
        genderTarget:
          genderRaw === 'kiz' || genderRaw === 'erkek' ? genderRaw : 'all',
        name,
        description: get('description'),
        priceXp: Math.max(0, Number(get('priceXp')) || 0),
        rarity,
        unlockType:
          unlockRaw === 'free' || unlockRaw === 'milestone' ? unlockRaw : 'purchase',
        minLevel: get('minLevel') ? Number(get('minLevel')) : undefined,
        active: get('active') !== 'false',
        archived: get('archived') === 'true',
        accentColor: get('accentColor') || '#0EA5E9',
        secondaryColor: get('secondaryColor') || undefined,
        visualVariant: get('visualVariant') || 'default',
        materialFinish: (get('materialFinish') as CosmeticMaterialFinish) || undefined,
        seasonId: get('seasonId') || undefined,
        seasonLabel: get('seasonLabel') || undefined,
        releaseAt: get('releaseAt') || undefined,
        saleStartAt: get('saleStartAt') || undefined,
        saleEndAt: get('saleEndAt') || undefined,
      });
    }
    if (items.length === 0) {
      return { ok: false, items: [], error: 'CSV satırlarından geçerli ürün ayrıştırılamadı.' };
    }
    return { ok: true, items };
  } catch (err) {
    return {
      ok: false,
      items: [],
      error: err instanceof Error ? err.message : 'İçe aktarım ayrıştırılamadı.',
    };
  }
}
