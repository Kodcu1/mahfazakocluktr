import { supabase } from '../lib/supabase';
import type {
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  ExamType,
  LeaderboardUser,
  LeaderboardVisibilityMode,
  PaymentSettings,
  RealXpEventKey,
  StudentProfile,
  UserNotificationRecord,
  XpPackageOffer,
  XpTopUpOrder,
  XpTopUpOrderStatus,
  XpTransaction,
} from '../types';
import { normalizeCharacterAppearance } from '../config/fantasyAcademyCatalog';
import { computeAcademicLevel } from '../config/leagueAndXpConfig';
import { isMissingSchemaError, isUuid } from './supabasePersistence';

export const XP_TOPUP_RECEIPT_BUCKET = 'xp-topup-receipts';
export const ALLOWED_XP_RECEIPT_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];
export const MAX_XP_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

export const XP_TOPUP_STATUS_META: Record<
  XpTopUpOrderStatus,
  { label: string; badgeClass: string }
> = {
  submitted: {
    label: 'Talep Gönderildi',
    badgeClass: 'bg-amber-500/15 text-amber-700 student-dark:text-amber-300 border-amber-400/40',
  },
  under_review: {
    label: 'Koç / Dekont İncelemesinde',
    badgeClass: 'bg-sky-500/15 text-sky-700 student-dark:text-sky-300 border-sky-400/40',
  },
  bank_verified: {
    label: 'Ödeme Doğrulandı',
    badgeClass: 'bg-teal-500/15 text-teal-700 student-dark:text-teal-300 border-teal-400/40',
  },
  xp_loaded: {
    label: 'XP Yüklendi',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 student-dark:text-emerald-300 border-emerald-400/40',
  },
  rejected: {
    label: 'Reddedildi',
    badgeClass: 'bg-rose-500/15 text-rose-700 student-dark:text-rose-300 border-rose-400/40',
  },
  cancelled: {
    label: 'İptal Edildi',
    badgeClass: 'bg-slate-500/15 text-slate-600 student-dark:text-slate-300 border-slate-400/35',
  },
};

const DEMO_IBAN_PATTERNS = [
  'TRDEMOBANK',
  'DEMO',
  'TEST',
  'ORNEK',
  'ÖRNEK',
  '00000000',
  '11111111',
  '12345678',
  'XXXXXX',
];

export function normalizeIbanString(raw?: string | null): string {
  return String(raw || '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function isValidTurkishIbanChecksum(cleanIban: string): boolean {
  if (!/^TR\d{24}$/.test(cleanIban)) return false;
  const rearranged = cleanIban.slice(4) + cleanIban.slice(0, 4);
  let mod = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      mod = (mod * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      const val = code - 55; // A=10 .. Z=35
      mod = (mod * 10 + Math.floor(val / 10)) % 97;
      mod = (mod * 10 + (val % 10)) % 97;
    } else {
      return false;
    }
  }
  return mod === 1;
}

export function validateBankSettingsForPayment(settings?: PaymentSettings | null): {
  valid: boolean;
  isDemoPlaceholder: boolean;
  cleanIban: string;
  reason?: string;
} {
  const cleanIban = normalizeIbanString(settings?.iban);
  if (!cleanIban) {
    return {
      valid: false,
      isDemoPlaceholder: false,
      cleanIban: '',
      reason: 'Süper Yönetici tarafından alıcı banka IBAN bilgisi henüz tanımlanmamıştır.',
    };
  }

  const matchesDemo = DEMO_IBAN_PATTERNS.some((p) => cleanIban.includes(p));
  if (matchesDemo) {
    return {
      valid: false,
      isDemoPlaceholder: true,
      cleanIban,
      reason:
        'Tanımlı IBAN test/demo yer tutucusu içeriyor. Gerçek alıcı banka IBAN girilmeden canlı ödeme talebi gönderilemez.',
    };
  }

  if (!isValidTurkishIbanChecksum(cleanIban)) {
    return {
      valid: false,
      isDemoPlaceholder: false,
      cleanIban,
      reason:
        'IBAN biçimi veya TR kontrol basamağı geçersiz. Lütfen TR ile başlayan 26 haneli geçerli bir IBAN tanımlanmasını bekleyin.',
    };
  }

  if (!String(settings?.account_holder || '').trim() || !String(settings?.bank_name || '').trim()) {
    return {
      valid: false,
      isDemoPlaceholder: false,
      cleanIban,
      reason: 'Banka adı ve alıcı hesap sahibi bilgileri eksiksiz tanımlanmalıdır.',
    };
  }

  return {
    valid: true,
    isDemoPlaceholder: false,
    cleanIban,
  };
}

