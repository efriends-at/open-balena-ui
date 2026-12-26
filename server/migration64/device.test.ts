import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { parseStatus, readStatus, startCommand } from './device';

const fakeClient = (output: string, code = 0) => {
  const sent: { script?: string; input?: string } = {};
  const exec = (script: string, callback: (error: undefined, channel: unknown) => void) => {
    sent.script = script;
    const channel = Object.assign(new EventEmitter(), {
      stderr: new EventEmitter(),
      end: (input: string) => (sent.input = input),
    });
    callback(undefined, channel);
    setImmediate(() => {
      channel.emit('data', Buffer.from(output));
      channel.emit('exit', code);
      channel.emit('close');
    });
    return true;
  };
  return { client: { exec: exec as never }, sent };
};

test('reads the status without leaving the script on the device', async () => {
  const { client, sent } = fakeClient('noise\n@@obui {"phase":"new","model":"Pi"}\n');
  assert.deepEqual(await readStatus(client), { phase: 'new', model: 'Pi' });
  assert.equal(sent.script, 'bash -s status');
  assert.match(sent.input!, /^#!\/bin\/bash\n/);
});

test('starts a step detached from the connection, one at a time', async () => {
  const { client, sent } = fakeClient('');
  await startCommand(client, 'commit');
  assert.match(sent.script!, /systemd-run --unit=obui-migrate64 --collect \S+ commit$/);
  assert.match(sent.script!, /is-active -q obui-migrate64; then .*exit 1/);
  const refused = fakeClient('A step is already running on the device.\n', 1);
  await assert.rejects(startCommand(refused.client, 'commit'), /already running/);
});

test('an answer without a status is an error with its last line', () => {
  assert.throws(() => parseStatus('bash: jq: not found\n'), /jq: not found/);
  assert.throws(() => parseStatus(''), /did not report/);
});
