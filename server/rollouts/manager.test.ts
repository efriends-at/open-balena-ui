import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultRolloutSettings, type Rollout, type RolloutSettings } from '../../src/types/rollout';
import type { DeviceState, RolloutApi } from './api';
import { RolloutManager, validSettings } from './manager';
import { RolloutStore, type DocumentStore } from './store';

const FLEET = 1;
const OLD = 10;
const NEW = 11;
const HAND = 12;
const MINUTE = 60_000;

const memory = (): DocumentStore & { documents: Map<string, string> } => {
  const documents = new Map<string, string>();
  return {
    documents,
    read: async <T>(key: string) => (documents.has(key) ? (JSON.parse(documents.get(key)!) as T) : undefined),
    write: async (key, value) => void documents.set(key, JSON.stringify(value)),
    remove: async (key) => void documents.delete(key),
    keys: async (prefix) => [...documents.keys()].filter((key) => key.startsWith(prefix)),
  };
};

/** A fleet in memory: `install` lets the pinned devices reach their release. */
const world = (count: number, settings: Partial<RolloutSettings> = {}) => {
  const fleet = { id: FLEET, tracksLatest: false, targetReleaseId: OLD as number | null };
  const devices = new Map<number, DeviceState>();
  for (let id = 1; id <= count; id++) {
    devices.set(id, {
      id,
      uuid: `uuid${id}`,
      name: `device ${id}`,
      online: true,
      pin: null,
      runningReleaseId: OLD,
      updateFailed: false,
    });
  }
  let time = Date.parse('2030-01-01T00:00:00Z');
  const failing = { pin: false };
  const pins: number[][] = [];
  const api: RolloutApi = {
    fleet: async () => ({ ...fleet }),
    release: async (id) => ({ id, fleetId: FLEET, usable: true, record: { raw_version: `1.0.${id}` } }),
    fleetDevices: async () => [...devices.values()].map((device) => ({ ...device })),
    devices: async (_fleetId, ids) => ids.flatMap((id) => (devices.has(id) ? [{ ...devices.get(id)! }] : [])),
    pin: async (ids, releaseId) => {
      if (failing.pin) throw new Error('api down');
      pins.push(ids);
      for (const id of ids) devices.get(id)!.pin = releaseId;
    },
    unpin: async (ids, releaseId) => {
      for (const id of ids) if (devices.get(id)?.pin === releaseId) devices.get(id)!.pin = null;
    },
    canChangeFleet: async () => true,
    setFleetTarget: async (_id, releaseId) => void (fleet.targetReleaseId = releaseId),
  };
  const documents = memory();
  const store = new RolloutStore(documents);
  const manager = new RolloutManager(store, api, () => time);
  return {
    fleet,
    devices,
    failing,
    pins,
    store,
    manager,
    start: (releaseId = NEW, includePinned = false) =>
      manager.start({
        fleetId: FLEET,
        releaseId,
        includePinned,
        createdBy: 'admin',
        settings: { ...defaultRolloutSettings, testDevices: 0, ...settings },
      }),
    active: async () => (await store.active(FLEET)) as Rollout,
    act: async (action: Parameters<RolloutManager['act']>[2], params = {}) =>
      manager.act(FLEET, (await store.active(FLEET))!.id, action, params),
    /** time passes, then a check */
    check: async (minutes = 0) => {
      time += minutes * MINUTE;
      await manager.check();
    },
    install: (...ids: number[]) => {
      for (const device of devices.values()) {
        if (device.online && device.pin && (!ids.length || ids.includes(device.id)))
          device.runningReleaseId = device.pin;
      }
    },
    pinned: (releaseId = NEW) => [...devices.values()].filter(({ pin }) => pin === releaseId).map(({ id }) => id),
  };
};

test('never more than the set number of devices at the same time; one through, the next one starts', async () => {
  const w = world(7, { parallel: 3 });
  await w.start();
  await w.check();
  assert.deepEqual(w.pinned(), [1, 2, 3]);
  await w.check(1);
  assert.deepEqual(w.pinned(), [1, 2, 3]);
  w.install(2);
  await w.check();
  await w.check(4);
  assert.deepEqual(w.pinned(), [1, 2, 3], 'the device has to run the release for a while');
  await w.check(1);
  assert.deepEqual(w.pinned(), [1, 2, 3, 4]);
});

test('at the end the release is the fleet’s and the devices are not pinned any more', async () => {
  const w = world(4, { parallel: 2 });
  await w.start();
  for (let round = 0; round < 6; round++) {
    await w.check(3);
    w.install();
  }
  await w.check(6);
  assert.equal(await w.active(), undefined);
  assert.equal(w.fleet.targetReleaseId, NEW);
  assert.deepEqual(w.pinned(), []);
  const { active, history } = await w.manager.list(FLEET);
  assert.equal(active, null);
  assert.equal(history[0].status, 'finished');
  assert.equal(history[0].counts.done, 4);
  assert.equal((await w.manager.devices(FLEET, history[0].id, { page: 1, perPage: 3 })).data.length, 3);
});

