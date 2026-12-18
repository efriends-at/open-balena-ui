import React from 'react';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LanIcon from '@mui/icons-material/Lan';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useTheme,
} from '@mui/material';
import { useAuthProvider, useRecordContext } from 'react-admin';
import {
  formatBytes,
  formatRate,
  INTERFACE_LABEL,
  interfaceRates,
  NETWORK_INTERVAL_SECONDS,
  totalRates,
  type InterfaceRate,
  type NetworkEvent,
  type NetworkSample,
} from '../lib/deviceNetwork';
import { logFontFamily } from '../lib/deviceLogs';

const HISTORY = 60; // 2 minutes at 2 s

type Point = { rx: number; tx: number };

const usePageVisible = () => {
  const [visible, setVisible] = React.useState(() => document.visibilityState !== 'hidden');
  React.useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return visible;
};

const RateChart: React.FC<{ points: Point[] }> = ({ points }) => {
  const theme = useTheme();
  const width = 440;
  const height = 80;
  const max = Math.max(1250, ...points.flatMap((p) => [p.rx, p.tx])) * 1.15;
  const step = width / (HISTORY - 1);
  const offset = HISTORY - points.length;
  const line = (key: keyof Point) =>
    points
      .map((p, i) => `${((offset + i) * step).toFixed(1)},${(height - 2 - (p[key] / max) * (height - 10)).toFixed(1)}`)
      .join(' ');
  return (
    <Box
      component='svg'
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio='none'
      role='img'
      aria-label='Download and upload rate of the last 2 minutes'
      sx={{ width: '100%', height, display: 'block' }}
    >
      <line x1={0} x2={width} y1={height - 1} y2={height - 1} stroke={theme.palette.divider} />
      <text x={2} y={10} fontSize={10} fill={theme.palette.text.secondary}>
        {formatRate(max)}
      </text>
      {points.length > 1 && (
        <>
          <polyline
            fill='none'
            stroke={theme.palette.info.main}
            strokeWidth={1.5}
            points={line('rx')}
            vectorEffect='non-scaling-stroke'
          />
          <polyline
            fill='none'
            stroke={theme.palette.warning.main}
            strokeWidth={1.5}
            points={line('tx')}
            vectorEffect='non-scaling-stroke'
          />
        </>
      )}
    </Box>
  );
};

const Total: React.FC<{ icon: React.ReactNode; label: string; value?: number }> = ({ icon, label, value }) => (
  <Box>
    <Box
      sx={{
        'display': 'flex',
        'alignItems': 'center',
        'gap': 0.5,
        'color': 'text.secondary',
        '& svg': { fontSize: 16 },
      }}
    >
      {icon}
      <Typography variant='caption' sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
    </Box>
    <Typography variant='body2' sx={{ fontVariantNumeric: 'tabular-nums' }}>
      {formatRate(value)}
    </Typography>
  </Box>
);

