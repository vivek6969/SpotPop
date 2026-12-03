import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { storage } from './storage.ts';
import { checkServerImageSafety } from './safetyService.ts';
import { getSettings } from './settings.ts';

export interface ImageVariantInfo {
  key: string;
  url: string;
  size: number;
  width: number;
  height: number;
  format: string;
}

export interface ImageAssetRecord {
  hash: string;
  originalSize: number;
  mimeType: string;
  width: number;
  height: number;
  variants: {
    thumb: ImageVariantInfo;
    preview: ImageVariantInfo;
    highres: ImageVariantInfo;
    original?: ImageVariantInfo;
  };
  refCount: number;
  createdAt: string;
}

export interface StorageReport {
  totalUploads: number;
  uniqueAssets: number;
  totalStorageBytes: number;
  originalStorageBytes: number;
  previewStorageBytes: number;
  thumbStorageBytes: number;
  highResStorageBytes: number;
  avgImageSizeBytes: number;
  duplicateAvoidedCount: number;
  duplicateBytesSaved: number;
  estimatedMonthlyCostUSD: number;
  storageProviderName: string;
}

function getRegistryFile(): string {
  return path.resolve(getSettings().SPOTPOP_UPLOADS_DIR, 'image-registry.json');
}
const SHARP_PIXEL_LIMIT = 25_000_000;
const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif']);
const MAX_CONCURRENT_IMAGE_JOBS = 4;

// Cap libvips native memory cache & thread pool so concurrent uploads stay low-RAM
sharp.cache({ memory: 20, files: 10, items: 50 });
sharp.concurrency(2);

let activeImageJobs = 0;
const imageJobQueue: Array<() => void> = [];

async function withImageConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  if (activeImageJobs >= MAX_CONCURRENT_IMAGE_JOBS) {
    await new Promise<void>((resolve) => imageJobQueue.push(resolve));
  }
  activeImageJobs++;
  try {
    return await fn();
  } finally {
    activeImageJobs--;
    const next = imageJobQueue.shift();
    if (next) next();
  }
}

export class ImageService {
  private registry: Map<string, ImageAssetRecord> = new Map();
  private duplicateAvoidedCount = 0;
  private duplicateBytesSaved = 0;

  constructor() {
    this.loadRegistry();
  }

  private loadRegistry(): void {
    try {
      const registryFile = getRegistryFile();
      if (fs.existsSync(registryFile)) {
        const raw = fs.readFileSync(registryFile, 'utf-8');
        const data = JSON.parse(raw);
        if (data.assets) {
          for (const asset of data.assets) {
            // Self-healing migration for GIF assets:
            // If asset was indexed before animated GIF support and has webp preview, upgrade to animated.gif
            const isGifAsset =
              asset.mimeType === 'image/gif' ||
              asset.variants?.original?.format === 'gif' ||
              asset.variants?.original?.url?.endsWith('.gif') ||
              asset.variants?.preview?.url?.endsWith('.gif');

            if (isGifAsset) {
              const hash = asset.hash;
              const diskDir = path.resolve(getSettings().SPOTPOP_UPLOADS_DIR, 'images', hash);
              const animPath = path.join(diskDir, 'animated.gif');
              const origPath = path.join(diskDir, 'original.gif');

              if (!fs.existsSync(animPath) && fs.existsSync(origPath)) {
                try {
                  fs.copyFileSync(origPath, animPath);
                } catch (e) {
                  console.warn(`Could not copy original.gif to animated.gif for ${hash}`, e);
                }
              }

              const targetUrl = fs.existsSync(animPath)
                ? `/uploads/images/${hash}/animated.gif`
                : (asset.variants?.original?.url || `/uploads/images/${hash}/original.gif`);
              const targetKey = `${hash}/animated.gif`;

              asset.mimeType = 'image/gif';
              asset.variants.preview = { key: targetKey, url: targetUrl, size: asset.originalSize, width: asset.width, height: asset.height, format: 'gif' };
              asset.variants.thumb = { key: targetKey, url: targetUrl, size: asset.originalSize, width: asset.width, height: asset.height, format: 'gif' };
              asset.variants.highres = { key: targetKey, url: targetUrl, size: asset.originalSize, width: asset.width, height: asset.height, format: 'gif' };
              if (asset.variants.original) {
                asset.variants.original.format = 'gif';
                asset.variants.original.url = targetUrl;
              }
            }

            this.registry.set(asset.hash, asset);
          }
        }
        this.duplicateAvoidedCount = data.duplicateAvoidedCount || 0;
        this.duplicateBytesSaved = data.duplicateBytesSaved || 0;
      }
    } catch (e) {
      console.warn('Could not read image registry file, starting fresh', e);
    }
  }

