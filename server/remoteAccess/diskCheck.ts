import type { Client } from 'ssh2';
import { diskCheckScript, parseDiskCheckLine, type DiskCheckEvent, type DiskRole } from '../../src/lib/diskCheck';
import { runHostLines } from './hostScripts';

// Runs the fixed, read-only disk check script on the host OS and reports each line as an event.
// Resolves when the script ends; closing the SSH connection (abort) stops it.
export const runDiskCheck = (
  client: Pick<Client, 'exec'>,
  roles: readonly DiskRole[],
  check: boolean,
  onEvent: (event: DiskCheckEvent) => void,
): Promise<void> => {
  // the partition that the lines without one belong to
  let current: DiskRole | undefined;
  const parse = (line: string): DiskCheckEvent | undefined => {
    const event = parseDiskCheckLine(line, current);
    if (event?.type === 'partition') current = event.partition.role;
    if (event?.type === 'done') current = undefined;
    return event;
  };
  return runHostLines(client, diskCheckScript(roles, check), parse, onEvent);
};
