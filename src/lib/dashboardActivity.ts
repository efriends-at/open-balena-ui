// The dashboard's recent activity. openBalena keeps no log of what happened, so this is read from the
// timestamps of the records as they are now: the last change of a variable, not every change, and
// nothing about who did it or what was deleted.

import { getAll } from './clientSort';
import { showPath } from './detailPages';
import { FLEET_TYPE_FILTER } from './fleetType';
import { releaseVersionLabel } from './releaseVersion';
import { getManyById, refId, type OverridesDataProvider } from './varOverrides';
import { t, tParts } from '../i18n';

type Row = Record<string, unknown>;

export type ActivityKind = 'install' | 'release' | 'variable' | 'device' | 'connection';

export interface ActivityLink {
  text: string;
  to: string;
}

export interface Activity {
  key: string;
  at: string;
  kind: ActivityKind;
  /** the sentence, with links to what it is about */
  text: Array<string | ActivityLink>;
  /** more, e.g. the names of the variables */
  detail?: string;
}

const PER_SOURCE = 100;
export const INSTALL_WINDOW_MS = 24 * 60 * 60_000;
/** variables of one device or fleet set within this time are one entry */
const BURST_MS = 10 * 60_000;

const time = (value: unknown): number => new Date(String(value ?? '')).getTime() || 0;

const deviceLink = (device: Row | undefined, id: number): ActivityLink => ({
  text: String(device?.['device name'] || t('Device %{id}', { id })),
  to: showPath('device', id),
});

const fleetLink = (fleet: Row | undefined, id: number): ActivityLink => ({
  text: String(fleet?.['app name'] || t('Fleet %{id}', { id })),
  to: showPath('application', id),
});

export type ById = Map<number, Row>;

/** One entry per device and release: its images are installed one by one. */
export const installActivities = (
  installs: Row[],
  devices: ById,
  releases: ById,
  fleetIds: Set<number>,
): Activity[] => {
  const newest = new Map<string, { at: string; device: number; release: number }>();
  for (const install of installs) {
    const device = refId(install.device);
    const release = refId(install['is provided by-release']);
    if (device == null || release == null || !install['install date']) continue;
    const key = `${device}:${release}`;
    const at = String(install['install date']);
    if (time(at) > time(newest.get(key)?.at)) newest.set(key, { at, device, release });
  }
  return [...newest].map(([key, { at, device, release }]) => {
    const record = releases.get(release);
    // releases of other apps than the user's fleets are the Supervisor's
    const ofFleet = fleetIds.has(refId(record?.['belongs to-application']) ?? -1);
    return {
      key: `install:${key}`,
      at,
      kind: 'install',
      text: tParts(ofFleet ? '%{device} installed %{release}' : '%{device} installed Supervisor %{release}', {
        device: deviceLink(devices.get(device), device),
        release: {
          text: record ? releaseVersionLabel(record) : t('Release %{id}', { id: release }),
          to: showPath('release', release),
        },
      }),
    };
  });
};

/** The number of devices that installed a release of their fleet, from the installs of a period. */
export const countDevicesWithInstall = (installs: Row[], devices: Row[]): number => {
  const running = new Map(devices.map((device) => [Number(device.id), refId(device['is running-release'])]));
  return new Set(
    installs
      .filter((install) => {
        const release = refId(install['is provided by-release']);
        return release != null && running.get(refId(install.device) ?? -1) === release;
      })
      .map((install) => refId(install.device)),
  ).size;
};

export const releaseActivities = (releases: Row[], fleets: ById): Activity[] =>
  releases.map((release) => {
    const fleet = refId(release['belongs to-application']) ?? -1;
    return {
      key: `release:${release.id}`,
      at: String(release['created at']),
      kind: 'release',
      text: tParts('Release %{release} created in %{fleet}', {
        release: { text: releaseVersionLabel(release), to: showPath('release', Number(release.id)) },
        fleet: fleetLink(fleets.get(fleet), fleet),
      }),
    };
  });

export const deviceActivities = (devices: Row[], fleets: ById): Activity[] =>
  devices.flatMap((device): Activity[] => {
    const id = Number(device.id);
    const fleet = refId(device['belongs to-application']) ?? -1;
    const connected = device['is connected to vpn'] === true;
    return [
      {
        key: `device:${id}`,
        at: String(device['created at']),
        kind: 'device',
        text: tParts('%{device} added to %{fleet}', {
          device: deviceLink(device, id),
          fleet: fleetLink(fleets.get(fleet), fleet),
        }),
      },
      ...(device['last vpn event']
        ? [
            {
              key: `connection:${id}`,
              at: String(device['last vpn event']),
              kind: 'connection' as const,
              text: tParts(connected ? '%{device} connected to the VPN' : '%{device} disconnected from the VPN', {
                device: deviceLink(device, id),
              }),
            },
          ]
        : []),
    ];
  });

export interface VariableChange {
  at: string;
  name: string;
  owner: ActivityLink;
}

