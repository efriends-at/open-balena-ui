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
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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
import { useAuthProvider, useNotify } from 'react-admin';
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

interface DiskCheckDialogProps {
  device: { 'uuid': string; 'device name': string; 'os version'?: string | null };
  onClose: () => void;
}

const STATUS_CHIP: Record<
  DiskResult['status'],
  { label: string; color: 'default' | 'info' | 'success' | 'warning' | 'error'; icon?: React.ReactElement }
> = {
  idle: { label: 'Not run', color: 'default', icon: <RemoveIcon /> },
  running: { label: 'Checking', color: 'info', icon: <CircularProgress size={12} color='inherit' /> },
  clean: { label: 'Clean', color: 'success', icon: <CheckCircleOutlineIcon /> },
  mounted: { label: 'Mounted', color: 'warning', icon: <WarningAmberIcon /> },
  errors: { label: 'Errors', color: 'error', icon: <ErrorOutlineIcon /> },
  failed: { label: 'Failed', color: 'error', icon: <ErrorOutlineIcon /> },
  missing: { label: 'Not found', color: 'default', icon: <RemoveIcon /> },
};

const StatusChip: React.FC<{ result?: DiskResult }> = ({ result }) => {
  const status = result?.status ?? 'idle';
  const chip = STATUS_CHIP[status];
  const label =
    status === 'errors' && result?.problems
      ? `${result.problems} ${result.problems === 1 ? 'error' : 'errors'}`
      : status === 'failed' && result?.exitCode != null
        ? `Failed (${result.exitCode})`
        : chip.label;
  const tip =
    status === 'mounted'
      ? 'fsck reported problems, but the partition is mounted and changes while it is checked: indicative only'
      : '';
  return (
    <Tooltip title={tip}>
      <Chip size='small' variant='outlined' color={chip.color} icon={chip.icon} label={label} />
    </Tooltip>
  );
};

type Phase = 'loading' | 'ready' | 'running' | 'finished';

export const DiskCheckDialog: React.FC<DiskCheckDialogProps> = ({ device, onClose }) => {
  const authProvider = useAuthProvider();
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

  const request = React.useCallback(
    (body: Record<string, unknown>, signal: AbortSignal) => {
      const jwt = authProvider?.getSession?.()?.jwt;
      if (!jwt) throw new Error('No valid session');
      return fetch('/remote/disk-check', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceUuid: device.uuid, ...body }),
        signal,
      });
    },
    [authProvider, device.uuid],
  );

  const failure = async (response: Response) =>
    ((await response.json().catch(() => undefined)) as { message?: string } | undefined)?.message ??
    `${response.status} ${response.statusText}`;

  // Which partitions does the device have, and which are mounted?
  React.useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    (async () => {
      try {
        const response = await request({ mode: 'list' }, controller.signal);
        if (!response.ok) throw new Error(await failure(response));
        const result = (await response.json()) as { partitions: DiskPartition[]; missing: DiskRole[] };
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
  }, [request]);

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
      const response = await request({ mode: 'check', partitions: roles }, controller.signal);
      if (!response.ok || !response.body) throw new Error(await failure(response));
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      let ended = false;
      for (;;) {
        const { done, value } = await reader.read();
        pending += decoder.decode(value, { stream: !done });
        const lines = pending.split('\n');
        pending = done ? '' : (lines.pop() ?? '');
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as DiskCheckEvent;
          if (event.type === 'end') ended = true;
          apply(event);
        }
        if (done) break;
      }
      if (!ended && !next.error) apply({ type: 'error', message: 'The connection to the device ended early.' });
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
      notify('Output copied to the clipboard', { type: 'success' });
    } catch {
      notify('Could not copy the output', { type: 'error' });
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
      ? `Checking ${current.label} (${checked.indexOf(current.role) + 1}/${checked.length})`
      : 'Starting…'
    : phase === 'finished'
      ? `Finished${elapsed != null ? ` in ${elapsed} s` : ''}`
      : phase === 'loading'
        ? 'Reading the partitions…'
        : `Ready to check ${selected.length} ${selected.length === 1 ? 'partition' : 'partitions'}`;

  return (
    <Dialog open onClose={running ? undefined : close} maxWidth='md' fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>Check disks</DialogTitle>
      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          {device['device name']}
          {device['os version'] ? ` · ${device['os version']}` : ''} · read-only check (fsck -f -n), nothing is repaired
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
                  inputProps={{ 'aria-label': 'Select all partitions' }}
                />
              </TableCell>
              <TableCell>Partition</TableCell>
              <TableCell>Label</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Result</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {phase === 'loading' ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <CircularProgress size={14} /> Reading the partitions…
                  </Box>
                </TableCell>
              </TableRow>
            ) : !state.partitions.length ? (
              <TableRow>
                <TableCell colSpan={5}>No balenaOS partitions found.</TableCell>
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
                      inputProps={{ 'aria-label': `Check ${partition.label}` }}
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
            Not on this device: {missing.join(', ')}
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
              {summary?.title ?? 'Could not read the partitions'}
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
            Command output
            <Box component='span' sx={{ ml: 'auto', opacity: 0.7 }}>
              {outputLines} {outputLines === 1 ? 'line' : 'lines'}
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
              {state.output.length ? state.output.join('\n') : 'No output yet.'}
            </Box>
          )}
        </Box>
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={copyOutput} disabled={!state.output.length} sx={{ mr: 'auto' }}>
          Copy output
        </Button>
        <Button variant='outlined' onClick={close}>
          {running ? 'Stop and close' : 'Close'}
        </Button>
        <Button variant='contained' onClick={start} disabled={running || phase === 'loading' || !selected.length}>
          {running ? 'Checking…' : phase === 'finished' ? 'Run again' : 'Start check'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
