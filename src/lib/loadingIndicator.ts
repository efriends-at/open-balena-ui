// The app bar's refresh button stays still: no spinner for background polling (device lists refetch every 1–30 s)
// or for loads when switching views. It only spins after the user clicks it, until that refresh is done.

export type ManualRefresh = 'idle' | 'requested' | 'fetching';

/** Tracks a clicked refresh: it starts fetching asynchronously, and ends when nothing fetches any more. */
export const nextManualRefresh = (state: ManualRefresh, fetching: number): ManualRefresh => {
  if (state === 'requested') return fetching > 0 ? 'fetching' : 'requested';
  if (state === 'fetching') return fetching > 0 ? 'fetching' : 'idle';
  return 'idle';
};
