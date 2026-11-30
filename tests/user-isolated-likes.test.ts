import test from 'node:test';
import assert from 'node:assert';
import { Database } from '../server/database';
import { Spot } from '../src/types';

test('User-Isolated Social Likes & Account Switching Integrity', async (t) => {
  const db = new Database(false); // in-memory isolated instance

  const user1 = db.addUser({
    id: 'usr_user1',
    username: 'user1',
    displayName: 'User 1',
    email: 'user1@spotpop.in',
    role: 'user',
    ownedSpotIds: [],
    createdAt: new Date().toISOString(),
  });

  const user2 = db.addUser({
    id: 'usr_user2',
    username: 'user2',
    displayName: 'User 2',
    email: 'user2@spotpop.in',
    role: 'user',
    ownedSpotIds: [],
    createdAt: new Date().toISOString(),
  });

  const spot = {
    id: 'sp_like_test_1',
    ownerId: 'usr_creator',
    creatorName: 'creator',
    title: 'Popular Pop',
    tier: 'big_pop' as const,
    x: 0,
    y: 0,
    width: 170,
    height: 210,
    rotation: 0,
    createdAt: new Date().toISOString(),
    status: 'published' as const,
    likesCount: 0,
  } as unknown as Spot;
  db.addSpot(spot);

  await t.test('user1 liking a spot isolates like to user1 only', () => {
    const updated = db.toggleSpotLike(spot.id, true, user1.id);
    assert.ok(updated);
    assert.strictEqual(updated.likesCount, 1);
    assert.ok(updated.likedUserIds?.includes(user1.id));
    assert.strictEqual(updated.likedUserIds?.includes(user2.id), false, 'user2 must not be marked as having liked');
  });

  await t.test('user2 liking the same spot increments count and records both user IDs', () => {
    const updated = db.toggleSpotLike(spot.id, true, user2.id);
    assert.ok(updated);
    assert.strictEqual(updated.likesCount, 2);
    assert.ok(updated.likedUserIds?.includes(user1.id));
    assert.ok(updated.likedUserIds?.includes(user2.id));
  });

  await t.test('user1 unliking does not remove user2 like', () => {
    const updated = db.toggleSpotLike(spot.id, false, user1.id);
    assert.ok(updated);
    assert.strictEqual(updated.likesCount, 1);
    assert.strictEqual(updated.likedUserIds?.includes(user1.id), false);
    assert.ok(updated.likedUserIds?.includes(user2.id));
  });

  await t.test('duplicate like call by same user does not artificially inflate count', () => {
    db.toggleSpotLike(spot.id, true, user2.id);
    const updated = db.toggleSpotLike(spot.id, true, user2.id);
    assert.ok(updated);
    assert.strictEqual(updated.likesCount, 1, 'Duplicate like must remain 1');
    assert.strictEqual(updated.likedUserIds?.filter(u => u === user2.id).length, 1);
  });
});
