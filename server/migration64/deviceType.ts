import { fetchRecords, deviceTypeReleases, apiUrl, matchingRelease, odataVersion } from '../routes/deviceUpdates';
import { importMissing } from '../rollouts/versions';
import { rolloutApi } from '../rollouts/api';
import { compareVersions } from '../../src/lib/balenaVersion';
import { withPermissionHint } from '../../src/lib/httpErrorMessage';

/** openBalena does not allow the change; trying again does not help. */
export class ChangeRefusedError extends Error {}

/** What the device type of a device in openBalena depends on. */
export interface DeviceTypeApi {
  /** the device in openBalena: its name and the slug of its type */
  current(authorization: string, deviceUuid: string): Promise<{ name: string; deviceType: string }>;
  /** fails if the change below is not possible: no rights, or a release is missing */
  verify(authorization: string, deviceUuid: string, deviceType: string, osVersion: string): Promise<void>;
  /**
   * Sets the type with the matching Supervisor and balenaOS releases, unless the device has the type already.
   * `otherImage`: the device runs the OS of another type and installs the right one, in any revision of the version.
   */
  change(
    authorization: string,
    deviceUuid: string,
    deviceType: string,
    osVersion: string,
    otherImage?: boolean,
  ): Promise<void>;
}

const relation = (value: unknown): number => Number((value as { __id?: unknown } | null)?.__id ?? value);
const quoted = (value: string): string => `'${value.replace(/'/g, "''")}'`;

const deviceOf = async (authorization: string, deviceUuid: string) => {
  const [device] = await fetchRecords(authorization, odataVersion(), 'device', {
    $filter: `uuid eq ${quoted(deviceUuid)}`,
    $select: 'id,device_name,os_version,supervisor_version,is_of__device_type,belongs_to__application',
  });
  if (!device) throw new Error('The device does not exist or is not accessible.');
  return {
    id: Number(device.id),
    name: String(device.device_name ?? ''),
    typeId: relation(device.is_of__device_type),
    fleetId: relation(device.belongs_to__application),
    osVersion: String(device.os_version ?? ''),
    supervisorVersion: String(device.supervisor_version ?? ''),
  };
};

const typeId = async (authorization: string, slug: string): Promise<number> => {
  const [type] = await fetchRecords(authorization, odataVersion(), 'device_type', {
    $filter: `slug eq ${quoted(slug)}`,
    $select: 'id',
  });
  if (!type) throw new Error(`openBalena has no device type ${slug}.`);
  return Number(type.id);
};

/**
 * open-balena-api only accepts the three fields together: the Supervisor release must match the architecture of
 * the type, the balenaOS release the type itself. The Supervisor keeps its version, so this is never a downgrade.
 */
const targetOf = async (
  authorization: string,
  deviceUuid: string,
  slug: string,
  osVersion: string,
  otherImage = false,
) => {
  const [device, newTypeId] = await Promise.all([deviceOf(authorization, deviceUuid), typeId(authorization, slug)]);
  if (!device.supervisorVersion) throw new Error('The device has not reported its Supervisor version yet.');
  const [supervisors, systems] = await Promise.all([
    deviceTypeReleases(authorization, 'supervisor', newTypeId),
    deviceTypeReleases(authorization, 'os', newTypeId),
  ]);
  const supervisor = matchingRelease(supervisors, device.supervisorVersion);
  if (!supervisor) throw new Error(`There is no Supervisor ${device.supervisorVersion} for ${slug}.`);
  // exactly the running one: any other makes the device install it
  const system = otherImage
    ? matchingRelease(systems, osVersion)
    : systems.find(({ version }) => version === osVersion);
  if (!system) throw new Error(`openBalena has no balenaOS ${osVersion} for ${slug}.`);
  return { device, newTypeId, supervisor, systemId: Number(system.id) };
};

export const deviceTypeApi: DeviceTypeApi = {
  current: async (authorization, deviceUuid) => {
    const device = await deviceOf(authorization, deviceUuid);
    const [type] = await fetchRecords(authorization, odataVersion(), 'device_type', {
      $filter: `id eq ${device.typeId}`,
      $select: 'id,slug',
    });
    return { name: device.name, deviceType: String(type?.slug ?? '') };
  },
  verify: async (authorization, deviceUuid, deviceType, osVersion) => {
    const { device } = await targetOf(authorization, deviceUuid, deviceType, osVersion);
    // what openBalena checks too, with the version that it knows
    if (device.osVersion && compareVersions(device.osVersion, osVersion) > 0) {
      throw new ChangeRefusedError(`openBalena knows the device with ${device.osVersion}, newer than ${osVersion}.`);
    }
    if (!(await rolloutApi(authorization).canChangeFleet(device.fleetId))) {
      throw new Error('You may not change the devices of this fleet.');
    }
  },
  change: async (authorization, deviceUuid, deviceType, osVersion, otherImage) => {
    const { device, newTypeId, supervisor, systemId } = await targetOf(
      authorization,
      deviceUuid,
      deviceType,
      osVersion,
      otherImage,
    );
    if (device.typeId === newTypeId) return;
    const imported = await importMissing(
      authorization,
      new Map([
        [
          newTypeId,
          {
            version: supervisor.version,
            ...(supervisor.target === 'version' ? {} : { releaseId: Number(supervisor.id) }),
          },
        ],
      ]),
    );
    const response = await fetch(`${apiUrl()}/${odataVersion()}/device(${device.id})`, {
      method: 'PATCH',
      headers: { 'Accept': 'application/json', 'Authorization': authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        is_of__device_type: newTypeId,
        should_be_managed_by__release: imported.get(newTypeId)!.releaseId,
        should_be_operated_by__release: systemId,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      const detail = (await response.text()).replace(/^"|"$/g, '').slice(0, 300);
      const message = `The device type could not be changed (${response.status}): ${detail}`;
      if (response.status === 400 || response.status === 403) throw new ChangeRefusedError(message);
      throw new Error(withPermissionHint(message, response.status));
    }
  },
};
