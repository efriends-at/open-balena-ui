import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { HOST_COMMANDS, isHostCommand, runHostCommand } from './hostCommand';

class FakeChannel extends EventEmitter {
  public stderr = { resume: () => undefined };
  public resume(): void {}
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

test('only reboot and shutdown are host commands', () => {
  assert.equal(isHostCommand('reboot'), true);
  assert.equal(isHostCommand('shutdown'), true);
  for (const value of ['rm -rf /', 'toString', '__proto__', 'blink', '', undefined, 1]) {
    assert.equal(isHostCommand(value), false, String(value));
  }
});

test('runs the fixed command and resolves on exit 0 or a dropped connection', async () => {
  const ok = fakeClient((channel) => channel.emit('exit', 0));
  await runHostCommand(ok.client, 'reboot');
  assert.deepEqual(ok.commands, [HOST_COMMANDS.reboot]);

  const dropped = fakeClient((channel) => channel.emit('close'));
  await runHostCommand(dropped.client, 'shutdown');
  assert.deepEqual(dropped.commands, [HOST_COMMANDS.shutdown]);

  const quiet = fakeClient(() => undefined);
  await runHostCommand(quiet.client, 'reboot', 10);
});

test('rejects on a failing command or exec error', async () => {
  const failing = fakeClient((channel) => channel.emit('exit', 1));
  await assert.rejects(runHostCommand(failing.client, 'reboot'), /exited with 1/);
  const execError = fakeClient(() => undefined, new Error('no channel'));
  await assert.rejects(runHostCommand(execError.client, 'reboot'), /no channel/);
});
