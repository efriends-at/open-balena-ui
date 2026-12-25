import { getDeviceOsUpdateProgress } from '../../src/lib/deviceUpdateProgress';
import type { RolloutKind, VersionRolloutKind } from '../../src/types/rollout';
import versions from '../../src/versions';
import { apiUrl, encodeQueryValue, odataVersion } from '../routes/deviceUpdates';

export interface FleetState {
  id: number;
  tracksLatest: boolean;
  targetReleaseId: number | null;
}

export interface ReleaseState {
  id: number;
  fleetId: number;
  /** can be run: built, final and not invalidated */
  usable: boolean;
  record: Record<string, unknown>;
}

/** balenaOS or the Supervisor of a device. */
export interface VersionState {
  /** as the device reports it */
  version: string | null;
  target: number | null;
  updateFailed: boolean;
  progress?: number;
}

export interface DeviceState extends Record<VersionRolloutKind, VersionState> {
  id: number;
  uuid: string;
  name: string;
  deviceTypeId: number;
  online: boolean;
  pin: number | null;
  runningReleaseId: number | null;
  updateFailed: boolean;
  progress?: number;
}

/** What a rollout reads and changes in open-balena-api. */
export interface RolloutApi {
  fleet(fleetId: number): Promise<FleetState | undefined>;
  release(releaseId: number): Promise<ReleaseState | undefined>;
  fleetDevices(fleetId: number): Promise<DeviceState[]>;
  /** those of the devices that are still in the fleet */
  devices(fleetId: number, ids: number[]): Promise<DeviceState[]>;
  /** app: pins the devices to the release */
  setTarget(kind: RolloutKind, ids: number[], releaseId: number): Promise<void>;
  /** removes the pin of those devices that are pinned to the release */
  unpin(ids: number[], releaseId: number): Promise<void>;
  setFleetTarget(fleetId: number, releaseId: number): Promise<void>;
  /** whether the owner of the token may change the fleet, not only see it */
  canChangeFleet(fleetId: number): Promise<boolean>;
}

const PAGE = 1000;
const IDS_PER_REQUEST = 100;
const TIMEOUT_MS = 60_000;

type ApiRecord = Record<string, unknown>;

const relation = (value: unknown): number | null => {
  const id = value && typeof value === 'object' ? (value as { __id?: unknown }).__id : value;
  return id == null ? null : Number(id);
};

const chunks = <T>(items: T[], size = IDS_PER_REQUEST): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

const recordsOf = (body: unknown): ApiRecord[] => {
  const { value, d } = (body ?? {}) as { value?: unknown; d?: unknown };
  const records = value ?? d;
  if (!Array.isArray(records)) throw new Error('open-balena-api returned an unexpected answer.');
  return records as ApiRecord[];
};

const pinField = (): string =>
  versions
    .resource('isPinnedOnRelease', process.env.REACT_APP_OPEN_BALENA_API_VERSION)
    .replace(/-/g, '__')
    .replace(/ /g, '_');

const OFFLINE = new Set(['disconnected', 'inactive']);

