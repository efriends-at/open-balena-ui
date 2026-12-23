import React from 'react';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import RemoveIcon from '@mui/icons-material/Remove';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  DialogActions,
  DialogContent,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import { useNotify } from 'react-admin';
import { useRemoteDevice } from './useRemoteDevice';
import {
  applyDiskCheckEvent,
  diskCheckProgress,
  emptyDiskCheck,
  partitionUsage,
  summarizeDiskCheck,
  type DiskCheckEvent,
  type DiskCheckState,
  type DiskPartition,
  type DiskResult,
  type DiskRole,
} from '../lib/diskCheck';
import { logFontFamily } from '../lib/deviceLogs';
import { t, tn } from '../i18n';

interface DiskCheckDialogProps {
  device: { 'uuid': string; 'device name': string; 'os version'?: string | null };
  onClose: () => void;
}

const STATUS_CHIP: Record<
  DiskResult['status'],
  { label: string; color: 'default' | 'info' | 'success' | 'warning' | 'error'; icon?: React.ReactElement }
> = {
  idle: { label: t('Not run'), color: 'default', icon: <RemoveIcon /> },
  running: { label: t('Checking'), color: 'info', icon: <CircularProgress size={12} color='inherit' /> },
  clean: { label: t('Clean'), color: 'success', icon: <CheckCircleOutlineIcon /> },
  mounted: { label: t('Mounted'), color: 'warning', icon: <WarningAmberIcon /> },
  errors: { label: t('Errors'), color: 'error', icon: <ErrorOutlineIcon /> },
  failed: { label: t('Failed'), color: 'error', icon: <ErrorOutlineIcon /> },
  missing: { label: t('Not found'), color: 'default', icon: <RemoveIcon /> },
};

const StatusChip: React.FC<{ result?: DiskResult }> = ({ result }) => {
  const status = result?.status ?? 'idle';
  const chip = STATUS_CHIP[status];
  const label =
    status === 'errors' && result?.problems
      ? tn(result.problems, '%{count} error', '%{count} errors')
      : status === 'failed' && result?.exitCode != null
        ? t('Failed (%{code})', { code: result.exitCode })
        : chip.label;
  const tip =
    status === 'mounted'
      ? t('fsck reported problems, but the partition is mounted and changes while it is checked: indicative only')
      : '';
  return (
    <Tooltip title={tip}>
      <Chip size='small' variant='outlined' color={chip.color} icon={chip.icon} label={label} />
    </Tooltip>
  );
};

type Phase = 'loading' | 'ready' | 'running' | 'finished';