test('the running rollouts of all fleets, without those the user may not see', async () => {
  const w = world(2);
  await w.start();
  const rollout = await w.active();
  await w.store.save({ ...rollout, id: 'later', fleetId: 2, createdAt: '2031-01-01T00:00:00Z' });
  await w.store.save({ ...rollout, id: 'hidden', fleetId: 3 });
  // its archiving was interrupted
  await w.store.save({ ...rollout, id: 'over', fleetId: 4, status: 'cancelled' });
  const active = await w.manager.listActive(async (fleetId) => fleetId !== 3);
  assert.deepEqual(
    active.map(({ id, counts }) => [id, counts.total]),
    [
      ['later', 2],
      [rollout.id, 2],
    ],
  );
  assert.equal('devices' in active[0], false);
});

test('the test devices go first, the others wait for the go-ahead', async () => {
  const w = world(6, { parallel: 10, testDevices: 2 });
  await w.start();
  await w.check();
  assert.deepEqual(w.pinned(), [1, 2]);
  w.install();
  await w.check(1);
  await w.check(5);
  assert.equal((await w.active()).status, 'approval');
  await w.check(60);
  assert.deepEqual(w.pinned(), [1, 2]);
  await w.act('continue');
  await w.check();
  assert.deepEqual(w.pinned(), [1, 2, 3, 4, 5, 6]);
});

test('a failed test device can be tried again before the approval', async () => {
  const w = world(6, { testDevices: 2, timeLimitMinutes: 30 });
  await w.start();
  await w.check();
  w.install(1);
  await w.check(1);
  await w.check(29);
  assert.equal((await w.active()).status, 'approval');
  await w.act('retry');
  await w.check();
  w.install();
  assert.deepEqual(w.pinned(), [1, 2]);
  await w.check(1);
  await w.check(5);
  assert.equal((await w.active()).status, 'approval');
  assert.deepEqual(w.pinned(), [1, 2]);
});

test('offline devices hold up nobody and have their turn once they are back', async () => {
  const w = world(450, { parallel: 2 });
  for (let id = 1; id <= 448; id++) w.devices.get(id)!.online = false;
  await w.start();
  await w.check();
  assert.deepEqual(w.pinned(), [449, 450]);
  w.install();
  await w.check(1);
  await w.check(5);
  assert.equal((await w.manager.list(FLEET)).active!.counts.offline, 448);
  w.devices.get(300)!.online = true;
  await w.check();
  assert.ok(w.pinned().includes(300));
});

test('failed devices pause the rollout; it goes on until as many more have failed', async () => {
  const w = world(10, { parallel: 2, maxFailures: 2, timeLimitMinutes: 30 });
  await w.start();
  await w.check();
  await w.check(29);
  assert.equal((await w.active()).status, 'running');
  await w.check(1);
  let rollout = await w.active();
  assert.deepEqual([rollout.status, rollout.pauseReason], ['paused', 'failures']);
  assert.equal(rollout.devices[0].reason, 'time-limit');
  assert.deepEqual(w.pinned(), [1, 2]);
  await w.act('continue');
  await w.check();
  rollout = await w.active();
  assert.equal(rollout.status, 'running');
  assert.deepEqual(w.pinned(), [1, 2, 3, 4]);
});

test('a device that reports a failed update for a while has failed, one that recovers has not', async () => {
  const w = world(2, { parallel: 2 });
  await w.start();
  await w.check();
  w.devices.get(1)!.updateFailed = true;
  w.devices.get(2)!.updateFailed = true;
  await w.check(1);
  w.devices.get(2)!.updateFailed = false;
  await w.check(10);
  const [first, second] = (await w.active()).devices;
  assert.deepEqual([first.state, first.reason], ['failed', 'update-failed']);
  assert.equal(second.state, 'updating');
});

test('with failed devices at the end it waits: they get there, are tried again, or it is finished', async () => {
  const w = world(2, { parallel: 2, timeLimitMinutes: 30, maxFailures: 5 });
  await w.start();
  await w.check();
  w.install(1);
  await w.check(1);
  await w.check(30);
  assert.equal((await w.active()).status, 'review');
  assert.equal(w.fleet.targetReleaseId, OLD);
  await w.act('retry', { deviceIds: [2] });
  assert.equal((await w.active()).status, 'running');
  await w.check();
  await w.check(30);
  assert.equal((await w.active()).status, 'review');
  w.install(2);
  await w.check(1);
  await w.check(5);
  assert.equal(await w.active(), undefined);
  assert.equal(w.fleet.targetReleaseId, NEW);
});

