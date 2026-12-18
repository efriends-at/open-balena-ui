import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import type { NetworkSample } from '../../src/lib/deviceNetwork';
import { runNetworkSampler } from './network';

class FakeChannel extends EventEmitter {
  public stderr = { resume: () => undefined };
}

const fakeClient = (react: (channel: FakeChannel) => void, error?: Error) => ({
  exec: ((_command: string, callback: (error: Error | undefined, channel: FakeChannel) => void) => {
    const channel = new FakeChannel();
    callback(error, channel);
    setImmediate(() => react(channel));
    return true;
  }) as never,
});

test('reports each complete sample, also when lines are split across chunks', async () => {
  const samples: NetworkSample[] = [];
  const client = fakeClient((channel) => {
    channel.emit('data', Buffer.from('@@obui tick 10.0\n  eth0: 100 1 0 0 0 0 0 0 5'));
    channel.emit(
      'data',
      Buffer.from('0 1 0 0 0 0 0 0\n@@obui state eth0 up\n@@obui addr eth0 192.168.1.2/24\n@@obui end\n'),
    );
    channel.emit('data', Buffer.from('@@obui tick 12.0\n  eth0: 300 1 0 0 0 0 0 0 90 1 0 0 0 0 0 0\n@@obui end\n'));
    channel.emit('close');
  });
  await runNetworkSampler(client, (sample) => samples.push(sample));
  assert.deepEqual(samples, [
    {
      uptime: 10,
      counters: { eth0: { rx: 100, tx: 50 } },
      states: { eth0: 'up' },
      addresses: { eth0: ['192.168.1.2'] },
    },
    { uptime: 12, counters: { eth0: { rx: 300, tx: 90 } }, states: {}, addresses: {} },
  ]);
});

test('rejects when no channel opens', async () => {
  await assert.rejects(
    runNetworkSampler(
      fakeClient(() => undefined, new Error('no channel')),
      () => {},
    ),
    /no channel/,
  );
});
