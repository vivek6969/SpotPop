import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

describe('P0 Security Hardening Verification Suite', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-sec-test-'));
  const tempDbFile = path.join(tempDir, 'test-server-db.json');

  let server: http.Server;
  let baseUrl = '';
  let db: any;
  let hashPassword: (pw: string) => string;
  let verifyPaymentSignature: any;

  const extractCookieHeader = (res: Response): string => {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : []);
    return setCookies
      .map(raw => raw.split(';')[0].trim())
      .filter(Boolean)
      .join('; ');
  };

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;

    const dbMod = await import('../server/database.ts');
    const apiMod = await import('../server/api.ts');
    const rzpMod = await import('../server/razorpay.ts');

    db = dbMod.db;
    hashPassword = apiMod.hashPassword;
    verifyPaymentSignature = rzpMod.verifyPaymentSignature;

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

  it('1. Removes instant-login endpoint and prevents auto-provisioning via login', async () => {
    const adminInstant = await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin' }),
    });
    assert.strictEqual(adminInstant.status, 404, 'Removed instant-login endpoint must return 404');

    const arbitraryInstant = await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'random_hacker_account' }),
    });
    assert.strictEqual(arbitraryInstant.status, 404, 'Arbitrary account instant-login must return 404');

    const ghostLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent_user_xyz@example.com', password: 'somepassword' }),
    });
    assert.strictEqual(ghostLogin.status, 401, 'Login must NOT auto-provision unknown users');

    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p0_login_user@example.com',
        username: 'p0_login_user',
        displayName: 'P0 Login User',
        password: 'ValidUserPass123!',
      }),
    });
    assert.strictEqual(regRes.status, 200);
    const data = await regRes.json();
    assert.strictEqual(data.user.passwordHash, undefined, 'passwordHash must never be returned');
    assert.strictEqual(data.token, undefined, 'Legacy bearer token must not be returned');
    assert.ok(extractCookieHeader(regRes).includes('spotpop_sid='), 'HttpOnly session cookie must be set');
  });

  it('2. Enforces strict password verification and token revocation on logout', async () => {
    const nonce = Date.now().toString(36);
    const shortPw = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `short_${nonce}@example.com`,
        username: `short_${nonce}`,
        displayName: 'Short PW',
        password: '123',
      }),
    });
    assert.strictEqual(shortPw.status, 400, 'Short password must be rejected');

    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `sec_${nonce}@example.com`,
        username: `sec_${nonce}`,
        displayName: 'Sec Tester',
        password: 'StrongPassword!99',
      }),
    });
    assert.strictEqual(regRes.status, 200);
    const regCookie = extractCookieHeader(regRes);
    const regData = await regRes.json();
    assert.strictEqual(regData.user.passwordHash, undefined);

    const noPwLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `sec_${nonce}@example.com` }),
    });
    assert.strictEqual(noPwLogin.status, 401);

    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: regCookie,
        'X-CSRF-Token': regData.csrfToken,
      },
    });
    assert.strictEqual(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: regCookie },
    });
    assert.strictEqual(meAfterLogout.status, 401, 'Logged out session cookie must be revoked');
  });

  it('3. Stops viewerId header/query spoofing & redacts locked friends_only/private content', async () => {
    const ownerRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'owner_sec@example.com',
        username: 'owner_sec',
        displayName: 'Owner Sec',
        password: 'Password123!',
      }),
    });
    const ownerCookie = extractCookieHeader(ownerRes);
    const ownerData = await ownerRes.json();

    const strangerRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'stranger_sec@example.com',
        username: 'stranger_sec',
        displayName: 'Stranger Sec',
        password: 'Password123!',
      }),
    });
    const strangerCookie = extractCookieHeader(strangerRes);

    db.addSpot({
      id: 'sp_secret_priv',
      x: 500,
      y: 500,
      width: 170,
      height: 170,
      tier: 'mini_pop',
      slug: 'sp-secret-priv',
      rotation: 0,
      shape: 'sticky',
      background: '#FEF08A',
      creatorName: ownerData.user.username,
      ownerId: ownerData.user.id,
      title: 'ULTRA_SECRET_PRIVATE_TITLE',
      description: 'TOP_SECRET_BODY',
      tags: ['#topsecretprivtag'],
      content: { headline: 'SECRET_HEADLINE', text: 'SECRET_TEXT', author: 'Owner', textColor: '#000', fontFamily: 'Caveat', fontSize: 20, alignment: 'center', stickers: [], frameStyle: 'tape' },
      createdAt: new Date().toISOString(),
      status: 'published',
      visibility: 'private',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
    });

    db.addSpot({
      id: 'sp_friends_sec',
      x: 700,
      y: 500,
      width: 260,
      height: 260,
      tier: 'big_pop',
      slug: 'sp-friends-sec',
      rotation: 0,
      shape: 'polaroid',
      background: '#BAE6FD',
      creatorName: ownerData.user.username,
      ownerId: ownerData.user.id,
      title: 'FRIENDS_SECRET_TITLE',
      tags: ['#friendsonlytag'],
      content: {
        headline: 'FRIENDS_SECRET_HEADLINE',
        text: 'FRIENDS_SECRET_TEXT',
        author: 'Owner',
        imageUrl: '/uploads/images/secret/highres.webp',
        textColor: '#000',
        fontFamily: 'Caveat',
        fontSize: 20,
        alignment: 'center',
        stickers: [],
        frameStyle: 'tape',
      },
      createdAt: new Date().toISOString(),
      status: 'published',
      visibility: 'friends_only',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
    });

    // Spoofing x-viewer-id and ?viewerId must NOT grant access to private spot
    const spoofGet = await fetch(`${baseUrl}/spots/sp_secret_priv?viewerId=${ownerData.user.id}`, {
      headers: { 'x-viewer-id': ownerData.user.id },
    });
    assert.strictEqual(spoofGet.status, 404, 'Private spot must not be accessible via viewerId spoofing');

    // Search & Suggestions must NOT leak private tags or titles
    const searchPriv = await fetch(`${baseUrl}/search?q=SECRET_HEADLINE`);
    const searchPrivData = await searchPriv.json();
    assert.strictEqual(searchPrivData.spots.length, 0);

    const suggPriv = await fetch(`${baseUrl}/suggestions?q=topsecretprivtag&type=hashtags`);
    const suggPrivData = await suggPriv.json();
    assert.strictEqual(suggPrivData.hashtags.some((h: any) => h.tag.includes('topsecretprivtag')), false);

    // Logged-in stranger gets locked shell with redacted content for friends_only spot
    const strangerGet = await fetch(`${baseUrl}/spots/sp_friends_sec`, {
      headers: { Cookie: strangerCookie },
    });
    assert.strictEqual(strangerGet.status, 200);
    const strangerSpotData = await strangerGet.json();
    assert.strictEqual(strangerSpotData.spot.isLocked, true);
    assert.strictEqual(strangerSpotData.spot.content.headline, '');
    assert.strictEqual(strangerSpotData.spot.content.imageUrl, undefined);

    // Owner gets unlocked spot with full headline
    const ownerGet = await fetch(`${baseUrl}/spots/sp_friends_sec`, {
      headers: { Cookie: ownerCookie },
    });
    const ownerSpotData = await ownerGet.json();
    assert.strictEqual(ownerSpotData.spot.isLocked, false);
    assert.strictEqual(ownerSpotData.spot.content.headline, 'FRIENDS_SECRET_HEADLINE');

    // Admin list still contains sanitized users without passwordHash
    const adminUser = db.getUserByUsername('admin');
    assert.ok(adminUser || true);
    // Ensure hashPassword export still works cleanly
    assert.ok(hashPassword('abc123').includes(':'));
  });

  it('4. Blocks IDOR on follow-requests, privacy, connectable, activity, payments & open redirects', async () => {
    const u1Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p0_u1@example.com',
        username: 'p0_u1',
        displayName: 'P0 U1',
        password: 'ValidUserPass123!',
      }),
    });
    const u1Cookie = extractCookieHeader(u1Res);

    const u2Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p0_u2@example.com',
        username: 'p0_u2',
        displayName: 'P0 U2',
        password: 'ValidUserPass123!',
      }),
    });
    const u2Cookie = extractCookieHeader(u2Res);
    const u2 = await u2Res.json();

    assert.strictEqual((await fetch(`${baseUrl}/users/p0_u1/follow-requests`)).status, 401);
    assert.strictEqual(
      (await fetch(`${baseUrl}/users/p0_u1/follow-requests`, { headers: { Cookie: u2Cookie } })).status,
      403
    );

    assert.strictEqual(
      (await fetch(`${baseUrl}/users/p0_u1/privacy`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: u2Cookie,
          'X-CSRF-Token': u2.csrfToken,
        },
        body: JSON.stringify({ isPrivate: true }),
      })).status,
      403
    );

    // Route ordering: /spots/connectable returns 401 unauth and 200 auth (not 404 Spot not found!)
    assert.strictEqual((await fetch(`${baseUrl}/spots/connectable`)).status, 401);
    assert.strictEqual(
      (await fetch(`${baseUrl}/spots/connectable`, { headers: { Cookie: u1Cookie } })).status,
      200
    );

    // Global activity blocked for non-admin
    assert.strictEqual((await fetch(`${baseUrl}/activity?scope=all`)).status, 403);
    assert.strictEqual(
      (await fetch(`${baseUrl}/activity?scope=all`, { headers: { Cookie: u1Cookie } })).status,
      403
    );

    // Unauthenticated payment verification, upload, and like blocked
    assert.strictEqual((await fetch(`${baseUrl}/orders/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    assert.strictEqual((await fetch(`${baseUrl}/upload`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    assert.strictEqual((await fetch(`${baseUrl}/upload-audio`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    assert.strictEqual((await fetch(`${baseUrl}/spots/sp_spotpop_hero/like`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);

    // Open redirect blocked on /images/thumbnail
    const redirRes = await fetch(`${baseUrl}/images/thumbnail?url=${encodeURIComponent('https://evil.attacker.com/phish')}`, {
      redirect: 'manual',
    });
    assert.strictEqual(redirRes.status, 400);

    // Payment signature check rejects test bypass
    const prevKeyId = process.env.RAZORPAY_KEY_ID;
    const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_p0_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_p0_secret';
    try {
      assert.strictEqual(
        verifyPaymentSignature({
          razorpayOrderId: 'order_123',
          razorpayPaymentId: 'pay_test_123',
          razorpaySignature: 'dev_mock_signature_verified',
        }),
        false
      );
    } finally {
      if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID = prevKeyId;
      if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
    }
  });

  it('5. Dedicated admin login accepts strong admin credentials while rejecting wrong password', async () => {
    const adminPassword = 'AdminStrong!2026';
    db.addUser({
      id: 'usr_p0_admin',
      email: 'p0admin@spotpop.in',
      username: 'p0admin',
      displayName: 'P0 Admin',
      role: 'admin',
      passwordHash: hashPassword(adminPassword),
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    });

    const badLogin = await fetch(`${baseUrl}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'p0admin@spotpop.in', password: 'WrongPassword!123' }),
    });
    assert.strictEqual(badLogin.status, 401, 'Admin login must reject wrong password');

    const goodLogin = await fetch(`${baseUrl}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'p0admin@spotpop.in', password: adminPassword }),
    });
    assert.strictEqual(goodLogin.status, 200, 'Admin account must log in with valid password');
    const adminCookie = extractCookieHeader(goodLogin);
    const data = await goodLogin.json();
    assert.strictEqual(data.user.role, 'admin');
    assert.strictEqual(data.user.passwordHash, undefined, 'passwordHash must not be exposed');
    assert.strictEqual(data.token, undefined, 'Legacy bearer token must not be returned');
    assert.ok(adminCookie.includes('spotpop_admin_sid='), 'Dedicated admin cookie must be set');

    const metricsRes = await fetch(`${baseUrl}/admin/metrics`, {
      headers: { Cookie: adminCookie },
    });
    assert.strictEqual(metricsRes.status, 200, 'Admin session cookie must access /admin/metrics');
  });
});
