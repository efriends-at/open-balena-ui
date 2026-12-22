import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fleetVarPath,
  loadDeviceVarRows,
  newDeviceEnvVar,
  type DeviceVarKind,
  type DeviceVarRow,
} from './deviceVarRows';
import { getMergedList } from './mergedLists';
import type { ListParams } from './clientSort';
import { GENERIC_FILTER } from './genericFilter';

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

const rowsOf = (kind: DeviceVarKind, tables: Record<string, any[]>) =>
  loadDeviceVarRows(provider(tables), { kind, deviceId: 7, fleetId: 4 });

test('device values win and carry the fleet value; other fleet variables are inherited; ids are unique', async () => {
  const rows = await rowsOf('config', {
    'device config variable': [
      { id: 1, device: 7, name: 'SERIAL', value: 'P01' },
      { id: 8, device: 7, name: 'ONLY_DEVICE', value: 'x' },
    ],
    'application config variable': [
      { id: 1, application: 4, name: 'SERIAL', value: 'fleet-default' },
      { id: 8, application: 4, name: 'LOG_LEVEL', value: 'info' },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.id, r.name, r.source, r['device value'], r['fleet value'], r['service name']]),
    [
      ['application config variable:8', 'LOG_LEVEL', 'fleet', undefined, 'info', undefined],
      ['device config variable:8', 'ONLY_DEVICE', 'device', 'x', undefined, undefined],
      ['device config variable:1', 'SERIAL', 'device', 'P01', 'fleet-default', undefined],
    ],
  );
});

test('tags are matched by tag key', async () => {
  const rows = await rowsOf('tag', {
    'device tag': [{ 'id': 3, 'device': 7, 'tag key': 'location', 'value': 'Graz' }],
    'application tag': [
      { 'id': 1, 'application': 4, 'tag key': 'location', 'value': 'Wien' },
      { 'id': 2, 'application': 4, 'tag key': 'owner', 'value': 'ops' },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.name, r['device value'], r['fleet value']]),
    [
      ['location', 'Graz', 'Wien'],
      ['owner', undefined, 'ops'],
    ],
  );
});

const serviceTables = {
  'service install': [
    { 'id': 50, 'device': 7, 'installs-service': 60 },
    { 'id': 51, 'device': 7, 'installs-service': { __id: 61 } },
    { 'id': 52, 'device': 8, 'installs-service': 60 },
  ],
  'service': [
    { 'id': 60, 'service name': 'main' },
    { 'id': 61, 'service name': 'proxy' },
  ],
  'device environment variable': [{ id: 7, device: 7, name: 'ZONE', value: 'graz' }],
  'application environment variable': [
    { id: 1, application: 4, name: 'ZONE', value: 'wien' },
    { id: 2, application: 4, name: 'DEBUG', value: '0' },
  ],
  'device service environment variable': [
    { 'id': 7, 'service install': 50, 'name': 'LOG', 'value': 'debug' }, // same id as the variable for all services
    { 'id': 8, 'service install': 50, 'name': 'DEBUG', 'value': '1' },
    { 'id': 9, 'service install': 52, 'name': 'OTHER_DEVICE', 'value': 'x' },
  ],
  'service environment variable': [
    { id: 1, service: 60, name: 'LOG', value: 'info' }, // overridden on the device
    { id: 2, service: 61, name: 'LOG', value: 'warn' }, // same name, other service: inherited
    { id: 3, service: 99, name: 'NOT_INSTALLED', value: 'x' },
  ],
};

test('environment variables of all services and of single services are one list, matched by service and name', async () => {
  const rows = await rowsOf('env', serviceTables);
  assert.deepEqual(
    rows.map((r) => [r.name, r['service name'], r.source, r['device value'], r['fleet value'], r.ref.serviceInstallId]),
    [
      ['DEBUG', 'All services', 'fleet', undefined, '0', undefined],
      ['DEBUG', 'main', 'device', '1', '0', 50], // overrides the fleet's variable for all services
      ['LOG', 'main', 'device', 'debug', 'info', 50],
      ['LOG', 'proxy', 'fleet', undefined, 'warn', 51],
      ['ZONE', 'All services', 'device', 'graz', 'wien', undefined],
    ],
  );
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});

test('a new environment variable goes to the resource of the chosen service, or to the device', () => {
  const entered = { device: 7, name: 'LOG', value: 'x' };
  for (const all of [{ ...entered, 'service install': 'all' }, entered]) {
    assert.equal(newDeviceEnvVar.resource(all), 'device environment variable');
    assert.deepEqual(newDeviceEnvVar.transform(all), entered);
  }
  const one = { ...entered, 'service install': 50 };
  assert.equal(newDeviceEnvVar.resource(one), 'device service environment variable');
  assert.deepEqual(newDeviceEnvVar.transform(one), { 'name': 'LOG', 'value': 'x', 'service install': 50 });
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

test('search and conditions filter the merged rows by device value and fleet value', async () => {
  assert.deepEqual((await list({ '#name,device value,fleet value@ilike': 'info' })).names, ['LOG', 'ZONE']);
  assert.deepEqual((await list({ '#name,device value,fleet value@ilike': 'zone point' })).names, ['ZONE']);
  const where = (field: string, operator: string, value?: string) =>
    list({ [GENERIC_FILTER]: [{ field, operator, value }] }).then(({ names }) => names);
  assert.deepEqual(await where('source', 'eq', 'device'), ['LOG', 'ONLY']);
  assert.deepEqual(await where('fleet value', 'notEmpty'), ['LOG', 'ZONE']);
  assert.deepEqual(await where('device value', 'notEmpty'), ['LOG', 'ONLY']);
  assert.deepEqual(await where('name', 'ne', 'LOG'), ['ONLY', 'ZONE']);
});

test('the fleet link filters the fleet list by fleet and name (service variables also by service)', async () => {
  const linkOf = (row: DeviceVarRow) => {
    const url = new URL(fleetVarPath(4, row), 'http://ui');
    return [decodeURIComponent(url.pathname), JSON.parse(url.searchParams.get('filter')!)];
  };
  const [, debug, log, , zone] = await rowsOf('env', serviceTables);
  const forAll = (name: string) => [
    '/application environment variable',
    { application: 4, [GENERIC_FILTER]: [{ field: 'name', operator: 'eq', value: name }] },
  ];
  assert.deepEqual(linkOf(zone), forAll('ZONE'));
  assert.deepEqual(linkOf(debug), forAll('DEBUG')); // the value it overrides is not the service's
  assert.deepEqual(linkOf(log), [
    '/service environment variable',
    {
      'service/application@eq': 4,
      [GENERIC_FILTER]: [
        { field: 'service/service name', operator: 'eq', value: 'main' },
        { field: 'name', operator: 'eq', value: 'LOG' },
      ],
    },
  ]);
});