export function validateXpReceiptFile(file: File): { ok: boolean; error?: string } {
  if (!ALLOWED_XP_RECEIPT_MIMES.includes(file.type)) {
    return {
      ok: false,
      error: 'Desteklenmeyen dosya türü. Yalnızca PDF, JPG, PNG veya WebP dekont yükleyebilirsiniz.',
    };
  }
  if (file.size <= 0 || file.size > MAX_XP_RECEIPT_BYTES) {
    return {
      ok: false,
      error: 'Dekont dosyası 10 MB sınırını aşmamalıdır.',
    };
  }
  return { ok: true };
}

function getReceiptExtension(mime: string): string {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export function generateXpTopUpIdempotencyKey(studentId: string, packageId: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `topup-${studentId.slice(0, 8)}-${packageId}-${rand}`;
}

export function isRpcMissingError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('function public.') ||
    isMissingSchemaError(error)
  );
}

// ============================================================================
// ATOMİK SUNUCU XP, KOZMETİK MAĞAZA & YAPILANDIRMA SENKRONİZASYON RPC'LERİ
// ============================================================================

export async function purchaseCharacterItemAtomic(params: {
  itemId: string;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  idempotentReplay?: boolean;
  alreadyOwned?: boolean;
  preXp?: number;
  postXp?: number;
  priceXp?: number;
  transactionId?: string;
  rpcMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('purchase_character_item_atomic', {
      p_item_id: params.itemId,
      p_idempotency_key: params.idempotencyKey || null,
    });
    if (error) {
      if (isRpcMissingError(error)) {
        return { ok: false, rpcMissing: true, error: error.message };
      }
      return { ok: false, error: error.message || 'Satın alma işlemi sunucu tarafından reddedildi.' };
    }
    return {
      ok: true,
      idempotentReplay: Boolean(data?.idempotent_replay),
      alreadyOwned: Boolean(data?.already_owned),
      preXp: typeof data?.pre_xp === 'number' ? data.pre_xp : undefined,
      postXp: typeof data?.post_xp === 'number' ? data.post_xp : undefined,
      priceXp: typeof data?.price_xp === 'number' ? data.price_xp : undefined,
      transactionId: typeof data?.transaction_id === 'string' ? data.transaction_id : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Satın alma işlemi tamamlanamadı.',
    };
  }
}

