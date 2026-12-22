import CopyChip from '../../ui/CopyChip';
import { ReferenceField, TextField, Title, Loading, useRecordContext } from 'react-admin';
import { styled, Alert, Box, Tooltip } from '@mui/material';
import { NOT_REPORTED } from '../../lib/deviceVersionDisplay';
import DeviceRelease from '../../ui/DeviceRelease';
import DeviceVersion from '../../ui/DeviceVersion';
import React from 'react';
import versions from '../../versions';
import environment from '../../lib/reactAppEnv';
import { getDeviceOverallState } from '../../lib/deviceStatus';
import type { ResourceRecord } from '../../types/resource';
import {
  DeviceFieldEditor,
  loadFleetChoices,
  loadOperatingSystemChoices,
  loadSupervisorChoices,
  loadOlderSupervisorChoices,
  loadTargetReleaseChoices,
  saveSupervisorTarget,
} from '../../ui/DeviceFieldEditor';
import { queuedOsUpdateMode } from '../../lib/deviceServicePresentation';
import ConnectionLastConnected, { formatElapsedDuration } from '../../ui/ConnectionLastConnected';
import dateFormat from 'dateformat';
import { DeviceRefreshContext } from '../../ui/DeviceRefreshContext';
import { DeviceOsUpdateProgress } from '../../ui/DeviceOsUpdateProgress';
import { DeviceUpdateProgress } from '../../ui/DeviceUpdateProgress';
import { getDeviceUpdateActivities } from '../../lib/deviceUpdateActivity';
import { getDeviceOsUpdateProgress } from '../../lib/deviceUpdateProgress';
import DevicePublicUrl from '../../ui/DevicePublicUrl';
import DeviceLogControl from '../../ui/DeviceLogControl';
import { SupervisorResetDialog } from '../../ui/SupervisorResetDialog';
import { HeartbeatStatusIcon, VpnStatusIcon } from '../../ui/DeviceConnectivityStatusIcon';
import { useReconcileDeviceServices } from '../../lib/device';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

export const formatOsVariant = (variant: unknown): string => {
  if (variant === 'prod') return 'Production';
  if (variant === 'dev') return 'Development';
  return typeof variant === 'string' ? variant : '';
};

const QueuedOsUpdateNotice: React.FC<{ supervisorVersion: unknown }> = ({ supervisorVersion }) => {
  const mode = queuedOsUpdateMode(supervisorVersion);

  return (
    <Box>
      <Alert severity='info' sx={{ mb: 1, mt: 1 }}>
        Though we always advise updating to the latest OS version, it&apos;s crucial to test compatibility with your
        application before proceeding. Stay up-to-date, but remember to verify first!
      </Alert>
      {mode === 'supervisor' ? (
        <Alert severity='info' sx={{ mb: 1 }}>
          This queued update is pulled and retried by Supervisor 19+ when the device next polls target state; Cloudlink
          is not required.
        </Alert>
      ) : mode === 'cloudlink' ? (
        <Alert severity='warning' sx={{ mb: 1 }}>
          This Supervisor cannot pull a queued Host OS update. Delivery requires the API-side transitional Cloudlink
          push mechanism; use Supervisor 19+ for pull-based updates and automatic retries.
        </Alert>
      ) : null}
    </Box>
  );
};

const DeviceState: React.FC = () => {
  const record = useRecordContext<ResourceRecord>();
  const refresh = React.useContext(DeviceRefreshContext);
  const imageInstalls = refresh?.installs ?? [];

  if (!record) {
    return null;
  }

  const state = getDeviceOverallState(record, imageInstalls);
  return (
    <>
      <span>{state}</span>
      {state === 'Updating' ? (
        <DeviceUpdateProgress
          activities={getDeviceUpdateActivities({
            device: record,
            installs: imageInstalls,
            appReleaseId: refresh?.targetAppReleaseId,
          })}
        />
      ) : null}
    </>
  );
};

