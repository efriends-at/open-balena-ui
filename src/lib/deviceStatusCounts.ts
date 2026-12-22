// The number of devices per status, for each fleet. One request for the fleet and status of the devices
// instead of one count per fleet and status.

import { getAll, type ClientSortDataProvider } from './clientSort';
import { refId } from './varOverrides';

export interface DeviceStatusCounts {
  total: number;
  /** by overall status (see deviceOverallStatuses) */
  byStatus: Record<string, number>;
}

export const noDevices: DeviceStatusCounts = { total: 0, byStatus: {} };

/** Counts by fleet id; fleets without devices are missing. */
export const countDeviceStatuses = (devices: Array<Record<string, unknown>>): Map<number, DeviceStatusCounts> => {
  const counts = new Map<number, DeviceStatusCounts>();
  for (const device of devices) {
    const fleet = refId(device['belongs to-application']);
    if (fleet == null) continue;
    const entry = counts.get(fleet) ?? { total: 0, byStatus: {} };
    const status = String(device['overall status'] ?? '');
    entry.total += 1;
    entry.byStatus[status] = (entry.byStatus[status] ?? 0) + 1;
    counts.set(fleet, entry);
  }
  return counts;
};

/** Counts by fleet id, of all fleets or of one. */
export const loadDeviceStatusCounts = async (
  dataProvider: Pick<ClientSortDataProvider, 'getList'>,
  fleetId?: number,
): Promise<Map<number, DeviceStatusCounts>> =>
  countDeviceStatuses(
    await getAll(dataProvider, 'device', {
      'select@': 'id,belongs to-application,overall status',
      ...(fleetId == null ? {} : { 'belongs to-application': fleetId }),
    }),
  );
