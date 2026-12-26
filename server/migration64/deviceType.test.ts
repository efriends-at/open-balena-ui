import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { deviceTypeApi } from './deviceType';

const AUTH = 'Bearer token';

/** openBalena with one 32-bit device, and what was changed. */
const fakeApi = (t: TestContext, osVersions: string[]) => {
  process.env.REACT_APP_OPEN_BALENA_API_URL = 'https://api.example.test';
  process.env.REACT_APP_OPEN_BALENA_API_VERSION = 'v53.0.0';
  const patches: Array<{ url: string; body: unknown }> = [];
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const release = (id: number, raw_version: string) => ({ id, raw_version, known_issue_list: null });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (init?.method === 'PATCH') {
      patches.push({ url: url.pathname, body: JSON.parse(String(init.body)) });
      return new Response('OK');
    }
    const filter = url.searchParams.get('$filter') ?? '';
    const resource = url.pathname.split('/').pop();
    const answer = (): unknown[] => {
      if (resource === 'device') {
        return [
          {
            id: 7,
            device_name: 'demo',
            supervisor_version: '20.1.2',
            is_of__device_type: { __id: 1 },
            belongs_to__application: { __id: 3 },
          },
        ];
      }
      if (resource === 'device_type') {
        return [{ id: 2, slug: 'raspberrypi3-64', is_of__cpu_architecture: { __id: 5 } }];
      }
      if (resource === 'cpu_architecture') return [{ id: 5, slug: 'aarch64' }];
      if (resource === 'release') {
        return filter.includes('supervisor')
          ? [release(50, '20.1.2'), release(51, '20.2.0')]
          : osVersions.map((version, index) => release(60 + index, version));
      }
      return [];
    };
    return Response.json({ d: answer() });
  }) as typeof fetch;
  return patches;
};

test('sets type, Supervisor and OS together, with the versions that the device has', async (t) => {
  const patches = fakeApi(t, ['9.4.3', '6.10.24', '6.10.24+rev2']);
  await deviceTypeApi.change(AUTH, 'a', 'raspberrypi3-64', '6.10.24+rev2');
  assert.deepEqual(patches, [
    {
      url: '/v7/device(7)',
      body: {
        is_of__device_type: 2,
        should_be_managed_by__release: 50,
        should_be_operated_by__release: 62,
      },
    },
  ]);
});

test('changes nothing without exactly the OS release that the device runs', async (t) => {
  const patches = fakeApi(t, ['9.4.3', '6.10.24']);
  await assert.rejects(
    deviceTypeApi.change(AUTH, 'a', 'raspberrypi3-64', '6.10.24+rev2'),
    /no balenaOS 6\.10\.24\+rev2 for raspberrypi3-64/,
  );
  assert.deepEqual(patches, []);
});

test('a device with the image of another type gets the same version in the revision that its type has', async (t) => {
  const patches = fakeApi(t, ['9.4.3', '6.10.24+rev1']);
  await deviceTypeApi.change(AUTH, 'a', 'raspberrypi3-64', '6.10.24+rev2', true);
  assert.equal((patches[0].body as Record<string, number>).should_be_operated_by__release, 61);
});
