const MAX_ID_DIM = 2200;
const MAX_SELFIE_DIM = 1400;
const DEFAULT_MAX_ID_BYTES = 1.05 * 1024 * 1024;
const DEFAULT_MAX_SELFIE_BYTES = 650 * 1024;
const MAX_PDF_BYTES = 3.0 * 1024 * 1024;
const MAX_RAW_INPUT_BYTES = 20 * 1024 * 1024;

export const ALLOWED_ID_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

function inferMimeFromName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return '';
}

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const b64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  return Math.floor((b64Len * 3) / 4);
}

/**
 * Reads an ID photo, selfie, or PDF into a data URL while preserving original
 * camera EXIF/sharpness whenever the file is already within budget.
 *
 * Only oversized photos are resized via canvas (starting at 2200px / JPEG 0.92)
 * so Moroccan CNIE Arabic/French micro-text, MRZ lines, and authenticity checks
 * stay intact while keeping total front + back + selfie under Vercel's 4.5 MB limit.
 */
export async function readAndOptimizeIdFile(
  file: File,
  options?: { maxBytes?: number; isSelfie?: boolean }
): Promise<string> {
  const rawMime = (file.type || '').toLowerCase();
  const mime = rawMime || inferMimeFromName(file.name);

  if (mime === 'image/heic' || mime === 'image/heif') {
    throw new Error('heic_unsupported');
  }
  if (!ALLOWED_ID_MIME_TYPES.has(mime)) {
    throw new Error('unsupported_type');
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    throw new Error('file_too_large');
  }

  if (mime === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error('pdf_too_large');
    }
    return readAsDataUrl(file);
  }

  const isSelfie = Boolean(options?.isSelfie);
  const maxBytes = options?.maxBytes ?? (isSelfie ? DEFAULT_MAX_SELFIE_BYTES : DEFAULT_MAX_ID_BYTES);

  // CRITICAL: Keep original camera bytes untouched when already within budget!
  // Re-encoding through HTML canvas strips EXIF and degrades micro-text / authenticity checks.
  const rawDataUrl = await readAsDataUrl(file);
  if (file.size <= maxBytes && (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/webp' || mime === 'image/png')) {
    return rawDataUrl;
  }

  const startMaxDim = isSelfie ? MAX_SELFIE_DIM : MAX_ID_DIM;
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: startMaxDim, quality: 0.92 },
    { maxDim: Math.min(startMaxDim, 1900), quality: 0.88 },
    { maxDim: Math.min(startMaxDim, 1600), quality: 0.84 },
    { maxDim: Math.min(startMaxDim, 1400), quality: 0.78 },
    { maxDim: Math.min(startMaxDim, 1200), quality: 0.72 },
  ];

  try {
    const { draw, width: origW, height: origH, cleanup } = await decodeOrientedImage(file, rawDataUrl);
    try {
      const largest = Math.max(origW, origH);
      let lastUrl = rawDataUrl;
      for (const attempt of attempts) {
        const scale = largest > attempt.maxDim ? attempt.maxDim / largest : 1;
        const width = Math.max(1, Math.round(origW * scale));
        const height = Math.max(1, Math.round(origH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return rawDataUrl;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        draw(ctx, width, height);
        const encoded = canvas.toDataURL('image/jpeg', attempt.quality);
        lastUrl = encoded;
        if (estimateDataUrlBytes(encoded) <= maxBytes) {
          return encoded;
        }
      }
      return lastUrl;
    } finally {
      cleanup();
    }
  } catch {
    return rawDataUrl;
  }
}

async function decodeOrientedImage(
  file: File,
  rawDataUrl: string
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        width: bmp.width,
        height: bmp.height,
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
        cleanup: () => bmp.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }
  const img = await loadImage(rawDataUrl);
  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => {
      // nothing to release
    },
  };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('read_failed'));
    };
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = src;
  });
}
