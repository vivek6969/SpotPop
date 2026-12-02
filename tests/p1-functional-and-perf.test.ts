import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { getPhotoFilterStyle } from '../src/utils/photoFilters.ts';

describe('P1 Functional, UI Logic & Performance Regression Suite', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-p1-test-'));
  const tempDbFile = path.join(tempDir, 'test-server-db.json');

  let server: http.Server;
  let baseUrl = '';
  let db: any;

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

  it('1. getPhotoFilterStyle applies Retouch, Adjust, Hair Tint & Reshape adjustments cleanly', () => {
    const styled = getPhotoFilterStyle({
      brightness: 10,
      contrast: 15,
      saturation: 20,
      temperature: 20,
      tint: -10,
      sharpen: 40,
      highlights: 20,
      shadows: 15,
      retouchSmooth: 50,
      blemishRemoval: 30,
      hairTint: 'rose',
      reshapeAmount: 20,
    });
    assert.ok(styled.filter.includes('blur('), 'Retouch smoothing should produce blur filter');
    assert.ok(styled.filter.includes('hue-rotate(-25deg)'), 'Rose hair tint should apply hue-rotate');
    assert.ok(styled.filter.includes('contrast('), 'Adjust sharpen/contrast should apply');
    assert.ok(styled.transform.includes('scaleX(0.97)'), 'Reshape amount should apply scaleX');
  });

  it('2. Supports clearing audio (audio: null) and avatarUrl: "" and returns own private spots in /user/my-spots', async () => {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p1owner@example.com',
        username: 'p1owner',
        displayName: 'P1 Owner',
        password: 'Password!123',
      }),
    });
    assert.strictEqual(regRes.status, 200);
    const regCookie = extractCookieHeader(regRes);
    const reg = await regRes.json();

    // Clear avatarUrl with empty string
    const profRes = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: regCookie,
        'X-CSRF-Token': reg.csrfToken,
      },
      body: JSON.stringify({ avatarUrl: '' }),
    });
    assert.strictEqual(profRes.status, 200);
    const profData = await profRes.json();
    assert.strictEqual(profData.user.avatarUrl, undefined);
    assert.strictEqual(profData.user.passwordHash, undefined);

    // Seed private spot with audio
    const createdSpot = db.addSpot({
      id: 'sp_p1_audio_priv',
      x: 420,
      y: 420,
      width: 170,
      height: 210,
      tier: 'big_pop',
      slug: 'sp-p1-audio-priv',
      rotation: 0,
      shape: 'polaroid',
      background: '#FFFFFF',
      creatorName: reg.user.username,
      ownerId: reg.user.id,
      content: {
        headline: 'Private Audio Pop',
        text: '',
        author: 'P1 Owner',
        textColor: '#000',
        fontFamily: 'Caveat',
        fontSize: 22,
        alignment: 'center',
        stickers: [],
        frameStyle: 'tape',
        audio: {
          url: '/uploads/audio/sample.webm',
          duration: 6,
          mimeType: 'audio/webm',
          size: 1024,
          type: 'voice',
          storageKey: 'sample.webm',
        },
      },
      createdAt: new Date().toISOString(),
      status: 'published',
      visibility: 'private',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
    });

    // /user/my-spots includes own private spot unlocked
    const myRes = await fetch(`${baseUrl}/user/my-spots`, {
      headers: { Cookie: regCookie },
    });
    assert.strictEqual(myRes.status, 200);
    const myData = await myRes.json();
    const mine = myData.spots.find((s: any) => s.id === createdSpot.id);
    assert.ok(mine, 'Owner private spot must appear in /user/my-spots');
    assert.strictEqual(mine.isLocked, false);

    // Remove audio in Edit Mode via content: { audio: null }
    const updRes = await fetch(`${baseUrl}/spots/${createdSpot.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: regCookie,
        'X-CSRF-Token': reg.csrfToken,
      },
      body: JSON.stringify({
        content: {
          ...createdSpot.content,
          audio: null,
        },
      }),
    });
    assert.strictEqual(updRes.status, 200);
    const updData = await updRes.json();
    assert.strictEqual(updData.spot.content.audio, undefined, 'Removed audio must not remain on updated spot');
  });

  it('3. Compresses large /api/spots JSON payloads with gzip and hydrates outgoing follow requests', async () => {
    // Seed enough spots so /api/spots JSON exceeds 4096 bytes and triggers gzip compression
    for (let i = 0; i < 15; i++) {
      db.addSpot({
        id: `sp_p1_gzip_${i}`,
        x: 600 + i * 220,
        y: 600,
        width: 170,
        height: 170,
        tier: 'mini_pop',
        slug: `sp-p1-gzip-${i}`,
        rotation: 0,
        shape: 'sticky',
        background: '#FEF08A',
        creatorName: 'p1owner',
        ownerId: 'usr_p1_seed',
        content: {
          headline: `Gzip Payload Spot ${i}`,
          text: 'Padding content to ensure the serialized JSON payload exceeds 4KB threshold for gzip compression.',
          author: 'p1owner',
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
    }

    // Verify gzip compression on /api/spots (> 4 KB payload)
    const rawResp = await new Promise<{ headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      http.get(`${baseUrl}/spots`, { headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      }).on('error', reject);
    });

    assert.strictEqual(rawResp.headers['content-encoding'], 'gzip', '/api/spots must respond with gzip when payload > 4KB');
    const unzipped = JSON.parse(zlib.gunzipSync(rawResp.body).toString('utf8'));
    assert.ok(Array.isArray(unzipped.spots));

    // Verify private account hides followers/following to stranger and exposes outgoingRequestedUsernames to requester
    const aliceRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p1alice@example.com',
        username: 'p1alice',
        displayName: 'P1 Alice',
        password: 'Password!123',
      }),
    });
    const aliceCookie = extractCookieHeader(aliceRes);
    const alice = await aliceRes.json();

    const bobRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p1bob@example.com',
        username: 'p1bob',
        displayName: 'P1 Bob',
        password: 'Password!123',
      }),
    });
    const bobCookie = extractCookieHeader(bobRes);
    const bob = await bobRes.json();

    await fetch(`${baseUrl}/users/p1alice/privacy`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        'X-CSRF-Token': alice.csrfToken,
      },
      body: JSON.stringify({ isPrivate: true }),
    });

    await fetch(`${baseUrl}/users/p1alice/follow`, {
      method: 'POST',
      headers: {
        Cookie: bobCookie,
        'X-CSRF-Token': bob.csrfToken,
      },
    });

    const bobNet = await (await fetch(`${baseUrl}/users/p1bob/network`, {
      headers: { Cookie: bobCookie },
    })).json();
    assert.ok(
      Array.isArray(bobNet.outgoingRequestedUsernames) && bobNet.outgoingRequestedUsernames.includes('p1alice'),
      'Owner network must return outgoingRequestedUsernames'
    );

    const aliceNetPublic = await (await fetch(`${baseUrl}/users/p1alice/network`)).json();
    assert.strictEqual(aliceNetPublic.followers.length, 0);
    assert.strictEqual(aliceNetPublic.followRequests, undefined);
  });
});
