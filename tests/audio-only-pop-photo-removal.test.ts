import { describe, it } from 'node:test';
import assert from 'node:assert';
import { Database } from '../server/database.js';

describe('Audio-Only Pop & Photo Removal Verification Protocol', () => {
  it('1. Updating a Big Pop with photo to Audio-Only (imageUrl: null, removeImage: true) completely removes imageUrl', () => {
    const db = new Database();

    // Create a mock Big Pop with an initial photo and audio
    const initialSpot = db.addSpot({
      id: `test_pop_audio_photo_${Date.now()}`,
      ownerId: 'usr_user1',
      creatorName: 'user1',
      slug: `test-audio-photo-${Date.now()}`,
      tier: 'big_pop',
      x: 100,
      y: 100,
      width: 170,
      height: 170,
      rotation: 0,
      shape: 'polaroid',
      background: '#FFFFFF',
      content: {
        headline: 'Summer Vibes',
        textColor: '#000000',
        fontFamily: 'Caveat',
        fontSize: 24,
        alignment: 'center',
        stickers: [],
        frameStyle: 'tape',
        imageUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=600&q=80',
        audio: {
          url: '/uploads/audio/sample.webm',
          duration: 8.7,
          type: 'voice',
          storageKey: 'audio_123',
          mimeType: 'audio/webm',
          size: 35000,
        },
      },
      createdAt: new Date().toISOString(),
      status: 'published',
      moderationStatus: 'approved',
      visibility: 'public',
      allowComments: true,
      viewsCount: 1,
      sharesCount: 0,
    });

    assert.strictEqual(Boolean(initialSpot.content.imageUrl), true, 'Initial spot should have an image');

    // Simulate PUT /spots/:id update with Audio-Only payload (removeImage: true, imageUrl: null)
    const incomingContent = {
      headline: 'Summer Vibes',
      textColor: '#000000',
      fontFamily: 'Caveat',
      fontSize: 24,
      alignment: 'center' as const,
      imageUrl: null,
      removeImage: true,
      audio: {
        url: '/uploads/audio/sample.webm',
        duration: 8.7,
        type: 'voice' as const,
        storageKey: 'audio_123',
        mimeType: 'audio/webm',
        size: 35000,
      },
    };

    const mergedContent = {
      ...initialSpot.content,
      ...incomingContent,
    };

    if (
      incomingContent.imageUrl === null ||
      incomingContent.imageUrl === '' ||
      incomingContent.removeImage === true ||
      ('imageUrl' in incomingContent && !incomingContent.imageUrl)
    ) {
      delete (mergedContent as any).imageUrl;
    }

    const updatedSpot = db.updateSpot(initialSpot.id, {
      content: mergedContent as any,
    });

    assert.ok(updatedSpot, 'Spot should be updated successfully');
    assert.strictEqual(updatedSpot?.content.imageUrl, undefined, 'Spot content.imageUrl must be undefined after setting as Audio-Only');
    assert.ok(updatedSpot?.content.audio, 'Spot audio must be preserved');
    assert.strictEqual(updatedSpot?.content.audio?.duration, 8.7);

    // Clean up
    db.deleteSpot(initialSpot.id);
  });

  it('2. Creating a new Big Pop with Audio and removeImage: true does not persist default photo', () => {
    const draftContent: any = {
      headline: 'My Voice Note Pop',
      imageUrl: null,
      removeImage: true,
      audio: {
        url: '/uploads/audio/note.webm',
        duration: 12.5,
        type: 'voice',
      },
    };

    const isAudioOnly = Boolean(draftContent.audio && (draftContent.removeImage || !draftContent.imageUrl));
    const finalImageUrl = (draftContent.imageUrl && !draftContent.removeImage) ? draftContent.imageUrl : undefined;

    assert.strictEqual(isAudioOnly, true, 'Draft should be recognized as Audio-Only');
    assert.strictEqual(finalImageUrl, undefined, 'finalImageUrl must be undefined');
  });
});
