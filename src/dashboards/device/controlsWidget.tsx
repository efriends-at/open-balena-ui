import { remoteJson } from '../../lib/remoteRequest';
import React from 'react';
import LightModeIcon from '@mui/icons-material/LightMode';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ReplayIcon from '@mui/icons-material/Replay';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import StorageIcon from '@mui/icons-material/Storage';
import WifiOffIcon from '@mui/icons-material/WifiOff';
import RestoreIcon from '@mui/icons-material/Restore';
import { Box, Button, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip, Typography } from '@mui/material';
import { useAuthProvider, useNotify, useRecordContext } from 'react-admin';
import environment from '../../lib/reactAppEnv';
import utf8decode from '../../lib/utf8decode';
import { ConfirmationDialog, type ConfirmationDialogProps } from '../../ui/ConfirmationDialog';
import type { RaRecord } from 'react-admin';
import { DeviceFieldEditor } from '../../ui/DeviceFieldEditor';
import { DiskCheckDialog } from '../../ui/DiskCheckDialog';
import { WifiDeleteDialog } from '../../ui/WifiDeleteDialog';
import { SupervisorResetDialog } from '../../ui/SupervisorResetDialog';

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

// The device's supervisor actions, in one "Actions" dropdown at the right of the name row. Disabled
// while the device is not connected (the supervisor is reached through the VPN).
const DeviceActionsMenu: React.FC<{
  record: DeviceRecord;
  invokeSupervisor: (record: DeviceRecord, path: string, label?: string) => unknown;
  confirm: (request: any) => void;
  checkDisks: () => void;
  deleteWifi: () => void;
  resetSupervisor: () => void;
}> = ({ record, invokeSupervisor, confirm, checkDisks, deleteWifi, resetSupervisor }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const offline = record['is connected to vpn'] !== true;
  const applicationId = record['belongs to-application'];
  const run = (action: () => void) => () => {
    setAnchor(null);
    action();
  };
  const items: { label: string; icon: React.ReactNode; danger?: boolean; onClick: () => void }[] = [
    { label: 'Blink', icon: <LightModeIcon fontSize='small' />, onClick: () => invokeSupervisor(record, 'blink') },
    { label: 'Check disks', icon: <StorageIcon fontSize='small' />, onClick: checkDisks },
    ...(applicationId
      ? [
          {
            label: 'Restart services',
            icon: <ReplayIcon fontSize='small' />,
            onClick: () =>
              confirm({
                title: 'Restart Services',
                content:
                  'Restart all services of this device? The containers are restarted; their data volumes are kept.',
                onConfirm: () => invokeSupervisor(record, `applications/${applicationId}/restart`, 'restart services'),
              }),
          },
        ]
      : []),
    {
      label: 'Reboot',
      icon: <RestartAltIcon fontSize='small' />,
      onClick: () =>
        confirm({
          title: 'Reboot Device',
          content: 'Are you sure you want to reboot this device?',
          onConfirm: () => invokeSupervisor(record, 'reboot'),
        }),
    },
    {
      label: 'Shutdown',
      icon: <PowerSettingsNewIcon fontSize='small' />,
      onClick: () =>
        confirm({
          title: 'Shutdown Device',
          content: 'Are you sure you want to shut down this device?',
          onConfirm: () => invokeSupervisor(record, 'shutdown'),
        }),
    },
    ...(applicationId
      ? [
          {
            label: 'Purge data',
            icon: <DeleteSweepIcon fontSize='small' color='error' />,
            danger: true,
            onClick: () =>
              confirm({
                title: 'Purge Data',
                content:
                  "Delete all data volumes of this device's services? The services are stopped, their volumes are removed and recreated empty, then the services start again. This cannot be undone.",
                confirmButtonText: 'Purge data',
                onConfirm: () => invokeSupervisor(record, `applications/${applicationId}/purge`, 'purge data'),
              }),
          },
        ]
      : []),
    {
      label: 'Reset supervisor',
      icon: <RestoreIcon fontSize='small' color='error' />,
      danger: true,
      onClick: resetSupervisor,
    },
    {
      label: 'Delete WLAN',
      icon: <WifiOffIcon fontSize='small' color='error' />,
      danger: true,
      onClick: deleteWifi,
    },
  ];
  return (
    <>
      <Tooltip title={offline ? 'The device is not connected' : ''}>
        <span>
          <Button
            variant='contained'
            size='small'
            disabled={offline}
            endIcon={<ArrowDropDownIcon />}
            onClick={(event) => setAnchor(event.currentTarget)}
            sx={{ mt: 0.5, flex: 'none' }}
          >
            Actions
          </Button>
        </span>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        disableScrollLock
      >
        {items.map((item) => (
          <MenuItem
            key={item.label}
            onClick={run(item.onClick)}
            sx={{ minHeight: 32, ...(item.danger ? { color: 'error.main' } : {}) }}
          >
            <ListItemIcon>{item.icon}</ListItemIcon>
            <ListItemText>{item.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

const ControlsWidget: React.FC = () => {
  const authProvider = useAuthProvider();
  const notify = useNotify();
  const record = useRecordContext<DeviceRecord>();

  const [confirmationDialog, setConfirmationDialog] = React.useState<ConfirmationDialogProps | null>(null);
  const [diskCheckOpen, setDiskCheckOpen] = React.useState(false);
  const [wifiDeleteOpen, setWifiDeleteOpen] = React.useState(false);
  const [supervisorResetOpen, setSupervisorResetOpen] = React.useState(false);

  // command: a Supervisor API path below /v1 (blink, reboot, shutdown) or /v2 (applications/<id>/...)
  const invokeSupervisor = React.useCallback(
    async (device: DeviceRecord, command: string, label: string = command) => {
      const session = authProvider?.getSession?.();
      if (!session?.jwt) {
        notify('Error: Unable to execute command without a valid session', { type: 'error' });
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
        notify(`Executed ${label} on device ${device['device name']} through the host OS`, { type: 'success' });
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
          notify(`Successfully executed command ${label} on device ${device['device name']}`, {
            type: 'success',
          });
        }
      } catch (error) {
        if (await viaHostOs().catch(() => false)) return;
        notify(`Error: Could not execute command ${label} on device ${device['device name']}`, { type: 'error' });
      }
    },
    [authProvider, notify],
  );

  if (!record) return null;

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: 2.5 }}>
        <Typography variant='h4' component='h2' sx={{ flex: 1, minWidth: 0 }}>
          {record['device name']}
          <DeviceFieldEditor
            source='device name'
            title='Device name'
            currentValue={record['device name']}
            required
            iconOnly
          />
        </Typography>
        <DeviceActionsMenu
          record={record as DeviceRecord}
          invokeSupervisor={invokeSupervisor}
          confirm={setConfirmationDialog}
          checkDisks={() => setDiskCheckOpen(true)}
          deleteWifi={() => setWifiDeleteOpen(true)}
          resetSupervisor={() => setSupervisorResetOpen(true)}
        />
      </Box>

      {!!confirmationDialog && (
        <ConfirmationDialog {...confirmationDialog} onClose={() => setConfirmationDialog(null)} />
      )}
      {diskCheckOpen && <DiskCheckDialog device={record as DeviceRecord} onClose={() => setDiskCheckOpen(false)} />}
      {wifiDeleteOpen && <WifiDeleteDialog device={record as DeviceRecord} onClose={() => setWifiDeleteOpen(false)} />}
      {supervisorResetOpen && (
        <SupervisorResetDialog device={record as DeviceRecord} onClose={() => setSupervisorResetOpen(false)} />
      )}
    </>
  );
};

export default ControlsWidget;
