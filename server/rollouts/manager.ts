import { randomUUID } from 'node:crypto';
import { compareVersions, isVersion, normalizeVersion } from '../../src/lib/balenaVersion';
import { releaseVersionLabel } from '../../src/lib/releaseVersion';
import type {
  FleetRollouts,
  Rollout,
  RolloutAction,
  RolloutBlocker,
  RolloutCounts,
  RolloutDevice,
  RolloutDeviceFilter,
  RolloutDeviceReason,
  RolloutKind,
  RolloutPlan,
  RolloutSettings,
  RolloutSummary,
  VersionRolloutKind,
} from '../../src/types/rollout';
import type { DeviceState, FleetState, RolloutApi } from './api';
import type { RolloutStore } from './store';
import type { VersionReleases } from './versions';

/** A request that cannot be fulfilled; the message is for the user. */
export class RolloutError extends Error {}

const MINUTE = 60_000;
/** a device may report a failed update for this long: its Supervisor often gets further with the next try */
const UPDATE_FAILED_AFTER_MS = 10 * MINUTE;
const WAITING_PER_REQUEST = 100;
/** requests for waiting devices per check, so that many offline ones do not make it long */
const WAITING_REQUESTS = 5;

const LIMITS: Record<keyof RolloutSettings, [min: number, max: number]> = {
  parallel: [1, 500],
  testDevices: [0, 1000],
  maxFailures: [1, 1000],
  timeLimitMinutes: [5, 48 * 60],
  stableMinutes: [0, 24 * 60],
};

export const validSettings = (input: unknown): RolloutSettings => {
  const values = (input ?? {}) as Record<string, unknown>;
  const settings = Object.fromEntries(
    Object.entries(LIMITS).map(([name, [min, max]]) => {
      const value = values[name];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
        throw new RolloutError(`${name} must be a whole number from ${min} to ${max}.`);
      }
      return [name, value];
    }),
  ) as unknown as RolloutSettings;
  if (settings.stableMinutes >= settings.timeLimitMinutes) {
    throw new RolloutError('stableMinutes must be less than timeLimitMinutes.');
  }
  return settings;
};

/** Waiting, but its turn has to wait until it is back. */
const isOffline = (device: RolloutDevice): boolean => device.state === 'waiting' && device.online === false;

const countsOf = ({ devices }: Rollout): RolloutCounts => {
  const counts = { total: devices.length, waiting: 0, updating: 0, done: 0, failed: 0, skipped: 0, offline: 0 };
  for (const device of devices) {
    counts[device.state]++;
    if (isOffline(device)) counts.offline++;
  }
  return counts;
};

const summaryOf = (rollout: Rollout, error?: string): RolloutSummary => {
  const { devices: _devices, cursor: _cursor, acceptedFailures: _accepted, ...rest } = rollout;
  return { ...rest, counts: countsOf(rollout), ...(error ? { error } : {}) };
};

const isOver = ({ status }: Rollout): boolean => status === 'finished' || status === 'cancelled';

const kindOf = ({ kind = 'app' }: { kind?: RolloutKind }): RolloutKind => kind;

/** The release that the rollout gives the device. */
const targetIdOf = (rollout: Rollout, device: RolloutDevice): number => device.target?.releaseId ?? rollout.releaseId!;

const byTarget = (rollout: Rollout, devices: RolloutDevice[]): Map<number, RolloutDevice[]> => {
  const groups = new Map<number, RolloutDevice[]>();
  for (const device of devices) {
    const releaseId = targetIdOf(rollout, device);
    groups.set(releaseId, [...(groups.get(releaseId) ?? []), device]);
  }
  return groups;
};

/** Neither balenaOS nor the Supervisor goes back: a newer version is as good. */
const runsVersion = (reported: string | null, version: string): boolean =>
  isVersion(normalizeVersion(reported)) && compareVersions(reported!, version) >= 0;

/** What a device reports about the kind of update that the rollout does. */
interface Observation {
  target: number | null;
  /** it runs the release of the rollout */
  reached: boolean;
  updateFailed: boolean;
  progress?: number;
}

const observationOf = (rollout: Rollout, device: RolloutDevice, state: DeviceState): Observation => {
  const kind = kindOf(rollout);
  if (kind === 'app') {
    const { pin, runningReleaseId, updateFailed, progress } = state;
    return { target: pin, reached: runningReleaseId === rollout.releaseId, updateFailed, progress };
  }
  const { version, ...rest } = state[kind];
  return { ...rest, reached: runsVersion(version, device.target!.version) };
};

