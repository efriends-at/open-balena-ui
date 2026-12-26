import MoveUpIcon from '@mui/icons-material/MoveUp';
import {
  Alert,
  Box,
  Button,
  DialogActions,
  DialogContent,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import * as React from 'react';
import { useListContext } from 'react-admin';
import {
  failureText,
  isFinished,
  MIGRATION_STEP_LABEL,
  migrationCounts,
  migrationGroup,
  runs32Bit,
} from '../lib/migration64';
import type { MigrationJob, Migrations } from '../types/migration64';
import { t, tn } from '../i18n';
import { ActionMenuItem } from './ActionMenu';
import { Dialog, DialogTitle } from './AppDialog';
import { useSelectedDevices } from './DeviceBulkActions';
import { TableHeaders, TableStatusRow } from './emptyAwareList';
import { SwitchWarning } from './Migration64Dialog';
import { RolloutBar, rolloutGroups } from './RolloutStatus';
import { useDeviceTypeSlugs } from './useDeviceTypeSlugs';
import { useMigrations64 } from './useMigrations64';

const PAUSED: Record<NonNullable<Migrations['paused']>, string> = {
  user: t('Paused. A device that is being migrated goes on; no further one starts.'),
  failure: t('Stopped, because a device failed. Look at it first, then continue with the others.'),
};

const statusText = (job: MigrationJob): string => {
  if (job.failure) return failureText(job.failure);
  const label = MIGRATION_STEP_LABEL[job.step];
  return job.problem && !isFinished(job) ? `${label} (${job.problem})` : label;
};

const JobTable: React.FC<{ jobs: MigrationJob[]; loading: boolean }> = ({ jobs, loading }) => (
  <Box sx={{ overflowX: 'auto', mt: 2 }}>
    <Table size='small'>
      <TableHeaders headers={[t('Device'), t('Hardware'), t('Status')]} />
      <TableBody>
        {jobs.length ? null : <TableStatusRow colSpan={3} loading={loading} />}
        {jobs.map((job) => (
          <TableRow key={job.deviceUuid}>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>{job.deviceName || job.deviceUuid.slice(0, 7)}</TableCell>
            <TableCell>{job.model ?? '-'}</TableCell>
            <TableCell sx={{ width: '50%' }}>
              {/* in full: the reason of a failure must be readable */}
              <Box
                sx={{
                  color: rolloutGroups.find(({ filter }) => filter === migrationGroup(job))?.color,
                  whiteSpace: 'normal',
                  overflowWrap: 'anywhere',
                }}
              >
                {statusText(job)}
              </Box>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </Box>
);

/** All migrations to 64-bit that the server knows, with pause and continue. */
export const Migration64Overview: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { jobs, paused, busy, act, isPending, error } = useMigrations64();
  const active = jobs.some((job) => !isFinished(job));
  return (
    <Dialog open onClose={onClose} maxWidth='md' fullWidth>
      <DialogTitle>{t('Migrate to 64-bit')}</DialogTitle>
      <DialogContent>
        {error ? <Alert severity='error'>{error.message}</Alert> : null}
        {jobs.length ? <RolloutBar counts={migrationCounts(jobs)} height={10} /> : null}
        {active && paused ? (
          <Alert severity={paused === 'failure' ? 'error' : 'info'} sx={{ mt: 2 }}>
            {PAUSED[paused]}
          </Alert>
        ) : null}
        <JobTable jobs={jobs} loading={isPending} />
        {active ? (
          <Typography variant='body2' color='text.secondary' sx={{ mt: 2 }}>
            {t('You can close this window, the migration goes on. It is listed under the running processes.')}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose}>
          {t('Close')}
        </Button>
        {jobs.some(isFinished) ? (
          <Button variant='outlined' onClick={() => act('dismiss')} disabled={busy}>
            {t('Remove finished')}
          </Button>
        ) : null}
        {active ? (
          <Button variant='contained' onClick={() => act(paused ? 'continue' : 'pause')} disabled={busy}>
            {paused ? t('Continue') : t('Stop after this device')}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
};

/** The confirmation for several devices; afterwards the overview of their migrations. */
const BulkMigrationDialog: React.FC<{ uuids: string[]; skipped: number; onClose: () => void }> = ({
  uuids,
  skipped,
  onClose,
}) => {
  const { start, busy } = useMigrations64();
  const [confirmation, setConfirmation] = React.useState('');
  const [started, setStarted] = React.useState(false);
  if (started) return <Migration64Overview onClose={onClose} />;
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle>
        {t('Migrate to 64-bit')} ({tn(uuids.length, '%{count} device', '%{count} devices')})
      </DialogTitle>
      <DialogContent>
        <Typography variant='body2' sx={{ mb: 2 }}>
          {t(
            'All devices are checked and prepared, then migrated one after the other. If one fails, the others wait until you continue. Devices that are offline wait too.',
          )}
        </Typography>
        {skipped ? (
          <Alert severity='info' sx={{ mb: 2 }}>
            {tn(
              skipped,
              '%{count} selected device is left out: it is not registered as 32-bit.',
              '%{count} selected devices are left out: they are not registered as 32-bit.',
            )}
          </Alert>
        ) : null}
        <SwitchWarning />
        <TextField
          fullWidth
          size='small'
          autoComplete='off'
          label={t('Enter the number of devices (%{count}) to confirm', { count: uuids.length })}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          sx={{ mt: 1 }}
        />
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={busy}>
          {t('Cancel')}
        </Button>
        <Button
          variant='contained'
          color='error'
          disabled={busy || confirmation.trim() !== String(uuids.length)}
          onClick={async () => setStarted(await start(uuids, false))}
        >
          {t('Migrate now')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export const BulkMigrate64Button: React.FC = () => {
  const { onUnselectItems } = useListContext();
  const { devices, isPending } = useSelectedDevices();
  const slugOf = useDeviceTypeSlugs(devices);
  // fixed while the dialog is open: a migrated device changes its type
  const [chosen, setChosen] = React.useState<{ uuids: string[]; skipped: number }>();
  const uuids = devices.filter((device) => runs32Bit(slugOf(device))).map((device) => String(device.uuid));
  return (
    <>
      <ActionMenuItem
        label={t('Migrate to 64-bit')}
        icon={<MoveUpIcon />}
        disabled={isPending || !uuids.length}
        reason={
          devices.length && !uuids.length ? t('None of the selected devices is registered as 32-bit.') : undefined
        }
        onClick={() => setChosen({ uuids, skipped: devices.length - uuids.length })}
      />
      {chosen ? (
        <BulkMigrationDialog
          {...chosen}
          onClose={() => {
            setChosen(undefined);
            onUnselectItems();
          }}
        />
      ) : null}
    </>
  );
};
