import MapIcon from '@mui/icons-material/Map';
import { Alert, Box } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { useCreatePath, useDataProvider } from 'react-admin';
import { useNavigate } from 'react-router-dom';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { loadFleetLocations } from '../lib/deviceLocation';
import { STATUS_REFRESH_MS } from './DeviceStatusCounts';
import { PageLoading } from './emptyAwareList';
import { Panel } from './Panel';
import { usePanelMaximize } from './PanelMaximize';
import { t } from '../i18n';

const DeviceMap = React.lazy(() => import('./DeviceMap'));

const HEIGHT = 420;

/** Where a fleet's devices are. The map is there without any location, too. */
export const FleetMap: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const navigate = useNavigate();
  const createPath = useCreatePath();
  const maximize = usePanelMaximize('map');
  const { data, error } = useQuery({
    queryKey: ['fleet locations', fleetId],
    queryFn: () => loadFleetLocations(dataProvider, fleetId),
    refetchInterval: STATUS_REFRESH_MS,
    staleTime: STATUS_REFRESH_MS,
  });
  const missing = data?.missing ?? 0;
  const estimated = data?.estimated.reduce((sum, { devices }) => sum + devices.length, 0) ?? 0;
  const notes = [
    estimated > 0 && t('%{count} estimated from the IP address', { count: estimated }),
    missing > 0 && t('%{count} without a location', { count: missing }),
  ].filter(Boolean);
  return (
    <Panel
      icon={<MapIcon />}
      title={t('Map')}
      disablePadding
      maximize={maximize}
      sx={{ gridColumn: '1 / -1' }}
      actions={notes.length > 0 && <Box sx={{ color: 'text.secondary', fontSize: 14 }}>{notes.join(', ')}</Box>}
    >
      {data ? (
        <React.Suspense fallback={<PageLoading />}>
          <DeviceMap
            devices={data.located}
            estimated={data.estimated}
            minHeight={maximize?.active ? 0 : HEIGHT}
            onOpen={(id) => navigate(createPath({ resource: 'device', id, type: 'show' }))}
          />
        </React.Suspense>
      ) : error ? (
        <Alert severity='error'>{t('Could not load the locations: %{error}', { error: error.message })}</Alert>
      ) : (
        <PageLoading />
      )}
    </Panel>
  );
};
