import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDeviceListUpdateProgress,
  getDeviceUpdateActivities,
  getReleaseInstallActivity,
} from './deviceUpdateActivity';

const install = (release: number, status: string, progress?: number | null) => ({
  'is provided by-release': { __id: release },
  status,
  'download progress': progress,
});

test('release download progress is the mean over the target release services', () => {
  assert.deepEqual(
    getReleaseInstallActivity('release', 7, [
      install(7, 'Downloading', 40),
      install(7, 'Downloaded', 100),
      install(7, 'Downloading', null),
    ]),
    { kind: 'release', label: 'Release', stage: 'Downloading', progress: 47 },
  );
});

test('installs of the release being replaced do not count', () => {
  assert.equal(
    getReleaseInstallActivity('release', 7, [install(6, 'Stopping'), install(6, 'Downloading', 10)]),
    undefined,
  );
  assert.equal(getReleaseInstallActivity('release', 7, [install(7, 'Running'), install(7, 'exited')]), undefined);
  assert.equal(getReleaseInstallActivity('release', undefined, [install(7, 'Downloading', 10)]), undefined);
});

test('after the download the earliest phase is shown without a percentage', () => {
  assert.deepEqual(
    getReleaseInstallActivity('release', 7, [install(7, 'Running'), install(7, 'Starting'), install(7, 'Installing')]),
    { kind: 'release', label: 'Release', stage: 'Installing', progress: undefined },
  );
});

test('Host OS, Supervisor and release updates each get a bar, in that order', () => {
  const activities = getDeviceUpdateActivities({
    device: {
      'provisioning state': 'Running OS update',
      'provisioning progress': 50,
      'should be managed by-release': { __id: 3 },
    },
    installs: [install(3, 'Downloading', 20), install(7, 'Starting')],
    appReleaseId: 7,
  });
  assert.deepEqual(activities, [
    { kind: 'os', label: 'Host OS', stage: 'Running OS update', progress: 50 },
    { kind: 'supervisor', label: 'Supervisor', stage: 'Downloading', progress: 20 },
    { kind: 'release', label: 'Release', stage: 'Starting', progress: undefined },
  ]);
});

test('without install details the API overall progress is used', () => {
  assert.deepEqual(getDeviceUpdateActivities({ device: { 'overall progress': 63 }, installs: [] }), [
    { kind: 'release', label: 'Update', stage: 'Updating', progress: 63 },
  ]);
  assert.deepEqual(getDeviceUpdateActivities({ device: {}, installs: [] }), [
    { kind: 'release', label: 'Update', stage: 'Updating', progress: undefined },
  ]);
  assert.deepEqual(getDeviceUpdateActivities({ device: null, installs: [] }), []);
});

test('finished or failed Host OS updates get no bar here', () => {
  assert.deepEqual(
    getDeviceUpdateActivities({
      device: { 'provisioning state': 'OS update failed' },
      installs: [install(7, 'Downloading', 80)],
      appReleaseId: 7,
    }),
    [{ kind: 'release', label: 'Release', stage: 'Downloading', progress: 80 }],
  );
});

test('device list progress prefers the API overall progress, then Host OS, then downloads', () => {
  assert.equal(getDeviceListUpdateProgress({ 'overall progress': 46 }, [install(7, 'Downloading', 10)]), 46);
  assert.equal(
    getDeviceListUpdateProgress({ 'provisioning state': 'Running OS update', 'provisioning progress': 70 }),
    70,
  );
  assert.equal(
    getDeviceListUpdateProgress({}, [
      install(7, 'Downloading', 30),
      install(7, 'Downloading', null),
      install(6, 'Running'),
    ]),
    15,
  );
  assert.equal(getDeviceListUpdateProgress({}, [install(7, 'Installing')]), undefined);
  assert.equal(getDeviceListUpdateProgress(null), undefined);
});
