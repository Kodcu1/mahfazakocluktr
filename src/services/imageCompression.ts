export interface ImageCompressionOptions {
  maxEdge?: number;
  quality?: number;
}

const DEFAULT_MAX_EDGE = 1280;
const DEFAULT_QUALITY = 0.78;

export function getExtensionForMime(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower === 'image/webp') return 'webp';
  if (lower === 'image/png') return 'png';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'jpg';
  if (lower === 'application/pdf') return 'pdf';
  if (lower === 'video/webm') return 'webm';
  if (lower === 'video/mp4') return 'mp4';
  return 'bin';
}

export function replaceExtensionForMime(filename: string, mimeType: string): string {
  const ext = getExtensionForMime(mimeType);
  const safeBase = (filename || 'upload')
    .replace(/\s+/g, '_')
    .replace(/\.[^/.]+$/, '');
  return `${safeBase || 'upload'}.${ext}`;
}

function isBypassableUpload(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();

  if (type === 'application/pdf' || lowerName.endsWith('.pdf')) return true;
  if (type.startsWith('video/')) return true;
  if (type === 'image/svg+xml' || lowerName.endsWith('.svg')) return true;
  if (type === 'image/gif' || lowerName.endsWith('.gif')) return true;
  if (!type.startsWith('image/')) return true;
  return false;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses raster images (PNG/JPEG/WebP) client-side before upload:
 * - Resizes longest edge to maxEdge (default 1280px) keeping aspect ratio
 * - Targets WebP (0.78 quality) with automatic JPEG fallback
 * - Never touches PDF, video, SVG, or GIF files
 * - Safely returns the original File on error or when compression brings no size benefit
 */
export async function compressImageForUpload(
  file: File,
  options: ImageCompressionOptions = {}
): Promise<File> {
  if (!file || isBypassableUpload(file)) {
    return file;
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return file;
  }

  const maxEdge = options.maxEdge ?? DEFAULT_MAX_EDGE;
  const quality = options.quality ?? DEFAULT_QUALITY;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    if (!srcWidth || !srcHeight) {
      return file;
    }

    const longestEdge = Math.max(srcWidth, srcHeight);
    const needsResize = longestEdge > maxEdge;
    const scale = needsResize ? maxEdge / longestEdge : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let outputBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (!outputBlob || outputBlob.type !== 'image/webp') {
      outputBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
    }

    if (!outputBlob || outputBlob.size === 0) {
      return file;
    }

    // If image was already within dimensions and compressed blob isn't smaller, preserve original
    if (!needsResize && outputBlob.size >= file.size) {
      return file;
    }

    const resolvedMime =
      outputBlob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const normalizedName = replaceExtensionForMime(file.name, resolvedMime);

    return new File([outputBlob], normalizedName, {
      type: resolvedMime,
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
