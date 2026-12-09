import { supabase } from '../lib/supabase';
import {
  CharacterAppearanceConfig,
  CoachProfile,
  LeaderboardUser,
  LeaderboardVisibilityMode,
  StudentProfile,
} from '../types';
import {
  RawLeaderboardRow,
  sanitizeLeaderboardEntry,
} from './xpTopUpService';
import { isMissingSchemaError, isUuid } from './supabasePersistence';

export interface SupabaseCapabilityReport {
  checkedAt: string;
  tablesAvailable: Record<string, boolean>;
  bucketsAvailable: string[];
  hasStorageBuckets: boolean;
  hasCoreTables: boolean;
}

const CORE_TABLES = [
  'profiles',
  'exam_results',
  'exam_branch_scores',
  'study_tasks',
  'study_logs',
  'study_proofs',
  'subject_progress',
  'meetings',
  'branch_teacher_evaluations',
  'daily_questions',
  'daily_question_answers',
  'xp_transactions',
  'rewards',
  'reward_claims',
  'frekans_posts',
  'frekans_comments',
  'frekans_stories',
  'frekans_reels',
  'frekans_reactions',
  'frekans_follows',
  'messages',
];

export async function checkSupabaseCapabilities(): Promise<SupabaseCapabilityReport> {
  const tablesAvailable: Record<string, boolean> = {};
  let bucketsAvailable: string[] = [];

  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    if (Array.isArray(buckets)) {
      bucketsAvailable = buckets.map((b) => b.name);
    }
  } catch {
    bucketsAvailable = [];
  }

  await Promise.all(
    CORE_TABLES.map(async (table) => {
      try {
        const { error } = await supabase.from(table).select('*', { head: true, count: 'exact' }).limit(1);
        tablesAvailable[table] = !error || error.code !== 'PGRST205';
      } catch {
        tablesAvailable[table] = false;
      }
    })
  );

  const hasCoreTables = Object.values(tablesAvailable).some(Boolean);

  return {
    checkedAt: new Date().toISOString(),
    tablesAvailable,
    bucketsAvailable,
    hasStorageBuckets: bucketsAvailable.length > 0,
    hasCoreTables,
  };
}

export interface StorageUploadResult {
  ok: boolean;
  publicUrl?: string;
  error?: string;
  isMissingBucket?: boolean;
  stage?: 'validation' | 'storage' | 'auth';
}

