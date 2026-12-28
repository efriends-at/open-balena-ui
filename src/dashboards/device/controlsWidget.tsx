import { remoteJson } from '../../lib/remoteRequest';
import React from 'react';
import DevicesIcon from '@mui/icons-material/Devices';
import LightModeIcon from '@mui/icons-material/LightMode';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ReplayIcon from '@mui/icons-material/Replay';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import StorageIcon from '@mui/icons-material/Storage';
import MoveUpIcon from '@mui/icons-material/MoveUp';
import WifiOffIcon from '@mui/icons-material/WifiOff';
import RestoreIcon from '@mui/icons-material/Restore';
import { Box, Tooltip } from '@mui/material';
import { useAuthProvider, useNotify, useRecordContext } from 'react-admin';
import environment from '../../lib/reactAppEnv';
import utf8decode from '../../lib/utf8decode';
import { ConfirmationDialog, type ConfirmationDialogProps } from '../../ui/ConfirmationDialog';
import type { RaRecord } from 'react-admin';
import { ActionMenu, ActionMenuItem } from '../../ui/ActionMenu';
import { DeviceFieldEditor } from '../../ui/DeviceFieldEditor';
import { Panel } from '../../ui/Panel';
import { DiskCheckDialog } from '../../ui/DiskCheckDialog';
import { WifiDeleteDialog } from '../../ui/WifiDeleteDialog';
import { SupervisorResetDialog } from '../../ui/SupervisorResetDialog';
import { Migration64Dialog } from '../../ui/Migration64Dialog';
import { useDeviceTypeSlugs } from '../../ui/useDeviceTypeSlugs';
import { canCheckHardware, runs32Bit } from '../../lib/migration64';
import { getDeviceOsUpdateProgress } from '../../lib/deviceUpdateProgress';
import { abortsOsUpdate } from '../../ui/OsUpdateWarning';
import { t } from '../../i18n';

type DeviceRecord = RaRecord & {
  'uuid': string;
  'belongs to-application'?: number | string;
  'device name': string;
  'api heartbeat state'?: string;
  'is connected to vpn'?: boolean;
  'last connectivity event'?: string;
  'changed api heartbeat state on-date'?: string;
  'note'?: string;
  'os version'?: string | null;
};

// The device's supervisor actions, in one "Actions" dropdown at the right of the panel's header. Disabled
// while the device is not connected (the supervisor is reached through the VPN).
const DeviceActionsMenu: React.FC<{
  record: DeviceRecord;
  invokeSupervisor: (record: DeviceRecord, path: string, label?: string) => unknown;
  confirm: (request: any) => void;
  checkDisks: () => void;
  deleteWifi: () => void;
  resetSupervisor: () => void;
  migrate: () => void;
}> = ({ record, invokeSupervisor, confirm, checkDisks, deleteWifi, resetSupervisor, migrate }) => {
  const deviceType = useDeviceTypeSlugs([record])(record);
  const offline = record['is connected to vpn'] !== true;
  const applicationId = record['belongs to-application'];
  const duringOsUpdate = (question: string) =>
    getDeviceOsUpdateProgress(record)?.status === 'active' ? `${abortsOsUpdate()} ${question}` : question;
  const items: { label: string; icon: React.ReactElement; danger?: boolean; onClick: () => void }[] = [
    { label: t('Blink'), icon: <LightModeIcon />, onClick: () => invokeSupervisor(record, 'blink') },
    { label: t('Check disks'), icon: <StorageIcon />, onClick: checkDisks },
    ...(applicationId
      ? [
          {
            label: t('Restart services'),
            icon: <ReplayIcon />,
            onClick: () =>
              confirm({
                title: t('Restart Services'),
                content: t(
                  'Restart all services of this device? The containers are restarted; their data volumes are kept.',
                ),
                onConfirm: () =>
                  invokeSupervisor(record, `applications/${applicationId}/restart`, t('restart services')),
              }),
          },
        ]
      : []),
    {
      label: t('Reboot'),
      icon: <RestartAltIcon />,
      onClick: () =>
        confirm({
          title: t('Reboot Device'),
          content: duringOsUpdate(t('Are you sure you want to reboot this device?')),
          onConfirm: () => invokeSupervisor(record, 'reboot'),
        }),
    },
    {
      label: t('Shutdown'),
      icon: <PowerSettingsNewIcon />,
      onClick: () =>
        confirm({
          title: t('Shutdown Device'),
          content: duringOsUpdate(t('Are you sure you want to shut down this device?')),
          onConfirm: () => invokeSupervisor(record, 'shutdown'),
        }),
    },
    ...(canCheckHardware(deviceType)
      ? [
          {
            label: runs32Bit(deviceType) ? t('Migrate to 64-bit') : t('Check device type'),
            icon: <MoveUpIcon />,
            onClick: migrate,
          },
        ]
      : []),
    ...(applicationId
      ? [
          {
            label: t('Purge data'),
            icon: <DeleteSweepIcon />,
            danger: true,
            onClick: () =>
              confirm({
                title: t('Purge Data'),
                content: t(
                  "Delete all data volumes of this device's services? The services are stopped, their volumes are removed and recreated empty, then the services start again. This cannot be undone.",
                ),
                confirmButtonText: t('Purge data'),
                onConfirm: () => invokeSupervisor(record, `applications/${applicationId}/purge`, t('purge data')),
              }),
          },
        ]
      : []),
    {
      label: t('Reset supervisor'),
      icon: <RestoreIcon />,
      danger: true,
      onClick: resetSupervisor,
    },
    {
      label: t('Delete WLAN'),
      icon: <WifiOffIcon />,
      danger: true,
      onClick: deleteWifi,
    },
  ];
  return (
    <Tooltip title={offline ? t('The device is not connected') : ''}>
      <Box component='span'>
        <ActionMenu disabled={offline}>
          {items.map((item) => (
            <ActionMenuItem key={item.label} {...item} />
          ))}
        </ActionMenu>
      </Box>
    </Tooltip>
  );
};