export async function awardVerifiedAcademicXpAtomic(params: {
  studentId: string;
  actionKey: string;
  source: XpTransaction['source'];
  label: string;
  amount: number;
  seasonPoints?: number;
  eventKey?: RealXpEventKey;
  relatedEntityType?: XpTransaction['related_entity_type'];
  relatedEntityId?: string;
  ruleId?: string;
  nextLeague?: string;
}): Promise<{
  ok: boolean;
  idempotentReplay?: boolean;
  preXp?: number;
  postXp?: number;
  postEarnedXp?: number;
  postWeeklyXp?: number;
  effectiveAmount?: number;
  transactionId?: string;
  rpcMissing?: boolean;
  error?: string;
}> {
  if (!isUuid(params.studentId)) {
    return { ok: false, error: 'Geçersiz öğrenci kimliği.' };
  }
  try {
    const { data, error } = await supabase.rpc('award_verified_academic_xp_atomic', {
      p_student_id: params.studentId,
      p_action_key: params.actionKey,
      p_source: params.source,
      p_label: params.label,
      p_amount: Math.round(params.amount),
      p_season_points: Math.max(0, Math.round(params.seasonPoints ?? params.amount)),
      p_event_key: params.eventKey || null,
      p_related_entity_type: params.relatedEntityType || null,
      p_related_entity_id: params.relatedEntityId || null,
      p_rule_id: params.ruleId || null,
      p_next_league: params.nextLeague || null,
    });
    if (error) {
      if (isRpcMissingError(error)) {
        return { ok: false, rpcMissing: true, error: error.message };
      }
      return { ok: false, error: error.message || 'Akademik XP işlemi sunucu tarafından reddedildi.' };
    }
    return {
      ok: true,
      idempotentReplay: Boolean(data?.idempotent_replay),
      preXp: typeof data?.pre_xp === 'number' ? data.pre_xp : undefined,
      postXp: typeof data?.post_xp === 'number' ? data.post_xp : undefined,
      postEarnedXp: typeof data?.earned_xp_total === 'number' ? data.earned_xp_total : undefined,
      postWeeklyXp: typeof data?.weekly_xp === 'number' ? data.weekly_xp : undefined,
      effectiveAmount: typeof data?.effective_amount === 'number' ? data.effective_amount : undefined,
      transactionId: typeof data?.transaction_id === 'string' ? data.transaction_id : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Akademik XP kaydedilemedi.',
    };
  }
}

export async function coachAdjustStudentXpAtomic(params: {
  studentId: string;
  delta: number;
  reason: string;
  ruleId?: string;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  idempotentReplay?: boolean;
  preXp?: number;
  postXp?: number;
  appliedDelta?: number;
  transactionId?: string;
  rpcMissing?: boolean;
  error?: string;
}> {
  if (!isUuid(params.studentId)) {
    return { ok: false, error: 'Geçersiz öğrenci kimliği.' };
  }
  try {
    const { data, error } = await supabase.rpc('coach_adjust_student_xp_atomic', {
      p_student_id: params.studentId,
      p_delta: Math.round(params.delta),
      p_reason: params.reason.trim(),
      p_rule_id: params.ruleId || null,
      p_idempotency_key: params.idempotencyKey || null,
    });
    if (error) {
      if (isRpcMissingError(error)) {
        return { ok: false, rpcMissing: true, error: error.message };
      }
      return { ok: false, error: error.message || 'Koç XP işlemi gerçekleştirilemedi.' };
    }
    return {
      ok: true,
      idempotentReplay: Boolean(data?.idempotent_replay),
      preXp: typeof data?.pre_xp === 'number' ? data.pre_xp : undefined,
      postXp: typeof data?.post_xp === 'number' ? data.post_xp : undefined,
      appliedDelta: typeof data?.applied_delta === 'number' ? data.applied_delta : undefined,
      transactionId: typeof data?.transaction_id === 'string' ? data.transaction_id : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Koç XP işlemi tamamlanamadı.',
    };
  }
}

export async function reverseXpTransactionAtomic(params: {
  originalTxId: string;
  reason: string;
}): Promise<{
  ok: boolean;
  idempotentReplay?: boolean;
  preXp?: number;
  postXp?: number;
  reversalDelta?: number;
  reversalTxId?: string;
  rpcMissing?: boolean;
  error?: string;
}> {
  if (!isUuid(params.originalTxId)) {
    return { ok: false, rpcMissing: true, error: 'Geçersiz işlem kimliği.' };
  }
  try {
    const { data, error } = await supabase.rpc('reverse_xp_transaction_atomic', {
      p_original_tx_id: params.originalTxId,
      p_reason: params.reason.trim(),
    });
    if (error) {
      if (isRpcMissingError(error)) {
        return { ok: false, rpcMissing: true, error: error.message };
      }
      return { ok: false, error: error.message || 'Ters kayıt işlemi gerçekleştirilemedi.' };
    }
    return {
      ok: true,
      idempotentReplay: Boolean(data?.idempotent_replay),
      preXp: typeof data?.pre_xp === 'number' ? data.pre_xp : undefined,
      postXp: typeof data?.post_xp === 'number' ? data.post_xp : undefined,
      reversalDelta: typeof data?.reversal_delta === 'number' ? data.reversal_delta : undefined,
      reversalTxId: typeof data?.reversal_tx_id === 'string' ? data.reversal_tx_id : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Ters kayıt oluşturulamadı.',
    };
  }
}

export async function updateStudentStreakDaysAtomic(params: {
  streakDays: number;
}): Promise<{ ok: boolean; streakDays?: number; rpcMissing?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('update_student_streak_days_atomic', {
      p_streak_days: Math.max(0, Math.round(params.streakDays)),
    });
    if (error) {
      if (isRpcMissingError(error)) {
        return { ok: false, rpcMissing: true, error: error.message };
      }
      return { ok: false, error: error.message };
    }
    return {
      ok: true,
      streakDays: typeof data?.streak_days === 'number' ? data.streak_days : params.streakDays,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Seri günü güncellenemedi.',
    };
  }
}