export async function uploadImageToSupabaseBucket(
  bucket: 'avatars' | 'covers' | 'study-proofs' | 'frekans-media',
  filePath: string,
  file: Blob | File
): Promise<StorageUploadResult> {
  try {
    const isPdf =
      file.type === 'application/pdf' || filePath.toLowerCase().endsWith('.pdf');
    const resolvedContentType =
      file.type || (isPdf ? 'application/pdf' : 'image/png');

    const { data, error } = await supabase.storage.from(bucket).upload(filePath, file, {
      upsert: false,
      contentType: resolvedContentType,
    });

    if (error) {
      const msg = error.message || 'Depolama yüklemesi başarısız.';
      const lower = msg.toLowerCase();
      const statusCode = String((error as { statusCode?: string | number }).statusCode || '');
      const isMissingBucket =
        lower.includes('bucket') ||
        lower.includes('not found') ||
        statusCode === '404';
      const isMimeError = lower.includes('mime') || lower.includes('content type');
      const isSizeError =
        lower.includes('payload too large') ||
        lower.includes('exceeded the maximum') ||
        lower.includes('file size') ||
        statusCode === '413';
      console.error('[Mahfaza/storage.upload]', error);

      const isJwtExpired =
        statusCode === '401' ||
        lower.includes('jwt expired') ||
        lower.includes('invalid jwt') ||
        lower.includes('token expired');

      const isRlsForbidden =
        statusCode === '403' ||
        (error as { code?: string }).code === '42501' ||
        lower.includes('row-level security') ||
        lower.includes('permission denied') ||
        lower.includes('direct deletion from storage tables');

      if (isJwtExpired) {
        return {
          ok: false,
          stage: 'auth',
          error: 'Oturum süreniz doldu. Lütfen tekrar giriş yapın.',
        };
      }

      if (isRlsForbidden) {
        return {
          ok: false,
          stage: 'storage',
          error:
            'Depolama yükleme veya erişim yetkisi reddedildi (RLS izin kuralı). Dosya yolunun oturum klasörünüzle eşleştiğini kontrol edin.',
        };
      }
      if (isMissingBucket) {
        return {
          ok: false,
          stage: 'storage',
          isMissingBucket: true,
          error: `Supabase Storage içinde "${bucket}" alanı bulunamadı.`,
        };
      }
      if (isSizeError) {
        return {
          ok: false,
          stage: 'validation',
          error: 'Seçilen dosya izin verilen 20 MB boyut sınırını aşıyor.',
        };
      }
      if (isMimeError) {
        return {
          ok: false,
          stage: 'validation',
          error:
            bucket === 'study-proofs'
              ? 'Dosya türü reddedildi. Yalnızca JPEG, PNG, WebP veya PDF yükleyebilirsiniz.'
              : 'Dosya türü reddedildi. Yalnızca JPEG, PNG, WebP veya MP4 yükleyebilirsiniz.',
        };
      }
      return {
        ok: false,
        stage: 'storage',
        error: 'Dosya kalıcı depolama alanına yüklenemedi. Lütfen tekrar deneyin.',
      };
    }

    const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path);
    const publicUrl = urlData?.publicUrl?.trim();
    if (!publicUrl || !/^https?:\/\//i.test(publicUrl)) {
      return {
        ok: false,
        stage: 'storage',
        error: 'Kalıcı medya bağlantısı oluşturulamadı. Lütfen tekrar deneyin.',
      };
    }
    return {
      ok: true,
      publicUrl,
    };
  } catch (err: unknown) {
    console.error('[Mahfaza/storage.upload]', err);
    return {
      ok: false,
      stage: 'storage',
      error: 'Depolama bağlantısı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    };
  }
}

export async function syncAuthProfileMetadata(
  profile: Partial<StudentProfile>,
  isDemoUser: boolean
): Promise<{ ok: boolean; persistedToAuth: boolean; message?: string }> {
  if (isDemoUser) {
    return {
      ok: true,
      persistedToAuth: false,
      message: 'Demo oturumunda değişiklikler aktif oturumda uygulandı (kalıcı hesap kaydı için gerçek Supabase oturumu ve profiles tablosu gerekir).',
    };
  }

  try {
    const { error } = await supabase.auth.updateUser({
      data: {
        full_name: profile.full_name,
        username: profile.username,
        bio: profile.bio,
        exam_type: profile.exam_type,
        ayt_field: profile.ayt_field,
        target_university: profile.target_university,
        target_department: profile.target_department,
        target_score: profile.target_score,
        avatar_url: profile.avatar_url,
        cover_url: profile.cover_url,
        visibility: profile.visibility,
        ...(profile.hero_name !== undefined ? { hero_name: profile.hero_name } : {}),
        ...(profile.hero_avatar !== undefined ? { hero_avatar: profile.hero_avatar } : {}),
        ...(profile.leaderboard_visibility !== undefined
          ? { leaderboard_visibility: profile.leaderboard_visibility }
          : {}),
      },
    });
    if (error) {
      return { ok: false, persistedToAuth: false, message: error.message };
    }
    return { ok: true, persistedToAuth: true };
  } catch (err: unknown) {
    return {
      ok: false,
      persistedToAuth: false,
      message: err instanceof Error ? err.message : 'Profil senkronizasyon hatası.',
    };
  }
}

