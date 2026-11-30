import test from 'node:test';
import assert from 'node:assert';
import { Database } from '../server/database';
import { Spot, User } from '../src/types';

test('Comprehensive Cascade Deletion & Orphan Purge Protocol', async (t) => {
  const db = new Database(false); // in-memory non-persistent instance

  await t.test('deleteSpot cascades to comments, activities, reports, and connected spots', () => {
    // 1. Create a creator and a test spot
    const creator = db.addUser({
      id: 'usr_test_creator',
      username: 'test_creator',
      email: 'creator@test.com',
      displayName: 'Creator One',
      role: 'user',
      ownedSpotIds: [],
      createdAt: new Date().toISOString(),
    });
    const spot = {
      id: 'sp_cascade_test_1',
      ownerId: creator.id,
      creatorName: creator.username,
      tier: 'big_pop' as const,
      x: 100,
      y: 100,
      rotation: 0,
      width: 170,
      height: 210,
      createdAt: new Date().toISOString(),
      likesCount: 0,
      viewsCount: 0,
      status: 'published' as const,
      content: { headline: 'Cascade Test Spot' },
    } as unknown as Spot;
    db.addSpot(spot);

    // 2. Add comments to this spot
    const comment1 = db.addComment(spot.id, { authorName: 'Visitor 1', text: 'Great pop!' });
    const comment2 = db.addComment(spot.id, { authorName: 'Visitor 2', text: 'Amazing!' });

    // 3. Add activity referencing this spot
    db.addActivity({
      id: 'act_test_cascade_1',
      type: 'claimed',
      spotId: spot.id,
      creatorName: creator.username,
      tier: 'big_pop',
      message: `${creator.username} claimed a Big Pop!`,
      timestamp: new Date().toISOString(),
    });

    // 4. Add report referencing this spot
    db.addReport({
      spotId: spot.id,
      reason: 'inappropriate',
      details: 'Test report',
      reporterUsername: 'visitor1',
    });

    // 5. Connect another spot to this spot
    const anotherSpot = {
      id: 'sp_cascade_test_neighbor',
      creatorName: 'OtherCreator',
      tier: 'mini_pop' as const,
      x: 300,
      y: 300,
      rotation: 0,
      width: 170,
      height: 170,
      createdAt: new Date().toISOString(),
      likesCount: 0,
      viewsCount: 0,
      status: 'published' as const,
      connectedSpotIds: [spot.id],
      content: { headline: 'Connected Neighbor' },
    } as unknown as Spot;
    db.addSpot(anotherSpot);

    // Verify entities exist before deletion
    assert.strictEqual(db.getCommentsBySpotId(spot.id).length, 2);
    assert.ok(db.getAllComments().some(c => c.spotId === spot.id));
    assert.ok(db.getActivity().some(a => a.spotId === spot.id));
    assert.ok(db.getReports().some(r => r.spotId === spot.id));

    // Delete the spot
    const deleted = db.deleteSpot(spot.id);
    assert.strictEqual(deleted, true);

    // Verify spot is deleted
    assert.strictEqual(db.getSpotById(spot.id), undefined);

    // VERIFY CASCADE: Comments are 100% wiped
    assert.strictEqual(db.getCommentsBySpotId(spot.id).length, 0);
    assert.strictEqual(db.getAllComments().some(c => c.spotId === spot.id), false);

    // VERIFY CASCADE: Activities on this spot are 100% wiped
    assert.strictEqual(db.getActivity().some(a => a.spotId === spot.id), false);

    // VERIFY CASCADE: Reports on this spot are 100% wiped
    assert.strictEqual(db.getReports().some(r => r.spotId === spot.id), false);

    // VERIFY CASCADE: Neighbor spot pruned this deleted spot from connectedSpotIds
    const refreshedNeighbor = db.getSpotById(anotherSpot.id);
    assert.ok(refreshedNeighbor);
    assert.strictEqual(refreshedNeighbor?.connectedSpotIds?.includes(spot.id), false);

    // VERIFY CASCADE: Creator ownedSpotIds is pruned
    const refreshedCreator = db.getUserById(creator.id);
    assert.strictEqual((refreshedCreator?.ownedSpotIds || []).includes(spot.id), false);
  });

  await t.test('deleteUser cascades to all spots, comments, activities, reports, and follows', () => {
    // 1. Create a user with spots, comments, and activities
    const user = db.addUser({
      id: 'usr_user_to_wipe',
      username: 'user_to_wipe',
      email: 'wipe@test.com',
      displayName: 'User To Wipe',
      role: 'user',
      ownedSpotIds: [],
      createdAt: new Date().toISOString(),
    });
    const userSpot = {
      id: 'sp_cascade_test_user_spot',
      ownerId: user.id,
      creatorName: user.username,
      tier: 'mini_pop' as const,
      x: 500,
      y: 500,
      rotation: 0,
      width: 170,
      height: 170,
      createdAt: new Date().toISOString(),
      likesCount: 0,
      viewsCount: 0,
      status: 'published' as const,
      content: { headline: 'User Spot to Wipe' },
    } as unknown as Spot;
    db.addSpot(userSpot);

    // Add comment on their spot
    db.addComment(userSpot.id, { authorName: 'Fan', text: 'Nice!' });

    // Add comment authored by the user on someone else\'s spot
    const otherSpot = db.getAllSpotsForAdmin()[0];
    if (otherSpot) {
      db.addComment(otherSpot.id, { authorName: user.username, text: 'Comment by user to wipe' });
    }

    // Add activity for this user
    db.addActivity({
      id: 'act_user_wipe',
      type: 'claimed',
      spotId: userSpot.id,
      creatorName: user.username,
      tier: 'mini_pop',
      message: `${user.username} claimed a spot!`,
      timestamp: new Date().toISOString(),
    });

    // Add report filed by this user
    db.addReport({
      reason: 'general_help',
      details: 'Help report by user to wipe',
      reporterUsername: user.username,
    });

    // Verify user exists
    assert.ok(db.getUserById(user.id));

    // Delete user
    const deleted = db.deleteUser(user.id);
    assert.strictEqual(deleted, true);

    // Verify user is gone
    assert.strictEqual(db.getUserById(user.id), undefined);

    // VERIFY CASCADE: All user spots are deleted
    assert.strictEqual(db.getSpotById(userSpot.id), undefined);

    // VERIFY CASCADE: All comments on user spots and authored by user are deleted
    assert.strictEqual(db.getAllComments().some(c => c.spotId === userSpot.id), false);
    assert.strictEqual(db.getAllComments().some(c => c.authorName.toLowerCase() === user.username.toLowerCase()), false);

    // VERIFY CASCADE: Activities created by user are deleted
    assert.strictEqual(db.getActivity().some(a => a.creatorName?.toLowerCase() === user.username.toLowerCase()), false);

    // VERIFY CASCADE: Reports filed by user are deleted
    assert.strictEqual(db.getReports().some(r => r.reporterUsername?.toLowerCase() === user.username.toLowerCase()), false);
  });

  await t.test('purgeOrphanedData sweeps legacy orphaned records', () => {
    // Inject orphaned comment and activity pointing to non-existent spot
    const fakeSpotId = 'sp_nonexistent_9999';
    (db as any).data.comments.push({
      id: 'cmt_orphaned_1',
      spotId: fakeSpotId,
      authorName: 'Ghost',
      text: 'Ghost comment',
      createdAt: new Date().toISOString(),
      likesCount: 0,
    });
    (db as any).data.activity.push({
      id: 'act_orphaned_1',
      type: 'claimed',
      spotId: fakeSpotId,
      creatorName: 'GhostUser',
      tier: 'mini_pop',
      message: 'Ghost activity',
      timestamp: new Date().toISOString(),
    });

    assert.ok((db as any).data.comments.some((c: any) => c.id === 'cmt_orphaned_1'));

    // Run sweep
    const result = db.purgeOrphanedData();
    assert.ok(result.purgedComments >= 1);
    assert.ok(result.purgedActivities >= 1);

    // Verify orphans are gone
    assert.strictEqual((db as any).data.comments.some((c: any) => c.id === 'cmt_orphaned_1'), false);
    assert.strictEqual((db as any).data.activity.some((a: any) => a.id === 'act_orphaned_1'), false);
  });
});
