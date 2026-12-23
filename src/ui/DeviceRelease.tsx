import * as React from 'react';
import { useGetOne } from 'react-admin';
import environment from '../lib/reactAppEnv';
import { relationshipId } from '../lib/deviceServicePresentation';
import { isDeviceOnline, isDeviceUpdating } from '../lib/deviceStatus';
import { resolveDeviceTargetRelease } from '../lib/targetRelease';
import versions from '../versions';
import { useDeviceListImageInstalls } from './DeviceListRefresh';
import { DeviceRefreshContext } from './DeviceRefreshContext';
import ReleaseChip from './ReleaseChip';
import TargetReleaseChip from './TargetReleaseChip';
import VersionTransition from './VersionTransition';
import { t } from '../i18n';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

/** The release a device runs and, while it is not the target, "→ target" (device list and device page). */
export const DeviceRelease: React.FC<{ device: Record<string, any> }> = ({ device }) => {
  const listInstalls = useDeviceListImageInstalls(device.id);
  const refresh = React.useContext(DeviceRefreshContext);
  const installs = refresh?.deviceId === String(device.id) ? refresh.installs : listInstalls;
  const applicationId = device['belongs to-application'];
  const needsFleet = !device[isPinnedOnRelease] && Boolean(applicationId);
  const { data: fleet, isPending } = useGetOne('application', { id: applicationId }, { enabled: needsFleet });

  const runningId = relationshipId(device['is running-release']);
  const running = runningId === undefined ? undefined : <ReleaseChip release={runningId} />;
  // without the fleet the target is unknown: show what runs, not a wrong target
  if (needsFleet && !fleet) return isPending || running ? (running ?? null) : <>{t('Unknown')}</>;

  const { targetReleaseId, origin } = resolveDeviceTargetRelease({
    record: device,
    fleetRecord: fleet,
    pinField: isPinnedOnRelease,
  });
  const target = <TargetReleaseChip release={targetReleaseId} origin={origin} />;
  if (!running) return target;
  if (targetReleaseId === undefined) return running;
  // the target is what runs: one chip
  if (String(runningId) === String(targetReleaseId)) return target;

  const updating = isDeviceUpdating(device) || isDeviceUpdating(device, installs);
  return (
    <VersionTransition
      current={running}
      target={target}
      status={updating ? 'updating' : 'outdated'}
      detail={
        updating
          ? t('Release update running')
          : t('Release update pending') + (isDeviceOnline(device) ? '' : t(' (device offline)'))
      }
    />
  );
};

export default DeviceRelease;
