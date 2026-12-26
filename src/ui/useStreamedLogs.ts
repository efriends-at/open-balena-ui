import * as React from 'react';
import type { DeviceLogEntry, StreamedLogEvent } from '../lib/deviceLogs';
import { isStreamedLogSource, type DeviceLogServiceSelection } from '../lib/deviceServicePresentation';
import { useRemoteDevice } from './useRemoteDevice';

const FLUSH_MS = 250;
const RECONNECT_MS = 5000;

/**
 * Follows the selected sources whose logs are read on the device itself (debug containers, the host OS)
 * and hands their entries on in batches, tagged with each source's id. A stream that ends (container
 * stopped, connection lost) is opened again while its source stays selected; its first entries after a
 * failure take the error back ('').
 */
export const useStreamedLogs = (
  deviceUuid: string | undefined,
  selected: DeviceLogServiceSelection[],
  onEntries: (entries: DeviceLogEntry[]) => void,
  onError: (message: string) => void,
) => {
  const remote = useRemoteDevice(deviceUuid);
  // one string for all sources: the streams start anew only when it changes
  const key = selected
    .filter(isStreamedLogSource)
    .map(({ serviceId, serviceName, logSource }) => JSON.stringify([serviceId, serviceName, logSource]))
    .sort()
    .join('\n');
  const callbacks = React.useRef({ onEntries, onError });
  callbacks.current = { onEntries, onError };

  React.useEffect(() => {
    if (!deviceUuid || !key) return;
    const controller = new AbortController();
    let pending: DeviceLogEntry[] = [];
    const flush = setInterval(() => {
      if (!pending.length) return;
      callbacks.current.onEntries(pending);
      pending = [];
    }, FLUSH_MS);
    const follow = async (serviceId: number, name: string, logSource: string): Promise<void> => {
      let failed = false;
      const fail = (message: string) => {
        failed = true;
        callbacks.current.onError(`${name}: ${message}`);
      };
      while (!controller.signal.aborted) {
        try {
          await remote.events<StreamedLogEvent>(
            logSource === 'host' ? '/remote/host-logs' : '/remote/containers/logs',
            logSource === 'host' ? {} : { name },
            (event) => {
              if (event.type === 'error') fail(event.message);
              if (event.type !== 'log') return;
              const { timestamp, message, severity } = event;
              pending.push({ timestamp, message, serviceId, ...(severity && { severity }) });
              if (failed) callbacks.current.onError('');
              failed = false;
            },
            controller.signal,
          );
        } catch (error) {
          if (controller.signal.aborted) return;
          fail((error as Error).message);
        }
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
      }
    };
    key.split('\n').forEach((source) => void follow(...(JSON.parse(source) as [number, string, string])));
    return () => {
      controller.abort();
      clearInterval(flush);
    };
  }, [deviceUuid, key, remote]);
};
