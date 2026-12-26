import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeviceMigrationStatus, MigrationCheck, MigrationJob } from '../types/migration64';
import { stepsProgress } from './hostSteps';
import { continuesPreparation, migrationCounts, migrationSteps, migrationView } from './migration64';

const job = (values: Partial<MigrationJob>): MigrationJob => ({
  deviceUuid: 'a',
  deviceName: 'Device a',
  prepareOnly: false,
  step: 'queued',
  startedAt: '2030-01-01T00:00:00Z',
  stepSince: '2030-01-01T00:00:00Z',
  output: '',
  ...values,
});

const check = (status: Partial<DeviceMigrationStatus>, values: Partial<MigrationCheck> = {}): MigrationCheck => ({
  deviceType: 'raspberrypi3',
  expectedDeviceType: 'raspberrypi3',
  ...values,
  status: {
    phase: 'new',
    model: 'Raspberry Pi 3',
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
    ...status,
  },
});

const statuses = (values: Partial<MigrationJob>) => migrationSteps(job(values)).steps.map(({ status }) => status);

test('shows the steps of a migration with the one that runs or failed', () => {
  assert.deepEqual(statuses({ step: 'queued' }), Array(7).fill('pending'));
  assert.deepEqual(statuses({ step: 'preparing' }).slice(0, 2), ['running', 'pending']);
  assert.deepEqual(statuses({ step: 'waiting' }).slice(0, 2), ['done', 'pending']);
  assert.deepEqual(statuses({ step: 'failed', failedAt: 'testing' }), [
    ...Array(4).fill('done'),
    'failed',
    'pending',
    'pending',
  ]);
  const done = migrationSteps(job({ step: 'done' }));
  assert.equal(stepsProgress(done), 100);
  assert.deepEqual([done.finished, done.ok], [true, true]);
  assert.deepEqual(statuses({ step: 'preparing', prepareOnly: true }), ['running']);
  assert.equal(statuses({ step: 'writing', prepareOnly: true }).length, 7);
});

test('offers what fits the state of the device', () => {
  assert.equal(migrationView(check({})), 'ready');
  assert.equal(migrationView(check({ phase: 'prepared' })), 'prepared');
  assert.equal(migrationView(check({}, { blocker: { code: 'space' } })), 'blocked');
  assert.equal(migrationView(check({ running: true })), 'interrupted');
  const booted = { phase: 'booted', kernel: 'aarch64', supervisorArch: 'arm64' } as const;
  const types = { deviceType: 'raspberrypi3-64', expectedDeviceType: 'raspberrypi3-64' };
  assert.equal(migrationView(check(booted, types)), 'nothing-to-do');
  assert.equal(migrationView(check({ ...booted, leftover: true }, types)), 'interrupted');
  assert.equal(migrationView(check(booted, { ...types, deviceType: 'raspberrypi0-2w-64' })), 'wrong-type');
});

test('a type that differs in the middle of a migration is not a wrong one', () => {
  for (const phase of ['committed', 'testing'] as const) {
    assert.equal(migrationView(check({ phase }, { deviceType: 'raspberrypi3-64' })), 'interrupted');
  }
});

test('a preparation found running goes on without the switch, which nobody has confirmed', () => {
  const preparing = check({ running: true });
  assert.equal(migrationView(preparing), 'interrupted');
  assert.equal(continuesPreparation(preparing), true);
  assert.equal(continuesPreparation(check({ phase: 'prepared', running: true })), true);
  for (const phase of ['committed', 'testing', 'booted'] as const) {
    assert.equal(continuesPreparation(check({ phase, running: true })), false);
  }
});

test('counts the devices of the overview', () => {
  const counts = migrationCounts([
    job({ step: 'done' }),
    job({ step: 'failed' }),
    job({ step: 'writing' }),
    job({ step: 'waiting' }),
    job({ step: 'queued', problem: 'unreachable' }),
  ]);
  assert.deepEqual(counts, { total: 5, waiting: 2, updating: 1, done: 1, failed: 1, skipped: 0, offline: 1 });
});