const SummaryWidget: React.FC = () => {
  const record = useRecordContext<ResourceRecord>();
  const reconcileDeviceServices = useReconcileDeviceServices();
  const [downgradeTo, setDowngradeTo] = React.useState<string>();

  if (!record) {
    return <Loading />;
  }

  // balenaCloud's device details: one grid of fields, three per row, each a label over its value;
  // values wrap instead of being cut off.
  return (
    <>
      <Title title='Summary' />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))' },
          columnGap: 3,
          rowGap: 2.5,
          fontSize: '14px',
          overflowWrap: 'anywhere',
        }}
      >
        <Field
          label={
            <>
              Fleet
              <DeviceFieldEditor
                source='belongs to-application'
                title='Fleet'
                currentValue={record['belongs to-application'] as number | string | undefined}
                required
                iconOnly
                loadChoices={loadFleetChoices}
                updateData={(applicationId) => ({
                  'belongs to-application': applicationId,
                  [isPinnedOnRelease]: null,
                })}
                onUpdated={(applicationId) => reconcileDeviceServices(record.id, applicationId as number | string)}
              />
            </>
          }
        >
          <ReferenceField source='belongs to-application' reference='application'>
            <TextField source='app name' sx={{ fontSize: 'inherit' }} />
          </ReferenceField>
        </Field>

        <Field label='UUID'>
          <CopyChip title={record.uuid} label={record.uuid.substring(0, 7)} />
        </Field>

        <Field label='Device Type'>
          <ReferenceField source='is of-device type' reference='device type' link={false}>
            <TextField source='slug' sx={{ fontSize: 'inherit' }} />
          </ReferenceField>
        </Field>

        <Field label='Status'>
          <DeviceState />
        </Field>

        {/* the state as an icon in the label, since when below */}
        <Field label={<StatusLabel icon={<HeartbeatStatusIcon record={record} size='small' />}>Heartbeat</StatusLabel>}>
          <StateSince
            state={record['api heartbeat state'] === 'online' ? 'Online' : 'Offline'}
            timestamp={record['changed api heartbeat state on-date']}
          />
        </Field>

        <Field label={<StatusLabel icon={<VpnStatusIcon record={record} size='small' />}>VPN</StatusLabel>}>
          <ConnectionLastConnected
            connected={record['is connected to vpn'] === true}
            timestamp={record['last vpn event']}
          />
        </Field>

        <Field
          label={
            <>
              Host OS
              <DeviceFieldEditor
                source='should be operated by-release'
                title='Host OS version'
                currentValue={record['should be operated by-release'] as number | null | undefined}
                emptyLabel={`${record['os version'] || NOT_REPORTED} (current)`}
                emptyChoiceLast
                defaultToFirstChoice
                notice={<QueuedOsUpdateNotice supervisorVersion={record['supervisor version']} />}
                loadChoices={loadOperatingSystemChoices}
                iconOnly
              />
            </>
          }
        >
          <DeviceVersion device={record} kind='os' />
          {/* a running OS update is a bar under the status; here only its outcome */}
          {getDeviceOsUpdateProgress(record)?.status !== 'active' ? <DeviceOsUpdateProgress device={record} /> : null}
          <Box sx={{ flexBasis: '100%', color: 'text.secondary', fontSize: '13px' }}>
            Variant: {formatOsVariant(record['os variant'])}
          </Box>
        </Field>

        <Field
          label={
            <>
              Supervisor
              <DeviceFieldEditor
                source='should be managed by-release'
                title='Supervisor version'
                currentValue={record['should be managed by-release'] as number | null | undefined}
                emptyLabel={`${record['supervisor version'] || NOT_REPORTED} (current)`}
                emptyChoiceLast
                defaultToFirstChoice
                loadChoices={loadSupervisorChoices}
                saveChoice={saveSupervisorTarget}
                loadOlderChoices={loadOlderSupervisorChoices}
                olderLabel='Show older versions (downgrade)'
                onChooseOlder={(choice) => choice.targetVersion && setDowngradeTo(choice.targetVersion)}
                iconOnly
              />
            </>
          }
        >
          <DeviceVersion device={record} kind='supervisor' />
        </Field>

        <Field
          label={
            <>
              Release
              <DeviceFieldEditor
                source={isPinnedOnRelease}
                title='Target release'
                currentValue={record[isPinnedOnRelease] as number | null | undefined}
                emptyLabel='Track fleet target'
                loadChoices={loadTargetReleaseChoices}
                iconOnly
              />
            </>
          }
        >
          <DeviceRelease device={record} />
        </Field>

        <Field label='MAC Addresses'>
          <AddressChips value={record['mac address']} />
        </Field>

        <Field label='Local IP Addresses'>
          <AddressChips value={record['ip address']} />
        </Field>

        <Field label='Public IP Addresses'>
          {record['public address'] ? <AddressChips value={record['public address']} /> : 'Unavailable'}
        </Field>

        {/* the toggles last, in a row of their own */}
        <DevicePublicUrl device={record} label={<Label>Public Device URL</Label>} />

        <DeviceLogControl device={record} label={<Label>Logs</Label>} />

        <Field
          wide
          label={
            <>
              Notes
              <DeviceFieldEditor
                source='note'
                title='Notes'
                currentValue={record.note as string | undefined}
                multiline
                iconOnly
              />
            </>
          }
        >
          <Box sx={{ whiteSpace: 'pre-wrap', borderLeft: 2, borderColor: 'divider', pl: 2, py: 0.5 }}>
            {record.note || 'No notes'}
          </Box>
        </Field>
      </Box>
      {downgradeTo && (
        <SupervisorResetDialog
          device={record as React.ComponentProps<typeof SupervisorResetDialog>['device']}
          downgrade={{ version: downgradeTo }}
          onClose={() => setDowngradeTo(undefined)}
        />
      )}
    </>
  );
};

