import { describe, it } from 'node:test';
import assert from 'node:assert';
import { db } from '../server/database';
import { PRODUCTS, ProductTier } from '../src/types';

describe('Concurrent Pop Creation & Spatial Collision Stress Test', () => {
  it('allocates 25 concurrent coordinates simultaneously with zero collision', async () => {
    const createdSpotIds: string[] = [];

    try {
      // Launch 25 simultaneous allocations in parallel
      const tasks = Array.from({ length: 25 }).map(async (_, idx) => {
        const tier: ProductTier = idx % 2 === 0 ? 'mini_pop' : 'big_pop';
        const product = PRODUCTS[tier];
        // autoReserve = true to lock concurrency reservation
        const allocation = db.allocateCoordinate(product.width, product.height, true);

        const spotId = `concurrent_spot_${idx}_${Date.now()}`;
        createdSpotIds.push(spotId);

        const newSpot = {
          id: spotId,
          ownerId: 'usr_user1',
          creatorName: `User_${idx}`,
          slug: `concurrent-${idx}-${Date.now()}`,
          tier,
          x: allocation.x,
          y: allocation.y,
          width: product.width,
          height: product.height,
          rotation: allocation.rotation,
          shape: 'sticky' as const,
          background: '#FFF8E7',
          content: { headline: `Concurrent Pop #${idx}` },
          createdAt: new Date().toISOString(),
          status: 'published' as const,
          viewsCount: 0,
          sharesCount: 0,
          moderationStatus: 'approved' as const,
        };

        // Immediately insert and release reservation
        db.addSpot(newSpot as any);
        if (allocation.reservationId) {
          db.releaseReservation(allocation.reservationId);
        }

        return newSpot;
      });

      const allocatedSpots = await Promise.all(tasks);
      assert.strictEqual(allocatedSpots.length, 25, 'All 25 spots must be allocated and created successfully');

      // Check collision between all pairs of created spots
      const PADDING = 20; // At least standard visual margin
      for (let i = 0; i < allocatedSpots.length; i++) {
        for (let j = i + 1; j < allocatedSpots.length; j++) {
          const a = allocatedSpots[i];
          const b = allocatedSpots[j];

          const dx = Math.abs(a.x - b.x);
          const dy = Math.abs(a.y - b.y);
          const minSeparationX = (a.width + b.width) / 2;
          const minSeparationY = (a.height + b.height) / 2;

          const collides = dx < minSeparationX && dy < minSeparationY;
          assert.strictEqual(
            collides,
            false,
            `Collision detected between Spot ${a.id} at (${a.x}, ${a.y}) and Spot ${b.id} at (${b.x}, ${b.y})`
          );
        }
      }
    } finally {
      for (const id of createdSpotIds) {
        db.deleteSpot(id);
      }
    }
  });

  it('handles simultaneous nearby creations around the same anchor spot without collision', async () => {
    const anchorId = `anchor_${Date.now()}`;
    const anchor = {
      id: anchorId,
      ownerId: 'usr_user2',
      creatorName: 'user2',
      slug: 'anchor-spot',
      tier: 'mini_pop' as const,
      x: 1200,
      y: 1200,
      width: 170,
      height: 170,
      rotation: 0,
      shape: 'sticky' as const,
      background: '#FFF8E7',
      content: { headline: 'Anchor Spot' },
      createdAt: new Date().toISOString(),
      status: 'published' as const,
      viewsCount: 0,
      sharesCount: 0,
      moderationStatus: 'approved' as const,
    };

    db.addSpot(anchor as any);
    const nearbySpotIds: string[] = [];

    try {
      // 8 friends simultaneously click "Claim a Spot Next to @user2" at the exact same millisecond
      const simultaneousNearbyTasks = Array.from({ length: 8 }).map(async (_, idx) => {
        const product = PRODUCTS.mini_pop;
        const allocation = db.allocateCoordinate(product.width, product.height, true, anchorId);

        const spotId = `nearby_concur_${idx}_${Date.now()}`;
        nearbySpotIds.push(spotId);

        const newSpot = {
          id: spotId,
          ownerId: `usr_user_${idx}`,
          creatorName: `Friend_${idx}`,
          slug: `nearby-${idx}-${Date.now()}`,
          tier: 'mini_pop' as const,
          x: allocation.x,
          y: allocation.y,
          width: product.width,
          height: product.height,
          rotation: allocation.rotation,
          shape: 'sticky' as const,
          background: '#FFF8E7',
          content: { headline: `Friend Pop #${idx}` },
          createdAt: new Date().toISOString(),
          status: 'published' as const,
          viewsCount: 0,
          sharesCount: 0,
          moderationStatus: 'approved' as const,
        };

        db.addSpot(newSpot as any);
        if (allocation.reservationId) {
          db.releaseReservation(allocation.reservationId);
        }

        return newSpot;
      });

      const placedSpots = await Promise.all(simultaneousNearbyTasks);
      assert.strictEqual(placedSpots.length, 8, 'All 8 simultaneous nearby spots must place successfully');

      // Verify zero collision with anchor or each other
      const allCluster = [anchor, ...placedSpots];
      for (let i = 0; i < allCluster.length; i++) {
        for (let j = i + 1; j < allCluster.length; j++) {
          const a = allCluster[i];
          const b = allCluster[j];

          const dx = Math.abs(a.x - b.x);
          const dy = Math.abs(a.y - b.y);
          const minX = (a.width + b.width) / 2;
          const minY = (a.height + b.height) / 2;

          const collides = dx < minX && dy < minY;
          assert.strictEqual(
            collides,
            false,
            `Collision detected between ${a.id} at (${a.x}, ${a.y}) and ${b.id} at (${b.x}, ${b.y})`
          );
        }
      }
    } finally {
      db.deleteSpot(anchorId);
      for (const id of nearbySpotIds) {
        db.deleteSpot(id);
      }
    }
  });
});
