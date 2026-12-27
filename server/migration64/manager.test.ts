import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeviceMigrationStatus } from '../../src/types/migration64';
import type { DeviceCommand } from './device';
import { ChangeRefusedError } from './deviceType';
import { blockerOf, MigrationManager, type DeviceHost } from './manager';

const user = { userId: 1, username: 'alice', token: 'token' };
const other = { userId: 2, username: 'bob', token: 'other' };

const fresh = (): DeviceMigrationStatus => ({
  phase: 'new',
  model: 'Raspberry Pi 3 Model B Plus Rev 1.3',
  deviceType: 'raspberrypi3-64',
  targetVersion: '6.10.24+rev2',
  kernel: 'armv7l',
  osSlug: 'raspberrypi3',
  osVersion: '6.7.7',
  supervisorArch: 'arm',
  running: false,
  leftover: false,
  problem: '',
  freeMb: 4000,
  download: 'ok',
  last: '',
  output: '',
});

/** Devices that do at once what they are told; the tests change them for everything else. */
const setup = (uuids: string[] = ['a']) => {
  const devices = new Map(uuids.map((uuid) => [uuid, { status: fresh(), type: 'raspberrypi3', offline: false }]));
  const calls: string[] = [];
  const clock = { now: Date.parse('2030-01-01T00:00:00Z') };
  // a step that a test lets run on, or fail
  const slow = new Set<DeviceCommand>();
  const failing = new Set<string>();
  const boot = (status: DeviceMigrationStatus) =>
    Object.assign(status, { phase: 'testing', kernel: 'aarch64', osVersion: status.targetVersion });
  const effects: Record<DeviceCommand, Partial<DeviceMigrationStatus>> = {
    prepare: { phase: 'prepared' },
    commit: { phase: 'committed' },
    finish: {},
    reset: { phase: 'prepared' },
  };
  const at = (uuid: string) => {
    const device = devices.get(uuid)!;
    if (device.offline) throw new Error('unreachable');
    return device;
  };
  const host: DeviceHost = {
    status: async (_identity, uuid) => ({ ...at(uuid).status }),
    start: async (_identity, uuid, command) => {
      calls.push(`${uuid} ${command}`);
      const { status } = at(uuid);
      if (failing.has(`${uuid} ${command}`)) {
        Object.assign(status, { last: `${command} 1`, output: 'first\nERROR: broken' });
      } else if (slow.has(command)) Object.assign(status, { running: true, last: '' });
      else Object.assign(status, effects[command], { last: `${command} 0` });
    },
    reboot: async (_identity, uuid) => {
      calls.push(`${uuid} reboot as ${devices.get(uuid)!.type}`);
      boot(at(uuid).status);
    },
    updateSupervisor: async (_identity, uuid) => {
      calls.push(`${uuid} supervisor`);
      at(uuid).status.supervisorArch = 'arm64';
    },
  };
  const manager = new MigrationManager(
    host,
    {
      current: async (_authorization, uuid) => ({ name: `Device ${uuid}`, deviceType: devices.get(uuid)!.type }),
      verify: async (_authorization, uuid) => {
        if (failing.has(`${uuid} verify refused`)) throw new ChangeRefusedError('downgrade');
        if (failing.has(`${uuid} verify`)) throw new Error('not allowed');
      },
      change: async (_authorization, uuid, type, version) => {
        if (failing.has(`${uuid} change refused`)) throw new ChangeRefusedError('downgrade');
        if (failing.has(`${uuid} change`)) throw new Error('api down');
        const device = devices.get(uuid)!;
        if (device.type !== type) calls.push(`${uuid} type ${type} ${version}`);
        device.type = type;
      },
    },
    async ({ userId }, uuid) => {
      if (userId !== user.userId) throw new Error(`no access to ${uuid}`);
    },
    () => clock.now,
  );
  const rounds = async (count: number) => {
    for (let round = 0; round < count; round++) await manager.run();
  };
  const job = async (uuid = 'a') => (await manager.list(user)).jobs.find(({ deviceUuid }) => deviceUuid === uuid)!;
  return { devices, calls, clock, slow, failing, manager, rounds, job };
};

