import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseUsage, releaseUsageMessage, runReleaseDelete } from './releaseDeleteFlow';

const recorder = () => {
  const calls: string[] = [];
  return {
    calls,
    notifySuccess: () => calls.push('success'),
    notifyFailure: (message: string) => calls.push(`failure: ${message}`),
  };
};

test('a successful delete reports success and runs every follow-up step in order', async () => {
  const { calls, notifySuccess, notifyFailure } = recorder();
  const redirects: Array<[string, string]> = [];

  const ok = await runReleaseDelete({
    performDelete: async () => calls.push('delete'),
    notifySuccess,
    notifyFailure,
    afterSuccess: [
      () => calls.push('unselect'),
      () => calls.push('refresh'),
      () => {
        redirects.push(['list', 'release']);
        calls.push('redirect');
      },
    ],
  });

  assert.equal(ok, true);
  assert.deepEqual(calls, ['delete', 'success', 'unselect', 'refresh', 'redirect']);
  assert.deepEqual(redirects, [['list', 'release']]);
});

test('a failed delete reports only the failure and runs no follow-up steps', async () => {
  const { calls, notifySuccess, notifyFailure } = recorder();

  const ok = await runReleaseDelete({
    performDelete: async () => {
      throw new Error('Request failed with status code 400');
    },
    notifySuccess,
    notifyFailure,
    afterSuccess: [() => calls.push('refresh')],
  });

  assert.equal(ok, false);
  assert.deepEqual(calls, ['failure: Request failed with status code 400']);
});

test('a follow-up step that throws after a successful delete is not reported as a failed delete', async (t) => {
  const { calls, notifySuccess, notifyFailure } = recorder();
  t.mock.method(console, 'error', () => undefined);

  const ok = await runReleaseDelete({
    performDelete: async () => calls.push('delete'),
    notifySuccess,
    notifyFailure,
    afterSuccess: [
      () => {
        // What react-admin's redirect('list') threw without a resource name.
        throw new Error('Cannot create a link without a resource. You must provide the resource name.');
      },
      () => calls.push('refresh'),
    ],
  });

  assert.equal(ok, true);
  assert.deepEqual(calls, ['delete', 'success', 'refresh']);
});

test('releaseUsage checks all releases in sequential requests and counts each device once', async () => {
  const calls: Array<{ resource: string; filter: Record<string, unknown> }> = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const rows: Record<string, Array<{ id: number }>> = {
    'is running-release': [{ id: 1 }, { id: 2 }],
    'is pinned on-release': [{ id: 2 }, { id: 3 }],
    'should be operated by-release': [],
    'should be running-release': [{ id: 9 }],
  };
  const dataProvider = {
    getList: async (resource: string, params: { filter: Record<string, unknown> }) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      calls.push({ resource, filter: params.filter });
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      const [field] = Object.keys(params.filter);
      return { data: rows[field] ?? [] };
    },
  };

  const usage = await releaseUsage(dataProvider, [5, 6], 'is pinned on-release');

  assert.deepEqual(usage, { devices: 3, fleets: 1 });
  assert.equal(calls.length, 4);
  assert.equal(maxInFlight, 1);
  assert.ok(calls.every((call) => JSON.stringify(Object.values(call.filter)[0]) === '[5,6]'));
  assert.equal(releaseUsageMessage(usage), 'still in use by 3 devices and 1 fleet (target release)');
  assert.equal(releaseUsageMessage({ devices: 0, fleets: 0 }), undefined);
});
