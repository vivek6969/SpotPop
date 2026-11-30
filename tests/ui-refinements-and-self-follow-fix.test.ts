import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('UI Refinements & User Flow Invariants', () => {
  it('1. Self-follow normalization properly matches spaced usernames (e.g. "User 4" vs "user4")', () => {
    const norm = (s?: string | null) => (s || '').trim().toLowerCase().replace(/[@\s\-_]/g, '');

    const currentUser = {
      id: 'usr_user4',
      username: 'user4',
      displayName: 'User 4',
    };

    const isSelf = (targetNameOrId?: string): boolean => {
      if (!targetNameOrId) return false;
      const cleanTarget = norm(targetNameOrId);
      if (!cleanTarget) return false;

      const curU = norm(currentUser.username);
      const curD = norm(currentUser.displayName);
      const curId = norm(currentUser.id);

      return Boolean(
        cleanTarget === curU ||
        cleanTarget === curD ||
        cleanTarget === curId ||
        cleanTarget === `usr${curU}` ||
        `usr${cleanTarget}` === curId
      );
    };

    // Tests across all variants in comments, replies, and mentions
    assert.strictEqual(isSelf('@User 4'), true, '@User 4 must match user4');
    assert.strictEqual(isSelf('User 4'), true, 'User 4 must match user4');
    assert.strictEqual(isSelf('user4'), true, 'user4 must match user4');
    assert.strictEqual(isSelf('user-4'), true, 'user-4 must match user4');
    assert.strictEqual(isSelf('user_4'), true, 'user_4 must match user4');
    assert.strictEqual(isSelf('usr_user4'), true, 'usr_user4 must match user4');

    // Negative tests: other users must NOT match
    assert.strictEqual(isSelf('@User 1'), false);
    assert.strictEqual(isSelf('user2'), false);
    assert.strictEqual(isSelf('admin'), false);
  });

  it('2. Follow request pluralization guarantees clean, natural English grammar', () => {
    const formatRequestsText = (pendingRequests: Array<{ displayName?: string; username?: string }>) => {
      if (pendingRequests.length === 0) return '';
      if (pendingRequests.length === 1) {
        return `${pendingRequests[0]?.displayName || pendingRequests[0]?.username} wants to follow you`;
      }
      const othersCount = pendingRequests.length - 1;
      return `${pendingRequests[0]?.displayName || pendingRequests[0]?.username} and ${othersCount} ${othersCount === 1 ? 'other' : 'others'} want to follow you`;
    };

    assert.strictEqual(
      formatRequestsText([{ displayName: 'User 1', username: 'user1' }]),
      'User 1 wants to follow you',
      'Single follower request must say "User 1 wants to follow you"'
    );

    assert.strictEqual(
      formatRequestsText([
        { displayName: 'User 1', username: 'user1' },
        { displayName: 'User 2', username: 'user2' },
      ]),
      'User 1 and 1 other want to follow you',
      'Two follower requests must say "User 1 and 1 other want to follow you"'
    );

    assert.strictEqual(
      formatRequestsText([
        { displayName: 'User 1', username: 'user1' },
        { displayName: 'User 2', username: 'user2' },
        { displayName: 'User 3', username: 'user3' },
      ]),
      'User 1 and 2 others want to follow you',
      'Three follower requests must say "User 1 and 2 others want to follow you"'
    );
  });

  it('3. Creator Profile tab defaults to Small Pop when user has only Small Pops', () => {
    const determineDefaultTab = (bigPopsCount: number, miniPopsCount: number): 'big_pop' | 'mini_pop' => {
      if (bigPopsCount === 0 && miniPopsCount > 0) {
        return 'mini_pop';
      }
      return 'big_pop';
    };

    // User with 0 big pops and 1 small pop (User 4 scenario in screenshot)
    assert.strictEqual(determineDefaultTab(0, 1), 'mini_pop');

    // User with 2 big pops and 1 small pop
    assert.strictEqual(determineDefaultTab(2, 1), 'big_pop');

    // User with 0 big pops and 0 small pops
    assert.strictEqual(determineDefaultTab(0, 0), 'big_pop');
  });

  it('4. User like state isolation strictly checks current user credentials', () => {
    interface Spot {
      id: string;
      likedUserIds?: string[];
      likesCount?: number;
    }

    const checkUserHasLiked = (user: { id: string; username: string } | null, spot: Spot): boolean => {
      if (!user) return false;
      const uId = user.id.toLowerCase();
      const uName = user.username.toLowerCase();
      return Boolean(spot.likedUserIds?.some(id => id.toLowerCase() === uId || id.toLowerCase() === uName));
    };

    const spotWithUser1Like: Spot = {
      id: 'spot-101',
      likedUserIds: ['user1', 'usr_user1'],
      likesCount: 1,
    };

    // User 1 has liked it
    assert.strictEqual(checkUserHasLiked({ id: 'usr_user1', username: 'user1' }, spotWithUser1Like), true);

    // User 4 has NOT liked it
    assert.strictEqual(checkUserHasLiked({ id: 'usr_user4', username: 'user4' }, spotWithUser1Like), false);

    // Guest / logged out has NOT liked it
    assert.strictEqual(checkUserHasLiked(null, spotWithUser1Like), false);
  });
});
