import CopyChip from '../../ui/CopyChip';
import {
  FunctionField,
  Link,
  ReferenceField,
  TextField,
  Title,
  Loading,
  useGetOne,
  useRecordContext,
  RecordContextProvider,
} from 'react-admin';
import { styled, Alert, Box, Chip, Tooltip } from '@mui/material';
import { NOT_REPORTED, notReportedHint } from '../../lib/deviceVersionDisplay';
import SemVerChip from '../../ui/SemVerChip';
import React from 'react';
import { resolveDeviceTargetRelease } from '../../lib/targetRelease';
import TargetReleaseIcon from '../../ui/TargetReleaseIcon';
import versions from '../../versions';
import environment from '../../lib/reactAppEnv';
import TargetReleaseTooltip from '../../ui/TargetReleaseTooltip';
import { getDeviceOverallState } from '../../lib/deviceStatus';
import type { ResourceRecord } from '../../types/resource';
import {
  DeviceFieldEditor,
  loadFleetChoices,
  loadOperatingSystemChoices,
  loadSupervisorChoices,
  loadTargetReleaseChoices,
  saveSupervisorTarget,
} from '../../ui/DeviceFieldEditor';
import { isSupervisorTargetRunning, queuedOsUpdateMode } from '../../lib/deviceServicePresentation';
import ConnectionLastConnected from '../../ui/ConnectionLastConnected';
import { DeviceRefreshContext } from '../../ui/DeviceRefreshContext';
import { DeviceOsUpdateProgress } from '../../ui/DeviceOsUpdateProgress';
import { DeviceUpdateProgress } from '../../ui/DeviceUpdateProgress';
import { getDeviceUpdateActivities } from '../../lib/deviceUpdateActivity';
import { getDeviceOsUpdateProgress } from '../../lib/deviceUpdateProgress';
import DevicePublicUrl from '../../ui/DevicePublicUrl';
import DeviceLogControl from '../../ui/DeviceLogControl';
import { HeartbeatStatusIcon, VpnStatusIcon } from '../../ui/DeviceConnectivityStatusIcon';
import { useReconcileDeviceServices } from '../../lib/device';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

export const formatOsVariant = (variant: unknown): string => {
  if (variant === 'prod') return 'Production';
  if (variant === 'dev') return 'Development';
  return typeof variant === 'string' ? variant : '';
};

const normalizedDeviceVersion = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/^balenaOS\s+/i, '') : '';

const expandedRelease = (value: unknown): ResourceRecord | undefined => {
  if (Array.isArray(value)) return expandedRelease(value[0]);
  return value && typeof value === 'object' ? (value as ResourceRecord) : undefined;
};

const releaseVersion = (record: ResourceRecord | undefined): unknown => record?.['raw version'] ?? record?.raw_version;

const releaseId = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  const expanded = expandedRelease(value);
  const id = expanded?.id ?? expanded?.__id;
  return typeof id === 'number' ? id : undefined;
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

