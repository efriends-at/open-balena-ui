import assert from 'node:assert/strict';
import test from 'node:test';
import { buildODataFilter } from '../dataProvider/odataDataProvider';
import {
  deleteOverrideMessage,
  deleteOverrides,
  deleteOverridesMessage,
  deviceOnlyVariables,
  fleetResource,
  hasServiceColumn,
  loadOverrides,
  overrideCountsByName,
  overrideSources,
  type OverridesDataProvider,
} from './varOverrides';
import { loadOverrideRows } from './overrideRows';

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
  'application environment variable': [{ id: 1, application: 19, name: 'SERIAL', value: 'fleet' }],
  'service environment variable': [{ id: 1, service: 60, name: 'SERIAL', value: 'service' }],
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
  assert.equal((await overrideCountsByName(fakeProvider(), 'env', 19)).get('SERIAL'), 3);
  assert.equal((await overrideCountsByName(fakeProvider(), 'env', 19)).get('NOPE'), undefined);
  assert.equal((await overrideCountsByName(fakeProvider(), 'config', 19)).get('BALENA_HOST_CONFIG_gpu_mem'), 1);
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
  assert.equal((await overrideCountsByName(fakeProvider(), 'tag', 19)).get('public-url'), 1);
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
  assert.equal((await overrideCountsByName(fakeProvider(), 'service', 19, 60)).get('SERIAL'), 3);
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

test('deleting overrides deletes the device-level records, one request per resource', async () => {
  const calls: unknown[] = [];
  const rows = await loadOverrideRows(fakeProvider(), { kind: 'env', fleetId: 19, name: 'SERIAL' });
  assert.deepEqual(rows.map((row) => row['service name']).sort(), ['All services', 'All services', 'main']);
  await deleteOverrides(
    { deleteMany: async (resource, { ids }) => calls.push([resource, ids]) },
    rows.map((row) => row.id),
  );
  const ids = (resource: string) => rows.filter((r) => r.override.resource === resource).map((r) => r.override.id);
  assert.deepEqual(calls, [
    ['device environment variable', ids('device environment variable')],
    ['device service environment variable', [7]],
  ]);
});

test('override rows show the fleet value next to the device value; the one of the service wins', async () => {
  const values = async (scope: Parameters<typeof loadOverrideRows>[1]) =>
    (await loadOverrideRows(fakeProvider(), scope)).map((row) => [row['fleet value'], row['device value']]);
  assert.deepEqual(await values({ kind: 'env', fleetId: 19, name: 'SERIAL' }), [
    ['fleet', 'A'],
    ['fleet', 'B'],
    ['service', 'C'],
  ]);
  // the overrides of a service's variable: its value, also for the devices' values for all services
  assert.deepEqual(await values({ kind: 'service', fleetId: 19, name: 'SERIAL', serviceId: 60 }), [
    ['service', 'A'],
    ['service', 'B'],
    ['service', 'C'],
  ]);
  assert.deepEqual(await values({ kind: 'config', fleetId: 19 }), [[undefined, '16']]);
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

test('the confirmation for several overrides names their number', () => {
  assert.equal(
    deleteOverridesMessage(3, 'env'),
    'Delete the 3 selected device values? The devices then use the fleet value (if any) again.',
  );
  assert.equal(
    deleteOverridesMessage(1, 'tag'),
    'Delete the 1 selected device tag? Only the device tag is removed, the fleet tag stays.',
  );
});
