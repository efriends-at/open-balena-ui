import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import type { DiskCheckEvent } from '../../src/lib/diskCheck';
import { runDiskCheck } from './diskCheck';

class FakeChannel extends EventEmitter {
  public stderr = new EventEmitter();
}

const fakeClient = (react: (channel: FakeChannel) => void, error?: Error) => {
  const commands: string[] = [];
  return {
    commands,
    client: {
      exec: ((command: string, callback: (error: Error | undefined, channel: FakeChannel) => void) => {
        commands.push(command);
        const channel = new FakeChannel();
        callback(error, channel);
        setImmediate(() => react(channel));
        return true;
      }) as never,
    },
  };
};

test('streams the script output as events, joining lines split across chunks', async () => {
  const events: DiskCheckEvent[] = [];
  const { client, commands } = fakeClient((channel) => {
    channel.emit('data', Buffer.from('@@obui part rootB /dev/mmcblk0p3 ext4 resin-rootB -\nPass 1: Che'));
    channel.emit('data', Buffer.from('cking inodes\r\n'));
    channel.stderr.emit('data', Buffer.from('Clear? no\n'));
    channel.emit('data', Buffer.from('@@obui done rootB 4\n@@obui missing data'));
    channel.emit('close');
  });
  await runDiskCheck(client, ['rootB', 'data'], true, (event) => events.push(event));
  assert.equal(commands.length, 1);
  assert.match(commands[0], /obui_part rootB 1 ext4\nobui_part data 1 ext4$/);
  assert.deepEqual(events, [
    {
      type: 'partition',
      partition: {
        role: 'rootB',
        device: '/dev/mmcblk0p3',
        fsType: 'ext4',
        label: 'resin-rootB',
        mountpoints: [],
        mounted: false,
      },
    },
    { type: 'output', role: 'rootB', line: 'Pass 1: Checking inodes' },
    { type: 'output', role: 'rootB', line: 'Clear? no' },
    { type: 'done', role: 'rootB', exitCode: 4 },
    { type: 'missing', role: 'data' },
  ]);
});

test('rejects when no channel opens or the channel fails', async () => {
  await assert.rejects(
    runDiskCheck(fakeClient(() => undefined, new Error('no channel')).client, ['boot'], true, () => {}),
    /no channel/,
  );
  await assert.rejects(
    runDiskCheck(fakeClient((channel) => channel.emit('error', new Error('broken'))).client, ['boot'], true, () => {}),
    /broken/,
  );
});
