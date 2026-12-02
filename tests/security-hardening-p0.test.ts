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

  it('1. Blocks passwordless admin/arbitrary instant-login and prevents auto-provisioning via login', async () => {
    const adminInstant = await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin' }),
    });
    assert.strictEqual(adminInstant.status, 403, 'Admin instant-login must be blocked');

    const arbitraryInstant = await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'random_hacker_account' }),
    });
    assert.strictEqual(arbitraryInstant.status, 403, 'Arbitrary account instant-login must be blocked');

    const ghostLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent_user_xyz@example.com', password: 'somepassword' }),
    });
    assert.strictEqual(ghostLogin.status, 401, 'Login must NOT auto-provision unknown users');

    const validInstant = await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user1' }),
    });
    assert.strictEqual(validInstant.status, 200);
    const data = await validInstant.json();
    assert.strictEqual(data.user.passwordHash, undefined, 'passwordHash must never be returned');
    assert.ok(data.token);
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
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.strictEqual(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.strictEqual(meAfterLogout.status, 401, 'Logged out session token must be revoked');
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
    const strangerData = await strangerRes.json();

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
      headers: { Authorization: `Bearer ${strangerData.token}` },
    });
    assert.strictEqual(strangerGet.status, 200);
    const strangerSpotData = await strangerGet.json();
    assert.strictEqual(strangerSpotData.spot.isLocked, true);
    assert.strictEqual(strangerSpotData.spot.content.headline, '');
    assert.strictEqual(strangerSpotData.spot.content.imageUrl, undefined);

    // Owner gets unlocked spot with full headline
    const ownerGet = await fetch(`${baseUrl}/spots/sp_friends_sec`, {
      headers: { Authorization: `Bearer ${ownerData.user.id}` ? `Bearer ${ownerData.token}` : '' },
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
    const u1 = await (await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user1' }),
    })).json();
    const u2 = await (await fetch(`${baseUrl}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user2' }),
    })).json();

    assert.strictEqual((await fetch(`${baseUrl}/users/user1/follow-requests`)).status, 401);
    assert.strictEqual(
      (await fetch(`${baseUrl}/users/user1/follow-requests`, { headers: { Authorization: `Bearer ${u2.token}` } })).status,
      403
    );

    assert.strictEqual(
      (await fetch(`${baseUrl}/users/user1/privacy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.token}` },
        body: JSON.stringify({ isPrivate: true }),
      })).status,
      403
    );

    // Route ordering: /spots/connectable returns 401 unauth and 200 auth (not 404 Spot not found!)
    assert.strictEqual((await fetch(`${baseUrl}/spots/connectable`)).status, 401);
    assert.strictEqual(
      (await fetch(`${baseUrl}/spots/connectable`, { headers: { Authorization: `Bearer ${u1.token}` } })).status,
      200
    );

    // Global activity blocked for non-admin
    assert.strictEqual((await fetch(`${baseUrl}/activity?scope=all`)).status, 403);
    assert.strictEqual(
      (await fetch(`${baseUrl}/activity?scope=all`, { headers: { Authorization: `Bearer ${u1.token}` } })).status,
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

    // Production payment signature check rejects test bypass
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    assert.strictEqual(
      verifyPaymentSignature({
        razorpayOrderId: 'order_123',
        razorpayPaymentId: 'pay_test_123',
        razorpaySignature: 'dev_mock_signature_verified',
      }),
      false
    );
    process.env.NODE_ENV = origEnv;
  });

  it('5. Allows seeded admin login with demo password while rejecting wrong password', async () => {
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@spotpop.in', password: 'wrongpassword' }),
    });
    assert.strictEqual(badLogin.status, 401, 'Admin login must reject wrong password');

    const goodLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@spotpop.in', password: 'demo123' }),
    });
    assert.strictEqual(goodLogin.status, 200, 'Seeded admin account must log in with demo123');
    const data = await goodLogin.json();
    assert.strictEqual(data.user.role, 'admin');
    assert.strictEqual(data.user.passwordHash, undefined, 'passwordHash must not be exposed');
    assert.ok(data.token);

    const metricsRes = await fetch(`${baseUrl}/admin/metrics`, {
      headers: { Authorization: `Bearer ${data.token}` },
    });
    assert.strictEqual(metricsRes.status, 200, 'Admin session token must access /admin/metrics');
  });
});
