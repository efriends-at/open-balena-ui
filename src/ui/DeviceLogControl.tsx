import * as React from 'react';
import { useCreate, useDelete, useGetList, useNotify, useUpdate } from 'react-admin';
import { Box, Switch, Tooltip } from '@mui/material';
import { LOG_CONTROL_NAMES, logControlChange, logControlState } from '../lib/deviceLogControl';
import type { ResourceRecord } from '../types/resource';
import { t } from '../i18n';

// Device summary "Logs": a switch for the supervisor's log upload (config variable
// *_SUPERVISOR_LOG_CONTROL, like the public URL switch next to it). The supervisor picks the change
// up with its next target state; the log panel polls and shows new lines once they arrive.

const relationId = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return relationId(value[0]);
  if (value && typeof value === 'object') return relationId((value as ResourceRecord).id ?? (value as any).__id);
  return undefined;
};

const page = { pagination: { page: 1, perPage: 200 }, sort: { field: 'id', order: 'ASC' as const } };

export const DeviceLogControl: React.FC<{ device: ResourceRecord; label: React.ReactNode }> = ({ device, label }) => {
  const deviceId = relationId(device.id);
  const fleetId = relationId(device['belongs to-application']);
  const notify = useNotify();
  const [create, { isPending: creating }] = useCreate();
  const [update, { isPending: updating }] = useUpdate();
  const [remove, { isPending: removing }] = useDelete();

  const deviceVars = useGetList(
    'device config variable',
    { ...page, filter: { device: deviceId } },
    { enabled: deviceId != null },
  );
  const fleetVars = useGetList(
    'application config variable',
    { ...page, filter: { application: fleetId } },
    { enabled: fleetId != null },
  );

  if (deviceId == null) return null;

  const state = logControlState(deviceVars.data, fleetVars.data);
  const busy = creating || updating || removing || deviceVars.isPending || fleetVars.isPending;

  const toggle = (enable: boolean) => {
    const options = {
      onSuccess: () => {
        void deviceVars.refetch();
        notify(
          enable
            ? t('Log upload enabled; the device applies it with its next update check')
            : t('Log upload disabled; the device applies it with its next update check'),
          {
            type: 'success',
          },
        );
      },
      onError: (error: unknown) =>
        notify(
          t('Could not change the log upload: %{error}', { error: error instanceof Error ? error.message : error }),
          {
            type: 'error',
          },
        ),
    };
    const change = logControlChange(state, enable);
    const variable = state.deviceVariable as ResourceRecord | undefined;
    if (change.action === 'create') {
      create('device config variable', { data: { device: deviceId, name: change.name, value: change.value } }, options);
    } else if (change.action === 'update' && variable) {
      update(
        'device config variable',
        { id: variable.id, data: { value: change.value }, previousData: variable },
        options,
      );
    } else if (change.action === 'delete' && variable) {
      remove('device config variable', { id: variable.id, previousData: variable }, options);
    }
  };

  const name = (state.deviceVariable?.name as string | undefined) ?? LOG_CONTROL_NAMES[0];
  const hint =
    state.source === 'device'
      ? t('Set on this device (%{variable})', { variable: `${name}=${String(state.deviceVariable?.value)}` })
      : state.source === 'fleet'
        ? t('Inherited from the fleet (%{name}); switching sets a device variable', { name })
        : t('Default: the supervisor uploads logs');

  return (
    <Box>
      {label}
      <Tooltip title={hint}>
        <Switch
          size='small'
          checked={state.enabled}
          disabled={busy}
          onChange={(event) => toggle(event.target.checked)}
          inputProps={{ 'aria-label': t('Upload device logs') }}
        />
      </Tooltip>
    </Box>
  );
};

export default DeviceLogControl;
