import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { gzipSync } from 'node:zlib';
import express from 'express';
import { SignJWT } from 'jose';
import { IpLocator, databaseFiles, ipLocatorFromEnvironment, toIpLocation } from './ipLocation';
import { createIpLocationRouter } from './routes/ipLocation';

const town = { city: { names: { en: 'Linz' } }, location: { latitude: 48.3, longitude: 14.3 } } as any;
const linz = { latitude: 48.3, longitude: 14.3, radiusKm: 25, place: 'Linz' };

const setup = async (t: TestContext, published: string[]) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ip-location-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const state = {
    published,
    now: new Date('2026-12-02T00:00:00Z'),
    requested: [] as string[],
    opened: [] as string[],
  };
  const locator = new IpLocator({
    directory,
    now: () => state.now,
    fetch: (async (url: string) => {
      const name = url.split('/').pop()!;
      state.requested.push(name);
      return state.published.includes(name) ? new Response(gzipSync(name)) : new Response('missing', { status: 404 });
    }) as typeof fetch,
    open: async (file) => {
      state.opened.push(await fs.readFile(file, 'utf8'));
      return (address) => (address.startsWith('192.0.2.') ? town : null);
    },
  });
  return { directory, state, locator };
};

test('a town or region is a location, a country alone is not', () => {
  assert.deepEqual(toIpLocation(town), linz);
  assert.deepEqual(toIpLocation({ ...town, city: undefined, subdivisions: [{ names: { en: 'Tyrol' } }] }), {
    ...linz,
    radiusKm: 100,
    place: 'Tyrol',
  });
  assert.equal(toIpLocation({ ...town, city: undefined }), undefined);
  assert.equal(toIpLocation({ city: town.city } as any), undefined);
  assert.equal(toIpLocation(null), undefined);
});

test("the last month's database is the second choice, also in January", () => {
  assert.deepEqual(databaseFiles(new Date('2027-01-31T10:00:00Z')), [
    'dbip-city-lite-2027-01.mmdb',
    'dbip-city-lite-2026-12.mmdb',
  ]);
});

test('addresses are looked up after the download', async (t) => {
  const { locator, state } = await setup(t, ['dbip-city-lite-2026-11.mmdb.gz']);
  assert.deepEqual(locator.locate(['192.0.2.1']), {});
  await locator.settled();
  assert.deepEqual(state.requested, ['dbip-city-lite-2026-12.mmdb.gz', 'dbip-city-lite-2026-11.mmdb.gz']);
  assert.deepEqual(locator.locate(['192.0.2.1', '192.0.2.1', '10.0.0.1', 'garbage']), { '192.0.2.1': linz });
  assert.deepEqual(state.opened, ['dbip-city-lite-2026-11.mmdb.gz']);
});

test('a new database replaces the old one', async (t) => {
  const { locator, state, directory } = await setup(t, ['dbip-city-lite-2026-11.mmdb.gz']);
  locator.locate([]);
  await locator.settled();
  locator.locate(['192.0.2.1']);
  state.published.push('dbip-city-lite-2026-12.mmdb.gz');
  locator.locate(['192.0.2.1']);
  assert.equal(state.requested.length, 2, 'not asked again within the hour');
  state.now = new Date('2026-12-02T02:00:00Z');
  locator.locate(['192.0.2.1']);
  await locator.settled();
  locator.locate(['192.0.2.1']);
  assert.deepEqual(state.opened, ['dbip-city-lite-2026-11.mmdb.gz', 'dbip-city-lite-2026-12.mmdb.gz']);
  assert.deepEqual(await fs.readdir(directory), ['dbip-city-lite-2026-12.mmdb']);
});

test('it is off unless switched on', () => {
  assert.equal(ipLocatorFromEnvironment({}), undefined);
  assert.ok(ipLocatorFromEnvironment({ OPEN_BALENA_IP_LOCATION_ENABLED: 'true' }));
});

test('the route needs a login and a list of addresses', async (t) => {
  const previous = process.env.OPEN_BALENA_JWT_SECRET;
  process.env.OPEN_BALENA_JWT_SECRET = 'test-secret';
  t.after(() => {
    if (previous === undefined) delete process.env.OPEN_BALENA_JWT_SECRET;
    else process.env.OPEN_BALENA_JWT_SECRET = previous;
  });
  const locator = { locate: (addresses: string[]) => ({ [addresses[0]]: linz }) } as unknown as IpLocator;
  const server = createServer(express().use(createIpLocationRouter(() => locator))).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const token = await new SignJWT({ id: 1 })
    .setProtectedHeader({ alg: 'HS256' })
    .sign(new TextEncoder().encode('test-secret'));
  const post = (body: unknown, authorization = `Bearer ${token}`) =>
    fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/ip-locations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': authorization },
      body: JSON.stringify(body),
    });
  assert.equal((await post({ addresses: [] }, 'Bearer x')).status, 401);
  assert.equal((await post({ addresses: '192.0.2.1' })).status, 400);
  assert.equal((await post({ addresses: [1] })).status, 400);
  assert.deepEqual(await (await post({ addresses: ['192.0.2.1'] })).json(), { locations: { '192.0.2.1': linz } });
});