export async function syncXpEconomyTablesFromAdminConfig(params: {
  xpPackages?: XpPackageOffer[];
  characterCatalog?: CharacterCatalogItem[];
}): Promise<void> {
  try {
    if (Array.isArray(params.xpPackages) && params.xpPackages.length > 0) {
      const payload = params.xpPackages.map((p) => ({
        id: p.id,
        name: p.name,
        xpAmount: Math.round(p.xpAmount),
        bonusXp: Math.max(0, Math.round(p.bonusXp || 0)),
        priceTry: Number(p.priceTry),
        active: p.active !== false,
        sortOrder: Number(p.sortOrder || 0),
      }));
      await supabase.rpc('sync_xp_topup_packages_from_config', { p_packages: payload });
    }
    if (Array.isArray(params.characterCatalog) && params.characterCatalog.length > 0) {
      const payload = params.characterCatalog.map((item) => ({
        id: item.id,
        slot: item.slot,
        priceXp: Math.max(0, Math.round(item.priceXp || 0)),
        unlockType: item.unlockType || 'purchase',
        minLevel: Math.max(1, Math.round(item.minLevel || 1)),
        active: item.active !== false,
        archived: Boolean(item.archived),
        releaseAt: item.releaseAt || null,
        saleStartAt: item.saleStartAt || null,
        saleEndAt: item.saleEndAt || null,
      }));
      await supabase.rpc('sync_character_catalog_items_from_config', { p_items: payload });
    }
  } catch {
    // RPC henüz uygulanmamış eski ortamlarda oyun yapılandırması system_announcements üzerinden çalışmaya devam eder
  }
}

// ============================================================================
// REAL SUPABASE XP TOP-UP WORKFLOW (RPC + PRIVATE RECEIPT BUCKET)
// ============================================================================

