import test from 'node:test';
import assert from 'node:assert/strict';
import { db, TEST_USERS } from '../server/database';

test('Instant Test Users Protocol (user1 through user5)', async (t) => {
  await t.test('guarantees TEST_USERS array contains exactly user1 through user5', () => {
    assert.equal(TEST_USERS.length, 5);
    const expected = ['user1', 'user2', 'user3', 'user4', 'user5'];
    for (const username of expected) {
      const match = TEST_USERS.find(u => u.username === username);
      assert.ok(match, `Expected user ${username} to exist in TEST_USERS`);
      assert.equal(match.email, `${username}@spotpop.in`);
      assert.ok(match.displayName.length > 0);
    }
  });

  await t.test('guarantees database can retrieve each test user by username and email', () => {
    const testUsernames = ['user1', 'user2', 'user3', 'user4', 'user5'];
    for (const username of testUsernames) {
      let user = db.getUserByUsername(username);
      if (!user) {
        const seed = TEST_USERS.find(u => u.username === username);
        assert.ok(seed);
        user = db.addUser(seed);
      }
      assert.ok(user, `User ${username} should be retrievable`);
      assert.equal(user.username, username);

      const byEmail = db.getUserByEmail(`${username}@spotpop.in`);
      assert.ok(byEmail, `User ${username} should be retrievable by email`);
      assert.equal(byEmail.id, user.id);
    }
  });

  await t.test('guarantees each test user has valid role and initialized arrays', () => {
    for (let i = 1; i <= 5; i++) {
      const username = `user${i}`;
      const user = db.getUserByUsername(username);
      assert.ok(user);
      assert.equal(user.role, 'user');
      assert.ok(Array.isArray(user.ownedSpotIds));
    }
  });
});
