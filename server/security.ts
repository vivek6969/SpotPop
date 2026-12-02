import crypto from 'crypto';

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;
const SCRYPT_KEYLEN = 64;

const WEAK_PASSWORDS = new Set([
  'demo123',
  'test123',
  'password',
  'password123',
  'admin123',
  '12345678',
  'qwerty123',
]);

export const IS_PROD_HTTPS =
  process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false';

export const USER_COOKIE_NAME = IS_PROD_HTTPS ? '__Host-spotpop_sid' : 'spotpop_sid';
export const ADMIN_COOKIE_NAME = IS_PROD_HTTPS ? '__Host-spotpop_admin_sid' : 'spotpop_admin_sid';
export const CSRF_COOKIE_NAME = 'spotpop_csrf';

/**
 * Hash a password using scrypt (N=16384, r=8, p=1) with a random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify a plaintext password against a stored `salt:hash` string in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Validate password strength for standard users or admin accounts.
 */
export function validatePasswordStrength(
  password: string,
  isAdmin = false
): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || !password) {
    return { valid: false, error: 'Password is required.' };
  }

  const minLen = isAdmin ? 14 : 10;
  const maxLen = 128;

  if (password.length < minLen) {
    return {
      valid: false,
      error: `Password must be at least ${minLen} characters long.`,
    };
  }

  if (password.length > maxLen) {
    return {
      valid: false,
      error: `Password must not exceed ${maxLen} characters.`,
    };
  }

  if (WEAK_PASSWORDS.has(password.toLowerCase())) {
    return {
      valid: false,
      error: 'Password is too common or weak. Please choose a stronger password.',
    };
  }

  if (isAdmin) {
    if (!/[A-Z]/.test(password)) {
      return { valid: false, error: 'Admin password must contain at least one uppercase letter.' };
    }
    if (!/[a-z]/.test(password)) {
      return { valid: false, error: 'Admin password must contain at least one lowercase letter.' };
    }
    if (!/[0-9]/.test(password)) {
      return { valid: false, error: 'Admin password must contain at least one digit.' };
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
      return {
        valid: false,
        error: 'Admin password must contain at least one special character.',
      };
    }
  }

  return { valid: true };
}

/**
 * Generate a cryptographically random opaque URL-safe token.
 */
export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Hash a raw token using SHA-256 hex digest for storage/lookup.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Hash an IP address using SHA-256 with optional server salt/pepper.
 */
export function hashIp(ip: string): string {
  const pepper = process.env.IP_HASH_SALT || '';
  return crypto.createHash('sha256').update(`${pepper}:${ip}`).digest('hex');
}

/**
 * Parse an HTTP Cookie header into a key/value map.
 */
export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const rawVal = pair.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  maxAgeSec?: number;
  path?: string;
}

/**
 * Build a Set-Cookie header string.
 */
export function buildCookieHeader(
  name: string,
  value: string,
  options: CookieOptions = {}
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? '/'}`);

  if (typeof options.maxAgeSec === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`);
  }
  if (options.httpOnly) {
    parts.push('HttpOnly');
  }
  if (options.secure) {
    parts.push('Secure');
  }
  if (options.sameSite) {
    parts.push(`SameSite=${options.sameSite}`);
  }

  return parts.join('; ');
}

/**
 * Generate a CSRF token.
 */
export function generateCsrfToken(): string {
  return generateOpaqueToken(32);
}

/**
 * Constant-time comparison of two CSRF tokens.
 */
export function verifyCsrfToken(expected: string, actual: string): boolean {
  if (!expected || !actual) return false;
  try {
    const bufA = Buffer.from(expected, 'utf8');
    const bufB = Buffer.from(actual, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Buffer | null {
  const cleaned = input.toUpperCase().replace(/[\s=-]+/g, '');
  if (!cleaned) return null;

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

/**
 * Verify an RFC 6238 TOTP code (HMAC-SHA1, 6 digits, 30s step) with constant-time compare.
 */
export function verifyTotp(secretBase32: string, code: string, window = 1): boolean {
  if (!secretBase32 || !code) return false;
  const normalizedCode = code.trim();
  if (!/^\d{6}$/.test(normalizedCode)) return false;

  const key = decodeBase32(secretBase32);
  if (!key || key.length === 0) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const codeBuf = Buffer.from(normalizedCode, 'utf8');
  let matched = false;

  for (let offset = -window; offset <= window; offset++) {
    const step = currentStep + offset;
    if (step < 0) continue;

    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(step));

    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    const dynOffset = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[dynOffset] & 0x7f) << 24) |
      ((hmac[dynOffset + 1] & 0xff) << 16) |
      ((hmac[dynOffset + 2] & 0xff) << 8) |
      (hmac[dynOffset + 3] & 0xff);

    const otp = String(binary % 1_000_000).padStart(6, '0');
    const otpBuf = Buffer.from(otp, 'utf8');

    if (otpBuf.length === codeBuf.length && crypto.timingSafeEqual(otpBuf, codeBuf)) {
      matched = true;
    }
  }

  return matched;
}

/**
 * Validate media URLs: allows `/uploads/...` relative paths or `https://...` URLs only.
 * Rejects `http://`, `javascript:`, `data:`, protocol-relative `//`, and path traversal.
 */
export function isSafeMediaUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('/uploads/')) {
    return !trimmed.includes('..') && !trimmed.startsWith('//');
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validate external website URLs: allows `https://` or `http://` only.
 */
export function isSafeWebsiteUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