// Live up/download rates of the device, in total and per interface. Collapsed by default; it only
// streams (host OS SSH) while it is open, the page is visible and the device is connected.
const DeviceNetwork: React.FC = () => {
  const record = useRecordContext();
  const authProvider = useAuthProvider();
  const theme = useTheme();
  const visible = usePageVisible();
  const [open, setOpen] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const [rates, setRates] = React.useState<InterfaceRate[]>([]);
  const [history, setHistory] = React.useState<Point[]>([]);
  const [error, setError] = React.useState<string>();
  const [attempt, setAttempt] = React.useState(0);
  const uuid = record?.uuid as string | undefined;
  const connected = record?.['is connected to vpn'] === true;
  const streaming = open && visible && connected && !!uuid && !error;

  React.useEffect(() => {
    if (!streaming) return;
    const controller = new AbortController();
    let previous: NetworkSample | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const jwt = authProvider?.getSession?.()?.jwt;
      if (!jwt) throw new Error('No valid session');
      const response = await fetch('/remote/network', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceUuid: uuid }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => undefined)) as { message?: string } | undefined;
        throw new Error(body?.message ?? `${response.status} ${response.statusText}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      for (;;) {
        const { done, value } = await reader.read();
        pending += decoder.decode(value, { stream: !done });
        const lines = pending.split('\n');
        pending = done ? '' : (lines.pop() ?? '');
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as NetworkEvent;
          if (event.type === 'error') throw new Error(event.message);
          if (event.type !== 'sample') continue;
          const current = interfaceRates(event.sample, previous);
          previous = event.sample;
          setRates(current);
          const total = totalRates(current);
          if (total.rx !== undefined || total.tx !== undefined) {
            setHistory((points) => [...points, { rx: total.rx ?? 0, tx: total.tx ?? 0 }].slice(-HISTORY));
          }
        }
        if (done) break;
      }
      // the sampler ends after 30 min: continue while the panel is still open
      restart = setTimeout(() => setAttempt((n) => n + 1), 500);
    })().catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => {
      controller.abort();
      if (restart) clearTimeout(restart);
    };
  }, [streaming, uuid, authProvider, attempt]);

  if (!record) return null;
  const total = totalRates(rates);
  const shown = rates.filter((rate) => showAll || rate.kind !== 'internal');
  const hidden = rates.length - rates.filter((rate) => rate.kind !== 'internal').length;
  const status = !connected
    ? 'The device is not connected'
    : !visible
      ? 'Paused'
      : error
        ? undefined
        : rates.length
          ? `Live · every ${NETWORK_INTERVAL_SECONDS} s`
          : 'Connecting…';

  return (
    <Box>
      <Box
        component='button'
        type='button'
        onClick={() => {
          if (!open) setError(undefined);
          setOpen(!open);
        }}
        aria-expanded={open}
        sx={{
          all: 'unset',
          boxSizing: 'border-box',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1.5,
          height: 44,
          cursor: 'pointer',
          borderBottom: open ? 1 : 0,
          borderColor: 'divider',
        }}
      >
        {open ? <ExpandMoreIcon fontSize='small' /> : <ChevronRightIcon fontSize='small' />}
        <LanIcon fontSize='small' sx={{ color: 'text.secondary' }} />
        <Typography variant='subtitle2'>Network</Typography>
        {open && status && (
          <Chip
            size='small'
            variant='outlined'
            color={status.startsWith('Live') ? 'success' : 'default'}
            label={status}
            sx={{ ml: 1 }}
          />
        )}
        {open && rates.length > 0 && (
          <Typography variant='caption' color='text.secondary' sx={{ ml: 'auto', fontVariantNumeric: 'tabular-nums' }}>
            ↓ {formatRate(total.rx)} · ↑ {formatRate(total.tx)}
          </Typography>
        )}
      </Box>

      {open && (
        <Box sx={{ p: 1.5 }}>
          {error ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant='body2' color='error' sx={{ flex: 1 }}>
                Could not read the network counters: {error}
              </Typography>
              <Button variant='outlined' onClick={() => setError(undefined)}>
                Retry
              </Button>
            </Box>
          ) : !connected ? (
            <Typography variant='body2' color='text.secondary'>
              Network rates are read live from the device and need its VPN connection.
            </Typography>
          ) : !rates.length ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary' }}>
              <CircularProgress size={14} /> <Typography variant='body2'>Reading the network counters…</Typography>
            </Box>
          ) : (
            <>
              <Box sx={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr)', gap: 2, alignItems: 'center' }}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Total
                    icon={<ArrowDownwardIcon sx={{ color: theme.palette.info.main }} />}
                    label='Download'
                    value={total.rx}
                  />
                  <Total
                    icon={<ArrowUpwardIcon sx={{ color: theme.palette.warning.main }} />}
                    label='Upload'
                    value={total.tx}
                  />
                  <Typography variant='caption' color='text.secondary'>
                    Last 2 min · physical interfaces
                  </Typography>
                </Box>
                <RateChart points={history} />
              </Box>

              <Table size='small' sx={{ 'mt': 1.5, 'tableLayout': 'fixed', '& td, & th': { px: 1 } }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: '26%' }}>Interface</TableCell>
                    <TableCell sx={{ width: '22%' }}>Address</TableCell>
                    <TableCell align='right'>↓ Rate</TableCell>
                    <TableCell align='right'>↑ Rate</TableCell>
                    <TableCell align='right' sx={{ width: '26%' }}>
                      Since boot ↓ / ↑
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shown.map((rate) => (
                    <TableRow key={rate.name} sx={rate.up ? undefined : { '& td': { color: 'text.secondary' } }}>
                      <TableCell>
                        <Box component='span' sx={{ fontFamily: logFontFamily, fontSize: '0.8rem' }}>
                          {rate.name}
                        </Box>{' '}
                        <Chip size='small' label={INTERFACE_LABEL[rate.kind]} sx={{ height: 20, fontSize: '0.7rem' }} />
                      </TableCell>
                      <TableCell sx={{ fontFamily: logFontFamily, fontSize: '0.8rem' }}>
                        {rate.addresses.join(', ') || '—'}
                      </TableCell>
                      <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {rate.up ? formatRate(rate.rxRate) : 'down'}
                      </TableCell>
                      <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {rate.up ? formatRate(rate.txRate) : ''}
                      </TableCell>
                      <TableCell align='right' sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                        {formatBytes(rate.rxTotal)} / {formatBytes(rate.txTotal)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {hidden > 0 && (
                <Button variant='text' size='small' onClick={() => setShowAll((value) => !value)} sx={{ mt: 0.5 }}>
                  {showAll ? 'Hide internal interfaces' : `Show ${hidden} internal interfaces (Docker, loopback)`}
                </Button>
              )}
            </>
          )}
        </Box>
      )}
    </Box>
  );
};

export default DeviceNetwork;
