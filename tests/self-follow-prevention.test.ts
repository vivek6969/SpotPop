import { describe, it } from 'node:test';
import assert from 'node:assert';
import { db } from '../server/database';

describe('Self-Follow & Self-Discover Elimination Integrity', () => {
  it('strictly excludes viewer from auto-suggestions / discover list', () => {
    // Search for "user" with viewer "user4"
    const results = db.getSuggestions('user', 'users', 10, 'user4');
    const hasUser4 = results.users.some(
      u => u.username.toLowerCase() === 'user4' || u.id === 'usr_user4' || u.displayName.toLowerCase() === 'user 4'
    );
    assert.strictEqual(hasUser4, false, 'Viewer user4 must never appear in their own discover/suggestions results');

    // Also test by user id 'usr_user4'
    const resultsById = db.getSuggestions('user', 'users', 10, 'usr_user4');
    const hasUser4ById = resultsById.users.some(
      u => u.username.toLowerCase() === 'user4' || u.id === 'usr_user4' || u.displayName.toLowerCase() === 'user 4'
    );
    assert.strictEqual(hasUser4ById, false, 'Viewer usr_user4 must never appear in discover results');
  });

  it('strictly rejects self-follow attempts in backend', () => {
    // Attempt 1: by same username
    const res1 = db.followUser('user4', 'user4');
    assert.strictEqual(res1.isFollowing, false, 'Cannot follow oneself (same username)');
    assert.strictEqual(res1.followStatus, 'not_following');

    // Attempt 2: by username and id
    const res2 = db.followUser('user4', 'usr_user4');
    assert.strictEqual(res2.isFollowing, false, 'Cannot follow oneself (username to id)');
    assert.strictEqual(res2.followStatus, 'not_following');

    // Attempt 3: by username and displayName
    const res3 = db.followUser('user4', 'User 4');
    assert.strictEqual(res3.isFollowing, false, 'Cannot follow oneself (username to displayName)');
    assert.strictEqual(res3.followStatus, 'not_following');
  });

  it('ensures user never locked out of their own pop or shown to follow themselves on locked card', () => {
    const spotId = `test_spot_${Date.now()}`;
    const testSpot = {
      id: spotId,
      ownerId: 'usr_user4',
      creatorName: 'User 4',
      tier: 'mini' as const,
      shape: 'square' as const,
      background: 'yellow',
      x: 100,
      y: 100,
      rotation: 0,
      status: 'active' as const,
      visibility: 'friends_only' as const,
      content: { headline: 'Test Self Pop' },
      createdAt: new Date().toISOString(),
    };
    db.addSpot(testSpot as any);

    try {
      // Fetch spots as viewer user4
      const spotsForUser4 = db.getSpots('user4');
      const spot = spotsForUser4.find(s => s.id === spotId);
      assert.ok(spot, 'Spot should be visible to its creator');
      assert.strictEqual(spot.isLocked, false, 'Creator must never be locked out of their own spot');
    } finally {
      db.deleteSpot(spotId);
    }
  });
});
