import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  normalizeSocialHref,
  sanitizeSocialLinks,
  getPopSocialEntries,
} from '../src/utils/socialLinks.ts';

function extractCookieHeader(res: Response): string {
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : []);
  return setCookies
    .map(raw => raw.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

describe('Pop Social Media Links Feature', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-social-links-'));
  const tempDbFile = path.join(tempDir, 'test-social-db.json');

  let server: http.Server;
  let baseUrl = '';
  let vivekCookie = '';
  let vivekCsrf = '';
  let riyaCookie = '';
  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origFetch = globalThis.fetch;

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_social_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_social_secret';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.razorpay.com/v1/orders') {
        return new Response(
          JSON.stringify({ id: `order_rzp_social_${Date.now()}` }),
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

    const vivekReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'vivek@spotpop.in',
        username: 'vivek',
        displayName: 'Vivek',
        password: 'VivekStrongPass123!',
      }),
    });
    assert.equal(vivekReg.status, 200);
    vivekCookie = extractCookieHeader(vivekReg);
    const vivekData = await vivekReg.json();
    vivekCsrf = vivekData.csrfToken;
    assert.ok(vivekCookie && vivekCsrf);

    const riyaReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'riya@spotpop.in',
        username: 'riya',
        displayName: 'Riya',
        password: 'RiyaStrongPass123!',
      }),
    });
    assert.equal(riyaReg.status, 200);
    riyaCookie = extractCookieHeader(riyaReg);
    assert.ok(riyaCookie);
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

  it('1. Normalizes handles, WhatsApp numbers, and domains while blocking unsafe URI schemes', () => {
    assert.equal(normalizeSocialHref('whatsapp', '+91 98765 43210'), 'https://wa.me/919876543210');
    assert.equal(normalizeSocialHref('whatsapp', 'wa.me/919876543210'), 'https://wa.me/919876543210');
    assert.equal(normalizeSocialHref('instagram', '@spotpop.art'), 'https://instagram.com/spotpop.art');
    assert.equal(normalizeSocialHref('facebook', 'SpotPopOfficial'), 'https://facebook.com/SpotPopOfficial');
    assert.equal(normalizeSocialHref('x', '@spotpop_in'), 'https://x.com/spotpop_in');
    assert.equal(normalizeSocialHref('youtube', '@SpotPopChannel'), 'https://youtube.com/@SpotPopChannel');
    assert.equal(normalizeSocialHref('website', 'spotpop.in'), 'https://spotpop.in/');

    // Reject dangerous XSS schemes
    assert.equal(normalizeSocialHref('website', 'javascript:alert(1)'), null);
    assert.equal(normalizeSocialHref('instagram', 'data:text/html,<script>alert(1)</script>'), null);
    assert.equal(normalizeSocialHref('whatsapp', '123'), null);

    const sanitized = sanitizeSocialLinks({
      whatsapp: '+91 98765 43210',
      instagram: '@demo_creator',
      website: 'javascript:alert(1)',
    });
    assert.deepEqual(sanitized, {
      whatsapp: '+91 98765 43210',
      instagram: '@demo_creator',
    });
  });

  it('2. Persists socialLinks on Pop creation & editing and redacts them when spot is locked', async () => {
    const orderRes = await fetch(`${baseUrl}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: vivekCookie,
        'X-CSRF-Token': vivekCsrf,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'vivek',
        spotDraft: {
          shape: 'sticky',
          background: '#FEF08A',
          visibility: 'friends_only',
          socialLinks: {
            whatsapp: '+91 98765 43210',
            instagram: '@vivek_art',
            facebook: 'facebook.com/vivekart',
          },
          content: {
            headline: 'Connect With Me!',
            socialLinks: {
              whatsapp: '+91 98765 43210',
              instagram: '@vivek_art',
              facebook: 'facebook.com/vivekart',
            },
          },
        },
      }),
    });
    assert.equal(orderRes.status, 200);
    const { order } = await orderRes.json();

    const paymentId = `pay_social_${Date.now()}`;
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(`${order.razorpayOrderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await fetch(`${baseUrl}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: vivekCookie,
        'X-CSRF-Token': vivekCsrf,
      },
      body: JSON.stringify({
        orderId: order.id,
        razorpayOrderId: order.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const { spot } = await verifyRes.json();
    const entries = getPopSocialEntries(spot, spot.content);
    assert.equal(entries.length, 3);
    assert.equal(entries[0].href, 'https://wa.me/919876543210');
    assert.equal(entries[1].href, 'https://instagram.com/vivek_art');
    assert.equal(entries[2].href, 'https://facebook.com/vivekart');

    // Anonymous viewer cannot view friends_only spot at all (404)
    const anonSpotRes = await fetch(`${baseUrl}/spots/${spot.id}`);
    assert.equal(anonSpotRes.status, 404);

    // Authenticated non-follower (riya) receives redacted locked spot with NO leaked social links
    const lockedRes = await fetch(`${baseUrl}/spots/${spot.id}`, {
      headers: { Cookie: riyaCookie },
    });
    assert.equal(lockedRes.status, 200);
    const lockedData = await lockedRes.json();
    assert.equal(lockedData.spot.isLocked, true);
    assert.equal(lockedData.spot.socialLinks, undefined);
    assert.equal(lockedData.spot.content.socialLinks, undefined);

    // Owner updates social links via Edit Mode
    const updateRes = await fetch(`${baseUrl}/spots/${spot.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: vivekCookie,
        'X-CSRF-Token': vivekCsrf,
      },
      body: JSON.stringify({
        socialLinks: { instagram: '@updated_vivek' },
        content: { ...spot.content, socialLinks: { instagram: '@updated_vivek' } },
      }),
    });
    assert.equal(updateRes.status, 200);
    const updatedData = await updateRes.json();
    const updatedEntries = getPopSocialEntries(updatedData.spot, updatedData.spot.content);
    assert.equal(updatedEntries.length, 1);
    assert.equal(updatedEntries[0].href, 'https://instagram.com/updated_vivek');
  });
});
