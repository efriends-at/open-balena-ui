import { useQuery } from '@tanstack/react-query';
import { useDataProvider } from 'react-admin';
import type { OpenBalenaDataProvider } from '../../dataProvider/openBalenaDataProvider';
import { getAll } from '../../lib/clientSort';
import { loadDashboardActivity } from '../../lib/dashboardActivity';
import { loadDashboardDevices } from '../../lib/dashboardDevices';
import { steadyDeviceRefreshMs } from '../../lib/deviceRefresh';
import { FLEET_TYPE_FILTER } from '../../lib/fleetType';
import { getManyById, refId } from '../../lib/varOverrides';

// The dashboard's data: each query once for the page, shared by the panels that show it.

type Row = Record<string, unknown>;

const refreshed = (ms: number) => ({ refetchInterval: ms, staleTime: ms });
const ACTIVITY_REFRESH_MS = 60_000;

export const useDevices = () => {
  const dataProvider = useDataProvider();
  return useQuery({
    queryKey: ['dashboard', 'devices'],
    queryFn: () => loadDashboardDevices(dataProvider),
    ...refreshed(steadyDeviceRefreshMs),
  });
};

/** The user's own fleets. */
export const useFleets = () => {
  const dataProvider = useDataProvider();
  return useQuery({
    queryKey: ['dashboard', 'fleets'],
    queryFn: (): Promise<Row[]> =>
      getAll(dataProvider, 'application', { [FLEET_TYPE_FILTER]: 'fleet', 'select@': 'id,app name' }),
    ...refreshed(ACTIVITY_REFRESH_MS),
  });
};

export const useActivity = () => {
  const dataProvider = useDataProvider();
  const { data: devices, error: devicesError } = useDevices();
  const { data: fleets, error: fleetsError } = useFleets();
  const query = useQuery({
    queryKey: ['dashboard', 'activity'],
    queryFn: () => loadDashboardActivity(dataProvider, devices!, fleets!),
    enabled: !!devices && !!fleets,
    ...refreshed(ACTIVITY_REFRESH_MS),
  });
  return { data: query.data, error: query.error ?? devicesError ?? fleetsError };
};

export const useVpnInstances = () => {
  const dataProvider = useDataProvider();
  return useQuery({
    queryKey: ['dashboard', 'vpn instances'],
    queryFn: (): Promise<Row[]> => getAll(dataProvider, 'service instance', { 'service type': 'vpn' }),
    ...refreshed(steadyDeviceRefreshMs),
  });
};

export const useServiceStatus = () => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  return useQuery({
    queryKey: ['dashboard', 'services'],
    queryFn: ({ signal }) => dataProvider.getServiceStatus({ signal }),
    ...refreshed(steadyDeviceRefreshMs),
  });
};

/** The releases that devices run, by id. */
export const useRunningReleases = () => {
  const dataProvider = useDataProvider();
  const { data: devices, error: devicesError } = useDevices();
  const ids = [...new Set((devices ?? []).map((device) => refId(device['is running-release'])))]
    .filter((id): id is number => id != null)
    .sort((a, b) => a - b);
  const query = useQuery({
    queryKey: ['dashboard', 'running releases', ids],
    queryFn: (): Promise<Map<number, Row>> => getManyById(dataProvider, 'release', ids),
    enabled: !!devices,
    staleTime: Infinity, // a release keeps its version
    placeholderData: (previous) => previous,
  });
  return { data: query.data, error: query.error ?? devicesError };
};
