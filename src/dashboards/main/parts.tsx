import { Alert, Box, Button } from '@mui/material';
import * as React from 'react';
import { PageLoading } from '../../ui/emptyAwareList';
import { t } from '../../i18n';

/** One line of a panel: what it is, and at the right end its value. */
export const PanelRow: React.FC<React.PropsWithChildren<{ end?: React.ReactNode }>> = ({ end, children }) => (
  <Box
    sx={{
      'display': 'flex',
      'alignItems': 'center',
      'gap': 1.5,
      'px': 2,
      'py': 1,
      'fontSize': 14,
      '& + &': { borderTop: 1, borderColor: 'divider' },
    }}
  >
    <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{children}</Box>
    {end != null && <Box sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{end}</Box>}
  </Box>
);

/** A panel's line of text instead of rows, e.g. that there is nothing to show. */
export const PanelNote: React.FC<React.PropsWithChildren> = ({ children }) => (
  <Box sx={{ py: 4, px: 2, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>{children}</Box>
);

/** A panel's content once `data` is there; before, that it loads or why it could not. */
export const Loaded = <T,>({
  data,
  error,
  children,
}: {
  data: T | undefined;
  error: Error | null;
  children: (data: T) => React.ReactNode;
}): React.ReactElement => {
  if (data !== undefined) return <>{children(data)}</>;
  if (error) {
    return (
      <Alert severity='error' sx={{ m: 2 }}>
        {t('Could not load the data: %{error}', { error: error.message })}
      </Alert>
    );
  }
  return <PageLoading />;
};

/** The first `limit` items, and a button that shows the others too. */
export const Limited = <T,>({
  items,
  limit,
  children,
}: {
  items: T[];
  limit: number;
  children: (item: T) => React.ReactNode;
}): React.ReactElement => {
  const [all, setAll] = React.useState(false);
  return (
    <>
      {(all ? items : items.slice(0, limit)).map(children)}
      {!all && items.length > limit && (
        <Button size='small' onClick={() => setAll(true)}>
          {t('Show all %{count}', { count: items.length })}
        </Button>
      )}
    </>
  );
};