/** The device types in turn, so that the test devices are of different types. */
const mixedTypes = (states: DeviceState[]): DeviceState[] => {
  const seen = new Map<number, number>();
  return states
    .map((state) => {
      const turn = seen.get(state.deviceTypeId) ?? 0;
      seen.set(state.deviceTypeId, turn + 1);
      return { state, turn };
    })
    .sort((a, b) => a.turn - b.turn)
    .map(({ state }) => state);
};

export type RolloutTargetChoice =
  | { kind: 'app'; releaseId: number; includePinned: boolean }
  | { kind: VersionRolloutKind; version: string; releases: VersionReleases };

interface Selection {
  plan: RolloutPlan;
  devices: RolloutDevice[];
}

/**
 * Updates the devices of a fleet a few at a time: their app, by pinning them to a release, or their balenaOS or
 * Supervisor, by setting its target release. All state is in the store and read again for every step, so a restart
 * of the server continues where it stopped.
 */
export class RolloutManager {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly errors = new Map<number, string>();

  constructor(
    private readonly store: RolloutStore,
    private readonly api: RolloutApi,
    private readonly now: () => number = Date.now,
  ) {}

  /** One change at a time: the checks and the users' actions write the same documents. */
  private exclusive<T>(run: () => Promise<T>): Promise<T> {
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private time(): string {
    return new Date(this.now()).toISOString();
  }

  async list(fleetId: number): Promise<FleetRollouts> {
    const [active, history] = await Promise.all([this.store.active(fleetId), this.store.history(fleetId)]);
    return { enabled: true, active: active ? summaryOf(active, this.errors.get(fleetId)) : null, history };
  }

  /** The running rollouts of the fleets that `mayAccess` lets through, the latest first. */
  async listActive(mayAccess: (fleetId: number) => Promise<boolean>): Promise<RolloutSummary[]> {
    const rollouts = await Promise.all(
      (await this.store.activeFleetIds()).map(async (fleetId) =>
        (await mayAccess(fleetId)) ? this.store.active(fleetId) : undefined,
      ),
    );
    return rollouts
      .filter((rollout): rollout is Rollout => rollout !== undefined && !isOver(rollout))
      .map((rollout) => summaryOf(rollout, this.errors.get(rollout.fleetId)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async devices(
    fleetId: number,
    id: string,
    { state, page, perPage }: { state?: RolloutDeviceFilter; page: number; perPage: number },
  ): Promise<{ data: RolloutDevice[]; total: number }> {
    const active = await this.store.active(fleetId);
    const rollout = active?.id === id ? active : await this.store.finished(fleetId, id);
    if (!rollout) throw new RolloutError('The rollout does not exist.');
    const order = ['failed', 'updating', 'waiting', 'done', 'skipped'];
    const matching = rollout.devices
      .filter((device) => !state || state === (isOffline(device) ? 'offline' : device.state))
      .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.name.localeCompare(b.name));
    return { data: matching.slice((page - 1) * perPage, page * perPage), total: matching.length };
  }

  /** Devices left pinned by cancelled rollouts: no one pinned them by hand. */
  private async leftPins(fleetId: number): Promise<Map<number, number>> {
    const pins = new Map<number, number>();
    for (const { id, status, kind, releaseId } of await this.store.history(fleetId)) {
      if (kindOf({ kind }) !== 'app') continue;
      if (status === 'finished') break;
      const rollout = await this.store.finished(fleetId, id);
      for (const device of rollout?.devices ?? []) {
        if (device.pinned && device.previousPin === null && !pins.has(device.id)) pins.set(device.id, releaseId!);
      }
    }
    return pins;
  }

  private async selectForApp(fleet: FleetState, releaseId: number, includePinned: boolean): Promise<Selection> {
    const [states, leftPins, active] = await Promise.all([
      this.api.fleetDevices(fleet.id),
      this.leftPins(fleet.id),
      this.store.active(fleet.id),
    ]);
    const plan: RolloutPlan = { total: states.length, update: 0, offline: 0, already: 0, pinned: 0, unavailable: 0 };
    const devices: RolloutDevice[] = [];
    let unpinned = false;
    for (const state of states) {
      const ownPin = state.pin !== null && leftPins.get(state.id) !== state.pin;
      const already = state.pin === releaseId && state.runningReleaseId === releaseId;
      if (state.pin === null) unpinned = true;
      if (already) plan.already++;
      else if (ownPin && !includePinned) {
        plan.pinned++;
        continue;
      } else {
        plan.update++;
        if (!state.online) plan.offline++;
      }
      devices.push({
        id: state.id,
        uuid: state.uuid,
        name: state.name,
        state: already ? 'done' : 'waiting',
        previousPin: ownPin ? state.pin : null,
        online: state.online,
        // so that finishing removes a pin that a cancelled rollout has left
        ...(already && !ownPin ? { pinned: true } : {}),
        ...(!already && !ownPin && state.pin !== null ? { leftPin: state.pin } : {}),
      });
    }
    const blocker = ((): RolloutBlocker | undefined => {
      if (active) return 'active';
      if (fleet.tracksLatest) return 'follows-latest';
      if (unpinned && fleet.targetReleaseId === releaseId) return 'fleet-target';
      return plan.update ? undefined : 'no-devices';
    })();
    return { plan: { ...plan, ...(blocker ? { blocker } : {}) }, devices };
  }

  private async target(fleetId: number, releaseId: number) {
    const [fleet, release] = await Promise.all([this.api.fleet(fleetId), this.api.release(releaseId)]);
    if (!fleet) throw new RolloutError('The fleet does not exist.');
    if (!release || release.fleetId !== fleetId) throw new RolloutError('The release does not belong to the fleet.');
    if (!release.usable) throw new RolloutError('The release cannot be run: it is not final, failed or invalidated.');
    return { fleet, release };
  }

  private async selectForVersion(
    fleetId: number,
    kind: VersionRolloutKind,
    releases: VersionReleases,
  ): Promise<Selection> {
    const [states, active] = await Promise.all([this.api.fleetDevices(fleetId), this.store.active(fleetId)]);
    const plan: RolloutPlan = { total: states.length, update: 0, offline: 0, already: 0, pinned: 0, unavailable: 0 };
    const devices: RolloutDevice[] = [];
    for (const state of mixedTypes(states)) {
      const release = releases.get(state.deviceTypeId);
      if (!release) {
        plan.unavailable++;
        continue;
      }
      const { version, target, updateFailed } = state[kind];
      const already = runsVersion(version, release.version);
      if (already) plan.already++;
      else {
        plan.update++;
        if (!state.online) plan.offline++;
      }
      devices.push({
        id: state.id,
        uuid: state.uuid,
        name: state.name,
        state: already ? 'done' : 'waiting',
        // a preview may be of a release that is not imported yet
        target: { releaseId: release.releaseId ?? 0, version: release.version },
        previousPin: target,
        online: state.online,
        ...(updateFailed ? { oldFailure: true } : {}),
      });
    }
    const blocker: RolloutBlocker | undefined = active ? 'active' : plan.update ? undefined : 'no-devices';
    return { plan: { ...plan, ...(blocker ? { blocker } : {}) }, devices };
  }

  private async select(
    fleetId: number,
    choice: RolloutTargetChoice,
  ): Promise<Selection & Pick<Rollout, 'kind' | 'releaseId' | 'version'>> {
    if (choice.kind !== 'app') {
      const { kind, version, releases } = choice;
      if (!releases.size) throw new RolloutError('There is no release of this version for the devices of the fleet.');
      return { ...(await this.selectForVersion(fleetId, kind, releases)), kind, version };
    }
    const { kind, releaseId, includePinned } = choice;
    const { fleet, release } = await this.target(fleetId, releaseId);
    const version = releaseVersionLabel(
      Object.fromEntries(Object.entries(release.record).map(([name, value]) => [name.replace(/_/g, ' '), value])),
    );
    return { ...(await this.selectForApp(fleet, releaseId, includePinned)), kind, releaseId, version };
  }

  /** The devices of the fleet as they are now. */
  fleetDevices(fleetId: number): Promise<DeviceState[]> {
    return this.api.fleetDevices(fleetId);
  }

  async plan(fleetId: number, choice: RolloutTargetChoice): Promise<RolloutPlan> {
    return (await this.select(fleetId, choice)).plan;
  }

  start(params: {
    fleetId: number;
    choice: RolloutTargetChoice;
    settings: RolloutSettings;
    createdBy: string;
  }): Promise<RolloutSummary> {
    return this.exclusive(async () => {
      const { fleetId, settings } = params;
      const { plan, devices, ...what } = await this.select(fleetId, params.choice);
      if (plan.blocker) throw new RolloutError(`The rollout cannot start (${plan.blocker}).`);
      if (devices.some(({ target }) => target && !target.releaseId)) {
        throw new RolloutError('A release of this version is missing in openBalena.');
      }
      const rollout: Rollout = {
        id: randomUUID(),
        fleetId,
        ...what,
        createdAt: this.time(),
        createdBy: params.createdBy,
        status: 'running',
        settings,
        approved: settings.testDevices === 0,
        acceptedFailures: 0,
        cursor: 0,
        devices,
      };
      await this.store.save(rollout);
      return summaryOf(rollout);
    });
  }

  act(
    fleetId: number,
    id: string,
    action: RolloutAction,
    params: { settings?: unknown; deviceIds?: number[] } = {},
  ): Promise<RolloutSummary> {
    return this.exclusive(async () => {
      const rollout = await this.store.active(fleetId);
      // the page may show a rollout that is over by now
      if (!rollout || rollout.id !== id || isOver(rollout) || rollout.status === 'finishing') {
        throw new RolloutError('The rollout is not running any more.');
      }
      switch (action) {
        case 'pause':
          rollout.status = 'paused';
          rollout.pauseReason = 'user';
          break;
        case 'continue':
          await this.requireFixedFleet(rollout);
          // the go-ahead after the test devices
          if (rollout.status === 'approval') rollout.approved = true;
          this.resume(rollout);
          break;
        case 'retry': {
          await this.requireFixedFleet(rollout);
          const ids = params.deviceIds && new Set(params.deviceIds);
          for (const device of rollout.devices) {
            if (device.state !== 'failed' || (ids && !ids.has(device.id))) continue;
            device.state = 'waiting';
            for (const field of [
              'startedAt',
              'stableSince',
              'errorSince',
              'finishedAt',
              'reason',
              'progress',
            ] as const) {
              delete device[field];
            }
          }
          rollout.acceptedFailures = Math.min(rollout.acceptedFailures, countsOf(rollout).failed);
          // a test device is tested again before the approval
          if (rollout.status === 'review' || rollout.status === 'approval') this.resume(rollout);
          break;
        }
        case 'settings':
          rollout.settings = validSettings({ ...rollout.settings, ...(params.settings as object) });
          break;
        case 'finish':
          await this.requireFixedFleet(rollout);
          rollout.status = 'finishing';
          break;
        case 'cancel':
          rollout.status = 'cancelled';
          rollout.finishedAt = this.time();
          break;
        default:
          throw new RolloutError('Unknown action.');
      }
      if (rollout.status !== 'paused') delete rollout.pauseReason;
      await this.store.save(rollout);
      if (isOver(rollout)) await this.store.archive(rollout, summaryOf(rollout));
      return summaryOf(rollout);
    });
  }

  /** Only a rollout of the app is pointless while every new release goes to all devices. */
  private async requireFixedFleet({ kind, fleetId }: Rollout): Promise<void> {
    if (kindOf({ kind }) !== 'app') return;
    if ((await this.api.fleet(fleetId))?.tracksLatest) {
      throw new RolloutError('The fleet follows its latest release. Set it to a fixed release first.');
    }
  }

  private resume(rollout: Rollout): void {
    rollout.status = 'running';
    rollout.acceptedFailures = countsOf(rollout).failed;
  }

  /** One check of all running rollouts. */
  async check(): Promise<void> {
    for (const fleetId of await this.store.activeFleetIds()) {
      await this.exclusive(async () => {
        try {
          const rollout = await this.store.active(fleetId);
          if (rollout) await this.advance(rollout);
          this.errors.delete(fleetId);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.errors.set(fleetId, message);
          console.error(`Rollout of fleet ${fleetId}: ${message}`);
        }
      });
    }
  }

  private async advance(rollout: Rollout): Promise<void> {
    const before = JSON.stringify(rollout);
    if (!isOver(rollout) && rollout.status !== 'finishing') {
      const fleet = await this.api.fleet(rollout.fleetId);
      if (!fleet) {
        rollout.status = 'cancelled';
        rollout.finishedAt = this.time();
      } else {
        await this.follow(rollout);
        if (kindOf(rollout) === 'app' && fleet.tracksLatest && rollout.status !== 'paused') {
          rollout.status = 'paused';
          rollout.pauseReason = 'follows-latest';
        }
        this.decide(rollout);
        if (rollout.status === 'running') {
          await this.startNext(rollout);
          this.decide(rollout);
        }
      }
    }
    if (rollout.status === 'finishing') {
      // before the changes, so that an interruption finishes them later
      await this.store.save(rollout);
      await this.finish(rollout);
    }
    if (isOver(rollout)) await this.store.archive(rollout, summaryOf(rollout));
    else if (JSON.stringify(rollout) !== before) await this.store.save(rollout);
  }

  /** Brings the devices that had their turn up to date with what they report. */
  private async follow(rollout: Rollout): Promise<void> {
    // failed ones too: some get there later
    const devices = rollout.devices.filter(({ state }) => state === 'updating' || state === 'failed');
    if (!devices.length) return;
    const states = await this.statesOf(rollout, devices);
    const unsent = devices.filter((device) => {
      const state = states.get(device.id);
      return device.state === 'updating' && !device.pinned && state && !this.isAhead(rollout, device, state);
    });
    // the server stopped before it could set their release
    await this.setTargets(rollout, unsent);
    for (const device of devices) {
      if (unsent.includes(device)) continue;
      const state = states.get(device.id);
      if (!state) this.close(device, 'skipped', 'removed');
      else if (
        observationOf(rollout, device, state).target !== targetIdOf(rollout, device) &&
        !this.isAhead(rollout, device, state)
      ) {
        this.close(device, 'skipped', 'pin-changed');
      } else this.observe(rollout, device, state);
    }
  }

  /** With balenaOS and the Supervisor a device may already be on the version, or beyond it, by another way. */
  private isAhead(rollout: Rollout, device: RolloutDevice, state: DeviceState): boolean {
    return kindOf(rollout) !== 'app' && observationOf(rollout, device, state).reached;
  }

  private observe(rollout: Rollout, device: RolloutDevice, state: DeviceState): void {
    const { settings } = rollout;
    const { reached, updateFailed, progress } = observationOf(rollout, device, state);
    const now = this.now();
    device.online = state.online;
    if (progress === undefined) delete device.progress;
    else device.progress = progress;

    if (reached && state.online) {
      device.stableSince ??= this.time();
      if (now - Date.parse(device.stableSince) >= settings.stableMinutes * MINUTE) {
        this.close(device, 'done');
        return;
      }
    } else delete device.stableSince;

    if (!updateFailed) delete device.oldFailure;
    if (updateFailed && !device.oldFailure && !reached) device.errorSince ??= this.time();
    else delete device.errorSince;

    if (device.state === 'failed') return;
    if (device.errorSince && now - Date.parse(device.errorSince) >= UPDATE_FAILED_AFTER_MS) {
      this.close(device, 'failed', 'update-failed');
    } else if (
      !device.stableSince &&
      now - Date.parse(device.startedAt ?? this.time()) >= settings.timeLimitMinutes * MINUTE
    ) {
      this.close(device, 'failed', 'time-limit');
    }
  }

  private close(device: RolloutDevice, state: 'done' | 'failed' | 'skipped', reason?: RolloutDeviceReason): void {
    device.state = state;
    device.finishedAt = this.time();
    if (reason) device.reason = reason;
    else delete device.reason;
    delete device.stableSince;
    delete device.errorSince;
    if (state !== 'failed') delete device.progress;
  }

  /** The rollout's status, from the states of its devices. */
  private decide(rollout: Rollout): void {
    const { waiting, updating, failed } = countsOf(rollout);
    rollout.acceptedFailures = Math.min(rollout.acceptedFailures, failed);
    // failed devices got there after all
    if (rollout.status === 'review' && !failed) rollout.status = 'finishing';
    if (rollout.status !== 'running') return;
    if (!waiting && !updating) rollout.status = failed ? 'review' : 'finishing';
    else if (failed - rollout.acceptedFailures >= rollout.settings.maxFailures) {
      rollout.status = 'paused';
      rollout.pauseReason = 'failures';
    } else if (!rollout.approved && !updating && this.testSlots(rollout) <= 0) rollout.status = 'approval';
  }

  private testSlots({ approved, settings, devices }: Rollout): number {
    if (approved) return Infinity;
    // a device that was skipped has tested nothing
    return settings.testDevices - devices.filter((device) => device.startedAt && device.state !== 'skipped').length;
  }

  private async startNext(rollout: Rollout): Promise<void> {
    const waiting = rollout.devices.filter(({ state }) => state === 'waiting');
    if (!waiting.length) return;
    const free = Math.min(rollout.settings.parallel - countsOf(rollout).updating, this.testSlots(rollout));
    const next: RolloutDevice[] = [];
    const first = rollout.cursor % waiting.length;
    const inTurn = [...waiting.slice(first), ...waiting.slice(0, first)];
    let seen = 0;
    // one request even without a free slot, to see who is online
    for (let request = 0; request < WAITING_REQUESTS && seen < inTurn.length; request++) {
      if (request && next.length >= free) break;
      const devices = inTurn.slice(seen, seen + WAITING_PER_REQUEST);
      const states = await this.statesOf(rollout, devices);
      for (const device of devices) {
        const state = states.get(device.id);
        if (!state) {
          this.close(device, 'skipped', 'removed');
          continue;
        }
        device.online = state.online;
        device.name = state.name;
        if (this.isAhead(rollout, device, state)) this.close(device, 'done');
        else if (!this.targetIsKnown(rollout, device, state)) this.close(device, 'skipped', 'pin-changed');
        else if (state.online && next.length < free) next.push(device);
      }
      seen += devices.length;
    }
    // the next check goes on behind the ones seen, except when there are online ones left for it
    const onlineLeft = inTurn.slice(0, seen).some((d) => d.state === 'waiting' && d.online && !next.includes(d));
    rollout.cursor = onlineLeft ? first : first + seen;
    if (!next.length) return;
    for (const device of next) {
      device.state = 'updating';
      device.startedAt = this.time();
      delete device.pinned;
    }
    // first saved, then sent: after an interruption the releases are set again instead of being forgotten
    await this.store.save(rollout);
    await this.setTargets(rollout, next);
  }

  /** Whether the device's pin or target is the one from before the rollout, or the rollout's own. */
  private targetIsKnown(rollout: Rollout, device: RolloutDevice, state: DeviceState): boolean {
    const { target } = observationOf(rollout, device, state);
    return target === device.previousPin || target === targetIdOf(rollout, device) || target === device.leftPin;
  }

  private async statesOf({ fleetId }: Rollout, devices: RolloutDevice[]): Promise<Map<number, DeviceState>> {
    const states = await this.api.devices(
      fleetId,
      devices.map(({ id }) => id),
    );
    return new Map(states.map((state) => [state.id, state]));
  }

  private async setTargets(rollout: Rollout, devices: RolloutDevice[]): Promise<void> {
    for (const [releaseId, group] of byTarget(rollout, devices)) {
      await this.api.setTarget(
        kindOf(rollout),
        group.map(({ id }) => id),
        releaseId,
      );
      for (const device of group) device.pinned = true;
    }
  }

  private async finish(rollout: Rollout): Promise<void> {
    if (kindOf(rollout) === 'app') await this.releaseToFleet(rollout, rollout.releaseId!);
    else await this.sendToWaiting(rollout);
    rollout.status = 'finished';
    rollout.finishedAt = this.time();
  }

  /** A fleet has no balenaOS or Supervisor of its own: the devices that are left get their target now. */
  private async sendToWaiting(rollout: Rollout): Promise<void> {
    const waiting = rollout.devices.filter(({ state }) => state === 'waiting');
    if (!waiting.length) return;
    const states = await this.statesOf(rollout, waiting);
    const left: RolloutDevice[] = [];
    for (const device of waiting) {
      const state = states.get(device.id);
      if (!state) this.close(device, 'skipped', 'removed');
      else if (this.isAhead(rollout, device, state)) this.close(device, 'done');
      else if (!this.targetIsKnown(rollout, device, state)) this.close(device, 'skipped', 'pin-changed');
      else left.push(device);
    }
    await this.setTargets(rollout, left);
  }

  /** The release becomes the fleet's; the devices follow the fleet again, unless they had a pin of their own. */
  private async releaseToFleet(rollout: Rollout, releaseId: number): Promise<void> {
    await this.api.setFleetTarget(rollout.fleetId, releaseId);
    const own = rollout.devices.filter(({ pinned, previousPin }) => pinned && previousPin === null);
    await this.api.unpin(
      own.map(({ id }) => id),
      releaseId,
    );
    // pins of earlier rollouts, on devices that did not have their turn
    const left = rollout.devices.filter(({ pinned, leftPin }) => !pinned && leftPin !== undefined);
    for (const pin of new Set(left.map(({ leftPin }) => leftPin!))) {
      await this.api.unpin(
        left.filter(({ leftPin }) => leftPin === pin).map(({ id }) => id),
        pin,
      );
    }
  }
}