test('devices pinned by hand are left out, or keep their pin on the new release', async () => {
  const w = world(3);
  w.devices.get(2)!.pin = HAND;
  assert.deepEqual(await w.manager.plan(FLEET, NEW, false), { total: 3, update: 2, offline: 0, already: 0, pinned: 1 });
  await w.start(NEW, true);
  await w.check();
  w.install();
  await w.check(1);
  await w.check(5);
  assert.equal(await w.active(), undefined);
  assert.deepEqual(w.pinned(), [2]);
});

test('a device that somebody pins to another release meanwhile is left alone', async () => {
  const w = world(3, { parallel: 1 });
  await w.start();
  await w.check();
  w.devices.get(1)!.pin = HAND;
  w.devices.get(2)!.pin = HAND;
  await w.check(1);
  const { devices } = await w.active();
  assert.deepEqual(
    devices.map(({ state }) => state),
    ['skipped', 'skipped', 'updating'],
  );
  assert.equal(w.devices.get(1)!.pin, HAND);
});

test('it does not start when the devices would get the release at once anyway', async () => {
  const w = world(2);
  w.fleet.tracksLatest = true;
  assert.equal((await w.manager.plan(FLEET, NEW, false)).blocker, 'follows-latest');
  await assert.rejects(w.start(), /follows-latest/);
  w.fleet.tracksLatest = false;
  w.fleet.targetReleaseId = NEW;
  assert.equal((await w.manager.plan(FLEET, NEW, false)).blocker, 'fleet-target');
});

test('one rollout per fleet', async () => {
  const w = world(2);
  await w.start();
  await assert.rejects(w.start(), /active/);
});

test('it pauses when the fleet starts to follow its latest release', async () => {
  const w = world(3, { parallel: 1 });
  await w.start();
  await w.check();
  w.fleet.tracksLatest = true;
  await w.check();
  assert.equal((await w.active()).pauseReason, 'follows-latest');
  await assert.rejects(w.act('continue'), /follows its latest release/);
});

test('cancelling starts no more devices; the next rollout knows the pins it left', async () => {
  const w = world(4, { parallel: 2 });
  await w.start();
  await w.check();
  await w.act('cancel');
  await w.check(60);
  assert.deepEqual(w.pinned(), [1, 2]);
  assert.equal(w.fleet.targetReleaseId, OLD);
  const plan = await w.manager.plan(FLEET, HAND, false);
  assert.deepEqual([plan.update, plan.pinned], [4, 0]);
  await w.start(HAND);
  await w.act('finish');
  await w.check();
  assert.deepEqual(
    [...w.devices.values()].map(({ pin }) => pin),
    [null, null, null, null],
  );
  assert.equal(w.fleet.targetReleaseId, HAND);
});

test('after an interruption between saving and pinning the devices are pinned with the next check', async () => {
  const w = world(3, { parallel: 2 });
  await w.start();
  w.failing.pin = true;
  await w.check();
  assert.equal((await w.manager.list(FLEET)).active!.error, 'api down');
  assert.deepEqual(w.pinned(), []);
  w.failing.pin = false;
  await w.check(1);
  assert.deepEqual(w.pinned(), [1, 2]);
  assert.equal((await w.manager.list(FLEET)).active!.error, undefined);
});

test('the number of devices can be changed while it runs; no devices start while paused', async () => {
  const w = world(5, { parallel: 1 });
  await w.start();
  await w.check();
  await w.act('pause');
  await w.act('settings', { settings: { parallel: 4 } });
  await w.check();
  assert.deepEqual(w.pinned(), [1]);
  await w.act('continue');
  await w.check();
  assert.deepEqual(w.pinned(), [1, 2, 3, 4]);
});

test('a removed device does not block the end', async () => {
  const w = world(2);
  await w.start();
  await w.check();
  w.devices.delete(1);
  w.install();
  await w.check(1);
  await w.check(5);
  const [last] = (await w.manager.list(FLEET)).history;
  assert.deepEqual([last.counts.done, last.counts.skipped], [1, 1]);
});

test('settings outside their limits are refused', () => {
  assert.throws(() => validSettings({ ...defaultRolloutSettings, parallel: 0 }), /parallel/);
  assert.throws(() => validSettings({ ...defaultRolloutSettings, maxFailures: 1.5 }), /maxFailures/);
  assert.throws(() => validSettings({ ...defaultRolloutSettings, stableMinutes: 60 }), /less than/);
  assert.deepEqual(validSettings(defaultRolloutSettings), defaultRolloutSettings);
});
