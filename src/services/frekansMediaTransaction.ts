import { getVerifiedActiveSession } from '../lib/supabase';
import { compressImageForUpload, getExtensionForMime, replaceExtensionForMime } from './imageCompression';
import { uploadImageToSupabaseBucket } from './supabaseCapabilities';
import { cleanupUploadedStorageUrls, isNonPersistentMediaUrl } from './supabasePersistence';

export type MediaTransactionStage = 'validation' | 'storage' | 'database' | 'auth';

export interface MediaTransactionResult<T = void> {
  ok: boolean;
  stage?: MediaTransactionStage;
  error?: string;
  data?: T;
}

export const MAX_FREKANS_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_FREKANS_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_FREKANS_VIDEO_TYPES = ['video/mp4'] as const;

export const ALLOWED_FREKANS_MEDIA_TYPES = [
  ...ALLOWED_FREKANS_IMAGE_TYPES,
  ...ALLOWED_FREKANS_VIDEO_TYPES,
] as const;

export type FrekansMediaScope = 'image_only' | 'video_mp4_only' | 'image_or_mp4';

export function validateFrekansMediaFile(
  file: Pick<File, 'name' | 'type' | 'size'> | null | undefined,
  scope: FrekansMediaScope = 'image_or_mp4',
  maxBytes = MAX_FREKANS_MEDIA_BYTES
): {
  ok: boolean;
  kind?: 'image' | 'video';
  stage?: 'validation';
  error?: string;
} {
  if (!file) {
    return { ok: false, stage: 'validation', error: 'Lütfen geçerli bir dosya seçin.' };
  }

  const mime = (file.type || '').toLowerCase();
  const isImage = (ALLOWED_FREKANS_IMAGE_TYPES as readonly string[]).includes(mime);
  const isVideo = (ALLOWED_FREKANS_VIDEO_TYPES as readonly string[]).includes(mime);

  if (scope === 'image_only' && !isImage) {
    return {
      ok: false,
      stage: 'validation',
      error: 'Yalnızca JPEG, PNG veya WebP görsel formatları desteklenir.',
    };
  }
  if (scope === 'video_mp4_only' && !isVideo) {
    return {
      ok: false,
      stage: 'validation',
      error: 'Reels için yalnızca MP4 video formatı desteklenir.',
    };
  }
  if (scope === 'image_or_mp4' && !isImage && !isVideo) {
    return {
      ok: false,
      stage: 'validation',
      error: 'Yalnızca JPEG, PNG, WebP görselleri veya MP4 video yükleyebilirsiniz.',
    };
  }

  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      stage: 'validation',
      error: `Dosya boyutu izin verilen en fazla ${mb} MB sınırını aşıyor.`,
    };
  }

  return { ok: true, kind: isVideo ? 'video' : 'image' };
}

export async function uploadValidatedFrekansFile(params: {
  file: File;
  userId: string;
  folder: 'stories' | 'reels' | 'reel-covers' | 'posts';
  scope: FrekansMediaScope;
  maxBytes?: number;
  isLiveMode: boolean;
}): Promise<{
  ok: boolean;
  url?: string;
  mediaType?: 'image' | 'video';
  uploadedStorageUrl?: string;
  stage?: MediaTransactionStage;
  error?: string;
}> {
  const { file, userId, folder, scope, maxBytes = MAX_FREKANS_MEDIA_BYTES, isLiveMode } = params;
  const check = validateFrekansMediaFile(file, scope, maxBytes);
  if (!check.ok || !check.kind) {
    return { ok: false, stage: 'validation', error: check.error };
  }

  const isImage = check.kind === 'image';
  const preparedFile = isImage ? await compressImageForUpload(file) : file;

  if (!isLiveMode) {
    return {
      ok: true,
      url: URL.createObjectURL(preparedFile),
      mediaType: check.kind,
    };
  }

  let targetFolderUserId = userId;
  const verified = await getVerifiedActiveSession();
  if (verified.ok && verified.userId) {
    targetFolderUserId = verified.userId;
  } else if (!targetFolderUserId) {
    return {
      ok: false,
      stage: 'auth',
      error: 'Dosya yüklemek için aktif ve geçerli bir kullanıcı oturumu bulunamadı. Lütfen tekrar giriş yapın.',
    };
  }

  const safeName = isImage
    ? replaceExtensionForMime(preparedFile.name || `media.${getExtensionForMime(preparedFile.type)}`, preparedFile.type).replace(
        /[^a-zA-Z0-9._-]/g,
        ''
      )
    : (file.name || 'video.mp4').replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '');

  const objectPath = `${targetFolderUserId}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${safeName}`;
  const res = await uploadImageToSupabaseBucket('frekans-media', objectPath, preparedFile);

  if (!res.ok || !res.publicUrl || isNonPersistentMediaUrl(res.publicUrl)) {
    return {
      ok: false,
      stage: res.stage || 'storage',
      error:
        res.error ||
        'Dosya kalıcı depolama alanına yüklenemedi. Lütfen tekrar deneyin.',
    };
  }

  return {
    ok: true,
    url: res.publicUrl,
    mediaType: check.kind,
    uploadedStorageUrl: res.publicUrl,
  };
}

export function formatCategorizedMediaError(
  stage: MediaTransactionStage | undefined,
  error?: string
): string {
  const base = error || 'İşlem tamamlanamadı. Lütfen tekrar deneyin.';
  if (stage === 'validation') return base;
  if (stage === 'auth') return `Oturum / Yetki Hatası: ${base}`;
  if (stage === 'storage') return `Depolama Yükleme Hatası: ${base}`;
  if (stage === 'database') return `Veritabanı Kayıt Hatası: ${base}`;
  return base;
}

export async function runMediaPersistTransaction<T>(params: {
  isLiveMode: boolean;
  newlyUploadedUrls: Array<string | undefined | null>;
  mediaUrlsToVerify?: Array<string | undefined | null>;
  sourceLabel: string;
  persist: () => Promise<MediaTransactionResult<T>>;
}): Promise<MediaTransactionResult<T>> {
  const { isLiveMode, newlyUploadedUrls, mediaUrlsToVerify = [], sourceLabel, persist } = params;

  if (isLiveMode) {
    for (const url of mediaUrlsToVerify) {
      if (url && isNonPersistentMediaUrl(url)) {
        const cleanupRes = await cleanupUploadedStorageUrls(newlyUploadedUrls, sourceLabel);
        const cleanupNotice = !cleanupRes.ok
          ? ' Ayrıca yüklenen medya dosyası otomatik silinemedi ve temizleme kuyruğuna eklendi.'
          : '';
        return {
          ok: false,
          stage: 'storage',
          error: `Geçici tarayıcı medya adresi kalıcı olarak kaydedilemez. Lütfen dosyayı tekrar seçin.${cleanupNotice}`,
        };
      }
    }
  }

  const res = await persist();
  if (!res.ok && isLiveMode && newlyUploadedUrls.length > 0) {
    const cleanupRes = await cleanupUploadedStorageUrls(newlyUploadedUrls, sourceLabel);
    if (!cleanupRes.ok) {
      const cleanupMsg =
        cleanupRes.errors[0] ||
        'Yüklenen medya dosyası depolamadan otomatik temizlenemedi ve bekleyen temizleme kuyruğuna eklendi.';
      console.error('[Mahfaza/media.rollback_cleanup_failed]', {
        sourceLabel,
        errors: cleanupRes.errors,
      });
      return {
        ...res,
        error: `${res.error || 'Veritabanı kaydı tamamlanamadı.'} (Ek Bilgi: ${cleanupMsg})`,
      };
    }
  }
  return res;
}