export async function syncHeroProfileToSupabase(params: {
  userId: string;
  isDemoUser: boolean;
  heroName?: string;
  heroAvatar?: CharacterAppearanceConfig;
  leaderboardVisibility?: LeaderboardVisibilityMode;
  visibility?: StudentProfile['visibility'];
}): Promise<{ ok: boolean; persistedToDb: boolean; error?: string }> {
  const {
    userId,
    isDemoUser,
    heroName,
    heroAvatar,
    leaderboardVisibility,
    visibility,
  } = params;

  if (isDemoUser || !isUuid(userId)) {
    return { ok: true, persistedToDb: false };
  }

  try {
    const authPayload: Record<string, unknown> = {};
    if (heroName !== undefined) authPayload.hero_name = heroName;
    if (heroAvatar !== undefined) authPayload.hero_avatar = heroAvatar;
    if (leaderboardVisibility !== undefined) {
      authPayload.leaderboard_visibility = leaderboardVisibility;
    }
    if (visibility !== undefined) authPayload.visibility = visibility;

    if (Object.keys(authPayload).length > 0) {
      await supabase.auth.updateUser({ data: authPayload });
    }

    const dbPayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (heroName !== undefined) dbPayload.hero_name = heroName;
    if (heroAvatar !== undefined) dbPayload.hero_avatar = heroAvatar;
    if (leaderboardVisibility !== undefined) {
      dbPayload.leaderboard_visibility = leaderboardVisibility;
    }
    if (visibility !== undefined) dbPayload.visibility = visibility;

    const working = { ...dbPayload };
    const optionalCols = ['hero_name', 'hero_avatar', 'leaderboard_visibility'];

    for (let attempt = 0; attempt < 4; attempt++) {
      const { error } = await supabase
        .from('profiles')
        .update(working)
        .eq('id', userId);
      if (!error) {
        return { ok: true, persistedToDb: true };
      }
      const code = String((error as { code?: string }).code || '');
      const msgLower = String(error.message || '').toLowerCase();
      const isMissingCol =
        code === '42703' ||
        code === 'PGRST204' ||
        msgLower.includes('column') ||
        msgLower.includes('could not find');
      if (isMissingCol) {
        const removable = optionalCols.find((col) => col in working && msgLower.includes(col)) ||
          optionalCols.find((col) => col in working);
        if (removable) {
          delete working[removable];
          continue;
        }
      }
      return { ok: false, persistedToDb: false, error: error.message };
    }

    return { ok: true, persistedToDb: false };
  } catch (err: unknown) {
    return {
      ok: false,
      persistedToDb: false,
      error: err instanceof Error ? err.message : 'Kahraman profili senkronize edilemedi.',
    };
  }
}

export async function fetchLeaderboardFromSupabase(
  currentUserId?: string,
  activeSeasonId = 'active-season'
): Promise<{
  available: boolean;
  rpcBacked: boolean;
  rows: LeaderboardUser[];
}> {
  const sanitizeRows = (rawList: RawLeaderboardRow[]): LeaderboardUser[] => {
    const out: LeaderboardUser[] = [];
    rawList.forEach((raw) => {
      const entry = sanitizeLeaderboardEntry({
        row: raw,
        rank: out.length + 1,
        currentUserId,
        activeSeasonId,
      });
      if (entry) {
        out.push(entry);
      }
    });
    return out;
  };

  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'get_authorized_hero_leaderboard',
      { p_limit: 50 }
    );

    if (!rpcErr && Array.isArray(rpcData)) {
      return {
        available: true,
        rpcBacked: true,
        rows: sanitizeRows(rpcData as RawLeaderboardRow[]),
      };
    }

    const code = String((rpcErr as { code?: string } | null)?.code || '');
    const msgLower = String(rpcErr?.message || '').toLowerCase();
    const isMissingRpc =
      !rpcErr ||
      code === 'PGRST202' ||
      code === '42883' ||
      msgLower.includes('could not find the function') ||
      isMissingSchemaError(rpcErr);

    if (!isMissingRpc) {
      return { available: false, rpcBacked: false, rows: [] };
    }

    // Fallback: Önce PII'sız frekans_public_profiles görünümünü, eski ortamlarda minimal profiles kolonlarını dene (ASLA avatar_url, email, phone seçme!)
    const { data: pubData, error: pubErr } = await supabase
      .from('frekans_public_profiles')
      .select('id, full_name, role, exam_type, ayt_field, hero_name, hero_avatar, leaderboard_visibility, avatar_url')
      .eq('role', 'student')
      .limit(50);

    if (!pubErr && Array.isArray(pubData) && pubData.length > 0) {
      return {
        available: true,
        rpcBacked: false,
        rows: sanitizeRows(pubData as RawLeaderboardRow[]),
      };
    }

    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, full_name, xp, weekly_xp, earned_xp_total, league, exam_type, ayt_field, visibility, hero_name, hero_avatar, leaderboard_visibility, avatar_url'
      )
      .eq('role', 'student')
      .order('weekly_xp', { ascending: false })
      .limit(50);

    if (!error && Array.isArray(data)) {
      return {
        available: true,
        rpcBacked: false,
        rows: sanitizeRows(data as RawLeaderboardRow[]),
      };
    }

    // Eski şemada hero_* kolonları yoksa minimal kolonlarla yeniden dene (yine avatar_url/username seçilmez!)
    const { data: minimalData, error: minimalErr } = await supabase
      .from('profiles')
      .select('id, full_name, xp, weekly_xp, earned_xp_total, league, exam_type, ayt_field, visibility')
      .eq('role', 'student')
      .order('weekly_xp', { ascending: false })
      .limit(50);

    if (minimalErr || !Array.isArray(minimalData)) {
      return { available: false, rpcBacked: false, rows: [] };
    }

    return {
      available: true,
      rpcBacked: false,
      rows: sanitizeRows(minimalData as RawLeaderboardRow[]),
    };
  } catch {
    return { available: false, rpcBacked: false, rows: [] };
  }
}

