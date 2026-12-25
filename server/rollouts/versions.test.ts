import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeviceState } from './api';
import { importMissing, releasesOfVersion, versionsFor, type VersionRelease } from './versions';

const device = (deviceTypeId: number, os: string | null, supervisor: string | null = '20.1.2') =>
  ({ deviceTypeId, os: { version: os }, supervisor: { version: supervisor } }) as DeviceState;

const catalog: Record<number, VersionRelease[]> = {
  1: [
    { version: '9.4.3', releaseId: 1 },
    { version: '9.4.3+rev1', releaseId: 2, knownIssues: ['slow'] },
    { version: '6.10.24', releaseId: 3 },
    { version: '6.7.7', releaseId: 4 },
  ],
  2: [
    { version: '9.4.3', releaseId: 5 },
    { version: '9.3.3+rev2', releaseId: 6 },
  ],
};
const source = async (_kind: string, deviceTypeId: number) => catalog[deviceTypeId] ?? [];

test('the versions that a device of the fleet can go to, once each and the newest first', async () => {
  const devices = [device(1, 'balenaOS 6.7.7'), device(1, null), device(2, 'balenaOS 9.3.3+rev2'), device(3, null)];
  assert.deepEqual(await versionsFor(source, 'os', devices), [
    { version: '9.4.3', knownIssues: ['slow'] },
    { version: '6.10.24' },
  ]);
});

test('each device type gets the latest revision it has of the version', async () => {
  const devices = [device(1, 'balenaOS 6.7.7'), device(2, 'balenaOS 9.3.3'), device(3, null)];
  const releases = await releasesOfVersion(source, 'os', devices, '9.4.3');
  assert.deepEqual(
    [...releases].map(([type, { releaseId }]) => [type, releaseId]),
    [
      [1, 2],
      [2, 5],
    ],
  );
  // all are there: nothing to import
  assert.deepEqual(await importMissing('Bearer user', releases), releases);
});
