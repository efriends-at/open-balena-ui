import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ReplayIcon from '@mui/icons-material/Replay';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import {
  Alert,
  Box,
  Button,
  Chip,
  Link as MuiLink,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { Link, useDataProvider, useNotify, useRefresh } from 'react-admin';
import { useNavigate } from 'react-router-dom';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { deviceUrl, fleetTabs, fleetUrl } from '../lib/detailPages';
import type {
  FleetRollouts as Rollouts,
  RolloutAction,
  RolloutDevice,
  RolloutDeviceFilter,
  RolloutDeviceReason,
  RolloutSettings,
  RolloutStatus,
  RolloutSummary,
} from '../types/rollout';
import { ActionMenuItem } from './ActionMenu';
import { ConfirmationDialog } from './ConfirmationDialog';
import { StatusDot } from './DeviceStatusCounts';
import { PageLoading, TableStatusRow } from './emptyAwareList';
import { Panel, PanelColumn } from './Panel';
import { errorText, RolloutDialog } from './RolloutDialog';
import { formatDateTime, formatElapsedDuration } from '../i18n/dateTime';
import { t } from '../i18n';

/** Staged rollouts of a fleet: the running one with its devices, and the earlier ones. */

const ACTIVE_REFRESH_MS = 5_000;
const IDLE_REFRESH_MS = 30_000;

const useRollouts = (fleetId: number) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  return useQuery({
    queryKey: ['rollouts', fleetId],
    queryFn: ({ signal }) => dataProvider.getRollouts({ fleetId, signal }),
    refetchInterval: ({ state }) => (state.data?.active ? ACTIVE_REFRESH_MS : IDLE_REFRESH_MS),
  });
};

/** Entry of the fleet's "Actions" menu. */
export const RolloutButton: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const { data } = useRollouts(fleetId);
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const reason =
    data && !data.enabled
      ? t('Rollouts are not set up on this server.')
      : data?.active
        ? t('A rollout is already running in this fleet.')
        : undefined;
  return (
    <>
      <ActionMenuItem
        label={t('Roll out a release')}
        icon={<RocketLaunchIcon />}
        disabled={!data || Boolean(reason)}
        reason={reason}
        onClick={() => setOpen(true)}
      />
      {open ? (
        <RolloutDialog
          fleetId={fleetId}
          onClose={() => setOpen(false)}
          onStarted={() => {
            setOpen(false);
            navigate(fleetUrl(fleetId, fleetTabs.rollouts.path));
          }}
        />
      ) : null}
    </>
  );
};

const statusLabels: Record<RolloutStatus, string> = {
  running: t('Rollout running'),
  paused: t('Rollout paused'),
  approval: t('Waiting for approval'),
  review: t('Done, with failed devices'),
  finishing: t('Finishing'),
  finished: t('Finished'),
  cancelled: t('Cancelled'),
};

const statusColors: Record<RolloutStatus, React.ComponentProps<typeof Chip>['color']> = {
  running: 'primary',
  paused: 'warning',
  approval: 'warning',
  review: 'warning',
  finishing: 'primary',
  finished: 'success',
  cancelled: 'default',
};

const StatusChip: React.FC<{ status: RolloutStatus }> = ({ status }) => (
  <Chip size='small' label={statusLabels[status]} color={statusColors[status]} />
);

const groups: Array<{ filter: RolloutDeviceFilter; label: string; color: string }> = [
  { filter: 'done', label: t('Done'), color: 'success.main' },
  { filter: 'updating', label: t('In progress'), color: 'info.main' },
  { filter: 'failed', label: t('With errors'), color: 'error.main' },
  { filter: 'waiting', label: t('Waiting'), color: 'text.disabled' },
  { filter: 'offline', label: t('Offline'), color: 'warning.main' },
  { filter: 'skipped', label: t('Skipped'), color: 'action.disabled' },
];

const Progress: React.FC<{
  rollout: RolloutSummary;
  filter?: RolloutDeviceFilter;
  onFilter: (filter?: RolloutDeviceFilter) => void;
}> = ({ rollout: { counts }, filter, onFilter }) => {
  const parts = groups
    .map((group) => ({
      ...group,
      // the offline ones are waiting too
      count: group.filter === 'waiting' ? counts.waiting - counts.offline : counts[group.filter],
    }))
    .filter(({ count }) => count > 0);
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box sx={{ flex: 1, display: 'flex', gap: '2px', height: 24, borderRadius: '4px', overflow: 'hidden' }}>
          {parts.map(({ filter: state, count, color }) => (
            <Box key={state} sx={{ flex: `${count} 1 0`, minWidth: 4, bgcolor: color }} />
          ))}
        </Box>
        <Typography sx={{ fontWeight: 500 }}>
          {counts.done} / {counts.total}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3, rowGap: 1, fontSize: 14 }}>
        {parts.map((group) => (
          <MuiLink
            key={group.filter}
            component='button'
            type='button'
            aria-pressed={filter === group.filter}
            color='inherit'
            underline={filter === group.filter ? 'always' : 'hover'}
            onClick={() => onFilter(filter === group.filter ? undefined : group.filter)}
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, fontSize: 14 }}
          >
            <StatusDot color={group.color} />
            {group.label} {group.count}
          </MuiLink>
        ))}
      </Box>
    </>
  );
};

