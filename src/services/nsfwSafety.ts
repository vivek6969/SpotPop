export interface SafetyFilterConfig {
  pornThreshold: number;
  hentaiThreshold: number;
  combinedAdultThreshold: number;
  sexyStrictThreshold: number;
  neutralSafeBuffer: number;
}

export const DEFAULT_SAFETY_CONFIG: SafetyFilterConfig = {
  pornThreshold: 0.25,
  hentaiThreshold: 0.30,
  combinedAdultThreshold: 0.35,
  sexyStrictThreshold: 0.45,
  neutralSafeBuffer: 0.35,
};

export interface SafetyCheckResult {
  safe: boolean;
  reason?: string;
  predictions: Array<{ className: string; probability: number }>;
  topPrediction?: { className: string; probability: number };
}

const MAX_CLIENT_UPLOAD_BYTES = 16 * 1024 * 1024;
const MAX_CLIENT_DIMENSION = 4096;
const BLOCKED_MIME_TYPES = new Set(['image/svg+xml', 'text/html', 'application/javascript']);

function loadImageDimensions(source: File | Blob | string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let objectUrl: string | null = null;

    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
    };

    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image for pre-upload validation'));
    };

    if (source instanceof File || source instanceof Blob) {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    } else if (typeof source === 'string') {
      img.src = source;
    } else {
      reject(new Error('Invalid image source'));
    }
  });
}

/**
 * Lightweight client-side pre-upload validation (format, size, dimensions).
 * Avoids downloading ~25MB of TensorFlow.js/MobileNetV2 model shards into the browser.
 * Authoritative format & safety validation is enforced server-side on /api/upload.
 */
export async function checkImageSafety(
  source: File | Blob | string,
  _config: SafetyFilterConfig = DEFAULT_SAFETY_CONFIG
): Promise<SafetyCheckResult> {
  try {
    if (source instanceof File || source instanceof Blob) {
      if (source.size === 0) {
        return { safe: false, reason: 'Selected image file is empty.', predictions: [] };
      }
      if (source.size > MAX_CLIENT_UPLOAD_BYTES) {
        return { safe: false, reason: 'Image exceeds 16 MB size limit.', predictions: [] };
      }
      if (source.type && BLOCKED_MIME_TYPES.has(source.type.toLowerCase())) {
        return { safe: false, reason: 'SVG and executable image types are not permitted.', predictions: [] };
      }
      // HEIC/HEIF files may not decode natively in Chromium <img> before server/heic2any conversion
      const isHeic =
        source.type === 'image/heic' ||
        source.type === 'image/heif' ||
        (source instanceof File && /\.(heic|heif)$/i.test(source.name));
      if (isHeic) {
        return { safe: true, predictions: [] };
      }
    }

    const { width, height } = await loadImageDimensions(source);
    if (width <= 0 || height <= 0) {
      return { safe: false, reason: 'Image has invalid dimensions.', predictions: [] };
    }
    if (width > MAX_CLIENT_DIMENSION || height > MAX_CLIENT_DIMENSION) {
      return {
        safe: false,
        reason: `Image dimensions (${width}x${height}) exceed maximum ${MAX_CLIENT_DIMENSION}x${MAX_CLIENT_DIMENSION}px.`,
        predictions: [],
      };
    }

    return { safe: true, predictions: [] };
  } catch (err) {
    console.warn('Pre-upload image validation warning:', err);
    return {
      safe: false,
      reason: 'Could not verify this image file. Please select a valid JPG, PNG, WebP, or GIF image.',
      predictions: [],
    };
  }
}