export async function createXpTopUpOrderRequest(params: {
  studentId: string;
  pkg: XpPackageOffer;
  paymentSettings?: PaymentSettings | null;
  transferReference: string;
  studentNote?: string;
  receiptFile?: File | null;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  order?: XpTopUpOrder;
  schemaMissing?: boolean;
  receiptWarning?: string;
  error?: string;
}> {
  const {
    studentId,
    pkg,
    paymentSettings,
    transferReference,
    studentNote = '',
    receiptFile,
    idempotencyKey,
  } = params;

  if (!isUuid(studentId)) {
    return { ok: false, error: 'Gerçek ödeme talebi için doğrulanmış öğrenci oturumu gerekir.' };
  }

  const bankCheck = validateBankSettingsForPayment(paymentSettings);
  if (!bankCheck.valid) {
    return { ok: false, error: bankCheck.reason || 'Banka IBAN bilgisi geçersiz.' };
  }

  if (!pkg.active || pkg.priceTry <= 0 || pkg.xpAmount <= 0) {
    return { ok: false, error: 'Seçilen XP paketi şu anda aktif değil.' };
  }

  if (receiptFile) {
    const fileCheck = validateXpReceiptFile(receiptFile);
    if (!fileCheck.ok) {
      return { ok: false, error: fileCheck.error };
    }
  }

  const resolvedIdemKey = idempotencyKey || generateXpTopUpIdempotencyKey(studentId, pkg.id);

  try {
    const { data, error } = await supabase.rpc('create_xp_topup_order', {
      p_package_id: pkg.id,
      p_package_name: pkg.name,
      p_base_xp: Math.round(pkg.xpAmount),
      p_bonus_xp: Math.max(0, Math.round(pkg.bonusXp || 0)),
      p_amount_try: Number(pkg.priceTry),
      p_transfer_reference: transferReference.trim(),
      p_student_note: studentNote.trim(),
      p_idempotency_key: resolvedIdemKey,
    });

    if (error) {
      if (isRpcMissingError(error)) {
        return {
          ok: false,
          schemaMissing: true,
          error:
            'XP paketi sipariş tablosu ve atomik RPC fonksiyonları henüz Supabase veritabanına uygulanmamış (`supabase_xp_topup_leaderboard_security_migration.sql`). Yönetici onayı sonrası aktif olacaktır.',
        };
      }
      return { ok: false, error: error.message || 'XP paketi talebi oluşturulamadı.' };
    }

    const createdOrder = (data?.order || data) as XpTopUpOrder | undefined;
    if (!createdOrder?.id) {
      return { ok: false, error: 'Sunucu geçerli sipariş kaydı döndürmedi.' };
    }

    if (receiptFile) {
      const attachRes = await uploadXpTopUpReceiptForOrder({
        studentId,
        orderId: createdOrder.id,
        file: receiptFile,
      });
      if (attachRes.ok && attachRes.order) {
        return { ok: true, order: attachRes.order };
      }
      return {
        ok: true,
        order: createdOrder,
        receiptWarning:
          attachRes.error || 'Talep oluşturuldu ancak dekont dosyası yüklenemedi; listeden tekrar ekleyebilirsiniz.',
      };
    }

    return { ok: true, order: createdOrder };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'XP paketi talebi gönderilemedi.',
    };
  }
}

export async function uploadXpTopUpReceiptForOrder(params: {
  studentId: string;
  orderId: string;
  file: File;
}): Promise<{ ok: boolean; order?: XpTopUpOrder; error?: string }> {
  const { studentId, orderId, file } = params;
  if (!isUuid(studentId) || !isUuid(orderId)) {
    return { ok: false, error: 'Geçersiz sipariş veya öğrenci kimliği.' };
  }

  const fileCheck = validateXpReceiptFile(file);
  if (!fileCheck.ok) {
    return { ok: false, error: fileCheck.error };
  }

  const ext = getReceiptExtension(file.type);
  const objectPath = `${studentId}/${orderId}_${Date.now()}.${ext}`;

  try {
    const { error: uploadErr } = await supabase.storage
      .from(XP_TOPUP_RECEIPT_BUCKET)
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

    const { data, error: rpcErr } = await supabase.rpc('attach_xp_topup_receipt', {
      p_order_id: orderId,
      p_receipt_path: objectPath,
      p_receipt_mime: file.type,
      p_receipt_size_bytes: file.size,
    });

    if (rpcErr) {
      return { ok: false, error: rpcErr.message || 'Dekont siparişe bağlanamadı.' };
    }

    return { ok: true, order: (data?.order || data) as XpTopUpOrder };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Dekont yüklenirken hata oluştu.',
    };
  }
}

export async function getXpTopUpReceiptSignedUrl(
  receiptPath: string
): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!receiptPath) {
    return { ok: false, error: 'Dekont dosya yolu bulunamadı.' };
  }
  try {
    const { data, error } = await supabase.storage
      .from(XP_TOPUP_RECEIPT_BUCKET)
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

export async function fetchStudentXpTopUpOrders(studentId: string): Promise<{
  schemaReady: boolean;
  orders: XpTopUpOrder[];
  error?: string;
}> {
  if (!isUuid(studentId)) {
    return { schemaReady: false, orders: [] };
  }
  try {
    const { data, error } = await supabase
      .from('xp_topup_orders')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { schemaReady: false, orders: [] };
      }
      return { schemaReady: true, orders: [], error: error.message };
    }
    return { schemaReady: true, orders: (data as XpTopUpOrder[]) || [] };
  } catch (err: unknown) {
    return {
      schemaReady: false,
      orders: [],
      error: err instanceof Error ? err.message : 'Talepler okunamadı.',
    };
  }
}

