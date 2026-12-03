import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { SpotAudio } from '../src/types/index.ts';
import { getSettings } from './settings.ts';

function getAudioDir(): string {
  return path.resolve(getSettings().SPOTPOP_UPLOADS_DIR, 'audio');
}

// Max audio size: 500 KB
export const MAX_AUDIO_BYTES = 500 * 1024;
// Max audio duration: 15.0 seconds (+ 0.5s tolerance for clock jitter)
export const MAX_AUDIO_DURATION_SECONDS = 15.5;

export class AudioService {
  private ensureDirectory(): string {
    const dir = getAudioDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  /**
   * Verifies that the buffer contains authentic audio magic bytes
   * to prevent uploading executable, image, or arbitrary binary files as audio.
   */
  public isValidAudioBuffer(buffer: Buffer): boolean {
    if (!buffer || buffer.length < 4) return false;

    // 1. WebM / Matroska (EBML header): 1A 45 DF A3
    if (buffer[0] === 0x1A && buffer[1] === 0x45 && buffer[2] === 0xDF && buffer[3] === 0xA3) {
      return true;
    }

    // 2. OGG Container: OggS (4F 67 67 53)
    if (buffer[0] === 0x4F && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
      return true;
    }

    // 3. MP3 with ID3v2 tag: ID3 (49 44 33)
    if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
      return true;
    }

    // 4. MP3 raw MPEG sync frames: FF FB / FF F3 / FF F2 / sync bits
    if (buffer[0] === 0xFF && (buffer[1] & 0xE0) === 0xE0) {
      return true;
    }

    // 5. M4A / MP4 audio container: ftyp + recognized audio/mp4 brand
    if (buffer.length >= 12 && buffer.slice(4, 8).toString('ascii') === 'ftyp') {
      const brand = buffer.slice(8, 12).toString('ascii');
      if (['M4A ', 'M4B ', 'mp42', 'isom', 'iso2', 'qt  '].includes(brand)) {
        return true;
      }
      return false;
    }

    // 6. WAV (RIFF ... WAVE)
    if (
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString() === 'RIFF' &&
      buffer.slice(8, 12).toString() === 'WAVE'
    ) {
      return true;
    }

    return false;
  }

  /**
   * Process, validate, and store an audio asset in object storage.
   * Never stores Base64 in database records.
   */
  async processAndStoreAudio(
    base64Data: string,
    duration: number,
    mimeType: string,
    type: 'voice' | 'music'
  ): Promise<SpotAudio> {
    this.ensureDirectory();

    // Strip data URL scheme if included (robustly handles codecs like ;codecs=opus;base64,)
    const base64Marker = ';base64,';
    const markerIndex = base64Data.indexOf(base64Marker);
    const cleanBase64 = markerIndex !== -1
      ? base64Data.substring(markerIndex + base64Marker.length)
      : base64Data.replace(/^data:[^,]+,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    // Reject empty or corrupted uploads
    if (buffer.length < 50) {
      throw new Error('Audio recording was empty or corrupt. Please record again.');
    }

    // Strict Size Limit: Maximum 500 KB
    if (buffer.length > MAX_AUDIO_BYTES) {
      throw new Error(`Audio file size (${Math.round(buffer.length / 1024)} KB) exceeds the strict 500 KB limit.`);
    }

    // Strict Duration Limit: positive finite up to 15.5 seconds
    if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_AUDIO_DURATION_SECONDS) {
      throw new Error(`Audio duration (${Number.isFinite(duration) ? duration.toFixed(1) : 'invalid'}s) must be between 0.1s and 15 seconds.`);
    }

    // Verify audio magic bytes before writing to disk
    if (!this.isValidAudioBuffer(buffer)) {
      throw new Error('Invalid audio asset: buffer headers do not match recognized audio formats (WebM, OGG, MP3, M4A, WAV).');
    }

    // Determine clean file extension and canonical MIME type
    let ext = '.webm';
    let canonicalMime = 'audio/webm';
    if (mimeType.includes('mp4') || mimeType.includes('m4a') || mimeType.includes('aac')) {
      ext = '.m4a';
      canonicalMime = 'audio/mp4';
    } else if (mimeType.includes('ogg')) {
      ext = '.ogg';
      canonicalMime = 'audio/ogg';
    } else if (mimeType.includes('mpeg') || mimeType.includes('mp3')) {
      ext = '.mp3';
      canonicalMime = 'audio/mpeg';
    } else if (mimeType.includes('wav')) {
      ext = '.wav';
      canonicalMime = 'audio/wav';
    }

    // Generate unique content hash
    const hash = crypto.createHash('sha256').update(buffer).digest('hex').substring(0, 12);
    const storageKey = `aud_${Date.now()}_${hash}${ext}`;
    const audioDir = this.ensureDirectory();
    const filePath = path.join(audioDir, storageKey);

    await fs.promises.writeFile(filePath, buffer);

    const roundedDuration = Math.min(15.0, Math.round(duration * 10) / 10);

    return {
      url: `/uploads/audio/${storageKey}`,
      storageKey,
      duration: roundedDuration,
      mimeType: canonicalMime,
      size: buffer.length,
      type: type || 'voice',
    };
  }

  /**
   * Delete an audio file directly by storage key or url
   */
  deleteAudio(storageKeyOrUrl: string): boolean {
    this.ensureDirectory();
    try {
      const cleanKey = path.basename(storageKeyOrUrl);
      const filePath = path.join(getAudioDir(), cleanKey);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        return true;
      }
    } catch (e) {
      console.warn(`Could not delete audio ${storageKeyOrUrl}:`, e);
    }
    return false;
  }

  /**
   * Safely delete orphaned audio files that are not referenced by any published Big Pop.
   */
  cleanOrphanedAudio(activeKeys: Set<string>, forceAll: boolean = false): { deletedCount: number; freedBytes: number } {
    const audioDir = getAudioDir();
    if (!fs.existsSync(audioDir)) return { deletedCount: 0, freedBytes: 0 };
    let deletedCount = 0;
    let freedBytes = 0;

    try {
      const files = fs.readdirSync(audioDir);
      const now = Date.now();
      const ONE_HOUR_MS = 60 * 60 * 1000;

      for (const file of files) {
        if (!activeKeys.has(file)) {
          const filePath = path.join(audioDir, file);
          try {
            const stats = fs.statSync(filePath);
            // Protect recent uploads unless forced
            if (forceAll || now - stats.mtimeMs > ONE_HOUR_MS) {
              freedBytes += stats.size;
              fs.unlinkSync(filePath);
              deletedCount++;
            }
          } catch (e) {
            console.warn(`Could not examine or unlink audio file: ${file}`, e);
          }
        }
      }
    } catch (err) {
      console.warn('Error during orphaned audio cleanup:', err);
    }

    return { deletedCount, freedBytes };
  }
}

export const audioService = new AudioService();

