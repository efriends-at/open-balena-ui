import assert from 'node:assert/strict';
import { test } from 'node:test';
import { logControlChange, logControlState } from './deviceLogControl';

test('logs are on unless a variable switches them off; the device wins over the fleet', () => {
  assert.equal(logControlState([], []).enabled, true);
  assert.equal(logControlState([{ name: 'RESIN_SUPERVISOR_LOG_CONTROL', value: 'false' }], []).enabled, false);
  assert.equal(logControlState([], [{ name: 'BALENA_SUPERVISOR_LOG_CONTROL', value: 'false' }]).source, 'fleet');
  assert.equal(
    logControlState(
      [{ name: 'BALENA_SUPERVISOR_LOG_CONTROL', value: 'true' }],
      [{ name: 'BALENA_SUPERVISOR_LOG_CONTROL', value: 'false' }],
    ).enabled,
    true,
  );
});

test('switching changes as few variables as possible', () => {
  const offOnDevice = logControlState([{ id: 1, name: 'RESIN_SUPERVISOR_LOG_CONTROL', value: 'false' }], []);
  assert.deepEqual(logControlChange(offOnDevice, true), { action: 'delete' });
  const offByFleet = logControlState([], [{ name: 'BALENA_SUPERVISOR_LOG_CONTROL', value: 'false' }]);
  assert.deepEqual(logControlChange(offByFleet, true), {
    action: 'create',
    name: 'BALENA_SUPERVISOR_LOG_CONTROL',
    value: 'true',
  });
  assert.deepEqual(logControlChange(logControlState([], []), false), {
    action: 'create',
    name: 'BALENA_SUPERVISOR_LOG_CONTROL',
    value: 'false',
  });
  assert.deepEqual(logControlChange(logControlState([], []), true), { action: 'none' });
});
