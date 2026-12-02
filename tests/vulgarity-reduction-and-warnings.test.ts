import { describe, it } from 'node:test';
import assert from 'node:assert';
import { checkAndSoftenVulgarity, softenVulgarText, hasVulgarity } from '../src/utils/vulgarityFilter';

const BASE_URL = 'http://localhost:3000/api';

describe('Vulgarity Reduction, Soft-Masking & Warnings Protocol', () => {
  const checkServer = async () => {
    const res = await fetch(`${BASE_URL}/spots?limit=1`).catch(() => null);
    if (!res || !res.ok) {
      throw new Error('Dev server is not reachable at http://localhost:3000/api');
    }
  };

  it('1. Unit Test: Vulgarity detection, soft masking, casing preservation and false-positive immunity', () => {
    // 1a. Common vulgarities are softened with asterisks preserving first and last letter
    const fCheck = checkAndSoftenVulgarity('This is fucking wild');
    assert.strictEqual(fCheck.hasVulgarity, true);
    assert.strictEqual(fCheck.cleanText, 'This is f*****g wild');
    assert.ok(fCheck.warningMessage?.includes('softened'));

    const multiCheck = checkAndSoftenVulgarity('What the fuck is this bullshit and bitching?');
    assert.strictEqual(multiCheck.hasVulgarity, true);
    assert.strictEqual(multiCheck.cleanText, 'What the f**k is this b******t and b******g?');

    // 1b. Casing is strictly preserved
    const caseCheck = checkAndSoftenVulgarity('HOLY SHIT, Fuck you Asshole!');
    assert.strictEqual(caseCheck.cleanText, 'HOLY S**T, F**k you A*****e!');

    // 1c. False positive immunity: Legitimate words containing letter combinations are NOT touched
    const cleanSentence = 'The classic assistant assumed the grass was green at Dickens basement conference.';
    const fpCheck = checkAndSoftenVulgarity(cleanSentence);
    assert.strictEqual(fpCheck.hasVulgarity, false);
    assert.strictEqual(fpCheck.cleanText, cleanSentence);
  });

  it('2. Comments API: Softens vulgar language in comments without blocking the user', async () => {
    await checkServer();

    // Instant login as user1
    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user1' }),
    });
    const { token } = await loginRes.json();

    // Get a spot to comment on
    const spotsRes = await fetch(`${BASE_URL}/spots?limit=1`);
    const { spots } = await spotsRes.json();
    const targetSpot = spots[0];

    // Submit comment with vulgar language
    const commentRes = await fetch(`${BASE_URL}/spots/${targetSpot.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: 'This spot is fucking awesome and holy shit!',
      }),
    });
    const commentData = await commentRes.json();

    // Verify it is NOT blocked (HTTP 200)
    assert.strictEqual(commentRes.status, 200, 'Comment must succeed rather than being hard blocked');
    assert.strictEqual(commentData.success, true);

    // Verify text was softened
    assert.strictEqual(commentData.comment.text, 'This spot is f*****g awesome and holy s**t!');
    assert.ok(commentData.warningMessage?.includes('softened'));
  });

  it('3. Pop Creation: Softens vulgar words in headline & description while allowing spot creation', async () => {
    await checkServer();

    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user2' }),
    });
    const { token, user } = await loginRes.json();

    // Create a pop with vulgar words in headline and description
    const orderRes = await fetch(`${BASE_URL}/orders/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        productId: 'mini_pop',
        creatorName: 'user2',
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

    // Verify payment
    const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        orderId: orderData.order.id,
        razorpayOrderId: orderData.order.razorpayOrderId || `rzp_${Date.now()}`,
        razorpayPaymentId: `pay_test_${Date.now()}`,
        razorpaySignature: 'simulated_test_pass',
      }),
    });
    const verifyData = await verifyRes.json();
    assert.strictEqual(verifyRes.status, 200, 'Pop creation must succeed without blocking user');
    const spot = verifyData.spot;

    // Verify stored spot content has softened text
    assert.strictEqual(spot.content.headline, 'My f*****g cool pop');
    assert.strictEqual(spot.content.text, 'Just testing this b******g artwork');
    assert.strictEqual(spot.description, 'Holy s**t what a crazy story');
  });

  it('4. User Profile Updates: Softens vulgar words in creator bio', async () => {
    await checkServer();

    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user3' }),
    });
    const { token } = await loginRes.json();

    const updateRes = await fetch(`${BASE_URL}/creators/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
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
