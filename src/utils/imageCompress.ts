const MAX_ID_DIM = 1700;
const MAX_SELFIE_DIM = 1280;
const DEFAULT_MAX_ID_BYTES = 560 * 1024;
const DEFAULT_MAX_SELFIE_BYTES = 420 * 1024;
const MAX_HARD_FALLBACK_BYTES = 1.2 * 1024 * 1024;
const MAX_PDF_BYTES = 2.4 * 1024 * 1024;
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

export function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const b64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  return Math.floor((b64Len * 3) / 4);
}

/**
 * Reads an ID photo, selfie, or PDF into an upload-ready data URL while keeping
 * sharp micro-text for Moroccan CNIE / Passport OCR and staying well below
 * Vercel's 4.5 MB request limit (even on mobile 4G networks).
 *
 * Original JPEG bytes/EXIF are preserved whenever already compact (<= maxBytes);
 * oversized photos are cleanly resized around 1700px (above ID Analyzer's 1500px
 * internal canvas) or 1280px for selfies to preserve facial texture & liveness.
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

  // Keep original JPEG bytes & EXIF untouched when already compact AND upright.
  // For selfies with non-1 EXIF orientation (2..8), bake pixels upright so ID Analyzer aligns the face correctly.
  const rawDataUrl = await readAsDataUrl(file);
  const isJpeg = mime === 'image/jpeg' || mime === 'image/jpg';
  const exifOrientation = isSelfie && isJpeg ? await readJpegExifOrientation(file) : 1;
  if (file.size <= maxBytes && isJpeg && exifOrientation === 1) {
    return rawDataUrl;
  }

  // Non-JPEG (PNG/WEBP) that are already tiny can pass straight through too.
  if (file.size <= Math.min(maxBytes, 380 * 1024) && (mime === 'image/webp' || mime === 'image/png')) {
    return rawDataUrl;
  }

  const startMaxDim = isSelfie ? MAX_SELFIE_DIM : MAX_ID_DIM;
  const attempts: Array<{ maxDim: number; quality: number }> = isSelfie
    ? [
        { maxDim: startMaxDim, quality: 0.92 },
        { maxDim: 1120, quality: 0.88 },
        { maxDim: 960, quality: 0.82 },
        { maxDim: 820, quality: 0.78 },
      ]
    : [
        { maxDim: startMaxDim, quality: 0.88 },
        { maxDim: 1550, quality: 0.84 },
        { maxDim: 1400, quality: 0.78 },
        { maxDim: 1200, quality: 0.72 },
      ];

  try {
    const { draw, width: origW, height: origH, cleanup } = await decodeOrientedImage(file, rawDataUrl);
    try {
      const largest = Math.max(origW, origH);
      let lastUrl = '';
      for (const attempt of attempts) {
        const scale = largest > attempt.maxDim ? attempt.maxDim / largest : 1;
        const width = Math.max(1, Math.round(origW * scale));
        const height = Math.max(1, Math.round(origH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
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
      if (lastUrl && estimateDataUrlBytes(lastUrl) <= MAX_HARD_FALLBACK_BYTES) {
        return lastUrl;
      }
    } finally {
      cleanup();
    }
  } catch {
    // Fall through to hard size check below so we never send a >4.5MB raw body
  }

  if (file.size <= MAX_HARD_FALLBACK_BYTES) {
    return rawDataUrl;
  }
  throw new Error('file_too_large');
}

/**
 * Reads JPEG EXIF Orientation tag (0x0112) from the first 64 KB without external dependencies.
 * Returns 1 if upright/unknown, or 2..8 if rotated/flipped by a phone camera.
 */
async function readJpegExifOrientation(file: File): Promise<number> {
  try {
    const buf = await file.slice(0, 65536).arrayBuffer();
    const view = new DataView(buf);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return 1;
    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        if (offset + 10 > view.byteLength) return 1;
        // "Exif\0\0"
        if (view.getUint32(offset + 2, false) !== 0x45786966) return 1;
        const tiffStart = offset + 8;
        const little = view.getUint16(tiffStart, false) === 0x4949;
        const firstIfd = view.getUint32(tiffStart + 4, little);
        const dirStart = tiffStart + firstIfd;
        if (dirStart + 2 > view.byteLength) return 1;
        const entries = view.getUint16(dirStart, little);
        for (let i = 0; i < entries; i++) {
          const entryOffset = dirStart + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;
          if (view.getUint16(entryOffset, little) === 0x0112) {
            const val = view.getUint16(entryOffset + 8, little);
            return val >= 1 && val <= 8 ? val : 1;
          }
        }
        return 1;
      }
      if ((marker & 0xff00) !== 0xff00) break;
      const segLen = view.getUint16(offset, false);
      if (segLen < 2) break;
      offset += segLen;
    }
    return 1;
  } catch {
    return 1;
  }
}

export async function rotateDataUrl90(dataUrl: string): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2);
  return canvas.toDataURL('image/jpeg', 0.90);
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