export const DiskCheckDialog: React.FC<DiskCheckDialogProps> = ({ device, onClose }) => {
  const notify = useNotify();
  const theme = useTheme();
  const [phase, setPhase] = React.useState<Phase>('loading');
  const [state, setState] = React.useState<DiskCheckState>(emptyDiskCheck());
  const [missing, setMissing] = React.useState<DiskRole[]>([]);
  const [selected, setSelected] = React.useState<DiskRole[]>([]);
  const [checked, setChecked] = React.useState<DiskRole[]>([]);
  const [outputOpen, setOutputOpen] = React.useState(false);
  const [elapsed, setElapsed] = React.useState<number>();
  const abort = React.useRef<AbortController | null>(null);
  const outputRef = React.useRef<HTMLPreElement | null>(null);

  const remote = useRemoteDevice(device.uuid);

  // Which partitions does the device have, and which are mounted?
  React.useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    (async () => {
      try {
        const result = await remote.json<{ partitions: DiskPartition[]; missing: DiskRole[] }>(
          '/remote/disk-check',
          { mode: 'list' },
          controller.signal,
        );
        setState(emptyDiskCheck(result.partitions));
        setMissing(result.missing);
        setSelected(result.partitions.map((p) => p.role));
        setPhase('ready');
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({ ...emptyDiskCheck(), error: (error as Error).message });
        setPhase('ready');
      }
    })();
    return () => controller.abort();
  }, [remote]);

  React.useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [state.output, outputOpen]);

  const start = async () => {
    const roles = state.partitions.map((p) => p.role).filter((role) => selected.includes(role));
    const controller = new AbortController();
    abort.current = controller;
    const started = Date.now();
    let next: DiskCheckState = { ...emptyDiskCheck(state.partitions) };
    const apply = (event: DiskCheckEvent) => {
      next = applyDiskCheckEvent(next, event);
      setState(next);
    };
    setState(next);
    setChecked(roles);
    setElapsed(undefined);
    setPhase('running');
    try {
      let ended = false;
      await remote.events<DiskCheckEvent>(
        '/remote/disk-check',
        { mode: 'check', partitions: roles },
        (event) => {
          if (event.type === 'end') ended = true;
          apply(event);
        },
        controller.signal,
      );
      if (!ended && !next.error) apply({ type: 'error', message: t('The connection to the device ended early.') });
    } catch (error) {
      if (controller.signal.aborted) return;
      apply({ type: 'error', message: (error as Error).message });
    }
    setElapsed(Math.round((Date.now() - started) / 1000));
    setPhase('finished');
    const summary = summarizeDiskCheck(next, roles);
    if (summary.severity === 'error') setOutputOpen(true);
  };

  const close = () => {
    abort.current?.abort();
    onClose();
  };

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(state.output.join('\n'));
      notify(t('Output copied to the clipboard'), { type: 'success' });
    } catch {
      notify(t('Could not copy the output'), { type: 'error' });
    }
  };

  const running = phase === 'running';
  const progress = diskCheckProgress(state, checked);
  const summary = phase === 'finished' ? summarizeDiskCheck(state, checked) : undefined;
  const current = state.partitions.find((p) => p.role === state.running);
  const background = theme.palette.logs?.background ?? (theme.palette.mode === 'dark' ? '#0d1a26' : '#343434');
  const foreground = theme.palette.logs?.text?.default ?? '#eeeeee';
  const outputLines = state.output.filter((line, index, all) => line || index < all.length - 1).length;
  const toggle = (role: DiskRole) =>
    setSelected((roles) => (roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role]));

  const statusText = running
    ? current
      ? t('Checking %{label} (%{index}/%{count})', {
          label: current.label,
          index: checked.indexOf(current.role) + 1,
          count: checked.length,
        })
      : t('Starting…')
    : phase === 'finished'
      ? elapsed != null
        ? t('Finished in %{seconds} s', { seconds: elapsed })
        : t('Finished')
      : phase === 'loading'
        ? t('Reading the partitions…')
        : tn(selected.length, 'Ready to check %{count} partition', 'Ready to check %{count} partitions');

  return (
    <Dialog open onClose={running ? undefined : close} maxWidth='md' fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>{t('Check disks')}</DialogTitle>
      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          {device['device name']}
          {device['os version'] ? ` · ${device['os version']}` : ''} ·{' '}
          {t('read-only check (fsck -f -n), nothing is repaired')}
        </Typography>

        <Table size='small' sx={{ 'border': 1, 'borderColor': 'divider', '& td, & th': { py: 0.5 } }}>
          <TableHead>
            <TableRow>
              <TableCell padding='checkbox'>
                <Checkbox
                  size='small'
                  disabled={running || !state.partitions.length}
                  checked={!!state.partitions.length && selected.length === state.partitions.length}
                  indeterminate={!!selected.length && selected.length < state.partitions.length}
                  onChange={(event) => setSelected(event.target.checked ? state.partitions.map((p) => p.role) : [])}
                  inputProps={{ 'aria-label': t('Select all partitions') }}
                />
              </TableCell>
              <TableCell>{t('Partition')}</TableCell>
              <TableCell>{t('Label')}</TableCell>
              <TableCell>{t('Type')}</TableCell>
              <TableCell>{t('Result')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {phase === 'loading' ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <CircularProgress size={14} /> {t('Reading the partitions…')}
                  </Box>
                </TableCell>
              </TableRow>
            ) : !state.partitions.length ? (
              <TableRow>
                <TableCell colSpan={5}>{t('No balenaOS partitions found.')}</TableCell>
              </TableRow>
            ) : (
              state.partitions.map((partition) => (
                <TableRow key={partition.role}>
                  <TableCell padding='checkbox'>
                    <Checkbox
                      size='small'
                      disabled={running}
                      checked={selected.includes(partition.role)}
                      onChange={() => toggle(partition.role)}
                      inputProps={{ 'aria-label': t('Check %{label}', { label: partition.label }) }}
                    />
                  </TableCell>
                  <TableCell sx={{ fontFamily: logFontFamily }}>{partition.device.replace(/^\/dev\//, '')}</TableCell>
                  <TableCell>
                    {partition.label}
                    {partitionUsage(partition) && (
                      <Tooltip title={partition.mountpoints.join(', ')}>
                        <Typography component='span' variant='body2' color='text.secondary'>
                          {' '}
                          · {partitionUsage(partition)}
                        </Typography>
                      </Tooltip>
                    )}
                  </TableCell>
                  <TableCell>{partition.fsType}</TableCell>
                  <TableCell>
                    <StatusChip result={state.results[partition.role]} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {!!missing.length && (
          <Typography variant='caption' color='text.secondary'>
            {t('Not on this device: %{list}', { list: missing.join(', ') })}
          </Typography>
        )}

        <Box sx={{ mt: 2 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant='caption' color='text.secondary'>
              {statusText}
            </Typography>
            <Typography variant='caption' color='text.secondary'>
              {progress}%
            </Typography>
          </Box>
          <LinearProgress
            variant='determinate'
            value={progress}
            color={summary ? (summary.severity === 'success' ? 'success' : summary.severity) : 'primary'}
            sx={{ height: 6, borderRadius: 3 }}
          />
        </Box>

        {(summary || (state.error && phase !== 'running')) && (
          <Alert severity={summary?.severity ?? 'error'} sx={{ mt: 2 }}>
            <AlertTitle sx={{ mb: summary?.detail || !summary ? 0.5 : 0 }}>
              {summary?.title ?? t('Could not read the partitions')}
            </AlertTitle>
            {summary ? summary.detail : state.error}
          </Alert>
        )}

        <Box sx={{ mt: 2, borderRadius: 1, overflow: 'hidden', backgroundColor: background, color: foreground }}>
          <Box
            component='button'
            type='button'
            onClick={() => setOutputOpen((open) => !open)}
            aria-expanded={outputOpen}
            sx={{
              all: 'unset',
              boxSizing: 'border-box',
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              px: 1,
              height: 32,
              cursor: 'pointer',
              fontSize: '0.8rem',
            }}
          >
            {outputOpen ? <ExpandMoreIcon fontSize='small' /> : <ChevronRightIcon fontSize='small' />}
            {t('Command output')}{' '}
            <Box component='span' sx={{ ml: 'auto', opacity: 0.7 }}>
              {tn(outputLines, '%{count} line', '%{count} lines')}
            </Box>
          </Box>
          {outputOpen && (
            <Box
              component='pre'
              ref={outputRef}
              sx={{
                m: 0,
                px: 1.5,
                py: 1,
                maxHeight: 260,
                overflow: 'auto',
                borderTop: '1px solid rgba(255,255,255,0.12)',
                fontSize: '0.8rem',
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
                fontFamily: logFontFamily,
              }}
            >
              {state.output.length ? state.output.join('\n') : t('No output yet.')}
            </Box>
          )}
        </Box>
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={copyOutput} disabled={!state.output.length} sx={{ mr: 'auto' }}>
          {t('Copy output')}
        </Button>
        <Button variant='outlined' onClick={close}>
          {running ? t('Stop and close') : t('Close')}
        </Button>
        <Button variant='contained' onClick={start} disabled={running || phase === 'loading' || !selected.length}>
          {running ? t('Checking…') : phase === 'finished' ? t('Run again') : t('Start check')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
