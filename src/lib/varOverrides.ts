// Device-level overrides of fleet variables and tags, like balenaCloud's "Overrides of <NAME>" view.
//
// A fleet environment variable can be overridden per device (device environment variable) and
// per device + service (device service environment variable); a fleet configuration variable per
// device (device config variable); a fleet tag by a device tag with the same key; a fleet service
// variable (service environment variable) per device (device environment variable, which applies
// to all services) and per device + that service (device service environment variable). These
// helpers count, load and delete such overrides for one fleet (and one service for 'service').

export type FleetVarKind = 'env' | 'config' | 'tag' | 'service';

/** Fleet-level resource and its name field for each kind. */
export const fleetResource = (kind: FleetVarKind): { resource: string; nameField: string } =>
  kind === 'tag'
    ? { resource: 'application tag', nameField: 'tag key' }
    : kind === 'config'
      ? { resource: 'application config variable', nameField: 'name' }
      : kind === 'service'
        ? { resource: 'service environment variable', nameField: 'name' }
        : { resource: 'application environment variable', nameField: 'name' };

/** Whether overrides of this kind can be limited to one service (the dialog shows a service column). */
export const hasServiceColumn = (kind: FleetVarKind) => kind === 'env' || kind === 'service';

export interface VarOverride {
  /** `${resource}:${id}` - unique across the merged resources */
  key: string;
  resource: string;
  id: number;
  deviceId: number;
  deviceName: string;
  deviceUuid: string;
  /** null = all services (device-wide override) */
  serviceName: string | null;
  name: string;
  value: string;
}

interface Source {
  resource: string;
  /** field holding the variable name / tag key */
  nameField: string;
  /** filter for overrides of `name` (or of every name) in fleet `fleetId` (and service `serviceId`) */
  filter: (fleetId: number, name?: string, serviceId?: number) => Record<string, unknown>;
  perService: boolean;
}

const deviceInFleet = (fleetId: number) => ({ 'device@any': { 'belongs to-application': fleetId } });

const perDevice = (resource: string, nameField = 'name'): Source => ({
  resource,
  nameField,
  filter: (fleetId, name) => ({ ...(name ? { [nameField]: name } : {}), ...deviceInFleet(fleetId) }),
  perService: false,
});

export const overrideSources = (kind: FleetVarKind): Source[] =>
  kind === 'tag'
    ? [perDevice('device tag', 'tag key')]
    : kind === 'config'
      ? [perDevice('device config variable')]
      : kind === 'service'
        ? [
            perDevice('device environment variable'),
            {
              resource: 'device service environment variable',
              nameField: 'name',
              // the service belongs to the fleet, so the service install pins both
              filter: (_fleetId, name, serviceId) => ({
                ...(name ? { name } : {}),
                'service install@any': { 'installs-service': serviceId ?? -1 },
              }),
              perService: true,
            },
          ]
        : [
            perDevice('device environment variable'),
            {
              resource: 'device service environment variable',
              nameField: 'name',
              filter: (fleetId, name) => ({
                ...(name ? { name } : {}),
                'service install@any': { 'device/belongs to-application': fleetId },
              }),
              perService: true,
            },
          ];

/** Minimal data provider surface used here (react-admin's DataProvider fits). */
export interface OverridesDataProvider {
  getList: (
    resource: string,
    params: {
      pagination: { page: number; perPage: number };
      sort: { field: string; order: 'ASC' | 'DESC' };
      filter: Record<string, unknown>;
    },
  ) => Promise<{ data: any[]; total?: number }>;
  getMany: (resource: string, params: { ids: any[] }) => Promise<{ data: any[] }>;
  delete: (resource: string, params: { id: any; previousData?: any }) => Promise<{ data: any }>;
}

const PAGE = 1000;
const ID_CHUNK = 200; // keep getMany URLs short (thousands of devices per fleet)

const chunks = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

export const refId = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return refId(value[0]);
  if (value && typeof value === 'object' && 'id' in (value as any)) return refId((value as any).id);
  if (value && typeof value === 'object' && '__id' in (value as any)) return refId((value as any).__id);
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== '' ? n : undefined;
};

const getAll = async (dp: OverridesDataProvider, resource: string, filter: Record<string, unknown>) => {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const { data } = await dp.getList(resource, {
      pagination: { page, perPage: PAGE },
      sort: { field: 'id', order: 'ASC' },
      filter,
    });
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
};

