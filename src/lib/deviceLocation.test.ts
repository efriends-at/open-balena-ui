import assert from 'node:assert/strict';
import test from 'node:test';
import type { IpLocations } from '../types/ipLocation';
import {
  deviceLocation,
  loadDeviceLocation,
  loadFleetLocations,
  parseLocation,
  saveDeviceLocation,
  validateLocation,
} from './deviceLocation';

const vienna = { latitude: 48.2082, longitude: 16.3738 };

test('a location is latitude and longitude in degrees', () => {
  for (const text of ['48.2082, 16.3738', '48.2082,16.3738', ' 48.2082 16.3738 ', '48.2082; 16.3738'])
    assert.deepEqual(parseLocation(text), vienna, text);
  assert.deepEqual(parseLocation('-33.9, -70'), { latitude: -33.9, longitude: -70 });
  for (const text of [
    '',
    null,
    undefined,
    '48.2082',
    '91, 16',
    '48, 181',
    '48,2082, 16,3738',
    'Vienna',
    '48.2, 16.3, 1',
  ])
    assert.equal(parseLocation(text), undefined, String(text));
});

test('an empty location can be saved, a wrong one cannot', () => {
  assert.equal(validateLocation(''), undefined);
  assert.equal(validateLocation('48.2082, 16.3738'), undefined);
  assert.match(validateLocation('Vienna') ?? '', /latitude and longitude/);
});

test("the device's tag wins over the fleet's, also when it is empty", () => {
  assert.equal(deviceLocation(undefined, undefined), undefined);
  assert.deepEqual(deviceLocation(undefined, ''), { value: '', location: undefined, source: 'fleet' });
  assert.deepEqual(deviceLocation('48.2082, 16.3738', ''), {
    value: '48.2082, 16.3738',
    location: vienna,
    source: 'device',
  });
  assert.deepEqual(deviceLocation('', '48.2082, 16.3738'), { value: '', location: undefined, source: 'device' });
});

const provider = (rows: Record<string, any[]>, ipLocations?: IpLocations) => {
  const writes: any[] = [];
  const asked: string[][] = [];
  const write = (action: string) => async (resource: string, params: any) => {
    writes.push([action, resource, params.id, params.data]);
    return { data: { id: 1 } } as any;
  };
  return {
    writes,
    asked,
    getList: async (resource: string) => ({ data: rows[resource] ?? [] }) as any,
    getIpLocations: async ({ addresses }: { addresses: string[] }) => {
      asked.push(addresses);
      if (!ipLocations) throw new Error('not available');
      return ipLocations;
    },
    create: write('create'),
    update: write('update'),
    delete: write('delete'),
  };
};

test("a fleet's devices are placed by their own tag or the fleet's", async () => {
  const devices = [
    { 'id': 1, 'device name': 'one', 'overall status': 'operational' },
    { 'id': 2, 'device name': '', 'uuid': 'abc', 'overall status': 'disconnected' },
    { 'id': 3, 'device name': 'three', 'overall status': 'operational' },
  ];
  const tags = [
    { id: 11, device: { __id: 1 }, value: '48.2082, 16.3738' },
    { id: 12, device: 3, value: 'garden' },
  ];
  assert.deepEqual(
    await loadFleetLocations(
      provider({ 'device': devices, 'device tag': tags, 'application tag': [{ value: '' }] }),
      10,
    ),
    { located: [{ id: 1, name: 'one', status: 'operational', ...vienna }], estimated: [], missing: 2 },
  );
  const withDefault = await loadFleetLocations(
    provider({ 'device': devices, 'device tag': tags, 'application tag': [{ value: '47, 15' }] }),
    10,
  );
  assert.deepEqual(
    withDefault.located.map(({ name, latitude }) => [name, latitude]),
    [
      ['one', 48.2082],
      ['abc', 47],
    ],
  );
  assert.deepEqual(await loadFleetLocations(provider({ device: devices }), 10), {
    located: [],
    estimated: [],
    missing: 3,
  });
});

test('a device without any tag has no location', async () => {
  assert.equal(await loadDeviceLocation(provider({}), 1, 10), null);
  assert.equal((await loadDeviceLocation(provider({ 'application tag': [{ value: '' }] }), 1, 10))?.source, 'fleet');
});

test("saving a location writes the device's tag, an empty one removes it", async () => {
  const none = provider({});
  await saveDeviceLocation(none, 1, ' 48.2, 16.3 ');
  await saveDeviceLocation(none, 1, null);
  assert.deepEqual(none.writes, [
    ['create', 'device tag', undefined, { 'device': 1, 'tag key': 'location', 'value': '48.2, 16.3' }],
  ]);
  const own = provider({ 'device tag': [{ id: 7, value: '1, 1' }] });
  await saveDeviceLocation(own, 1, '48.2, 16.3');
  await saveDeviceLocation(own, 1, null);
  assert.deepEqual(own.writes, [
    ['update', 'device tag', 7, { value: '48.2, 16.3' }],
    ['delete', 'device tag', 7, undefined],
  ]);
});

test('devices without a location are in an area estimated from their IP address', async (t) => {
  const device = (id: number, address: string) => ({
    'id': id,
    'device name': `d${id}`,
    'overall status': 'operational',
    'public address': address,
  });
  const rows = {
    'device': [
      device(1, '192.0.2.1'),
      device(2, '192.0.2.2'),
      device(3, '192.0.2.3 2001:db8::1'),
      device(4, '192.0.2.4'),
      device(5, '192.0.2.5'),
      device(6, ''),
    ],
    'device tag': [
      { id: 11, device: 1, value: '48.2082, 16.3738' },
      { id: 15, device: 5, value: '' },
    ],
    'application tag': [{ value: '' }],
  };
  const linz = { latitude: 48.3, longitude: 14.3, radiusKm: 25, place: 'Linz' };
  const dp = provider(rows, { '192.0.2.2': linz, '192.0.2.3': { ...linz } });
  const { located, estimated, missing } = await loadFleetLocations(dp, 10);
  assert.deepEqual(dp.asked, [['192.0.2.2', '192.0.2.3', '192.0.2.4']]);
  assert.equal(located.length, 1);
  assert.deepEqual(
    estimated.map(({ place, devices }) => [place, devices.map(({ name }) => name)]),
    [['Linz', ['d2', 'd3']]],
  );
  assert.equal(missing, 3);

  t.mock.method(console, 'warn', () => undefined);
  const withoutServer = await loadFleetLocations(provider(rows), 10);
  assert.deepEqual([withoutServer.located.length, withoutServer.estimated.length, withoutServer.missing], [1, 0, 5]);
});
