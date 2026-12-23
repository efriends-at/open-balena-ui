import { Box } from '@mui/material';
import * as React from 'react';
import { t } from '../i18n';
import { deviceStateColor } from '../lib/deviceStatus';

/** A device's state (getDeviceOverallState) in its status color. */
export const DeviceStateText: React.FC<{ state: string }> = ({ state }) => (
  <Box component='strong' sx={{ color: deviceStateColor(state) }}>
    {t(state)}
  </Box>
);
