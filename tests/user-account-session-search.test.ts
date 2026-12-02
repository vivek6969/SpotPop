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

describe('User Authentication, Session, Account, Tags, Description, Location & Universal Search Protocol', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotpop-uass-'));
  const tempDbFile = path.join(tempDir, 'test-uass-db.json');

  let server: http.Server;
  let baseUrl = '';
  const prevKeyId = process.env.RAZORPAY_KEY_ID;
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origFetch = globalThis.fetch;

  type SessionCtx = { cookie: string; csrfToken: string; user: any };
  const users: Record<string, SessionCtx> = {};

  async function registerSession(username: string, displayName: string, email: string, password: string): Promise<SessionCtx> {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, displayName, email, password }),
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200, `Registration for ${username} must succeed: ${JSON.stringify(data)}`);
    return {
      cookie: extractCookieHeader(res),
      csrfToken: data.csrfToken,
      user: data.user,
    };
  }

  before(async () => {
    process.env.SPOTPOP_DB_FILE = tempDbFile;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_uass_key';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_uass_secret';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.razorpay.com/v1/orders') {
        return new Response(
          JSON.stringify({ id: `order_rzp_uass_${Date.now()}` }),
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

    users.user1 = await registerSession('user1', 'User 1', 'user1@example.com', 'UserOneStrong123!');
    users.user2 = await registerSession('user2', 'User 2', 'user2@example.com', 'UserTwoStrong123!');
    users.user3 = await registerSession('user3', 'User 3', 'user3@example.com', 'UserThreeStrong123!');
    users.user4 = await registerSession('user4', 'User 4', 'user4@example.com', 'UserFourStrong123!');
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

  it('1. User Login, Session Cookie & Me Endpoint verification', async () => {
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: users.user1.cookie },
    });
    const meData = await meRes.json();
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meData.user?.id, users.user1.user.id);
    assert.strictEqual(meData.user?.username, 'user1');

    const unauthRes = await fetch(`${baseUrl}/auth/me`);
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must return 401');

    const invalidCookieRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: 'spotpop_sid=invalid_session_cookie_xyz' },
    });
    assert.strictEqual(invalidCookieRes.status, 401, 'Invalid session cookie must return 401');
  });

  it('2. Standard Registration, Login & Logout flow', async () => {
    const testRand = Math.random().toString(36).substring(2, 7);
    const regUsername = `tester_${testRand}`;
    const regEmail = `test_${testRand}@example.com`;
    const regPassword = 'SecurePassword123!';

    const reg = await registerSession(regUsername, `Tester ${testRand}`, regEmail, regPassword);
    assert.strictEqual(reg.user.username, regUsername);

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regEmail, password: regPassword }),
    });
    const loginData = await loginRes.json();
    assert.strictEqual(loginRes.status, 200);
    const loginCookie = extractCookieHeader(loginRes);
    assert.ok(loginCookie.includes('spotpop_sid='));
    assert.strictEqual(loginData.user.username, regUsername);

    const badLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regEmail, password: 'wrong_password_123' }),
    });
    assert.strictEqual(badLoginRes.status, 401, 'Bad password must be rejected with 401');

    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: loginCookie,
        'X-CSRF-Token': loginData.csrfToken,
      },
    });
    assert.strictEqual(logoutRes.status, 200);

    const logoutCheckRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: loginCookie },
    });
    assert.strictEqual(logoutCheckRes.status, 401, 'Logout revokes session cookie');
  });

  it('3. User Account Profile Editing (bio, displayName, category, website, username validation)', async () => {
    const updatedBio = 'Sonic Architect & Vinyl Collector on SpotPop.';
    const updatedDisplayName = 'User 3 Music';
    const updatedCategory = 'Music Producer';
    const updatedWebsite = 'https://spotpop.in/@user3';

    const updateRes = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user3.cookie,
        'X-CSRF-Token': users.user3.csrfToken,
      },
      body: JSON.stringify({
        displayName: updatedDisplayName,
        bio: updatedBio,
        category: updatedCategory,
        websiteUrl: updatedWebsite,
      }),
    });
    const updateData = await updateRes.json();
    assert.strictEqual(updateRes.status, 200, `Profile update must return 200: ${JSON.stringify(updateData)}`);
    assert.strictEqual(updateData.user.displayName, updatedDisplayName);
    assert.strictEqual(updateData.user.bio, updatedBio);
    assert.strictEqual(updateData.user.category, updatedCategory);
    assert.strictEqual(updateData.user.websiteUrl, updatedWebsite);

    const invalidUsernameRes = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user3.cookie,
        'X-CSRF-Token': users.user3.csrfToken,
      },
      body: JSON.stringify({ username: '.invalid_start' }),
    });
    assert.strictEqual(invalidUsernameRes.status, 400, 'Period at start of username must return 400');

    const takenUsernameRes = await fetch(`${baseUrl}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user3.cookie,
        'X-CSRF-Token': users.user3.csrfToken,
      },
      body: JSON.stringify({ username: 'user1' }),
    });
    assert.strictEqual(takenUsernameRes.status, 400, 'Taken username must be rejected with 400');
  });

  it('4. Account Privacy, Follow, Follow Requests & Self-Follow Prevention', async () => {
    const privacyRes = await fetch(`${baseUrl}/users/user4/privacy`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user4.cookie,
        'X-CSRF-Token': users.user4.csrfToken,
      },
      body: JSON.stringify({ isPrivate: true }),
    });
    const privacyData = await privacyRes.json();
    assert.strictEqual(privacyRes.status, 200);
    assert.strictEqual(privacyData.isPrivate, true);

    const selfFollowRes = await fetch(`${baseUrl}/users/user4/follow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user4.cookie,
        'X-CSRF-Token': users.user4.csrfToken,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(selfFollowRes.status, 400, 'Self follow must return 400');
    const selfFollowData = await selfFollowRes.json();
    assert.ok(selfFollowData.error?.includes('yourself'));

    await fetch(`${baseUrl}/users/user4/unfollow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user2.cookie,
        'X-CSRF-Token': users.user2.csrfToken,
      },
      body: JSON.stringify({}),
    });

    const followReqRes = await fetch(`${baseUrl}/users/user4/follow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user2.cookie,
        'X-CSRF-Token': users.user2.csrfToken,
      },
      body: JSON.stringify({}),
    });
    const followReqData = await followReqRes.json();
    assert.strictEqual(followReqRes.status, 200);
    assert.strictEqual(followReqData.followStatus, 'pending');
    assert.strictEqual(followReqData.isRequested, true);

    const pendingRes = await fetch(`${baseUrl}/users/user4/follow-requests`, {
      headers: { Cookie: users.user4.cookie },
    });
    const pendingData = await pendingRes.json();
    assert.strictEqual(pendingRes.status, 200);
    assert.ok(pendingData.requests && pendingData.requests.length > 0, 'User 4 must see pending request from user 2');
    const reqItem = pendingData.requests.find((r: any) =>
      r.followerName === 'User 2' || r.followerUsername === 'user2' || r.followerId === users.user2.user.id
    );
    assert.ok(reqItem, 'Follow request from user2 must be found');

    const acceptRes = await fetch(`${baseUrl}/users/follow-requests/${reqItem.id}/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user4.cookie,
        'X-CSRF-Token': users.user4.csrfToken,
      },
      body: JSON.stringify({ targetUsername: 'user4' }),
    });
    const acceptData = await acceptRes.json();
    assert.strictEqual(acceptRes.status, 200);
    assert.strictEqual(acceptData.success, true);

    const profRes = await fetch(`${baseUrl}/creators/user4`, {
      headers: { Cookie: users.user2.cookie },
    });
    const profData = await profRes.json();
    assert.strictEqual(profData.isFollowing, true);
    assert.strictEqual(profData.isLockedAccount, false, 'Account should not be locked once follow request is accepted');

    await fetch(`${baseUrl}/users/user4/privacy`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user4.cookie,
        'X-CSRF-Token': users.user4.csrfToken,
      },
      body: JSON.stringify({ isPrivate: false }),
    });
  });

  it('5. Pop Creation with Tags, Description, Location, and @Mentions', async () => {
    const spotTitle = 'Golden Hour at Marine Drive';
    const spotDescription = 'Witnessing the sunset across the Arabian Sea waves with friends.';
    const spotLocation = 'Mumbai, Marine Drive';
    const spotTags = ['sunset', 'mumbai', 'goldenhour'];
    const spotTaggedUsers = ['user2', 'user3'];

    const orderRes = await fetch(`${baseUrl}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user1.cookie,
        'X-CSRF-Token': users.user1.csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'user1',
        spotDraft: {
          title: spotTitle,
          description: spotDescription,
          location: spotLocation,
          tags: spotTags,
          taggedUsers: spotTaggedUsers,
          content: {
            headline: spotTitle,
            text: spotDescription,
            location: spotLocation,
            tags: spotTags,
            taggedUsers: spotTaggedUsers,
          },
        },
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200);

    const paymentId = `pay_uass_${Date.now()}`;
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(`${orderData.order.razorpayOrderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await fetch(`${baseUrl}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: users.user1.cookie,
        'X-CSRF-Token': users.user1.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
      }),
    });
    const verifyData = await verifyRes.json();
    assert.strictEqual(verifyRes.status, 200);
    const spot = verifyData.spot;

    assert.strictEqual(spot.title, spotTitle);
    assert.strictEqual(spot.description, spotDescription);
    assert.strictEqual(spot.location, spotLocation);
    assert.deepStrictEqual(spot.tags, spotTags);
    assert.deepStrictEqual(spot.taggedUsers, spotTaggedUsers);
  });

  it('6. Universal Search & Filtering (Search by Tag, Description, Location, Creator & User)', async () => {
    const tagSearchRes = await fetch(`${baseUrl}/search?q=%23goldenhour`);
    const tagSearchData = await tagSearchRes.json();
    assert.strictEqual(tagSearchRes.status, 200);
    assert.ok(tagSearchData.spots && tagSearchData.spots.length > 0, 'Search by #goldenhour must find the created spot');
    assert.ok(tagSearchData.spots.some((s: any) => s.tags?.includes('goldenhour')));

    const descSearchRes = await fetch(`${baseUrl}/search?q=Arabian+Sea+waves`);
    const descSearchData = await descSearchRes.json();
    assert.strictEqual(descSearchRes.status, 200);
    assert.ok(descSearchData.spots && descSearchData.spots.length > 0, 'Search by description text must find matching spot');

    const locSearchRes = await fetch(`${baseUrl}/search?q=Marine+Drive`);
    const locSearchData = await locSearchRes.json();
    assert.strictEqual(locSearchRes.status, 200);
    assert.ok(locSearchData.spots && locSearchData.spots.length > 0, 'Search by location must find matching spot');

    const userTagSearchRes = await fetch(`${baseUrl}/search?q=@user2`);
    const userTagSearchData = await userTagSearchRes.json();
    assert.strictEqual(userTagSearchRes.status, 200);
    assert.ok(userTagSearchData.spots && userTagSearchData.spots.length > 0, 'Search by tagged user @user2 must return spot');

    const creatorSearchRes = await fetch(`${baseUrl}/search?q=user1`);
    const creatorSearchData = await creatorSearchRes.json();
    assert.strictEqual(creatorSearchRes.status, 200);
    assert.ok(creatorSearchData.creators && creatorSearchData.creators.length > 0, 'Search query "user1" must match creator');
    const matchedCreator = creatorSearchData.creators.find((c: any) => c.username === 'user1');
    assert.ok(matchedCreator, 'user1 must be present in search creators results');
  });

  it('7. Auto-Suggestions Engine (@mentions, #hashtags, and location queries)', async () => {
    const userSuggRes = await fetch(`${baseUrl}/suggestions?q=@use`);
    const userSuggData = await userSuggRes.json();
    assert.strictEqual(userSuggRes.status, 200);
    assert.ok(userSuggData.users && userSuggData.users.length > 0, 'Typing @use must suggest user accounts');
    assert.ok(userSuggData.users.some((u: any) => u.username.includes('user')));

    const tagSuggRes = await fetch(`${baseUrl}/suggestions?q=%23gold`);
    const tagSuggData = await tagSuggRes.json();
    assert.strictEqual(tagSuggRes.status, 200);
    assert.ok(tagSuggData.hashtags && tagSuggData.hashtags.length > 0, 'Typing #gold must suggest #goldenhour hashtag');

    const locSuggRes = await fetch(`${baseUrl}/suggestions?q=Marine`);
    const locSuggData = await locSuggRes.json();
    assert.strictEqual(locSuggRes.status, 200);
    assert.ok(locSuggData.locations && locSuggData.locations.length > 0, 'Typing "Marine" must suggest "Mumbai, Marine Drive"');
  });

  it('8. Creator Profile Public Access & Stats endpoint', async () => {
    const profRes = await fetch(`${baseUrl}/creators/user1`);
    const profData = await profRes.json();
    assert.strictEqual(profRes.status, 200);
    assert.ok(profData.user);
    assert.strictEqual(profData.user.username, 'user1');
    assert.ok(typeof profData.stats.totalSpots === 'number');
    assert.ok(typeof profData.stats.totalViews === 'number');
    assert.ok(Array.isArray(profData.spots));
  });

  it('9. User Self-Account Deletion with complete cascade clean-up', async () => {
    const tempRand = Math.random().toString(36).substring(2, 7);
    const tempUsername = `temp_${tempRand}`;
    const tempEmail = `temp_${tempRand}@spotpop.in`;

    const reg = await registerSession(tempUsername, `Temp ${tempRand}`, tempEmail, 'TempPassword123!');

    const orderRes = await fetch(`${baseUrl}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: reg.cookie,
        'X-CSRF-Token': reg.csrfToken,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: tempUsername,
        spotDraft: {
          headline: `Spot to be deleted for ${tempUsername}`,
          content: { headline: `Spot to be deleted for ${tempUsername}` },
        },
      }),
    });
    const orderData = await orderRes.json();
    assert.strictEqual(orderRes.status, 200);

    const paymentId = `pay_del_${Date.now()}`;
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(`${orderData.order.razorpayOrderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await fetch(`${baseUrl}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: reg.cookie,
        'X-CSRF-Token': reg.csrfToken,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
      }),
    });
    const verifyData = await verifyRes.json();
    const spotId = verifyData.spot?.id;
    assert.ok(spotId);

    const deleteRes = await fetch(`${baseUrl}/users/me`, {
      method: 'DELETE',
      headers: {
        Cookie: reg.cookie,
        'X-CSRF-Token': reg.csrfToken,
      },
    });
    const deleteData = await deleteRes.json();
    assert.strictEqual(deleteRes.status, 200, `Delete account must succeed: ${JSON.stringify(deleteData)}`);
    assert.strictEqual(deleteData.success, true);

    const checkMeRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: reg.cookie },
    });
    assert.strictEqual(checkMeRes.status, 401, 'Deleted user session must no longer authenticate');

    const checkSpotRes = await fetch(`${baseUrl}/spots/${spotId}`);
    assert.strictEqual(checkSpotRes.status, 404, 'Deleted user spots must be cascade deleted');
  });
});
