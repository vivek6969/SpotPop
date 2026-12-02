import { describe, it } from 'node:test';
import assert from 'node:assert';

const BASE_URL = 'http://localhost:3000/api';

describe('User Authentication, Session, Account, Tags, Description, Location & Universal Search Protocol', () => {
  const checkServer = async () => {
    const res = await fetch(`${BASE_URL}/spots?limit=1`).catch(() => null);
    if (!res || !res.ok) {
      throw new Error('Dev server is not reachable at http://localhost:3000/api');
    }
  };

  it('1. User Login, Session Token & Me Endpoint verification', async () => {
    await checkServer();

    // 1a. Instant login for user1
    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user1' }),
    });
    const loginData = await loginRes.json();
    assert.strictEqual(loginRes.status, 200, `Instant login must return 200: ${JSON.stringify(loginData)}`);
    assert.ok(loginData.token, 'Token must be present in login response');
    assert.strictEqual(loginData.user?.username, 'user1');
    assert.ok(loginData.user?.id, 'User ID must be present');

    // 1b. Validate session with /auth/me using token
    const meRes = await fetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    const meData = await meRes.json();
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meData.user?.id, loginData.user.id);
    assert.strictEqual(meData.user?.username, 'user1');

    // 1c. Unauthenticated request to /auth/me returns 401
    const unauthRes = await fetch(`${BASE_URL}/auth/me`);
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must return 401');

    // 1d. Invalid token returns 401
    const invalidTokenRes = await fetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: 'Bearer tok_invalid_token_xyz' },
    });
    assert.strictEqual(invalidTokenRes.status, 401, 'Invalid token must return 401');
  });

  it('2. Standard Registration, Login & Logout flow', async () => {
    await checkServer();

    const testRand = Math.random().toString(36).substring(2, 7);
    const regUsername = `tester_${testRand}`;
    const regEmail = `test_${testRand}@example.com`;
    const regPassword = 'SecurePassword123!';

    // Register new user
    const regRes = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: regUsername,
        displayName: `Tester ${testRand}`,
        email: regEmail,
        password: regPassword,
      }),
    });
    const regData = await regRes.json();
    assert.strictEqual(regRes.status, 200, `Registration should succeed: ${JSON.stringify(regData)}`);
    assert.ok(regData.token);
    assert.strictEqual(regData.user.username, regUsername);

    // Login with registered credentials
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: regEmail,
        password: regPassword,
      }),
    });
    const loginData = await loginRes.json();
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginData.token);
    assert.strictEqual(loginData.user.username, regUsername);

    // Login with wrong password returns 401
    const badLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: regEmail,
        password: 'wrong_password_123',
      }),
    });
    assert.strictEqual(badLoginRes.status, 401, 'Bad password must be rejected with 401');

    // Simulate logout: Client discards token, verifying that session check fails without token
    const logoutCheckRes = await fetch(`${BASE_URL}/auth/me`);
    assert.strictEqual(logoutCheckRes.status, 401, 'Logout discards session authorization');
  });

  it('3. User Account Profile Editing (bio, displayName, category, website, username validation)', async () => {
    await checkServer();

    // Login user3
    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user3' }),
    });
    const { token } = await loginRes.json();

    // Update profile fields
    const updatedBio = 'Sonic Architect & Vinyl Collector on SpotPop.';
    const updatedDisplayName = 'User 3 Music';
    const updatedCategory = 'Music Producer';
    const updatedWebsite = 'https://spotpop.in/@user3';

    const updateRes = await fetch(`${BASE_URL}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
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

    // Instagram username validation: invalid username formats must be rejected
    const invalidUsernameRes = await fetch(`${BASE_URL}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        username: '.invalid_start',
      }),
    });
    assert.strictEqual(invalidUsernameRes.status, 400, 'Period at start of username must return 400');

    // Username already taken check
    const takenUsernameRes = await fetch(`${BASE_URL}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        username: 'user1',
      }),
    });
    assert.strictEqual(takenUsernameRes.status, 400, 'Taken username must be rejected with 400');
  });

  it('4. Account Privacy, Follow, Follow Requests & Self-Follow Prevention', async () => {
    await checkServer();

    // Login user4 and make account private
    const login4Res = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user4' }),
    });
    const login4 = await login4Res.json();

    const privacyRes = await fetch(`${BASE_URL}/users/user4/privacy`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login4.token}`,
      },
      body: JSON.stringify({ isPrivate: true }),
    });
    const privacyData = await privacyRes.json();
    assert.strictEqual(privacyRes.status, 200);
    assert.strictEqual(privacyData.isPrivate, true);

    // Verify self-follow prevention: user4 attempting to follow user4 returns 400
    const selfFollowRes = await fetch(`${BASE_URL}/users/user4/follow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login4.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(selfFollowRes.status, 400, 'Self follow must return 400');
    const selfFollowData = await selfFollowRes.json();
    assert.ok(selfFollowData.error?.includes('yourself'));

    // Login user2 and ensure clean unfollowed state before requesting
    const login2Res = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user2' }),
    });
    const login2 = await login2Res.json();

    // Ensure user2 does not have residual follow relation to user4
    await fetch(`${BASE_URL}/users/user4/unfollow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login2.token}`,
      },
      body: JSON.stringify({}),
    });

    const followReqRes = await fetch(`${BASE_URL}/users/user4/follow`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login2.token}`,
      },
      body: JSON.stringify({}),
    });
    const followReqData = await followReqRes.json();
    assert.strictEqual(followReqRes.status, 200);
    assert.strictEqual(followReqData.followStatus, 'pending');
    assert.strictEqual(followReqData.isRequested, true);

    // Fetch follow requests as user4 (authenticated)
    const pendingRes = await fetch(`${BASE_URL}/users/user4/follow-requests`, {
      headers: { Authorization: `Bearer ${login4.token}` },
    });
    const pendingData = await pendingRes.json();
    assert.strictEqual(pendingRes.status, 200);
    assert.ok(pendingData.requests && pendingData.requests.length > 0, 'User 4 must see pending request from user 2');
    const reqItem = pendingData.requests.find((r: any) => r.followerName === 'User 2' || r.followerUsername === 'user2' || r.followerId === login2.user.id);
    assert.ok(reqItem, 'Follow request from user2 must be found');

    // Accept follow request
    const acceptRes = await fetch(`${BASE_URL}/users/follow-requests/${reqItem.id}/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login4.token}`,
      },
      body: JSON.stringify({ targetUsername: 'user4' }),
    });
    const acceptData = await acceptRes.json();
    assert.strictEqual(acceptRes.status, 200);
    assert.strictEqual(acceptData.success, true);

    // Verify creator profile now shows isFollowing: true using verified session token
    const profRes = await fetch(`${BASE_URL}/creators/user4`, {
      headers: { Authorization: `Bearer ${login2.token}` },
    });
    const profData = await profRes.json();
    assert.strictEqual(profData.isFollowing, true);
    assert.strictEqual(profData.isLockedAccount, false, 'Account should not be locked once follow request is accepted');

    // Restore user4 to public
    await fetch(`${BASE_URL}/users/user4/privacy`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login4.token}`,
      },
      body: JSON.stringify({ isPrivate: false }),
    });
  });

  it('5. Pop Creation with Tags, Description, Location, and @Mentions', async () => {
    await checkServer();

    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user1' }),
    });
    const login = await loginRes.json();

    const spotTitle = 'Golden Hour at Marine Drive';
    const spotDescription = 'Witnessing the sunset across the Arabian Sea waves with friends.';
    const spotLocation = 'Mumbai, Marine Drive';
    const spotTags = ['sunset', 'mumbai', 'goldenhour'];
    const spotTaggedUsers = ['user2', 'user3'];

    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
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

    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId || `rzp_${Date.now()}`,
        razorpayPaymentId: `pay_test_${Date.now()}`,
        razorpaySignature: 'simulated_test_pass',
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
    await checkServer();

    // 6a. Search by Tag (#goldenhour or goldenhour)
    const tagSearchRes = await fetch(`${BASE_URL}/search?q=%23goldenhour`);
    const tagSearchData = await tagSearchRes.json();
    assert.strictEqual(tagSearchRes.status, 200);
    assert.ok(tagSearchData.spots && tagSearchData.spots.length > 0, 'Search by #goldenhour must find the created spot');
    assert.ok(tagSearchData.spots.some((s: any) => s.tags?.includes('goldenhour')));

    // 6b. Search by Description keyword ('Arabian Sea waves')
    const descSearchRes = await fetch(`${BASE_URL}/search?q=Arabian+Sea+waves`);
    const descSearchData = await descSearchRes.json();
    assert.strictEqual(descSearchRes.status, 200);
    assert.ok(descSearchData.spots && descSearchData.spots.length > 0, 'Search by description text must find matching spot');

    // 6c. Search by Location ('Marine Drive')
    const locSearchRes = await fetch(`${BASE_URL}/search?q=Marine+Drive`);
    const locSearchData = await locSearchRes.json();
    assert.strictEqual(locSearchRes.status, 200);
    assert.ok(locSearchData.spots && locSearchData.spots.length > 0, 'Search by location must find matching spot');

    // 6d. Search by Tagged User (@user2)
    const userTagSearchRes = await fetch(`${BASE_URL}/search?q=@user2`);
    const userTagSearchData = await userTagSearchRes.json();
    assert.strictEqual(userTagSearchRes.status, 200);
    assert.ok(userTagSearchData.spots && userTagSearchData.spots.length > 0, 'Search by tagged user @user2 must return spot');

    // 6e. Creator / User Search in creators list
    const creatorSearchRes = await fetch(`${BASE_URL}/search?q=user1`);
    const creatorSearchData = await creatorSearchRes.json();
    assert.strictEqual(creatorSearchRes.status, 200);
    assert.ok(creatorSearchData.creators && creatorSearchData.creators.length > 0, 'Search query "user1" must match creator');
    const matchedCreator = creatorSearchData.creators.find((c: any) => c.username === 'user1');
    assert.ok(matchedCreator, 'user1 must be present in search creators results');
  });

  it('7. Auto-Suggestions Engine (@mentions, #hashtags, and location queries)', async () => {
    await checkServer();

    // 7a. @mention auto-suggestions
    const userSuggRes = await fetch(`${BASE_URL}/suggestions?q=@use`);
    const userSuggData = await userSuggRes.json();
    assert.strictEqual(userSuggRes.status, 200);
    assert.ok(userSuggData.users && userSuggData.users.length > 0, 'Typing @use must suggest user accounts');
    assert.ok(userSuggData.users.some((u: any) => u.username.includes('user')));

    // 7b. #hashtag auto-suggestions
    const tagSuggRes = await fetch(`${BASE_URL}/suggestions?q=%23gold`);
    const tagSuggData = await tagSuggRes.json();
    assert.strictEqual(tagSuggRes.status, 200);
    assert.ok(tagSuggData.hashtags && tagSuggData.hashtags.length > 0, 'Typing #gold must suggest #goldenhour hashtag');

    // 7c. Location auto-suggestions
    const locSuggRes = await fetch(`${BASE_URL}/suggestions?q=Marine`);
    const locSuggData = await locSuggRes.json();
    assert.strictEqual(locSuggRes.status, 200);
    assert.ok(locSuggData.locations && locSuggData.locations.length > 0, 'Typing "Marine" must suggest "Mumbai, Marine Drive"');
  });

  it('8. Creator Profile Public Access & Stats endpoint', async () => {
    await checkServer();

    const profRes = await fetch(`${BASE_URL}/creators/user1`);
    const profData = await profRes.json();
    assert.strictEqual(profRes.status, 200);
    assert.ok(profData.user);
    assert.strictEqual(profData.user.username, 'user1');
    assert.ok(typeof profData.stats.totalSpots === 'number');
    assert.ok(typeof profData.stats.totalViews === 'number');
    assert.ok(Array.isArray(profData.spots));
  });

  it('9. User Self-Account Deletion with complete cascade clean-up', async () => {
    await checkServer();

    // Register a temporary throwaway user
    const tempRand = Math.random().toString(36).substring(2, 7);
    const tempUsername = `temp_${tempRand}`;
    const tempEmail = `temp_${tempRand}@spotpop.in`;

    const regRes = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: tempUsername,
        displayName: `Temp ${tempRand}`,
        email: tempEmail,
        password: 'TempPassword123!',
      }),
    });
    const reg = await regRes.json();
    assert.ok(reg.token);

    // Create a spot for this temp user
    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`,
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
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId || `rzp_${Date.now()}`,
        razorpayPaymentId: `pay_test_${Date.now()}`,
        razorpaySignature: 'simulated_test_pass',
      }),
    });
    const verifyData = await verifyRes.json();
    const spotId = verifyData.spot?.id;
    assert.ok(spotId);

    // Now delete own account via DELETE /users/me
    const deleteRes = await fetch(`${BASE_URL}/users/me`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${reg.token}`,
      },
    });
    const deleteData = await deleteRes.json();
    assert.strictEqual(deleteRes.status, 200, `Delete account must succeed: ${JSON.stringify(deleteData)}`);
    assert.strictEqual(deleteData.success, true);

    // Verify user no longer exists
    const checkMeRes = await fetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.strictEqual(checkMeRes.status, 401, 'Deleted user token must no longer authenticate');

    // Verify spot was cascade deleted
    const checkSpotRes = await fetch(`${BASE_URL}/spots/${spotId}`);
    assert.strictEqual(checkSpotRes.status, 404, 'Deleted user spots must be cascade deleted');
  });
});
