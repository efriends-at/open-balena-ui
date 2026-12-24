import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PATIENCE_MS,
  devicesNeedingAttention,
  releaseCounts,
  summarizeDevices,
  versionCounts,
  vpnInstances,
} from './dashboardDevices';
import { deviceOnlineStatusField, getDeviceOnlineFilterValue } from './deviceStatus';

const now = Date.parse('2026-12-22T12:00:00Z');
const ago = (ms: number) => new Date(now - ms).toISOString();
const HOUR = 3_600_000;

const device = (id: number, fields: Record<string, unknown> = {}) => ({
  id,
  'device name': `D${id}`,
  'overall status': 'operational',
  [deviceOnlineStatusField]: getDeviceOnlineFilterValue(true),
  'is connected to vpn': true,
  'is running-release': 1,
  'should be running-release': 1,
  'created at': ago(100 * HOUR),
  'last update status event': ago(2 * HOUR),
  ...fields,
});

test('the summary counts online devices, VPN connections and target releases', () => {
  assert.deepEqual(
    summarizeDevices([
      device(1),
      device(2, { 'is running-release': 2 }),
      device(3, {
        [deviceOnlineStatusField]: getDeviceOnlineFilterValue(false),
        'is connected to vpn': false,
        'should be running-release': null,
      }),
    ]),
    { total: 3, online: 2, vpn: 2, targeted: 2, onTarget: 1 },
  );
});

test('devices need attention for their state, a missed target or undervoltage, the latest first', () => {
  const entries = devicesNeedingAttention(
    [
      device(1),
      device(2, { 'overall status': 'disconnected', 'last connectivity event': ago(5 * HOUR) }),
      device(3, { 'is running-release': 2 }),
      device(4, { 'is undervolted': true }),
      device(5, { 'update status': 'aborted' }),
    ],
    now,
  );
  assert.deepEqual(
    entries.map(({ id, state, problems, since }) => [id, state, problems, since]),
    [
      [3, 'Operational', ['Not on the target release'], ago(2 * HOUR)],
      [5, 'Operational', ['Update failed'], ago(2 * HOUR)],
      [2, 'Disconnected', [], ago(5 * HOUR)],
      [4, 'Operational', ['Undervoltage'], undefined],
    ],
  );
});

test('devices that update or were just added get some time', () => {
  const updating = { 'overall status': 'updating', 'is running-release': 2 };
  const ids = (fields: Record<string, unknown>) => devicesNeedingAttention([device(1, fields)], now).length;
  assert.equal(ids({ ...updating, 'last update status event': ago(PATIENCE_MS / 2) }), 0);
  assert.equal(ids({ ...updating, 'last update status event': ago(PATIENCE_MS * 2) }), 1);
  assert.equal(ids({ 'is running-release': null, 'last update status event': null, 'created at': ago(1000) }), 0);
});

test('a device that needs attention comes with its fleet', () => {
  const [entry] = devicesNeedingAttention(
    [device(1, { 'overall status': 'disconnected', 'belongs to-application': 7 })],
    now,
  );
  assert.equal(entry.fleetId, 7);
});

test('versions are counted, the most frequent first, and link to exactly these devices', () => {
  const devices = [
    device(1, { 'os version': 'balenaOS 9.4.3' }),
    device(2, { 'os version': 'balenaOS 6.7.7' }),
    device(3, { 'os version': 'balenaOS 6.7.7' }),
    device(4, { 'os version': null }),
  ];
  const counts = versionCounts(devices, 'os version');
  assert.deepEqual(
    counts.map(({ label, count }) => [label, count]),
    [
      ['6.7.7', 2],
      ['9.4.3', 1],
      ['not reported', 1],
    ],
  );
  assert.match(decodeURIComponent(counts[0].to), /"operator":"eq","value":"balenaOS 6\.7\.7"/);
  assert.match(decodeURIComponent(counts[2].to), /"operator":"empty"/);
  assert.equal(releaseCounts(devices, (id) => `r${id}`)[0].label, 'r1');
});

test('VPN servers show their devices; ended ones are down, then gone', () => {
  const instance = (id: number, heartbeat: number) => ({ id, 'last heartbeat': ago(heartbeat) });
  const devices = [
    device(1, { 'is managed by-service instance': 7 }),
    device(2, { 'is managed by-service instance': 7, 'is connected to vpn': false }),
  ];
  assert.deepEqual(vpnInstances([instance(7, 5000), instance(6, HOUR / 2), instance(1, 48 * HOUR)], devices, now), [
    { id: 6, alive: false, devices: 0 },
    { id: 7, alive: true, devices: 1 },
  ]);
});
