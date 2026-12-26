import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { useDataProvider, useNotify } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { errorText } from '../lib/errorText';
import { isFinished } from '../lib/migration64';
import type { MigrationAction, Migrations } from '../types/migration64';

const ACTIVE_REFRESH_MS = 5_000;
const IDLE_REFRESH_MS = 30_000;
const QUERY_KEY = ['migrations64'];

/** The migrations to 64-bit that the server runs, and what can be done with them. */
export const useMigrations64 = () => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [busy, setBusy] = React.useState(false);
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) => dataProvider.getMigrations({ signal }),
    refetchInterval: ({ state }) =>
      state.data?.jobs.some((job) => !isFinished(job)) ? ACTIVE_REFRESH_MS : IDLE_REFRESH_MS,
  });

  const change = async (request: () => Promise<Migrations>): Promise<boolean> => {
    setBusy(true);
    try {
      const migrations = await request();
      // an answer that is still on its way is older
      await queryClient.cancelQueries({ queryKey: QUERY_KEY });
      queryClient.setQueryData(QUERY_KEY, migrations);
      return true;
    } catch (error) {
      notify(errorText(error), { type: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return {
    ...query,
    jobs: query.data?.jobs ?? [],
    paused: query.data?.paused,
    busy,
    start: (deviceUuids: string[], prepareOnly: boolean) =>
      change(() => dataProvider.startMigrations({ deviceUuids, prepareOnly })),
    act: (action: MigrationAction) => change(() => dataProvider.changeMigrations({ action })),
  };
};
