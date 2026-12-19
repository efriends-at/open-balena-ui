import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import {
  containerActionScript,
  containerListScript,
  containerLogsScript,
  debugAccessSummary,
  debugOptionsProblem,
  debugRunArguments,
  debugStartScript,
  debugStartSteps,
  DEFAULT_DEBUG_OPTIONS,
  formatUptime,
  isImageReference,
  parseContainerList,
  parseContainerLogLine,
  parseControlTarget,
  parseDebugStartLine,
  imageChoices,
  rememberImage,
  MAX_RECENT_IMAGES,
  type DebugContainerOptions,
} from './deviceContainers';

const options = (overrides: Partial<DebugContainerOptions> = {}): DebugContainerOptions => ({
  ...DEFAULT_DEBUG_OPTIONS,
  image: 'nicolaka/netshoot:v0.13',
  name: 'net',
  ...overrides,
});

/** The script is valid shell (parsed, not run). */
const assertShell = (script: string) => execFileSync('sh', ['-n', '-c', script]);

test('image references: registry, port, path, tag and digest; nothing that leaves the quotes', () => {
  for (const image of [
    'alpine',
    'alpine:3.20',
    'nicolaka/netshoot:v0.13',
    'ghcr.io/efriends-at/debug:latest',
    'registry.local:5000/tools/debug:1.0',
    `alpine@sha256:${'a'.repeat(64)}`,
  ])
    assert.ok(isImageReference(image), image);
  for (const image of ['', 'Alpine', 'alpine:', "alpine'; rm -rf /", 'alpine latest', 'a'.repeat(256)])
    assert.ok(!isImageReference(image), image);
});

test('options are checked: image, name, flags, data partition, network and lifetime', () => {
  assert.equal(debugOptionsProblem(options()), undefined);
  assert.match(debugOptionsProblem(options({ image: 'x y' }))!, /image/);
  assert.match(debugOptionsProblem(options({ name: '../x' }))!, /name/);
  assert.match(debugOptionsProblem(options({ joinService: 'main' }))!, /either the host network or a service/);
  assert.equal(debugOptionsProblem(options({ joinService: 'main', hostNetwork: false })), undefined);
  assert.match(debugOptionsProblem(options({ lifetimeHours: 73 }))!, /lifetime/);
  assert.match(debugOptionsProblem(options({ dataPartition: 'all' as never }))!, /data partition/);
  assert.match(debugOptionsProblem({ ...options(), dbus: 'yes' })!, /Invalid options/);
});

