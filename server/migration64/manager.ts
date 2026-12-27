import type {
  DeviceMigrationStatus,
  MigrationAction,
  MigrationCheck,
  MigrationFailure,
  MigrationFailureCode,
  MigrationJob,
  Migrations,
  MigrationStep,
} from '../../src/types/migration64';
import { compareVersions } from '../../src/lib/balenaVersion';
import type { RemoteIdentity } from '../remoteAccess/auth';
import type { DeviceCommand } from './device';
import { ChangeRefusedError, type DeviceTypeApi } from './deviceType';

/** A request that cannot be fulfilled; the message is for the user. */
export class MigrationError extends Error {}

/** What the migration does on the host OS of a device. */
export interface DeviceHost {
  status(identity: RemoteIdentity, deviceUuid: string): Promise<DeviceMigrationStatus>;
  start(identity: RemoteIdentity, deviceUuid: string, command: DeviceCommand): Promise<void>;
  reboot(identity: RemoteIdentity, deviceUuid: string): Promise<void>;
  updateSupervisor(identity: RemoteIdentity, deviceUuid: string): Promise<void>;
}

const TYPE_32 = 'raspberrypi3';
/** the image twice (packed and unpacked), once more for a smaller root partition, and the boot files */
const NEEDED_MB = 1000;
const MAX_PREPARING = 4;
const MINUTE = 60_000;
const REPEAT_MS = 5 * MINUTE;

/** For steps that are over on their own; a device that waits for its turn or is offline before that has time. */
const TIME_LIMITS: Partial<Record<MigrationStep, number>> = {
  writing: 60 * MINUTE,
  switching: 30 * MINUTE,
  // with the way back to 32-bit: the self-test takes 15 minutes to give up, then the device boots again
  rebooting: 45 * MINUTE,
  testing: 45 * MINUTE,
  supervisor: 45 * MINUTE,
  cleanup: 30 * MINUTE,
};
const GIVE_UP_MS = 24 * 60 * MINUTE;

/** one device at a time is between these steps: a problem of the new system must not hit several */
const SWITCHING = new Set<MigrationStep>(['writing', 'switching', 'rebooting', 'testing', 'supervisor', 'cleanup']);

interface Entry {
  job: MigrationJob;
  identity: RemoteIdentity;
  /** the last step that this job has started on the device */
  started?: DeviceCommand;
  /** the device was told to do something that takes a while (reboot, Supervisor update) */
  askedAt?: number;
  /** openBalena is known to have the 64-bit type */
  typeChanged?: boolean;
  /** who may see it */
  viewers: Set<number>;
}

const isOver = ({ step }: MigrationJob): boolean => step === 'done' || step === 'failed' || step === 'prepared';

/** The device type that fits the hardware and the OS that runs on it. */
const expectedType = (status: DeviceMigrationStatus): string | undefined =>
  status.deviceType ? (status.kernel === 'aarch64' ? status.deviceType : TYPE_32) : undefined;

