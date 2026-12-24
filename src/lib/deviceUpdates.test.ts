import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceUpdates } from './deviceUpdates';

const device = (id: number, fields: Record<string, unknown>) => ({ id, 'device name': `D${id}`, ...fields });

test('devices that update their app or their OS, with the progress', () => {
  assert.deepEqual(
    deviceUpdates([
      device(3, { 'overall status': 'updating', 'overall progress': null }),
      device(2, {
        'overall status': 'configuring',
        'provisioning state': 'Running OS update',
        'provisioning progress': 40,
      }),
      device(1, { 'overall status': 'updating', 'overall progress': 0 }),
    ]),
    [
      { id: 1, name: 'D1', kind: 'app', progress: 0 },
      { id: 2, name: 'D2', kind: 'os', progress: 40 },
      { id: 3, name: 'D3', kind: 'app', progress: undefined },
    ],
  );
});

test('a device that was never started or whose OS update failed does not update', () => {
  assert.deepEqual(
    deviceUpdates([
      device(1, { 'overall status': 'configuring', 'provisioning state': null }),
      device(2, { 'overall status': 'configuring', 'provisioning state': 'OS update failed' }),
      device(3, { 'overall status': 'operational' }),
    ]),
    [],
  );
});
