// Rows of a device's variables / tags view: the device's own records plus the fleet records it
// inherits (like balenaCloud's device variables page). A device record overrides the fleet record
// with the same name (tags: same tag key; service variables: same name and service), so inherited
// rows are only fleet records without a device value, and device rows carry the fleet value they
// replace.

import { getAll } from './clientSort';
import { listPath } from './deviceListLink';
import { GENERIC_FILTER, type Condition } from './genericFilter';
import { fleetResource, getManyById, refId, type FleetVarKind, type OverridesDataProvider } from './varOverrides';

/**
 * The field names are what the list shows, filters and exports ("Service name", "Fleet value", ...),
 * so they are written like the API's fields.
 */
export interface DeviceVarRow {
  /** own records keep their id, so that edit, delete and selection act on them; inherited: 'fleet:<id>' */
  'id': number | string;
  'name': string;
  'value': string;
  /** 'device' = own value (editable), 'fleet' = inherited from the fleet (can be overridden) */
  'source': 'device' | 'fleet';
  /** device rows only: the fleet value this device value overrides (undefined = no fleet value) */
  'fleet value'?: string;
  /** service variables only */
  'service name'?: string;
  /** service variables only: the service and the device's install of it */
  'ref'?: { serviceId?: number; serviceInstallId?: number };
}

type VarRecord = Record<string, any>;

interface Item extends Pick<DeviceVarRow, 'name' | 'value' | 'service name' | 'ref'> {
  key: string;
  id: number;
}

const mergeItems = (deviceItems: Item[], fleetItems: Item[]): DeviceVarRow[] => {
  const fleetByKey = new Map(fleetItems.map((item) => [item.key, item]));
  const own = new Set(deviceItems.map((item) => item.key));
  const rows: DeviceVarRow[] = [
    ...deviceItems.map(({ key, ...item }) => {
      const fleet = fleetByKey.get(key);
      return { ...item, source: 'device' as const, ...(fleet ? { 'fleet value': fleet.value } : {}) };
    }),
    ...fleetItems
      .filter((item) => !own.has(item.key))
      .map(({ key, ...item }) => ({ ...item, id: `fleet:${item.id}`, source: 'fleet' as const })),
  ];
  return rows.sort(
    (a, b) => (a['service name'] ?? '').localeCompare(b['service name'] ?? '') || a.name.localeCompare(b.name),
  );
};

/** Env / config variables (nameField 'name') and tags (nameField 'tag key'). */
export const mergeDeviceAndFleetVars = (
  deviceVars: VarRecord[],
  fleetVars: VarRecord[],
  nameField = 'name',
): DeviceVarRow[] => {
  const toItem = (v: VarRecord): Item => ({
    key: String(v[nameField]),
    id: Number(v.id),
    name: String(v[nameField] ?? ''),
    value: v.value ?? '',
  });
  return mergeItems(deviceVars.map(toItem), fleetVars.map(toItem));
};

/**
 * Service variables of one device: its device service environment variables plus the fleet's
 * service environment variables of the services installed on the device. Matched by service and
 * name. `serviceInstalls` are the device's service installs, `services` their services.
 */
export const mergeDeviceAndServiceVars = (
  deviceServiceVars: VarRecord[],
  serviceVars: VarRecord[],
  serviceInstalls: VarRecord[],
  services: VarRecord[],
): DeviceVarRow[] => {
  const serviceName = new Map(services.map((s) => [Number(s.id), String(s['service name'] ?? '')]));
  const serviceOfInstall = new Map<number, number>();
  const installOfService = new Map<number, number>();
  for (const si of serviceInstalls) {
    const serviceId = refId(si['installs-service']);
    if (serviceId == null) continue;
    serviceOfInstall.set(Number(si.id), serviceId);
    installOfService.set(serviceId, Number(si.id));
  }
  const item = (v: VarRecord, serviceId: number | undefined, installId: number | undefined): Item => ({
    'key': `${serviceId ?? '?'}:${v.name}`,
    'id': Number(v.id),
    'name': String(v.name ?? ''),
    'value': v.value ?? '',
    'service name': serviceId != null ? (serviceName.get(serviceId) ?? `#${serviceId}`) : '',
    'ref': { serviceId, serviceInstallId: installId },
  });
  const deviceItems = deviceServiceVars.map((v) => {
    const installId = refId(v['service install']);
    return item(v, installId != null ? serviceOfInstall.get(installId) : undefined, installId);
  });
  const fleetItems = serviceVars
    .map((v) => ({ v, serviceId: refId(v.service) }))
    .filter(({ serviceId }) => serviceId != null && installOfService.has(serviceId))
    .map(({ v, serviceId }) => item(v, serviceId, installOfService.get(serviceId as number)));
  return mergeItems(deviceItems, fleetItems);
};

/** Device-level resource of each kind (its name field is the fleet resource's). */
export const deviceResource = (kind: FleetVarKind): string =>
  ({
    env: 'device environment variable',
    config: 'device config variable',
    tag: 'device tag',
    service: 'device service environment variable',
  })[kind];

export interface DeviceVarScope {
  kind: FleetVarKind;
  deviceId: number;
  fleetId: number;
}

/** One device's own and inherited variables. */
export const loadDeviceVarRows = async (dp: OverridesDataProvider, { kind, deviceId, fleetId }: DeviceVarScope) => {
  const { resource, nameField } = fleetResource(kind);
  if (kind !== 'service') {
    const [own, inherited] = await Promise.all([
      getAll(dp, deviceResource(kind), { device: deviceId }),
      getAll(dp, resource, { application: fleetId }),
    ]);
    return mergeDeviceAndFleetVars(own, inherited, nameField);
  }
  // by the device's service installs and their services
  const installs = await getAll(dp, 'service install', { device: deviceId });
  if (!installs.length) return [];
  const serviceIds = [
    ...new Set(installs.map((si) => refId(si['installs-service'])).filter((id): id is number => id != null)),
  ];
  const [own, inherited, services] = await Promise.all([
    getAll(dp, deviceResource(kind), { 'service install@in': installs.map((si) => Number(si.id)) }),
    serviceIds.length ? getAll(dp, resource, { 'service@in': serviceIds }) : [],
    getManyById(dp, 'service', serviceIds),
  ]);
  return mergeDeviceAndServiceVars(own, inherited, installs, [...services.values()]);
};

/** The fleet's list of this kind, filtered by the fleet (for service variables also the service) and the name. */
export const fleetVarPath = (kind: FleetVarKind, fleetId: number, row: DeviceVarRow): string => {
  const { resource, nameField } = fleetResource(kind);
  const conditions: Condition[] = [{ field: nameField, operator: 'eq', value: row.name }];
  if (kind === 'service') {
    conditions.unshift({ field: 'service/service name', operator: 'eq', value: row['service name'] });
  }
  return listPath(resource, {
    [kind === 'service' ? 'service/application@eq' : 'application']: fleetId,
    [GENERIC_FILTER]: conditions,
  });
};
