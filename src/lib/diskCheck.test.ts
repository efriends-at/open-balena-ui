import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import {
  applyDiskCheckEvent,
  classifyDiskResult,
  diskCheckProgress,
  diskCheckScript,
  emptyDiskCheck,
  isDiskRole,
  parseDiskCheckLine,
  partitionUsage,
  summarizeDiskCheck,
  type DiskCheckEvent,
  type DiskCheckState,
} from './diskCheck';

test('only the fixed partition roles are accepted', () => {
  for (const role of ['boot', 'rootA', 'rootB', 'state', 'data']) assert.equal(isDiskRole(role), true);
  for (const value of ['rootC', 'boot; reboot', '$(id)', '', undefined, 'toString']) {
    assert.equal(isDiskRole(value), false, String(value));
  }
});

test('the script checks the selected partitions in layout order and is valid shell', () => {
  const script = diskCheckScript(['data', 'rootB'], true);
  const calls = script.split('\n').filter((line) => line.startsWith('obui_part '));
  assert.deepEqual(calls, ['obui_part rootB 1 ext4', 'obui_part data 1 ext4']);
  assert.match(script, /fsck\.ext4 -f -n "\$dev"/);
  assert.match(script, /\$\{dev##\*\/\}/);
  assert.deepEqual(
    diskCheckScript(['boot'], false)
      .split('\n')
      .filter((line) => line.startsWith('obui_part ')),
    ['obui_part boot 0 vfat'],
  );
  execFileSync('sh', ['-n', '-c', script]);
});

test('marker lines become events, other lines are output of the current partition', () => {
  assert.deepEqual(parseDiskCheckLine('@@obui part rootB /dev/mmcblk0p3 ext4 resin-rootB /mnt/sysroot/inactive'), {
    type: 'partition',
    partition: {
      role: 'rootB',
      device: '/dev/mmcblk0p3',
      fsType: 'ext4',
      label: 'resin-rootB',
      mountpoints: ['/mnt/sysroot/inactive'],
      mounted: false,
    },
  });
  assert.deepEqual(parseDiskCheckLine('@@obui done rootB 4'), { type: 'done', role: 'rootB', exitCode: 4 });
  assert.deepEqual(parseDiskCheckLine('@@obui missing data'), { type: 'missing', role: 'data' });
  assert.deepEqual(parseDiskCheckLine('Pass 1: Checking inodes', 'rootA'), {
    type: 'output',
    role: 'rootA',
    line: 'Pass 1: Checking inodes',
  });
  assert.equal(parseDiskCheckLine('@@obui done evil 0'), undefined);
});

test('mount points tell the active root, the idle inactive root and other mounts apart', () => {
  const part = (line: string) => {
    const event = parseDiskCheckLine(line);
    assert.equal(event?.type, 'partition');
    return (event as Extract<DiskCheckEvent, { type: 'partition' }>).partition;
  };
  const active = part('@@obui part rootA /dev/mmcblk0p2 ext4 resin-rootA /mnt/sysroot/active,/');
  assert.deepEqual([active.mounted, partitionUsage(active)], [true, 'active root']);
  const inactive = part('@@obui part rootB /dev/mmcblk0p3 ext4 resin-rootB /mnt/sysroot/inactive');
  assert.deepEqual([inactive.mounted, partitionUsage(inactive)], [false, 'inactive root']);
  const data = part('@@obui part data /dev/mmcblk0p6 ext4 resin-data /mnt/data');
  assert.deepEqual([data.mounted, partitionUsage(data)], [true, 'mounted']);
  const idle = part('@@obui part boot /dev/mmcblk0p1 vfat resin-boot -');
  assert.deepEqual([idle.mounted, idle.mountpoints, partitionUsage(idle)], [false, [], undefined]);
});

test('exit codes are classified per filesystem; errors on a mounted filesystem are only indicative', () => {
  assert.equal(classifyDiskResult('ext4', 0, true), 'clean');
  assert.equal(classifyDiskResult('ext4', 4, false), 'errors');
  assert.equal(classifyDiskResult('ext4', 4, true), 'mounted');
  assert.equal(classifyDiskResult('ext4', 8, false), 'failed');
  assert.equal(classifyDiskResult('ext4', 127, false), 'failed');
  assert.equal(classifyDiskResult('vfat', 1, false), 'errors');
  assert.equal(classifyDiskResult('vfat', 2, false), 'failed');
});

const run = (events: DiskCheckEvent[], state: DiskCheckState = emptyDiskCheck()) =>
  events.reduce(applyDiskCheckEvent, state);

test('a run tracks status, problems, output and progress', () => {
  const selected = ['rootA', 'rootB', 'state'] as const;
  const state = run([
    {
      type: 'partition',
      partition: {
        role: 'rootA',
        device: '/dev/p2',
        fsType: 'ext4',
        mounted: true,
        label: 'resin-rootA',
        mountpoints: ['/mnt/x'],
      },
    },
    { type: 'done', role: 'rootA', exitCode: 0 },
    {
      type: 'partition',
      partition: {
        role: 'rootB',
        device: '/dev/p3',
        fsType: 'ext4',
        mounted: false,
        label: 'resin-rootB',
        mountpoints: [],
      },
    },
    { type: 'output', role: 'rootB', line: 'Inode 3121 has illegal block(s).  Clear? no' },
    { type: 'output', role: 'rootB', line: 'Fix? no' },
    { type: 'output', role: 'rootB', line: 'Pass 2: Checking directory structure' },
  ]);
  assert.equal(state.running, 'rootB');
  assert.equal(state.results.rootB?.status, 'running');
  assert.equal(state.results.rootB?.problems, 2);
  assert.equal(diskCheckProgress(state, selected), 33);

  const finished = run(
    [
      { type: 'done', role: 'rootB', exitCode: 4 },
      {
        type: 'partition',
        partition: {
          role: 'state',
          device: '/dev/p5',
          fsType: 'ext4',
          mounted: true,
          label: 'resin-state',
          mountpoints: ['/mnt/x'],
        },
      },
      { type: 'done', role: 'state', exitCode: 4 },
    ],
    state,
  );
  assert.equal(finished.running, undefined);
  assert.equal(finished.results.rootA?.status, 'clean');
  assert.equal(finished.results.rootB?.status, 'errors');
  assert.equal(finished.results.state?.status, 'mounted');
  assert.equal(diskCheckProgress(finished, selected), 100);
  assert.ok(finished.output.includes('$ fsck -f -n /dev/p3   # resin-rootB'));

  const summary = summarizeDiskCheck(finished, selected);
  assert.equal(summary.severity, 'error');
  assert.equal(summary.title, 'resin-rootB has filesystem errors');
  assert.match(summary.detail ?? '', /inactive root partition/);
  assert.match(summary.detail ?? '', /resin-state is mounted/);
});

test('the summary is green when all is clean, orange when only mounted partitions report problems', () => {
  const part = (role: 'boot' | 'data', mounted: boolean) =>
    ({
      type: 'partition',
      partition: {
        role,
        device: `/dev/${role}`,
        fsType: role === 'boot' ? 'vfat' : 'ext4',
        mounted,
        label: `resin-${role}`,
        mountpoints: mounted ? ['/mnt/x'] : [],
      },
    }) as const;
  const clean = run([part('boot', true), { type: 'done', role: 'boot', exitCode: 0 }]);
  assert.deepEqual(summarizeDiskCheck(clean, ['boot']), {
    severity: 'success',
    title: 'No filesystem errors found',
    detail: undefined,
  });

  const mounted = run([part('data', true), { type: 'done', role: 'data', exitCode: 4 }]);
  assert.equal(summarizeDiskCheck(mounted, ['data']).severity, 'warning');

  const failed = run([part('data', false), { type: 'done', role: 'data', exitCode: 8 }]);
  assert.equal(summarizeDiskCheck(failed, ['data']).title, 'The check of resin-data failed');

  const broken = run([{ type: 'error', message: 'Connection lost' }]);
  assert.deepEqual(summarizeDiskCheck(broken, ['data']), {
    severity: 'error',
    title: 'The check did not finish',
    detail: 'Connection lost',
  });
});
