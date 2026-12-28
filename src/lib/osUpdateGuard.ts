// Asks before a change that can abort the running Host OS update of a device: a changed configuration
// variable can make the Supervisor reboot the device at once, in the middle of the installation, and
// another OS target interrupts it. The Supervisor counts aborted attempts and gives up after three.
//
// This wraps the data provider, so that it holds for every page, list and dialog.

import { getAll, type ClientSortDataProvider } from './clientSort';
import { normalizeVersion } from './balenaVersion';
import { getDeviceOsUpdateProgress } from './deviceUpdateProgress';
import { versionState } from './deviceVersionDisplay';
import { releaseVersionLabel } from './releaseVersion';
import { getManyById, refId } from './varOverrides';
import { t } from '../i18n';

type Data = Record<string, unknown>;
type Reader = Pick<ClientSortDataProvider, 'getList' | 'getMany'>;

export interface UpdatingDevice {
  id: number;
  name: string;
}

/** Shows the question; false: do not change anything. */
export type ConfirmChange = (devices: UpdatingDevice[]) => Promise<boolean>;

const OS_TARGET = 'should be operated by-release';
/** The fleet's configuration variables come with the fleet. */
const FLEET = 'belongs to-application';
const DEVICE_FIELDS = [
  'id',
  'device name',
  'os version',
  'is connected to vpn',
  'provisioning state',
  'provisioning progress',
  OS_TARGET,
];

/** What a change reaches: the devices themselves, or all of a fleet. */
interface Affected {
  devices: number[];
  fleets: number[];
}

const VARIABLES: Record<string, { field: string; kind: keyof Affected } | undefined> = {
  'device config variable': { field: 'device', kind: 'devices' },
  'application config variable': { field: 'application', kind: 'fleets' },
};

const isId = (id: number | undefined): id is number => id !== undefined;

/**
 * The devices whose OS update runs or can start any moment. The reported state is not enough: a Supervisor
 * that starts during the update clears it. So a connected device that has not reached its target counts too.
 */
export const updatingDevices = (devices: Data[], targetVersions: Map<number, string>): UpdatingDevice[] =>
  devices
    .filter((device) => {
      const status = getDeviceOsUpdateProgress(device)?.status;
      if (status === 'active') return true;
      const target = targetVersions.get(refId(device[OS_TARGET]) ?? -1) ?? '';
      return (
        device['is connected to vpn'] === true &&
        versionState(normalizeVersion(device['os version']), normalizeVersion(target)) === 'pending'
      );
    })
    .map((device) => ({ id: Number(device.id), name: String(device['device name'] || t('Unnamed device')) }))
    .sort((a, b) => a.name.localeCompare(b.name));

const loadUpdatingDevices = async (reader: Reader, { devices, fleets }: Affected): Promise<UpdatingDevice[]> => {
  const records = new Map<number, Data>(devices.length ? await getManyById(reader, 'device', devices) : []);
  for (const fleet of new Set(fleets)) {
    const inFleet = await getAll(reader, 'device', {
      [FLEET]: fleet,
      'is connected to vpn': true,
      'select@': DEVICE_FIELDS.join(','),
    });
    for (const device of inFleet) records.set(Number(device.id), device);
  }
  const targets = [...records.values()].map((device) => refId(device[OS_TARGET])).filter(isId);
  const releases = targets.length ? await getManyById(reader, 'release', targets) : new Map<number, Data>();
  return updatingDevices(
    [...records.values()],
    new Map([...releases].map(([id, release]) => [id, releaseVersionLabel(release)])),
  );
};

/** Whether the update of a device record can disturb an OS update; without the former record every field counts. */
const disturbs = (data: Data, previous?: Data): boolean =>
  [OS_TARGET, FLEET].some(
    (field) => field in data && !(previous && field in previous && refId(previous[field]) === refId(data[field])),
  );

export class ChangeCancelledError extends Error {
  constructor() {
    super(t('Not changed, because of the Host OS update.'));
  }
}

/** A dialog that saves several records asks once: the answer holds this long for the same devices. */
const CONFIRMED_MS = 60_000;

interface GuardedProvider {
  getList: (resource: string, params: any) => Promise<any>;
  getMany: (resource: string, params: any) => Promise<any>;
  create: (resource: string, params: any) => Promise<any>;
  update: (resource: string, params: any) => Promise<any>;
  updateMany: (resource: string, params: any) => Promise<any>;
  delete: (resource: string, params: any) => Promise<any>;
  deleteMany: (resource: string, params: any) => Promise<any>;
  updateDevices: (params: any) => Promise<any>;
}

export const withOsUpdateGuard = <P extends GuardedProvider>(
  provider: P,
  confirm: ConfirmChange,
  now: () => number = Date.now,
): P => {
  const confirmed = new Map<number, number>();
  let questions: Promise<unknown> = Promise.resolve();

  const check = async (affected: () => Affected | Promise<Affected>) => {
    let updating: UpdatingDevice[];
    try {
      updating = await loadUpdatingDevices(provider, await affected());
    } catch (error) {
      // the check must not prevent the change
      console.warn('Could not check for running Host OS updates', error);
      return;
    }
    if (!updating.length) return;
    // one question at a time
    const question = questions.then(async () => {
      const open = updating.filter(({ id }) => now() - (confirmed.get(id) ?? -Infinity) >= CONFIRMED_MS);
      if (!open.length) return true;
      const yes = await confirm(open);
      if (yes) for (const { id } of open) confirmed.set(id, now());
      return yes;
    });
    questions = question.catch(() => undefined);
    if (!(await question)) throw new ChangeCancelledError();
  };

  /** The owners of variables: of the stored records, and where `data` moves them. */
  const checkVariables = async (resource: string, ids: unknown[], data?: Data) => {
    const variable = VARIABLES[resource];
    if (!variable) return;
    await check(async () => {
      const stored = ids.length ? [...(await getManyById(provider, resource, ids.map(Number))).values()] : [];
      const owners = [...stored, ...(data ? [data] : [])].map((record) => refId(record[variable.field])).filter(isId);
      return { devices: [], fleets: [], [variable.kind]: owners };
    });
  };

  const checkDevices = async (ids: unknown[], data: Data, previous?: Data) => {
    if (disturbs(data, previous)) await check(() => ({ devices: ids.map(Number), fleets: [] }));
  };

  return {
    ...provider,
    create: async (resource, params) => {
      await checkVariables(resource, [], params.data);
      return provider.create(resource, params);
    },
    update: async (resource, params) => {
      if (resource === 'device') await checkDevices([params.id], params.data, params.previousData);
      else await checkVariables(resource, [params.id], params.data);
      return provider.update(resource, params);
    },
    updateMany: async (resource, params) => {
      if (resource === 'device') await checkDevices(params.ids, params.data);
      else await checkVariables(resource, params.ids, params.data);
      return provider.updateMany(resource, params);
    },
    delete: async (resource, params) => {
      await checkVariables(resource, [params.id]);
      return provider.delete(resource, params);
    },
    deleteMany: async (resource, params) => {
      await checkVariables(resource, params.ids);
      return provider.deleteMany(resource, params);
    },
    updateDevices: async (params) => {
      await checkDevices(params.ids, params.data);
      return provider.updateDevices(params);
    },
  };
};
