import { useQuery } from '@tanstack/react-query';
import { useDataProvider } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';

const ACTIVE_REFRESH_MS = 10_000;
const IDLE_REFRESH_MS = 30_000;

/** Refresh of something that runs or not: more often while it runs. */
export const processRefreshMs = (running: boolean): number => (running ? ACTIVE_REFRESH_MS : IDLE_REFRESH_MS);

/** The running rollouts of all fleets, shared by the app bar and the status page. */
export const useActiveRollouts = () => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  return useQuery({
    queryKey: ['active rollouts'],
    queryFn: ({ signal }) => dataProvider.getActiveRollouts({ signal }),
    refetchInterval: ({ state }) => processRefreshMs(Boolean(state.data?.rollouts.length)),
  });
};
