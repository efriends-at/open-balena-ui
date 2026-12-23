import { Alert, Box, Tooltip } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { Link, useDataProvider, useRecordContext } from 'react-admin';
import { countSort } from '../lib/clientSort';
import { deviceListPathForFleet } from '../lib/deviceListLink';
import { deviceOverallStatuses, type DeviceOverallStatus } from '../lib/deviceStatus';
import { loadDeviceStatusCounts, noDevices, type DeviceStatusCounts } from '../lib/deviceStatusCounts';
import { PageEmpty, PageLoading } from './emptyAwareList';
import { t } from '../i18n';

// How many devices of a fleet are in which status: as columns of the fleet list and as a bar on the
// fleet page. Every number links to these devices.

export const STATUS_REFRESH_MS = 30_000;

/** Counts by fleet id, of all fleets or of one. */
const useDeviceStatusCounts = (fleetId?: number) => {
  const dataProvider = useDataProvider();
  return useQuery({
    queryKey: ['device status counts', fleetId ?? 'all'],
    queryFn: () => loadDeviceStatusCounts(dataProvider, fleetId),
    refetchInterval: STATUS_REFRESH_MS,
    staleTime: STATUS_REFRESH_MS,
  });
};

export const StatusDot: React.FC<{ color: string }> = ({ color }) => (
  <Box component='span' sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
);

const labelledSx = { display: 'inline-flex', alignItems: 'center', gap: 1 } as const;

const DeviceStatusCountField: React.FC<{ status: DeviceOverallStatus; label: string; sortBy: string }> = ({
  status,
}) => {
  const fleet = useRecordContext();
  const { data, isError } = useDeviceStatusCounts();
  if (!fleet) return null;
  const count = data && (data.get(Number(fleet.id)) ?? noDevices).byStatus[status.value];
  return (
    <Box component='span' sx={labelledSx}>
      <StatusDot color={status.color} />
      {!data ? (
        isError ? (
          '—'
        ) : (
          '…'
        )
      ) : count ? (
        <Link to={deviceListPathForFleet(fleet.id, status.value)}>{count}</Link>
      ) : (
        0
      )}
    </Box>
  );
};

/** One column per status, to put among a fleet Datagrid's columns. */
export const deviceStatusColumns = deviceOverallStatuses.map((status) => (
  <DeviceStatusCountField
    key={status.value}
    label={status.label}
    status={status}
    sortBy={countSort('device', 'belongs to-application', { field: 'overall status', value: status.value })}
  />
));

/** Devices by status: a bar with a legend. */
export const StatusBar: React.FC<{ fleetId: number; counts: DeviceStatusCounts; height?: number }> = ({
  fleetId,
  counts,
  height = 24,
}) => {
  const present = deviceOverallStatuses
    .map((status) => ({ status, count: counts.byStatus[status.value] ?? 0 }))
    .filter(({ count }) => count > 0);
  return (
    <>
      <Box sx={{ display: 'flex', gap: '2px', height, borderRadius: '4px', overflow: 'hidden' }}>
        {present.map(({ status, count }) => (
          <Tooltip key={status.value} title={`${status.label}: ${count}`} placement='top' arrow>
            <Box sx={{ flex: `${count} 1 0`, minWidth: 4, bgcolor: status.color }} />
          </Tooltip>
        ))}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3, rowGap: 1, mt: `${height / 2}px`, fontSize: 14 }}>
        {present.map(({ status, count }) => (
          <Box key={status.value} component='span' sx={labelledSx}>
            <StatusDot color={status.color} />
            {status.label}
            <Link to={deviceListPathForFleet(fleetId, status.value)}>{count}</Link>
          </Box>
        ))}
      </Box>
    </>
  );
};

/** The number of a fleet's devices, linked to them. */
export const FleetDeviceTotal: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const { data } = useDeviceStatusCounts(fleetId);
  if (!data) return null;
  return <Link to={deviceListPathForFleet(fleetId)}>{(data.get(fleetId) ?? noDevices).total}</Link>;
};

/** A fleet's devices by status. */
export const FleetDeviceStatus: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const { data, error } = useDeviceStatusCounts(fleetId);
  if (!data) {
    return error ? (
      <Alert severity='error'>{t('Could not load the devices: %{error}', { error: error.message })}</Alert>
    ) : (
      <PageLoading />
    );
  }
  const counts = data.get(fleetId);
  return counts ? <StatusBar fleetId={fleetId} counts={counts} /> : <PageEmpty />;
};
