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
    const reg = await (await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p1owner@example.com',
        username: 'p1owner',
        displayName: 'P1 Owner',
        password: 'Password!123',
      }),
    })).json();

    // Clear avatarUrl with empty string
    const profRes = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`,
      },
      body: JSON.stringify({ avatarUrl: '' }),
    });
    assert.strictEqual(profRes.status, 200);
    const profData = await profRes.json();
    assert.strictEqual(profData.user.avatarUrl, '');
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
      headers: { Authorization: `Bearer ${reg.token}` },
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
        Authorization: `Bearer ${reg.token}`,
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
    // Verify gzip compression on /api/spots (> 4 KB payload from default spots)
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
    const alice = await (await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p1alice@example.com',
        username: 'p1alice',
        displayName: 'P1 Alice',
        password: 'Password!123',
      }),
    })).json();
    const bob = await (await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'p1bob@example.com',
        username: 'p1bob',
        displayName: 'P1 Bob',
        password: 'Password!123',
      }),
    })).json();

    await fetch(`${baseUrl}/users/p1alice/privacy`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ isPrivate: true }),
    });

    await fetch(`${baseUrl}/users/p1alice/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bob.token}` },
    });

    const bobNet = await (await fetch(`${baseUrl}/users/p1bob/network`, {
      headers: { Authorization: `Bearer ${bob.token}` },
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