test('migrates a device in the safe order: openBalena changes before the reboot', async () => {
  const { devices, calls, manager, rounds, job } = setup();
  await manager.start(user, ['a'], false);
  await rounds(4);
  assert.equal((await job()).step, 'testing');
  await rounds(2);
  assert.equal((await job()).step, 'testing', 'waits for the self-test of the new system');
  devices.get('a')!.status.phase = 'booted';
  await rounds(4);
  assert.equal((await job()).step, 'done');
  assert.deepEqual(calls, [
    'a prepare',
    'a commit',
    'a type raspberrypi3-64 6.10.24+rev2',
    'a reboot as raspberrypi3-64',
    'a supervisor',
    'a finish',
  ]);
});

test('only prepares without the confirmation, and goes on from there', async () => {
  const { calls, manager, rounds, job } = setup();
  await manager.start(user, ['a'], true);
  await rounds(5);
  assert.equal((await job()).step, 'prepared');
  assert.deepEqual(calls, ['a prepare']);
  await manager.start(user, ['a'], false);
  await rounds(1);
  assert.deepEqual(calls, ['a prepare', 'a commit']);
});

test('never reboots a device while openBalena does not know its new type', async () => {
  const { calls, failing, manager, rounds, job } = setup();
  failing.add('a change');
  await manager.start(user, ['a'], false);
  await rounds(6);
  assert.equal((await job()).step, 'switching');
  assert.equal((await job()).problem, 'api down');
  assert.deepEqual(calls, ['a prepare', 'a commit']);
  failing.clear();
  await rounds(1);
  assert.equal(calls[calls.length - 1], 'a reboot as raspberrypi3-64');
});

test('does not touch the boot path if the change in openBalena is not possible', async () => {
  const { calls, failing, manager, rounds, job } = setup();
  failing.add('a verify');
  await manager.start(user, ['a'], false);
  await rounds(5);
  assert.equal((await job()).step, 'waiting');
  assert.equal((await job()).problem, 'not allowed');
  assert.deepEqual(calls, ['a prepare']);
});

test('never writes to a device with a newer OS, also if it was updated after the preparation', async () => {
  const { devices, calls, manager, rounds, job } = setup();
  await manager.start(user, ['a'], true);
  await rounds(3);
  devices.get('a')!.status.osVersion = '9.4.3+rev1';
  await manager.start(user, ['a'], false);
  await rounds(3);
  assert.deepEqual((await job()).failure, { code: 'newer-os', detail: '9.4.3+rev1 > 6.10.24+rev2' });
  assert.equal((await manager.list(user)).paused, undefined);
  assert.deepEqual(calls, ['a prepare']);
});

test('stops at once when openBalena refuses the change', async () => {
  const before = setup();
  before.failing.add('a verify refused');
  await before.manager.start(user, ['a'], false);
  await before.rounds(4);
  assert.deepEqual((await before.job()).failure, { code: 'refused', detail: 'downgrade' });
  assert.deepEqual(before.calls, ['a prepare']);

  const after = setup(['a', 'b']);
  after.failing.add('a change refused');
  await after.manager.start(user, ['a', 'b'], false);
  await after.rounds(4);
  assert.deepEqual((await after.job()).failure, { code: 'refused', detail: 'downgrade' });
  assert.equal((await after.job()).failedAt, 'switching');
  assert.equal((await after.manager.list(user)).paused, 'failure');
  assert.ok(!after.calls.some((call) => call.includes('reboot') || call === 'b commit'));
});

test('a new server continues where the device is', async () => {
  for (const [phase, first] of [
    ['committed', 'a type raspberrypi3-64 6.10.24+rev2'],
    ['testing', 'a type raspberrypi3-64 6.10.24+rev2'],
    ['booted', 'a type raspberrypi3-64 6.10.24+rev2'],
  ] as const) {
    const { devices, calls, manager, rounds } = setup();
    const { status } = devices.get('a')!;
    Object.assign(status, { phase }, phase === 'committed' ? {} : { kernel: 'aarch64', osVersion: '6.10.24+rev2' });
    await manager.start(user, ['a'], false);
    await rounds(2);
    assert.equal(calls[0], first, phase);
    assert.ok(!calls.includes('a prepare') && !calls.includes('a commit'), phase);
  }
});

