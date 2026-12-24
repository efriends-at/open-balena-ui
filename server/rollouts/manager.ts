import { randomUUID } from 'node:crypto';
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
  RolloutPlan,
  RolloutSettings,
  RolloutSummary,
} from '../../src/types/rollout';
import type { DeviceState, FleetState, RolloutApi } from './api';
import type { RolloutStore } from './store';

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
  timeLimitMinutes: [5, 24 * 60],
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

export const summaryOf = (rollout: Rollout, error?: string): RolloutSummary => {
  const { devices: _devices, cursor: _cursor, acceptedFailures: _accepted, ...rest } = rollout;
  return { ...rest, counts: countsOf(rollout), ...(error ? { error } : {}) };
};

const isOver = ({ status }: Rollout): boolean => status === 'finished' || status === 'cancelled';

interface Selection {
  plan: RolloutPlan;
  devices: RolloutDevice[];
}

/**
 * Updates the devices of a fleet to a release a few at a time, by pinning them. All state is in the store
 * and read again for every step, so a restart of the server continues where it stopped.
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
    for (const { id, status, releaseId } of await this.store.history(fleetId)) {
      if (status === 'finished') break;
      const rollout = await this.store.finished(fleetId, id);
      for (const device of rollout?.devices ?? []) {
        if (device.pinned && device.previousPin === null && !pins.has(device.id)) pins.set(device.id, releaseId);
      }
    }
    return pins;
  }

  private async select(fleet: FleetState, releaseId: number, includePinned: boolean): Promise<Selection> {
    const [states, leftPins, active] = await Promise.all([
      this.api.fleetDevices(fleet.id),
      this.leftPins(fleet.id),
      this.store.active(fleet.id),
    ]);
    const plan: RolloutPlan = { total: states.length, update: 0, offline: 0, already: 0, pinned: 0 };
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

  async plan(fleetId: number, releaseId: number, includePinned: boolean): Promise<RolloutPlan> {
    const { fleet } = await this.target(fleetId, releaseId);
    return (await this.select(fleet, releaseId, includePinned)).plan;
  }

  start(params: {
    fleetId: number;
    releaseId: number;
    includePinned: boolean;
    settings: RolloutSettings;
    createdBy: string;
  }): Promise<RolloutSummary> {
    return this.exclusive(async () => {
      const { fleetId, releaseId, settings } = params;
      const { fleet, release } = await this.target(fleetId, releaseId);
      const { plan, devices } = await this.select(fleet, releaseId, params.includePinned);
      if (plan.blocker) throw new RolloutError(`The rollout cannot start (${plan.blocker}).`);
      const version = releaseVersionLabel(
        Object.fromEntries(Object.entries(release.record).map(([name, value]) => [name.replace(/_/g, ' '), value])),
      );
      const rollout: Rollout = {
        id: randomUUID(),
        fleetId,
        releaseId,
        version,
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
          await this.requireFixedFleet(fleetId);
          // the go-ahead after the test devices
          if (rollout.status === 'approval') rollout.approved = true;
          this.resume(rollout);
          break;
        case 'retry': {
          await this.requireFixedFleet(fleetId);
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
          await this.requireFixedFleet(fleetId);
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

  private async requireFixedFleet(fleetId: number): Promise<void> {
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
        if (fleet.tracksLatest && rollout.status !== 'paused') {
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
    const unsent = devices.filter((device) => device.state === 'updating' && !device.pinned && states.has(device.id));
    // the server stopped before it could pin them
    await this.pin(rollout, unsent);
    for (const device of devices) {
      if (unsent.includes(device)) continue;
      const state = states.get(device.id);
      if (!state) this.close(device, 'skipped', 'removed');
      else if (state.pin !== rollout.releaseId) this.close(device, 'skipped', 'pin-changed');
      else this.observe(rollout, device, state);
    }
  }

  private observe({ releaseId, settings }: Rollout, device: RolloutDevice, state: DeviceState): void {
    const now = this.now();
    device.online = state.online;
    if (state.progress === undefined) delete device.progress;
    else device.progress = state.progress;

    if (state.runningReleaseId === releaseId && state.online) {
      device.stableSince ??= this.time();
      if (now - Date.parse(device.stableSince) >= settings.stableMinutes * MINUTE) {
        this.close(device, 'done');
        return;
      }
    } else delete device.stableSince;

    if (state.updateFailed && state.runningReleaseId !== releaseId) device.errorSince ??= this.time();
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
        if (!this.pinIsKnown(rollout, device, state)) this.close(device, 'skipped', 'pin-changed');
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
    // first saved, then pinned: after an interruption the pins are set again instead of being forgotten
    await this.store.save(rollout);
    await this.pin(rollout, next);
  }

  /** Whether the device's pin is the one from before the rollout, or the rollout's own. */
  private pinIsKnown({ releaseId }: Rollout, device: RolloutDevice, { pin }: DeviceState): boolean {
    return pin === device.previousPin || pin === releaseId || pin === device.leftPin;
  }

  private async statesOf({ fleetId }: Rollout, devices: RolloutDevice[]): Promise<Map<number, DeviceState>> {
    const states = await this.api.devices(
      fleetId,
      devices.map(({ id }) => id),
    );
    return new Map(states.map((state) => [state.id, state]));
  }

  private async pin({ releaseId }: Rollout, devices: RolloutDevice[]): Promise<void> {
    if (!devices.length) return;
    await this.api.pin(
      devices.map(({ id }) => id),
      releaseId,
    );
    for (const device of devices) device.pinned = true;
  }

  /** The release becomes the fleet's; the devices follow the fleet again, unless they had a pin of their own. */
  private async finish(rollout: Rollout): Promise<void> {
    await this.api.setFleetTarget(rollout.fleetId, rollout.releaseId);
    const own = rollout.devices.filter(({ pinned, previousPin }) => pinned && previousPin === null);
    await this.api.unpin(
      own.map(({ id }) => id),
      rollout.releaseId,
    );
    // pins of earlier rollouts, on devices that did not have their turn
    const left = rollout.devices.filter(({ pinned, leftPin }) => !pinned && leftPin !== undefined);
    for (const releaseId of new Set(left.map(({ leftPin }) => leftPin!))) {
      await this.api.unpin(
        left.filter(({ leftPin }) => leftPin === releaseId).map(({ id }) => id),
        releaseId,
      );
    }
    rollout.status = 'finished';
    rollout.finishedAt = this.time();
  }
}
