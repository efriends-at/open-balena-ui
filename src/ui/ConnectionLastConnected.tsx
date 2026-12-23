import { Box, Tooltip } from '@mui/material';
import { formatDateTime, formatElapsedDuration } from '../i18n/dateTime';
import React from 'react';
import { t } from '../i18n';

const ConnectionLastConnected: React.FC<{ connected: boolean; timestamp: unknown }> = ({ connected, timestamp }) => {
  const referenceDate = new Date(String(timestamp ?? ''));
  if (Number.isNaN(referenceDate.getTime())) return connected ? t('Connected') : t('Never connected');
  const duration = formatElapsedDuration(referenceDate);

  return (
    <Tooltip placement='top' arrow title={t('Last connected %{date}', { date: formatDateTime(referenceDate) })}>
      <Box
        component='span'
        className='connection-last-connected'
        sx={{ display: 'inline-flex', flexWrap: 'wrap', columnGap: '0.35em' }}
      >
        {connected ? (
          <>
            <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
              {t('Connected')}
            </Box>
            <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
              {t('(for %{duration})', { duration })}
            </Box>
          </>
        ) : (
          <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
            {t('%{duration} ago', { duration })}
          </Box>
        )}
      </Box>
    </Tooltip>
  );
};

export default ConnectionLastConnected;
