import assert from 'node:assert/strict';
import test from 'node:test';
import { buildODataFilter } from '../dataProvider/odataDataProvider';
import {
  countOverrides,
  deleteOverride,
  deleteOverrideMessage,
  deviceOnlyVariables,
  fleetResource,
  hasServiceColumn,
  loadOverrides,
  overrideQueryKeysToInvalidate,
  overrideSources,
  sortOverrides,
  type OverridesDataProvider,
} from './varOverrides';

const db: Record<string, any[]> = {
  'device environment variable': [
    { id: 1, device: 10, name: 'SERIAL', value: 'A' },
    { id: 2, device: 11, name: 'SERIAL', value: 'B' },
    { id: 3, device: 11, name: 'ONLY_ON_DEVICE', value: 'x' },
  ],
  'device service environment variable': [{ 'id': 7, 'service install': 50, 'name': 'SERIAL', 'value': 'C' }],
  'device config variable': [{ id: 9, device: 10, name: 'BALENA_HOST_CONFIG_gpu_mem', value: '16' }],
  'device tag': [{ 'id': 4, 'device': 11, 'tag key': 'public-url', 'value': 'true' }],
  'service install': [{ 'id': 50, 'device': 11, 'installs-service': 60 }],
  'service': [{ 'id': 60, 'service name': 'main' }],
  'device': [
    { 'id': 10, 'device name': 'cube-a', 'uuid': 'aaaa' },
    { 'id': 11, 'device name': 'cube-b', 'uuid': 'bbbb' },
  ],
};

// fake provider: ignores the fleet part of the filter, honours `name`
const fakeProvider = (calls: string[] = []): OverridesDataProvider => ({
  getList: async (resource, { filter, pagination }) => {
    calls.push(`list ${resource}`);
    const key = filter['tag key'] ?? filter.name;
    const rows = (db[resource] ?? []).filter((row) => !key || (row['tag key'] ?? row.name) === key);
    const start = (pagination.page - 1) * pagination.perPage;
    return { data: rows.slice(start, start + pagination.perPage), total: rows.length };
  },
  getMany: async (resource, { ids }) => {
    calls.push(`many ${resource} ${ids.length}`);
    return { data: (db[resource] ?? []).filter((row) => ids.includes(row.id)) };
  },
  delete: async (resource, { id }) => {
    calls.push(`delete ${resource} ${id}`);
    return { data: { id } };
  },
});

test('env overrides include device and device+service variables of the fleet', () => {
  const sources = overrideSources('env');
  assert.deepEqual(
    sources.map((s) => s.resource),
    ['device environment variable', 'device service environment variable'],
  );
  assert.equal(
    buildODataFilter(sources[0].filter(19, 'SERIAL')),
    "(name eq 'SERIAL' and device/any(x:x/belongs_to__application eq 19))",
  );
  assert.equal(
    buildODataFilter(sources[1].filter(19, 'SERIAL')),
    "(name eq 'SERIAL' and service_install/any(x:x/device/belongs_to__application eq 19))",
  );
  assert.deepEqual(
    overrideSources('config').map((s) => s.resource),
    ['device config variable'],
  );
});

test('counts overrides across device and service variables', async () => {
  assert.equal(await countOverrides(fakeProvider(), 'env', 19, 'SERIAL'), 3);
  assert.equal(await countOverrides(fakeProvider(), 'env', 19, 'NOPE'), 0);
  assert.equal(await countOverrides(fakeProvider(), 'config', 19, 'BALENA_HOST_CONFIG_gpu_mem'), 1);
});

test('loads overrides with device and service names, sorted by device', async () => {
  const rows = await loadOverrides(fakeProvider(), 'env', 19, 'SERIAL');
  assert.deepEqual(
    rows.map((r) => [r.deviceName, r.deviceUuid, r.serviceName, r.value]),
    [
      ['cube-a', 'aaaa', null, 'A'],
      ['cube-b', 'bbbb', null, 'B'],
      ['cube-b', 'bbbb', 'main', 'C'],
    ],
  );
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
});

test('device-only variables are the override names without a fleet variable', async () => {
  const rows = await loadOverrides(fakeProvider(), 'env', 19);
  assert.deepEqual([...deviceOnlyVariables(rows, ['SERIAL']).entries()], [['ONLY_ON_DEVICE', 1]]);
});

test('device lookups are chunked to keep request URLs short', async () => {
  const many = Array.from({ length: 450 }, (_, i) => ({ id: 1000 + i, device: 5000 + i, name: 'X', value: '' }));
  const calls: string[] = [];
  const dp = fakeProvider(calls);
  const original = db['device environment variable'];
  db['device environment variable'] = many;
  try {
    await loadOverrides(dp, 'env', 1, 'X');
  } finally {
    db['device environment variable'] = original;
  }
  assert.deepEqual(
    calls.filter((c) => c.startsWith('many device ')),
    ['many device 200', 'many device 200', 'many device 50'],
  );
});

