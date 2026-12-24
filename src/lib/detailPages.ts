import { t } from '../i18n';

// The pages of one record (fleet, device, release): their addresses and tabs. A tab's `path` is the
// last part of the address; the numbers are older addresses that stay valid.

export const fleetTabs = {
  summary: { label: t('Summary') },
  devices: { label: t('Devices'), path: 'devices' },
  releases: { label: t('Releases'), path: 'releases' },
  rollouts: { label: t('Rollouts'), path: 'rollouts' },
  configVars: { label: t('Config Vars'), path: '1' },
  envVars: { label: t('Env Vars'), path: '2' },
  tags: { label: t('Tags'), path: '3' },
} as const;

export const deviceTabs = {
  summary: { label: t('Summary') },
  configVars: { label: t('Config Vars'), path: '1' },
  envVars: { label: t('Env Vars'), path: '2' },
  tags: { label: t('Tags'), path: '3' },
} as const;

type Tabs = Record<string, { label: string; path?: string }>;

const withTab = (url: string, tab?: string): string => (tab ? `${url}/${tab}` : url);

/** The page of a record, e.g. of a release. */
export const showPath = (resource: string, id: number | string): string =>
  `/${encodeURIComponent(resource)}/${encodeURIComponent(id)}/show`;

export const fleetUrl = (id: number | string, tab?: string): string => withTab(showPath('application', id), tab);

/** Canonical device URL, the balena convention (`balena devices`): /devices/<uuid>/summary[/<tab>]. */
export const deviceUrl = (uuid: string, tab?: string): string =>
  withTab(`/devices/${encodeURIComponent(uuid)}/summary`, tab);

export interface DetailPage {
  resource: 'application' | 'device' | 'release';
  /** the record's id, a device's uuid */
  key: string;
  /** path of the open tab; undefined: the first one */
  tab?: string;
}

/** Which record's page an address belongs to, if any. */
export const detailPageOf = (pathname: string): DetailPage | undefined => {
  const record = /^\/(application|release)\/([^/]+)\/show(?:\/([^/]+))?\/?$/.exec(pathname);
  if (record) {
    return { resource: record[1] as 'application' | 'release', key: decodeURIComponent(record[2]), tab: record[3] };
  }
  const device = /^\/devices\/([^/]+)\/summary(?:\/([^/]+))?\/?$/.exec(pathname);
  return device ? { resource: 'device', key: decodeURIComponent(device[1]), tab: device[2] } : undefined;
};

/** Label of the open tab; undefined for the first one, which is the record's page itself. */
export const openTabLabel = (tabs: Tabs, tab: string | undefined): string | undefined =>
  tab ? Object.values(tabs).find(({ path }) => path === tab)?.label : undefined;