test('waits while a step runs on the device', async () => {
  const { devices, calls, slow, manager, rounds, job } = setup();
  slow.add('commit');
  await manager.start(user, ['a'], false);
  await rounds(6);
  assert.equal((await job()).step, 'writing');
  assert.equal(calls.filter((call) => call === 'a commit').length, 1);
  Object.assign(devices.get('a')!.status, { running: false, phase: 'committed', last: 'commit 0' });
  await rounds(1);
  assert.equal(calls[calls.length - 1], 'a reboot as raspberrypi3-64');
});

test('finishes a switch that it finds running, but starts none without the confirmation', async () => {
  const { devices, calls, manager, rounds, job } = setup();
  const { status } = devices.get('a')!;
  Object.assign(status, { phase: 'prepared', running: true });
  await manager.start(user, ['a'], true);
  await rounds(2);
  assert.equal((await job()).step, 'writing');
  Object.assign(status, { phase: 'committed', running: false });
  await rounds(1);
  assert.equal(calls[calls.length - 1], 'a reboot as raspberrypi3-64');

  const second = setup();
  Object.assign(second.devices.get('a')!.status, { phase: 'prepared', running: true });
  await second.manager.start(user, ['a'], true);
  await second.rounds(1);
  second.devices.get('a')!.status.running = false;
  await second.rounds(3);
  assert.equal((await second.job()).step, 'prepared');
  assert.deepEqual(second.calls, []);
});

test('a rollback of the device puts its type back and stops the others', async () => {
  const { devices, calls, manager, rounds, job } = setup(['a', 'b']);
  await manager.start(user, ['a', 'b'], false);
  await rounds(4);
  assert.deepEqual([(await job('a')).step, (await job('b')).step], ['testing', 'waiting']);
  Object.assign(devices.get('a')!.status, { phase: 'rolled-back', kernel: 'armv7l', osVersion: '6.7.7' });
  await rounds(3);
  assert.deepEqual((await job('a')).failure, { code: 'rolled-back' });
  assert.equal((await job('a')).failedAt, 'testing');
  assert.equal(devices.get('a')!.type, 'raspberrypi3');
  assert.equal(calls[calls.length - 1], 'a type raspberrypi3 6.7.7');
  assert.equal((await manager.list(user)).paused, 'failure');
  assert.equal((await job('b')).step, 'waiting');

  await manager.act(user, 'continue');
  await rounds(1);
  assert.equal(calls[calls.length - 1], 'b commit');
});

test('a device that rolled back can try again', async () => {
  const { devices, calls, manager, rounds } = setup();
  const device = devices.get('a')!;
  device.status.phase = 'rolled-back';
  device.type = 'raspberrypi3-64';
  await manager.start(user, ['a'], false);
  await rounds(2);
  assert.deepEqual(calls, ['a type raspberrypi3 6.7.7', 'a reset', 'a commit']);
});

test('switches one device at a time and prepares up to four', async () => {
  const uuids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const { devices, calls, slow, manager, rounds } = setup(uuids);
  slow.add('prepare').add('commit');
  await manager.start(user, uuids, false);
  await rounds(3);
  assert.deepEqual(calls, ['a prepare', 'b prepare', 'c prepare', 'd prepare']);
  for (const uuid of ['a', 'b', 'c', 'd']) {
    Object.assign(devices.get(uuid)!.status, { running: false, phase: 'prepared', last: 'prepare 0' });
  }
  await rounds(3);
  assert.equal(calls.filter((call) => call.endsWith('commit')).length, 1);
  assert.equal(calls.filter((call) => call.endsWith('prepare')).length, 6);
});

test('a pause lets the running device finish and starts no other', async () => {
  const { devices, calls, manager, rounds, job } = setup(['a', 'b']);
  await manager.start(user, ['a', 'b'], false);
  await rounds(3);
  await manager.act(user, 'pause');
  await rounds(1);
  devices.get('a')!.status.phase = 'booted';
  await rounds(5);
  assert.deepEqual([(await job('a')).step, (await job('b')).step], ['done', 'waiting']);
  assert.ok(!calls.includes('b commit'));
});

