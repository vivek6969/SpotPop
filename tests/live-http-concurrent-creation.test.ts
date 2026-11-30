import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Live HTTP API Concurrent Pop Creation Pipeline', () => {
  it('handles 10 simultaneous HTTP order creation and payment verifications without errors', async () => {
    const BASE_URL = 'http://localhost:3000/api';

    // Verify local dev server is responding
    const pingRes = await fetch(`${BASE_URL}/spots?limit=1`).catch(() => null);
    if (!pingRes || !pingRes.ok) {
      console.log('Dev server not reachable directly via http://localhost:3000; skipping live HTTP test');
      return;
    }

    // Login user1 to get auth token
    const loginRes = await fetch(`${BASE_URL}/auth/instant-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'user1' }),
    });
    const loginData = await loginRes.json();
    assert.ok(loginData.token, 'Must receive auth token for user1');

    const createdSpots: any[] = [];

    // Fire 10 simultaneous orders concurrently
    const orderPromises = Array.from({ length: 10 }).map(async (_, idx) => {
      const tier = idx % 2 === 0 ? 'mini_pop' : 'big_pop';
      const orderRes = await fetch(`${BASE_URL}/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${loginData.token}`,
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

      // Immediately verify payment
      const verifyRes = await fetch(`${BASE_URL}/orders/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${loginData.token}`,
        },
        body: JSON.stringify({
          orderId: orderData.order.id,
          razorpayOrderId: orderData.order.razorpayOrderId || `rzp_${Date.now()}_${idx}`,
          razorpayPaymentId: `pay_${Date.now()}_${idx}`,
          razorpaySignature: 'simulated_test_pass',
        }),
      });

      const verifyData = await verifyRes.json();
      assert.strictEqual(verifyRes.status, 200, `Verify must return 200 (error: ${JSON.stringify(verifyData)})`);
      assert.ok(verifyData.spot, 'Spot must be created upon verification');
      assert.strictEqual(verifyData.success, true);

      createdSpots.push(verifyData.spot);
      return verifyData.spot;
    });

    const results = await Promise.all(orderPromises);
    assert.strictEqual(results.length, 10, 'All 10 spots must succeed concurrently');

    // Verify zero spatial collision among all 10 live created spots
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

    // Cleanup created test spots
    for (const spot of results) {
      await fetch(`${BASE_URL}/spots/${spot.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${loginData.token}` },
      });
    }
  });
});
