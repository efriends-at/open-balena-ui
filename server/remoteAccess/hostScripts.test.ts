import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { parseResetLine, supervisorResetScript, type SupervisorResetEvent } from '../../src/lib/supervisorReset';
import { runHostLines, runHostScript } from './hostScripts';

class FakeChannel extends EventEmitter {
  public stderr = new EventEmitter();
}

const fakeClient = (react: (channel: FakeChannel) => void, error?: Error) => ({
  exec: ((_script: string, callback: (error: Error | undefined, channel: FakeChannel) => void) => {
    const channel = new FakeChannel();
    callback(error, channel);
    setImmediate(() => react(channel));
    return true;
  }) as never,
});

test('collects stdout, stderr and the exit code', async () => {
  const result = await runHostScript(
    fakeClient((channel) => {
      channel.emit('data', Buffer.from('Connection deleted\n'));
      channel.stderr.emit('data', Buffer.from('warning\n'));
      channel.emit('exit', 0);
      channel.emit('close');
    }),
    'x',
  );
  assert.deepEqual(result, { output: 'Connection deleted\nwarning\n', exitCode: 0, disconnected: false });
});

test('a connection that drops or goes quiet before the exit is reported as disconnected', async () => {
  const dropped = await runHostScript(
    fakeClient((channel) => channel.emit('close')),
    'x',
  );
  assert.deepEqual(dropped, { output: '', exitCode: undefined, disconnected: true });
  const quiet = await runHostScript(
    fakeClient(() => undefined),
    'x',
    10,
  );
  assert.equal(quiet.disconnected, true);
  await assert.rejects(
    runHostScript(
      fakeClient(() => undefined, new Error('no channel')),
      'x',
    ),
    /no channel/,
  );
});

test('reports the step markers and the output, also across chunks', async () => {
  let script = '';
  const events: SupervisorResetEvent[] = [];
  const client = {
    exec: ((command: string, callback: (error: Error | undefined, channel: FakeChannel) => void) => {
      script = command;
      const channel = new FakeChannel();
      callback(undefined, channel);
      setImmediate(() => {
        channel.emit('data', Buffer.from('@@obui step stop-supervisor\n@@obui done stop-sup'));
        channel.emit('data', Buffer.from('ervisor 0\nsome output\n@@obui result 1'));
        channel.emit('close');
      });
      return true;
    }) as never,
  };
  await runHostLines(
    client,
    supervisorResetScript({ database: false, containers: true, images: false }),
    parseResetLine,
    (event: SupervisorResetEvent) => events.push(event),
  );
  assert.match(script, /balena rm -f/);
  assert.deepEqual(events, [
    { type: 'step', step: 'stop-supervisor' },
    { type: 'done', step: 'stop-supervisor', code: 0 },
    { type: 'output', line: 'some output' },
    { type: 'result', ok: true },
  ]);
});