test('reports a failed step with the last line of its log', async () => {
  const { failing, manager, rounds, job } = setup(['a', 'b']);
  failing.add('a prepare').add('b commit');
  await manager.start(user, ['a', 'b'], false);
  await rounds(4);
  assert.deepEqual((await job('a')).failure, { code: 'script', detail: 'ERROR: broken' });
  assert.deepEqual((await job('b')).failure, { code: 'script', detail: 'ERROR: broken' });
});

test('an offline device waits; one that does not come back after the reboot fails', async () => {
  const { devices, clock, manager, rounds, job } = setup();
  const device = devices.get('a')!;
  device.offline = true;
  await manager.start(user, ['a'], false);
  clock.now += 3 * 60 * 60_000;
  await rounds(1);
  assert.equal((await job()).step, 'queued');
  assert.equal((await job()).problem, 'unreachable');
  device.offline = false;
  await rounds(3);
  assert.equal((await job()).step, 'rebooting');
  device.offline = true;
  clock.now += 40 * 60_000;
  await rounds(1);
  assert.equal((await job()).step, 'rebooting');
  clock.now += 10 * 60_000;
  await rounds(1);
  assert.equal((await job()).failure?.code, 'not-back');
});

test('names what is in the way before a migration', () => {
  assert.equal(blockerOf(fresh()), undefined);
  assert.deepEqual(blockerOf({ ...fresh(), problem: 'hardware is not' }), {
    code: 'unsupported',
    detail: 'hardware is not',
  });
  assert.equal(blockerOf({ ...fresh(), freeMb: 500 })?.code, 'space');
  for (const phase of ['new', 'prepared', 'rolled-back'] as const) {
    assert.equal(blockerOf({ ...fresh(), phase, osVersion: '9.4.3+rev1' })?.code, 'newer-os', phase);
  }
  assert.equal(blockerOf({ ...fresh(), phase: 'booted', osVersion: '9.4.3+rev1' }), undefined);
  for (const osVersion of ['6.7.7+rev2', '6.10.24', '6.10.24+rev2']) {
    assert.equal(blockerOf({ ...fresh(), osVersion }), undefined, osVersion);
  }
  assert.equal(blockerOf({ ...fresh(), download: 'certificates' })?.code, 'certificates');
  assert.equal(blockerOf({ ...fresh(), phase: 'prepared', freeMb: 500, download: 'offline' }), undefined);
});

test('corrects a wrong device type from the hardware, for the running OS', async () => {
  const { devices, calls, manager } = setup();
  const device = devices.get('a')!;
  device.type = 'raspberrypi3-64';
  Object.assign(device.status, {
    phase: 'booted',
    kernel: 'aarch64',
    deviceType: 'raspberrypi0-2w-64',
    osVersion: '9.4.3',
  });
  assert.equal((await manager.check(user, 'a')).expectedDeviceType, 'raspberrypi0-2w-64');
  assert.equal((await manager.correctDeviceType(user, 'a')).deviceType, 'raspberrypi0-2w-64');
  assert.deepEqual(calls, ['a type raspberrypi0-2w-64 9.4.3']);
  device.status.deviceType = '';
  await assert.rejects(manager.correctDeviceType(user, 'a'), /Unknown hardware/);
  Object.assign(device.status, fresh(), { phase: 'committed' });
  await assert.rejects(manager.correctDeviceType(user, 'a'), /in the middle/);
});

test('shows and starts migrations only with access to the device', async () => {
  const { manager } = setup();
  await assert.rejects(manager.start(other, ['a'], true), /no access/);
  await assert.rejects(manager.check(other, 'a'), /no access/);
  await assert.rejects(manager.correctDeviceType(other, 'a'), /no access/);
  assert.equal((await manager.start(user, ['a'], true)).jobs.length, 1);
  assert.deepEqual((await manager.list(other)).jobs, []);
  await manager.act(other, 'pause');
  assert.equal((await manager.list(user)).paused, undefined);
});
