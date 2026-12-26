// The host OS journal (kernel, systemd, NetworkManager, VPN, updates, ...), read through SSH: devices
// send only their containers' logs to the API.

import type { StreamedLogEvent } from './deviceLogs';

/**
 * Follows the journal as JSON lines, from its last `tail` entries on, without what the containers wrote:
 * the engine puts that into the journal as well, easily 99 % of it, and it has log sources of its own.
 * A journal query cannot exclude anything, so this one names the rest: every entry that did not come
 * through the journal's own interface, and of those that did the ones of all programs but the engine.
 */
export const hostJournalScript = (tail = 500): string =>
  [
    "IFS='\n'; set -f",
    "set -- $(journalctl --field=_COMM | grep -vxE 'balenad|dockerd|balena-engine.*' | sed 's/^/_COMM=/')",
    `exec journalctl --follow --no-pager --lines=${tail} --output=json ` +
      '--output-fields=MESSAGE,PRIORITY,SYSLOG_IDENTIFIER,_COMM,_PID ' +
      ['kernel', 'stdout', 'syslog', 'driver', 'audit'].map((name) => `_TRANSPORT=${name} + `).join('') +
      '_TRANSPORT=journal _COMM=systemd "$@" 2>&1',
  ].join('\n');

// systemd writes a message that is not plain text as a list of bytes
const messageText = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? new TextDecoder().decode(Uint8Array.from(value as number[])) : undefined;
};

/** Syslog priorities: 0 emergency … 3 error, 4 warning, 5 notice, 6 info, 7 debug. */
const severityOf = (priority: number): 'error' | 'warning' | 'debug' | undefined => {
  if (priority <= 3) return 'error';
  if (priority === 4) return 'warning';
  return priority === 7 ? 'debug' : undefined;
};

export const parseHostJournalLine = (line: string): StreamedLogEvent | undefined => {
  if (!line.startsWith('{')) {
    // "-- No entries --" and the like are notes; anything else is why there is no journal
    return !line.trim() || line.startsWith('-- ') ? undefined : { type: 'error', message: line };
  }
  let entry: Record<string, unknown>;
  try {
    entry = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const text = messageText(entry.MESSAGE);
  const microseconds = Number(entry.__REALTIME_TIMESTAMP);
  if (text === undefined || !Number.isSafeInteger(microseconds) || microseconds <= 0) return undefined;
  const time = new Date(Math.floor(microseconds / 1000)).toISOString();
  const name = entry.SYSLOG_IDENTIFIER ?? entry._COMM;
  const pid = entry._PID ? `[${String(entry._PID)}]` : '';
  const severity = entry.PRIORITY == null ? undefined : severityOf(Number(entry.PRIORITY));
  return {
    type: 'log',
    // the journal's microseconds keep entries of the same millisecond in order
    timestamp: time.replace('Z', `${String(microseconds % 1000).padStart(3, '0')}Z`),
    message: name ? `${String(name)}${pid}: ${text}` : text,
    ...(severity && { severity }),
  };
};
