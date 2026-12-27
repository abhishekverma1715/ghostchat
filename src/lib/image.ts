import type { ImageAttachment } from '../types/chat';

const ALLOWED_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_OUTPUT_DATA_URL_RE = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;

// Target well inside public MQTT-over-WSS relay frame limits for fast delivery
const TARGET_MAX_BYTES = 120_000;
const ABSOLUTE_MAX_DATA_URL_CHARS = 240_000;
const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw input cap

const COMPRESSION_STEPS = [
  { maxDim: 1280, quality: 0.8 },
  { maxDim: 1080, quality: 0.72 },
  { maxDim: 900, quality: 0.64 },
  { maxDim: 760, quality: 0.56 },
  { maxDim: 640, quality: 0.48 },
] as const;

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return 0;
  const b64Len = dataUrl.length - comma - 1;
  return Math.floor((b64Len * 3) / 4);
}

async function loadImageElement(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function getPreferredMimeType(canvas: HTMLCanvasElement): 'image/webp' | 'image/jpeg' {
  try {
    const probe = canvas.toDataURL('image/webp', 0.5);
    if (probe.startsWith('data:image/webp')) {
      return 'image/webp';
    }
  } catch {
    // Fallback to JPEG
  }
  return 'image/jpeg';
}

/**
 * Compresses and re-encodes an image locally via HTML5 Canvas.
 * Re-encoding automatically strips all EXIF, GPS location, and camera metadata
 * before the image is AES-256-GCM encrypted and sent over the relay.
 */
export async function processImageForSend(file: File): Promise<ImageAttachment> {
  if (!ALLOWED_INPUT_TYPES.has(file.type)) {
    throw new Error('Only JPG, PNG, WebP, and GIF images are supported.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Image is too large (max 15 MB before compression).');
  }

  const loaded = await loadImageElement(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not prepare image for sending.');
    }

    const mimeType = getPreferredMimeType(canvas);
    let lastResult: ImageAttachment | null = null;

    for (const step of COMPRESSION_STEPS) {
      const scale = Math.min(1, step.maxDim / Math.max(loaded.width, loaded.height));
      const width = Math.max(1, Math.round(loaded.width * scale));
      const height = Math.max(1, Math.round(loaded.height * scale));

      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      if (mimeType === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(loaded.source, 0, 0, width, height);

      const dataUrl = canvas.toDataURL(mimeType, step.quality);
      const sizeBytes = estimateDataUrlBytes(dataUrl);
      lastResult = { dataUrl, width, height, mimeType, sizeBytes };

      if (sizeBytes <= TARGET_MAX_BYTES && dataUrl.length <= ABSOLUTE_MAX_DATA_URL_CHARS) {
        return lastResult;
      }
    }

    if (lastResult && lastResult.dataUrl.length <= ABSOLUTE_MAX_DATA_URL_CHARS) {
      return lastResult;
    }

    throw new Error('Image could not be compressed small enough to send securely.');
  } finally {
    loaded.cleanup();
  }
}

/**
 * Validates incoming decrypted image payloads strictly to block SVG/script XSS
 * and oversized data URLs.
 */
export function isValidImageAttachment(input: unknown): input is ImageAttachment {
  if (!input || typeof input !== 'object') return false;
  const img = input as Partial<ImageAttachment>;
  if (typeof img.dataUrl !== 'string') return false;
  if (img.dataUrl.length === 0 || img.dataUrl.length > ABSOLUTE_MAX_DATA_URL_CHARS) {
    return false;
  }
  if (!ALLOWED_OUTPUT_DATA_URL_RE.test(img.dataUrl)) {
    return false;
  }
  if (
    typeof img.width !== 'number' ||
    typeof img.height !== 'number' ||
    !Number.isFinite(img.width) ||
    !Number.isFinite(img.height) ||
    img.width <= 0 ||
    img.height <= 0 ||
    img.width > 4096 ||
    img.height > 4096
  ) {
    return false;
  }
  if (
    img.mimeType !== 'image/webp' &&
    img.mimeType !== 'image/jpeg' &&
    img.mimeType !== 'image/png'
  ) {
    return false;
  }
  if (typeof img.sizeBytes !== 'number' || !Number.isFinite(img.sizeBytes) || img.sizeBytes <= 0) {
    return false;
  }
  return true;
}
