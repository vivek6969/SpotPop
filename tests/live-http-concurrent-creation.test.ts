import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

function extractCookieHeader(res: Response): string {
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : []);
  return setCookies
    .map(raw => raw.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

describe('Live HTTP API Concurrent Pop Creation Pipeline', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-live-http-'));
  const tempDbFile = path.join(tempDir, 'test-live-http-db.json');

  let server: http.Server;
  let baseUrl = '';
  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origFetch = globalThis.fetch;

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_live_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_live_secret';

    let rzpCounter = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.razorpay.com/v1/orders') {
        rzpCounter += 1;
        return new Response(
          JSON.stringify({ id: `order_rzp_live_${Date.now()}_${rzpCounter}` }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const apiMod = await import('../server/api.ts');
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

  it('handles 10 simultaneous HTTP order creation and payment verifications without errors', async () => {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'live_concurrent@example.com',
        username: 'live_concurrent',
        displayName: 'Live Concurrent',
        password: 'ValidUserPass123!',
      }),
    });
    assert.strictEqual(regRes.status, 200);
    const cookie = extractCookieHeader(regRes);
    const regData = await regRes.json();
    const csrfToken = regData.csrfToken as string;
    assert.ok(cookie && csrfToken);

    const orderPromises = Array.from({ length: 10 }).map(async (_, idx) => {
      const tier = idx % 2 === 0 ? 'mini_pop' : 'big_pop';
      const orderRes = await fetch(`${baseUrl}/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          productId: tier,
          creatorName: `LiveTestUser_${idx}`,
          spotDraft: {
            headline: `Live Concurrent Pop #${idx}`,
            shape: 'sticky',
            backgroundColor: '#FFF8E7',
          },
        }),
      });

      const orderData = await orderRes.json();
      assert.strictEqual(orderRes.status, 200, `Order creation must return 200 (error: ${JSON.stringify(orderData)})`);
      assert.ok(orderData.order?.id, 'Order ID must be generated');

      const paymentId = `pay_${Date.now()}_${idx}`;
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
      assert.strictEqual(verifyRes.status, 200, `Verify must return 200 (error: ${JSON.stringify(verifyData)})`);
      assert.ok(verifyData.spot, 'Spot must be created upon verification');
      assert.strictEqual(verifyData.success, true);

      return verifyData.spot;
    });

    const results = await Promise.all(orderPromises);
    assert.strictEqual(results.length, 10, 'All 10 spots must succeed concurrently');

    for (let i = 0; i < results.length; i++) {
      for (let j = i + 1; j < results.length; j++) {
        const a = results[i];
        const b = results[j];
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        const minX = (a.width + b.width) / 2;
        const minY = (a.height + b.height) / 2;
        const collides = dx < minX && dy < minY;
        assert.strictEqual(collides, false, `Live HTTP spots ${a.id} and ${b.id} must not collide`);
      }
    }

    for (const spot of results) {
      await fetch(`${baseUrl}/spots/${spot.id}`, {
        method: 'DELETE',
        headers: {
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
      });
    }
  });
});
