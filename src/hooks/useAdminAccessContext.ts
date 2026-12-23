import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { useDataProvider, useNotify } from 'react-admin';
import type { AdminAccessContext, OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { t } from '../i18n';

interface AdminAccessContextState {
  context?: AdminAccessContext;
  error?: Error;
  isPending: boolean;
}

// The user's role changes rarely; pages share one answer instead of asking again on every visit.
const STALE_MS = 5 * 60_000;

/**
 * The signed-in user's access (admin flags, own ids). `includeApiKeys` adds the API keys the user
 * may manage, which only the API key list needs and which take the server much longer to work out.
 */
export const useAdminAccessContext = ({
  includeApiKeys = false,
}: { includeApiKeys?: boolean } = {}): AdminAccessContextState => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const notify = useNotify();
  const query = useQuery({
    queryKey: ['adminAccessContext', includeApiKeys],
    // not cancelled when the page changes: the answer is shared and soon needed again
    queryFn: () => dataProvider.getAdminAccessContext({ includeApiKeys }),
    staleTime: STALE_MS,
    retry: false,
    // after a failure, pages do not ask again on every visit (that only adds to the failures)
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });

  const error = query.error
    ? query.error instanceof Error
      ? query.error
      : new Error(t('Unable to determine administrator access.'))
    : undefined;
  React.useEffect(() => {
    if (error) notify(error.message, { type: 'error' });
  }, [error, notify]);

  return { context: query.data, error, isPending: query.isPending };
};
