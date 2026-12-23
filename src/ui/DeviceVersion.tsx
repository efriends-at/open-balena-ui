import * as React from 'react';
import { useGetManyAggregate } from 'react-admin';
import { Box, Tooltip } from '@mui/material';
import { normalizeVersion } from '../lib/deviceBulkUpdate';
import { isSupervisorTargetRunning, relationshipId } from '../lib/deviceServicePresentation';
import { isDeviceOnline } from '../lib/deviceStatus';
import { getDeviceOsUpdateProgress } from '../lib/deviceUpdateProgress';
import { NOT_REPORTED, notReportedHint, versionState } from '../lib/deviceVersionDisplay';
import { DEVICE_VERSION, type DeviceVersionKind } from '../lib/deviceVersionRelease';
import { DeviceRefreshContext } from './DeviceRefreshContext';
import DeviceVersionChip from './DeviceVersionChip';
import ReleaseChip from './ReleaseChip';
import VersionTransition from './VersionTransition';
import { t } from '../i18n';

/**
 * The Host OS or Supervisor version a device reports and, while a newer target is not reached,
 * "→ target" (device list and device page).
 */
export const DeviceVersion: React.FC<{
  device: Record<string, any>;
  kind: DeviceVersionKind;
  /** for the list, where nothing else shows the OS variant and the update's progress */
  compact?: boolean;
}> = ({ device, kind, compact = false }) => {
  const { reported, target, label } = DEVICE_VERSION[kind];
  const refresh = React.useContext(DeviceRefreshContext);
  const targetId = relationshipId(device[target]);
  const { data } = useGetManyAggregate(
    'release',
    { ids: targetId === undefined ? [] : [targetId] },
    { enabled: targetId !== undefined },
  );
  const targetVersion = normalizeVersion(data?.[0]?.['raw version']);
  // the target's services can run before the device reports the new version
  const targetRunning =
    kind === 'supervisor' && !!targetVersion && isSupervisorTargetRunning(targetId, refresh?.installs ?? []);
  const current = targetRunning ? targetVersion : normalizeVersion(device[reported]);
  const state = versionState(current, targetVersion);
  const progress = kind === 'os' ? getDeviceOsUpdateProgress(device) : undefined;
  const updating = progress?.status === 'active';
  const variant = compact && kind === 'os' && device['os variant'] ? `-${device['os variant']}` : '';
  const percent = progress?.progress !== undefined ? `(${progress.progress}%)` : '';
  const pending = state === 'pending' || updating;

  const detail = updating
    ? t('%{label} update running: %{stage} %{percent}', { label, stage: t(progress?.stage ?? ''), percent }).trim()
    : progress?.status === 'failed'
      ? t('%{label} update failed: %{stage}', { label, stage: t(progress.stage) })
      : t('%{label} %{version} pending', { label, version: targetVersion }) +
        (isDeviceOnline(device) ? '' : t(' (device offline)'));

  return (
    <VersionTransition
      current={
        current ? (
          <DeviceVersionChip device={device} kind={kind} version={current} suffix={pending ? '' : variant} />
        ) : (
          <Tooltip title={notReportedHint(label, targetVersion)}>
            <Box component='span' sx={{ color: 'text.secondary' }}>
              {NOT_REPORTED}
            </Box>
          </Tooltip>
        )
      }
      // unknown current version: no status, we cannot tell whether an update is needed
      target={targetVersion && (pending || state === 'unreported') ? <ReleaseChip release={targetId} /> : undefined}
      status={updating ? 'updating' : state === 'pending' ? 'outdated' : undefined}
      detail={detail}
      note={compact && updating ? percent : undefined}
    />
  );
};

export default DeviceVersion;
