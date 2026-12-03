import fs from 'fs';
import path from 'path';

/**
 * Loads key=value pairs from `.env` in the workspace root into `process.env`
 * without overwriting variables already set in the host environment.
 */
export function loadEnvFile(envPath = path.resolve(process.cwd(), '.env')): void {
  try {
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('[Settings] Failed to read .env file:', err);
  }
}

loadEnvFile();

function parseBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value.trim() === '') return defaultValue;
  const norm = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(norm)) return true;
  if (['false', '0', 'no', 'off'].includes(norm)) return false;
  return defaultValue;
}

function parseIntSetting(value: string | undefined, defaultValue: number, min = 0): number {
  if (value === undefined || value.trim() === '') return defaultValue;
  const parsed = parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) return defaultValue;
  return parsed;
}

export interface SpotPopSettings {
  // Core & Debug
  NODE_ENV: string;
  DEBUG: boolean;
  PORT: number;
  APP_URL: string;
  ALLOWED_ORIGINS: string[];
  COOKIE_SECURE: boolean;

  // Payments & Pricing
  ACCEPT_PAYMENT: boolean;
  MINI_POP_PRICE_INR: number;
  BIG_POP_PRICE_INR: number;
  RAZORPAY_KEY_ID: string;
  RAZORPAY_KEY_SECRET: string;
  RAZORPAY_WEBHOOK_SECRET: string;

  // Admin Account & Security
  SPOTPOP_ADMIN_USERNAME: string;
  SPOTPOP_ADMIN_EMAIL: string;
  SPOTPOP_ADMIN_PASSWORD: string;
  SPOTPOP_ADMIN_PASSWORD_HASH: string;
  SPOTPOP_ADMIN_TOTP_SECRET: string;
  SPOTPOP_ADMIN_SYNC_ON_BOOT: boolean;

  // Site Controls & Feature Flags
  MAINTENANCE_MODE: boolean;
  ALLOW_NEW_CLAIMS: boolean;
  ALLOW_REGISTRATIONS: boolean;
  MAX_CANVAS_SIZE: number;

  // Upload & Media Limits
  MAX_UPLOAD_MB: number;
  MAX_AUDIO_SECONDS: number;
  MAX_AUDIO_KB: number;

  // Performance, Rate Limits & Concurrency
  MAX_SSE_CLIENTS: number;
  MAX_SSE_PER_IP: number;
  MAX_CONCURRENT_IMAGE_JOBS: number;
  RATE_LIMIT_AUTH_MAX: number;
  RATE_LIMIT_UPLOAD_MAX: number;
  RATE_LIMIT_ORDER_MAX: number;

  // External APIs & Storage
  GEMINI_API_KEY: string;
  SPOTPOP_MODERATION_API_URL: string;
  SPOTPOP_MODERATION_API_KEY: string;
  SPOTPOP_DATA_DIR: string;
  SPOTPOP_UPLOADS_DIR: string;
  SPOTPOP_BACKUPS_DIR: string;
  SPOTPOP_DB_FILE: string;
}

export function getSettings(): SpotPopSettings {
  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  return {
    NODE_ENV: nodeEnv,
    DEBUG: parseBool(process.env.DEBUG, nodeEnv !== 'production'),
    PORT: parseIntSetting(process.env.PORT, 3000, 1),
    APP_URL: process.env.APP_URL?.trim() || 'http://localhost:3000',
    ALLOWED_ORIGINS: (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    COOKIE_SECURE: parseBool(process.env.COOKIE_SECURE, nodeEnv === 'production'),

    ACCEPT_PAYMENT: parseBool(process.env.ACCEPT_PAYMENT, true),
    MINI_POP_PRICE_INR: parseIntSetting(process.env.MINI_POP_PRICE_INR, 29, 1),
    BIG_POP_PRICE_INR: parseIntSetting(process.env.BIG_POP_PRICE_INR, 99, 1),
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID?.trim() || '',
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET?.trim() || '',
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '',

    SPOTPOP_ADMIN_USERNAME: process.env.SPOTPOP_ADMIN_USERNAME?.trim() || '',
    SPOTPOP_ADMIN_EMAIL: process.env.SPOTPOP_ADMIN_EMAIL?.trim() || '',
    SPOTPOP_ADMIN_PASSWORD: process.env.SPOTPOP_ADMIN_PASSWORD || '',
    SPOTPOP_ADMIN_PASSWORD_HASH: process.env.SPOTPOP_ADMIN_PASSWORD_HASH?.trim() || '',
    SPOTPOP_ADMIN_TOTP_SECRET: process.env.SPOTPOP_ADMIN_TOTP_SECRET?.trim() || '',
    SPOTPOP_ADMIN_SYNC_ON_BOOT: parseBool(process.env.SPOTPOP_ADMIN_SYNC_ON_BOOT, false),

    MAINTENANCE_MODE: parseBool(process.env.MAINTENANCE_MODE, false),
    ALLOW_NEW_CLAIMS: parseBool(process.env.ALLOW_NEW_CLAIMS, true),
    ALLOW_REGISTRATIONS: parseBool(process.env.ALLOW_REGISTRATIONS, true),
    MAX_CANVAS_SIZE: parseIntSetting(process.env.MAX_CANVAS_SIZE, 10000, 100),

    MAX_UPLOAD_MB: parseIntSetting(process.env.MAX_UPLOAD_MB, 16, 1),
    MAX_AUDIO_SECONDS: parseIntSetting(process.env.MAX_AUDIO_SECONDS, 15, 1),
    MAX_AUDIO_KB: parseIntSetting(process.env.MAX_AUDIO_KB, 500, 50),

    MAX_SSE_CLIENTS: parseIntSetting(process.env.MAX_SSE_CLIENTS, 500, 10),
    MAX_SSE_PER_IP: parseIntSetting(process.env.MAX_SSE_PER_IP, 8, 1),
    MAX_CONCURRENT_IMAGE_JOBS: parseIntSetting(process.env.MAX_CONCURRENT_IMAGE_JOBS, 4, 1),
    RATE_LIMIT_AUTH_MAX: parseIntSetting(process.env.RATE_LIMIT_AUTH_MAX, 20, 1),
    RATE_LIMIT_UPLOAD_MAX: parseIntSetting(process.env.RATE_LIMIT_UPLOAD_MAX, 30, 1),
    RATE_LIMIT_ORDER_MAX: parseIntSetting(process.env.RATE_LIMIT_ORDER_MAX, 20, 1),

    GEMINI_API_KEY: process.env.GEMINI_API_KEY?.trim() || '',
    SPOTPOP_MODERATION_API_URL: process.env.SPOTPOP_MODERATION_API_URL?.trim() || '',
    SPOTPOP_MODERATION_API_KEY: process.env.SPOTPOP_MODERATION_API_KEY?.trim() || '',
    SPOTPOP_DATA_DIR: process.env.SPOTPOP_DATA_DIR?.trim() || process.cwd(),
    SPOTPOP_UPLOADS_DIR:
      process.env.SPOTPOP_UPLOADS_DIR?.trim() ||
      path.resolve(process.env.SPOTPOP_DATA_DIR?.trim() || process.cwd(), 'uploads'),
    SPOTPOP_BACKUPS_DIR:
      process.env.SPOTPOP_BACKUPS_DIR?.trim() ||
      path.resolve(process.env.SPOTPOP_DATA_DIR?.trim() || process.cwd(), 'backups'),
    SPOTPOP_DB_FILE: process.env.SPOTPOP_DB_FILE?.trim() || '',
  };
}
