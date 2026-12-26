import type { DataProvider, Identifier } from 'react-admin';
import postgrestDataProvider from './postgrestDataProvider';
import createODataDataProvider, { ODATA_RESOURCES, type HttpClient } from './odataDataProvider';
import versions from '../versions';
import { withPermissionHints } from './httpClient';
import { DeviceSnapshots } from '../lib/deviceSnapshots';
import { expandGenericFilter } from '../lib/genericFilter';
import { expandFleetTypeFilter } from '../lib/fleetType';
import { OVERRIDES_SORT, listSortedByOverrides, overridesKindOf } from '../lib/varOverrides';
import { listClientSorted, parseClientSort } from '../lib/clientSort';
import { getMergedList, isMergedList } from '../lib/mergedLists';
import type { IpLocations } from '../types/ipLocation';
import type { MigrationAction, MigrationCheck, Migrations } from '../types/migration64';
import type { ServiceStatus } from '../types/serviceStatus';
import type {
  ActiveRollouts,
  FleetRollouts,
  RolloutAction,
  RolloutDevice,
  RolloutDeviceFilter,
  RolloutPlan,
  RolloutRequest,
  RolloutSettings,
  RolloutSummary,
  RolloutVersion,
  VersionRolloutKind,
} from '../types/rollout';

export type BalenaOsSyncMode = 'all' | 'latest-and-in-use' | 'newer-and-in-use' | 'in-use' | 'single';

export interface AdminAccessContext {
  enforcementEnabled: boolean;
  globalAdmin: boolean;
  organizationAdmin: boolean;
  userId: number;
  username?: string;
  ownActorId?: number;
  manageableApiKeyIds: number[];
}

export interface FleetImageOptions {
  applicationId: number;
  version: string;
  network: 'ethernet' | 'wifi';
  wifiSsid?: string;
  wifiKey?: string;
  appUpdatePollInterval: number;
  developmentMode: boolean;
  provisioningKeyExpiryDate?: string;
  sshKeys: string;
}

export interface FleetImageStatus {
  id: string;
  state: 'preparing' | 'ready' | 'failed';
  error?: string;
  fileName: string;
  progress?: { received: number; total?: number };
}

