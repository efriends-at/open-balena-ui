import assert from 'node:assert/strict';
import test from 'node:test';
import { STATE_GROUPS, stateGroup, stateLabel } from './containerState';

test('supervisor and engine states fall into the five legend groups', () => {
  assert.equal(stateGroup('Running'), 'running');
  assert.equal(stateGroup('Downloading'), 'working');
  assert.equal(stateGroup('Handing over'), 'working');
  assert.equal(stateGroup('removing'), 'working');
  assert.equal(stateGroup('Awaiting handover'), 'ready');
  assert.equal(stateGroup('created'), 'ready');
  assert.equal(stateGroup('Idle'), 'stopped');
  assert.equal(stateGroup('exited', 0), 'stopped');
  assert.equal(stateGroup('exited', 137), 'failed');
  assert.equal(stateGroup('dead'), 'failed');
  assert.equal(stateGroup(undefined), 'stopped');
  assert.equal(stateGroup('something new'), 'stopped');
  assert.deepEqual(
    STATE_GROUPS.map(({ group }) => group),
    ['running', 'working', 'ready', 'stopped', 'failed'],
  );
});

test('state labels read the same for both sources', () => {
  assert.equal(stateLabel('running'), 'Running');
  assert.equal(stateLabel('Awaiting handover'), 'Awaiting handover');
  assert.equal(stateLabel('exited', 1), 'Exited (code 1)');
  assert.equal(stateLabel('exited', 0), 'Exited');
  assert.equal(stateLabel(''), 'Unknown');
});
