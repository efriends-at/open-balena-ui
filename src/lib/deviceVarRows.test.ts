import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeDeviceAndFleetVars, mergeDeviceAndServiceVars } from './deviceVarRows';

test('device values win, other fleet variables are inherited, sorted by name', () => {
  const rows = mergeDeviceAndFleetVars(
    [
      { id: 7, name: 'SERIAL', value: 'P01' },
      { id: 8, name: 'ONLY_DEVICE', value: 'x' },
    ],
    [
      { id: 1, name: 'SERIAL', value: 'fleet-default' },
      { id: 2, name: 'LOG_LEVEL', value: 'info' },
    ],
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.source, r.value, r.recordId]),
    [
      ['LOG_LEVEL', 'fleet', 'info', 2],
      ['ONLY_DEVICE', 'device', 'x', 8],
      ['SERIAL', 'device', 'P01', 7],
    ],
  );
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});

test('ids stay unique when device and fleet records share a numeric id', () => {
  const rows = mergeDeviceAndFleetVars([{ id: 1, name: 'A', value: '' }], [{ id: 1, name: 'B', value: '' }]);
  assert.deepEqual(
    rows.map((r) => r.id),
    ['device:1', 'fleet:1'],
  );
});

test('device rows that override a fleet variable carry the fleet value', () => {
  const rows = mergeDeviceAndFleetVars(
    [
      { id: 7, name: 'RESIN_SUPERVISOR_DELTA', value: '1' },
      { id: 8, name: 'ONLY_DEVICE', value: 'x' },
    ],
    [{ id: 1, name: 'RESIN_SUPERVISOR_DELTA', value: '0' }],
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.source, r.value, r.overridesFleetValue]),
    [
      ['ONLY_DEVICE', 'device', 'x', undefined],
      ['RESIN_SUPERVISOR_DELTA', 'device', '1', '0'],
    ],
  );
});

test('tags are matched by tag key', () => {
  const rows = mergeDeviceAndFleetVars(
    [{ 'id': 3, 'tag key': 'location', 'value': 'Graz' }],
    [
      { 'id': 1, 'tag key': 'location', 'value': 'Wien' },
      { 'id': 2, 'tag key': 'owner', 'value': 'ops' },
    ],
    'tag key',
  );
  assert.deepEqual(
    rows.map((r) => [r.id, r.name, r.value, r.overridesFleetValue]),
    [
      ['device:3', 'location', 'Graz', 'Wien'],
      ['fleet:2', 'owner', 'ops', undefined],
    ],
  );
});

test('service variables are matched by service and name, only for installed services', () => {
  const installs = [
    { 'id': 50, 'device': 11, 'installs-service': 60 },
    { 'id': 51, 'device': 11, 'installs-service': { __id: 61 } },
  ];
  const services = [
    { 'id': 60, 'service name': 'main' },
    { 'id': 61, 'service name': 'proxy' },
  ];
  const rows = mergeDeviceAndServiceVars(
    [{ 'id': 7, 'service install': 50, 'name': 'LOG', 'value': 'debug' }],
    [
      { id: 1, service: 60, name: 'LOG', value: 'info' }, // overridden on the device
      { id: 2, service: { __id: 61 }, name: 'LOG', value: 'warn' }, // same name, other service: inherited
      { id: 3, service: 99, name: 'OTHER', value: 'x' }, // service not installed on this device
    ],
    installs,
    services,
  );
  assert.deepEqual(
    rows.map((r) => [r.id, r.serviceName, r.name, r.value, r.overridesFleetValue, r.serviceInstallId]),
    [
      ['device:7', 'main', 'LOG', 'debug', 'info', 50],
      ['fleet:2', 'proxy', 'LOG', 'warn', undefined, 51],
    ],
  );
});
