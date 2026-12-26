import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Client } from 'ssh2';
import type { DeviceMigrationStatus } from '../../src/types/migration64';
import { runHostCommand } from '../remoteAccess/hostCommand';
import { runHostScript, type ScriptResult } from '../remoteAccess/hostScripts';

/** The steps of the device script that change something; each runs detached on the device. */
export type DeviceCommand = 'prepare' | 'commit' | 'finish' | 'reset';

type HostClient = Pick<Client, 'exec'>;

const SCRIPT = readFileSync(path.join(__dirname, 'device.sh'), 'utf8');
const FOLDER = '/mnt/data/migrate64-logs';
const DEVICE_PATH = `${FOLDER}/migrate-to-64.sh`;
const UNIT = 'obui-migrate64';
const STATUS_MARK = '@@obui ';
// a slow SD card, and the test of the download server (20 s)
const TIMEOUT_MS = 60_000;

const checked = async (what: string, result: Promise<ScriptResult>): Promise<string> => {
  const { output, exitCode, disconnected } = await result;
  if (exitCode === 0) return output;
  throw new Error(
    output.trim().split('\n').pop() ||
      (disconnected ? `The connection was lost: ${what}.` : `Exit code ${exitCode}: ${what}.`),
  );
};

export const parseStatus = (output: string): DeviceMigrationStatus => {
  const line = output.split('\n').find((candidate) => candidate.startsWith(STATUS_MARK));
  if (!line) throw new Error(output.trim().split('\n').pop() || 'The device did not report its status.');
  return JSON.parse(line.slice(STATUS_MARK.length)) as DeviceMigrationStatus;
};

/** Read only: the script goes in through stdin and leaves nothing on the device. */
export const readStatus = async (client: HostClient): Promise<DeviceMigrationStatus> =>
  parseStatus(await checked('status', runHostScript(client, 'bash -s status', TIMEOUT_MS, SCRIPT)));

/** Starts a step as a systemd unit, which goes on without this connection. A second one at a time is refused. */
export const startCommand = async (client: HostClient, command: DeviceCommand): Promise<void> => {
  await checked(
    command,
    runHostScript(
      client,
      [
        'set -e',
        `if systemctl is-active -q ${UNIT}; then echo "A step is already running on the device." >&2; exit 1; fi`,
        `mkdir -p ${FOLDER}`,
        `cat > ${DEVICE_PATH}.new`,
        `chmod 700 ${DEVICE_PATH}.new`,
        `mv ${DEVICE_PATH}.new ${DEVICE_PATH}`,
        // the result of an earlier run must not be read as the one of this
        `rm -f ${FOLDER}/last-run`,
        `systemctl reset-failed ${UNIT} 2>/dev/null || true`,
        `systemd-run --unit=${UNIT} --collect ${DEVICE_PATH} ${command}`,
      ].join('\n'),
      TIMEOUT_MS,
      SCRIPT,
    ),
  );
};

export const reboot = (client: HostClient): Promise<void> => runHostCommand(client, 'reboot');

/** Fetches the Supervisor for the new architecture now, not at the next daily run of the host's updater. */
export const updateSupervisor = async (client: HostClient): Promise<void> => {
  await checked(
    'Supervisor update',
    runHostScript(client, 'systemctl start --no-block update-balena-supervisor', TIMEOUT_MS),
  );
};
