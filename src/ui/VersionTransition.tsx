import * as React from 'react';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { Box, Stack, Tooltip } from '@mui/material';
import DeviceUpdateStatusIcon, { type DeviceUpdateStatus } from './DeviceUpdateStatusIcon';
import { t } from '../i18n';

/**
 * What a device runs and, while it is not there yet, where it is going: "icon current → target".
 * Release, Host OS and Supervisor look the same everywhere because they are all drawn here.
 */
export const VersionTransition: React.FC<{
  current?: React.ReactNode;
  target?: React.ReactNode;
  /** set while the target is not reached: waiting for the update, or updating */
  status?: DeviceUpdateStatus;
  /** what the status icon says on hover */
  detail?: string;
  note?: React.ReactNode;
}> = ({ current, target, status, detail, note }) => (
  // a Stack: it wraps on the device page and stays on one line in a table (customTheme)
  <Stack
    component='span'
    direction='row'
    sx={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5, verticalAlign: 'middle' }}
  >
    {status ? (
      <Tooltip title={detail ?? ''}>
        <Box component='span' sx={{ display: 'inline-flex' }}>
          <DeviceUpdateStatusIcon
            status={status}
            fontSize='small'
            color={status === 'updating' ? 'info' : 'warning'}
            aria-label={detail}
          />
        </Box>
      </Tooltip>
    ) : null}
    {current}
    {target ? (
      // the arrow stays with the target when the line wraps
      <Box component='span' sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
        <ArrowForwardIcon fontSize='small' sx={{ color: 'text.secondary' }} aria-label={t('updating to')} />
        {target}
      </Box>
    ) : null}
    {note}
  </Stack>
);

export default VersionTransition;