const getManyById = async (dp: OverridesDataProvider, resource: string, ids: number[]) => {
  const byId = new Map<number, any>();
  for (const part of chunks([...new Set(ids)], ID_CHUNK)) {
    const { data } = await dp.getMany(resource, { ids: part });
    for (const row of data) byId.set(Number(row.id), row);
  }
  return byId;
};

/** Number of device overrides of fleet variable `name` in fleet `fleetId`. */
export const countOverrides = async (
  dp: OverridesDataProvider,
  kind: FleetVarKind,
  fleetId: number,
  name: string,
  serviceId?: number,
): Promise<number> => {
  const totals = await Promise.all(
    overrideSources(kind).map(async (source) => {
      const { total } = await dp.getList(source.resource, {
        pagination: { page: 1, perPage: 1 },
        sort: { field: 'id', order: 'ASC' },
        filter: source.filter(fleetId, name, serviceId),
      });
      return total ?? 0;
    }),
  );
  return totals.reduce((sum, n) => sum + n, 0);
};

/** All device overrides of `name` (or of every variable) in fleet `fleetId`, with device and service names. */
export const loadOverrides = async (
  dp: OverridesDataProvider,
  kind: FleetVarKind,
  fleetId: number,
  name?: string,
  serviceId?: number,
): Promise<VarOverride[]> => {
  const result: VarOverride[] = [];
  for (const source of overrideSources(kind)) {
    const rows = await getAll(dp, source.resource, source.filter(fleetId, name, serviceId));
    if (!rows.length) continue;

    let deviceOf: (row: any) => number | undefined = (row) => refId(row.device);
    let serviceOf: (row: any) => string | null = () => null;
    if (source.perService) {
      const installs = await getManyById(
        dp,
        'service install',
        rows.map((row) => refId(row['service install'])).filter((id): id is number => id != null),
      );
      const services = await getManyById(
        dp,
        'service',
        [...installs.values()].map((si) => refId(si['installs-service'])).filter((id): id is number => id != null),
      );
      deviceOf = (row) => refId(installs.get(refId(row['service install']) ?? -1)?.device);
      serviceOf = (row) => {
        const si = installs.get(refId(row['service install']) ?? -1);
        return services.get(refId(si?.['installs-service']) ?? -1)?.['service name'] ?? null;
      };
    }

    const devices = await getManyById(
      dp,
      'device',
      rows.map(deviceOf).filter((id): id is number => id != null),
    );
    for (const row of rows) {
      const deviceId = deviceOf(row);
      const device = deviceId != null ? devices.get(deviceId) : undefined;
      result.push({
        key: `${source.resource}:${row.id}`,
        resource: source.resource,
        id: Number(row.id),
        deviceId: deviceId ?? -1,
        deviceName: device?.['device name'] ?? '',
        deviceUuid: device?.uuid ?? '',
        serviceName: serviceOf(row),
        name: row[source.nameField],
        value: row.value ?? '',
      });
    }
  }
  return result.sort(
    (a, b) =>
      a.deviceName.localeCompare(b.deviceName) ||
      a.name.localeCompare(b.name) ||
      (a.serviceName ?? '').localeCompare(b.serviceName ?? ''),
  );
};

/**
 * Variables that exist only as device overrides in the fleet (no fleet variable of that name):
 * balenaCloud lists them with the value "UNSET". Returns name -> number of overrides.
 */
