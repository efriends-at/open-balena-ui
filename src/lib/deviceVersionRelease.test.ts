import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceVersionPath, deviceVersionReleasePath, isDeviceVersionKind } from './deviceVersionRelease';

test('a reported version links to the route that looks its release up', () => {
  assert.equal(deviceVersionReleasePath('os', 3, 'balenaOS 6.10.24+rev2'), '/release-by-version/os/3/6.10.24%2Brev2');
  assert.equal(
    deviceVersionReleasePath('supervisor', { __id: 3 }, 'v20.1.2'),
    '/release-by-version/supervisor/3/20.1.2',
  );
  assert.equal(deviceVersionReleasePath('os', undefined, '6.10.24'), undefined);
  assert.equal(deviceVersionReleasePath('os', 3, ''), undefined);
  assert.equal(
    deviceVersionPath({ 'is of-device type': 7, 'supervisor version': '17.0.1' }, 'supervisor'),
    '/release-by-version/supervisor/7/17.0.1',
  );
  assert.equal(deviceVersionPath({ 'is of-device type': 7 }, 'os', '6.1.0'), '/release-by-version/os/7/6.1.0');
  assert.ok(isDeviceVersionKind('os'));
  assert.ok(!isDeviceVersionKind('app'));
});
