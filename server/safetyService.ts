import sharp from 'sharp';

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024; // 16 MB
const MAX_DIMENSION_PX = 4096;
const MAX_PIXEL_COUNT = 25_000_000;
const MAX_ANIMATION_FRAMES = 300;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif']);

export interface ServerSafetyResult {
  safe: boolean;
  reason?: string;
  format?: string;
  width?: number;
  height?: number;
}

/**
 * Inspects leading magic bytes to ensure the buffer is a supported raster image
 * and not an HTML/script payload, SVG, or disguised executable.
 */
function hasValidImageMagic(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 12) return false;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return true;
  }
  // GIF87a / GIF89a
  const ascii6 = buffer.subarray(0, 6).toString('ascii');
  if (ascii6 === 'GIF87a' || ascii6 === 'GIF89a') return true;
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  // HEIC / HEIF / AVIF ISO BMFF: ....ftyp
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') return true;

  return false;
}

/**
 * Lightweight, fail-closed server-side image safety & format validator.
 * Replaces in-process TensorFlow.js/NSFWJS (which consumed ~250-400MB RAM) with:
 * 1. Magic-byte signature verification (prevents disguised files & polyglots)
 * 2. Strict format, dimension, pixel-count, and GIF frame-count limits via Sharp/heic-decode
 * 3. Optional external moderation API hook (SPOTPOP_MODERATION_API_URL) if configured
 */
export async function checkServerImageSafety(buffer: Buffer): Promise<ServerSafetyResult> {
  try {
    if (!buffer || buffer.length === 0) {
      return { safe: false, reason: 'Image buffer is empty.' };
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return { safe: false, reason: 'Image exceeds 16 MB maximum upload size.' };
    }
    if (!hasValidImageMagic(buffer)) {
      return {
        safe: false,
        reason: 'Unsupported or disguised file format. Please upload a valid JPG, PNG, WebP, GIF, or HEIC image.',
      };
    }

    let format = '';
    let width = 0;
    let height = 0;
    let pages = 1;

    try {
      const meta = await sharp(buffer, { limitInputPixels: MAX_PIXEL_COUNT }).metadata();
      format = meta.format || '';
      width = meta.width || 0;
      height = meta.pageHeight || meta.height || 0;
      pages = meta.pages || 1;
    } catch {
      // Fallback to heic-decode for Apple/mobile HEIC containers exceeding libheif limits
      try {
        const heicModule = await import('heic-decode');
        const decode = (heicModule as any).default || heicModule;
        const decoded = await decode({ buffer });
        format = 'heif';
        width = decoded.width || 0;
        height = decoded.height || 0;
      } catch {
        return {
          safe: false,
          reason: 'Unable to decode image safely. Please upload a standard JPG, PNG, WebP, or GIF image.',
        };
      }
    }

    if (!ALLOWED_FORMATS.has(format)) {
      return {
        safe: false,
        reason: `Unsupported image format (${format || 'unknown'}). Only JPG, PNG, WebP, GIF, and HEIC are allowed.`,
      };
    }

    if (width <= 0 || height <= 0 || width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
      return {
        safe: false,
        reason: `Image dimensions (${width}x${height}) exceed maximum allowed ${MAX_DIMENSION_PX}x${MAX_DIMENSION_PX} pixels.`,
      };
    }

    if (width * height > MAX_PIXEL_COUNT) {
      return {
        safe: false,
        reason: 'Image pixel count exceeds maximum safety limit.',
      };
    }

    if (pages > MAX_ANIMATION_FRAMES) {
      return {
        safe: false,
        reason: `Animated image has too many frames (${pages}). Maximum allowed is ${MAX_ANIMATION_FRAMES}.`,
      };
    }

    // Optional external moderation API integration (fail-closed if configured and unreachable/unsafe)
    const modApiUrl = process.env.SPOTPOP_MODERATION_API_URL?.trim();
    if (modApiUrl) {
      const modApiKey = process.env.SPOTPOP_MODERATION_API_KEY?.trim();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(modApiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(modApiKey ? { Authorization: `Bearer ${modApiKey}` } : {}),
          },
          body: new Uint8Array(buffer),
          signal: controller.signal,
        });
        if (!resp.ok) {
          return { safe: false, reason: 'External image moderation service rejected or failed to verify upload.' };
        }
        const data = (await resp.json()) as { safe?: boolean; reason?: string };
        if (data.safe === false) {
          return { safe: false, reason: data.reason || 'Image rejected by moderation policy.' };
        }
      } catch {
        return { safe: false, reason: 'Image moderation verification unavailable. Please try again shortly.' };
      } finally {
        clearTimeout(timer);
      }
    }

    return { safe: true, format, width, height };
  } catch (err) {
    console.warn('[SafetyService] Server inspection notice:', err);
    return {
      safe: false,
      reason: 'Unable to verify image safety. Please try uploading another JPG, PNG, WebP, or GIF image.',
    };
  }
}
