// What kind of fleet (application) something belongs to. openBalena keeps the user's own fleets
// next to the host OS apps, the supervisor apps and blocks (e.g. balenahup) in one table, and their
// releases in one release list. The class and the host flag tell them apart:
//   fleet       is of-class = 'fleet'                 (the user's own fleets: "real" releases)
//   os          is host = true                        (balenaOS per device type)
//   supervisor  is of-class = 'app' and not is host   (<arch>-supervisor)
//   block       is of-class = 'block'

export type FleetType = 'fleet' | 'os' | 'supervisor' | 'block';

export const fleetTypes: FleetType[] = ['fleet', 'os', 'supervisor', 'block'];

export const fleetTypeLabels: Record<FleetType, string> = {
  fleet: 'Fleet',
  os: 'OS',
  supervisor: 'Supervisor',
  block: 'Block',
};

/** The upstream changelog of a fleet type's releases (balenaOS, the supervisor), shown on a release. */
export const fleetTypeChangelog: Partial<Record<FleetType, string>> = {
  os: 'https://github.com/balena-os/meta-balena/blob/master/CHANGELOG.md',
  supervisor: 'https://github.com/balena-os/balena-supervisor/blob/master/CHANGELOG.md',
};

/** List filter key; the value is a FleetType. The data provider expands it (expandFleetTypeFilter). */
export const FLEET_TYPE_FILTER = 'fleet type@named';

/** Path from a resource to its application ('' = the application itself). */
export const FLEET_TYPE_PREFIX: Record<string, string> = {
  application: '',
  release: 'belongs to-application/',
};

export const fleetTypeOf = (app: Record<string, unknown> | undefined | null): FleetType | undefined => {
  if (!app) return undefined;
  const host = app['is host'] === true || app['is host'] === 1;
  const cls = app['is of-class'];
  if (host) return 'os';
  if (cls === 'fleet') return 'fleet';
  if (cls === 'block') return 'block';
  if (cls === 'app') return 'supervisor';
  return undefined;
};

const clauses = (type: FleetType): Record<string, unknown> => {
  switch (type) {
    case 'fleet':
      return { 'is of-class': 'fleet' };
    case 'os':
      return { 'is host': true };
    case 'supervisor':
      return { 'is of-class': 'app', 'is host': false };
    case 'block':
      return { 'is of-class': 'block' };
  }
};

/**
 * Replaces FLEET_TYPE_FILTER by OData filter keys on the application (through `prefix`), merged
 * with other conditions on the same fields. Unknown values or resources: the key is dropped.
 */
export const expandFleetTypeFilter = (
  filter: Record<string, unknown> | undefined,
  resource: string,
): Record<string, unknown> | undefined => {
  if (!filter || !(FLEET_TYPE_FILTER in filter)) return filter;
  const { [FLEET_TYPE_FILTER]: value, ...rest } = filter;
  const prefix = FLEET_TYPE_PREFIX[resource];
  if (prefix === undefined || typeof value !== 'string' || !fleetTypes.includes(value as FleetType)) return rest;
  const next: Record<string, unknown> = rest;
  for (const [field, eq] of Object.entries(clauses(value as FleetType))) {
    const key = `${prefix}${field}@generic`;
    next[key] = { ...((next[key] as Record<string, unknown>) ?? {}), eq };
  }
  return next;
};
