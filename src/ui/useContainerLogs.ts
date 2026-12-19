import * as React from 'react';
import type { ContainerLogEvent } from '../lib/deviceContainers';
import type { DeviceLogEntry } from '../lib/deviceLogs';
import type { DeviceLogServiceSelection } from '../lib/deviceServicePresentation';
import { useRemoteDevice } from './useRemoteDevice';

const FLUSH_MS = 250;
const RECONNECT_MS = 5000;

/**
 * Follows the logs of the selected debug containers (log source 'container') from their engine and
 * hands their entries on in batches, tagged with each source's id. A stream that ends (container
 * stopped, connection lost) is opened again while its source stays selected.
 */
export const useContainerLogs = (
  deviceUuid: string | undefined,
  selected: DeviceLogServiceSelection[],
  onEntries: (entries: DeviceLogEntry[]) => void,
  onError: (message: string) => void,
) => {
  const remote = useRemoteDevice(deviceUuid);
  const sources = selected.filter((source) => source.logSource === 'container');
  const key = sources
    .map((source) => `${source.serviceId}:${source.serviceName}`)
    .sort()
    .join(',');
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
    const follow = async (source: { serviceId: number; name: string }): Promise<void> => {
      while (!controller.signal.aborted) {
        try {
          await remote.events<ContainerLogEvent>(
            '/remote/containers/logs',
            { name: source.name },
            (event) => {
              if (event.type === 'log')
                pending.push({ timestamp: event.timestamp, message: event.message, serviceId: source.serviceId });
              if (event.type === 'error') callbacks.current.onError(`${source.name}: ${event.message}`);
            },
            controller.signal,
          );
        } catch (error) {
          if (controller.signal.aborted) return;
          callbacks.current.onError(`${source.name}: ${(error as Error).message}`);
        }
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
      }
    };
    key.split(',').forEach((entry) => {
      const separator = entry.indexOf(':');
      void follow({ serviceId: Number(entry.slice(0, separator)), name: entry.slice(separator + 1) });
    });
    return () => {
      controller.abort();
      clearInterval(flush);
    };
  }, [deviceUuid, key, remote]);
};
