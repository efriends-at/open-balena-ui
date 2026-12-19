import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  applyResetEvent,
  initialResetState,
  isResetRequest,
  parseResetLine,
  resetSteps,
  supervisorResetScript,
  type SupervisorResetOptions,
} from './supervisorReset';

const steps = (options: SupervisorResetOptions) => resetSteps(options).map(({ step }) => step);

test('the steps follow the chosen options; images include the containers', () => {
  assert.deepEqual(steps({ database: true, containers: false, images: false }), [
    'stop-supervisor',
    'remove-database',
    'start-supervisor',
  ]);
  // a downgrade: the database goes, the supervisor of the new target is installed
  assert.deepEqual(steps({ database: true, containers: false, images: false, supervisor: true }), [
    'stop-supervisor',
    'stop-relay',
    'remove-database',
    'install-supervisor',
    'start-supervisor',
  ]);
  assert.deepEqual(steps({ database: false, containers: true, images: false }), [
    'stop-supervisor',
    'remove-containers',
    'start-supervisor',
  ]);
  assert.deepEqual(steps({ database: true, containers: false, images: true }), [
    'stop-supervisor',
    'stop-relay',
    'stop-engine',
    'remove-images',
    'remove-database',
    'start-engine',
    'install-supervisor',
    'start-supervisor',
  ]);
});

test('only a request with at least one boolean option is accepted', () => {
  assert.equal(isResetRequest({ database: true, containers: false, images: false }), true);
  assert.equal(isResetRequest({ database: false, containers: false, images: false }), false);
  assert.equal(isResetRequest({ database: 'yes', containers: false, images: false }), false);
  assert.equal(isResetRequest(undefined), false);
  assert.equal(isResetRequest({ database: false, containers: false, images: false, supervisor: true }), true);
  assert.equal(isResetRequest({ database: true, containers: false, images: false, supervisor: 'x' }), false);
});

// runs the real script with fake systemctl/balena/rm/update-balena-supervisor that only log
const runScript = (options: SupervisorResetOptions, failing?: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'obui-reset-'));
  const log = path.join(dir, 'log');
  for (const name of ['systemctl', 'balena', 'rm', 'update-balena-supervisor']) {
    const file = path.join(dir, name);
    writeFileSync(
      file,
      `#!/bin/sh\necho "${name} $*" >> "${log}"\n[ "${name} $*" = "${failing ?? ''}" ] && exit 3\nexit 0\n`,
    );
    chmodSync(file, 0o755);
  }
  const output = execFileSync('sh', ['-c', supervisorResetScript(options)], {
    env: { PATH: `${dir}:/usr/bin:/bin` },
    encoding: 'utf8',
  });
  return { output, commands: readFileSync(log, 'utf8').trim().split('\n') };
};

test('the script runs the steps and reports them', () => {
  const { output, commands } = runScript({ database: true, containers: true, images: true });
  assert.deepEqual(commands, [
    'systemctl stop balena-supervisor',
    'balena ps -q --filter=name=helios-api_',
    'balena ps -q --filter=name=service-relay_',
    'systemctl stop balena-engine.socket',
    'systemctl stop balena',
    'rm -rf /var/lib/docker/aufs /var/lib/docker/overlay2 /var/lib/docker/containers /var/lib/docker/image /var/lib/docker/tmp',
    'rm -f /mnt/data/resin-data/balena-supervisor/database.sqlite /mnt/data/resin-data/resin-supervisor/database.sqlite',
    'systemctl start balena',
    'systemctl start balena-engine.socket',
    'update-balena-supervisor ',
    'systemctl start balena-supervisor',
  ]);
  let state = initialResetState({ database: true, containers: true, images: true });
  for (const line of output.split('\n')) {
    const event = parseResetLine(line);
    if (event) state = applyResetEvent(state, event);
  }
  state = applyResetEvent(state, { type: 'end' });
  assert.equal(state.ok, true);
  assert.ok(state.steps.every((entry) => entry.status === 'done'));
});

test('after a failure the engine and the supervisor are still started', () => {
  const { output, commands } = runScript({ database: true, containers: false, images: true }, 'systemctl stop balena');
  assert.deepEqual(commands, [
    'systemctl stop balena-supervisor',
    'balena ps -q --filter=name=helios-api_',
    'balena ps -q --filter=name=service-relay_',
    'systemctl stop balena-engine.socket',
    'systemctl stop balena',
    'systemctl start balena',
    'systemctl start balena-engine.socket',
    'systemctl start balena-supervisor',
  ]);
  let state = initialResetState({ database: true, containers: false, images: true });
  for (const line of output.split('\n')) {
    const event = parseResetLine(line);
    if (event) state = applyResetEvent(state, event);
  }
  assert.equal(state.ok, false);
  assert.deepEqual(
    state.steps.map((entry) => entry.status),
    ['done', 'done', 'failed', 'skipped', 'skipped', 'done', 'skipped', 'done'],
  );
});
