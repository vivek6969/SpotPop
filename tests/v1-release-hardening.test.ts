import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { getPhotoFilterStyle } from '../src/utils/photoFilters';

function signWebhook(rawBody: Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

function signPayment(orderId: string, paymentId: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

describe('V1 Release Hardening Regression Suite', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-v1-'));
  const tempDbFile = path.join(tempDir, 'test-v1-db.json');

  let server: http.Server;
  let baseUrl: string;
  let db: typeof import('../server/database').db;
  let hashPassword: typeof import('../server/security').hashPassword;
  let adminCookieName = 'spotpop_admin_sid';
  let userCookieName = 'spotpop_sid';
  const origDbFile = process.env.SPOTPOP_DB_FILE;
  const origWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const origKeyId = process.env.RAZORPAY_KEY_ID;
  const origKeySecret = process.env.RAZORPAY_KEY_SECRET;

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_secret_12345';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key_12345';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_12345';

    const dbMod = await import('../server/database');
    const secMod = await import('../server/security');
    const apiMod = await import('../server/api');
    db = dbMod.db;
    hashPassword = secMod.hashPassword;
    adminCookieName = secMod.ADMIN_COOKIE_NAME;
    userCookieName = secMod.USER_COOKIE_NAME;

    const app = express();
    app.use(express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        if ((req as express.Request).originalUrl?.startsWith('/api/webhooks/razorpay')) {
          (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
        }
      },
    }));
    app.use('/api', apiMod.apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    process.env.SPOTPOP_DB_FILE = origDbFile;
    process.env.RAZORPAY_WEBHOOK_SECRET = origWebhookSecret;
    process.env.RAZORPAY_KEY_ID = origKeyId;
    process.env.RAZORPAY_KEY_SECRET = origKeySecret;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('never leaks totpSecret or passwordHash in /api/admin/auth/me', async () => {
    const adminId = `usr_admin_${Date.now()}`;
    db.addUser({
      id: adminId,
      username: `admin_${Date.now()}`,
      displayName: 'Test Admin',
      email: `admin_${Date.now()}@spotpop.in`,
      passwordHash: hashPassword('Str0ngAdmin!Pass#2026'),
      totpSecret: 'JBSWY3DPEHPK3PXP',
      role: 'admin',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    } as any);

    const rawTok = `tok_${crypto.randomBytes(16).toString('hex')}`;
    const csrf = crypto.randomBytes(16).toString('hex');
    db.createSession({
      tokenHash: crypto.createHash('sha256').update(rawTok).digest('hex'),
      userId: adminId,
      role: 'admin',
      csrfToken: csrf,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    const meRes = await fetch(`${baseUrl}/api/admin/auth/me`, {
      headers: { Cookie: `${adminCookieName}=${rawTok}` },
    });
    assert.strictEqual(meRes.status, 200);
    const meJson = await meRes.json() as any;
    assert.strictEqual(meJson.user.passwordHash, undefined);
    assert.strictEqual(meJson.user.totpSecret, undefined);
  });

  it('enforces strict ownerId over mutable creatorName for private spots & clears likedUserIds on locked spots', () => {
    const nonce = Date.now();
    const ownerId = `usr_owner_${nonce}`;
    const imposterId = `usr_imposter_${nonce}`;

    db.addUser({
      id: ownerId,
      username: `realowner_${nonce}`,
      displayName: 'Real Owner',
      email: `real_${nonce}@example.com`,
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    });
    db.addUser({
      id: imposterId,
      username: `imposter_${nonce}`,
      displayName: 'Imposter',
      email: `imp_${nonce}@example.com`,
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    });

    const privSpotId = `sp_priv_${nonce}`;
    db.addSpot({
      id: privSpotId,
      ownerId,
      creatorName: `imposter_${nonce}`,
      slug: `priv-${nonce}`,
      tier: 'mini_pop',
      x: 500,
      y: 500,
      width: 170,
      height: 170,
      rotation: 0,
      shape: 'sticky',
      background: '#FEF08A',
      visibility: 'private',
      status: 'published',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
      createdAt: new Date().toISOString(),
      content: { headline: 'Secret', text: '', author: '', textColor: '#000', fontFamily: 'Caveat', fontSize: 20, alignment: 'center', stickers: [], frameStyle: 'pin' },
    });

    assert.strictEqual(db.getPublicSpotForViewer(privSpotId, imposterId), null);
    assert.ok(db.getPublicSpotForViewer(privSpotId, ownerId));

    const foSpotId = `sp_fo_${nonce}`;
    db.addSpot({
      id: foSpotId,
      ownerId,
      creatorName: `realowner_${nonce}`,
      slug: `fo-${nonce}`,
      tier: 'mini_pop',
      x: 800,
      y: 800,
      width: 170,
      height: 170,
      rotation: 0,
      shape: 'sticky',
      background: '#FEF08A',
      visibility: 'friends_only',
      likedUserIds: [ownerId],
      status: 'published',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
      createdAt: new Date().toISOString(),
      content: { headline: 'Friends Secret', text: '', author: '', textColor: '#000', fontFamily: 'Caveat', fontSize: 20, alignment: 'center', stickers: [], frameStyle: 'pin' },
    });

    const lockedView = db.getPublicSpotForViewer(foSpotId, imposterId);
    assert.ok(lockedView);
    assert.strictEqual(lockedView.isLocked, true);
    assert.deepStrictEqual(lockedView.likedUserIds, []);
  });

  it('does not leak private activity to pending follow requests', () => {
    const nonce = Date.now();
    const targetUser = `target_${nonce}`;
    const requesterUser = `req_${nonce}`;

    db.addUser({
      id: `usr_${targetUser}`,
      username: targetUser,
      displayName: targetUser,
      email: `${targetUser}@example.com`,
      isPrivate: true,
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    });
    db.addUser({
      id: `usr_${requesterUser}`,
      username: requesterUser,
      displayName: requesterUser,
      email: `${requesterUser}@example.com`,
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    });

    db.followUser(`usr_${requesterUser}`, targetUser);
    db.addActivity({
      id: `act_secret_${nonce}`,
      type: 'claimed',
      spotId: `sp_secret_${nonce}`,
      creatorName: targetUser,
      tier: 'mini_pop',
      message: `${targetUser} claimed a secret pop`,
      timestamp: new Date().toISOString(),
    });

    const feed = db.getPersonalizedActivity(`usr_${requesterUser}`);
    assert.strictEqual(feed.some(a => a.id === `act_secret_${nonce}`), false);
  });

  it('validates Razorpay webhook amount/currency, deduplicates event IDs, handles refund.processed, and blocks refunded order verify', async () => {
    const nonce = Date.now();
    const userId = `usr_pay_${nonce}`;
    db.addUser({
      id: userId,
      username: `payuser_${nonce}`,
      displayName: 'Pay User',
      email: `pay_${nonce}@example.com`,
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    });

    const rawTok = `tok_${crypto.randomBytes(16).toString('hex')}`;
    const csrf = crypto.randomBytes(16).toString('hex');
    db.createSession({
      tokenHash: crypto.createHash('sha256').update(rawTok).digest('hex'),
      userId,
      role: 'user',
      csrfToken: csrf,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    const orderId = `ord_test_${nonce}`;
    const rzpOrderId = `order_rzp_${nonce}`;
    const rzpPaymentId = `pay_rzp_${nonce}`;
    db.addOrder({
      id: orderId,
      userId,
      productId: 'mini_pop',
      amountINR: 29,
      currency: 'INR',
      status: 'pending',
      razorpayOrderId: rzpOrderId,
      spotDraft: {
        creatorName: `payuser_${nonce}`,
        content: {
          headline: 'Paid Pop',
          text: '',
          author: '',
          textColor: '#000',
          fontFamily: 'Caveat',
          fontSize: 20,
          alignment: 'center',
          stickers: [],
          frameStyle: 'pin',
        },
      },
      createdAt: new Date().toISOString(),
    });

    const badAmountBody = Buffer.from(JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: rzpPaymentId, order_id: rzpOrderId, amount: 100, currency: 'INR', status: 'captured' },
        },
      },
    }));
    const badRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(badAmountBody, process.env.RAZORPAY_WEBHOOK_SECRET!),
        'x-razorpay-event-id': `evt_bad_${nonce}`,
      },
      body: badAmountBody,
    });
    assert.strictEqual(badRes.status, 200);
    assert.strictEqual(db.getOrderById(orderId)?.status, 'pending');

    const goodBody = Buffer.from(JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: rzpPaymentId, order_id: rzpOrderId, amount: 2900, currency: 'INR', status: 'captured' },
        },
      },
    }));
    const goodRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(goodBody, process.env.RAZORPAY_WEBHOOK_SECRET!),
        'x-razorpay-event-id': `evt_good_${nonce}`,
      },
      body: goodBody,
    });
    assert.strictEqual(goodRes.status, 200);
    const paidOrder = db.getOrderById(orderId);
    assert.strictEqual(paidOrder?.status, 'paid');
    assert.ok(paidOrder?.allocatedSpotId);

    const dupRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(goodBody, process.env.RAZORPAY_WEBHOOK_SECRET!),
        'x-razorpay-event-id': `evt_good_${nonce}`,
      },
      body: goodBody,
    });
    const dupJson = await dupRes.json() as any;
    assert.strictEqual(dupJson.duplicate, true);

    const refundBody = Buffer.from(JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: { entity: { id: `rfnd_${nonce}`, payment_id: rzpPaymentId } },
        payment: { entity: { id: rzpPaymentId, order_id: rzpOrderId } },
      },
    }));
    const refundRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(refundBody, process.env.RAZORPAY_WEBHOOK_SECRET!),
        'x-razorpay-event-id': `evt_rfnd_${nonce}`,
      },
      body: refundBody,
    });
    assert.strictEqual(refundRes.status, 200);
    assert.strictEqual(db.getOrderById(orderId)?.status, 'refunded');
    assert.strictEqual(db.getSpotByIdOrSlug(paidOrder!.allocatedSpotId!)?.status, 'hidden');

    const verifyRes = await fetch(`${baseUrl}/api/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${userCookieName}=${rawTok}`,
        'x-csrf-token': csrf,
      },
      body: JSON.stringify({
        orderId,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: signPayment(rzpOrderId, rzpPaymentId, process.env.RAZORPAY_KEY_SECRET!),
      }),
    });
    assert.strictEqual(verifyRes.status, 409);
  });

  it('differentiates all RetouchTab hairTint IDs in getPhotoFilterStyle', () => {
    const pink = getPhotoFilterStyle({ hairTint: 'pink' }).filter;
    const cyan = getPhotoFilterStyle({ hairTint: 'cyan' }).filter;
    const purple = getPhotoFilterStyle({ hairTint: 'purple' }).filter;
    const midnight = getPhotoFilterStyle({ hairTint: 'midnight' }).filter;
    assert.notStrictEqual(pink, cyan);
    assert.notStrictEqual(cyan, purple);
    assert.notStrictEqual(purple, midnight);
  });

  it('exposes /api/config and bypasses payment when ACCEPT_PAYMENT=false', async () => {
    const prevAccept = process.env.ACCEPT_PAYMENT;
    process.env.ACCEPT_PAYMENT = 'false';
    try {
      const cfgRes = await fetch(`${baseUrl}/api/config`);
      assert.strictEqual(cfgRes.status, 200);
      const cfg = await cfgRes.json() as any;
      assert.strictEqual(cfg.acceptPayment, false);

      const uid = `usr_bypass_${Date.now()}`;
      db.addUser({
        id: uid,
        username: `bypass_${Date.now()}`,
        displayName: 'Bypass User',
        email: `bypass_${Date.now()}@example.com`,
        role: 'user',
        createdAt: new Date().toISOString(),
        ownedSpotIds: [],
      });
      const tok = `tok_${crypto.randomBytes(16).toString('hex')}`;
      const csrf = crypto.randomBytes(16).toString('hex');
      db.createSession({
        tokenHash: crypto.createHash('sha256').update(tok).digest('hex'),
        userId: uid,
        role: 'user',
        csrfToken: csrf,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });

      const orderRes = await fetch(`${baseUrl}/api/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${userCookieName}=${tok}`,
          'x-csrf-token': csrf,
        },
        body: JSON.stringify({
          productId: 'mini_pop',
          creatorName: 'Bypass User',
          spotDraft: {
            content: { headline: 'Free Test Pop', text: '', author: '', textColor: '#000', fontFamily: 'Caveat', fontSize: 20, alignment: 'center', stickers: [], frameStyle: 'pin' },
          },
        }),
      });
      assert.strictEqual(orderRes.status, 200);
      const orderJson = await orderRes.json() as any;
      assert.strictEqual(orderJson.bypassPayment, true);
      assert.strictEqual(orderJson.order.status, 'paid');
      assert.ok(orderJson.spot?.id);
    } finally {
      process.env.ACCEPT_PAYMENT = prevAccept;
    }
  });

  it('separates CloudflareR2StorageProvider from local disk and never falls back silently on R2 error', async () => {
    const { createStorageProvider, CloudflareR2StorageProvider, LocalStorageProvider } = await import('../server/storage');
    const prevEnv = {
      R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
      R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
      SPOTPOP_UPLOADS_DIR: process.env.SPOTPOP_UPLOADS_DIR,
    };

    const isolatedUploads = path.join(tempDir, 'r2-should-not-create');
    process.env.SPOTPOP_UPLOADS_DIR = isolatedUploads;
    process.env.R2_ACCOUNT_ID = 'acct_test';
    process.env.R2_ACCESS_KEY_ID = 'key_test';
    process.env.R2_SECRET_ACCESS_KEY = 'secret_test';
    process.env.R2_BUCKET_NAME = 'spotpop-test';
    process.env.R2_PUBLIC_URL = 'https://cdn.spotpop.in';

    const origFetch = globalThis.fetch;
    try {
      const r2Provider = createStorageProvider();
      assert.ok(r2Provider instanceof CloudflareR2StorageProvider);
      assert.strictEqual(fs.existsSync(isolatedUploads), false, 'R2 init must NOT create local uploads dir');

      // Mock R2 failure: must reject explicitly, never silently fall back to local disk
      globalThis.fetch = (async () => new Response('R2 Down', { status: 503 })) as typeof fetch;
      await assert.rejects(
        () => r2Provider.save('abc/preview.webp', Buffer.from('test'), 'image/webp'),
        /Cloudflare R2 PUT failed \(503\)/
      );
      assert.strictEqual(fs.existsSync(isolatedUploads), false, 'R2 failure must NOT write to local disk');

      // Mock R2 success for save/get/exists/delete
      globalThis.fetch = (async (_url: any, init?: RequestInit) => {
        const m = (init?.method || 'GET').toUpperCase();
        if (m === 'PUT') return new Response(null, { status: 200 });
        if (m === 'GET') return new Response(Buffer.from('hello-r2'), { status: 200 });
        if (m === 'HEAD') return new Response(null, { status: 200 });
        if (m === 'DELETE') return new Response(null, { status: 204 });
        return new Response('', { status: 404 });
      }) as typeof fetch;

      const url = await r2Provider.save('abc/preview.webp', Buffer.from('hello-r2'), 'image/webp');
      assert.strictEqual(url, 'https://cdn.spotpop.in/abc/preview.webp');
      assert.strictEqual((await r2Provider.get('abc/preview.webp'))?.toString(), 'hello-r2');
      assert.strictEqual(await r2Provider.exists('abc/preview.webp'), true);
      assert.strictEqual(await r2Provider.delete('abc/preview.webp'), true);

      // Without R2 credentials, LocalStorageProvider uses configurable SPOTPOP_UPLOADS_DIR
      delete process.env.R2_ACCOUNT_ID;
      const localProvider = createStorageProvider();
      assert.ok(localProvider instanceof LocalStorageProvider);
      const localUrl = await localProvider.save('xyz/thumb.webp', Buffer.from('local-bytes'), 'image/webp');
      assert.strictEqual(localUrl, '/uploads/images/xyz/thumb.webp');
      assert.strictEqual((await localProvider.get('xyz/thumb.webp'))?.toString(), 'local-bytes');
      assert.strictEqual(await localProvider.delete('xyz/thumb.webp'), true);
    } finally {
      globalThis.fetch = origFetch;
      Object.assign(process.env, prevEnv);
      if (prevEnv.R2_ACCOUNT_ID === undefined) delete process.env.R2_ACCOUNT_ID;
      if (prevEnv.R2_ACCESS_KEY_ID === undefined) delete process.env.R2_ACCESS_KEY_ID;
      if (prevEnv.R2_SECRET_ACCESS_KEY === undefined) delete process.env.R2_SECRET_ACCESS_KEY;
      if (prevEnv.R2_BUCKET_NAME === undefined) delete process.env.R2_BUCKET_NAME;
      if (prevEnv.R2_PUBLIC_URL === undefined) delete process.env.R2_PUBLIC_URL;
      if (prevEnv.SPOTPOP_UPLOADS_DIR === undefined) delete process.env.SPOTPOP_UPLOADS_DIR;
    }
  });
});
