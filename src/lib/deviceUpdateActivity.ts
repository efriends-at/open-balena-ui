import { relationshipId } from './deviceServicePresentation';
import { getDeviceOsUpdateProgress, getProgressPercentage } from './deviceUpdateProgress';
import { t } from '../i18n';

// Progress bars under the device's "Updating" status: one per update that is running right now
// (app release, Supervisor, Host OS).

export type DeviceUpdateKind = 'release' | 'supervisor' | 'os';

export interface DeviceUpdateActivity {
  kind: DeviceUpdateKind;
  label: string;
  // current phase as reported by the device ("Downloading", "Installing", "Running OS update", ...)
  stage: string;
  // 0-100, undefined = no percentage known (indeterminate bar)
  progress?: number;
}

type Record_ = Record<string, unknown>;

// Install phases in the order an update passes them; the earliest phase of any service is the
// release's phase. Statuses after "Downloaded" have no percentage.
const phases = [
  'downloading',
  'downloaded',
  'installing',
  'installed',
  'stopping',
  'handing over',
  'awaiting handover',
  'configuring',
  'starting',
];

const normalize = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]/g, ' ');

const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * Activity of the services of one release. Only installs of the target release count: installs of
 * the release being replaced are stopping and would drag the bar back. Download progress is the
 * mean over all services of the release, a service past "Downloading" counts as fully downloaded.
 */
export const getReleaseInstallActivity = (
  kind: Exclude<DeviceUpdateKind, 'os'>,
  releaseId: number | string | undefined,
  installs: Record_[],
): DeviceUpdateActivity | undefined => {
  if (releaseId == null) return undefined;
  const targetInstalls = installs.filter(
    (install) => String(relationshipId(install['is provided by-release'])) === String(releaseId),
  );
  const active = targetInstalls
    .map((install) => normalize(install.status))
    .filter((status) => phases.includes(status))
    .sort((a, b) => phases.indexOf(a) - phases.indexOf(b));
  if (!active.length) return undefined;

  const downloading = active[0] === 'downloading';
  const progress = downloading
    ? targetInstalls.reduce(
        (sum, install) =>
          sum +
          (normalize(install.status) === 'downloading'
            ? (getProgressPercentage(install['download progress']) ?? 0)
            : 100),
        0,
      ) / targetInstalls.length
    : undefined;
  return {
    kind,
    label: kind === 'release' ? t('Release') : t('Supervisor'),
    stage: capitalize(active[0]),
    progress: progress === undefined ? undefined : Math.round(progress),
  };
};

/**
 * All updates running on a device, in the order Host OS, Supervisor, release. When the device
 * reports "Updating" without install details (or before they loaded), the API's aggregated
 * overall progress is shown as a single release bar.
 */
export const getDeviceUpdateActivities = ({
  device,
  installs,
  appReleaseId,
}: {
  device: Record_ | null | undefined;
  installs: Record_[];
  appReleaseId?: number | string;
}): DeviceUpdateActivity[] => {
  if (!device) return [];
  const activities: DeviceUpdateActivity[] = [];

  const os = getDeviceOsUpdateProgress(device);
  if (os?.status === 'active') {
    activities.push({ kind: 'os', label: t('Host OS'), stage: os.stage, progress: os.progress });
  }

  const supervisor = getReleaseInstallActivity(
    'supervisor',
    relationshipId(device['should be managed by-release']),
    installs,
  );
  if (supervisor) activities.push(supervisor);

  const release = getReleaseInstallActivity('release', appReleaseId, installs);
  if (release) activities.push(release);

  if (!activities.length) {
    activities.push({
      kind: 'release',
      label: t('Update'),
      stage: 'Updating',
      progress: getProgressPercentage(device['overall progress']),
    });
  }
  return activities;
};

/**
 * One number for the device list's status column: the API's aggregated overall progress, else the
 * Host OS update's reported progress, else the mean download progress of the device's downloading
 * services. undefined = no percentage known (indeterminate bar).
 */
export const getDeviceListUpdateProgress = (
  device: Record_ | null | undefined,
  installs: Record_[] = [],
): number | undefined => {
  if (!device) return undefined;
  const overall = getProgressPercentage(device['overall progress']);
  if (overall !== undefined) return overall;
  const os = getDeviceOsUpdateProgress(device);
  if (os?.status === 'active') return os.progress;
  const downloads = installs
    .filter((install) => normalize(install.status) === 'downloading')
    .map((install) => getProgressPercentage(install['download progress']) ?? 0);
  return downloads.length ? Math.round(downloads.reduce((sum, value) => sum + value, 0) / downloads.length) : undefined;
};
