import assert from 'node:assert/strict';
import test from 'node:test';
import { latestRunnableRelease, pinFleetData, trackLatestData } from './fleetTarget';

const releases = [
  { 'id': 6, 'status': 'failed', 'is final': true },
  { 'id': 5, 'status': 'success', 'is final': false },
  { 'id': 4, 'status': 'success', 'is final': true, 'is invalidated': true },
  { 'id': 3, 'status': 'success', 'is final': true, 'is passing tests': true, 'is invalidated': false },
  { 'id': 2, 'status': 'success', 'is final': true },
];

test('the latest release is the newest successful, final and valid one', () => {
  assert.equal(latestRunnableRelease(releases)?.id, 3);
  assert.equal(latestRunnableRelease([]), undefined);
});

test('tracking the latest release also sets it, pinning stops the tracking', () => {
  assert.deepEqual(trackLatestData(releases), {
    'should track latest release': true,
    'should be running-release': 3,
  });
  assert.deepEqual(trackLatestData([]), { 'should track latest release': true, 'should be running-release': null });
  assert.deepEqual(pinFleetData(2), { 'should track latest release': false, 'should be running-release': 2 });
});
