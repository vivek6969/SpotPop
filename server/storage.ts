import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getSettings } from './settings.ts';

export interface StorageProvider {
  name: string;
  save(key: string, buffer: Buffer, contentType: string): Promise<string>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<boolean>;
  exists(key: string): Promise<boolean>;
  getUrl(key: string): string;
}

/**
 * Local content-addressed storage provider using a configurable writable directory.
 * Avoids touching the filesystem until instantiated or written to.
 */
export class LocalStorageProvider implements StorageProvider {
  name = 'Local Disk Object Storage';
  private baseDir: string;

  constructor(baseDir?: string) {
    const uploadsRoot = getSettings().SPOTPOP_UPLOADS_DIR;
    this.baseDir = baseDir || path.resolve(uploadsRoot, 'images');
  }

  private ensureBaseDir(): void {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  private getFilePath(key: string): string {
    return path.join(this.baseDir, key);
  }

  async save(key: string, buffer: Buffer, _contentType: string): Promise<string> {
    this.ensureBaseDir();
    const fullPath = this.getFilePath(key);
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    await fs.promises.writeFile(fullPath, buffer);
    return this.getUrl(key);
  }

  async get(key: string): Promise<Buffer | null> {
    const fullPath = this.getFilePath(key);
    if (!fs.existsSync(fullPath)) return null;
    return fs.promises.readFile(fullPath);
  }

  async delete(key: string): Promise<boolean> {
    const fullPath = this.getFilePath(key);
    if (!fs.existsSync(fullPath)) return false;
    await fs.promises.unlink(fullPath);
    return true;
  }

  async exists(key: string): Promise<boolean> {
    const fullPath = this.getFilePath(key);
    return fs.existsSync(fullPath);
  }

  getUrl(key: string): string {
    const normalizedKey = key.replace(/\\/g, '/');
    return `/uploads/images/${normalizedKey}`;
  }
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID?.trim() &&
    process.env.R2_ACCESS_KEY_ID?.trim() &&
    process.env.R2_SECRET_ACCESS_KEY?.trim() &&
    process.env.R2_BUCKET_NAME?.trim()
  );
}

/**
 * Cloudflare R2 (S3-compatible) Object Storage Provider using AWS SigV4 over fetch.
 * Zero local filesystem initialization or fallback — fails explicitly if R2 is unreachable.
 */
export class CloudflareR2StorageProvider implements StorageProvider {
  name = 'Cloudflare R2 Object Storage';
  private accountId: string;
  private accessKeyId: string;
  private secretAccessKey: string;
  private bucket: string;
  private publicUrl: string;

  constructor() {
    this.accountId = process.env.R2_ACCOUNT_ID?.trim() || '';
    this.accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
    this.secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';
    this.bucket = process.env.R2_BUCKET_NAME?.trim() || '';
    this.publicUrl = (process.env.R2_PUBLIC_URL?.trim() || '').replace(/\/+$/, '');
  }

  private signRequest(
    method: 'PUT' | 'GET' | 'DELETE' | 'HEAD',
    key: string,
    payload: Buffer | string = '',
    contentType?: string
  ): { url: string; headers: Record<string, string> } {
    if (!this.accountId || !this.accessKeyId || !this.secretAccessKey || !this.bucket) {
      throw new Error('Cloudflare R2 credentials are incomplete.');
    }
    const cleanKey = key.replace(/^\/+/, '');
    const host = `${this.accountId}.r2.cloudflarestorage.com`;
    const canonicalUri = `/${this.bucket}/${cleanKey.split('/').map(encodeURIComponent).join('/')}`;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';
    const payloadHash = sha256Hex(payload);

    const headerEntries: Record<string, string> = {
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) {
      headerEntries['content-type'] = contentType;
    }

    const sortedKeys = Object.keys(headerEntries).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headerEntries[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method,
      canonicalUri,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmacSha256(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto
      .createHmac('sha256', kSigning)
      .update(stringToSign, 'utf8')
      .digest('hex');

    const authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    return {
      url: `https://${host}${canonicalUri}`,
      headers: {
        ...headerEntries,
        Authorization: authorization,
      },
    };
  }

  async save(key: string, buffer: Buffer, contentType: string): Promise<string> {
    const { url, headers } = this.signRequest('PUT', key, buffer, contentType);
    const res = await fetch(url, {
      method: 'PUT',
      headers,
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Cloudflare R2 PUT failed (${res.status}): ${errText}`);
    }
    return this.getUrl(key);
  }

  async get(key: string): Promise<Buffer | null> {
    const { url, headers } = this.signRequest('GET', key);
    const res = await fetch(url, { method: 'GET', headers });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Cloudflare R2 GET failed (${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<boolean> {
    const { url, headers } = this.signRequest('DELETE', key);
    const res = await fetch(url, { method: 'DELETE', headers });
    if (res.status === 404) return false;
    if (!res.ok) {
      throw new Error(`Cloudflare R2 DELETE failed (${res.status})`);
    }
    return true;
  }

  async exists(key: string): Promise<boolean> {
    const { url, headers } = this.signRequest('HEAD', key);
    const res = await fetch(url, { method: 'HEAD', headers });
    if (res.status === 404) return false;
    if (!res.ok) {
      throw new Error(`Cloudflare R2 HEAD failed (${res.status})`);
    }
    return true;
  }

  getUrl(key: string): string {
    const cleanKey = key.replace(/^\/+/, '').replace(/\\/g, '/');
    if (this.publicUrl) {
      return `${this.publicUrl}/${cleanKey}`;
    }
    return `/uploads/images/${cleanKey}`;
  }
}

export function createStorageProvider(): StorageProvider {
  if (isR2Configured()) {
    return new CloudflareR2StorageProvider();
  }
  return new LocalStorageProvider();
}

// Active storage provider instance (strictly separated: R2 when configured, Local otherwise)
export const storage: StorageProvider = createStorageProvider();
