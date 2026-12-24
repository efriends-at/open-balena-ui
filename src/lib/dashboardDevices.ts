// What the dashboard shows about the devices, all from one request for the fields below.

import { getAll, type ClientSortDataProvider } from './clientSort';
import { deviceListPath } from './deviceListLink';
import { getDeviceOverallState, isDeviceOnline } from './deviceStatus';
import { NOT_REPORTED } from './deviceVersionDisplay';
import { GENERIC_FILTER, type Condition } from './genericFilter';
import { refId } from './varOverrides';
import { t } from '../i18n';

type Device = Record<string, unknown>;

const DEVICE_FIELDS = [
  'id',
  'device name',
  'created at',
  'belongs to-application',
  'overall status',
  'status',
  'api heartbeat state',
  'changed api heartbeat state on-date',
  'is connected to vpn',
  'last vpn event',
  'last connectivity event',
  'is managed by-service instance',
  'is running-release',
  'should be running-release',
  'update status',
  'last update status event',
  'is undervolted',
  'os version',
  'supervisor version',
];

export const loadDashboardDevices = (dataProvider: Pick<ClientSortDataProvider, 'getList'>): Promise<Device[]> =>
  getAll(dataProvider, 'device', { 'select@': DEVICE_FIELDS.join(',') });

const onTargetRelease = (device: Device): boolean | undefined => {
  const target = refId(device['should be running-release']);
  return target == null ? undefined : refId(device['is running-release']) === target;
};

export interface DeviceSummary {
  total: number;
  online: number;
  vpn: number;
  /** devices with a target release, and those of them that run it */
  targeted: number;
  onTarget: number;
}

export const summarizeDevices = (devices: Device[]): DeviceSummary => {
  const count = (test: (device: Device) => boolean): number => devices.filter(test).length;
  return {
    total: devices.length,
    online: count(isDeviceOnline),
    vpn: count((device) => device['is connected to vpn'] === true),
    targeted: count((device) => onTargetRelease(device) !== undefined),
    onTarget: count((device) => onTargetRelease(device) === true),
  };
};

/** A device may take this long to get ready or to update before the dashboard points at it. */
export const PATIENCE_MS = 30 * 60_000;

export interface DeviceAttention {
  id: number;
  name: string;
  fleetId?: number;
  /** the device's state, as everywhere (see DeviceStateText) */
  state: string;
  /** what is wrong besides the state */
  problems: string[];
  /** since when, if the device tells */
  since?: string;
}

/** A timestamp in milliseconds; 0 without one. */
export const time = (value: unknown): number => new Date(String(value ?? '')).getTime() || 0;

/** Newest of the timestamps. */
const latest = (...values: unknown[]): string | undefined => {
  const newest = values.reduce((a, b) => (time(b) > time(a) ? b : a), undefined);
  return newest == null ? undefined : String(newest);
};

const deviceAttention = (device: Device, now: number): DeviceAttention | undefined => {
  const state = getDeviceOverallState(device);
  const progress = latest(device['created at'], device['last update status event']);
  const overdue = now - time(progress) > PATIENCE_MS;
  const problems = [
    ...(['aborted', 'rejected'].includes(String(device['update status'])) ? ['Update failed'] : []),
    ...(isDeviceOnline(device) && overdue && onTargetRelease(device) === false ? ['Not on the target release'] : []),
    ...(device['is undervolted'] === true ? ['Undervoltage'] : []),
  ];
  const disconnected = state === 'Disconnected';
  const connection = disconnected || state.toLowerCase() === 'reduced functionality';
  // the states in between are fine for a while: configuring, updating, post-provisioning
  const troubled = connection || (state !== 'Operational' && overdue);
  if (!troubled && !problems.length) return undefined;
  return {
    id: Number(device.id),
    name: String(device['device name'] || t('Unnamed device')),
    fleetId: refId(device['belongs to-application']),
    state,
    problems,
    since: connection
      ? latest(
          device['last connectivity event'],
          device['last vpn event'],
          disconnected ? undefined : device['changed api heartbeat state on-date'],
        )
      : troubled || problems[0] !== 'Undervoltage' // no time is known for undervoltage
        ? progress
        : undefined,
  };
};

/** The devices that need a look, the most recent problem first. */
export const devicesNeedingAttention = (devices: Device[], now = Date.now()): DeviceAttention[] =>
  devices
    .map((device) => deviceAttention(device, now))
    .filter((entry): entry is DeviceAttention => entry !== undefined)
    .sort((a, b) => time(b.since) - time(a.since) || a.name.localeCompare(b.name));

export interface VersionCount {
  label: string;
  count: number;
  /** list of these devices */
  to: string;
}

const countBy = (devices: Device[], keyOf: (device: Device) => unknown): Array<[string, number]> => {
  const counts = new Map<string, number>();
  for (const device of devices) {
    const key = String(keyOf(device) ?? '');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort(([a, m], [b, n]) => n - m || b.localeCompare(a, undefined, { numeric: true }));
};

/** Devices per reported version, the most frequent first. */
export const versionCounts = (devices: Device[], field: 'os version' | 'supervisor version'): VersionCount[] =>
  countBy(devices, (device) => device[field]).map(([version, count]) => {
    const condition: Condition = version ? { field, operator: 'eq', value: version } : { field, operator: 'empty' };
    return {
      label: version.replace(/^balenaOS\s+/i, '') || NOT_REPORTED,
      count,
      to: deviceListPath({ [GENERIC_FILTER]: [condition] }),
    };
  });

/** Devices per running release, the most frequent first; `labelOf` names a release by its id. */
export const releaseCounts = (devices: Device[], labelOf: (releaseId: number) => string): VersionCount[] =>
  countBy(devices, (device) => refId(device['is running-release'])).map(([release, count]) => ({
    label: release ? labelOf(Number(release)) : t('None'),
    count,
    to: deviceListPath(
      release
        ? { 'is running-release@in': [Number(release)] }
        : { [GENERIC_FILTER]: [{ field: 'is running-release', operator: 'empty' }] },
    ),
  }));

export interface VpnInstance {
  id: number;
  alive: boolean;
  devices: number;
}

const HEARTBEAT_MS = 3 * 60_000;
/** instances that ended (each restart makes a new one) are listed as down for this long */
const GONE_MS = 60 * 60_000;

/** The VPN servers with the devices connected through each. */
export const vpnInstances = (
  instances: Array<Record<string, unknown>>,
  devices: Device[],
  now = Date.now(),
): VpnInstance[] =>
  instances
    .filter((instance) => now - time(instance['last heartbeat']) < GONE_MS)
    .map((instance) => ({
      id: Number(instance.id),
      alive: now - time(instance['last heartbeat']) < HEARTBEAT_MS,
      devices: devices.filter(
        (device) =>
          device['is connected to vpn'] === true &&
          refId(device['is managed by-service instance']) === Number(instance.id),
      ).length,
    }))
    .sort((a, b) => a.id - b.id);
