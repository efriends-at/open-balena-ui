import { Box, CircularProgress, useTheme, type SxProps, type Theme } from '@mui/material';
import { useIsFetching } from '@tanstack/react-query';
import React from 'react';
import { RefreshIconButton } from 'react-admin';
import { nextManualRefresh, type ManualRefresh } from '../lib/loadingIndicator';

// If a clicked refresh starts no fetch at all (nothing mounted to refetch), stop spinning after this.
const manualStartTimeoutMs = 1500;

/** react-admin's LoadingIndicator, but it only spins for a refresh the user clicked (see lib/loadingIndicator). */
const QuietLoadingIndicator: React.FC<{ sx?: SxProps<Theme> }> = ({ sx }) => {
  const theme = useTheme();
  const fetching = useIsFetching();
  const [manual, setManual] = React.useState<ManualRefresh>('idle');

  React.useEffect(() => setManual((s) => nextManualRefresh(s, fetching)), [fetching]);
  React.useEffect(() => {
    if (manual !== 'requested') return undefined;
    const t = window.setTimeout(() => setManual((s) => (s === 'requested' ? 'idle' : s)), manualStartTimeoutMs);
    return () => window.clearTimeout(t);
  }, [manual]);

  const loading = manual !== 'idle';
  return (
    <Box sx={[{ position: 'relative' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <RefreshIconButton sx={{ opacity: loading ? 0 : 1 }} onClick={() => setManual('requested')} />
      {loading && (
        <CircularProgress
          color='inherit'
          size={theme.spacing(2)}
          thickness={6}
          sx={{ position: 'absolute', top: '30%', left: '30%' }}
        />
      )}
    </Box>
  );
};

export default QuietLoadingIndicator;