export async function fetchCoachXpTopUpOrders(
  coachId: string,
  coachStudents: Partial<StudentProfile>[] = []
): Promise<{
  schemaReady: boolean;
  orders: XpTopUpOrder[];
  error?: string;
}> {
  if (!isUuid(coachId)) {
    return { schemaReady: false, orders: [] };
  }
  try {
    const { data, error } = await supabase
      .from('xp_topup_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { schemaReady: false, orders: [] };
      }
      return { schemaReady: true, orders: [], error: error.message };
    }

    const nameMap = new Map<string, string>();
    coachStudents.forEach((s) => {
      if (s.id && s.full_name) nameMap.set(s.id, s.full_name);
    });

    const rows = ((data as XpTopUpOrder[]) || []).map((row) => ({
      ...row,
      student_name: row.student_name || nameMap.get(row.student_id) || 'Öğrenci',
    }));

    return { schemaReady: true, orders: rows };
  } catch (err: unknown) {
    return {
      schemaReady: false,
      orders: [],
      error: err instanceof Error ? err.message : 'Koç XP talepleri yüklenemedi.',
    };
  }
}

export async function fetchAllXpTopUpOrdersForAdmin(
  profiles: Array<{ id: string; full_name?: string }> = []
): Promise<{
  schemaReady: boolean;
  orders: XpTopUpOrder[];
  error?: string;
}> {
  try {
    const { data, error } = await supabase
      .from('xp_topup_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { schemaReady: false, orders: [] };
      }
      return { schemaReady: true, orders: [], error: error.message };
    }

    const nameMap = new Map<string, string>();
    profiles.forEach((p) => {
      if (p.id && p.full_name) nameMap.set(p.id, p.full_name);
    });

    const rows = ((data as XpTopUpOrder[]) || []).map((row) => ({
      ...row,
      student_name: row.student_name || nameMap.get(row.student_id) || 'Öğrenci',
      assigned_coach_name: row.assigned_coach_id
        ? nameMap.get(row.assigned_coach_id) || 'Atanmış Koç'
        : null,
    }));

    return { schemaReady: true, orders: rows };
  } catch (err: unknown) {
    return {
      schemaReady: false,
      orders: [],
      error: err instanceof Error ? err.message : 'Yönetici XP talepleri alınamadı.',
    };
  }
}

export async function markXpTopUpUnderReview(
  orderId: string,
  reviewNote = ''
): Promise<{ ok: boolean; order?: XpTopUpOrder; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('mark_xp_topup_under_review_atomic', {
      p_order_id: orderId,
      p_review_note: reviewNote.trim(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, order: (data?.order || data) as XpTopUpOrder };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'İnceleme başlatılamadı.' };
  }
}

export async function approveXpTopUpOrderManual(params: {
  orderId: string;
  bankConfirmed: boolean;
  reviewNote?: string;
}): Promise<{
  ok: boolean;
  order?: XpTopUpOrder;
  preXp?: number;
  postXp?: number;
  earnedXpTotal?: number;
  weeklyXp?: number;
  error?: string;
}> {
  const { orderId, bankConfirmed, reviewNote = '' } = params;
  if (!bankConfirmed) {
    return {
      ok: false,
      error: 'Ödemenin banka hesabınıza geçtiğini doğrulama kutusunu işaretlemelisiniz.',
    };
  }
  try {
    const { data, error } = await supabase.rpc('approve_xp_topup_order_atomic', {
      p_order_id: orderId,
      p_bank_confirmed: true,
      p_review_note: reviewNote.trim(),
    });
    if (error) {
      return { ok: false, error: error.message || 'XP yükleme onayı başarısız.' };
    }
    return {
      ok: true,
      order: data?.order as XpTopUpOrder,
      preXp: typeof data?.pre_xp === 'number' ? data.pre_xp : undefined,
      postXp: typeof data?.post_xp === 'number' ? data.post_xp : undefined,
      earnedXpTotal: typeof data?.earned_xp_total === 'number' ? data.earned_xp_total : undefined,
      weeklyXp: typeof data?.weekly_xp === 'number' ? data.weekly_xp : undefined,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Onay işlemi sırasında hata oluştu.',
    };
  }
}

