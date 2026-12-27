import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { useAuthProvider, useDataProvider, useNotify, useRefresh } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { remoteTransferUrl, responseError } from '../lib/builtInRemoteAccess';
import { errorText } from '../lib/errorText';
import {
  continuesPreparation,
  failureText,
  isFinished,
  MIGRATION_STEP_LABEL,
  migrationSteps,
  migrationView,
} from '../lib/migration64';
import { saveBlob } from '../lib/saveFile';
import type { MigrationCheck, MigrationJob } from '../types/migration64';
import { formatElapsedDuration } from '../i18n/dateTime';
import { t } from '../i18n';
import { richText } from '../i18n/richText';
import { Dialog, DialogTitle } from './AppDialog';
import { HostStepsProgress } from './HostStepsProgress';
import { useMigrations64 } from './useMigrations64';

const LOG_BUNDLE = '/mnt/data/migrate64-logs/bundle.tar.gz';

/** What the device says about itself, before anything changes. */
const CheckTable: React.FC<{ check: MigrationCheck }> = ({ check }) => {
  const { status, deviceType, expectedDeviceType, blocker } = check;
  const rows: { label: string; value: React.ReactNode; ok: boolean }[] = [
    { label: t('Hardware'), value: status.model, ok: Boolean(status.deviceType) },
    {
      label: t('Device type'),
      value: deviceType,
      ok: Boolean(expectedDeviceType) && deviceType === expectedDeviceType,
    },
    {
      label: t('System'),
      value: `balenaOS ${status.osVersion} (${status.kernel === 'aarch64' ? '64' : '32'} Bit)`,
      ok: blocker?.code !== 'unsupported' && blocker?.code !== 'newer-os',
    },
    ...(status.phase === 'new'
      ? [
          { label: t('Free space'), value: `${status.freeMb} MB`, ok: blocker?.code !== 'space' },
          {
            label: t('Download'),
            value: status.download === 'ok' ? t('possible') : t('not possible'),
            ok: status.download === 'ok',
          },
        ]
      : []),
  ];
  return (
    <Table size='small' sx={{ mb: 2 }}>
      <TableBody>
        {rows.map(({ label, value, ok }) => (
          <TableRow key={label}>
            <TableCell sx={{ width: 32, pr: 0 }}>
              {ok ? (
                <CheckCircleOutlineIcon fontSize='small' color='success' sx={{ display: 'block' }} />
              ) : (
                <ErrorOutlineIcon fontSize='small' color='error' sx={{ display: 'block' }} />
              )}
            </TableCell>
            <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</TableCell>
            <TableCell sx={{ width: '100%', overflowWrap: 'anywhere' }}>{value}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};

/** What the switch to the new system means; before every confirmation. */
export const SwitchWarning: React.FC = () => (
  <Alert severity='warning' sx={{ mb: 2 }}>
    <strong>{t('The app is not reachable for a few minutes.')}</strong>
    <br />
    {t(
      'If the new system has problems, the device returns to 32-bit on its own. If it does not start at all, only the SD card on site helps.',
    )}
  </Alert>
);

export const JobProgress: React.FC<{ job: MigrationJob; paused?: boolean }> = ({ job, paused }) => (
  <>
    {job.step === 'waiting' || job.step === 'queued' ? (
      <Typography variant='body2' sx={{ mb: 1 }}>
        {paused ? t('The migrations are paused.') : MIGRATION_STEP_LABEL[job.step]}
      </Typography>
    ) : null}
    <HostStepsProgress
      state={migrationSteps(job)}
      labels={MIGRATION_STEP_LABEL}
      notes={isFinished(job) ? undefined : { [job.step]: formatElapsedDuration(new Date(job.stepSince)) }}
      success={
        <>
          <strong>{t('The device runs with 64-bit.')}</strong>
          <br />
          {t('It passed its self-test, and the Supervisor runs with 64-bit too.')}
        </>
      }
      failure={job.failure ? failureText(job.failure) : t('Failed')}
    />
    {job.problem ? (
      <Alert severity='info' sx={{ mt: 2 }}>
        {t('Not possible at the moment, trying again: %{error}', { error: job.problem })}
      </Alert>
    ) : null}
  </>
);

interface Migration64DialogProps {
  device: { 'uuid': string; 'device name': string };
  onClose: () => void;
}

/** One device: check it, correct its device type, prepare it, and after a confirmation move it to 64-bit. */
export const Migration64Dialog: React.FC<Migration64DialogProps> = ({ device, onClose }) => {
  const { uuid } = device;
  const name = device['device name'];
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  const notify = useNotify();
  const authProvider = useAuthProvider();
  const migrations = useMigrations64();
  const [confirmation, setConfirmation] = React.useState('');
  const [correcting, setCorrecting] = React.useState(false);
  const [checkAgain, setCheckAgain] = React.useState(false);

  const job = migrations.jobs.find(({ deviceUuid }) => deviceUuid === uuid);
  // a prepared device goes on with what the check says about it
  const shownJob = job && job.step !== 'prepared' && !(checkAgain && isFinished(job)) ? job : undefined;
  const checkKey = ['migration64 check', uuid, job?.finishedAt];
  const check = useQuery({
    queryKey: checkKey,
    queryFn: ({ signal }) => dataProvider.checkMigration({ deviceUuid: uuid, signal }),
    enabled: !migrations.isPending && !shownJob,
    retry: false,
    gcTime: 0,
  });
  const done = job?.step === 'done';
  React.useEffect(() => {
    if (done) refresh();
  }, [done, refresh]);

  const view = check.data && !shownJob ? migrationView(check.data) : undefined;
  const confirmed = confirmation.trim() === name;
  const start = async (prepareOnly: boolean) => {
    if (await migrations.start([uuid], prepareOnly)) setCheckAgain(false);
    setConfirmation('');
  };
  const correct = async () => {
    setCorrecting(true);
    try {
      queryClient.setQueryData(checkKey, await dataProvider.correctDeviceType({ deviceUuid: uuid }));
      notify(t('The device type is corrected.'), { type: 'success' });
      refresh();
    } catch (error) {
      notify(errorText(error), { type: 'error' });
    } finally {
      setCorrecting(false);
    }
  };
  const downloadLogs = async () => {
    try {
      const response = await fetch(remoteTransferUrl('download', uuid, LOG_BUNDLE), {
        headers: { Authorization: `Bearer ${authProvider?.getSession?.()?.jwt ?? ''}` },
      });
      if (!response.ok) throw await responseError(response, t('The logs could not be loaded.'));
      saveBlob(await response.blob(), `migration-64bit-${uuid.slice(0, 7)}.tar.gz`);
    } catch (error) {
      notify(errorText(error), { type: 'error' });
    }
  };

  const status = check.data?.status;
  const needsConfirmation = view === 'prepared' || view === 'rolled-back';
  const loading = migrations.isPending || (!shownJob && check.isFetching);
  const failed = migrations.error ?? (shownJob ? undefined : check.error);

  return (
    <Dialog open onClose={correcting ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>
        {view === 'wrong-type' ? t('Correct device type') : t('Migrate to 64-bit')}
      </DialogTitle>
      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          {name}
        </Typography>
        {failed ? (
          <Alert severity='error'>{errorText(failed)}</Alert>
        ) : loading ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 2 }}>
            <CircularProgress size={20} />
            <Typography variant='body2'>{t('Checking the device…')}</Typography>
          </Box>
        ) : shownJob ? (
          <>
            <JobProgress job={shownJob} paused={Boolean(migrations.paused)} />
            {isFinished(shownJob) ? null : (
              <Typography variant='body2' color='text.secondary' sx={{ mt: 2 }}>
                {t('You can close this window, the migration goes on. It is listed under the running processes.')}
              </Typography>
            )}
          </>
        ) : check.data && status ? (
          <>
            <CheckTable check={check.data} />
            {view === 'wrong-type' ? (
              <>
                <Alert severity='warning' sx={{ mb: 2 }}>
                  {richText('openBalena has the type %{current}, but the device is a %{expected}.', {
                    current: <strong>{check.data.deviceType || '-'}</strong>,
                    expected: <strong>{check.data.expectedDeviceType}</strong>,
                  })}
                </Alert>
                <Typography variant='body2'>
                  {t('The matching Supervisor and balenaOS releases are set together with the type.')}{' '}
                  {status.osSlug === check.data.expectedDeviceType
                    ? t('The device keeps its system.')
                    : t(
                        'The device runs the balenaOS of another type: it then installs the matching one and reboots. This case has not been tested on a device yet.',
                      )}
                </Typography>
              </>
            ) : null}
            {view === 'blocked' ? <Alert severity='error'>{failureText(check.data.blocker!)}</Alert> : null}
            {view === 'nothing-to-do' ? (
              <Alert severity='success'>
                {t('The device already runs with 64-bit, and its device type matches the hardware.')}
              </Alert>
            ) : null}
            {view === 'ready' ? (
              <Typography variant='body2'>
                {richText('Target: %{version}.', {
                  version: <strong>{t('balenaOS %{version} (64-bit)', { version: status.targetVersion })}</strong>,
                })}{' '}
                {t(
                  'During the preparation the device goes on as usual: it downloads the image (194 MB), verifies it and backs up its boot partition.',
                )}
              </Typography>
            ) : null}
            {view === 'interrupted' ? (
              <Alert severity='info'>
                {t('A migration of this device is not complete. It can go on from where the device is.')}
              </Alert>
            ) : null}
            {view === 'rolled-back' ? (
              <Alert severity='error' sx={{ mb: 2 }}>
                {failureText({ code: 'rolled-back' })}
              </Alert>
            ) : null}
            {needsConfirmation ? (
              <>
                <SwitchWarning />
                <TextField
                  fullWidth
                  size='small'
                  autoComplete='off'
                  label={t('Enter %{name} to confirm', { name })}
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  sx={{ mt: 1 }}
                />
              </>
            ) : null}
          </>
        ) : null}
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={correcting}>
          {shownJob || view === 'nothing-to-do' || view === 'blocked' ? t('Close') : t('Cancel')}
        </Button>
        {shownJob && isFinished(shownJob) ? (
          <Button variant='outlined' onClick={downloadLogs}>
            {t('Download logs')}
          </Button>
        ) : null}
        {shownJob?.step === 'failed' ? (
          <Button variant='contained' onClick={() => setCheckAgain(true)}>
            {t('Check again')}
          </Button>
        ) : null}
        {!shownJob && (check.error || view === 'blocked') ? (
          <Button variant='contained' onClick={() => void check.refetch()} disabled={check.isFetching}>
            {t('Check again')}
          </Button>
        ) : null}
        {view === 'wrong-type' ? (
          <Button variant='contained' onClick={correct} disabled={correcting}>
            {t('Correct')}
          </Button>
        ) : null}
        {view === 'ready' ? (
          <Button variant='contained' onClick={() => start(true)} disabled={migrations.busy}>
            {t('Prepare')}
          </Button>
        ) : null}
        {view === 'interrupted' && check.data ? (
          <Button
            variant='contained'
            onClick={() => start(continuesPreparation(check.data))}
            disabled={migrations.busy}
          >
            {t('Continue')}
          </Button>
        ) : null}
        {needsConfirmation ? (
          <Button
            variant='contained'
            color='error'
            onClick={() => start(false)}
            disabled={!confirmed || migrations.busy}
          >
            {t('Migrate now')}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
};