export const deviceOnlyVariables = (overrides: VarOverride[], fleetVarNames: Iterable<string>): Map<string, number> => {
  const fleetNames = new Set(fleetVarNames);
  const counts = new Map<string, number>();
  for (const o of overrides) {
    if (!fleetNames.has(o.name)) counts.set(o.name, (counts.get(o.name) ?? 0) + 1);
  }
  return new Map([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
};

/** Deletes the device-level record behind an override (the fleet value applies again afterwards). */
export const deleteOverride = (dp: OverridesDataProvider, override: VarOverride) =>
  dp.delete(override.resource, { id: override.id, previousData: { id: override.id, value: override.value } });

/**
 * Query keys to refresh after an override was deleted: the override dialog/badge/device-only
 * queries and react-admin's queries of the deleted resource (its lists on the device page).
 */
export const overrideQueryKeysToInvalidate = (override: Pick<VarOverride, 'resource'>): string[][] => [
  ['var-overrides'],
  ['var-overrides-count'],
  ['var-overrides-device-only'],
  [override.resource],
];

/** Text of the delete confirmation for one override. */
export const deleteOverrideMessage = (override: VarOverride, kind: FleetVarKind): string => {
  const what = kind === 'tag' ? 'tag' : 'variable';
  const device = override.deviceName || `#${override.deviceId}`;
  const scope = hasServiceColumn(kind)
    ? override.serviceName
      ? ` (service ${override.serviceName})`
      : ' (all services)'
    : '';
  const fallback =
    kind === 'tag'
      ? 'Only the device tag is removed, the fleet tag stays.'
      : 'The device then uses the fleet value (if any) again.';
  return `Delete the ${what} ${override.name} = "${override.value}" on device ${device}${scope}? ${fallback}`;
};

export type OverrideSortField = 'deviceName' | 'deviceUuid' | 'serviceName' | 'name' | 'value';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Sorts overrides by one column (numbers inside values compare numerically, so 2 < 10); ties keep
 * the device / name / service order of loadOverrides. "All services" (null) sorts first.
 */
export const sortOverrides = (rows: VarOverride[], field: OverrideSortField, order: 'asc' | 'desc'): VarOverride[] => {
  const sign = order === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => sign * collator.compare(a.row[field] ?? '', b.row[field] ?? '') || a.index - b.index)
    .map(({ row }) => row);
};

/** Number of device overrides per variable name in fleet `fleetId` (and service `serviceId`), in one pass. */
export const overrideCountsByName = async (
  dp: OverridesDataProvider,
  kind: FleetVarKind,
  fleetId: number,
  serviceId?: number,
): Promise<Map<string, number>> => {
  const counts = new Map<string, number>();
  for (const source of overrideSources(kind)) {
    for (const row of await getAll(dp, source.resource, source.filter(fleetId, undefined, serviceId))) {
      const name = String(row[source.nameField]);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return counts;
};

/** List sort field of the "Overrides" column (sorted in the browser: the API cannot count them). */
export const OVERRIDES_SORT = 'overrides';

export const overridesKindOf = (resource: string): FleetVarKind | undefined =>
  (['env', 'config', 'tag', 'service'] as FleetVarKind[]).find((kind) => fleetResource(kind).resource === resource);

/**
 * A list page of fleet variables (or tags, service variables) sorted by their number of device
 * overrides: all matching rows, counted per fleet (and service) in a few requests, sorted, paged.
 */
export const listSortedByOverrides = async (
  dp: OverridesDataProvider,
  resource: string,
  kind: FleetVarKind,
  params: {
    pagination: { page: number; perPage: number };
    sort: { field: string; order: 'ASC' | 'DESC' };
    filter: Record<string, unknown>;
  },
): Promise<{ data: any[]; total: number }> => {
  const rows = await getAll(dp, resource, params.filter ?? {});
  const nameField = fleetResource(kind).nameField;
  const services =
    kind === 'service'
      ? await getManyById(
          dp,
          'service',
          rows.map((r) => refId(r.service)!).filter((id) => id != null),
        )
      : undefined;
  const scopes = new Map<string, Promise<Map<string, number>>>();
  const countsFor = (row: any) => {
    const serviceId = kind === 'service' ? refId(row.service) : undefined;
    const fleetId = kind === 'service' ? refId(services?.get(serviceId!)?.application) : refId(row.application);
    if (fleetId == null) return Promise.resolve(new Map<string, number>());
    const key = `${fleetId}:${serviceId ?? ''}`;
    if (!scopes.has(key)) scopes.set(key, overrideCountsByName(dp, kind, fleetId, serviceId));
    return scopes.get(key)!;
  };
  const counted: Array<{ row: any; count: number }> = [];
  for (const row of rows) counted.push({ row, count: (await countsFor(row)).get(String(row[nameField])) ?? 0 });
  const direction = params.sort.order === 'DESC' ? -1 : 1;
  counted.sort((a, b) => (a.count - b.count) * direction || Number(a.row.id) - Number(b.row.id));
  const { page, perPage } = params.pagination;
  return { data: counted.slice((page - 1) * perPage, page * perPage).map((c) => c.row), total: counted.length };
};
