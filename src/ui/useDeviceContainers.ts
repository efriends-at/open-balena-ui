import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNotify } from 'react-admin';
import type { ContainerAction, ControlTarget, DeviceContainer } from '../lib/deviceContainers';
import type { ResourceRecord } from '../types/resource';
import { useRemoteDevice } from './useRemoteDevice';
import { t } from '../i18n';

const containersKey = (uuid: string | undefined) => ['deviceContainers', uuid] as const;

/**
 * The containers on the device's engine (through the host OS), shared by the device's panels, the
 * terminal and the logs: one request per device, again every 30 s while the device is online.
 */
export const useDeviceContainers = (device: ResourceRecord | undefined) => {
  const uuid = device?.uuid as string | undefined;
  const online = device?.['is connected to vpn'] === true;
  const remote = useRemoteDevice(uuid);
  const query = useQuery({
    queryKey: containersKey(uuid),
    queryFn: () => remote.json<DeviceContainer[]>('/remote/containers', { action: 'list' }),
    enabled: !!uuid && online,
    refetchInterval: 30_000,
    staleTime: 10_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const containers = online ? (query.data ?? []) : [];
  return {
    containers,
    debugContainers: containers.filter((container) => container.kind === 'debug'),
    isPending: online && query.isPending,
    error: online ? query.error : null,
  };
};

/** Reads the device's containers again, e.g. after starting one. */
export const useRefreshDeviceContainers = (uuid: string | undefined) => {
  const queryClient = useQueryClient();
  return React.useCallback(() => queryClient.invalidateQueries({ queryKey: containersKey(uuid) }), [queryClient, uuid]);
};

/** Start, stop, restart or remove a debug container, or control the supervisor's service. */
export const useContainerControl = (device: ResourceRecord) => {
  const uuid = device.uuid as string;
  const remote = useRemoteDevice(uuid);
  const refresh = useRefreshDeviceContainers(uuid);
  const notify = useNotify();
  const [busy, setBusy] = React.useState(false);
  const control = React.useCallback(
    async (target: ControlTarget, action: ContainerAction, label: string) => {
      setBusy(true);
      try {
        await remote.json('/remote/containers', { action, target });
        notify(`${label}: ${action === 'remove' ? t('removed') : t('%{action} done', { action })}`, {
          type: 'success',
        });
      } catch (error) {
        notify(t('Could not %{action} %{label}: %{error}', { action, label, error: (error as Error).message }), {
          type: 'error',
        });
      } finally {
        setBusy(false);
        void refresh();
      }
    },
    [remote, notify, refresh],
  );
  return { control, busy };
};