export async function rejectXpTopUpOrder(params: {
  orderId: string;
  reason: string;
}): Promise<{ ok: boolean; order?: XpTopUpOrder; error?: string }> {
  const trimmed = params.reason.trim();
  if (trimmed.length < 3) {
    return { ok: false, error: 'Reddetme için en az 3 karakter gerekçe yazılmalıdır.' };
  }
  try {
    const { data, error } = await supabase.rpc('reject_xp_topup_order_atomic', {
      p_order_id: params.orderId,
      p_reason: trimmed,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, order: (data?.order || data) as XpTopUpOrder };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Talep reddedilemedi.' };
  }
}

export async function cancelXpTopUpOrder(
  orderId: string
): Promise<{ ok: boolean; order?: XpTopUpOrder; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('cancel_xp_topup_order_atomic', {
      p_order_id: orderId,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, order: (data?.order || data) as XpTopUpOrder };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Talep iptal edilemedi.' };
  }
}

export async function fetchUserNotificationsFromDb(userId: string): Promise<{
  schemaReady: boolean;
  items: UserNotificationRecord[];
}> {
  if (!isUuid(userId)) return { schemaReady: false, items: [] };
  try {
    const { data, error } = await supabase
      .from('user_notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(40);
    if (error) {
      return { schemaReady: !isMissingSchemaError(error), items: [] };
    }
    return { schemaReady: true, items: (data as UserNotificationRecord[]) || [] };
  } catch {
    return { schemaReady: false, items: [] };
  }
}

// ============================================================================
// DEMO SANDBOX HELPERS (ONLY FOR DEMO SESSIONS — CLEARLY LABELED SANDBOX)
// ============================================================================

const DEMO_XP_TOPUP_STORAGE_KEY = 'mahfaza_demo_xp_topup_orders_v1';

export function loadDemoXpTopUpOrders(): XpTopUpOrder[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(DEMO_XP_TOPUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as XpTopUpOrder[]) : [];
  } catch {
    return [];
  }
}

export function saveDemoXpTopUpOrders(orders: XpTopUpOrder[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(DEMO_XP_TOPUP_STORAGE_KEY, JSON.stringify(orders.slice(0, 40)));
  } catch {
    // ignore storage quota
  }
}

// ============================================================================
// LEADERBOARD PRIVACY & HERO AVATAR SANITIZER (NO PII LEAKAGE)
// ============================================================================

export interface RawLeaderboardRow {
  student_id?: string | null;
  entry_key?: string;
  id?: string;
  public_hero_name?: string;
  full_name?: string;
  username?: string;
  hero_name?: string;
  hero_avatar?: Partial<CharacterAppearanceConfig> | Record<string, unknown> | null;
  league_badge?: string;
  league?: string;
  character_level?: number;
  earned_xp_total?: number;
  authorized_ranking_score?: number;
  weekly_xp?: number;
  xp?: number;
  season_id?: string;
  exam_type?: ExamType;
  ayt_field?: StudentProfile['ayt_field'];
  privacy_mode?: LeaderboardVisibilityMode;
  leaderboard_visibility?: LeaderboardVisibilityMode;
  visibility?: {
    show_stats?: boolean;
    leaderboard_mode?: LeaderboardVisibilityMode;
  };
  is_self?: boolean;
  avatar_url?: string | null;
}

export function resolveEffectiveLeaderboardVisibility(row: RawLeaderboardRow): LeaderboardVisibilityMode {
  const mode =
    row.privacy_mode ||
    row.leaderboard_visibility ||
    row.visibility?.leaderboard_mode;
  if (
    mode === 'hero_and_name' ||
    mode === 'alias_only' ||
    mode === 'anonymous' ||
    mode === 'hidden'
  ) {
    return mode;
  }
  if (row.visibility?.show_stats === false) {
    return 'hidden';
  }
  return 'hero_and_name';
}

export function sanitizeLeaderboardEntry(params: {
  row: RawLeaderboardRow;
  rank: number;
  currentUserId?: string;
  activeSeasonId?: string;
}): LeaderboardUser | null {
  const { row, rank, currentUserId, activeSeasonId = 'active-season' } = params;
  const rawStudentId = row.student_id || row.id || '';
  const entryKey = String(row.entry_key || rawStudentId || '');
  if (!entryKey) return null;

  const isSelf = Boolean(
    row.is_self || (currentUserId && rawStudentId && String(rawStudentId) === currentUserId)
  );
  const privacyMode = resolveEffectiveLeaderboardVisibility(row);

  // Gizli moddaki kullanıcılar başka öğrencilere ASLA gösterilmez
  if (privacyMode === 'hidden' && !isSelf) {
    return null;
  }

  const tagSource = String(entryKey || rawStudentId).replace(/[^a-zA-Z0-9]/g, '');
  const shortTag = (tagSource.slice(-4) || tagSource.slice(0, 4) || '0000').toUpperCase();

  let publicName = 'Akademi Kahramanı';
  if (privacyMode === 'anonymous') {
    publicName =
      row.public_hero_name && row.public_hero_name.trim()
        ? row.public_hero_name.trim()
        : `Gizli Kahraman #${shortTag}`;
  } else if (privacyMode === 'alias_only') {
    // E-posta ön ekinden türeyen `username` ve gerçek ad ASLA gösterilmez
    publicName =
      (row.public_hero_name || '').trim() ||
      (row.hero_name || '').trim() ||
      `Akademi Kahramanı #${shortTag}`;
  } else if (row.public_hero_name && row.public_hero_name.trim()) {
    publicName = row.public_hero_name.trim();
  } else {
    publicName =
      (row.hero_name || '').trim() ||
      (row.full_name || '').trim() ||
      `Kahraman #${shortTag}`;
  }

  const rawAvatar =
    privacyMode === 'anonymous'
      ? null
      : row.hero_avatar &&
        typeof row.hero_avatar === 'object' &&
        Object.keys(row.hero_avatar).length > 0
      ? normalizeCharacterAppearance(row.hero_avatar as Partial<CharacterAppearanceConfig>)
      : null;

  const score = Number(row.authorized_ranking_score ?? row.weekly_xp ?? 0) || 0;
  const earned = typeof row.earned_xp_total === 'number' ? row.earned_xp_total : undefined;
  const level =
    typeof row.character_level === 'number' && row.character_level >= 1
      ? row.character_level
      : earned !== undefined
      ? computeAcademicLevel(earned).level
      : Math.max(1, Math.floor(Math.sqrt(Math.max(0, score) / 250)) + 1);

  const publicRowId =
    privacyMode === 'anonymous' && !isSelf
      ? row.entry_key || `anon-${shortTag.toLowerCase()}-${rank}`
      : String(rawStudentId || entryKey);

  // ÖNEMLİ GİZLİLİK KURALI: Sıralama satırında ASLA gerçek avatar_url, email, phone, username veya özel not taşınmaz.
  return {
    id: publicRowId,
    name: publicName,
    username: undefined,
    avatar: row.avatar_url || undefined,
    hero_name: privacyMode === 'anonymous' ? undefined : (row.hero_name || publicName),
    hero_avatar: rawAvatar,
    has_hero_avatar: Boolean(rawAvatar),
    character_level: level,
    privacy_mode: privacyMode,
    season_id: row.season_id || activeSeasonId,
    xp: 0,
    weekly_xp: score,
    earned_xp_total: isSelf ? earned : undefined,
    season_score: score,
    league: row.league_badge || row.league || 'Çırak',
    rank,
    exam: row.exam_type || 'YKS',
    ayt_field: row.exam_type === 'YKS' ? row.ayt_field : undefined,
    is_current_user: isSelf,
  };
}
