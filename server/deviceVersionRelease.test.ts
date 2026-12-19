import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { SignJWT } from 'jose';
import deviceUpdateRoutes, { matchingRelease } from './routes/deviceUpdates';

const JWT_SECRET = 'device-version-release-test-secret';

test('a reported version matches its release: the same revision first, else the plain version', () => {
  const releases = [
    { id: 1, version: '6.10.24' },
    { id: 2, version: '6.10.24+rev2' },
    { id: 3, version: '6.10.25' },
  ];
  assert.equal(matchingRelease(releases, '6.10.24+rev2')?.id, 2);
  assert.equal(matchingRelease(releases, '6.10.24')?.id, 1);
  assert.equal(matchingRelease(releases, '6.10.24+rev7')?.id, 1);
  assert.equal(matchingRelease([{ id: 4, version: '6.10.24+rev2' }], '6.10.24')?.id, 4);
  assert.equal(matchingRelease(releases, '6.9.0'), undefined);
  assert.equal(matchingRelease(releases, 'not a version'), undefined);
});

test('the version lookup finds the Host OS and Supervisor release of a device type', async () => {
  const originalFetch = globalThis.fetch;
  const saved = {
    secret: process.env.OPEN_BALENA_JWT_SECRET,
    url: process.env.REACT_APP_OPEN_BALENA_API_URL,
    version: process.env.REACT_APP_OPEN_BALENA_API_VERSION,
  };
  const filters: string[] = [];
  process.env.OPEN_BALENA_JWT_SECRET = JWT_SECRET;
  process.env.REACT_APP_OPEN_BALENA_API_URL = 'https://api.example.test';
  process.env.REACT_APP_OPEN_BALENA_API_VERSION = 'v30.0.0';
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/v7/device_type')
      return Response.json({ d: [{ id: 1, slug: 'raspberrypi3-64', is_of__cpu_architecture: { __id: 2 } }] });
    if (url.pathname === '/v7/cpu_architecture') return Response.json({ d: [{ id: 2, slug: 'aarch64' }] });
    if (url.pathname === '/v7/release') {
      const filter = url.searchParams.get('$filter') ?? '';
      filters.push(filter);
      return Response.json({
        d: filter.includes('-supervisor')
          ? [{ id: 70, raw_version: '20.1.2' }]
          : [
              { id: 59, raw_version: '6.10.25' },
              { id: 58, raw_version: '6.10.24+rev2' },
            ],
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const app = express();
  app.use(deviceUpdateRoutes);
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  try {
    const { port } = server.address() as AddressInfo;
    const token = await new SignJWT({ id: 1 })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode(JWT_SECRET));
    const lookup = (query: string) =>
      originalFetch(`http://127.0.0.1:${port}/device-version-release?${query}`, {
        headers: { Authorization: ['Bearer', token].join(' ') },
      });

    const os = await lookup(`kind=os&deviceTypeId=1&version=${encodeURIComponent('balenaOS 6.10.24+rev2')}`);
    assert.equal(os.status, 200);
    assert.deepEqual(await os.json(), { releaseId: 58 });
    assert.match(filters[0], /is_host eq true/);
    assert.match(filters[0], /raspberrypi3-64/);

    const supervisor = await lookup('kind=supervisor&deviceTypeId=1&version=20.1.2');
    assert.deepEqual(await supervisor.json(), { releaseId: 70 });
    assert.match(filters[1], /-supervisor/);
    assert.match(filters[1], /architecture\/id eq 2/);

    const missing = await lookup('kind=supervisor&deviceTypeId=1&version=19.0.0');
    assert.equal(missing.status, 404);
    assert.match((await missing.json()).message, /no Supervisor 19\.0\.0 release/);

    assert.equal((await lookup('kind=app&deviceTypeId=1&version=1.0.0')).status, 400);
    assert.equal((await lookup('kind=os&deviceTypeId=x&version=1.0.0')).status, 400);
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
    const restore = (key: string, value: string | undefined) =>
      value === undefined ? delete process.env[key] : (process.env[key] = value);
    restore('OPEN_BALENA_JWT_SECRET', saved.secret);
    restore('REACT_APP_OPEN_BALENA_API_URL', saved.url);
    restore('REACT_APP_OPEN_BALENA_API_VERSION', saved.version);
  }
});
