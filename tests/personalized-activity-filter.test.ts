import test from 'node:test';
import assert from 'node:assert';
import { Database } from '../server/database';
import { Spot, User } from '../src/types';

test('Personalized Notification & Activity Feed Integrity', async (t) => {
  const db = new Database(false); // in-memory isolated instance

  // Setup test users: Alice, Bob (friend Alice follows), Charlie (stranger), Dan (mentions Alice)
  const alice = db.addUser({
    id: 'usr_alice',
    username: 'alice',
    displayName: 'Alice Explorer',
    email: 'alice@spotpop.in',
    role: 'user',
    ownedSpotIds: [],
    createdAt: new Date().toISOString(),
  });

  const bob = db.addUser({
    id: 'usr_bob',
    username: 'bob',
    displayName: 'Bob Creator',
    email: 'bob@spotpop.in',
    role: 'user',
    ownedSpotIds: [],
    createdAt: new Date().toISOString(),
  });

  const charlie = db.addUser({
    id: 'usr_charlie',
    username: 'charlie',
    displayName: 'Charlie Stranger',
    email: 'charlie@spotpop.in',
    role: 'user',
    ownedSpotIds: [],
    createdAt: new Date().toISOString(),
  });

  // Alice follows Bob
  db.followUser(alice.id, bob.id);

  // 1. Bob creates a pop (friend activity)
  const bobSpot = {
    id: 'sp_bob_1',
    ownerId: bob.id,
    creatorName: bob.username,
    title: "Bob's Pop",
    tier: 'big_pop' as const,
    x: 10,
    y: 10,
    width: 170,
    height: 210,
    rotation: 0,
    createdAt: new Date().toISOString(),
    status: 'published' as const,
  } as unknown as Spot;
  db.addSpot(bobSpot);

  // 2. Charlie (stranger) creates 5 pops (stranger spam)
  for (let i = 1; i <= 5; i++) {
    const charlieSpot = {
      id: `sp_charlie_${i}`,
      ownerId: charlie.id,
      creatorName: charlie.username,
      title: `Charlie Stranger Pop ${i}`,
      tier: 'mini_pop' as const,
      x: 100 * i,
      y: 100 * i,
      width: 110,
      height: 140,
      rotation: 0,
      createdAt: new Date().toISOString(),
      status: 'published' as const,
    } as unknown as Spot;
    db.addSpot(charlieSpot);
  }

  // 3. Charlie mentions Alice in a new pop
  const mentionSpot = {
    id: 'sp_charlie_mention',
    ownerId: charlie.id,
    creatorName: charlie.username,
    title: 'Collaborating with @alice',
    description: 'Check out this awesome pop with @alice!',
    tier: 'mini_pop' as const,
    x: 50,
    y: 50,
    width: 110,
    height: 140,
    rotation: 0,
    createdAt: new Date().toISOString(),
    status: 'published' as const,
  } as unknown as Spot;
  db.addSpot(mentionSpot);

  // 4. Alice creates a pop, and Charlie likes it
  const aliceSpot = {
    id: 'sp_alice_1',
    ownerId: alice.id,
    creatorName: alice.username,
    title: "Alice's Pop",
    tier: 'big_pop' as const,
    x: 200,
    y: 200,
    width: 170,
    height: 210,
    rotation: 0,
    createdAt: new Date().toISOString(),
    status: 'published' as const,
  } as unknown as Spot;
  db.addSpot(aliceSpot);
  alice.ownedSpotIds = [aliceSpot.id];
  db.toggleSpotLike(aliceSpot.id, true);

  // 5. Charlie comments on Alice's spot
  db.addComment(aliceSpot.id, {
    authorName: charlie.displayName,
    text: 'Love your pop @alice!',
  });

  await t.test('Alice receives only friend creations, mentions, spot interactions and updates', () => {
    const aliceFeed = db.getPersonalizedActivity('alice');

    // Feed should contain:
    // - Bob's pop claim (friend Alice follows)
    // - Charlie's mention of @alice
    // - Like on Alice's spot
    // - Comment on Alice's spot mentioning @alice
    // It should NOT contain Charlie's 5 stranger pop claims!
    const strangerSpam = aliceFeed.filter(
      a => a.creatorName === 'charlie' && a.type === 'claimed' && !a.message.includes('@alice')
    );
    assert.strictEqual(strangerSpam.length, 0, 'Stranger pop claims must be excluded from personalized feed');

    const bobClaim = aliceFeed.find(a => a.creatorName === 'bob' && a.type === 'claimed');
    assert.ok(bobClaim, "Alice should see friend Bob's pop creation");

    const mentionEvent = aliceFeed.find(a => a.message.includes('@alice'));
    assert.ok(mentionEvent, 'Alice should see events mentioning @alice');

    const spotLikeEvent = aliceFeed.find(a => a.spotId === aliceSpot.id && a.type === 'liked');
    assert.ok(spotLikeEvent, "Alice should see likes received on her own spot");

    const spotCommentEvent = aliceFeed.find(a => a.spotId === aliceSpot.id && a.message.includes('commented on'));
    assert.ok(spotCommentEvent, "Alice should see comments on her own spot");
  });

  await t.test('Unauthenticated guest receives only system milestones and no stranger spam', () => {
    const guestFeed = db.getPersonalizedActivity();
    assert.ok(guestFeed.length > 0, 'Guest receives curated announcement/milestone');

    const strangerSpam = guestFeed.filter(a => a.type === 'claimed' && a.creatorName !== 'SpotPop');
    assert.strictEqual(strangerSpam.length, 0, 'Guest must not be flooded with raw stranger claims');
  });

  await t.test('Global feed scope returns all canvas activities when explicitly requested', () => {
    const globalFeed = db.getActivity();
    assert.ok(globalFeed.length >= 5, 'Global feed retains full canvas activity list');
  });
});