test('tag overrides are device tags with the fleet tag key', async () => {
  assert.equal(
    buildODataFilter(overrideSources('tag')[0].filter(19, 'public-url')),
    "(tag_key eq 'public-url' and device/any(x:x/belongs_to__application eq 19))",
  );
  assert.equal(await countOverrides(fakeProvider(), 'tag', 19, 'public-url'), 1);
  const rows = await loadOverrides(fakeProvider(), 'tag', 19, 'public-url');
  assert.deepEqual(
    rows.map((r) => [r.deviceName, r.name, r.value, r.serviceName]),
    [['cube-b', 'public-url', 'true', null]],
  );
});

test('service variable overrides: device variables (all services) and device service variables of that service', async () => {
  assert.deepEqual(fleetResource('service'), { resource: 'service environment variable', nameField: 'name' });
  const sources = overrideSources('service');
  assert.deepEqual(
    sources.map((s) => s.resource),
    ['device environment variable', 'device service environment variable'],
  );
  assert.equal(
    buildODataFilter(sources[0].filter(19, 'SERIAL', 60)),
    "(name eq 'SERIAL' and device/any(x:x/belongs_to__application eq 19))",
  );
  assert.equal(
    buildODataFilter(sources[1].filter(19, 'SERIAL', 60)),
    "(name eq 'SERIAL' and service_install/any(x:x/installs__service eq 60))",
  );
  assert.equal(await countOverrides(fakeProvider(), 'service', 19, 'SERIAL', 60), 3);
  const rows = await loadOverrides(fakeProvider(), 'service', 19, 'SERIAL', 60);
  assert.deepEqual(
    rows.map((r) => [r.deviceName, r.serviceName, r.value]),
    [
      ['cube-a', null, 'A'],
      ['cube-b', null, 'B'],
      ['cube-b', 'main', 'C'],
    ],
  );
});

test('service column only for kinds with per-service overrides', () => {
  assert.deepEqual((['env', 'config', 'tag', 'service'] as const).map(hasServiceColumn), [true, false, false, true]);
});

test('deleting an override deletes the device-level record of its resource', async () => {
  const calls: string[] = [];
  const dp = fakeProvider(calls);
  for (const kind of ['env', 'config', 'tag'] as const) {
    const [first] = await loadOverrides(dp, kind, 19);
    await deleteOverride(dp, first);
  }
  const [serviceOverride] = (await loadOverrides(dp, 'env', 19, 'SERIAL')).filter((r) => r.serviceName);
  await deleteOverride(dp, serviceOverride);
  assert.deepEqual(
    calls.filter((c) => c.startsWith('delete ')),
    [
      'delete device environment variable 1',
      'delete device config variable 9',
      'delete device tag 4',
      'delete device service environment variable 7',
    ],
  );
});

test('after a delete the override queries and the deleted resource are refreshed', () => {
  assert.deepEqual(overrideQueryKeysToInvalidate({ resource: 'device config variable' }), [
    ['var-overrides'],
    ['var-overrides-count'],
    ['var-overrides-device-only'],
    ['device config variable'],
  ]);
});

test('delete confirmation names variable, value, device and service scope', async () => {
  const rows = await loadOverrides(fakeProvider(), 'env', 19, 'SERIAL');
  assert.equal(
    deleteOverrideMessage(rows[0], 'env'),
    'Delete the variable SERIAL = "A" on device cube-a (all services)? The device then uses the fleet value (if any) again.',
  );
  assert.match(deleteOverrideMessage(rows[2], 'env'), /\(service main\)/);
  const [config] = await loadOverrides(fakeProvider(), 'config', 19);
  assert.equal(
    deleteOverrideMessage(config, 'config'),
    'Delete the variable BALENA_HOST_CONFIG_gpu_mem = "16" on device cube-a? The device then uses the fleet value (if any) again.',
  );
  const [tag] = await loadOverrides(fakeProvider(), 'tag', 19);
  assert.match(
    deleteOverrideMessage(tag, 'tag'),
    /^Delete the tag public-url = "true" on device cube-b\? Only the device tag/,
  );
});

test('overrides sort by any column, values numerically, ties in load order', async () => {
  const base = { resource: 'r', id: 0, deviceId: 0, deviceUuid: '', serviceName: null, name: 'X' };
  const rows = [
    { ...base, key: 'a', deviceName: 'cube-a', value: '10' },
    { ...base, key: 'b', deviceName: 'cube-b', value: '2' },
    { ...base, key: 'c', deviceName: 'cube-c', value: 'abc' },
    { ...base, key: 'd', deviceName: 'cube-d', value: '2' },
  ];
  assert.deepEqual(
    sortOverrides(rows, 'value', 'asc').map((r) => r.key),
    ['b', 'd', 'a', 'c'],
  );
  assert.deepEqual(
    sortOverrides(rows, 'value', 'desc').map((r) => r.key),
    ['c', 'a', 'b', 'd'],
  );
  assert.deepEqual(
    sortOverrides(rows, 'deviceName', 'desc').map((r) => r.key),
    ['d', 'c', 'b', 'a'],
  );
  const services = await loadOverrides(fakeProvider(), 'env', 19, 'SERIAL');
  assert.deepEqual(
    sortOverrides(services, 'serviceName', 'desc').map((r) => r.serviceName),
    ['main', null, null],
  );
  assert.equal(rows[0].key, 'a', 'input is not mutated');
});
