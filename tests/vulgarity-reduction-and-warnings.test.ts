import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { checkAndSoftenVulgarity } from '../src/utils/vulgarityFilter.ts';

function extractCookieHeader(res: Response): string {
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : []);
  return setCookies
    .map(raw => raw.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

describe('Vulgarity Reduction, Soft-Masking & Warnings Protocol', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-vulgarity-'));
  const tempDbFile = path.join(tempDir, 'test-vulgarity-db.json');

  let server: http.Server;
  let baseUrl = '';
  let db: any;
  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origFetch = globalThis.fetch;

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_vulg_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_vulg_secret';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.razorpay.com/v1/orders') {
        return new Response(
          JSON.stringify({ id: `order_rzp_vulg_${Date.now()}` }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const dbMod = await import('../server/database.ts');
    const apiMod = await import('../server/api.ts');
    db = dbMod.db;

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use('/api', apiMod.apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });

    db.addSpot({
      id: 'sp_vulg_seed',
      x: 300,
      y: 300,
      width: 170,
      height: 170,
      tier: 'mini_pop',
      slug: 'sp-vulg-seed',
      rotation: 0,
      shape: 'sticky',
      background: '#FEF08A',
      creatorName: 'seed_creator',
      ownerId: 'usr_seed',
      content: {
        headline: 'Seed Spot',
        text: 'Clean seed spot',
        author: 'seed_creator',
        textColor: '#000',
        fontFamily: 'Inter',
        fontSize: 18,
        alignment: 'center',
        stickers: [],
        frameStyle: 'tape',
      },
      createdAt: new Date().toISOString(),
      status: 'published',
      visibility: 'public',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
    });
  });

  after(async () => {
    globalThis.fetch = origFetch;
    if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = prevKeyId;
    if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  async function registerUser(username: string) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `${username}@example.com`,
        username,
        displayName: username,
        password: 'ValidUserPass123!',
      }),
    });
    assert.strictEqual(res.status, 200);
    const cookie = extractCookieHeader(res);
    const data = await res.json();
    return { cookie, csrfToken: data.csrfToken as string, user: data.user };
  }

  it('1. Unit Test: Vulgarity detection, soft masking, casing preservation and false-positive immunity', () => {
    const fCheck = checkAndSoftenVulgarity('This is fucking wild');
    assert.strictEqual(fCheck.hasVulgarity, true);
    assert.strictEqual(fCheck.cleanText, 'This is f*****g wild');
    assert.ok(fCheck.warningMessage?.includes('softened'));

    const multiCheck = checkAndSoftenVulgarity('What the fuck is this bullshit and bitching?');
    assert.strictEqual(multiCheck.hasVulgarity, true);
    assert.strictEqual(multiCheck.cleanText, 'What the f**k is this b******t and b******g?');

    const caseCheck = checkAndSoftenVulgarity('HOLY SHIT, Fuck you Asshole!');
    assert.strictEqual(caseCheck.cleanText, 'HOLY S**T, F**k you A*****e!');

    const cleanSentence = 'The classic assistant assumed the grass was green at Dickens basement conference.';
    const fpCheck = checkAndSoftenVulgarity(cleanSentence);
    assert.strictEqual(fpCheck.hasVulgarity, false);
    assert.strictEqual(fpCheck.cleanText, cleanSentence);
  });

  it('2. Comments API: Softens vulgar language in comments without blocking the user', async () => {
    const { cookie, csrfToken } = await registerUser('vulg_u1');

    const spotsRes = await fetch(`${baseUrl}/spots?limit=1`);
    const { spots } = await spotsRes.json();
    const targetSpot = spots[0];

    const commentRes = await fetch(`${baseUrl}/spots/${targetSpot.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        text: 'This spot is fucking awesome and holy shit!',
      }),
    });
    const commentData = await commentRes.json();

    assert.strictEqual(commentRes.status, 200, 'Comment must succeed rather than being hard blocked');
    assert.strictEqual(commentData.success, true);
    assert.strictEqual(commentData.comment.text, 'This spot is f*****g awesome and holy s**t!');
    assert.ok(commentData.warningMessage?.includes('softened'));
  });

  it('3. Pop Creation: Softens vulgar words in headline & description while allowing spot creation', async () => {
    const { cookie, csrfToken } = await registerUser('vulg_u2');

    const orderRes = await fetch(`${baseUrl}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'vulg_u2',
        spotDraft: {
          headline: 'My fucking cool pop',
          description: 'Holy shit what a crazy story',
          content: {
            headline: 'My fucking cool pop',
            text: 'Just testing this bitching artwork',
            description: 'Holy shit what a crazy story',
          },
        },
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200);

    const paymentId = `pay_vulg_${Date.now()}`;
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(`${orderData.order.razorpayOrderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await fetch(`${baseUrl}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
      }),
    });
    const verifyData = await verifyRes.json();
    assert.strictEqual(verifyRes.status, 200, 'Pop creation must succeed without blocking user');
    const spot = verifyData.spot;

    assert.strictEqual(spot.content.headline, 'My f*****g cool pop');
    assert.strictEqual(spot.content.text, 'Just testing this b******g artwork');
    assert.strictEqual(spot.description, 'Holy s**t what a crazy story');
  });

  it('4. User Profile Updates: Softens vulgar words in creator bio', async () => {
    const { cookie, csrfToken } = await registerUser('vulg_u3');

    const updateRes = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        bio: 'I make badass and fucking cool music for everyone.',
      }),
    });
    const updateData = await updateRes.json();
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(updateData.user.bio, 'I make badass and f*****g cool music for everyone.');
  });
});