/** The device's main panel: its name (editable) and actions in the header, `children` below. */
const ControlsWidget: React.FC<React.PropsWithChildren> = ({ children }) => {
  const authProvider = useAuthProvider();
  const notify = useNotify();
  const record = useRecordContext<DeviceRecord>();

  const [confirmationDialog, setConfirmationDialog] = React.useState<ConfirmationDialogProps | null>(null);
  const [diskCheckOpen, setDiskCheckOpen] = React.useState(false);
  const [wifiDeleteOpen, setWifiDeleteOpen] = React.useState(false);
  const [supervisorResetOpen, setSupervisorResetOpen] = React.useState(false);
  const [migrationOpen, setMigrationOpen] = React.useState(false);

  // command: a Supervisor API path below /v1 (blink, reboot, shutdown) or /v2 (applications/<id>/...)
  const invokeSupervisor = React.useCallback(
    async (device: DeviceRecord, command: string, label: string = command) => {
      const session = authProvider?.getSession?.();
      if (!session?.jwt) {
        notify(t('Error: Unable to execute command without a valid session'), { type: 'error' });
        return;
      }

      // Reboot/Shutdown also work through the host OS (like the dashboard's host console), for devices whose
      // Supervisor API the api cannot reach, e.g. because they never reported its port after a migration
      const viaHostOs = async (): Promise<boolean> => {
        if (command !== 'reboot' && command !== 'shutdown') return false;
        try {
          await remoteJson(session.jwt, '/remote/host-command', { deviceUuid: device.uuid, command });
        } catch {
          return false;
        }
        notify(
          t('Executed %{label} on device %{device} through the host OS', { label, device: device['device name'] }),
          { type: 'success' },
        );
        return true;
      };

      try {
        const path = command.startsWith('applications/') ? `v2/${command}` : `v1/${command}`;
        const response = await fetch(`${environment.REACT_APP_OPEN_BALENA_API_URL}/supervisor/${path}`, {
          method: 'POST',
          body: JSON.stringify({ uuid: device.uuid }),
          headers: new Headers({
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.jwt}`,
          }),
          insecureHTTPParser: true,
        });

        if (response.status < 200 || response.status >= 300) {
          throw new Error(response.statusText);
        }

        const body = response.body;
        if (!body) {
          return;
        }

        const streamData = await body.getReader().read();
        if (!streamData.value) {
          return;
        }

        const result = utf8decode(streamData.value);
        if (result === 'OK') {
          notify(
            t('Successfully executed command %{label} on device %{device}', { label, device: device['device name'] }),
            {
              type: 'success',
            },
          );
        }
      } catch (error) {
        if (await viaHostOs().catch(() => false)) return;
        notify(
          t('Error: Could not execute command %{label} on device %{device}', { label, device: device['device name'] }),
          { type: 'error' },
        );
      }
    },
    [authProvider, notify],
  );

  if (!record) return null;

  return (
    <>
      <Panel
        icon={<DevicesIcon />}
        title={record['device name'] || record.uuid}
        status={
          <DeviceFieldEditor
            source='device name'
            title={t('Device name')}
            currentValue={record['device name']}
            required
            iconOnly
          />
        }
        actions={
          <DeviceActionsMenu
            record={record as DeviceRecord}
            invokeSupervisor={invokeSupervisor}
            confirm={setConfirmationDialog}
            checkDisks={() => setDiskCheckOpen(true)}
            deleteWifi={() => setWifiDeleteOpen(true)}
            resetSupervisor={() => setSupervisorResetOpen(true)}
            migrate={() => setMigrationOpen(true)}
          />
        }
      >
        {children}
      </Panel>

      {!!confirmationDialog && (
        <ConfirmationDialog {...confirmationDialog} onClose={() => setConfirmationDialog(null)} />
      )}
      {diskCheckOpen && <DiskCheckDialog device={record as DeviceRecord} onClose={() => setDiskCheckOpen(false)} />}
      {wifiDeleteOpen && <WifiDeleteDialog device={record as DeviceRecord} onClose={() => setWifiDeleteOpen(false)} />}
      {supervisorResetOpen && (
        <SupervisorResetDialog device={record as DeviceRecord} onClose={() => setSupervisorResetOpen(false)} />
      )}
      {migrationOpen && <Migration64Dialog device={record as DeviceRecord} onClose={() => setMigrationOpen(false)} />}
    </>
  );
};

export default ControlsWidget;
