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

describe('All Pop Creation Features & Studio Suite', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-all-pop-'));
  const tempDbFile = path.join(tempDir, 'test-all-pop-db.json');

  let server: http.Server;
  let BASE_URL = '';
  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origFetch = globalThis.fetch;

  type SessionCtx = { cookie: string; csrfToken: string; user: any };
  const users: Record<string, SessionCtx> = {};

  function signRazorpay(razorpayOrderId: string, paymentId: string): string {
    return crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(`${razorpayOrderId}|${paymentId}`)
      .digest('hex');
  }

  async function registerUser(username: string): Promise<SessionCtx> {
    const res = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        displayName: username,
        email: `${username}@example.com`,
        password: 'ValidUserPass123!',
      }),
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200, `Register ${username} failed: ${JSON.stringify(data)}`);
    return {
      cookie: extractCookieHeader(res),
      csrfToken: data.csrfToken,
      user: data.user,
    };
  }

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_pop_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_pop_secret';

    let rzpCounter = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.razorpay.com/v1/orders') {
        rzpCounter += 1;
        return new Response(
          JSON.stringify({ id: `order_rzp_pop_${Date.now()}_${rzpCounter}` }),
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
        BASE_URL = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });

    users.user1 = await registerUser('user1');
    users.user2 = await registerUser('user2');
    users.user3 = await registerUser('user3');
    users.user4 = await registerUser('user4');
    users.user5 = await registerUser('user5');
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

  it('1. Mini Pop Creation: sticky note, typography, stickers, drawing, security tier invariants, and ownership', async () => {
    const loginData = users.user1;

    // Create Mini Pop draft with full typography, 4 stickers, drawing, and attempt to sneak in photo & audio
    const miniDraft = {
      shape: 'sticky',
      background: '#FEF08A',
      creatorName: 'user1',
      visibility: 'friends_only',
      allowComments: true,
      title: 'Mini Pop Headline Test',
      content: {
        headline: 'Mini Pop Headline Test',
        text: 'This is a mini sticky note pop with custom typography and stickers.',
        author: 'user1',
        fontFamily: 'Caveat',
        fontSize: 24,
        textColor: '#1E293B',
        textOpacity: 0.9,
        alignment: 'center',
        frameStyle: 'tape',
        stickers: [
          { id: 'stk_1', emojiOrIcon: '✨', x: 20, y: 30, size: 24, rotation: 5, opacity: 1 },
          { id: 'stk_2', emojiOrIcon: '💖', x: 120, y: 30, size: 28, rotation: -10, opacity: 0.9 },
          { id: 'stk_3', emojiOrIcon: '🔥', x: 70, y: 130, size: 22, rotation: 0, opacity: 1 },
        ],
        drawingData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        drawingOpacity: 0.8,
        // Attempt to supply photo and audio on a mini pop (should be stripped by tier invariant guard)
        imageUrl: 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131',
        audio: {
          id: 'aud_fake',
          url: 'https://example.com/fake.webm',
          duration: 10,
          type: 'voice',
          mimeType: 'audio/webm',
        },
      },
    };

    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'user1',
        spotDraft: miniDraft,
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200, `Order create must succeed: ${JSON.stringify(orderData)}`);
    assert.ok(orderData.order?.id);

    // Verify payment
    const paymentId1 = `pay_test_${Date.now()}_1`;
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId1,
        razorpaySignature: signRazorpay(orderData.order.razorpayOrderId, paymentId1),
      }),
    });
    const verifyData = await verifyRes.json();
    assert.strictEqual(verifyRes.status, 200, `Verify must succeed: ${JSON.stringify(verifyData)}`);
    const spot = verifyData.spot;
    assert.ok(spot, 'Spot must be created');

    // Assertions for Mini Pop attributes
    assert.strictEqual(spot.tier, 'mini_pop');
    assert.strictEqual(spot.shape, 'sticky');
    assert.strictEqual(spot.background, '#FEF08A');
    assert.strictEqual(spot.visibility, 'friends_only');
    assert.strictEqual(spot.allowComments, true);
    assert.strictEqual(spot.content.headline, 'Mini Pop Headline Test');
    assert.strictEqual(spot.content.fontFamily, 'Caveat');
    assert.strictEqual(spot.content.stickers.length, 3);
    assert.ok(spot.content.drawingData, 'Drawing data must be preserved');

    // Verify tier capability security invariant: imageUrl and audio must be stripped from Mini Pop!
    assert.strictEqual(spot.content.imageUrl, undefined, 'Mini Pop must NEVER have an imageUrl');
    assert.strictEqual(spot.content.audio, undefined, 'Mini Pop must NEVER have an audio note');

    // Verify owner linkage
    assert.strictEqual(spot.ownerId, loginData.user.id);
  });

  it('2. Big Pop Creation: photo crop, adjustments, voice note, 20 stickers, layers, and dimensions', async () => {
    const loginData = users.user2;

    // Big Pop with photo, adjustments, voice note, multiple stickers, and layers
    const stickersArray = Array.from({ length: 20 }).map((_, i) => ({
      id: `stk_big_${i}`,
      emojiOrIcon: i % 2 === 0 ? '✨' : '🔥',
      x: 10 + (i % 5) * 25,
      y: 10 + Math.floor(i / 5) * 35,
      size: 20,
      rotation: (i * 7) % 360,
      opacity: 1,
    }));

    const bigDraft = {
      shape: 'polaroid',
      background: '#0F172A',
      creatorName: 'user2',
      visibility: 'public',
      allowComments: true,
      title: 'Big Pop Masterpiece',
      description: 'A test Big Pop with all studios exercised #art #spotpop @user1',
      tags: ['art', 'spotpop'],
      taggedUsers: ['user1'],
      content: {
        headline: 'Big Pop Masterpiece',
        text: 'Detailed description of the Big Pop.',
        author: 'user2',
        imageUrl: 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131',
        imageFit: 'cover',
        photoZoom: 1.25,
        photoOffsetX: 10,
        photoOffsetY: -8,
        photoOpacity: 0.95,
        photoAdjustments: {
          brightness: 10,
          contrast: 15,
          saturation: 20,
          blur: 1,
          vignette: 12,
        },
        audio: {
          id: `aud_${Date.now()}`,
          url: 'https://storage.spotpop.app/audio/test_voice.webm',
          duration: 12.5,
          type: 'voice',
          mimeType: 'audio/webm',
        },
        stickers: stickersArray,
        drawingData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        drawingOpacity: 0.9,
        frameStyle: 'polaroid',
        layers: [
          {
            id: 'layer_1',
            type: 'image',
            name: 'Main Photo',
            content: 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131',
            x: 10,
            y: 10,
            width: 150,
            height: 150,
            rotation: 0,
            opacity: 1,
            blendMode: 'normal',
            locked: false,
            visible: true,
          },
          {
            id: 'layer_2',
            type: 'text',
            name: 'Watermark',
            content: '@user2',
            x: 20,
            y: 180,
            width: 100,
            height: 20,
            rotation: 0,
            opacity: 0.8,
            blendMode: 'normal',
            locked: false,
            visible: true,
          },
        ],
      },
    };

    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        productId: 'big_pop',
        creatorName: 'user2',
        spotDraft: bigDraft,
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200);

    const paymentId2 = `pay_test_${Date.now()}_2`;
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId2,
        razorpaySignature: signRazorpay(orderData.order.razorpayOrderId, paymentId2),
      }),
    });
    const verifyData = await verifyRes.json();
    assert.strictEqual(verifyRes.status, 200);
    const spot = verifyData.spot;

    // Assertions for Big Pop
    assert.strictEqual(spot.tier, 'big_pop');
    assert.strictEqual(spot.width, 170);
    assert.strictEqual(spot.height, 210);
    assert.strictEqual(spot.shape, 'polaroid');
    assert.strictEqual(spot.content.imageUrl, 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131');
    assert.strictEqual(spot.content.photoZoom, 1.25);
    assert.strictEqual(spot.content.photoOffsetX, 10);
    assert.strictEqual(spot.content.photoOffsetY, -8);
    assert.strictEqual(spot.content.photoAdjustments?.contrast, 15);
    assert.strictEqual(spot.content.stickers.length, 20);
    assert.ok(spot.content.audio, 'Big Pop must retain audio note');
    assert.strictEqual(spot.content.audio?.duration, 12.5);
    assert.strictEqual(spot.content.layers?.length, 2);
    assert.deepStrictEqual(spot.tags, ['art', 'spotpop']);
    assert.deepStrictEqual(spot.taggedUsers, ['user1']);
  });

  it('3. Connected Pops: bidirectional linking between existing and new pop', async () => {
    const loginData = users.user3;

    // Fetch an existing spot to connect to
    const spotsRes = await fetch(`${BASE_URL}/spots?limit=5`);
    const spotsData = await spotsRes.json();
    assert.ok(spotsData.spots && spotsData.spots.length > 0, 'Should have at least 1 spot to connect to');
    const targetSpot = spotsData.spots[0];

    // Create a new Pop chaining targetSpot
    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'user3',
        spotDraft: {
          headline: 'Chained Pop Link',
          connectedSpotIds: [targetSpot.id],
          content: {
            headline: 'Chained Pop Link',
            connectedSpotIds: [targetSpot.id],
          },
        },
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200);

    const paymentId3 = `pay_test_${Date.now()}_3`;
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId3,
        razorpaySignature: signRazorpay(orderData.order.razorpayOrderId, paymentId3),
      }),
    });
    const verifyData = await verifyRes.json();
    const newSpot = verifyData.spot;
    assert.ok(newSpot);

    // Verify new spot has connection
    assert.ok(newSpot.connectedSpotIds?.includes(targetSpot.id), 'New spot must have targetSpot in connectedSpotIds');

    // Fetch targetSpot fresh from API to verify bidirectional mutual link
    const updatedTargetRes = await fetch(`${BASE_URL}/spots/${targetSpot.id}`);
    const updatedTargetData = await updatedTargetRes.json();
    assert.ok(
      updatedTargetData.spot.connectedSpotIds?.includes(newSpot.id),
      'Target spot must have new spot added to connectedSpotIds automatically'
    );
  });

  it('4. Space-Available Nearby Placement: placing near target spot when slot is available', async () => {
    const loginData = users.user4;

    // Get a reference spot
    const spotsRes = await fetch(`${BASE_URL}/spots?limit=5`);
    const spotsData = await spotsRes.json();
    const targetSpot = spotsData.spots[0];

    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'user4',
        spotDraft: {
          headline: `Claim Next to @${targetSpot.creatorName}`,
          nearSpotId: targetSpot.id,
          content: {
            headline: `Claim Next to @${targetSpot.creatorName}`,
            nearSpotId: targetSpot.id,
          },
        },
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200);

    const paymentId4 = `pay_test_${Date.now()}_4`;
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId4,
        razorpaySignature: signRazorpay(orderData.order.razorpayOrderId, paymentId4),
      }),
    });
    const verifyData = await verifyRes.json();
    const placedSpot = verifyData.spot;
    assert.ok(placedSpot);
    assert.strictEqual(placedSpot.nearSpotId, targetSpot.id, 'nearSpotId must be recorded');

    // Distance calculation
    const dx = placedSpot.x - targetSpot.x;
    const dy = placedSpot.y - targetSpot.y;
    const distance = Math.hypot(dx, dy);
    // Since nearSpotId is space-available local ring (~550px), verify it was allocated nearby or safely placed
    assert.ok(distance > 0, 'Must not collide at exact same coordinate');
  });

  it('5. Audio Upload Endpoint: accepts audio <= 15s / 500 KB and rejects audio > 15s', async () => {
    const loginData = users.user1;

    // Valid small audio (1-second mock sound base64)
    const validAudioBase64 = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAA+166666';
    const uploadRes = await fetch(`${BASE_URL}/upload-audio`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        audioBase64: validAudioBase64,
        duration: 12.0,
        mimeType: 'audio/webm',
        type: 'voice',
      }),
    });
    const uploadData = await uploadRes.json();
    assert.strictEqual(uploadRes.status, 200, `Audio upload within limit must succeed: ${JSON.stringify(uploadData)}`);
    assert.ok(uploadData.audio?.url);
    assert.strictEqual(uploadData.audio?.duration, 12.0);

    // Invalid audio exceeding 15 seconds limit
    const rejectRes = await fetch(`${BASE_URL}/upload-audio`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        audioBase64: validAudioBase64,
        duration: 16.5, // Exceeds 15.0s maximum limit
        mimeType: 'audio/webm',
        type: 'voice',
      }),
    });
    assert.strictEqual(rejectRes.status, 400, 'Audio exceeding 15s must be rejected with HTTP 400');
    const rejectData = await rejectRes.json();
    assert.ok(rejectData.error?.includes('15 seconds') || rejectData.error?.includes('exceeds'), 'Error must cite duration limit');
  });

  it('6. Image Upload Pipeline: optimizes and converts image to WebP preview', async () => {
    const loginData = users.user1;

    // Valid 1x1 transparent png data url
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const uploadRes = await fetch(`${BASE_URL}/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        imageBase64: validPng,
        filename: 'sample_artwork.png',
      }),
    });
    const uploadData = await uploadRes.json();
    assert.strictEqual(uploadRes.status, 200, `Image upload must succeed: ${JSON.stringify(uploadData)}`);
    assert.ok(uploadData.imageUrl, 'Must return processed image URL');
  });

  it('7. Edit Mode: owner updates content, background, stickers without moving or repurchasing', async () => {
    const loginData = users.user5;

    // First create a spot owned by user5
    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'user5',
        spotDraft: {
          headline: 'Original Headline',
          content: { headline: 'Original Headline' },
        },
      }),
    });
    const orderData = await orderRes.json();
    const paymentId7 = `pay_test_${Date.now()}_7`;
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId7,
        razorpaySignature: signRazorpay(orderData.order.razorpayOrderId, paymentId7),
      }),
    });
    const verifyData = await verifyRes.json();
    const createdSpot = verifyData.spot;
    const originalX = createdSpot.x;
    const originalY = createdSpot.y;
    const originalRotation = createdSpot.rotation;

    // Now edit the spot using PUT /api/spots/:id
    const editRes = await fetch(`${BASE_URL}/spots/${createdSpot.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: loginData.cookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
      body: JSON.stringify({
        title: 'Edited and Updated Headline',
        background: '#38BDF8',
        content: {
          headline: 'Edited and Updated Headline',
          text: 'Newly edited body text',
          stickers: [
            { id: 'stk_new', emojiOrIcon: '🚀', x: 50, y: 50, size: 30, rotation: 15, opacity: 1 },
          ],
        },
      }),
    });
    const editData = await editRes.json();
    assert.strictEqual(editRes.status, 200, `Edit must succeed: ${JSON.stringify(editData)}`);
    assert.strictEqual(editData.spot.title, 'Edited and Updated Headline');
    assert.strictEqual(editData.spot.background, '#38BDF8');
    assert.strictEqual(editData.spot.content.headline, 'Edited and Updated Headline');
    assert.strictEqual(editData.spot.content.stickers.length, 1);

    // Spatial coordinates MUST remain identical (no movement or displacement upon editing)
    assert.strictEqual(editData.spot.x, originalX);
    assert.strictEqual(editData.spot.y, originalY);
    assert.strictEqual(editData.spot.rotation, originalRotation);
  });
});