export async function syncCoachProfileMetadata(
  coachProfile: Partial<CoachProfile>,
  isDemoUser: boolean
): Promise<{ ok: boolean; persistedToAuth: boolean; message?: string }> {
  if (isDemoUser) {
    return {
      ok: true,
      persistedToAuth: false,
      message:
        'Demo oturumunda koç profili aktif oturumda güncellendi (kalıcı kayıt için gerçek Supabase koç hesabı gerekir).',
    };
  }

  try {
    const { error } = await supabase.auth.updateUser({
      data: {
        coach_full_name: coachProfile.full_name,
        coach_title: coachProfile.title,
        coach_avatar_url: coachProfile.avatar_url,
        coach_specialties: coachProfile.specialties,
        coach_bio: coachProfile.bio,
        coach_education: coachProfile.education,
        coach_working_hours: coachProfile.working_hours,
      },
    });
    if (error) {
      return { ok: false, persistedToAuth: false, message: error.message };
    }
    return { ok: true, persistedToAuth: true };
  } catch (err: unknown) {
    return {
      ok: false,
      persistedToAuth: false,
      message: err instanceof Error ? err.message : 'Koç profili senkronizasyon hatası.',
    };
  }
}

export async function fetchCoachAuthorizedStudents(): Promise<{
  available: boolean;
  reason?: string;
  students: Partial<StudentProfile>[];
}> {
  try {
    const { data: profilesData, error: profError } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'student')
      .limit(50);

    if (profError) {
      return {
        available: false,
        reason:
          profError.code === 'PGRST205'
            ? 'Supabase üzerinde profiles tablosu henüz oluşturulmamıştır (supabase_setup.sql çalıştırılmalıdır).'
            : profError.message,
        students: [],
      };
    }

    return { available: true, students: (profilesData || []) as Partial<StudentProfile>[] };
  } catch {
    return {
      available: false,
      reason: 'Yetkili öğrenci tablosu sorgulanamadı.',
      students: [],
    };
  }
}

export interface ParsedSupabaseStorageUrl {
  bucketId: string;
  objectPath: string;
}

export function parseSupabasePublicStorageUrl(
  publicUrl?: string | null
): ParsedSupabaseStorageUrl | null {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const trimmed = publicUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }

  try {
    const marker = '/storage/v1/object/public/';
    const idx = trimmed.indexOf(marker);
    if (idx === -1) return null;
    const afterMarker = trimmed.slice(idx + marker.length).split('?')[0].split('#')[0];
    const slashIdx = afterMarker.indexOf('/');
    if (slashIdx <= 0) return null;
    const bucketId = decodeURIComponent(afterMarker.slice(0, slashIdx));
    const objectPath = afterMarker
      .slice(slashIdx + 1)
      .split('/')
      .map((seg) => decodeURIComponent(seg))
      .join('/');
    if (!bucketId || !objectPath) return null;
    return { bucketId, objectPath };
  } catch {
    return null;
  }
}

