import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDeviceStatusCounts } from './deviceStatusCounts';

const devices = [
  { 'id': 1, 'belongs to-application': 10, 'overall status': 'operational' },
  { 'id': 2, 'belongs to-application': 10, 'overall status': 'operational' },
  { 'id': 3, 'belongs to-application': 10, 'overall status': 'disconnected' },
  { 'id': 4, 'belongs to-application': 11, 'overall status': 'updating' },
  { 'id': 5, 'belongs to-application': null, 'overall status': 'updating' },
];

test('devices are counted per fleet and status with one projected request', async () => {
  const requests: any[] = [];
  const counts = await loadDeviceStatusCounts({
    getList: async (resource, params) => {
      requests.push([resource, params.filter]);
      return { data: devices };
    },
  });
  assert.deepEqual(requests, [['device', { 'select@': 'id,belongs to-application,overall status' }]]);
  assert.deepEqual(counts.get(10), { total: 3, byStatus: { operational: 2, disconnected: 1 } });
  assert.deepEqual(counts.get(11), { total: 1, byStatus: { updating: 1 } });
  assert.equal(counts.size, 2);
});

test('one fleet is asked for by its id', async () => {
  let filter: Record<string, unknown> = {};
  const counts = await loadDeviceStatusCounts(
    {
      getList: async (_resource, params) => {
        filter = params.filter;
        return { data: [] };
      },
    },
    10,
  );
  assert.equal(filter['belongs to-application'], 10);
  assert.equal(counts.size, 0);
});