export type OpenBalenaDataProvider = DataProvider & {
  getBalenaOsCatalog(params?: { signal?: AbortSignal }): Promise<{
    deviceTypes: Array<{
      id: number;
      slug: string;
      availableVersions: number;
      localApplications: number;
      localReleases: number;
      latestAvailable?: string;
      latestLocal?: string;
    }>;
    organizations: Array<{ id: number; name: string }>;
    totals: {
      availableVersions: number;
      localApplications: number;
      localReleases: number;
    };
  }>;
  getBalenaOsSyncStatus(params?: { signal?: AbortSignal }): Promise<{
    state: 'idle' | 'running' | 'completed' | 'failed';
    phase: string;
    processed: number;
    total: number;
    created: number;
    updated: number;
    unchanged: number;
    mode?: BalenaOsSyncMode;
    version?: string;
    startedAt?: string;
    finishedAt?: string;
    error?: string;
  }>;
  startBalenaOsSync(params: { mode: BalenaOsSyncMode; version?: string }): Promise<void>;
  getDeviceUpdateOptions(params: {
    deviceTypeId: number;
    currentOsVersion: string;
    currentSupervisorVersion: string;
    includeOlderSupervisors?: boolean;
    signal?: AbortSignal;
  }): Promise<{
    operatingSystems: Array<{ id: number; version: string; knownIssues?: string[] }>;
    supervisors: Array<{
      id: number | string;
      version: string;
      knownIssues?: string[];
      target?: 'release' | 'version';
    }>;
    olderSupervisors?: Array<{ id: number | string; version: string }>;
  }>;
  /** The release of a device's reported Host OS or Supervisor version (404 if openBalena has none). */
  getDeviceVersionRelease(params: {
    kind: 'os' | 'supervisor';
    deviceTypeId: number;
    version: string;
    signal?: AbortSignal;
  }): Promise<{ releaseId: number }>;
  setDeviceSupervisorTarget(params: { deviceId: number; version: string; allowDowngrade?: boolean }): Promise<{
    releaseId: number;
    version: string;
  }>;
  getAdminAccessContext(params?: { signal?: AbortSignal; includeApiKeys?: boolean }): Promise<AdminAccessContext>;
  /** Same data for many devices, one filtered PATCH per 100 devices. */
  updateDevices(params: { ids: Identifier[]; data: Record<string, unknown> }): Promise<{ data: Identifier[] }>;
  getServiceStatus(params: { signal?: AbortSignal }): Promise<ServiceStatus[]>;
  getIpLocations(params: { addresses: string[] }): Promise<IpLocations>;
  getFleetOsVersions(params: {
    applicationId: number;
    signal?: AbortSignal;
  }): Promise<{ deviceType: string; versions: string[] }>;
  getFleetConfig(params: FleetImageOptions): Promise<Record<string, unknown>>;
  startFleetImage(params: FleetImageOptions): Promise<FleetImageStatus>;
  getFleetImageStatus(params: { id: string; signal?: AbortSignal }): Promise<FleetImageStatus>;
  /** The move of devices from 32-bit to 64-bit balenaOS, run by the UI server (server/migration64). */
  getMigrations(params?: { signal?: AbortSignal }): Promise<Migrations>;
  startMigrations(params: { deviceUuids: string[]; prepareOnly: boolean }): Promise<Migrations>;
  changeMigrations(params: { action: MigrationAction }): Promise<Migrations>;
  checkMigration(params: { deviceUuid: string; signal?: AbortSignal }): Promise<MigrationCheck>;
  /** Sets the device type that matches the hardware, with its balenaOS and Supervisor releases. */
  correctDeviceType(params: { deviceUuid: string }): Promise<MigrationCheck>;
  /** Staged rollouts to the devices of a fleet, run by the UI server (server/rollouts). */
  getActiveRollouts(params?: { signal?: AbortSignal }): Promise<ActiveRollouts>;
  getRollouts(params: { fleetId: number; signal?: AbortSignal }): Promise<FleetRollouts>;
  getRolloutVersions(params: {
    fleetId: number;
    kind: VersionRolloutKind;
    signal?: AbortSignal;
  }): Promise<RolloutVersion[]>;
  getRolloutPlan(params: { fleetId: number; request: RolloutRequest; signal?: AbortSignal }): Promise<RolloutPlan>;
  getRolloutDevices(params: {
    fleetId: number;
    id: string;
    state?: RolloutDeviceFilter;
    page: number;
    perPage: number;
    signal?: AbortSignal;
  }): Promise<{ data: RolloutDevice[]; total: number }>;
  startRollout(params: {
    fleetId: number;
    request: RolloutRequest;
    settings: RolloutSettings;
  }): Promise<RolloutSummary>;
  changeRollout(params: {
    fleetId: number;
    id: string;
    action: RolloutAction;
    settings?: Partial<RolloutSettings>;
    deviceIds?: number[];
  }): Promise<RolloutSummary>;
  authorizeResourceActorDeletions(params: {
    records: Array<{
      resource: 'application' | 'device' | 'user';
      id: number | string;
      actorId: number | string;
    }>;
    signal?: AbortSignal;
  }): Promise<void>;
  authorizeResourceActorDeletion(params: {
    resource: 'application' | 'device' | 'user';
    id: number | string;
    actorId: number | string;
    signal?: AbortSignal;
  }): Promise<void>;
  changePassword(params: { userId: number | string; password: string; signal?: AbortSignal }): Promise<void>;
  deleteResourceActor(params: {
    resource: 'application' | 'device' | 'user';
    id: number | string;
    actorId: number | string;
    signal?: AbortSignal;
  }): Promise<void>;
};

export const DIRECT_DB_RESOURCES = new Set([
  'actor',
  'api key',
  'api key-has-permission',
  'api key-has-role',
  'config',
  'migration',
  'migration lock',
  'model',
  'organization',
  'organization membership',
  'permission',
  'role',
  'role-has-permission',
  'user',
  'user-has-direct access to-application',
  'user-has-permission',
  'user-has-public key',
  'user-has-role',
]);

export const resolveODataVersion = (serverVersion?: string, override?: string): string => {
  if (override) {
    const normalizedOverride = override.startsWith('v') ? override : `v${override}`;
    if (!['v6', 'v7'].includes(normalizedOverride)) {
      throw new Error('REACT_APP_OPEN_BALENA_ODATA_VERSION must be v6 or v7.');
    }
    return normalizedOverride;
  }
  return versions.odataVersion(serverVersion);
};

