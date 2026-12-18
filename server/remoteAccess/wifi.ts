import type { Client, ClientChannel } from 'ssh2';

export interface ScriptResult {
  output: string;
  exitCode?: number;
  // the connection went away before the script reported its exit (e.g. the deleted WLAN carried it)
  disconnected: boolean;
}

// Runs a fixed host OS script and collects its output and exit code.
export const runHostScript = (
  client: Pick<Client, 'exec'>,
  script: string,
  timeoutMs = 20_000,
): Promise<ScriptResult> =>
  new Promise((resolve, reject) => {
    client.exec(script, (error: Error | undefined, channel: ClientChannel) => {
      if (error) {
        reject(error);
        return;
      }
      let output = '';
      let exitCode: number | undefined;
      let settled = false;
      const finish = (disconnected: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ output, exitCode, disconnected: disconnected && exitCode === undefined });
      };
      const timer = setTimeout(() => finish(true), timeoutMs);
      channel.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
      channel.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
      channel.on('exit', (code: number | null) => {
        if (typeof code === 'number') exitCode = code;
      });
      channel.on('close', () => finish(exitCode === undefined));
      channel.on('error', () => finish(true));
    });
  });