export const rolloutApi = (authorization: string, fetchImpl: typeof fetch = fetch): RolloutApi => {
  const request = (path: string, init: RequestInit = {}): Promise<Response> =>
    fetchImpl(`${apiUrl()}/${odataVersion()}/${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        Authorization: authorization,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  const send = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const response = await request(path, init);
    if (!response.ok) {
      const resource = path.split(/[?(]/)[0];
      throw new Error(`open-balena-api answered ${response.status} to ${init.method ?? 'GET'} ${resource}.`);
    }
    return response;
  };
  const query = (options: Record<string, string | number>): string =>
    Object.entries(options)
      .map(([name, value]) => `${name}=${encodeQueryValue(String(value))}`)
      .join('&');
  const get = async (resource: string, options: Record<string, string | number>) =>
    recordsOf(await (await send(`${resource}?${query(options)}`)).json());
  const patch = async (resource: string, filter: string, body: ApiRecord) => {
    await send(`${resource}?${query({ $filter: filter })}`, { method: 'PATCH', body: JSON.stringify(body) });
  };

  const pin = pinField();
  const targetFields: Record<RolloutKind, string> = {
    app: pin,
    os: 'should_be_operated_by__release',
    supervisor: 'should_be_managed_by__release',
  };
  // only the current OData version belongs to an api that knows update_status
  const reportsUpdateStatus = odataVersion() !== 'v6';
  const deviceFields = [
    ...['id', 'uuid', 'device_name', 'overall_status', 'overall_progress', 'is_running__release'],
    ...['is_of__device_type', 'os_version', 'supervisor_version', 'provisioning_state', 'provisioning_progress'],
    ...Object.values(targetFields),
    ...(reportsUpdateStatus ? ['update_status'] : []),
  ].join(',');
  const osOf = (record: ApiRecord): VersionState => {
    const update = getDeviceOsUpdateProgress({
      'provisioning state': record.provisioning_state,
      'provisioning progress': record.provisioning_progress,
    });
    return {
      version: record.os_version ? String(record.os_version) : null,
      target: relation(record[targetFields.os]),
      updateFailed: update?.status === 'failed',
      ...(update?.status === 'active' && update.progress !== undefined ? { progress: update.progress } : {}),
    };
  };
  const deviceOf = (record: ApiRecord): DeviceState => ({
    id: Number(record.id),
    uuid: String(record.uuid),
    name: String(record.device_name ?? ''),
    deviceTypeId: relation(record.is_of__device_type) ?? 0,
    online: !OFFLINE.has(String(record.overall_status)),
    pin: relation(record[pin]),
    runningReleaseId: relation(record.is_running__release),
    updateFailed: record.update_status === 'aborted' || record.update_status === 'rejected',
    ...(record.overall_progress == null ? {} : { progress: Number(record.overall_progress) }),
    os: osOf(record),
    supervisor: {
      version: record.supervisor_version ? String(record.supervisor_version) : null,
      target: relation(record[targetFields.supervisor]),
      // devices do not report how the update of their Supervisor goes
      updateFailed: false,
    },
  });

  return {
    fleet: async (fleetId) => {
      const [record] = await get('application', {
        $filter: `id eq ${fleetId}`,
        $select: 'id,should_track_latest_release,should_be_running__release',
      });
      if (!record) return undefined;
      return {
        id: fleetId,
        tracksLatest: Boolean(record.should_track_latest_release),
        targetReleaseId: relation(record.should_be_running__release),
      };
    },
    release: async (releaseId) => {
      const [record] = await get('release', { $filter: `id eq ${releaseId}` });
      if (!record) return undefined;
      return {
        id: releaseId,
        fleetId: relation(record.belongs_to__application) ?? 0,
        usable: record.status === 'success' && record.is_final !== false && !record.is_invalidated,
        record,
      };
    },
    fleetDevices: async (fleetId) => {
      const devices: DeviceState[] = [];
      for (;;) {
        // by id, not $skip: a device that is removed meanwhile would shift the pages
        const page = await get('device', {
          $filter: `belongs_to__application eq ${fleetId} and id gt ${devices[devices.length - 1]?.id ?? 0}`,
          $select: deviceFields,
          $orderby: 'id asc',
          $top: PAGE,
        });
        devices.push(...page.map(deviceOf));
        if (page.length < PAGE) return devices;
      }
    },
    devices: async (fleetId, ids) => {
      const devices: DeviceState[] = [];
      for (const chunk of chunks(ids)) {
        const page = await get('device', {
          $filter: `belongs_to__application eq ${fleetId} and id in (${chunk.join(',')})`,
          $select: deviceFields,
        });
        devices.push(...page.map(deviceOf));
      }
      return devices;
    },
    setTarget: async (kind, ids, releaseId) => {
      for (const chunk of chunks(ids)) {
        await patch('device', `id in (${chunk.join(',')})`, { [targetFields[kind]]: releaseId });
      }
    },
    unpin: async (ids, releaseId) => {
      for (const chunk of chunks(ids)) {
        await patch('device', `id in (${chunk.join(',')}) and ${pin} eq ${releaseId}`, { [pin]: null });
      }
    },
    setFleetTarget: (fleetId, releaseId) =>
      patch('application', `id eq ${fleetId}`, { should_be_running__release: releaseId }),
    canChangeFleet: async (fleetId) => {
      const response = await request(`application(${fleetId})/canAccess`, {
        method: 'POST',
        body: JSON.stringify({ method: 'PATCH' }),
      });
      if (response.ok) return true;
      if ([401, 403, 404].includes(response.status)) return false;
      throw new Error(`open-balena-api answered ${response.status} to the access check.`);
    },
  };
};