  private saveRegistry(): void {
    try {
      const registryFile = getRegistryFile();
      const dir = path.dirname(registryFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const payload = {
        assets: Array.from(this.registry.values()),
        duplicateAvoidedCount: this.duplicateAvoidedCount,
        duplicateBytesSaved: this.duplicateBytesSaved,
        updatedAt: new Date().toISOString(),
      };
      const tmpRegistry = `${registryFile}.tmp.${Date.now()}`;
      fs.writeFileSync(tmpRegistry, JSON.stringify(payload, null, 2), 'utf-8');
      fs.renameSync(tmpRegistry, registryFile);
    } catch (e) {
      console.error('Failed to save image registry', e);
    }
  }

  /**
   * Normalizes any input image buffer (including camera HEIC/HEIF containers,
   * Motion Photos, Ultra HDR photos, or burst images that exceed standard libheif limits)
   * into clean, standardized image bytes for sharp and safe storage.
   */
  private isGifMagic(buffer: Buffer): boolean {
    if (!buffer || buffer.length < 6) return false;
    const header = buffer.slice(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }

  private async normalizeIncomingBuffer(buffer: Buffer, _filename: string): Promise<Buffer> {
    if (this.isGifMagic(buffer)) return buffer;

    // Check if buffer is valid for sharp
    let rejectedFormatError: Error | null = null;
    try {
      const meta = await sharp(buffer, { limitInputPixels: SHARP_PIXEL_LIMIT }).metadata();
      if (meta.format === 'svg' || (meta.format && !ALLOWED_SHARP_FORMATS.has(meta.format))) {
        rejectedFormatError = new Error(`Unsupported or unsafe image format: ${meta.format}`);
      } else if (meta.width && meta.height) {
        return buffer;
      }
    } catch (sharpErr: any) {
      console.warn('[ImageService] Standard sharp parse failed, attempting format recovery:', sharpErr.message);

      // Attempt 1: heic-decode (bypasses libheif security limits such as iinf box > 256 items)
      try {
        const heicModule = await import('heic-decode');
        const decode = (heicModule as any).default || heicModule;
        const { width, height, data } = await decode({ buffer });
        const recovered = await sharp(Buffer.from(data), {
          raw: { width, height, channels: 4 },
          limitInputPixels: SHARP_PIXEL_LIMIT,
        })
          .jpeg({ quality: 92 })
          .toBuffer();
        console.log(`[ImageService] Successfully recovered HEIC phone photo (${width}x${height}) via heic-decode!`);
        return recovered;
      } catch (heicErr: any) {
        console.warn('[ImageService] heic-decode fallback notice:', heicErr.message);

        // Attempt 2: Extract embedded JPEG stream (Samsung/Pixel Motion Photos, Apple Live Photos)
        const jpegStart = buffer.indexOf(Buffer.from([0xFF, 0xD8, 0xFF]));
        if (jpegStart !== -1) {
          try {
            const potentialJpeg = buffer.slice(jpegStart);
            const testMeta = await sharp(potentialJpeg, { limitInputPixels: SHARP_PIXEL_LIMIT }).metadata();
            if (testMeta.width && testMeta.height && testMeta.format && ALLOWED_SHARP_FORMATS.has(testMeta.format)) {
              console.log('[ImageService] Successfully recovered embedded JPEG stream from phone container!');
              return potentialJpeg;
            }
          } catch { }
        }

        // If recovery was not possible, throw user-friendly error
        throw new Error('This image format could not be decoded. Please choose another photo or screenshot.');
      }
    }

    if (rejectedFormatError) {
      throw rejectedFormatError;
    }

    return buffer;
  }

  /**
   * Process and store an image buffer or base64 string.
   * Performs deduplication, metadata stripping, multi-resolution WebP compression,
   * and stores only URLs and metadata in the catalog.
   */
  async processAndStore(
    input: Buffer | string,
    filename: string = 'image.jpg'
  ): Promise<{
    imageUrl: string;
    thumbnailUrl: string;
    highResUrl: string;
    hash: string;
    width: number;
    height: number;
    size: number;
    isDuplicate: boolean;
  }> {
    return withImageConcurrencyLimit(() => this.processAndStoreInternal(input, filename));
  }

  private async processAndStoreInternal(
    input: Buffer | string,
    filename: string = 'image.jpg'
  ): Promise<{
    imageUrl: string;
    thumbnailUrl: string;
    highResUrl: string;
    hash: string;
    width: number;
    height: number;
    size: number;
    isDuplicate: boolean;
  }> {
    let buffer: Buffer;
    if (typeof input === 'string') {
      const cleanB64 = input.replace(/^data:[^;]*;base64,/i, '');
      buffer = Buffer.from(cleanB64, 'base64');
    } else {
      buffer = input;
    }

    if (!buffer || buffer.length === 0) {
      throw new Error('Image buffer is empty');
    }

    // Enforce 16MB upload limit
    if (buffer.length > 16 * 1024 * 1024) {
      throw new Error('Image exceeds 16MB size limit');
    }

    // Automatically recover & normalize phone HEIC / motion photos before safety & compression
    buffer = await this.normalizeIncomingBuffer(buffer, filename);

    // Enforce Strict Server-Side Safety & Nudity Inspection
    const safety = await checkServerImageSafety(buffer);
    if (!safety.safe) {
      throw new Error(safety.reason || 'This image could not be uploaded because it appears to contain sensitive or adult content. Please choose another photo or artwork.');
    }

    // 1. Content Hashing & Format Inspection
    const hash = crypto.createHash('sha256').update(buffer).digest('hex').substring(0, 16);
    const isBufferGif = this.isGifMagic(buffer);

    // If identical asset was already uploaded, increment refCount and reuse immediately
    const existing = this.registry.get(hash);
    if (existing) {
      existing.refCount++;
      this.duplicateAvoidedCount++;
      this.duplicateBytesSaved += buffer.length;

      const existingIsGif =
        isBufferGif ||
        existing.mimeType === 'image/gif' ||
        existing.variants?.original?.format === 'gif' ||
        existing.variants?.original?.url?.endsWith('.gif') ||
        existing.variants?.preview?.url?.endsWith('.gif');

      if (existingIsGif) {
        const gifKey = `${hash}/animated.gif`;
        const gifUrl = `/uploads/images/${hash}/animated.gif`;
        const diskDir = path.resolve(getSettings().SPOTPOP_UPLOADS_DIR, 'images', hash);
        const animPath = path.join(diskDir, 'animated.gif');
        const origPath = path.join(diskDir, 'original.gif');

        try {
          if (!fs.existsSync(animPath) || fs.statSync(animPath).size !== buffer.length) {
            fs.writeFileSync(animPath, buffer);
          }
        } catch {
          try { fs.writeFileSync(animPath, buffer); } catch { }
        }

        existing.mimeType = 'image/gif';
        existing.variants.thumb = { key: gifKey, url: gifUrl, size: buffer.length || existing.originalSize, width: existing.width, height: existing.height, format: 'gif' };
        existing.variants.preview = { key: gifKey, url: gifUrl, size: buffer.length || existing.originalSize, width: existing.width, height: existing.height, format: 'gif' };
        existing.variants.highres = { key: gifKey, url: gifUrl, size: buffer.length || existing.originalSize, width: existing.width, height: existing.height, format: 'gif' };
        existing.variants.original = { key: gifKey, url: gifUrl, size: buffer.length || existing.originalSize, width: existing.width, height: existing.height, format: 'gif' };

        this.saveRegistry();

        return {
          imageUrl: gifUrl,
          thumbnailUrl: gifUrl,
          highResUrl: gifUrl,
          hash: existing.hash,
          width: existing.width,
          height: existing.height,
          size: buffer.length || existing.originalSize,
          isDuplicate: true,
        };
      }

      this.saveRegistry();

      return {
        imageUrl: existing.variants.preview.url,
        thumbnailUrl: existing.variants.thumb.url,
        highResUrl: existing.variants.highres.url,
        hash: existing.hash,
        width: existing.width,
        height: existing.height,
        size: existing.variants.preview.size,
        isDuplicate: true,
      };
    }

    // 2. SPECIAL HANDLING: Full Animated GIF Support (validated & re-encoded via Sharp to strip trailing payloads)
    if (isBufferGif) {
      const gifMeta = await sharp(buffer, { animated: true, limitInputPixels: SHARP_PIXEL_LIMIT }).metadata();
      const gifWidth = gifMeta.width || 500;
      const gifHeight = gifMeta.pageHeight || gifMeta.height || 500;
      if (gifWidth > 4096 || gifHeight > 4096 || gifWidth * gifHeight > SHARP_PIXEL_LIMIT) {
        throw new Error('GIF dimensions exceed maximum allowed limits (4096x4096).');
      }
      const sanitizedGifBuffer = await sharp(buffer, { animated: true, limitInputPixels: SHARP_PIXEL_LIMIT })
        .gif()
        .toBuffer();

      const gifKey = `${hash}/animated.gif`;
      const gifUrl = await storage.save(gifKey, sanitizedGifBuffer, 'image/gif');

      const record: ImageAssetRecord = {
        hash,
        originalSize: sanitizedGifBuffer.length,
        mimeType: 'image/gif',
        width: gifWidth,
        height: gifHeight,
        variants: {
          thumb: { key: gifKey, url: gifUrl, size: sanitizedGifBuffer.length, width: gifWidth, height: gifHeight, format: 'gif' },
          preview: { key: gifKey, url: gifUrl, size: sanitizedGifBuffer.length, width: gifWidth, height: gifHeight, format: 'gif' },
          highres: { key: gifKey, url: gifUrl, size: sanitizedGifBuffer.length, width: gifWidth, height: gifHeight, format: 'gif' },
          original: { key: gifKey, url: gifUrl, size: sanitizedGifBuffer.length, width: gifWidth, height: gifHeight, format: 'gif' },
        },
        refCount: 1,
        createdAt: new Date().toISOString(),
      };

      this.registry.set(hash, record);
      this.saveRegistry();

      return {
        imageUrl: gifUrl,
        thumbnailUrl: gifUrl,
        highResUrl: gifUrl,
        hash,
        width: gifWidth,
        height: gifHeight,
        size: sanitizedGifBuffer.length,
        isDuplicate: false,
      };
    }

    // 3. Validate non-GIF Image via Sharp
    const image = sharp(buffer, { limitInputPixels: SHARP_PIXEL_LIMIT });
    const meta = await image.metadata();

    if (!meta.width || !meta.height || !meta.format || !ALLOWED_SHARP_FORMATS.has(meta.format)) {
      throw new Error('Invalid or unsupported image asset format');
    }

    const originalWidth = meta.width;
    const originalHeight = meta.height;

    // 3. Smart High-Efficiency WebP (Preview & High-Res Master Variants):
    // Standard preview: 1000x1200 WebP at 85% quality for ultra-fast canvas loading
    const previewBuffer = await sharp(buffer, { limitInputPixels: SHARP_PIXEL_LIMIT })
      .rotate()
      .resize(1000, 1200, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85, effort: 4 })
      .toBuffer();

    // High-res variant: up to 2048x2048 at 90% quality for crisp 3.5x camera zoom & Retina displays
    const highresBuffer = await sharp(buffer, { limitInputPixels: SHARP_PIXEL_LIMIT })
      .rotate()
      .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90, effort: 4 })
      .toBuffer();