export const openBalenaDataProvider = (
  apiUrl: string | undefined,
  httpClient: HttpClient,
  serverVersion?: string,
  odataVersion?: string,
): OpenBalenaDataProvider => {
  if (!apiUrl) {
    throw new Error('REACT_APP_OPEN_BALENA_API_URL must be defined.');
  }
  httpClient = withPermissionHints(httpClient);
  const apiProvider = createODataDataProvider(apiUrl, httpClient, resolveODataVersion(serverVersion, odataVersion));
  const databaseProvider = postgrestDataProvider('/admin-db', httpClient);
  const deviceSnapshots = new DeviceSnapshots();
  const pinnedReleaseField = versions.resource('isPinnedOnRelease', serverVersion);
  const postJson = async (path: string, body: unknown, signal?: AbortSignal): Promise<unknown> =>
    (await httpClient(path, { method: 'POST', body: JSON.stringify(body), signal })).json;
  const route = (resource: string): DataProvider => {
    if (DIRECT_DB_RESOURCES.has(resource)) {
      return databaseProvider;
    }
    if (resource in ODATA_RESOURCES) {
      return apiProvider;
    }
    throw new Error(
      `Resource "${resource}" has no data-provider route. Add it explicitly to the OData or direct database allowlist.`,
    );
  };
  // generic list conditions ("Filter" button) in the syntax of the resource's backend
  const withExpandedFilter = <P extends { filter?: any }>(resource: string, params: P): P =>
    params.filter
      ? {
          ...params,
          filter: expandFleetTypeFilter(
            expandGenericFilter(params.filter, DIRECT_DB_RESOURCES.has(resource) ? 'postgrest' : 'odata'),
            resource,
          ),
        }
      : params;
  const sanitizeUpdateData = (resource: string, data: Record<string, unknown>): Record<string, unknown> => {
    const sanitized = { ...data };
    if (resource === 'user') {
      delete sanitized.actor;
      delete sanitized.password;
      delete sanitized.jwt_secret;
      delete sanitized['jwt secret'];
    }
    if (resource === 'api key') {
      delete sanitized['is of-actor'];
      delete sanitized.key;
    }
    if (resource === 'application') {
      delete sanitized.actor;
    }
    if (resource === 'device') {
      const writableFields = new Set([
        'device name',
        'note',
        'is of-device type',
        'is managed by-device',
        'belongs to-application',
        pinnedReleaseField,
        'should be operated by-release',
        'should be managed by-release',
      ]);
      return Object.fromEntries(Object.entries(sanitized).filter(([field]) => writableFields.has(field)));
    }
    return sanitized;
  };

  return {
    supportAbortSignal: true,
    getBalenaOsCatalog: async ({ signal } = {}) => {
      const { json } = await httpClient('/balena-os/catalog', { signal });
      return json as Awaited<ReturnType<OpenBalenaDataProvider['getBalenaOsCatalog']>>;
    },
    getBalenaOsSyncStatus: async ({ signal } = {}) => {
      const { json } = await httpClient('/balena-os/status', { signal });
      return json as Awaited<ReturnType<OpenBalenaDataProvider['getBalenaOsSyncStatus']>>;
    },
    startBalenaOsSync: async ({ mode, version }) => {
      await httpClient('/balena-os/sync', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ mode, ...(version ? { version } : {}) }),
      });
    },
    getDeviceUpdateOptions: async ({
      deviceTypeId,
      currentOsVersion,
      currentSupervisorVersion,
      includeOlderSupervisors,
      signal,
    }) => {
      const query = new URLSearchParams({
        deviceTypeId: String(deviceTypeId),
        currentOsVersion,
        currentSupervisorVersion,
        ...(includeOlderSupervisors ? { includeOlderSupervisors: 'true' } : {}),
      });
      const { json } = await httpClient(`/device-update-options?${query}`, { signal });
      return json as {
        operatingSystems: Array<{ id: number; version: string; knownIssues?: string[] }>;
        supervisors: Array<{
          id: number | string;
          version: string;
          knownIssues?: string[];
          target?: 'release' | 'version';
        }>;
        olderSupervisors?: Array<{ id: number | string; version: string }>;
      };
    },
    getDeviceVersionRelease: async ({ kind, deviceTypeId, version, signal }) => {
      const query = new URLSearchParams({ kind, deviceTypeId: String(deviceTypeId), version });
      const { json } = await httpClient(`/device-version-release?${query}`, { signal });
      return json as { releaseId: number };
    },
    setDeviceSupervisorTarget: async ({ deviceId, version, allowDowngrade }) => {
      const { json } = await httpClient('/device-supervisor-target', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ deviceId, version, ...(allowDowngrade ? { allowDowngrade: true } : {}) }),
      });
      return json as { releaseId: number; version: string };
    },
    updateDevices: async ({ ids, data }) =>
      apiProvider.updateManyByFilter('device', { ids, data: sanitizeUpdateData('device', data) }),
    getServiceStatus: async ({ signal }) => {
      const { json } = await httpClient('/service-status', { signal });
      return (json as { services: ServiceStatus[] }).services;
    },
    getIpLocations: async ({ addresses }) => {
      const { json } = await httpClient('/ip-locations', { method: 'POST', body: JSON.stringify({ addresses }) });
      return (json as { locations: IpLocations }).locations;
    },
    getMigrations: async ({ signal } = {}) => (await httpClient('/migrations64', { signal })).json as Migrations,
    startMigrations: async (params) => (await postJson('/migrations64', params)) as Migrations,
    changeMigrations: async (params) => (await postJson('/migrations64/action', params)) as Migrations,
    checkMigration: async ({ deviceUuid, signal }) =>
      (await postJson('/migrations64/check', { deviceUuid }, signal)) as MigrationCheck,
    correctDeviceType: async (params) => (await postJson('/migrations64/device-type', params)) as MigrationCheck,
    getActiveRollouts: async ({ signal } = {}) => {
      const { json } = await httpClient('/rollouts/active', { signal });
      return json as ActiveRollouts;
    },
    getRollouts: async ({ fleetId, signal }) => {
      const { json } = await httpClient(`/rollouts?fleetId=${fleetId}`, { signal });
      return json as FleetRollouts;
    },
    getRolloutVersions: async ({ fleetId, kind, signal }) => {
      const { json } = await httpClient(`/rollouts/versions?fleetId=${fleetId}&kind=${kind}`, { signal });
      return json as RolloutVersion[];
    },
    getRolloutPlan: async ({ fleetId, request, signal }) => {
      const query = new URLSearchParams(
        Object.entries({ fleetId, ...request }).map(([name, value]) => [name, String(value)]),
      );
      const { json } = await httpClient(`/rollouts/plan?${query}`, { signal });
      return json as RolloutPlan;
    },
    getRolloutDevices: async ({ fleetId, id, state, page, perPage, signal }) => {
      const query = new URLSearchParams({
        fleetId: String(fleetId),
        id,
        page: String(page),
        perPage: String(perPage),
        ...(state ? { state } : {}),
      });
      const { json } = await httpClient(`/rollouts/devices?${query}`, { signal });
      return json as { data: RolloutDevice[]; total: number };
    },
    startRollout: async ({ fleetId, request, settings }) => {
      const { json } = await httpClient('/rollouts', {
        method: 'POST',
        body: JSON.stringify({ fleetId, ...request, settings }),
      });
      return json as RolloutSummary;
    },
    changeRollout: async (params) => {
      const { json } = await httpClient('/rollouts/action', { method: 'POST', body: JSON.stringify(params) });
      return json as RolloutSummary;
    },
    getFleetOsVersions: async ({ applicationId, signal }) => {
      const { json } = await httpClient(`/fleet-image/os-versions?applicationId=${applicationId}`, { signal });
      return json as { deviceType: string; versions: string[] };
    },
    getFleetConfig: async (options) => {
      const { json } = await httpClient('/fleet-config', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(options),
      });
      return json as Record<string, unknown>;
    },
    startFleetImage: async (options) => {
      const { json } = await httpClient('/fleet-image', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(options),
      });
      return json as FleetImageStatus;
    },
    getFleetImageStatus: async ({ id, signal }) => {
      const { json } = await httpClient(`/fleet-image/${encodeURIComponent(id)}`, { signal });
      return json as FleetImageStatus;
    },
    getAdminAccessContext: async ({ signal, includeApiKeys } = {}) => {
      const query = includeApiKeys ? '?include=apiKeys' : '';
      const { json } = await httpClient(`/admin-db/actions/access-context${query}`, { signal });
      return json as AdminAccessContext;
    },
    getList: async (resource, rawParams) => {
      // merged rows and sorts the backend cannot do, done in the browser (lib/mergedLists, lib/varOverrides, lib/clientSort)
      const plain = {
        getList: (r: string, p: any) => route(r).getList(r, withExpandedFilter(r, p)),
        getMany: (r: string, p: any) => route(r).getMany(r, p),
      };
      if (isMergedList(rawParams.meta)) return getMergedList(plain, rawParams.meta, rawParams as any) as any;
      const overridesKind = rawParams.sort?.field === OVERRIDES_SORT ? overridesKindOf(resource) : undefined;
      if (overridesKind) {
        return listSortedByOverrides(plain, resource, overridesKind, rawParams as any);
      }
      const clientSort = parseClientSort(rawParams.sort?.field);
      if (clientSort) {
        return listClientSorted(plain, resource, clientSort, rawParams as any);
      }
      const params = withExpandedFilter(resource, rawParams);
      // Projected lists are not authoritative device snapshots.
      const request = resource === 'device' && !params.filter?.['select@'] ? deviceSnapshots.begin() : undefined;
      const result = await route(resource).getList(resource, params);
      return request && !params.signal?.aborted
        ? { ...result, data: deviceSnapshots.reconcile(result.data, request) }
        : result;
    },
    getOne: async (resource, params) => {
      const request = resource === 'device' ? deviceSnapshots.begin() : undefined;
      const result = await route(resource).getOne(resource, params);
      return request && !params.signal?.aborted
        ? { ...result, data: deviceSnapshots.reconcile([result.data], request)[0] }
        : result;
    },
    getMany: async (resource, params) => {
      const request = resource === 'device' ? deviceSnapshots.begin() : undefined;
      const result = await route(resource).getMany(resource, params);
      return request && !params.signal?.aborted
        ? { ...result, data: deviceSnapshots.reconcile(result.data, request) }
        : result;
    },
    getManyReference: async (resource, params) =>
      route(resource).getManyReference(resource, withExpandedFilter(resource, params)),
    create: async (resource, params) => {
      if (resource === 'user') {
        const { json } = await httpClient('/admin-db/actions/create-user', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(params.data),
        });
        return { data: json };
      }
      if (resource === 'api key') {
        const { json } = await httpClient('/admin-db/actions/create-api-key', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(params.data),
        });
        return { data: json };
      }
      if (resource === 'application' || resource === 'device') {
        const { json } = await httpClient('/admin-db/actions/create-operational-resource', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ resource, data: params.data }),
        });
        return { data: json };
      }
      return route(resource).create(resource, params);
    },
    update: async (resource, params) =>
      route(resource).update(resource, {
        ...params,
        data: sanitizeUpdateData(resource, params.data),
      }),
    updateMany: async (resource, params) =>
      route(resource).updateMany(resource, {
        ...params,
        data: sanitizeUpdateData(resource, params.data),
      }),
    delete: async (resource, params) => {
      if (resource === 'api key') {
        const { json } = await httpClient('/admin-db/actions/delete-api-key', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ id: params.id }),
        });
        return { data: json };
      }
      return route(resource).delete(resource, params);
    },
    deleteMany: async (resource, params) => {
      if (resource === 'api key') {
        await httpClient('/admin-db/actions/delete-api-keys', {
          method: 'POST',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ ids: params.ids }),
        });
        return { data: params.ids };
      }
      return route(resource).deleteMany(resource, params);
    },
    authorizeResourceActorDeletions: async ({ records, signal }) => {
      await httpClient('/admin-db/actions/authorize-resource-actor-deletions', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ records }),
        signal,
      });
    },
    authorizeResourceActorDeletion: async ({ resource, id, actorId, signal }) => {
      await httpClient('/admin-db/actions/authorize-resource-actor-deletion', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ resource, id, actorId }),
        signal,
      });
    },
    changePassword: async ({ userId, password, signal }) => {
      await httpClient('/admin-db/actions/change-password', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ userId, password }),
        signal,
      });
    },
    deleteResourceActor: async ({ resource, id, actorId, signal }) => {
      await httpClient('/admin-db/actions/delete-resource-actor', {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ resource, id, actorId }),
        signal,
      });
    },
  };
};

export default openBalenaDataProvider;
