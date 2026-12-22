import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countDevicesWithInstall,
  installActivities,
  loadDashboardActivity,
  variableActivities,
  type Activity,
} from './dashboardActivity';

const sentence = (activity: Activity) =>
  activity.text.map((part) => (typeof part === 'string' ? part : part.text)).join('');

const devices = [
  {
    'id': 1,
    'device name': 'D1',
    'belongs to-application': 10,
    'is running-release': 5,
    'created at': '2026-12-01T00:00:00Z',
    'is connected to vpn': true,
    'last vpn event': '2026-12-22T09:00:00Z',
  },
];
const fleets = [{ 'id': 10, 'app name': 'dev01' }];
const releases = [
  { 'id': 5, 'raw version': '1.0.0+rev2', 'belongs to-application': 10, 'created at': '2026-12-21T00:00:00Z' },
  { 'id': 70, 'raw version': '18.2.2', 'belongs to-application': 3 },
];
const installs = [
  { 'id': 1, 'device': 1, 'is provided by-release': 5, 'install date': '2026-12-22T10:00:00Z' },
  { 'id': 2, 'device': 1, 'is provided by-release': 5, 'install date': '2026-12-22T10:01:00Z' },
  { 'id': 3, 'device': 1, 'is provided by-release': 70, 'install date': '2026-12-22T08:00:00Z' },
];
const byId = (rows: any[]) => new Map(rows.map((row) => [row.id, row]));

test('the images of a release are one entry, a Supervisor is named as such', () => {
  const activities = installActivities(installs, byId(devices), byId(releases), new Set([10]));
  assert.deepEqual(
    activities.map((activity) => [sentence(activity), activity.at]),
    [
      ['D1 installed 1.0.0+rev2', '2026-12-22T10:01:00Z'],
      ['D1 installed Supervisor 18.2.2', '2026-12-22T08:00:00Z'],
    ],
  );
  assert.equal(countDevicesWithInstall(installs, devices), 1);
  assert.equal(countDevicesWithInstall([installs[2]], devices), 0);
});

test('variables set on one device within minutes are one entry', () => {
  const owner = { text: 'D1', to: '/device/1/show' };
  const activities = variableActivities([
    { at: '2026-12-22T10:00:00Z', name: 'A', owner },
    { at: '2026-12-22T10:02:00Z', name: 'B', owner },
    { at: '2026-12-22T08:00:00Z', name: 'C', owner },
    { at: '2026-12-22T10:01:00Z', name: 'A', owner: { text: 'dev01', to: '/application/10/show' } },
  ]);
  assert.deepEqual(
    activities.map((activity) => [sentence(activity), activity.detail]),
    [
      ['2 variables set on D1', 'B, A'],
      ['A set on dev01', undefined],
      ['C set on D1', undefined],
    ],
  );
});

test('everything is merged, newest first, and values of variables are never asked for', async () => {
  const selects: string[] = [];
  const data: Record<string, any[]> = {
    'image install': installs,
    'release': [releases[0]],
    'device service environment variable': [
      { 'id': 9, 'name': 'LOG', 'modified at': '2026-12-22T11:00:00Z', 'service install': 4 },
    ],
  };
  const { activities, recentlyInstalled } = await loadDashboardActivity(
    {
      getList: async (resource, params) => {
        if (resource.endsWith('variable')) selects.push(String(params.filter['select@']));
        return { data: data[resource] ?? [] };
      },
      getMany: async (resource, { ids }) => ({
        data: resource === 'service install' ? [{ id: 4, device: 1 }] : releases.filter(({ id }) => ids.includes(id)),
      }),
    },
    devices,
    fleets,
  );
  assert.equal(recentlyInstalled, 1);
  assert.deepEqual(activities.map(sentence), [
    'LOG set on D1',
    'D1 installed 1.0.0+rev2',
    'D1 connected to the VPN',
    'D1 installed Supervisor 18.2.2',
    'Release 1.0.0+rev2 created in dev01',
    'D1 added to dev01',
  ]);
  assert.equal(selects.length, 6);
  assert.ok(selects.every((select) => !select.split(',').includes('value')));
});
