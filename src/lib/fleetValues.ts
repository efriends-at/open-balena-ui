// The fleet's variables (or tags) that apply to a device, to show next to the device's own values.

import { getAll } from './clientSort';
import { fleetResource, hasServiceColumn, refId, type FleetVarKind, type OverridesDataProvider } from './varOverrides';

export interface NamedValue {
  /** of the fleet record with this value */
  id: number;
  kind: FleetVarKind;
  name: string;
  value: string;
  /** undefined: for all services */
  serviceId?: number;
}

/** Finds the fleet's entry for a name: the service's own one, else the one for all services. */
export const fleetValueLookup = <T extends Pick<NamedValue, 'name' | 'serviceId'>>(entries: T[]) => {
  const keyOf = (name: string, serviceId?: number) => `${serviceId ?? '*'}:${name}`;
  const byKey = new Map(entries.map((entry) => [keyOf(entry.name, entry.serviceId), entry]));
  return (name: string, serviceId?: number): T | undefined =>
    byKey.get(keyOf(name, serviceId)) ?? byKey.get(keyOf(name));
};

/** All values of a fleet; environment variables include those of its single services. */
export const loadFleetValues = async (
  dp: OverridesDataProvider,
  kind: FleetVarKind,
  fleetId: number,
): Promise<NamedValue[]> => {
  const load = async (source: FleetVarKind, filter: Record<string, unknown>) => {
    const { resource, nameField } = fleetResource(source);
    const records = await getAll(dp, resource, filter);
    return records.map((record) => ({
      id: Number(record.id),
      kind: source,
      name: String(record[nameField] ?? ''),
      value: record.value ?? '',
      ...(source === 'service' ? { serviceId: refId(record.service) } : {}),
    }));
  };
  const parts = hasServiceColumn(kind)
    ? [load('env', { application: fleetId }), load('service', { 'service/application@eq': fleetId })]
    : [load(kind, { application: fleetId })];
  return (await Promise.all(parts)).flat();
};