const DeviceVersionTransition: React.FC<{ reportedField: string; targetField: string }> = ({
  reportedField,
  targetField,
}) => {
  const record = useRecordContext<ResourceRecord>();
  const refresh = React.useContext(DeviceRefreshContext);
  const currentRecord = record;
  const targetValue = currentRecord?.[targetField];
  const targetRecord = expandedRelease(targetValue);
  const targetReleaseId = releaseId(targetValue);
  const { data: fetchedTarget } = useGetOne<ResourceRecord>(
    'release',
    { id: targetReleaseId ?? 0 },
    { enabled: targetReleaseId != null && releaseVersion(targetRecord) == null },
  );
  if (!currentRecord) return null;
  const targetVersion = normalizedDeviceVersion(releaseVersion(targetRecord) ?? releaseVersion(fetchedTarget));
  const targetRunning =
    reportedField === 'supervisor version' &&
    !refresh?.installsIsPending &&
    !refresh?.installsError &&
    isSupervisorTargetRunning(targetReleaseId, refresh?.installs ?? []);
  const reportedVersion =
    targetRunning && targetVersion ? targetVersion : normalizedDeviceVersion(currentRecord[reportedField]);
  if (!reportedVersion) {
    const label = reportedField === 'os version' ? 'Host OS' : 'Supervisor';
    return (
      <Tooltip title={notReportedHint(label, targetVersion)}>
        <Box component='span' sx={{ color: 'text.secondary' }}>
          {NOT_REPORTED}
          {targetVersion ? ` \u2192 ${targetVersion}` : ''}
        </Box>
      </Tooltip>
    );
  }
  return (
    <>
      {reportedVersion}
      {targetVersion && targetVersion !== reportedVersion ? ` \u2192 ${targetVersion}` : ''}
    </>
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

const TargetRelease: React.FC = () => {
  const record = useRecordContext();

  if (!record) {
    return null;
  }

  const applicationId = record['belongs to-application'];
  const needsFleetFallback = !record[isPinnedOnRelease] && Boolean(applicationId);

  const {
    data: fleet,
    isPending,
    error,
  } = useGetOne('application', { id: applicationId }, { enabled: needsFleetFallback });

  if (needsFleetFallback && isPending) {
    return <p>Loading</p>;
  }

  if (needsFleetFallback && error) {
    return <p>ERROR</p>;
  }

  const { targetReleaseId, origin } = resolveDeviceTargetRelease({
    record,
    fleetRecord: fleet,
    pinField: isPinnedOnRelease,
  });

  const targetField = '__targetReleaseId';

  if (targetReleaseId === undefined) {
    return (
      <TargetReleaseTooltip origin={origin} fallbackDetail='Tracking latest release'>
        <Chip
          icon={<TargetReleaseIcon origin={origin} fontSize='small' />}
          label='Latest'
          size='small'
          variant='outlined'
        />
      </TargetReleaseTooltip>
    );
  }

  const augmentedRecord =
    targetReleaseId !== record[targetField] ? { ...record, [targetField]: targetReleaseId } : record;

  return (
    <RecordContextProvider value={augmentedRecord}>
      <ReferenceField source={targetField} reference='release' link='show'>
        <TargetReleaseTooltip origin={origin}>
          <SemVerChip icon={<TargetReleaseIcon origin={origin} fontSize='small' />} withTooltip={false} />
        </TargetReleaseTooltip>
      </ReferenceField>
    </RecordContextProvider>
  );
};

const SummaryWidget: React.FC = () => {
  const record = useRecordContext<ResourceRecord>();
  const reconcileDeviceServices = useReconcileDeviceServices();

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
          wide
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

        <Field label='Status'>
          <DeviceState />
        </Field>

        <Field label='VPN'>
          <VpnStatusIcon record={record} size='small' />
        </Field>

        <Field label='VPN Last Connected'>
          <ConnectionLastConnected
            connected={record['is connected to vpn'] === true}
            timestamp={record['last vpn event']}
          />
        </Field>

        <Field label='Heartbeat'>
          <HeartbeatStatusIcon record={record} size='small' />
        </Field>

        <Field label='UUID'>
          <CopyChip title={record.uuid} label={record.uuid.substring(0, 7)} />
        </Field>

        <Field label='Device Type'>
          <ReferenceField source='is of-device type' reference='device type' link={false}>
            <TextField source='slug' sx={{ fontSize: 'inherit' }} />
          </ReferenceField>
        </Field>

        <Field
          label={
            <>
              Host OS Version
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
          <DeviceVersionTransition reportedField='os version' targetField='should be operated by-release' />
          {record['os version'] ? (
            <>
              {' ('}
              <Link to='https://github.com/balena-os/meta-balena/blob/master/CHANGELOG.md' target='_blank'>
                Changelog
              </Link>
              )
            </>
          ) : null}
          {/* a running OS update is a bar under the status; here only its outcome */}
          {getDeviceOsUpdateProgress(record)?.status !== 'active' ? <DeviceOsUpdateProgress device={record} /> : null}
        </Field>

        <Field label='OS Variant'>{formatOsVariant(record['os variant'])}</Field>

        <Field
          label={
            <>
              Supervisor Version
              <DeviceFieldEditor
                source='should be managed by-release'
                title='Supervisor version'
                currentValue={record['should be managed by-release'] as number | null | undefined}
                emptyLabel={`${record['supervisor version'] || NOT_REPORTED} (current)`}
                emptyChoiceLast
                defaultToFirstChoice
                loadChoices={loadSupervisorChoices}
                saveChoice={saveSupervisorTarget}
                iconOnly
              />
            </>
          }
        >
          <DeviceVersionTransition reportedField='supervisor version' targetField='should be managed by-release' />
        </Field>

        <Field
          label={
            <>
              Target Release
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
          <TargetRelease />
        </Field>

        <Field label='Current Release'>
          <ReferenceField source='is running-release' reference='release'>
            <SemVerChip />
          </ReferenceField>
        </Field>

        <DevicePublicUrl device={record} label={<Label>Public Device URL</Label>} />

        <Field label='Local IP Addresses'>
          <AddressChips value={record['ip address']} />
        </Field>

        <Field label='Public IP Addresses'>
          {record['public address'] ? <AddressChips value={record['public address']} /> : 'Unavailable'}
        </Field>

        <DeviceLogControl device={record} label={<Label>Logs</Label>} />

        <Field label='MAC Addresses'>
          <AddressChips value={record['mac address']} />
        </Field>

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
