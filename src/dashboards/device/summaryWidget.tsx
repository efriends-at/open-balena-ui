import CopyChip from '../../ui/CopyChip';
import { ReferenceField, TextField, Loading, useRecordContext } from 'react-admin';
import { Alert, Box, Tooltip } from '@mui/material';
import { NOT_REPORTED } from '../../lib/deviceVersionDisplay';
import { DetailField, DetailGrid, DetailLabel } from '../../ui/DetailFields';
import DeviceRelease from '../../ui/DeviceRelease';
import DeviceVersion from '../../ui/DeviceVersion';
import React from 'react';
import versions from '../../versions';
import environment from '../../lib/reactAppEnv';
import { getDeviceOverallState } from '../../lib/deviceStatus';
import { DeviceStateText } from '../../ui/DeviceStateText';
import type { ResourceRecord } from '../../types/resource';
import {
  DeviceFieldEditor,
  loadOperatingSystemChoices,
  loadSupervisorChoices,
  loadOlderSupervisorChoices,
  saveSupervisorTarget,
} from '../../ui/DeviceFieldEditor';
import { loadFleetChoices, loadReleaseChoices } from '../../ui/fieldChoices';
import { queuedOsUpdateMode } from '../../lib/deviceServicePresentation';
import ConnectionLastConnected from '../../ui/ConnectionLastConnected';
import { formatDateTime, formatElapsedDuration } from '../../i18n/dateTime';

import { DeviceRefreshContext } from '../../ui/DeviceRefreshContext';
import { DeviceOsUpdateProgress } from '../../ui/DeviceOsUpdateProgress';
import { DeviceUpdateProgress } from '../../ui/DeviceUpdateProgress';
import { getDeviceUpdateActivities } from '../../lib/deviceUpdateActivity';
import { getDeviceOsUpdateProgress } from '../../lib/deviceUpdateProgress';
import { DeviceLocationField } from '../../ui/DeviceLocationField';
import DevicePublicUrl from '../../ui/DevicePublicUrl';
import DeviceLogControl from '../../ui/DeviceLogControl';
import { SupervisorResetDialog } from '../../ui/SupervisorResetDialog';
import { HeartbeatStatusIcon, VpnStatusIcon } from '../../ui/DeviceConnectivityStatusIcon';
import { useReconcileDeviceServices } from '../../lib/device';
import { t } from '../../i18n';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

export const formatOsVariant = (variant: unknown): string => {
  if (variant === 'prod') return t('Production');
  if (variant === 'dev') return t('Development');
  return typeof variant === 'string' ? variant : '';
};

