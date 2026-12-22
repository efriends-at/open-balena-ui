// Rows of the "Overrides of NAME" list: the devices' overrides next to the fleet's value.

import { fleetValueLookup, loadFleetValues } from './fleetValues';
import {
  ALL_SERVICES,
  loadOverrides,
  type FleetVarKind,
  type OverridesDataProvider,
  type VarOverride,
} from './varOverrides';

export interface OverrideScope {
  kind: FleetVarKind;
  fleetId: number;
  /** undefined: of every variable */
  name?: string;
  serviceId?: number;
}

/** An override as a list row; the field names are what the list shows, filters and exports. */
export interface OverrideRow {
  /** the override's key */
  'id': string;
  'device name': string;
  'device uuid': string;
  'service name': string;
  'name': string;
  /** undefined: the fleet has no such variable */
  'fleet value'?: string;
  'device value': string;
  'override': VarOverride;
}

export const loadOverrideRows = async (
  dp: OverridesDataProvider,
  { kind, fleetId, name, serviceId }: OverrideScope,
): Promise<OverrideRow[]> => {
  const [overrides, fleetValues] = await Promise.all([
    loadOverrides(dp, kind, fleetId, name, serviceId),
    loadFleetValues(dp, kind, fleetId),
  ]);
  const fleetValueOf = fleetValueLookup(fleetValues);
  return overrides.map((override) => ({
    'id': override.key,
    'device name': override.deviceName || `#${override.deviceId}`,
    'device uuid': override.deviceUuid,
    'service name': override.serviceName ?? ALL_SERVICES,
    'name': override.name,
    'fleet value': fleetValueOf(override.name, override.serviceId ?? serviceId)?.value,
    'device value': override.value,
    override,
  }));
};
