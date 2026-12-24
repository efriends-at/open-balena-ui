import DeveloperBoardIcon from '@mui/icons-material/DeveloperBoard';
import DeviceThermostatIcon from '@mui/icons-material/DeviceThermostat';
import MemoryIcon from '@mui/icons-material/Memory';
import StorageIcon from '@mui/icons-material/Storage';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Box, LinearProgress, Tooltip, Typography } from '@mui/material';
import * as React from 'react';
import { useRecordContext } from 'react-admin';
import { Link } from 'react-router-dom';
import { deviceTabs, deviceUrl } from '../../lib/detailPages';
import { isDeviceOnline } from '../../lib/deviceStatus';
import { usageLevel, formatMegabytes } from '../../lib/deviceUsage';
import { graphicsReserve, type GraphicsReserve } from '../../lib/graphicsMemory';
import { useConfigVariables } from '../../ui/useConfigVariables';
import { t } from '../../i18n';

const LEVEL_COLOR = { ok: 'success', warning: 'warning', critical: 'error' } as const;

// One hardware stat as balenaCloud shows it: icon and name, the value, a thick bar below
// whose colour follows the load (green, orange, red).
const UsageStat: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  percent: number | undefined;
  level: keyof typeof LEVEL_COLOR;
  offline: boolean;
  tooltip?: React.ReactNode;
  /** below the bar, e.g. a warning */
  hint?: React.ReactNode;
}> = ({ icon, label, value, percent, level, offline, tooltip, hint }) => (
  <Tooltip placement='top' arrow title={offline ? t('Unavailable while the device is offline') : (tooltip ?? '')}>
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 20, color: 'text.secondary' }}>
        <Box component='span' sx={{ 'display': 'inline-flex', '& svg': { fontSize: 16 } }}>
          {icon}
        </Box>
        <Typography component='span' variant='caption' sx={{ minWidth: 0, fontWeight: 600 }} noWrap>
          {label}
        </Typography>
      </Box>
      <Typography component='div' variant='body2' noWrap sx={{ minHeight: 22, mb: 0.5 }}>
        {offline || percent === undefined ? '—' : value}
      </Typography>
      <LinearProgress
        variant='determinate'
        aria-label={label}
        color={LEVEL_COLOR[level]}
        value={offline || percent === undefined ? 0 : Math.min(100, Math.max(0, percent))}
        sx={{
          'height': 10,
          'borderRadius': 1,
          'bgcolor': 'action.hover',
          '& .MuiLinearProgress-bar': { borderRadius: 1 },
        }}
      />
      {!offline && hint}
    </Box>
  </Tooltip>
);

/** "320 MB reserved" below the memory bar; opens the configuration variables, where the overlay is set. */
const ReservedMemoryHint: React.FC<{ reserve: GraphicsReserve; uuid: string }> = ({ reserve, uuid }) => (
  <Typography
    component={Link}
    to={deviceUrl(uuid, deviceTabs.configVars.path)}
    variant='caption'
    sx={{
      'display': 'inline-flex',
      'alignItems': 'center',
      'gap': 0.5,
      'mt': 0.5,
      'color': 'warning.main',
      'textDecoration': 'none',
      '&:hover': { textDecoration: 'underline' },
    }}
  >
    <WarningAmberIcon sx={{ fontSize: 16 }} />
    {reserve.megabytes
      ? t('%{size} reserved', { size: formatMegabytes(reserve.megabytes) })
      : t('Memory reserved for graphics')}
  </Typography>
);

const ratio = (used: unknown, total: unknown): number | undefined => {
  const value = (Number(used) / Number(total)) * 100;
  return Number.isFinite(value) ? value : undefined;
};

const UsageWidget = () => {
  const record = useRecordContext();
  const { deviceVars, fleetVars } = useConfigVariables(record);

  if (!record) return null;

  const offline = !isDeviceOnline(record);
  const cpu = Number.isFinite(record['cpu usage']) ? Number(record['cpu usage']) : undefined;
  const temp = Number.isFinite(record['cpu temp']) ? Number(record['cpu temp']) : undefined;
  const memory = ratio(record['memory usage'], record['memory total']);
  const reserve = graphicsReserve(deviceVars.data, fleetVars.data, record['memory total']);
  const storage = ratio(record['storage usage'], record['storage total']);
  const usedOf = (used: unknown, total: unknown) => (
    <>
      {formatMegabytes(used)}
      <Box component='span' sx={{ color: 'text.secondary' }}>
        /{formatMegabytes(total)}
      </Box>
    </>
  );

  // all four in one row (two on narrow screens)
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
        columnGap: 3,
        rowGap: 2,
      }}
    >
      <UsageStat
        icon={<DeveloperBoardIcon />}
        label={t('CPU')}
        value={`${Math.round(cpu ?? 0)}%`}
        percent={cpu}
        level={usageLevel('cpu', cpu)}
        offline={offline}
      />
      <UsageStat
        icon={<DeviceThermostatIcon />}
        label={t('Temperature')}
        value={`${Math.round(temp ?? 0)}°C`}
        percent={temp}
        level={usageLevel('temperature', temp)}
        offline={offline}
      />
      <UsageStat
        icon={<MemoryIcon />}
        label={t('Memory')}
        value={usedOf(record['memory usage'], record['memory total'])}
        percent={memory}
        level={usageLevel('memory', memory)}
        offline={offline}
        tooltip={
          (memory !== undefined || reserve) && (
            <>
              {memory !== undefined && <div>{t('%{percent}% used', { percent: Math.round(memory) })}</div>}
              {reserve && (
                <div>
                  {t(
                    'The graphics overlay (dtoverlay) reserves memory that apps can only use to a limited extent. Without a screen it is not needed.',
                  )}
                </div>
              )}
            </>
          )
        }
        hint={reserve && <ReservedMemoryHint reserve={reserve} uuid={record.uuid} />}
      />
      <UsageStat
        icon={<StorageIcon />}
        label={t('Storage')}
        value={usedOf(record['storage usage'], record['storage total'])}
        percent={storage}
        level={usageLevel('storage', storage)}
        offline={offline}
        tooltip={
          storage !== undefined
            ? t('%{percent}% used', { percent: Math.round(storage) }) +
              (record['storage block device'] ? ` (${record['storage block device']})` : '')
            : undefined
        }
      />
    </Box>
  );
};

export default UsageWidget;
