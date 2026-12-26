import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { hostJournalScript, parseHostJournalLine } from './hostJournal';

const line = (fields: Record<string, unknown>) =>
  JSON.stringify({ __REALTIME_TIMESTAMP: '1766664000123456', MESSAGE: 'started', ...fields });

test('the script asks the journal for everything but the engine, which writes for the containers', () => {
  // a journalctl that lists programs, one with a space in its name, and prints what it is asked for
  const journalctl =
    'journalctl() { if [ "$1" = --field=_COMM ]; then printf "%s\\n" balenad "Web Content" openvpn; else printf "%s\\n" "$@"; fi; }\n';
  const script = journalctl + hostJournalScript(50).replace('exec journalctl', 'journalctl');
  const query = execFileSync('sh', ['-c', script]).toString().trim().split('\n');
  assert.ok(query.includes('--follow') && query.includes('--lines=50'));
  assert.deepEqual(query.slice(query.indexOf('_TRANSPORT=kernel')), [
    ...['kernel', 'stdout', 'syslog', 'driver', 'audit'].flatMap((name) => [`_TRANSPORT=${name}`, '+']),
    '_TRANSPORT=journal',
    '_COMM=systemd',
    '_COMM=Web Content',
    '_COMM=openvpn',
  ]);
});

test('entries carry microseconds, the program and its process', () => {
  assert.deepEqual(
    parseHostJournalLine(line({ SYSLOG_IDENTIFIER: 'openvpn', _COMM: 'x', _PID: '812', PRIORITY: '6' })),
    {
      type: 'log',
      timestamp: '2025-12-25T12:00:00.123456Z',
      message: 'openvpn[812]: started',
    },
  );
  const message = (fields: Record<string, unknown>) => {
    const event = parseHostJournalLine(line(fields));
    return event?.type === 'log' ? event.message : undefined;
  };
  assert.equal(message({ SYSLOG_IDENTIFIER: 'kernel' }), 'kernel: started');
  assert.equal(message({}), 'started');
  assert.equal(message({ MESSAGE: [...Buffer.from('ok \u001b[31mrot\u001b[0m ü')] }), 'ok \u001b[31mrot\u001b[0m ü');
});

test('the priority becomes the severity', () => {
  const severity = (PRIORITY?: string) => {
    const event = parseHostJournalLine(line({ PRIORITY }));
    return event?.type === 'log' ? event.severity : 'no log';
  };
  assert.deepEqual(['0', '3', '4', '5', '6', '7', undefined].map(severity), [
    'error',
    'error',
    'warning',
    undefined,
    undefined,
    'debug',
    undefined,
  ]);
});

test('notes and broken lines are skipped, a failure is reported', () => {
  for (const skipped of ['', '-- No entries --', '{"MESSAGE":', line({ MESSAGE: null }), '{"MESSAGE":"no time"}'])
    assert.equal(parseHostJournalLine(skipped), undefined, skipped);
  assert.deepEqual(parseHostJournalLine('sh: journalctl: not found'), {
    type: 'error',
    message: 'sh: journalctl: not found',
  });
});
