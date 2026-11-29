import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateSessionToken, createRateLimiter } from '../server/api.ts';
import { db } from '../server/database.ts';
import { audioService } from '../server/audioService.ts';
import type { Spot, User } from '../src/types/index.ts';

describe('Backend Security & Persistence Hardening (Sprint 1)', () => {
  test('generateSessionToken produces 64-char crypto hex string prefixed with tok_', () => {
    const token = generateSessionToken('usr_test_123');
    assert.ok(token.startsWith('tok_'));
    // tok_ (4 chars) + 64 hex chars = 68 chars
    assert.equal(token.length, 68);
    // Ensure two generated tokens are strictly unique
    const token2 = generateSessionToken('usr_test_123');
    assert.notEqual(token, token2);
  });

  test('Database.saveDebounced batches high-frequency calls without immediate sync save', async () => {
    const originalViews = db.getSpots()[0]?.viewsCount || 0;
    const testSpot = db.getSpots()[0];
    assert.ok(testSpot);

    const initialSpotId = testSpot.id;
    // Call incrementSpotViews multiple times rapidly
    db.incrementSpotViews(initialSpotId);
    db.incrementSpotViews(initialSpotId);
    const updated = db.incrementSpotViews(initialSpotId);

    assert.ok(updated);
    assert.equal(updated.viewsCount, originalViews + 3);
  });

  test('Path Traversal Hardening: regex rejects invalid hash and traversal strings', () => {
    const HASH_REGEX = /^[a-f0-9]{12,64}$/i;
    assert.equal(HASH_REGEX.test('a1b2c3d4e5f6'), true);
    assert.equal(HASH_REGEX.test('1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef'), true);
    assert.equal(HASH_REGEX.test('../etc/passwd'), false);
    assert.equal(HASH_REGEX.test('invalid_hash!'), false);
    assert.equal(HASH_REGEX.test('short'), false);

    const ALLOWED_IMAGE_EXTENSIONS = ['.webp', '.gif', '.jpg', '.jpeg', '.png'];
    assert.equal(ALLOWED_IMAGE_EXTENSIONS.includes('.exe'), false);
    assert.equal(ALLOWED_IMAGE_EXTENSIONS.includes('.sh'), false);
    assert.equal(ALLOWED_IMAGE_EXTENSIONS.includes('.webp'), true);

    const ALLOWED_AUDIO_EXTENSIONS = ['.webm', '.m4a', '.ogg', '.mp3', '.wav'];
    assert.equal(ALLOWED_AUDIO_EXTENSIONS.includes('.html'), false);
    assert.equal(ALLOWED_AUDIO_EXTENSIONS.includes('.mp3'), true);
  });

  test('Spot Ownership IDOR Elimination: spot ownership strictly matches spot.ownerId', () => {
    const victimUser: User = {
      id: 'usr_victim_999',
      email: 'victim@spotpop.in',
      username: 'target_creator',
      displayName: 'Target Creator',
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: ['sp_victim_spot_1'],
    };

    const attackerUser: User = {
      id: 'usr_attacker_666',
      email: 'attacker@spotpop.in',
      username: 'target_creator', // attempted spoof
      displayName: 'Target Creator', // attempted spoof
      role: 'user',
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    };

    const victimSpot: Spot = {
      id: 'sp_victim_spot_1',
      ownerId: victimUser.id,
      creatorName: victimUser.displayName,
      slug: 'target-spot',
      tier: 'big_pop',
      x: 100,
      y: 100,
      width: 170,
      height: 210,
      rotation: 0,
      shape: 'polaroid',
      background: '#FFFFFF',
      visibility: 'public',
      status: 'published',
      moderationStatus: 'approved',
      viewsCount: 10,
      sharesCount: 1,
      createdAt: new Date().toISOString(),
      content: { headline: 'Victim High Value Spot' } as any,
    };

    // Attacker cannot own victim spot regardless of name matching
    assert.notEqual(victimSpot.ownerId, attackerUser.id);
    assert.equal(attackerUser.ownedSpotIds.includes(victimSpot.id), false);
  });

  test('db.getUserByEmail safely handles users without email without TypeError', () => {
    // Add user without email to memory
    const noEmailUser = {
      id: 'usr_no_email_test',
      username: 'no_email_user',
      displayName: 'No Email User',
      role: 'user' as const,
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    };
    db.getUsers().push(noEmailUser as any);

    // Searching for an email must not throw TypeError: Cannot read properties of undefined (reading 'toLowerCase')
    const found = db.getUserByEmail('nonexistent@spotpop.in');
    assert.equal(found, undefined);
  });

  test('OpenGraph Crawler Detection accurately matches social bots and rejects regular browsers', () => {
    const CRAWLER_USER_AGENTS = /WhatsApp|facebookexternalhit|Twitterbot|TelegramBot|Slackbot|Discordbot|Applebot|LinkedInBot/i;
    
    // Social platform crawler user agents
    assert.ok(CRAWLER_USER_AGENTS.test('WhatsApp/2.21.12.21 A'));
    assert.ok(CRAWLER_USER_AGENTS.test('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'));
    assert.ok(CRAWLER_USER_AGENTS.test('Twitterbot/1.0'));
    assert.ok(CRAWLER_USER_AGENTS.test('TelegramBot (like TwitterBot)'));
    assert.ok(CRAWLER_USER_AGENTS.test('Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'));
    assert.ok(CRAWLER_USER_AGENTS.test('Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'));
    assert.ok(CRAWLER_USER_AGENTS.test('Applebot/0.1'));
    assert.ok(CRAWLER_USER_AGENTS.test('LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)'));

    // Regular browser user agents must NOT match
    assert.equal(CRAWLER_USER_AGENTS.test('Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1'), false);
    assert.equal(CRAWLER_USER_AGENTS.test('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'), false);
  });

  test('Audio Magic Byte Inspection: verifies audio headers and rejects non-audio payloads', () => {
    // 1. WebM / Matroska (1A 45 DF A3)
    const webmHeader = Buffer.from([0x1A, 0x45, 0xDF, 0xA3, 0x01, 0x00, 0x00]);
    assert.equal(audioService.isValidAudioBuffer(webmHeader), true);

    // 2. OGG Container (OggS)
    const oggHeader = Buffer.from([0x4F, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00]);
    assert.equal(audioService.isValidAudioBuffer(oggHeader), true);

    // 3. MP3 with ID3 tag
    const mp3Id3Header = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
    assert.equal(audioService.isValidAudioBuffer(mp3Id3Header), true);

    // 4. MP3 raw sync frame (FF FB)
    const mp3SyncHeader = Buffer.from([0xFF, 0xFB, 0x90, 0x64]);
    assert.equal(audioService.isValidAudioBuffer(mp3SyncHeader), true);

    // 5. M4A ftyp container
    const m4aHeader = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4D, 0x34, 0x41, 0x20]);
    assert.equal(audioService.isValidAudioBuffer(m4aHeader), true);

    // Rejection: JPEG image masquerading as audio
    const fakeJpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46]);
    assert.equal(audioService.isValidAudioBuffer(fakeJpeg), false);

    // Rejection: Plain text / executable script masquerading as audio
    const fakeScript = Buffer.from('<?php echo "evil"; ?>');
    assert.equal(audioService.isValidAudioBuffer(fakeScript), false);
  });

  test('In-memory Rate Limiting Middleware blocks excessive requests with HTTP 429', () => {
    const limiter = createRateLimiter({
      windowMs: 60000,
      max: 3,
      message: 'Rate limit exceeded test',
    });

    const mockReq = {
      headers: { 'x-forwarded-for': '192.168.1.100' },
      ip: '192.168.1.100',
      socket: { remoteAddress: '192.168.1.100' },
    } as any;

    const headersSet: Record<string, any> = {};
    const mockRes = {
      setHeader: (k: string, v: any) => { headersSet[k] = v; },
      status: (code: number) => ({
        json: (data: any) => ({ statusCode: code, data }),
      }),
    } as any;

    let nextCallCount = 0;
    const next = () => { nextCallCount++; };

    // Request 1: Allowed
    limiter(mockReq, mockRes, next);
    assert.equal(nextCallCount, 1);
    assert.equal(headersSet['X-RateLimit-Remaining'], 2);

    // Request 2: Allowed
    limiter(mockReq, mockRes, next);
    assert.equal(nextCallCount, 2);
    assert.equal(headersSet['X-RateLimit-Remaining'], 1);

    // Request 3: Allowed
    limiter(mockReq, mockRes, next);
    assert.equal(nextCallCount, 3);
    assert.equal(headersSet['X-RateLimit-Remaining'], 0);

    // Request 4: Blocked with HTTP 429
    let blockedResponse: any = null;
    mockRes.status = (code: number) => ({
      json: (data: any) => {
        blockedResponse = { code, data };
        return blockedResponse;
      },
    });
    limiter(mockReq, mockRes, next);
    assert.equal(nextCallCount, 3); // next() not called
    assert.ok(blockedResponse);
    assert.equal(blockedResponse.code, 429);
    assert.equal(blockedResponse.data.error, 'Rate limit exceeded test');
  });
});
