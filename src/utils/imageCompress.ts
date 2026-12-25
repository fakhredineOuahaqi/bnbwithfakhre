const MAX_IMAGE_DIM = 1600;
const JPEG_QUALITY = 0.82;
const MAX_PDF_BYTES = 3.2 * 1024 * 1024;
const MAX_RAW_INPUT_BYTES = 15 * 1024 * 1024;

export const ALLOWED_ID_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

/**
 * Reads an uploaded ID image or PDF into a compact data URL.
 * Large smartphone photos (PNG/JPG/WEBP) are resized client-side to max 1600px JPEG
 * so uploads stay fast on mobile data and well below Vercel's 4.5 MB request body limit.
 */
export async function readAndOptimizeIdFile(file: File): Promise<string> {
  const mime = file.type.toLowerCase();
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

  const rawDataUrl = await readAsDataUrl(file);
  if (file.size <= 450 * 1024 && (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/webp')) {
    return rawDataUrl;
  }

  try {
    const img = await loadImage(rawDataUrl);
    const largest = Math.max(img.width, img.height);
    const scale = largest > MAX_IMAGE_DIM ? MAX_IMAGE_DIM / largest : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } catch {
    return rawDataUrl;
  }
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
