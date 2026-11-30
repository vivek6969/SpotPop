import { describe, it } from 'node:test';
import assert from 'node:assert';
import { db } from '../server/database';
import { PRODUCTS } from '../src/types';

describe('Nearby Placement & Availability Logic Protocol', () => {
  it('places a new pop adjacent to the neighbor when space is available', () => {
    const neighborId = `neighbor_${Date.now()}`;
    const neighbor = {
      id: neighborId,
      ownerId: 'usr_user2',
      creatorName: 'user2',
      slug: 'user2-spot',
      tier: 'mini_pop' as const,
      x: 3500,
      y: 3500,
      width: 170,
      height: 170,
      rotation: 0,
      shape: 'sticky' as const,
      background: '#FFF8E7',
      content: { headline: 'Neighbor Spot' },
      createdAt: new Date().toISOString(),
      status: 'published' as const,
      viewsCount: 0,
      sharesCount: 0,
      moderationStatus: 'approved' as const,
    };

    db.addSpot(neighbor as any);

    try {
      const product = PRODUCTS.mini_pop;
      // Allocate coordinate requesting nearSpotId
      const allocation = db.allocateCoordinate(product.width, product.height, false, neighborId);

      // Verify the spot was placed in the vicinity of the neighbor
      const dist = Math.hypot(allocation.x - neighbor.x, allocation.y - neighbor.y);
      assert.ok(dist <= 550, `Spot should be placed near neighbor (distance was ${dist}px)`);

      // Verify it does NOT collide with the neighbor (at least card size + padding apart)
      const dx = Math.abs(allocation.x - neighbor.x);
      const dy = Math.abs(allocation.y - neighbor.y);
      const safeX = dx >= (neighbor.width / 2 + product.width / 2);
      const safeY = dy >= (neighbor.height / 2 + product.height / 2);
      assert.ok(safeX || safeY, 'Must not overlap with neighbor spot');
    } finally {
      db.deleteSpot(neighborId);
    }
  });

  it('falls back to default spiral placement if no space is available in the neighbor area', () => {
    const centerSpotId = `center_${Date.now()}`;
    const center = {
      id: centerSpotId,
      ownerId: 'usr_user2',
      creatorName: 'user2',
      slug: 'user2-crowded',
      tier: 'mini_pop' as const,
      x: 3000,
      y: 3000,
      width: 170,
      height: 170,
      rotation: 0,
      shape: 'sticky' as const,
      background: '#FFF8E7',
      content: { headline: 'Crowded Center' },
      createdAt: new Date().toISOString(),
      status: 'published' as const,
      viewsCount: 0,
      sharesCount: 0,
      moderationStatus: 'approved' as const,
    };

    // Surround the center spot entirely with spots so that the local ~550px radius is packed
    const addedIds: string[] = [centerSpotId];
    db.addSpot(center as any);

    const step = 170 + 38;
    for (let dx = -600; dx <= 600; dx += step) {
      for (let dy = -600; dy <= 600; dy += step) {
        if (dx === 0 && dy === 0) continue;
        const blockerId = `blocker_${Math.random()}`;
        addedIds.push(blockerId);
        db.addSpot({
          id: blockerId,
          ownerId: 'usr_blocker',
          creatorName: 'blocker',
          slug: 'blocker',
          tier: 'mini_pop' as const,
          x: 3000 + dx,
          y: 3000 + dy,
          width: 170,
          height: 170,
          rotation: 0,
          shape: 'sticky' as const,
          background: '#FFF8E7',
          content: { headline: 'Blocker' },
          createdAt: new Date().toISOString(),
          status: 'published' as const,
          viewsCount: 0,
          sharesCount: 0,
          moderationStatus: 'approved' as const,
        } as any);
      }
    }

    try {
      const product = PRODUCTS.mini_pop;
      // When the neighbor area is 100% blocked, allocateCoordinate must NOT fail or force overlap!
      // It must fall back to the default placement logic ("Unless use whatever logic is now")
      const allocation = db.allocateCoordinate(product.width, product.height, false, centerSpotId);
      assert.ok(allocation.x !== undefined && allocation.y !== undefined, 'Allocation must succeed');

      // It should not be within the blocked radius (must have fallen back to open canvas space)
      const dist = Math.hypot(allocation.x - 3000, allocation.y - 3000);
      assert.ok(dist > 650, `When space is unavailable in area, must fallback to open canvas (distance was ${dist}px)`);
    } finally {
      for (const id of addedIds) {
        db.deleteSpot(id);
      }
    }
  });
});