/** Why the device cannot be migrated from where it is. */
export const blockerOf = (status: DeviceMigrationStatus): MigrationFailure | undefined => {
  const { phase, osVersion, targetVersion } = status;
  if (phase !== 'new' && phase !== 'prepared' && phase !== 'rolled-back') return undefined;
  if (status.problem) return { code: 'unsupported', detail: status.problem };
  // openBalena refuses a downgrade, and that only after the device has switched its boot path
  if (targetVersion && compareVersions(osVersion, targetVersion) > 0) {
    return { code: 'newer-os', detail: `${osVersion} > ${targetVersion}` };
  }
  if (phase !== 'new') return undefined;
  if (status.freeMb < NEEDED_MB) return { code: 'space', detail: `${status.freeMb} MB` };
  if (status.download !== 'ok') return { code: status.download };
  return undefined;
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Moves devices from 32-bit to 64-bit balenaOS. The state of each migration is on the device: every check reads it and
 * does what comes next. So nothing is lost when this server restarts; started again, a device goes on where it is.
 */
export class MigrationManager {
  private readonly entries = new Map<string, Entry>();
  private paused: Migrations['paused'];
  private round?: Promise<void>;

  constructor(
    private readonly host: DeviceHost,
    private readonly types: DeviceTypeApi,
    private readonly mayAccess: (identity: RemoteIdentity, deviceUuid: string) => Promise<void>,
    private readonly now: () => number = Date.now,
  ) {}

  async check(identity: RemoteIdentity, deviceUuid: string): Promise<MigrationCheck> {
    await this.mayAccess(identity, deviceUuid);
    const [status, { deviceType }] = await Promise.all([
      this.host.status(identity, deviceUuid),
      this.types.current(`Bearer ${identity.token}`, deviceUuid),
    ]);
    const blocker = blockerOf(status);
    return { status, deviceType, expectedDeviceType: expectedType(status), ...(blocker ? { blocker } : {}) };
  }

  /** Gives the device the type of its hardware; what it is comes from the device, not from the request. */
  async correctDeviceType(identity: RemoteIdentity, deviceUuid: string): Promise<MigrationCheck> {
    if (this.isActive(deviceUuid)) throw new MigrationError('A migration of this device is running.');
    const { status, expectedDeviceType } = await this.check(identity, deviceUuid);
    if (!expectedDeviceType) throw new MigrationError(`Unknown hardware: ${status.model}.`);
    if (status.running || status.phase === 'committed' || status.phase === 'testing') {
      throw new MigrationError('The device is in the middle of a migration.');
    }
    await this.types.change(
      `Bearer ${identity.token}`,
      deviceUuid,
      expectedDeviceType,
      status.osVersion,
      status.osSlug !== expectedDeviceType,
    );
    return this.check(identity, deviceUuid);
  }

  async start(identity: RemoteIdentity, deviceUuids: string[], prepareOnly: boolean): Promise<Migrations> {
    const added = deviceUuids.filter((uuid) => !this.isActive(uuid));
    const names = await Promise.all(
      added.map(async (uuid) => {
        await this.mayAccess(identity, uuid);
        return (await this.types.current(`Bearer ${identity.token}`, uuid)).name;
      }),
    );
    const at = new Date(this.now()).toISOString();
    // a pause belongs to the migrations that it has stopped
    if (![...this.entries.values()].some(({ job }) => !isOver(job))) this.paused = undefined;
    for (const [index, deviceUuid] of added.entries()) {
      // another request may have been faster
      if (this.isActive(deviceUuid)) continue;
      this.entries.set(deviceUuid, {
        identity,
        viewers: new Set([identity.userId]),
        job: {
          deviceUuid,
          deviceName: names[index],
          prepareOnly,
          step: 'queued',
          startedAt: at,
          stepSince: at,
          output: '',
        },
      });
    }
    return this.list(identity);
  }

  /** The migrations of the devices that the user may access. */
  async list(identity: RemoteIdentity): Promise<Migrations> {
    const entries = [...this.entries.values()];
    await Promise.all(
      entries
        .filter(({ viewers }) => !viewers.has(identity.userId))
        .map(async ({ viewers, job }) => {
          await this.mayAccess(identity, job.deviceUuid).then(
            () => viewers.add(identity.userId),
            () => undefined,
          );
        }),
    );
    return {
      jobs: entries.filter(({ viewers }) => viewers.has(identity.userId)).map(({ job }) => job),
      ...(this.paused ? { paused: this.paused } : {}),
    };
  }

  async act(identity: RemoteIdentity, action: MigrationAction): Promise<Migrations> {
    const { jobs } = await this.list(identity);
    if (action === 'dismiss') {
      jobs.filter(isOver).forEach(({ deviceUuid }) => this.entries.delete(deviceUuid));
    } else if (jobs.length) {
      this.paused = action === 'pause' ? 'user' : undefined;
    }
    return this.list(identity);
  }

  /** One round over all migrations; a second call during it gets the same one. */
  run(): Promise<void> {
    this.round ??= this.checkAll().finally(() => {
      this.round = undefined;
    });
    return this.round;
  }

  private async checkAll(): Promise<void> {
    const busy = this.paused || this.count((step) => SWITCHING.has(step)) > 0;
    const active = [...this.entries.values()].filter(({ job }) => !isOver(job) && !(busy && job.step === 'waiting'));
    await Promise.all(active.map((entry) => this.advance(entry)));
  }

  private isActive(deviceUuid: string): boolean {
    const entry = this.entries.get(deviceUuid);
    return !!entry && !isOver(entry.job);
  }

  private count(matches: (step: MigrationStep) => boolean): number {
    return [...this.entries.values()].filter(({ job }) => matches(job.step)).length;
  }

  private enter(entry: Entry, step: MigrationStep): void {
    if (entry.job.step === step) return;
    entry.job.step = step;
    entry.job.stepSince = new Date(this.now()).toISOString();
    entry.askedAt = undefined;
    if (isOver(entry.job)) entry.job.finishedAt = entry.job.stepSince;
  }

  private fail(entry: Entry, code: MigrationFailureCode, detail?: string): void {
    const { job } = entry;
    job.failure = { code, ...(detail ? { detail } : {}) };
    job.failedAt = job.step;
    job.problem = undefined;
    // the next one could run into the same
    if (SWITCHING.has(job.step)) this.paused = 'failure';
    this.enter(entry, 'failed');
  }

  private async advance(entry: Entry): Promise<void> {
    const { job, identity } = entry;
    try {
      const status = await this.host.status(identity, job.deviceUuid);
      job.model = status.model;
      job.output = status.output || job.output;
      job.problem = undefined;
      await this.next(entry, status);
    } catch (error) {
      if (error instanceof ChangeRefusedError) this.fail(entry, 'refused', error.message);
      else job.problem = messageOf(error);
    }
    if (isOver(job)) return;
    const elapsed = this.now() - Date.parse(job.stepSince);
    const limit = TIME_LIMITS[job.step];
    if (limit ? elapsed > limit : this.now() - Date.parse(job.startedAt) > GIVE_UP_MS) {
      this.fail(entry, job.step === 'rebooting' ? 'not-back' : 'time-limit', job.problem);
    }
  }

  private async begin(entry: Entry, step: MigrationStep, command: DeviceCommand): Promise<void> {
    const before = entry.job.step;
    // before the request: it takes the place in the queue
    this.enter(entry, step);
    try {
      await this.host.start(entry.identity, entry.job.deviceUuid, command);
      entry.started = command;
    } catch (error) {
      if (before === 'queued' || before === 'waiting') this.enter(entry, before);
      throw error;
    }
  }

  /** Asks the device for something that takes a while, and again if nothing has happened for long. */
  private async ask(entry: Entry, request: () => Promise<void>): Promise<void> {
    if (entry.askedAt !== undefined && this.now() - entry.askedAt < REPEAT_MS) return;
    await request();
    entry.askedAt = this.now();
  }

  private async useDeviceType(entry: Entry, deviceType: string, osVersion: string): Promise<void> {
    if (entry.typeChanged) return;
    await this.types.change(`Bearer ${entry.identity.token}`, entry.job.deviceUuid, deviceType, osVersion);
    entry.typeChanged = true;
  }

  /** What comes next, from the state of the device. */
  private async next(entry: Entry, status: DeviceMigrationStatus): Promise<void> {
    const { job, identity, started } = entry;
    const { deviceUuid } = job;
    if (status.running) {
      // also a step that an earlier server has started
      if (status.phase === 'new') this.enter(entry, 'preparing');
      else if (status.phase === 'booted') this.enter(entry, 'cleanup');
      else if (status.phase === 'prepared' || status.phase === 'committed') this.enter(entry, 'writing');
      return;
    }
    const [command, code] = status.last.split(' ');
    // the script has ended without the state that it leads to
    const hasFailed = (expected: DeviceCommand): boolean =>
      started === expected && command === expected && code !== '0';
    const lastLine = status.output.trim().split('\n').pop();

    switch (status.phase) {
      case 'new': {
        if (hasFailed('prepare')) return this.fail(entry, 'script', lastLine);
        const blocker = blockerOf(status);
        if (blocker) return this.fail(entry, blocker.code, blocker.detail);
        if (job.step === 'queued' && this.count((step) => step === 'preparing') >= MAX_PREPARING) return;
        return this.begin(entry, 'preparing', 'prepare');
      }

      case 'prepared': {
        if (hasFailed('commit')) return this.fail(entry, 'script', lastLine);
        const blocker = blockerOf(status);
        if (blocker) return this.fail(entry, blocker.code, blocker.detail);
        if (job.prepareOnly) return this.enter(entry, 'prepared');
        if (job.step !== 'writing') {
          this.enter(entry, 'waiting');
          // what openBalena would refuse later must not stop the device half way
          await this.types.verify(`Bearer ${identity.token}`, deviceUuid, status.deviceType, status.targetVersion);
          if (this.paused || this.count((step) => SWITCHING.has(step)) > 0) return;
        }
        return this.begin(entry, 'writing', 'commit');
      }

      case 'committed':
        // still the 32-bit system, its Supervisor is stopped: openBalena first, then the new system may start
        if (job.step !== 'rebooting') this.enter(entry, 'switching');
        await this.useDeviceType(entry, status.deviceType, status.targetVersion);
        this.enter(entry, 'rebooting');
        return this.ask(entry, () => this.host.reboot(identity, deviceUuid));

      case 'testing':
        this.enter(entry, 'testing');
        return this.useDeviceType(entry, status.deviceType, status.osVersion);

      case 'booted':
        if (job.step === 'cleanup') {
          if (hasFailed('finish')) return this.fail(entry, 'script', lastLine);
          return command === 'finish' ? this.enter(entry, 'done') : this.begin(entry, 'cleanup', 'finish');
        }
        this.enter(entry, 'supervisor');
        await this.useDeviceType(entry, status.deviceType, status.osVersion);
        if (status.supervisorArch !== 'arm64') {
          return this.ask(entry, () => this.host.updateSupervisor(identity, deviceUuid));
        }
        return this.begin(entry, 'cleanup', 'finish');

      case 'rolled-back':
        entry.typeChanged = false;
        await this.useDeviceType(entry, TYPE_32, status.osVersion);
        entry.typeChanged = false;
        // found at the start: the user tries again
        if (job.step === 'queued') return this.host.start(identity, deviceUuid, 'reset');
        return this.fail(entry, 'rolled-back');
    }
  }
}
