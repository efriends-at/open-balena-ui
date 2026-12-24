// The devices that update right now, for the menu of the running processes in the app bar.

import { getAll, type ClientSortDataProvider } from './clientSort';
import { OVERALL_STATUS_FILTER } from './deviceListLink';
import { getDeviceOsUpdateProgress, getProgressPercentage } from './deviceUpdateProgress';
import { t } from '../i18n';

type Device = Record<string, unknown>;

export interface DeviceUpdate {
  id: number;
  name: string;
  kind: 'app' | 'os';
  progress?: number;
}

const DEVICE_FIELDS = [
  'id',
  'device name',
  'overall status',
  'overall progress',
  'provisioning state',
  'provisioning progress',
];

/** The api calls a device "configuring" during an update of its OS, but also before its first start. */
const updateOf = (device: Device): Pick<DeviceUpdate, 'kind' | 'progress'> | undefined => {
  const os = getDeviceOsUpdateProgress(device);
  if (os?.status === 'active') return { kind: 'os', progress: os.progress };
  return device['overall status'] === 'updating'
    ? { kind: 'app', progress: getProgressPercentage(device['overall progress']) }
    : undefined;
};

export const deviceUpdates = (devices: Device[]): DeviceUpdate[] =>
  devices
    .flatMap((device) => {
      const update = updateOf(device);
      return update
        ? [{ id: Number(device.id), name: String(device['device name'] || t('Unnamed device')), ...update }]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));

export const loadDeviceUpdates = async (
  dataProvider: Pick<ClientSortDataProvider, 'getList'>,
): Promise<DeviceUpdate[]> =>
  deviceUpdates(
    await getAll(dataProvider, 'device', {
      [OVERALL_STATUS_FILTER]: ['updating', 'configuring'],
      'select@': DEVICE_FIELDS.join(','),
    }),
  );