    // 4. Save Variants in Object Storage
    const previewKey = `${hash}/preview.webp`;
    const previewUrl = await storage.save(previewKey, previewBuffer, 'image/webp');

    const highresKey = `${hash}/highres.webp`;
    const highresUrl = await storage.save(highresKey, highresBuffer, 'image/webp');

    const previewVariant: ImageVariantInfo = {
      key: previewKey,
      url: previewUrl,
      size: previewBuffer.length,
      width: Math.min(1000, originalWidth),
      height: Math.min(1200, originalHeight),
      format: 'webp',
    };

    const highresVariant: ImageVariantInfo = {
      key: highresKey,
      url: highresUrl,
      size: highresBuffer.length,
      width: Math.min(2048, originalWidth),
      height: Math.min(2048, originalHeight),
      format: 'webp',
    };

    // 5. Commit Metadata to Registry
    const record: ImageAssetRecord = {
      hash,
      originalSize: buffer.length,
      mimeType: 'image/webp',
      width: originalWidth,
      height: originalHeight,
      variants: {
        thumb: previewVariant,
        preview: previewVariant,
        highres: highresVariant,
      },
      refCount: 1,
      createdAt: new Date().toISOString(),
    };

    this.registry.set(hash, record);
    this.saveRegistry();

    return {
      imageUrl: previewUrl,
      thumbnailUrl: previewUrl,
      highResUrl: highresUrl,
      hash,
      width: originalWidth,
      height: originalHeight,
      size: previewBuffer.length,
      isDuplicate: false,
    };
  }

  /**
   * Permanently purge an asset directory and its registry entry
   */
  purgeAsset(hash: string): boolean {
    try {
      const diskDir = path.resolve(process.cwd(), 'uploads', 'images', hash);
      if (fs.existsSync(diskDir)) {
        fs.rmSync(diskDir, { recursive: true, force: true });
      }
      this.registry.delete(hash);
      this.saveRegistry();
      return true;
    } catch (e) {
      console.warn(`Failed to purge asset ${hash}:`, e);
      return false;
    }
  }

  /**
   * Scans uploads/images/ and purges any folders not in referencedHashes,
   * and strips redundant files (original.*, highres.webp, thumb.webp) from active ones.
   */
  cleanupOrphans(referencedHashes: Set<string>): { deletedCount: number; freedBytes: number } {
    const imagesDir = path.resolve(getSettings().SPOTPOP_UPLOADS_DIR, 'images');
    let deletedCount = 0;
    let freedBytes = 0;

    if (!fs.existsSync(imagesDir)) return { deletedCount: 0, freedBytes: 0 };

    // Safety guard: if referencedHashes is empty but registry is populated, do not purge entire directory
    if (referencedHashes.size === 0 && this.registry.size > 0) {
      return { deletedCount: 0, freedBytes: 0 };
    }

    try {
      const folders = fs.readdirSync(imagesDir);
      for (const folder of folders) {
        const folderPath = path.join(imagesDir, folder);
        try {
          if (!fs.statSync(folderPath).isDirectory()) continue;
        } catch {
          continue;
        }

        if (!referencedHashes.has(folder)) {
          // Folder is not referenced by any active spot! Completely delete it.
          const size = this.getDirSize(folderPath);
          freedBytes += size;
          fs.rmSync(folderPath, { recursive: true, force: true });
          this.registry.delete(folder);
          deletedCount++;
        } else {
          // Folder IS referenced: purge any redundant legacy variants (original.*, highres.webp, thumb.webp)
          try {
            const files = fs.readdirSync(folderPath);
            const hasAnim = files.includes('animated.gif');
            for (const f of files) {
              const filePath = path.join(folderPath, f);
              if (hasAnim && f !== 'animated.gif') {
                freedBytes += fs.statSync(filePath).size;
                fs.unlinkSync(filePath);
              } else if (!hasAnim && f !== 'preview.webp' && f !== 'highres.webp') {
                freedBytes += fs.statSync(filePath).size;
                fs.unlinkSync(filePath);
              }
            }
          } catch (e) {
            console.warn(`Could not clean redundant files in ${folder}:`, e);
          }
        }
      }

      // Clean up any registry entries not in referencedHashes
      for (const key of Array.from(this.registry.keys())) {
        if (!referencedHashes.has(key)) {
          this.registry.delete(key);
        }
      }

      this.saveRegistry();
    } catch (err) {
      console.warn('Error during image orphan cleanup:', err);
    }

    return { deletedCount, freedBytes };
  }

  private getDirSize(dirPath: string): number {
    let total = 0;
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          total += this.getDirSize(fullPath);
        } else {
          total += fs.statSync(fullPath).size;
        }
      }
    } catch { }
    return total;
  }

  /**
   * Reference Tracking: Increment reference count when a spot uses this image hash
   */
  claimReference(hash: string): void {
    const asset = this.registry.get(hash);
    if (asset) {
      asset.refCount++;
      this.saveRegistry();
    }
  }

  /**
   * Reference Tracking: Decrement reference count when a spot is deleted
   */
  releaseReference(hash: string): void {
    const asset = this.registry.get(hash);
    if (asset) {
      asset.refCount = Math.max(0, asset.refCount - 1);
      this.saveRegistry();
    }
  }

  /**
   * Generate comprehensive Cost and Storage report for Admin Dashboard
   */
  getStorageReport(): StorageReport {
    let totalStorageBytes = 0;
    let originalStorageBytes = 0;
    let previewStorageBytes = 0;
    let thumbStorageBytes = 0;
    let highResStorageBytes = 0;

    for (const asset of this.registry.values()) {
      if (asset.variants?.original && asset.variants.original.key !== asset.variants.preview?.key) {
        originalStorageBytes += asset.variants.original.size;
      }
      if (asset.variants?.preview) {
        previewStorageBytes += asset.variants.preview.size;
      }
      if (asset.variants?.thumb && asset.variants.thumb.key !== asset.variants.preview?.key) {
        thumbStorageBytes += asset.variants.thumb.size;
      }
      if (asset.variants?.highres && asset.variants.highres.key !== asset.variants.preview?.key) {
        highResStorageBytes += asset.variants.highres.size;
      }
    }

    totalStorageBytes = originalStorageBytes + previewStorageBytes + thumbStorageBytes + highResStorageBytes;
    const uniqueAssets = this.registry.size;
    const totalUploads = uniqueAssets + this.duplicateAvoidedCount;
    const avgImageSizeBytes = uniqueAssets > 0 ? Math.round(previewStorageBytes / uniqueAssets) : 0;

    // Cloudflare R2 standard storage rate: $0.015 / GB-month, $0 egress fees
    const totalGB = totalStorageBytes / (1024 * 1024 * 1024);
    const estimatedMonthlyCostUSD = Math.round(totalGB * 0.015 * 1000) / 1000;

    return {
      totalUploads,
      uniqueAssets,
      totalStorageBytes,
      originalStorageBytes,
      previewStorageBytes,
      thumbStorageBytes,
      highResStorageBytes,
      avgImageSizeBytes,
      duplicateAvoidedCount: this.duplicateAvoidedCount,
      duplicateBytesSaved: this.duplicateBytesSaved,
      estimatedMonthlyCostUSD,
      storageProviderName: storage.name,
    };
  }
}

export const imageService = new ImageService();

