import type { Client, ClientChannel } from 'ssh2';
import { networkScript, NetworkSampleParser, type NetworkSample } from '../../src/lib/deviceNetwork';

// Runs the fixed network sampling script on the host OS and reports each sample.
// Resolves when the script ends; closing the SSH connection (abort) stops it.
export const runNetworkSampler = (
  client: Pick<Client, 'exec'>,
  onSample: (sample: NetworkSample) => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    client.exec(networkScript(), (error: Error | undefined, channel: ClientChannel) => {
      if (error) {
        reject(error);
        return;
      }
      const parser = new NetworkSampleParser();
      let pending = '';
      let settled = false;
      channel.on('data', (chunk: Buffer) => {
        pending += chunk.toString('utf8');
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) {
          const sample = parser.push(line);
          if (sample) onSample(sample);
        }
      });
      channel.stderr.resume();
      channel.on('close', () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      channel.on('error', (failure: Error) => {
        if (settled) return;
        settled = true;
        reject(failure);
      });
    });
  });
