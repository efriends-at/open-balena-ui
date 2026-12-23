import environment from './reactAppEnv';
import versions from '../versions';
import { getDeviceOsUpdateProgress } from './deviceUpdateProgress';
import { t } from '../i18n';

type DeviceStatusRecord = Record<string, unknown> | null | undefined;

const normalizeStatus = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toLowerCase();

/**
 * balenaCloud's device status values ("overall status") with their colors; openBalena never reports
 * "inactive". The only place for these colors: fixed values, readable as text on light and dark cards.
 */
export const deviceOverallStatuses = [
  { value: 'operational', label: t('Operational'), color: '#1E8E3E' },
  { value: 'reduced-functionality', label: t('Reduced functionality'), color: '#D9660A' },
  { value: 'configuring', label: t('Configuring'), color: '#00838F' },
  { value: 'updating', label: t('Updating'), color: '#1A73E8' },
  { value: 'disconnected', label: t('Disconnected'), color: '#D93025' },
  { value: 'post-provisioning', label: t('Post-provisioning'), color: '#8E5BD0' },
] as const;

const FAILED_COLOR = '#D93025';
const UNKNOWN_COLOR = '#6B7785';

/** The one of these statuses that needs attention most, e.g. for several devices in one place. */
export const worstDeviceStatus = (statuses: string[]): string | undefined => {
  const order = ['disconnected', 'reduced-functionality', 'updating', 'configuring', 'post-provisioning'];
  return order.find((status) => statuses.includes(status)) ?? statuses[0];
};

export type DeviceOverallStatus = (typeof deviceOverallStatuses)[number];

/** Color of a state as getDeviceOverallState names it, e.g. 'Reduced functionality', 'Update failed'. */
export const deviceStateColor = (state: string): string => {
  const value = normalizeStatus(state).replace(/ /g, '-');
  return (
    deviceOverallStatuses.find((status) => status.value === value)?.color ??
    (value.endsWith('failed') ? FAILED_COLOR : UNKNOWN_COLOR)
  );
};

export const deviceOnlineStatusField = versions.field(
  'deviceOnlineStatus',
  environment.REACT_APP_OPEN_BALENA_API_VERSION,
);

export const usesVpnOnlineStatus = deviceOnlineStatusField === 'is connected to vpn';

export const isDeviceOnline = (device: DeviceStatusRecord): boolean => {
  if (!device) {
    return false;
  }

  const status = device[deviceOnlineStatusField];
  return usesVpnOnlineStatus ? status === true || status === 'true' : normalizeStatus(status) === 'online';
};

export const getDeviceOnlineFilterValue = (online: boolean): boolean | 'online' | 'offline' =>
  usesVpnOnlineStatus ? online : online ? 'online' : 'offline';

export const parseDeviceOnlineFilterValue = (value: unknown): boolean | undefined => {
  if (usesVpnOnlineStatus) {
    if (value === true || value === 'true') {
      return true;
    }
    if (value === false || value === 'false') {
      return false;
    }
    return undefined;
  }

  const status = normalizeStatus(value);
  return status === 'online' ? true : status === 'offline' ? false : undefined;
};

export const getDeviceStatusTimestamp = (device: DeviceStatusRecord): unknown => {
  if (!device) {
    return undefined;
  }

  if (!isDeviceOnline(device)) {
    return device['last connectivity event'];
  }

  return usesVpnOnlineStatus ? device['last vpn event'] : device['changed api heartbeat state on-date'];
};

const activeDeviceStatuses = new Set([
  'downloading',
  'downloaded',
  'installing',
  'installed',
  'starting',
  'stopping',
  'configuring',
]);

const activeUpdateStatuses = new Set(['downloading', 'downloaded', 'applying changes']);
const failedUpdateStatuses = new Set(['aborted', 'rejected']);

export const isDeviceUpdating = (device: DeviceStatusRecord, imageInstalls: DeviceStatusRecord[] = []): boolean => {
  if (!device) {
    return false;
  }

  if (getDeviceOsUpdateProgress(device)?.status === 'active') return true;

  if (activeUpdateStatuses.has(normalizeStatus(device['update status']))) {
    return true;
  }

  const deviceStatus = normalizeStatus(device.status);
  if (
    activeDeviceStatuses.has(deviceStatus) ||
    (deviceStatus === 'downloading' &&
      device['download progress'] !== null &&
      device['download progress'] !== undefined)
  ) {
    return true;
  }

  return imageInstalls.some((install) => {
    if (!install) {
      return false;
    }

    const installStatus = normalizeStatus(install.status);
    return (
      activeDeviceStatuses.has(installStatus) ||
      (installStatus === 'downloading' &&
        install['download progress'] !== null &&
        install['download progress'] !== undefined)
    );
  });
};

export const getDeviceOverallState = (device: DeviceStatusRecord, imageInstalls: DeviceStatusRecord[] = []): string => {
  if (!device) {
    return 'Unknown';
  }

  const apiOverallStatus = normalizeStatus(device['overall status']);
  if (apiOverallStatus) {
    return apiOverallStatus
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  const heartbeatState = normalizeStatus(device['api heartbeat state']);
  const updateStatus = normalizeStatus(device['update status']);
  const provisioningState = normalizeStatus(device['provisioning state']);
  const osUpdate = getDeviceOsUpdateProgress(device);
  const hasLastConnectivityEvent = Boolean(device['last connectivity event']);
  const online = isDeviceOnline(device);

  if (!osUpdate && (provisioningState === 'post-provisioning' || device['provisioning progress'] != null)) {
    return 'Configuring';
  }

  if (!online) {
    if (!hasLastConnectivityEvent) {
      return 'Configuring';
    }

    return heartbeatState === 'online' ? 'Reduced functionality' : 'Disconnected';
  }

  if (failedUpdateStatuses.has(updateStatus)) {
    return 'Update failed';
  }

  if (osUpdate?.status === 'failed') return 'OS update failed';

  if (isDeviceUpdating(device, imageInstalls)) {
    return 'Updating';
  }

  if (heartbeatState === 'timeout' || (heartbeatState !== 'online' && heartbeatState !== '')) {
    return 'Reduced functionality';
  }

  return 'Operational';
};
