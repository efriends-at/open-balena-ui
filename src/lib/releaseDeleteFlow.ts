import { t, tn } from '../i18n';

export interface ReleaseDeleteFlow {
  /** Performs the deletion (single release or bulk). */
  performDelete: () => Promise<unknown>;
  notifySuccess: () => void;
  notifyFailure: (message: string) => void;
  /**
   * Steps to run after a successful delete (unselect, refresh, redirect). A failure here is logged,
   * never reported as a failed delete: the releases are already gone at this point.
   */
  afterSuccess: Array<() => void>;
}

/** Runs a release delete and its follow-up steps. Resolves to true when the delete succeeded. */
export const runReleaseDelete = async ({
  performDelete,
  notifySuccess,
  notifyFailure,
  afterSuccess,
}: ReleaseDeleteFlow): Promise<boolean> => {
  try {
    await performDelete();
  } catch (error) {
    notifyFailure(error instanceof Error ? error.message : t('Unknown error'));
    return false;
  }

  notifySuccess();
  for (const step of afterSuccess) {
    try {
      step();
    } catch (error) {
      console.error('Release(s) deleted, but a follow-up step failed:', error);
    }
  }
  return true;
};

interface UsageDataProvider {
  getList(
    resource: string,
    params: {
      pagination: { page: number; perPage: number };
      sort: { field: string; order: 'ASC' | 'DESC' };
      filter: Record<string, unknown>;
    },
  ): Promise<{ data: unknown[]; total?: number }>;
}

export interface ReleaseUsage {
  /** devices that run, are pinned to or are operated by one of the releases */
  devices: number;
  /** fleets whose target is one of the releases */
  fleets: number;
}

/**
 * Whether the releases are still in use, in a few sequential requests for all of them together
 * (not two per release in parallel, which exhausts the API's DB pool). `pinnedField` is the
 * API version's name of the device's pinned-release field.
 */
export const releaseUsage = async (
  dataProvider: UsageDataProvider,
  releaseIds: unknown[],
  pinnedField: string,
): Promise<ReleaseUsage> => {
  const count = async (resource: string, field: string): Promise<Set<unknown>> => {
    const result = await dataProvider.getList(resource, {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: 'id', order: 'ASC' },
      filter: { [field]: releaseIds },
    });
    return new Set(result.data.map((record) => (record as { id?: unknown }).id));
  };
  const devices = new Set<unknown>();
  for (const field of ['is running-release', pinnedField, 'should be operated by-release']) {
    for (const id of await count('device', field)) devices.add(id);
  }
  const fleets = await count('application', 'should be running-release');
  return { devices: devices.size, fleets: fleets.size };
};

export const releaseUsageMessage = ({ devices, fleets }: ReleaseUsage): string | undefined => {
  const parts = [
    devices ? tn(devices, '%{count} device', '%{count} devices') : '',
    fleets ? tn(fleets, '%{count} fleet (target release)', '%{count} fleets (target release)') : '',
  ].filter(Boolean);
  return parts.length ? t('still in use by %{list}', { list: parts.join(t(' and ')) }) : undefined;
};
