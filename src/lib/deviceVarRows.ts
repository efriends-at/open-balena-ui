// Rows of a device's variables / tags view: the device's own records plus the fleet records it
// inherits (like balenaCloud's device variables page). A device record overrides the fleet record
// with the same name (tags: same tag key), so inherited rows are only fleet records without a device
// value, and device rows also carry the fleet value they replace.
//
// Environment variables apply to all services or to one: both are in one list, matched by service
// and name (a variable of one service also overrides the fleet's variable for all services).

import { getAll } from './clientSort';
import { fleetValueLookup } from './fleetValues';
import { listPath } from './deviceListLink';
import { GENERIC_FILTER, type Condition } from './genericFilter';
import {
  ALL_SERVICES,
  fleetResource,
  getManyById,
  refId,
  type FleetVarKind,
  type OverridesDataProvider,
} from './varOverrides';

/** The lists of the device page; 'env' includes the variables of single services. */
export type DeviceVarKind = Exclude<FleetVarKind, 'service'>;

/** What the row's buttons and links act on (an object: neither shown, filtered nor exported). */
interface RowRef {
  /** 'service': a variable of one service */
  kind: FleetVarKind;
  /** the row's own record; for inherited rows the fleet's */
  resource: string;
  id: number;
  /** the device's install of the row's service */
  serviceInstallId?: number;
  /** kind of the fleet record this device value overrides */
  overrides?: FleetVarKind;
}

/**
 * The field names are what the list shows, filters and exports ("Service name", "Fleet value", ...),
 * so they are written like the API's fields.
 */
export interface DeviceVarRow {
  /** `<resource>:<id>` of the record: unique across the merged resources */
  'id': string;
  'name': string;
  /** undefined: inherited from the fleet */
  'device value'?: string;
  /** undefined: the fleet has no such variable */
  'fleet value'?: string;
  /** 'device' = own value (editable), 'fleet' = inherited from the fleet (can be overridden) */
  'source': 'device' | 'fleet';
  /** environment variables only */
  'service name'?: string;
  'ref': RowRef;
}

type VarRecord = Record<string, any>;

/** Device-level resource of each kind (its name field is the fleet resource's). */
export const deviceResource = (kind: FleetVarKind): string =>
  ({
    env: 'device environment variable',
    config: 'device config variable',
    tag: 'device tag',
    service: 'device service environment variable',
  })[kind];

interface Item extends Pick<DeviceVarRow, 'name' | 'service name' | 'ref'> {
  value: string;
  /** undefined: for all services */
  serviceId?: number;
}

const toItem = (
  kind: FleetVarKind,
  resource: string,
  record: VarRecord,
  service?: Pick<Item, 'service name' | 'serviceId'> & { serviceInstallId?: number },
): Item => ({
  name: String(record[fleetResource(kind).nameField] ?? ''),
  value: record.value ?? '',
  ...(service
    ? { 'service name': service['service name'], 'serviceId': service.serviceId }
    : kind === 'env'
      ? { 'service name': ALL_SERVICES }
      : {}),
  ref: { kind, resource, id: Number(record.id), serviceInstallId: service?.serviceInstallId },
});

const mergeItems = (deviceItems: Item[], fleetItems: Item[]): DeviceVarRow[] => {
  const keyOf = (name: string, serviceId?: number) => `${serviceId ?? '*'}:${name}`;
  const fleetItemOf = fleetValueLookup(fleetItems);
  const own = new Set(deviceItems.map((item) => keyOf(item.name, item.serviceId)));
  const toRow = ({ serviceId, value, ...item }: Item, source: DeviceVarRow['source']): DeviceVarRow => ({
    ...item,
    id: `${item.ref.resource}:${item.ref.id}`,
    source,
    [`${source} value`]: value,
  });
  const rows = [
    ...deviceItems.map((item) => {
      const fleet = fleetItemOf(item.name, item.serviceId);
      const row = toRow(item, 'device');
      return fleet ? { ...row, 'fleet value': fleet.value, 'ref': { ...row.ref, overrides: fleet.ref.kind } } : row;
    }),
    ...fleetItems.filter((item) => !own.has(keyOf(item.name, item.serviceId))).map((item) => toRow(item, 'fleet')),
  ];
  return rows.sort(
    (a, b) => a.name.localeCompare(b.name) || (a['service name'] ?? '').localeCompare(b['service name'] ?? ''),
  );
};

