import type { Client, ClientChannel } from 'ssh2';
import { diskCheckScript, parseDiskCheckLine, type DiskCheckEvent, type DiskRole } from '../../src/lib/diskCheck';

// Runs the fixed, read-only disk check script on the host OS and reports each line as an event.
// Resolves when the script ends; closing the SSH connection (abort) stops it.
export const runDiskCheck = (
  client: Pick<Client, 'exec'>,
  roles: readonly DiskRole[],
  check: boolean,
  onEvent: (event: DiskCheckEvent) => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    client.exec(diskCheckScript(roles, check), (error: Error | undefined, channel: ClientChannel) => {
      if (error) {
        reject(error);
        return;
      }
      let current: DiskRole | undefined;
      let pending = '';
      const emitLine = (line: string): void => {
        const event = parseDiskCheckLine(line.replace(/\r$/, ''), current);
        if (!event) return;
        if (event.type === 'partition') current = event.partition.role;
        if (event.type === 'done') current = undefined;
        onEvent(event);
      };
      const onData = (chunk: Buffer): void => {
        pending += chunk.toString('utf8');
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        lines.forEach(emitLine);
      };
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        if (pending) emitLine(pending);
        pending = '';
        resolve();
      };
      channel.on('data', onData);
      channel.stderr.on('data', onData);
      channel.on('close', finish);
      channel.on('error', (failure: Error) => {
        if (settled) return;
        settled = true;
        reject(failure);
      });
    });
  });
