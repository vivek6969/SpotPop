import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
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

describe('Pop Social Media Links Feature', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-social-links-'));
  const tempDbFile = path.join(tempDir, 'test-social-db.json');

  let server: http.Server;
  let baseUrl = '';
  let vivekToken = '';

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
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

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vivek@spotpop.in', password: 'demo123' }),
    });
    const loginData = await loginRes.json();
    vivekToken = loginData.token;
    assert.ok(vivekToken);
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
        Authorization: `Bearer ${vivekToken}`,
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

    const verifyRes = await fetch(`${baseUrl}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${vivekToken}`,
      },
      body: JSON.stringify({
        orderId: order.id,
        razorpayOrderId: order.razorpayOrderId,
        razorpayPaymentId: `pay_social_${Date.now()}`,
        razorpaySignature: 'dev_mock_signature_verified',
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
    const riyaLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'riya@spotpop.in', password: 'demo123' }),
    });
    const riyaData = await riyaLogin.json();
    const lockedRes = await fetch(`${baseUrl}/spots/${spot.id}`, {
      headers: { Authorization: `Bearer ${riyaData.token}` },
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
        Authorization: `Bearer ${vivekToken}`,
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
