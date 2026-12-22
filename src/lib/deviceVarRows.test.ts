import assert from 'node:assert/strict';
import test from 'node:test';
import { fleetVarPath, mergeDeviceAndFleetVars, mergeDeviceAndServiceVars } from './deviceVarRows';
import { getMergedList } from './mergedLists';
import type { ListParams } from './clientSort';
import { GENERIC_FILTER } from './genericFilter';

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
    rows.map((r) => [r.name, r.source, r.value, r.id]),
    [
      ['LOG_LEVEL', 'fleet', 'info', 'fleet:2'],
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
    [1, 'fleet:1'],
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
    rows.map((r) => [r.name, r.source, r.value, r['fleet value']]),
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
    rows.map((r) => [r.id, r.name, r.value, r['fleet value']]),
    [
      [3, 'location', 'Graz', 'Wien'],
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
    rows.map((r) => [r.id, r['service name'], r.name, r.value, r['fleet value'], r.ref?.serviceInstallId]),
    [
      [7, 'main', 'LOG', 'debug', 'info', 50],
      ['fleet:2', 'proxy', 'LOG', 'warn', undefined, 51],
    ],
  );
});

const provider = (tables: Record<string, any[]>) => ({
  getList: async (resource: string, { filter, pagination: { page, perPage } }: any) => {
    const rows = (tables[resource] ?? []).filter((row) =>
      Object.entries(filter).every(([key, value]) => {
        const actual = row[key.split('@')[0]];
        return Array.isArray(value) ? value.includes(actual) : actual === value;
      }),
    );
    return { data: rows.slice((page - 1) * perPage, page * perPage), total: rows.length };
  },
  getMany: async (resource: string, { ids }: any) => ({
    data: (tables[resource] ?? []).filter((row) => ids.includes(row.id)),
  }),
});

const envTables = {
  'device environment variable': [
    { id: 1, device: 7, name: 'LOG', value: 'debug' },
    { id: 2, device: 7, name: 'ONLY', value: 'x' },
    { id: 3, device: 8, name: 'OTHER_DEVICE', value: 'x' },
  ],
  'application environment variable': [
    { id: 1, application: 4, name: 'LOG', value: 'info' },
    { id: 2, application: 4, name: 'ZONE', value: 'Info Point' },
  ],
};
const scope = { kind: 'env' as const, deviceId: 7, fleetId: 4 };
const list = async (
  filter: Record<string, unknown> = {},
  sort: ListParams['sort'] = { field: 'name', order: 'ASC' },
  perPage = 25,
) => {
  const pagination = { page: 1, perPage };
  const { data, total } = await getMergedList(provider(envTables), { deviceVars: scope }, { filter, sort, pagination });
  return { names: data.map((row) => row.name), total };
};

test('the device view lists own and inherited variables, sorted and paged', async () => {
  assert.deepEqual(await list(), { names: ['LOG', 'ONLY', 'ZONE'], total: 3 });
  assert.deepEqual(await list({}, { field: 'name', order: 'DESC' }, 2), { names: ['ZONE', 'ONLY'], total: 3 });
});

test('search and conditions filter the merged rows: an overridden fleet value never matches as inherited', async () => {
  assert.deepEqual((await list({ '#name,value@ilike': 'info' })).names, ['ZONE']);
  assert.deepEqual((await list({ '#name,value@ilike': 'zone point' })).names, ['ZONE']);
  const where = (field: string, operator: string, value?: string) =>
    list({ [GENERIC_FILTER]: [{ field, operator, value }] }).then(({ names }) => names);
  assert.deepEqual(await where('source', 'eq', 'device'), ['LOG', 'ONLY']);
  assert.deepEqual(await where('fleet value', 'notEmpty'), ['LOG']);
  assert.deepEqual(await where('name', 'ne', 'LOG'), ['ONLY', 'ZONE']);
});

test('the fleet link filters the fleet list by fleet and name (service variables also by service)', () => {
  const filterOf = (path: string) => JSON.parse(new URL(path, 'http://ui').searchParams.get('filter')!);
  const row = { 'id': 1, 'name': 'LOG', 'value': 'x', 'source': 'device' as const, 'service name': 'main' };
  assert.ok(fleetVarPath('config', 4, row).startsWith('/application%20config%20variable?'));
  assert.deepEqual(filterOf(fleetVarPath('config', 4, row)), {
    application: 4,
    [GENERIC_FILTER]: [{ field: 'name', operator: 'eq', value: 'LOG' }],
  });
  assert.equal(filterOf(fleetVarPath('tag', 4, row))[GENERIC_FILTER][0].field, 'tag key');
  assert.deepEqual(filterOf(fleetVarPath('service', 4, row)), {
    'service/application@eq': 4,
    [GENERIC_FILTER]: [
      { field: 'service/service name', operator: 'eq', value: 'main' },
      { field: 'name', operator: 'eq', value: 'LOG' },
    ],
  });
});
