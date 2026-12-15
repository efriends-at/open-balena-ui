import { Box, LinearProgress, Typography } from '@mui/material';
import React from 'react';
import type { DeviceUpdateActivity } from '../lib/deviceUpdateActivity';

// Progress bars under the "Updating" status of the device summary, one per running update.
export const DeviceUpdateProgress: React.FC<{ activities: DeviceUpdateActivity[] }> = ({ activities }) => {
  if (!activities.length) return null;
  return (
    <Box sx={{ mt: 0.5, maxWidth: 260 }}>
      {activities.map((activity) => (
        <Box key={activity.kind} sx={{ mt: 0.5 }}>
          <Typography component='div' variant='caption' color='text.secondary' sx={{ lineHeight: 1.4 }}>
            {activity.label}: {activity.stage}
            {activity.progress !== undefined ? ` · ${activity.progress}%` : ''}
          </Typography>
          <LinearProgress
            aria-label={`${activity.label} update progress`}
            variant={activity.progress === undefined ? 'indeterminate' : 'determinate'}
            value={activity.progress}
          />
        </Box>
      ))}
    </Box>
  );
};

export default DeviceUpdateProgress;
