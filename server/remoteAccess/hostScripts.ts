import type { Client, ClientChannel } from 'ssh2';

// Runs a fixed host OS script and reports each output line, parsed into an event (hostSteps).
export const runHostLines = <E>(
  client: Pick<Client, 'exec'>,
  script: string,
  parse: (line: string) => E | undefined,
  onEvent: (event: E) => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    client.exec(script, (error: Error | undefined, channel: ClientChannel) => {
      if (error) {
        reject(error);
        return;
      }
      let pending = '';
      const emitLine = (line: string): void => {
        const event = parse(line.replace(/\r$/, ''));
        if (event) onEvent(event);
      };
      const onData = (chunk: Buffer): void => {
        pending += chunk.toString('utf8');
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        lines.forEach(emitLine);
      };
      let settled = false;
      channel.on('data', onData);
      channel.stderr.on('data', onData);
      channel.on('close', () => {
        if (settled) return;
        settled = true;
        if (pending) emitLine(pending);
        resolve();
      });
      channel.on('error', (failure: Error) => {
        if (settled) return;
        settled = true;
        reject(failure);
      });
    });
  });

export interface ScriptResult {
  output: string;
  exitCode?: number;
  // the connection went away before the script reported its exit (e.g. the deleted WLAN carried it)
  disconnected: boolean;
}

// Runs a fixed host OS script, with `input` as its stdin, and collects its output and exit code.
export const runHostScript = (
  client: Pick<Client, 'exec'>,
  script: string,
  timeoutMs = 20_000,
  input?: string,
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
      if (input !== undefined) channel.end(input);
    });
  });
