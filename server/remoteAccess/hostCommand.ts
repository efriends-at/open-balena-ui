import type { Client, ClientChannel } from 'ssh2';

// Fallback for the dashboard's Reboot/Shutdown when the Supervisor API cannot be reached through the API
// (e.g. the device never reported its Supervisor API port/secret). Only these fixed commands can run.
export const HOST_COMMANDS = {
  reboot: 'systemctl reboot',
  shutdown: 'systemctl poweroff',
} as const;

export type HostCommand = keyof typeof HOST_COMMANDS;

export const isHostCommand = (value: unknown): value is HostCommand =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOST_COMMANDS, value);

// Resolves once the command exited with 0, or the connection closed / went quiet (the device is going down).
export const runHostCommand = (
  client: Pick<Client, 'exec'>,
  command: HostCommand,
  quietTimeoutMs = 5000,
): Promise<void> =>
  new Promise((resolve, reject) => {
    client.exec(HOST_COMMANDS[command], (error: Error | undefined, channel: ClientChannel) => {
      if (error) {
        reject(error);
        return;
      }
      let settled = false;
      const settle = (failure?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (failure) reject(failure);
        else resolve();
      };
      const timer = setTimeout(() => settle(), quietTimeoutMs);
      channel.on('exit', (code: number | null) => {
        settle(code === 0 || code == null ? undefined : new Error(`${HOST_COMMANDS[command]} exited with ${code}.`));
      });
      channel.on('close', () => settle());
      channel.on('error', () => settle());
      channel.resume();
      channel.stderr.resume();
    });
  });