test('the run arguments give exactly the chosen access', () => {
  const minimal = debugRunArguments(options({ hostNetwork: false, keepRunning: false, lifetimeHours: 0 }), 1_000).join(
    ' ',
  );
  assert.doesNotMatch(minimal, / -v | -e |--network|--pid|--privileged|--entrypoint/);
  assert.match(minimal, /--label io\.efriends\.debug\.expires=0/);
  assert.match(minimal, /--restart no/);

  const full = debugRunArguments(
    options({
      dbus: true,
      dockerSocket: true,
      dataPartition: 'read-only',
      hostNetwork: false,
      joinService: 'main',
      privileged: true,
      lifetimeHours: 2,
    }),
    1_000,
  ).join(' ');
  assert.match(full, /-v \/run\/dbus:\/host\/run\/dbus -e DBUS_SYSTEM_BUS_ADDRESS=/);
  assert.match(full, /-v "\$socket":\/var\/run\/docker\.sock/);
  assert.match(full, /-v \/mnt\/data:\/mnt\/data-host:ro/);
  assert.match(full, /--network "container:\$service" --pid "container:\$service"/);
  assert.match(full, /--privileged -v \/dev:\/dev/);
  assert.match(full, /expires=8200/);
  assert.match(full, /--entrypoint \/bin\/sh 'nicolaka\/netshoot:v0\.13' '-c' 'trap exit TERM/);
});

test('the start script runs the steps in order and only schedules a removal with a lifetime', () => {
  const script = debugStartScript(options({ dbus: true, joinService: 'main', hostNetwork: false }), 1_000);
  assertShell(script);
  const steps = [...script.matchAll(/^obui_step (\S+)/gm)].map((match) => match[1]);
  assert.deepEqual(steps, ['check', 'pull', 'start', 'schedule-removal']);
  assert.match(script, /systemd-run --unit=/);
  assert.deepEqual(debugStartSteps(options({ lifetimeHours: 0 })), ['check', 'pull', 'start']);
  assert.doesNotMatch(debugStartScript(options({ lifetimeHours: 0 }), 1_000), /systemd-run/);
  assert.deepEqual(parseDebugStartLine('@@obui done pull 0'), { type: 'done', step: 'pull', code: 0 });
});

test('the container list tells the app, supervisor and debug containers apart', () => {
  assertShell(containerListScript());
  const access = JSON.stringify({ dbus: true, hostNetwork: true, dataPartition: 'none' });
  const output = [
    '/balena_supervisor|running|0|2026-12-10T08:00:00.123Z|balena/aarch64-supervisor:v17|<no value>|<no value>|<no value>|<no value>',
    '/main_1_2_abc|running|0|2026-12-15T07:00:00Z|registry/v2/abc|main|<no value>|<no value>|<no value>',
    `/obui-debug-net|exited|137|0001-01-01T00:00:00Z|nicolaka/netshoot:v0.13|<no value>|net|1800000000|${access}`,
    'WARNING: something on stderr',
  ].join('\n');
  assert.deepEqual(parseContainerList(output), [
    {
      container: 'balena_supervisor',
      kind: 'supervisor',
      name: 'balena_supervisor',
      state: 'running',
      startedAt: '2026-12-10T08:00:00.123Z',
      image: 'balena/aarch64-supervisor:v17',
    },
    {
      container: 'main_1_2_abc',
      kind: 'service',
      name: 'main',
      state: 'running',
      startedAt: '2026-12-15T07:00:00Z',
      image: 'registry/v2/abc',
    },
    {
      container: 'obui-debug-net',
      kind: 'debug',
      name: 'net',
      state: 'exited',
      exitCode: 137,
      startedAt: undefined,
      image: 'nicolaka/netshoot:v0.13',
      options: { dbus: true, hostNetwork: true, dataPartition: 'none' },
      expiresAt: 1_800_000_000_000,
    },
  ]);
});

test('controls reach only debug containers (by their labels) and the supervisor service', () => {
  assert.deepEqual(parseControlTarget({ kind: 'debug', name: 'net' }), { kind: 'debug', name: 'net' });
  assert.deepEqual(parseControlTarget({ kind: 'supervisor', name: 'x' }), { kind: 'supervisor' });
  assert.equal(parseControlTarget({ kind: 'service', name: 'main' }), undefined);
  assert.equal(parseControlTarget({ kind: 'debug', name: 'a b' }), undefined);

  assert.equal(containerActionScript({ kind: 'supervisor' }, 'restart'), 'systemctl restart balena-supervisor');
  assert.throws(() => containerActionScript({ kind: 'supervisor' }, 'remove'));
  const stop = containerActionScript({ kind: 'debug', name: 'net' }, 'stop');
  assertShell(stop);
  assert.match(stop, /--filter label=io\.efriends\.debug=1 --filter 'label=io\.efriends\.debug\.name=net'/);
  assert.match(stop, /"\$engine" stop "\$cid"$/);
  const remove = containerActionScript({ kind: 'debug', name: 'net' }, 'remove');
  assertShell(remove);
  assert.match(remove, /systemctl stop 'obui-debug-net-expire\.timer'.*"\$engine" rm -f "\$cid"$/);
});

test('log lines carry the engine timestamp', () => {
  assertShell(containerLogsScript('net'));
  assert.deepEqual(parseContainerLogLine('2026-12-19T10:00:01.123456789Z hello world'), {
    type: 'log',
    timestamp: '2026-12-19T10:00:01.123456789Z',
    message: 'hello world',
  });
  assert.equal(parseContainerLogLine('no timestamp'), undefined);
});

test('summary and uptime are short', () => {
  assert.deepEqual(debugAccessSummary(options({ dbus: true, dataPartition: 'read-only', privileged: true })), [
    'D-Bus',
    'data partition (read only)',
    'host network',
    'privileged',
  ]);
  const now = Date.parse('2026-12-19T12:00:00Z');
  assert.equal(formatUptime(undefined, now), '–');
  assert.equal(formatUptime('2026-12-19T11:48:00Z', now), '12 min');
  assert.equal(formatUptime('2026-12-19T08:56:00Z', now), '3 h 4 min');
  assert.equal(formatUptime('2026-12-11T11:00:00Z', now), '8 d 1 h');
});

test('the browser remembers the last images, newest first, without duplicates or invalid entries', () => {
  assert.deepEqual(rememberImage(undefined, 'alpine:3.20'), ['alpine:3.20']);
  assert.deepEqual(rememberImage(['busybox:latest', 'alpine:3.20'], 'alpine:3.20'), ['alpine:3.20', 'busybox:latest']);
  assert.deepEqual(rememberImage(['ok:1', 'not an image', 42], 'new:2'), ['new:2', 'ok:1']);
  const many = Array.from({ length: 20 }, (_, index) => `img${index}:1`);
  assert.equal(rememberImage(many, 'latest:1').length, MAX_RECENT_IMAGES);

  assert.deepEqual(imageChoices('garbage'), [
    { image: 'nicolaka/netshoot:latest', group: 'Suggestions' },
    { image: 'alpine:3.20', group: 'Suggestions' },
    { image: 'busybox:latest', group: 'Suggestions' },
  ]);
  assert.deepEqual(imageChoices(['ghcr.io/x/debug:1', 'alpine:3.20']), [
    { image: 'ghcr.io/x/debug:1', group: 'Recent' },
    { image: 'alpine:3.20', group: 'Recent' },
    { image: 'nicolaka/netshoot:latest', group: 'Suggestions' },
    { image: 'busybox:latest', group: 'Suggestions' },
  ]);
});