export interface DeviceVarScope {
  kind: DeviceVarKind;
  deviceId: number;
  fleetId: number;
}

type Items = { own: Item[]; inherited: Item[] };

/** Records of the device and its fleet (for environment variables: those for all services). */
const loadDeviceItems = async (
  dp: OverridesDataProvider,
  { kind, deviceId, fleetId }: DeviceVarScope,
): Promise<Items> => {
  const [resource, fleet] = [deviceResource(kind), fleetResource(kind).resource];
  const [own, inherited] = await Promise.all([
    getAll(dp, resource, { device: deviceId }),
    getAll(dp, fleet, { application: fleetId }),
  ]);
  return {
    own: own.map((record) => toItem(kind, resource, record)),
    inherited: inherited.map((record) => toItem(kind, fleet, record)),
  };
};

/** Variables of the single services installed on the device: the device's and the fleet's. */
const loadServiceItems = async (dp: OverridesDataProvider, deviceId: number): Promise<Items> => {
  const [resource, fleet] = [deviceResource('service'), fleetResource('service').resource];
  const installs = await getAll(dp, 'service install', { device: deviceId });
  if (!installs.length) return { own: [], inherited: [] };
  const serviceOfInstall = new Map<number, number>();
  const installOfService = new Map<number, number>();
  for (const install of installs) {
    const serviceId = refId(install['installs-service']);
    if (serviceId == null) continue;
    serviceOfInstall.set(Number(install.id), serviceId);
    installOfService.set(serviceId, Number(install.id));
  }
  const serviceIds = [...installOfService.keys()];
  const [own, inherited, services] = await Promise.all([
    getAll(dp, resource, { 'service install@in': installs.map((install) => Number(install.id)) }),
    serviceIds.length ? getAll(dp, fleet, { 'service@in': serviceIds }) : [],
    getManyById(dp, 'service', serviceIds),
  ]);
  const serviceName = (serviceId = -1) => String(services.get(serviceId)?.['service name'] ?? `#${serviceId}`);
  return {
    own: own.map((record) => {
      const serviceInstallId = refId(record['service install']);
      // -1: the service is unknown, which is not "all services"
      const serviceId = serviceOfInstall.get(serviceInstallId ?? -1) ?? -1;
      return toItem('service', resource, record, {
        'service name': serviceName(serviceId),
        serviceId,
        serviceInstallId,
      });
    }),
    inherited: inherited.map((record) => {
      const serviceId = refId(record.service) as number;
      return toItem('service', fleet, record, {
        'service name': serviceName(serviceId),
        serviceId,
        'serviceInstallId': installOfService.get(serviceId),
      });
    }),
  };
};

/** One device's own and inherited variables (or tags). */
export const loadDeviceVarRows = async (dp: OverridesDataProvider, scope: DeviceVarScope): Promise<DeviceVarRow[]> => {
  const parts = await Promise.all([
    loadDeviceItems(dp, scope),
    ...(scope.kind === 'env' ? [loadServiceItems(dp, scope.deviceId)] : []),
  ]);
  return mergeItems(
    parts.flatMap(({ own }) => own),
    parts.flatMap(({ inherited }) => inherited),
  );
};

/** The fleet's list with the value a device row overrides: filtered by the fleet, the name and its service. */
export const fleetVarPath = (fleetId: number, row: DeviceVarRow): string => {
  const kind = row.ref.overrides ?? row.ref.kind;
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

/** Value of the create form's service choice for a variable of all services. */
export const ALL_SERVICES_CHOICE = 'all';

const serviceInstallOf = (data: Record<string, unknown>): number | undefined =>
  data['service install'] === ALL_SERVICES_CHOICE ? undefined : refId(data['service install']);

/** The resource a new environment variable belongs to: the chosen service's or the device's. */
export const newEnvVarResource = (data: Record<string, unknown>): string =>
  deviceResource(serviceInstallOf(data) == null ? 'env' : 'service');

/** The record of a new environment variable, with only the fields of its resource. */
export const newEnvVarData = ({ device, ...data }: Record<string, unknown>): Record<string, unknown> => {
  const serviceInstallId = serviceInstallOf(data);
  delete data['service install'];
  return serviceInstallId == null ? { ...data, device } : { ...data, 'service install': serviceInstallId };
};
