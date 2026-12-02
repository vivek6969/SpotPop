import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  validatePasswordStrength,
  verifyTotp,
  isSafeMediaUrl,
  isSafeWebsiteUrl,
  hashPassword,
  USER_COOKIE_NAME,
  ADMIN_COOKIE_NAME,
  CSRF_COOKIE_NAME,
} from '../server/security.ts';

function generateTotpForTest(secretBase32: string, stepOffset = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = secretBase32.toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = alphabet.indexOf(cleaned[i]);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const step = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const dynOffset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[dynOffset] & 0x7f) << 24) |
    ((hmac[dynOffset + 1] & 0xff) << 16) |
    ((hmac[dynOffset + 2] & 0xff) << 8) |
    (hmac[dynOffset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

function extractCookies(res: Response): Record<string, string> {
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : []);
  const jar: Record<string, string> = {};
  for (const raw of setCookies) {
    const firstPart = raw.split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      jar[name] = val;
    }
  }
  return jar;
}

function formatCookieHeader(jar: Record<string, string>): string {
  return Object.entries(jar)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

describe('Production Security Hardening Suite', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-prod-sec-'));
  const tempDbFile = path.join(tempDir, 'test-prod-sec-db.json');

  let server: http.Server;
  let baseUrl = '';
  let db: any;

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    const dbMod = await import('../server/database.ts');
    const apiMod = await import('../server/api.ts');
    db = dbMod.db;

    const app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '10mb' }));
    app.use('/api', apiMod.apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  it('1. validatePasswordStrength enforces user/admin length, complexity, and weak password rejection', () => {
    // Standard user: >= 10 chars
    assert.equal(validatePasswordStrength('short123', false).valid, false);
    assert.equal(validatePasswordStrength('123456789', false).valid, false);
    assert.equal(validatePasswordStrength('ValidUserPass12', false).valid, true);

    // Weak passwords rejected
    assert.equal(validatePasswordStrength('demo123', false).valid, false);
    assert.equal(validatePasswordStrength('password123', false).valid, false);
    assert.equal(validatePasswordStrength('admin123', true).valid, false);

    // Admin: >= 14 chars + uppercase + lowercase + digit + special char
    assert.equal(validatePasswordStrength('AdminPass123!', true).valid, false); // 13 chars
    assert.equal(validatePasswordStrength('adminpass12345!', true).valid, false); // missing uppercase
    assert.equal(validatePasswordStrength('ADMINPASS12345!', true).valid, false); // missing lowercase
    assert.equal(validatePasswordStrength('AdminPassword!!', true).valid, false); // missing digit
    assert.equal(validatePasswordStrength('AdminPassword12', true).valid, false); // missing special char
    assert.equal(validatePasswordStrength('AdminStrong!2026', true).valid, true);
  });

  it('2. verifyTotp validates 6-digit RFC 6238 TOTP and rejects invalid codes', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const validCode = generateTotpForTest(secret, 0);
    const prevStepCode = generateTotpForTest(secret, -1);

    assert.equal(verifyTotp(secret, validCode), true);
    assert.equal(verifyTotp(secret, prevStepCode), true);
    assert.equal(verifyTotp(secret, '000000'), false);
    assert.equal(verifyTotp(secret, '12345'), false);
    assert.equal(verifyTotp(secret, 'abcdef'), false);
    assert.equal(verifyTotp('', validCode), false);
  });

  it('3. isSafeMediaUrl and isSafeWebsiteUrl reject javascript:, data:, and http:// media', () => {
    // Media URLs: https:// or /uploads/ only
    assert.equal(isSafeMediaUrl('https://cdn.spotpop.in/img.webp'), true);
    assert.equal(isSafeMediaUrl('/uploads/abc123.webp'), true);
    assert.equal(isSafeMediaUrl('http://cdn.spotpop.in/img.webp'), false);
    assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
    assert.equal(isSafeMediaUrl('data:image/png;base64,iVBORw0KGgo='), false);
    assert.equal(isSafeMediaUrl('/uploads/../secret.json'), false);
    assert.equal(isSafeMediaUrl('//evil.com/img.png'), false);

    // Website URLs: https:// or http:// only
    assert.equal(isSafeWebsiteUrl('https://spotpop.in'), true);
    assert.equal(isSafeWebsiteUrl('http://example.com'), true);
    assert.equal(isSafeWebsiteUrl('javascript:alert(1)'), false);
    assert.equal(isSafeWebsiteUrl('data:text/html,<script>alert(1)</script>'), false);
  });

  it('4. Cookie + CSRF enforcement on /api/auth/register, /api/auth/login, /api/auth/logout, and /api/creators/me', async () => {
    // Fetch initial CSRF cookie
    const csrfRes = await fetch(`${baseUrl}/auth/csrf`);
    assert.equal(csrfRes.status, 200);
    const csrfData = await csrfRes.json() as { csrfToken: string };
    const csrfCookies = extractCookies(csrfRes);
    assert.ok(csrfCookies[CSRF_COOKIE_NAME], 'CSRF cookie must be set');
    assert.ok(csrfData.csrfToken, 'CSRF token must be returned');

    const regPayload = {
      email: 'hardening_user@example.com',
      username: 'hardening_user',
      displayName: 'Hardening User',
      password: 'HardeningUser!2026',
    };

    // Register with CSRF cookie but WITHOUT X-CSRF-Token header -> 403
    const regNoCsrf = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(csrfCookies),
      },
      body: JSON.stringify(regPayload),
    });
    assert.equal(regNoCsrf.status, 403, 'POST /auth/register without X-CSRF-Token must be rejected');

    // Register WITH X-CSRF-Token header -> 200 + HttpOnly cookie
    const regOk = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(csrfCookies),
        'X-CSRF-Token': csrfData.csrfToken,
      },
      body: JSON.stringify(regPayload),
    });
    assert.equal(regOk.status, 200);
    const regOkBody = await regOk.json() as any;
    assert.equal(regOkBody.token, undefined, 'Legacy bearer token must not be returned');
    assert.ok(regOkBody.csrfToken, 'Response must include csrfToken');
    const regCookies = extractCookies(regOk);
    assert.ok(regCookies[USER_COOKIE_NAME], 'HttpOnly user session cookie must be set');

    // PUT /api/creators/me WITHOUT X-CSRF-Token -> 403
    const patchNoCsrf = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(regCookies),
      },
      body: JSON.stringify({ bio: 'Updated without CSRF' }),
    });
    assert.equal(patchNoCsrf.status, 403, 'PUT /creators/me without X-CSRF-Token must be rejected');

    // PUT /api/creators/me WITH X-CSRF-Token -> 200
    const patchOk = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(regCookies),
        'X-CSRF-Token': regOkBody.csrfToken,
      },
      body: JSON.stringify({ bio: 'Updated with CSRF' }),
    });
    assert.equal(patchOk.status, 200);

    // POST /api/auth/logout WITHOUT X-CSRF-Token -> 403
    const logoutNoCsrf = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: formatCookieHeader(regCookies),
      },
    });
    assert.equal(logoutNoCsrf.status, 403, 'POST /auth/logout without X-CSRF-Token must be rejected');

    // POST /api/auth/logout WITH X-CSRF-Token -> 200
    const logoutOk = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: formatCookieHeader(regCookies),
        'X-CSRF-Token': regOkBody.csrfToken,
      },
    });
    assert.equal(logoutOk.status, 200);

    // POST /api/auth/login with CSRF cookie but WITHOUT X-CSRF-Token -> 403
    const loginNoCsrf = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(csrfCookies),
      },
      body: JSON.stringify({ email: regPayload.email, password: regPayload.password }),
    });
    assert.equal(loginNoCsrf.status, 403, 'POST /auth/login without X-CSRF-Token must be rejected');

    // POST /api/auth/login WITH X-CSRF-Token -> 200
    const loginOk = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(csrfCookies),
        'X-CSRF-Token': csrfData.csrfToken,
      },
      body: JSON.stringify({ email: regPayload.email, password: regPayload.password }),
    });
    assert.equal(loginOk.status, 200);
  });

  it('5. Dedicated Admin Auth isolation, brute-force lockout (429), and audit logging', async () => {
    const adminPassword = 'AdminStrong!2026';
    const adminUser = {
      id: 'usr_sec_admin_1',
      email: 'secadmin@spotpop.in',
      username: 'secadmin',
      displayName: 'Security Admin',
      role: 'admin' as const,
      passwordHash: hashPassword(adminPassword),
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    };
    db.addUser(adminUser);

    // 5a. Regular /api/auth/login for an admin user must NOT grant access to /api/admin/*
    const regularLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminUser.email, password: adminPassword }),
    });
    assert.equal(regularLogin.status, 200);
    const regularCookies = extractCookies(regularLogin);
    assert.ok(regularCookies[USER_COOKIE_NAME], 'Regular login sets user cookie only');
    assert.equal(regularCookies[ADMIN_COOKIE_NAME], undefined, 'Regular login must NOT set admin cookie');

    const adminViaUserCookie = await fetch(`${baseUrl}/admin/audit-logs`, {
      headers: { Cookie: formatCookieHeader(regularCookies) },
    });
    assert.ok(
      adminViaUserCookie.status === 401 || adminViaUserCookie.status === 403,
      `Regular user session must not access /api/admin/*, got ${adminViaUserCookie.status}`
    );

    // 5b. Brute-force lockout on /api/admin/auth/login triggers 429 after 5 failed attempts
    for (let i = 1; i <= 4; i++) {
      const failRes = await fetch(`${baseUrl}/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'secadmin_lock_target', password: 'WrongPassword!123' }),
      });
      assert.equal(failRes.status, 401, `Attempt ${i} should return 401`);
    }
    const fifthFail = await fetch(`${baseUrl}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'secadmin_lock_target', password: 'WrongPassword!123' }),
    });
    assert.equal(fifthFail.status, 429, '5th failed admin login attempt must trigger 429 lockout');
    assert.ok(fifthFail.headers.get('retry-after'), '429 response must include Retry-After header');

    // 5c. Valid /api/admin/auth/login grants admin cookie + isAdminSession
    const adminLogin = await fetch(`${baseUrl}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: adminUser.username, password: adminPassword }),
    });
    assert.equal(adminLogin.status, 200);
    const adminLoginBody = await adminLogin.json() as any;
    const adminCookies = extractCookies(adminLogin);
    assert.ok(adminCookies[ADMIN_COOKIE_NAME], 'Admin login must set dedicated admin cookie');
    assert.ok(adminLoginBody.csrfToken, 'Admin login must return csrfToken');

    const adminMe = await fetch(`${baseUrl}/admin/auth/me`, {
      headers: { Cookie: formatCookieHeader(adminCookies) },
    });
    assert.equal(adminMe.status, 200);
    const adminMeBody = await adminMe.json() as any;
    assert.equal(adminMeBody.authenticated, true);
    assert.equal(adminMeBody.user.username, 'secadmin');

    // Perform an admin action (create a user) to verify audit logging
    const createRes = await fetch(`${baseUrl}/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: formatCookieHeader(adminCookies),
        'X-CSRF-Token': adminLoginBody.csrfToken,
      },
      body: JSON.stringify({
        email: 'audited_user@example.com',
        username: 'audited_user',
        displayName: 'Audited User',
        password: 'AuditedUser!2026',
        role: 'user',
      }),
    });
    assert.equal(createRes.status, 200);

    // 5d. GET /api/admin/audit-logs records failed logins, admin login success, and admin actions
    const auditRes = await fetch(`${baseUrl}/admin/audit-logs`, {
      headers: { Cookie: formatCookieHeader(adminCookies) },
    });
    assert.equal(auditRes.status, 200);
    const auditBody = await auditRes.json() as { logs: Array<{ action: string; actorUsername?: string }> };
    assert.ok(Array.isArray(auditBody.logs), 'Audit logs must be an array');
    assert.ok(auditBody.logs.some(l => l.action === 'admin_login_failed'), 'Must record failed admin logins');
    assert.ok(
      auditBody.logs.some(l => l.action === 'admin_login_success' && l.actorUsername === 'secadmin'),
      'Must record successful admin login'
    );
    assert.ok(
      auditBody.logs.some(l => l.action === 'admin_user_create' && l.actorUsername === 'secadmin'),
      'Must record admin user creation action'
    );
  });
});