const QueuedOsUpdateNotice: React.FC<{ supervisorVersion: unknown }> = ({ supervisorVersion }) => {
  const mode = queuedOsUpdateMode(supervisorVersion);

  return (
    <Box>
      <Alert severity='info' sx={{ mb: 1, mt: 1 }}>
        {t(
          "Though we always advise updating to the latest OS version, it's crucial to test compatibility with your application before proceeding. Stay up-to-date, but remember to verify first!",
        )}
      </Alert>
      {mode === 'supervisor' ? (
        <Alert severity='info' sx={{ mb: 1 }}>
          {t(
            'This queued update is pulled and retried by Supervisor 19+ when the device next polls target state; Cloudlink is not required.',
          )}
        </Alert>
      ) : mode === 'cloudlink' ? (
        <Alert severity='warning' sx={{ mb: 1 }}>
          {t(
            'This Supervisor cannot pull a queued Host OS update. Delivery requires the API-side transitional Cloudlink push mechanism; use Supervisor 19+ for pull-based updates and automatic retries.',
          )}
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
      <DeviceStateText state={state} />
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

  return (
    <>
      <DetailGrid>
        <DetailField
          label={
            <>
              {t('Fleet')}{' '}
              <DeviceFieldEditor
                source='belongs to-application'
                title={t('Fleet')}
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
        </DetailField>

        <DetailField label={t('UUID')}>
          <CopyChip title={record.uuid} label={record.uuid.substring(0, 7)} />
        </DetailField>

        <DetailField label={t('Device Type')}>
          <ReferenceField source='is of-device type' reference='device type' link={false}>
            <TextField source='slug' sx={{ fontSize: 'inherit' }} />
          </ReferenceField>
        </DetailField>

        <DetailField label={t('Status')}>
          <DeviceState />
        </DetailField>

        {/* the state as an icon in the label, since when below */}
        <DetailField
          label={
            <StatusLabel icon={<HeartbeatStatusIcon record={record} size='small' />}>{t('Heartbeat')}</StatusLabel>
          }
        >
          <StateSince
            state={record['api heartbeat state'] === 'online' ? t('Online') : t('Offline')}
            timestamp={record['changed api heartbeat state on-date']}
          />
        </DetailField>

        <DetailField
          label={<StatusLabel icon={<VpnStatusIcon record={record} size='small' />}>{t('VPN')}</StatusLabel>}
        >
          <ConnectionLastConnected
            connected={record['is connected to vpn'] === true}
            timestamp={record['last vpn event']}
          />
        </DetailField>

        <DetailField
          label={
            <>
              Host OS
              <DeviceFieldEditor
                source='should be operated by-release'
                title={t('Host OS version')}
                currentValue={record['should be operated by-release'] as number | null | undefined}
                emptyLabel={t('%{version} (current)', { version: record['os version'] || NOT_REPORTED })}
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
            {t('Variant: %{variant}', { variant: formatOsVariant(record['os variant']) })}
          </Box>
        </DetailField>

        <DetailField
          label={
            <>
              Supervisor
              <DeviceFieldEditor
                source='should be managed by-release'
                title={t('Supervisor version')}
                currentValue={record['should be managed by-release'] as number | null | undefined}
                emptyLabel={t('%{version} (current)', { version: record['supervisor version'] || NOT_REPORTED })}
                emptyChoiceLast
                defaultToFirstChoice
                loadChoices={loadSupervisorChoices}
                saveChoice={saveSupervisorTarget}
                loadOlderChoices={loadOlderSupervisorChoices}
                olderLabel={t('Show older versions (downgrade)')}
                onChooseOlder={(choice) => choice.targetVersion && setDowngradeTo(choice.targetVersion)}
                iconOnly
              />
            </>
          }
        >
          <DeviceVersion device={record} kind='supervisor' />
        </DetailField>

        <DetailField
          label={
            <>
              {t('Release')}{' '}
              <DeviceFieldEditor
                source={isPinnedOnRelease}
                title={t('Target release')}
                currentValue={record[isPinnedOnRelease] as number | null | undefined}
                emptyLabel={t('Track fleet target')}
                loadChoices={(dataProvider, { 'belongs to-application': fleetId }) =>
                  loadReleaseChoices(dataProvider, fleetId)
                }
                iconOnly
              />
            </>
          }
        >
          <DeviceRelease device={record} />
        </DetailField>

        <DetailField label={t('MAC Addresses')}>
          <AddressChips value={record['mac address']} />
        </DetailField>

        <DetailField label={t('Local IP Addresses')}>
          <AddressChips value={record['ip address']} />
        </DetailField>

        <DetailField label={t('Public IP Addresses')}>
          {record['public address'] ? <AddressChips value={record['public address']} /> : t('Unavailable')}
        </DetailField>

        <DeviceLocationField device={record} />

        {/* the toggles last, in a row of their own */}
        <DevicePublicUrl device={record} label={<DetailLabel>{t('Public Device URL')}</DetailLabel>} />

        <DeviceLogControl device={record} label={<DetailLabel>{t('Logs')}</DetailLabel>} />

        <DetailField
          wide
          label={
            <>
              {t('Notes')}{' '}
              <DeviceFieldEditor
                source='note'
                title={t('Notes')}
                currentValue={record.note as string | undefined}
                multiline
                iconOnly
              />
            </>
          }
        >
          <Box sx={{ whiteSpace: 'pre-wrap', borderLeft: 2, borderColor: 'divider', pl: 2, py: 0.5 }}>
            {record.note || t('No notes')}
          </Box>
        </DetailField>
      </DetailGrid>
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
    <Tooltip
      placement='top'
      arrow
      title={t('%{state} since %{date}', { state: t(state), date: formatDateTime(changedAt) })}
    >
      <Box component='span' sx={{ display: 'inline-flex', flexWrap: 'wrap', columnGap: '0.35em' }}>
        <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
          {state}
        </Box>
        <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
          {t('(for %{duration})', { duration: formatElapsedDuration(changedAt) })}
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

export default SummaryWidget;
