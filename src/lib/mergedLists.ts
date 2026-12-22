// Lists whose rows come from several resources: a device's variables with the inherited fleet ones,
// a fleet's variables with those of its services, and the device overrides of a fleet variable. The list asks for them with its `meta`; the data
// provider loads all rows and filters, sorts and pages them in the browser.

import { sortedPage, type ListParams } from './clientSort';
import { loadDeviceVarRows, type DeviceVarScope } from './deviceVarRows';
import { loadFleetVarRows, type FleetVarScope } from './fleetVarRows';
import { matchesListFilter } from './genericFilter';
import { loadOverrideRows, type OverrideScope } from './overrideRows';
import type { OverridesDataProvider } from './varOverrides';

export type MergedListMeta =
  { deviceVars: DeviceVarScope } | { fleetVars: FleetVarScope } | { overrides: OverrideScope };

const loadRows = (dp: OverridesDataProvider, meta: MergedListMeta): Promise<object[]> => {
  if ('deviceVars' in meta) return loadDeviceVarRows(dp, meta.deviceVars);
  if ('fleetVars' in meta) return loadFleetVarRows(dp, meta.fleetVars);
  return loadOverrideRows(dp, meta.overrides);
};

export const isMergedList = (meta: unknown): meta is MergedListMeta =>
  !!meta && typeof meta === 'object' && ['deviceVars', 'fleetVars', 'overrides'].some((key) => key in meta);

export const getMergedList = async (dp: OverridesDataProvider, meta: MergedListMeta, params: ListParams) => {
  const rows = (await loadRows(dp, meta)) as Record<string, unknown>[];
  return sortedPage(
    rows.filter((row) => matchesListFilter(row, params.filter)),
    (row) => row[params.sort.field],
    params,
  );
};
