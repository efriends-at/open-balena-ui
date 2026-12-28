import assert from 'node:assert/strict';
import test from 'node:test';
import { ChangeCancelledError, updatingDevices, withOsUpdateGuard, type UpdatingDevice } from './osUpdateGuard';

const NEW = 20;
const OLD = 10;
const releases = [
  { 'id': OLD, 'raw version': '6.10.24+rev2' },
  { 'id': NEW, 'raw version': '9.4.3+rev1' },
];
const device = (id: number, fields: Record<string, unknown> = {}) => ({
  id,
  'device name': `D${id}`,
  'belongs to-application': 7,
  'os version': 'balenaOS 6.10.24+rev2',
  'should be operated by-release': NEW,
  'is connected to vpn': true,
  'provisioning state': '',
  ...fields,
});
const idle = { 'should be operated by-release': OLD };
const updating = { ...idle, 'provisioning state': 'Running OS update' };

const setup = (devices: Record<string, unknown>[], answer = true, failing = false) => {
  const questions: string[][] = [];
  const calls: string[] = [];
  const tables: Record<string, Record<string, unknown>[]> = {
    'device': devices,
    'release': releases,
    'device config variable': [
      { id: 101, device: 1 },
      { id: 102, device: 2 },
    ],
    'application config variable': [{ id: 201, application: 7 }],
  };
  const write = (name: string) => async (resource: unknown, _params?: unknown) => {
    calls.push(typeof resource === 'string' ? `${name} ${resource}` : name);
    return { data: {} };
  };
  let time = 0;
  const provider = withOsUpdateGuard(
    {
      getMany: async (resource: string, { ids }: { ids: number[] }) => {
        if (failing) throw new Error('no connection');
        return { data: tables[resource].filter((row) => ids.includes(row.id as number)) };
      },
      getList: async (resource: string, { filter }: any) => ({
        data: tables[resource].filter(
          (row) =>
            row['belongs to-application'] === filter['belongs to-application'] &&
            row['is connected to vpn'] === filter['is connected to vpn'],
        ),
      }),
      create: write('create'),
      update: write('update'),
      updateMany: write('updateMany'),
      delete: write('delete'),
      deleteMany: write('deleteMany'),
      updateDevices: write('updateDevices'),
    },
    async (asked: UpdatingDevice[]) => {
      questions.push(asked.map(({ name }) => name));
      return answer;
    },
    () => time,
  );
  return { provider, questions, calls, wait: (ms: number) => (time += ms) };
};

test('a device updates while it reports so, or is online and below its target', () => {
  const versions = new Map(releases.map((release) => [release.id, release['raw version']]));
  const names = (fields: Record<string, unknown>) => updatingDevices([device(1, fields)], versions).length;
  assert.equal(names(updating), 1);
  // the Supervisor cleared the stage in the middle of the update
  assert.equal(names({}), 1);
  assert.equal(names({ 'is connected to vpn': false }), 0);
  assert.equal(names(idle), 0);
  assert.equal(names({ 'should be operated by-release': null }), 0);
  assert.equal(names({ 'os version': 'balenaOS 9.4.3+rev1' }), 0);
  assert.equal(names({ ...idle, 'provisioning state': 'OS update failed' }), 0);
});

test('every way to change a config variable of an updating device asks first', async () => {
  const ways: Array<(p: ReturnType<typeof setup>['provider']) => Promise<unknown>> = [
    (p) => p.create('device config variable', { data: { device: 1, name: 'A', value: '1' } }),
    (p) => p.update('device config variable', { id: 101, data: { value: '2' } }),
    (p) => p.updateMany('device config variable', { ids: [101], data: { value: '2' } }),
    (p) => p.delete('device config variable', { id: 101 }),
    (p) => p.deleteMany('device config variable', { ids: [101, 102] }),
    (p) => p.create('application config variable', { data: { application: 7 } }),
    (p) => p.update('application config variable', { id: 201, data: { value: '2' } }),
    (p) => p.delete('application config variable', { id: 201 }),
  ];
  for (const change of ways) {
    const refused = setup([device(1, updating), device(2, idle)], false);
    await assert.rejects(change(refused.provider), ChangeCancelledError);
    assert.deepEqual(refused.questions, [['D1']]);
    assert.deepEqual(refused.calls, []);

    const accepted = setup([device(1, updating), device(2, idle)]);
    await change(accepted.provider);
    assert.equal(accepted.calls.length, 1);

    const quiet = setup([device(1, idle), device(2, idle)], false);
    await change(quiet.provider);
    assert.deepEqual(quiet.questions, []);
    assert.equal(quiet.calls.length, 1);
  }
});

test('of a device only a new OS target or fleet asks', async () => {
  const { provider, questions } = setup([device(1)]);
  const save = (data: Record<string, unknown>) =>
    provider.update('device', { id: 1, data: { ...device(1), ...data }, previousData: device(1) });
  await save({ 'device name': 'renamed' });
  await provider.update('device', { id: 1, data: { note: 'x' } });
  await provider.updateDevices({ ids: [1], data: { 'should be managed by-release': 3 } });
  assert.deepEqual(questions, []);
  await save({ 'should be operated by-release': OLD });
  assert.equal(questions.length, 1);
});

test('the first OS target of a device does not ask', async () => {
  const { provider, questions } = setup([device(1, idle)]);
  await provider.updateDevices({ ids: [1], data: { 'should be operated by-release': NEW } });
  assert.deepEqual(questions, []);
});

test('other records are not held back', async () => {
  const { provider, questions, calls } = setup([device(1)], false);
  await provider.create('device environment variable', { data: { device: 1 } });
  await provider.delete('device tag', { id: 1 });
  assert.deepEqual(questions, []);
  assert.equal(calls.length, 2);
});

test('several changes at once ask once, and again after a minute', async () => {
  const { provider, questions, calls, wait } = setup([device(1), device(2)]);
  await Promise.all([101, 101, 101].map((id) => provider.delete('device config variable', { id })));
  assert.equal(questions.length, 1);
  // another device is a question of its own
  await provider.delete('device config variable', { id: 102 });
  assert.deepEqual(questions[1], ['D2']);
  wait(60_000);
  await provider.delete('device config variable', { id: 101 });
  assert.equal(questions.length, 3);
  assert.equal(calls.length, 5);
});

test('a failed check does not prevent the change', async (context) => {
  context.mock.method(console, 'warn', () => undefined);
  const { provider, calls } = setup([device(1)], false, true);
  await provider.delete('device config variable', { id: 101 });
  assert.equal(calls.length, 1);
});