/** Variables set on the same device or fleet shortly after each other are one entry. */
export const variableActivities = (changes: VariableChange[]): Activity[] => {
  const bursts: Array<{ last: string; first: string; owner: ActivityLink; names: string[] }> = [];
  for (const change of [...changes].sort((a, b) => time(b.at) - time(a.at))) {
    const burst = bursts.find(
      ({ owner, first }) => owner.to === change.owner.to && time(first) - time(change.at) <= BURST_MS,
    );
    if (burst) {
      burst.first = change.at;
      if (!burst.names.includes(change.name)) burst.names.push(change.name);
    } else {
      bursts.push({ last: change.at, first: change.at, owner: change.owner, names: [change.name] });
    }
  }
  return bursts.map(({ last, owner, names }) => ({
    key: `variable:${owner.to}:${last}`,
    at: last,
    kind: 'variable',
    text: tParts(
      names.length === 1 ? '%{name} set on %{owner}' : '%{count} variables set on %{owner}',
      { owner },
      { name: names[0], count: names.length },
    ),
    detail: names.length === 1 ? undefined : names.join(', '),
  }));
};

export const newestFirst = (activities: Activity[]): Activity[] =>
  [...activities].sort((a, b) => time(b.at) - time(a.at));

type OwnerKind = 'application' | 'device' | 'service' | 'service install';

const variableSources: Array<{ resource: string; owner: OwnerKind }> = [
  { resource: 'application config variable', owner: 'application' },
  { resource: 'application environment variable', owner: 'application' },
  { resource: 'service environment variable', owner: 'service' },
  { resource: 'device config variable', owner: 'device' },
  { resource: 'device environment variable', owner: 'device' },
  { resource: 'device service environment variable', owner: 'service install' },
];

const newest = async (
  dp: OverridesDataProvider,
  resource: string,
  field: string,
  select: string,
  filter: Row = {},
): Promise<Row[]> =>
  (
    await dp.getList(resource, {
      pagination: { page: 1, perPage: PER_SOURCE },
      sort: { field, order: 'DESC' },
      filter: { ...filter, 'select@': select },
    })
  ).data;

const idsOf = (rows: Row[], field: string): number[] =>
  rows.map((row) => refId(row[field])).filter((id): id is number => id != null);

const loadVariableChanges = async (
  dp: OverridesDataProvider,
  devices: ById,
  fleets: ById,
): Promise<VariableChange[]> => {
  // names only: the values can be secrets
  const rows = await Promise.all(
    variableSources.map(({ resource, owner }) => newest(dp, resource, 'modified at', `id,name,modified at,${owner}`)),
  );
  const rowsOf = (kind: OwnerKind) => rows.filter((_, index) => variableSources[index].owner === kind).flat();
  const [services, installs] = await Promise.all([
    getManyById(dp, 'service', idsOf(rowsOf('service'), 'service')),
    getManyById(dp, 'service install', idsOf(rowsOf('service install'), 'service install')),
  ]);
  const ownerOf = (row: Row, kind: OwnerKind): ActivityLink | undefined => {
    const id = refId(row[kind]);
    if (id == null) return undefined;
    const fleet = kind === 'application' ? id : kind === 'service' ? refId(services.get(id)?.application) : undefined;
    if (fleet != null) return fleetLink(fleets.get(fleet), fleet);
    const device = kind === 'device' ? id : kind === 'service install' ? refId(installs.get(id)?.device) : undefined;
    return device == null ? undefined : deviceLink(devices.get(device), device);
  };
  return rows.flatMap((sourceRows, index) =>
    sourceRows.flatMap((row) => {
      const owner = ownerOf(row, variableSources[index].owner);
      return owner ? [{ at: String(row['modified at']), name: String(row.name), owner }] : [];
    }),
  );
};

export interface DashboardActivity {
  activities: Activity[];
  /** devices that installed the release they run within INSTALL_WINDOW_MS */
  recentlyInstalled: number;
}

const byId = (rows: Row[]): ById => new Map(rows.map((row) => [Number(row.id), row]));

/** `devices`, `fleets`: as the dashboard has them already. */
export const loadDashboardActivity = async (
  dp: OverridesDataProvider,
  devices: Row[],
  fleets: Row[],
  now = Date.now(),
): Promise<DashboardActivity> => {
  const deviceMap = byId(devices);
  const fleetMap = byId(fleets);
  const installFields = 'id,device,install date,is provided by-release';
  const [installs, recentInstalls, releases, changes] = await Promise.all([
    newest(dp, 'image install', 'install date', installFields),
    getAll(dp, 'image install', {
      'select@': installFields,
      'install date@gt': new Date(now - INSTALL_WINDOW_MS).toISOString(),
    }),
    newest(dp, 'release', 'created at', 'id,raw version,created at,belongs to-application', {
      [FLEET_TYPE_FILTER]: 'fleet',
    }),
    loadVariableChanges(dp, deviceMap, fleetMap),
  ]);
  const installed = await getManyById(dp, 'release', idsOf(installs, 'is provided by-release'));
  return {
    activities: newestFirst([
      ...installActivities(installs, deviceMap, installed, new Set(fleetMap.keys())),
      ...releaseActivities(releases, fleetMap),
      ...deviceActivities(devices, fleetMap),
      ...variableActivities(changes),
    ]),
    recentlyInstalled: countDevicesWithInstall(recentInstalls, devices),
  };
};
