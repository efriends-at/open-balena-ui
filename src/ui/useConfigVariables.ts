import { useGetList } from 'react-admin';
import { refId } from '../lib/varOverrides';
import type { ResourceRecord } from '../types/resource';

const page = { pagination: { page: 1, perPage: 200 }, sort: { field: 'id', order: 'ASC' as const } };

/** The configuration variables of a device and of its fleet (the device's win). */
export const useConfigVariables = (device: ResourceRecord | undefined) => {
  const deviceId = refId(device?.id);
  const fleetId = refId(device?.['belongs to-application']);
  const deviceVars = useGetList(
    'device config variable',
    { ...page, filter: { device: deviceId } },
    { enabled: deviceId != null },
  );
  const fleetVars = useGetList(
    'application config variable',
    { ...page, filter: { application: fleetId } },
    { enabled: fleetId != null },
  );
  return { deviceVars, fleetVars };
};