const reasonLabels: Record<RolloutDeviceReason, string> = {
  'time-limit': t('Not done within the time limit'),
  'update-failed': t('The device reports a failed update'),
  'pin-changed': t('Was pinned to another release meanwhile'),
  'removed': t('Not in the fleet any more'),
};

const groupOf = (device: RolloutDevice) =>
  groups.find(
    ({ filter }) => filter === (device.state === 'waiting' && device.online === false ? 'offline' : device.state),
  )!;

const detailOf = (device: RolloutDevice): string => {
  if (device.reason) return reasonLabels[device.reason];
  if (device.state !== 'updating') return '';
  if (device.online === false) return t('Offline');
  if (device.stableSince) return t('Runs the release, is being watched');
  return device.progress === undefined ? '' : `${Math.round(device.progress)} %`;
};

const PER_PAGE = 25;

const DeviceTable: React.FC<{
  rollout: RolloutSummary;
  filter?: RolloutDeviceFilter;
  onRetry?: (deviceId: number) => void;
}> = ({ rollout, filter, onRetry }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const [page, setPage] = React.useState(0);
  React.useEffect(() => setPage(0), [filter]);
  const { data, error } = useQuery({
    queryKey: ['rollouts', rollout.fleetId, rollout.id, 'devices', filter, page],
    queryFn: ({ signal }) =>
      dataProvider.getRolloutDevices({
        fleetId: rollout.fleetId,
        id: rollout.id,
        state: filter,
        page: page + 1,
        perPage: PER_PAGE,
        signal,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: rollout.finishedAt ? false : ACTIVE_REFRESH_MS,
  });
  if (error) return <Alert severity='error'>{errorText(error)}</Alert>;
  const time = (device: RolloutDevice) => device.finishedAt ?? device.startedAt;
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size='small' className='RaDatagrid-table'>
        <TableHead>
          <TableRow>
            {[t('Device'), t('Status'), t('Since'), t('Note'), ''].map((header, index) => (
              <TableCell key={index} className='RaDatagrid-headerCell'>
                {header}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {data?.data.length ? (
            data.data.map((device) => (
              <TableRow key={device.id} hover>
                <TableCell>
                  <Link to={deviceUrl(device.uuid)}>{device.name || device.uuid.slice(0, 7)}</Link>
                </TableCell>
                <TableCell>
                  <Box component='span' sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                    <StatusDot color={groupOf(device).color} />
                    {groupOf(device).label}
                  </Box>
                </TableCell>
                <TableCell title={time(device) && formatDateTime(new Date(time(device)!))}>
                  {time(device) ? formatElapsedDuration(new Date(time(device)!)) : ''}
                </TableCell>
                <TableCell>{detailOf(device)}</TableCell>
                <TableCell align='right'>
                  {device.state === 'failed' && onRetry ? (
                    <Button
                      size='small'
                      variant='outlined'
                      startIcon={<ReplayIcon />}
                      onClick={() => onRetry(device.id)}
                    >
                      {t('Try again')}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableStatusRow colSpan={5} loading={!data} />
          )}
        </TableBody>
      </Table>
      {data && data.total > PER_PAGE ? (
        <TablePagination
          component='div'
          count={data.total}
          page={Math.min(page, Math.ceil(data.total / PER_PAGE) - 1)}
          rowsPerPage={PER_PAGE}
          rowsPerPageOptions={[PER_PAGE]}
          onPageChange={(_event, next) => setPage(next)}
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} / ${count}`}
        />
      ) : null}
    </Box>
  );
};

/** The number of devices at the same time, to change while the rollout runs. */
const ParallelInput: React.FC<{
  value: number;
  disabled: boolean;
  onSave: (settings: Partial<RolloutSettings>) => void;
}> = ({ value, disabled, onSave }) => {
  const [input, setInput] = React.useState<string>();
  const number = Number(input);
  const changed = input !== undefined && number !== value;
  const valid = Number.isInteger(number) && number >= 1;
  return (
    <Box
      component='form'
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed || !valid) return;
        onSave({ parallel: number });
        setInput(undefined);
      }}
      sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
    >
      <TextField
        type='number'
        size='small'
        label={t('Devices at the same time')}
        value={input ?? value}
        onChange={(event) => setInput(event.target.value)}
        error={changed && !valid}
        disabled={disabled}
        slotProps={{ htmlInput: { min: 1, step: 1 } }}
        sx={{ width: 190 }}
      />
      {changed ? (
        <Button type='submit' size='small' variant='outlined' disabled={disabled || !valid}>
          {t('Apply')}
        </Button>
      ) : null}
    </Box>
  );
};

const Hint: React.FC<{ rollout: RolloutSummary }> = ({ rollout: { status, pauseReason, counts } }) => {
  if (status === 'approval') {
    return (
      <Alert severity={counts.failed ? 'warning' : 'info'}>
        {counts.failed ? `${t('With errors')}: ${counts.failed}. ` : null}
        {t('The test devices had their turn. Check them, then approve the rollout for the other %{count} devices.', {
          count: counts.waiting,
        })}
      </Alert>
    );
  }
  if (status === 'review') {
    return (
      <Alert severity='warning'>
        {t('All devices had their turn, %{count} failed. Try them again, or finish the rollout.', {
          count: counts.failed,
        })}
      </Alert>
    );
  }
  if (status !== 'paused') return null;
  if (pauseReason === 'failures') {
    return (
      <Alert severity='warning'>
        {t('Paused because devices have failed. Devices that have already started go on.')}
      </Alert>
    );
  }
  if (pauseReason === 'follows-latest') {
    return (
      <Alert severity='warning'>
        {t('Paused because the fleet follows its latest release again. Set it to a fixed release to go on.')}
      </Alert>
    );
  }
  return <Alert severity='info'>{t('Paused. Devices that have already started go on.')}</Alert>;
};

const ActiveRollout: React.FC<{ rollout: RolloutSummary }> = ({ rollout }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [filter, setFilter] = React.useState<RolloutDeviceFilter>();
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState<'cancel' | 'finish'>();
  const { fleetId, id, status, counts, settings } = rollout;

  const act = async (
    action: RolloutAction,
    params: { settings?: Partial<RolloutSettings>; deviceIds?: number[] } = {},
  ) => {
    setBusy(true);
    try {
      const changed = await dataProvider.changeRollout({ fleetId, id, action, ...params });
      queryClient.setQueryData<Rollouts>(['rollouts', fleetId], (old) =>
        old && !changed.finishedAt ? { ...old, active: changed } : old,
      );
    } catch (error) {
      notify(errorText(error), { type: 'error' });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['rollouts', fleetId] });
      setBusy(false);
    }
  };

  const disabled = busy || status === 'finishing';
  const open = counts.waiting + counts.updating + counts.failed;
  return (
    <Panel
      icon={<RocketLaunchIcon />}
      title={rollout.version}
      status={<StatusChip status={status} />}
      actions={
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, py: 0.5 }}>
          {status === 'running' ? (
            <Button size='small' startIcon={<PauseIcon />} disabled={disabled} onClick={() => act('pause')}>
              {t('Pause')}
            </Button>
          ) : null}
          {status === 'paused' ? (
            <Button size='small' startIcon={<PlayArrowIcon />} disabled={disabled} onClick={() => act('continue')}>
              {t('Continue')}
            </Button>
          ) : null}
          {status === 'approval' ? (
            <Button size='small' variant='contained' disabled={disabled} onClick={() => act('continue')}>
              {t('Approve')}
            </Button>
          ) : null}
          {counts.failed ? (
            <Button
              size='small'
              variant='outlined'
              startIcon={<ReplayIcon />}
              disabled={disabled}
              onClick={() => act('retry')}
            >
              {t('Try failed again')}
            </Button>
          ) : null}
          <Button size='small' variant='outlined' disabled={disabled} onClick={() => setConfirm('finish')}>
            {t('Finish')}
          </Button>
          <Button size='small' color='error' disabled={disabled} onClick={() => setConfirm('cancel')}>
            {t('Cancel rollout')}
          </Button>
        </Box>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Hint rollout={rollout} />
        {rollout.error ? (
          <Alert severity='error'>{t('The last check failed: %{error}', { error: rollout.error })}</Alert>
        ) : null}
        <Progress rollout={rollout} filter={filter} onFilter={setFilter} />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
          <ParallelInput
            value={settings.parallel}
            disabled={disabled}
            onSave={(changed) => act('settings', { settings: changed })}
          />
          <Typography variant='body2' color='text.secondary'>
            {t('Started by %{user} on %{date}', {
              user: rollout.createdBy,
              date: formatDateTime(new Date(rollout.createdAt)),
            })}
            {' · '}
            {t('Pause after %{failures} failed devices · time limit %{minutes} minutes', {
              failures: settings.maxFailures,
              minutes: settings.timeLimitMinutes,
            })}
          </Typography>
        </Box>
        <DeviceTable
          rollout={rollout}
          filter={filter}
          onRetry={disabled ? undefined : (deviceId) => act('retry', { deviceIds: [deviceId] })}
        />
      </Box>
      {confirm === 'cancel' ? (
        <ConfirmationDialog
          title={t('Cancel this rollout?')}
          content={t(
            'No more devices start. The devices that already have the new release, or are getting it, keep it.',
          )}
          confirmButtonText={t('Cancel rollout')}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => act('cancel')}
        />
      ) : null}
      {confirm === 'finish' ? (
        <ConfirmationDialog
          title={t('Finish this rollout?')}
          content={[
            t('%{version} becomes the release of the fleet.', { version: rollout.version }),
            open
              ? t(
                  '%{count} devices are not done yet: they then all get it at once, as soon as they are online, without any limit.',
                  { count: open },
                )
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
          confirmButtonText={t('Finish')}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => act('finish')}
        />
      ) : null}
    </Panel>
  );
};

const History: React.FC<{ rollouts: RolloutSummary[] }> = ({ rollouts }) => {
  const [openId, setOpenId] = React.useState<string>();
  const headers = [t('Release'), t('Status'), t('Done'), t('With errors'), t('Started by'), t('Started'), t('Ended')];
  return (
    <Panel title={t('Earlier rollouts')}>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size='small' className='RaDatagrid-table'>
          <TableHead>
            <TableRow>
              {headers.map((header) => (
                <TableCell key={header} className='RaDatagrid-headerCell'>
                  {header}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rollouts.length ? (
              rollouts.map((rollout) => (
                <React.Fragment key={rollout.id}>
                  <TableRow hover>
                    <TableCell>
                      <MuiLink
                        component='button'
                        type='button'
                        aria-expanded={openId === rollout.id}
                        onClick={() => setOpenId(openId === rollout.id ? undefined : rollout.id)}
                      >
                        {rollout.version}
                      </MuiLink>
                    </TableCell>
                    <TableCell>
                      <StatusChip status={rollout.status} />
                    </TableCell>
                    <TableCell>
                      {rollout.counts.done} / {rollout.counts.total}
                    </TableCell>
                    <TableCell>{rollout.counts.failed}</TableCell>
                    <TableCell>{rollout.createdBy}</TableCell>
                    <TableCell>{formatDateTime(new Date(rollout.createdAt))}</TableCell>
                    <TableCell>{rollout.finishedAt ? formatDateTime(new Date(rollout.finishedAt)) : ''}</TableCell>
                  </TableRow>
                  {openId === rollout.id ? (
                    <TableRow>
                      <TableCell colSpan={headers.length}>
                        <DeviceTable rollout={rollout} />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </React.Fragment>
              ))
            ) : (
              <TableStatusRow colSpan={headers.length} />
            )}
          </TableBody>
        </Table>
      </Box>
    </Panel>
  );
};

/** The fleet page's "Rollouts" tab. */
export const FleetRollouts: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const { data, error } = useRollouts(fleetId);
  const refresh = useRefresh();
  const [open, setOpen] = React.useState(false);
  const activeId = data?.active?.id;
  const previousId = React.useRef(activeId);
  React.useEffect(() => {
    // the rollout has ended: the fleet has another release now
    if (previousId.current && !activeId) refresh();
    previousId.current = activeId;
  }, [activeId, refresh]);

  if (!data) return error ? <Alert severity='error'>{errorText(error)}</Alert> : <PageLoading />;
  if (!data.enabled) {
    return (
      <Alert severity='info'>
        {t('Rollouts are not set up on this server. It needs OPEN_BALENA_ROLLOUT_API_KEY, see the README.')}
      </Alert>
    );
  }
  return (
    <PanelColumn>
      {error ? <Alert severity='error'>{errorText(error)}</Alert> : null}
      {data.active ? (
        <ActiveRollout key={data.active.id} rollout={data.active} />
      ) : (
        <Panel>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
            <Typography variant='body2' sx={{ flex: 1, minWidth: 240 }}>
              {t('No rollout is running. A rollout updates the devices of this fleet a few at a time.')}
            </Typography>
            <Button variant='contained' startIcon={<RocketLaunchIcon />} onClick={() => setOpen(true)}>
              {t('Roll out a release')}
            </Button>
          </Box>
        </Panel>
      )}
      <History rollouts={data.history} />
      {open ? (
        <RolloutDialog fleetId={fleetId} onClose={() => setOpen(false)} onStarted={() => setOpen(false)} />
      ) : null}
    </PanelColumn>
  );
};
