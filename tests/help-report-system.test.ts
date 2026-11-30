import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../server/database';

test('Help & Issue Reporting Protocol', async (t) => {
  await t.test('accepts general issue report without spotId', async () => {
    const report = await db.addReport({
      spotId: 'General',
      reason: 'bug',
      type: 'bug',
      details: 'Minimap zoom button does not center properly on mobile viewport',
      reporterEmail: 'tester@spotpop.in',
      reporterUsername: 'tester',
    });

    assert.ok(report.id.startsWith('rep_'));
    assert.equal(report.spotId, 'General');
    assert.equal(report.status, 'pending');
    assert.equal(report.type, 'bug');
    assert.equal(report.reporterUsername, 'tester');
  });

  await t.test('accepts spot-specific moderation issue report', async () => {
    const report = await db.addReport({
      spotId: 'sp_test_123',
      reason: 'inappropriate',
      type: 'inappropriate',
      details: 'Offensive language on note card',
      reporterEmail: 'user@example.com',
    });

    assert.ok(report.id.startsWith('rep_'));
    assert.equal(report.spotId, 'sp_test_123');
    assert.equal(report.status, 'pending');
  });

  await t.test('admin can resolve report with action "resolve"', async () => {
    const report = await db.addReport({
      spotId: 'General',
      reason: 'help',
      type: 'help',
      details: 'How do I add voice audio to my big pop?',
      reporterEmail: 'novice@spotpop.in',
    });

    const updated = await db.updateReport(report.id, {
      status: 'resolved',
      reviewedBy: 'Admin',
      reviewedAt: new Date().toISOString(),
    });

    assert.ok(updated);
    assert.equal(updated.status, 'resolved');
    assert.equal(updated.reviewedBy, 'Admin');
  });

  await t.test('admin can delete resolved or dismissed reports', async () => {
    const report = await db.addReport({
      spotId: 'General',
      reason: 'other',
      type: 'other',
      details: 'Testing delete ticket functionality',
    });

    const beforeDelete = db.getReports().some(r => r.id === report.id);
    assert.equal(beforeDelete, true);

    const deleted = await db.deleteReport(report.id);
    assert.equal(deleted, true);

    const afterDelete = db.getReports().some(r => r.id === report.id);
    assert.equal(afterDelete, false);
  });
});