// one detail: its label (with an edit pencil where it can be changed) over its value
const Field: React.FC<React.PropsWithChildren<{ label: React.ReactNode; wide?: boolean }>> = ({
  label,
  wide,
  children,
}) => (
  <Box sx={{ minWidth: 0, ...(wide ? { gridColumn: '1 / -1' } : {}) }}>
    <Label>{label}</Label>
    <Box sx={{ minHeight: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>{children}</Box>
  </Box>
);

// a label with a state icon after its text
const StatusLabel: React.FC<React.PropsWithChildren<{ icon: React.ReactNode }>> = ({ icon, children }) => (
  <Box
    component='span'
    sx={{ 'display': 'inline-flex', 'alignItems': 'center', 'gap': 0.5, '& svg': { fontSize: 15 } }}
  >
    {children}
    {icon}
  </Box>
);

// "Online (for 3 hours)": a state and since when it holds
const StateSince: React.FC<{ state: string; timestamp: unknown }> = ({ state, timestamp }) => {
  const changedAt = new Date(String(timestamp ?? ''));
  if (Number.isNaN(changedAt.getTime())) return <>{state}</>;
  return (
    <Tooltip placement='top' arrow title={`${state} since ${dateFormat(changedAt)}`}>
      <Box component='span' sx={{ display: 'inline-flex', flexWrap: 'wrap', columnGap: '0.35em' }}>
        <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
          {state}
        </Box>
        <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
          (for {formatElapsedDuration(changedAt)})
        </Box>
      </Box>
    </Tooltip>
  );
};

// space separated addresses (MAC, IP), each a chip to copy
const AddressChips: React.FC<{ value: unknown }> = ({ value }) =>
  typeof value === 'string' && value ? (
    <>
      {value.split(' ').map((address) => (
        <CopyChip key={address} placement='left' title={address} label={address} />
      ))}
    </>
  ) : null;

const Label = styled('span')(({ theme }) => ({
  'color': theme.palette.text.secondary,
  'fontSize': '11px',
  'fontWeight': 600,
  'letterSpacing': '0.02em',
  'display': 'flex',
  'alignItems': 'center',
  'height': '24px',
  'textTransform': 'uppercase',
  // the edit pencil fits the label's line: labels with and without one are equally high
  '& .MuiIconButton-root, & .MuiButton-root': { height: 24, minHeight: 0, width: 24, minWidth: 0, padding: 2 },
  '& svg': { fontSize: 16 },
  'marginBottom': '2px',
}));

export default SummaryWidget;
