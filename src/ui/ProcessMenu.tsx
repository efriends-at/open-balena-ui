import PendingActionsIcon from '@mui/icons-material/PendingActions';
import { Alert, Badge, Box, IconButton, LinearProgress, ListSubheader, Menu, MenuItem, Tooltip } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { Link, useDataProvider, useGetMany } from 'react-admin';
import { deviceListPath, OVERALL_STATUS_FILTER } from '../lib/deviceListLink';
import { fleetTabs, fleetUrl, showPath } from '../lib/detailPages';
import { loadDeviceUpdates, type DeviceUpdate } from '../lib/deviceUpdates';
import { RolloutBar, RolloutStatusChip } from './RolloutStatus';
import { processRefreshMs, useActiveRollouts } from './useActiveRollouts';
import { t } from '../i18n';

const SHOWN_UPDATES = 10;
const NO_UPDATES: DeviceUpdate[] = [];

const useDeviceUpdates = () => {
  const dataProvider = useDataProvider();
  return useQuery({
    queryKey: ['device updates'],
    queryFn: () => loadDeviceUpdates(dataProvider),
    refetchInterval: ({ state }) => processRefreshMs(Boolean(state.data?.length)),
  });
};

const kindLabels: Record<DeviceUpdate['kind'], string> = { app: t('App update'), os: t('OS update') };

/** What runs right now, in the app bar: rollouts and devices that update. */
export const ProcessMenu: React.FC = () => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const rolloutQuery = useActiveRollouts();
  const updateQuery = useDeviceUpdates();
  const rollouts = rolloutQuery.data?.rollouts ?? [];
  const updates = updateQuery.data ?? NO_UPDATES;
  const { data: fleets } = useGetMany(
    'application',
    { ids: rollouts.map(({ fleetId }) => fleetId) },
    { enabled: rollouts.length > 0 },
  );
  const error = rolloutQuery.error ?? updateQuery.error;
  const count = rollouts.length + updates.length;
  const label = t('Running processes');
  return (
    <>
      <Tooltip title={label} enterDelay={300}>
        <IconButton
          color='inherit'
          aria-label={count ? `${label}: ${count}` : label}
          aria-haspopup='menu'
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <Badge badgeContent={count} color='error' max={999}>
            <PendingActionsIcon fontSize='inherit' />
          </Badge>
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        slotProps={{ paper: { sx: { width: 380, maxWidth: 'calc(100vw - 32px)', maxHeight: '70vh' } } }}
      >
        {error ? (
          <Alert severity='error' sx={{ mx: 1 }}>
            {t('Could not load the data: %{error}', { error: error.message })}
          </Alert>
        ) : null}
        {!count && !error ? <MenuItem disabled>{t('Nothing is running')}</MenuItem> : null}
        {rollouts.length ? <ListSubheader>{t('Rollouts')}</ListSubheader> : null}
        {rollouts.map(({ id, fleetId, version, status, counts }) => (
          <MenuItem
            key={id}
            component={Link}
            to={fleetUrl(fleetId, fleetTabs.rollouts.path)}
            onClick={close}
            sx={{ display: 'block' }}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 0.5 }}>
              <span>
                {String(
                  fleets?.find((fleet) => fleet?.id === fleetId)?.['app name'] ?? t('Fleet %{id}', { id: fleetId }),
                )}{' '}
                · {version}
              </span>
              <RolloutStatusChip status={status} />
            </Box>
            <RolloutBar counts={counts} height={8} />
          </MenuItem>
        ))}
        {updates.length ? <ListSubheader>{t('Updates')}</ListSubheader> : null}
        {updates.slice(0, SHOWN_UPDATES).map(({ id, name, kind, progress }) => (
          <MenuItem key={id} component={Link} to={showPath('device', id)} onClick={close} sx={{ display: 'block' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, mb: 0.5 }}>
              <Box component='span' sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {name}
              </Box>
              <Box component='span' sx={{ color: 'text.secondary' }}>
                {kindLabels[kind]}
                {progress === undefined ? '' : ` · ${Math.round(progress)} %`}
              </Box>
            </Box>
            <LinearProgress
              aria-label={t('%{label} update progress', { label: name })}
              variant={progress === undefined ? 'indeterminate' : 'determinate'}
              value={progress}
            />
          </MenuItem>
        ))}
        {updates.length > SHOWN_UPDATES ? (
          <MenuItem
            component={Link}
            to={deviceListPath({ [OVERALL_STATUS_FILTER]: ['updating', 'configuring'] })}
            onClick={close}
          >
            {t('Show all %{count}', { count: updates.length })}
          </MenuItem>
        ) : null}
      </Menu>
    </>
  );
};

export default ProcessMenu;