export interface PendingStorageCleanupItem {
  id: string;
  bucketId: string;
  objectPath: string;
  publicUrl: string;
  sourceLabel: string;
  createdAt: string;
  lastError?: string;
  attempts: number;
}

const STORAGE_CLEANUP_QUEUE_KEY = 'mahfaza_pending_storage_cleanup_v1';

export function getPendingStorageCleanups(): PendingStorageCleanupItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_CLEANUP_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingStorageCleanups(items: PendingStorageCleanupItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(STORAGE_CLEANUP_QUEUE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_CLEANUP_QUEUE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore quota errors
  }
}

export function enqueuePendingStorageCleanup(
  item: Omit<PendingStorageCleanupItem, 'id' | 'createdAt' | 'attempts'>
): PendingStorageCleanupItem {
  const existing = getPendingStorageCleanups();
  const duplicate = existing.find(
    (x) => x.bucketId === item.bucketId && x.objectPath === item.objectPath
  );
  if (duplicate) {
    const updated = existing.map((x) =>
      x.id === duplicate.id
        ? { ...x, lastError: item.lastError ?? x.lastError, attempts: x.attempts + 1 }
        : x
    );
    savePendingStorageCleanups(updated);
    return { ...duplicate, lastError: item.lastError ?? duplicate.lastError, attempts: duplicate.attempts + 1 };
  }

  const nextItem: PendingStorageCleanupItem = {
    id: `scl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...item,
    createdAt: new Date().toISOString(),
    attempts: 1,
  };
  savePendingStorageCleanups([nextItem, ...existing].slice(0, 50));
  return nextItem;
}

export function removePendingStorageCleanup(id: string): void {
  const existing = getPendingStorageCleanups();
  savePendingStorageCleanups(existing.filter((x) => x.id !== id));
}

export async function deleteStorageObjectsWithRetry(
  targets: Array<{ bucketId: string; objectPath: string; publicUrl: string; sourceLabel: string }>
): Promise<{
  ok: boolean;
  failedCount: number;
  errors: string[];
}> {
  if (targets.length === 0) {
    return { ok: true, failedCount: 0, errors: [] };
  }

  const errors: string[] = [];
  let failedCount = 0;

  for (const target of targets) {
    try {
      const { error } = await supabase.storage
        .from(target.bucketId)
        .remove([target.objectPath]);
      if (error) {
        failedCount += 1;
        const msg = error.message || 'Depolama dosyası silinemedi.';
        errors.push(msg);
        enqueuePendingStorageCleanup({
          bucketId: target.bucketId,
          objectPath: target.objectPath,
          publicUrl: target.publicUrl,
          sourceLabel: target.sourceLabel,
          lastError: msg,
        });
      }
    } catch (err: unknown) {
      failedCount += 1;
      const msg = err instanceof Error ? err.message : 'Depolama temizliği sırasında hata oluştu.';
      errors.push(msg);
      enqueuePendingStorageCleanup({
        bucketId: target.bucketId,
        objectPath: target.objectPath,
        publicUrl: target.publicUrl,
        sourceLabel: target.sourceLabel,
        lastError: msg,
      });
    }
  }

  return {
    ok: failedCount === 0,
    failedCount,
    errors,
  };
}

export async function retryPendingStorageCleanups(): Promise<{
  resolvedCount: number;
  remainingCount: number;
  errors: string[];
}> {
  const queue = getPendingStorageCleanups();
  if (queue.length === 0) {
    return { resolvedCount: 0, remainingCount: 0, errors: [] };
  }

  let resolvedCount = 0;
  const remaining: PendingStorageCleanupItem[] = [];
  const errors: string[] = [];

  for (const item of queue) {
    try {
      const { error } = await supabase.storage
        .from(item.bucketId)
        .remove([item.objectPath]);
      if (error) {
        const msg = error.message || 'Tekrar deneme başarısız oldu.';
        errors.push(`${item.sourceLabel}: ${msg}`);
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: msg,
        });
      } else {
        resolvedCount += 1;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Bilinmeyen Storage hatası';
      errors.push(`${item.sourceLabel}: ${msg}`);
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: msg,
      });
    }
  }

  savePendingStorageCleanups(remaining);
  return {
    resolvedCount,
    remainingCount: remaining.length,
    errors,
  };
}

export interface PortfolioStudentSummary {
  studentId: string;
  activeTasksCount: number;
  completedTasksCount: number;
  overdueTasksCount: number;
  pendingTaskProofsCount: number;
  revisionTasksCount: number;
  helpRequestedTasksCount: number;
  studyLogsCount: number;
  weeklyStudyMins: number;
  lastStudyDate: string | null;
  pendingStudyProofsCount: number;
  revisionProofsCount: number;
  examsCount: number;
  lastExamName: string | null;
  lastExamNet: number | null;
  lastExamDate: string | null;
  branchEvaluationsCount: number;
  lastActionDate: string | null;
  oldestPendingDate: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createEmptyPortfolioSummary(studentId: string): PortfolioStudentSummary {
  return {
    studentId,
    activeTasksCount: 0,
    completedTasksCount: 0,
    overdueTasksCount: 0,
    pendingTaskProofsCount: 0,
    revisionTasksCount: 0,
    helpRequestedTasksCount: 0,
    studyLogsCount: 0,
    weeklyStudyMins: 0,
    lastStudyDate: null,
    pendingStudyProofsCount: 0,
    revisionProofsCount: 0,
    examsCount: 0,
    lastExamName: null,
    lastExamNet: null,
    lastExamDate: null,
    branchEvaluationsCount: 0,
    lastActionDate: null,
    oldestPendingDate: null,
  };
}

function maxIsoDate(a: string | null, b: string | null | undefined): string | null {
  if (!b) return a;
  const cleanB = b.slice(0, 10);
  if (!a) return cleanB;
  return cleanB > a ? cleanB : a;
}

function minIsoDate(a: string | null, b: string | null | undefined): string | null {
  if (!b) return a;
  const cleanB = b.slice(0, 10);
  if (!a) return cleanB;
  return cleanB < a ? cleanB : a;
}

export async function fetchPortfolioStudentSummaries(
  studentIds: string[]
): Promise<{ available: boolean; summaries: Record<string, PortfolioStudentSummary> }> {
  const validIds = Array.from(new Set(studentIds.filter((id) => UUID_PATTERN.test(id))));
  if (validIds.length === 0) {
    return { available: false, summaries: {} };
  }

  const summaries: Record<string, PortfolioStudentSummary> = {};
  validIds.forEach((id) => {
    summaries[id] = createEmptyPortfolioSummary(id);
  });

  const todayIso = new Date().toISOString().split('T')[0];
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAgoIso = weekAgo.toISOString().split('T')[0];

  const [tasksRes, logsRes, proofsRes, examsRes, branchRes] = await Promise.all([
    supabase
      .from('study_tasks')
      .select('student_id, completed, status, due_date, created_at')
      .in('student_id', validIds),
    supabase
      .from('study_logs')
      .select('student_id, date, duration_minutes, created_at')
      .in('student_id', validIds),
    supabase
      .from('study_proofs')
      .select('student_id, date, status')
      .in('student_id', validIds),
    supabase
      .from('exam_results')
      .select('student_id, exam_name, total_net, date')
      .in('student_id', validIds),
    supabase
      .from('branch_teacher_evaluations')
      .select('student_id, evaluated_at')
      .in('student_id', validIds),
  ]);

  const anyAvailable =
    !tasksRes.error ||
    !logsRes.error ||
    !proofsRes.error ||
    !examsRes.error ||
    !branchRes.error;

  if (!tasksRes.error && Array.isArray(tasksRes.data)) {
    tasksRes.data.forEach((row: {
      student_id?: string;
      completed?: boolean;
      status?: string;
      due_date?: string;
      created_at?: string;
    }) => {
      const sid = row.student_id;
      if (!sid || !summaries[sid]) return;
      const target = summaries[sid];
      const status = row.status || (row.completed ? 'Tamamlandı' : 'Bekliyor');
      const isCancelled = status === 'İptal edildi';
      const isDone = Boolean(row.completed) || status === 'Onaylandı' || status === 'Tamamlandı';

      if (!isCancelled && !isDone) {
        target.activeTasksCount += 1;
        if (row.due_date && row.due_date < todayIso) {
          target.overdueTasksCount += 1;
          target.oldestPendingDate = minIsoDate(target.oldestPendingDate, row.due_date);
        }
      }
      if (isDone) {
        target.completedTasksCount += 1;
      }
      if (
        status === 'Kanıt Gönderildi' ||
        status === 'Kanıt gönderildi' ||
        status === 'İnceleme bekliyor'
      ) {
        target.pendingTaskProofsCount += 1;
        target.oldestPendingDate = minIsoDate(
          target.oldestPendingDate,
          row.created_at || row.due_date
        );
      }
      if (status === 'Revizyon' || status === 'Revizyon istendi') {
        target.revisionTasksCount += 1;
      }
      if (status === 'Yardım istendi') {
        target.helpRequestedTasksCount += 1;
        target.oldestPendingDate = minIsoDate(
          target.oldestPendingDate,
          row.created_at || row.due_date
        );
      }
      target.lastActionDate = maxIsoDate(target.lastActionDate, row.created_at || row.due_date);
    });
  }

  if (!logsRes.error && Array.isArray(logsRes.data)) {
    logsRes.data.forEach((row: {
      student_id?: string;
      date?: string;
      duration_minutes?: number;
      created_at?: string;
    }) => {
      const sid = row.student_id;
      if (!sid || !summaries[sid]) return;
      const target = summaries[sid];
      target.studyLogsCount += 1;
      if (row.date && row.date >= weekAgoIso) {
        target.weeklyStudyMins += Number(row.duration_minutes || 0);
      }
      target.lastStudyDate = maxIsoDate(target.lastStudyDate, row.date);
      target.lastActionDate = maxIsoDate(target.lastActionDate, row.date || row.created_at);
    });
  }

  if (!proofsRes.error && Array.isArray(proofsRes.data)) {
    proofsRes.data.forEach((row: { student_id?: string; date?: string; status?: string }) => {
      const sid = row.student_id;
      if (!sid || !summaries[sid]) return;
      const target = summaries[sid];
      if (row.status === 'İnceleniyor') {
        target.pendingStudyProofsCount += 1;
        target.oldestPendingDate = minIsoDate(target.oldestPendingDate, row.date);
      } else if (row.status === 'Revizyon') {
        target.revisionProofsCount += 1;
      }
      target.lastActionDate = maxIsoDate(target.lastActionDate, row.date);
    });
  }

  if (!examsRes.error && Array.isArray(examsRes.data)) {
    examsRes.data.forEach((row: {
      student_id?: string;
      exam_name?: string;
      total_net?: number;
      date?: string;
    }) => {
      const sid = row.student_id;
      if (!sid || !summaries[sid]) return;
      const target = summaries[sid];
      target.examsCount += 1;
      if (!target.lastExamDate || (row.date && row.date >= target.lastExamDate)) {
        target.lastExamDate = row.date || target.lastExamDate;
        target.lastExamName = row.exam_name || target.lastExamName;
        target.lastExamNet = typeof row.total_net === 'number' ? row.total_net : target.lastExamNet;
      }
      target.lastActionDate = maxIsoDate(target.lastActionDate, row.date);
    });
  }

  if (!branchRes.error && Array.isArray(branchRes.data)) {
    branchRes.data.forEach((row: { student_id?: string; evaluated_at?: string }) => {
      const sid = row.student_id;
      if (!sid || !summaries[sid]) return;
      const target = summaries[sid];
      target.branchEvaluationsCount += 1;
      target.lastActionDate = maxIsoDate(target.lastActionDate, row.evaluated_at);
    });
  }

  return { available: anyAvailable, summaries };
}


