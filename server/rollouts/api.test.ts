import assert from 'node:assert/strict';
import test from 'node:test';

process.env.REACT_APP_OPEN_BALENA_API_URL = 'https://api.example.test/';
process.env.REACT_APP_OPEN_BALENA_API_VERSION = 'v52.2.3';
delete process.env.REACT_APP_OPEN_BALENA_ODATA_VERSION;

import { rolloutApi } from './api';

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

const recorded = (answer: (call: Call) => { status?: number; d?: unknown[] }) => {
  const calls: Call[] = [];
  const api = rolloutApi('Bearer key', (async (url: string, init: RequestInit = {}) => {
    const call = { method: init.method ?? 'GET', url, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const { status = 200, d = [] } = answer(call);
    return new Response(JSON.stringify({ d }), { status });
  }) as typeof fetch);
  return { api, calls };
};

test('devices are read a hundred at a time, with commas as the api wants them', async () => {
  const { api, calls } = recorded(() => ({
    d: [
      {
        id: 7,
        uuid: 'abc',
        device_name: 'x',
        overall_status: 'disconnected',
        overall_progress: null,
        is_running__release: { __id: 3 },
        is_pinned_on__release: null,
        update_status: 'aborted',
        is_of__device_type: { __id: 9 },
        os_version: 'balenaOS 6.7.7',
        should_be_operated_by__release: { __id: 4 },
        provisioning_state: 'Running OS update',
        provisioning_progress: 50,
        supervisor_version: null,
        should_be_managed_by__release: null,
      },
    ],
  }));
  const ids = Array.from({ length: 101 }, (_, index) => index + 1);
  const [device] = await api.devices(1, ids);
  assert.equal(calls.length, 2);
  // the api answers "Malformed url" to an encoded comma
  assert.doesNotMatch(calls[0].url, /%2C/i);
  assert.match(calls[1].url, /\/v7\/device\?\$filter=belongs_to__application%20eq%201%20and%20id%20in%20\(101\)/);
  assert.deepEqual(device, {
    id: 7,
    uuid: 'abc',
    name: 'x',
    online: false,
    pin: null,
    runningReleaseId: 3,
    updateFailed: true,
    deviceTypeId: 9,
    os: { version: 'balenaOS 6.7.7', target: 4, updateFailed: false, progress: 50 },
    supervisor: { version: null, target: null, updateFailed: false },
  });
});

test('only pins to the release of the rollout are removed', async () => {
  const { api, calls } = recorded(() => ({}));
  await api.setTarget('app', [1, 2], 5);
  await api.unpin([1, 2], 5);
  await api.setTarget('os', [3], 6);
  await api.setTarget('supervisor', [3], 7);
  assert.deepEqual(
    calls.map(({ method, url, body }) => [method, decodeURIComponent(url.split('?')[1]), body]),
    [
      ['PATCH', '$filter=id in (1,2)', { is_pinned_on__release: 5 }],
      ['PATCH', '$filter=id in (1,2) and is_pinned_on__release eq 5', { is_pinned_on__release: null }],
      ['PATCH', '$filter=id in (3)', { should_be_operated_by__release: 6 }],
      ['PATCH', '$filter=id in (3)', { should_be_managed_by__release: 7 }],
    ],
  );
});

test('who may not change the fleet has no access; a failure of the api is no answer to that', async () => {
  const status = { value: 200 };
  const { api, calls } = recorded(() => ({ status: status.value }));
  assert.equal(await api.canChangeFleet(4), true);
  assert.deepEqual(calls[0], {
    method: 'POST',
    url: 'https://api.example.test/v7/application(4)/canAccess',
    body: { method: 'PATCH' },
  });
  status.value = 401;
  assert.equal(await api.canChangeFleet(4), false);
  status.value = 503;
  await assert.rejects(api.canChangeFleet(4), /503/);
});
