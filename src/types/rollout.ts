// Staged rollout of a release to the devices of a fleet (server/rollouts); shared by server and browser.

export type RolloutStatus =
  | 'running'
  | 'paused'
  /** the test devices are through, the others wait for the go-ahead */
  | 'approval'
  /** every device had its turn, but some failed: try them again or finish */
  | 'review'
  /** the release becomes the fleet's, the rollout's pins are removed */
  | 'finishing'
  | 'finished'
  | 'cancelled';

export type RolloutDeviceState = 'waiting' | 'updating' | 'done' | 'failed' | 'skipped';

export type RolloutDeviceReason = 'time-limit' | 'update-failed' | 'pin-changed' | 'removed';

export interface RolloutDevice {
  id: number;
  uuid: string;
  name: string;
  state: RolloutDeviceState;
  /** the device's own pin before the rollout */
  previousPin: number | null;
  /** still pinned to this release by an earlier rollout that was cancelled */
  leftPin?: number;
  /** the rollout has pinned the device to its release */
  pinned?: boolean;
  /** as last seen */
  online?: boolean;
  progress?: number;
  startedAt?: string;
  /** since when the device runs the release and is online without a break */
  stableSince?: string;
  /** since when the device reports that its update failed */
  errorSince?: string;
  finishedAt?: string;
  reason?: RolloutDeviceReason;
}

export interface RolloutSettings {
  /** devices updated at the same time */
  parallel: number;
  /** devices updated first, before a go-ahead for the others; 0: none */
  testDevices: number;
  /** pause after this many failed devices */
  maxFailures: number;
  /** a device that is not through after this time counts as failed */
  timeLimitMinutes: number;
  /** a device is through once it has run the release for this long without a break */
  stableMinutes: number;
}

export interface Rollout {
  id: string;
  fleetId: number;
  releaseId: number;
  version: string;
  createdAt: string;
  createdBy: string;
  finishedAt?: string;
  status: RolloutStatus;
  pauseReason?: 'user' | 'failures' | 'follows-latest';
  settings: RolloutSettings;
  approved: boolean;
  /** failed devices that somebody has seen and continued with */
  acceptedFailures: number;
  /** position in the waiting devices, so that offline ones do not hold up the others */
  cursor: number;
  devices: RolloutDevice[];
}

export interface RolloutCounts extends Record<RolloutDeviceState, number> {
  total: number;
  /** those of the waiting devices that were offline when last seen */
  offline: number;
}

export interface RolloutSummary extends Omit<Rollout, 'devices' | 'cursor' | 'acceptedFailures'> {
  counts: RolloutCounts;
  /** why the last check failed */
  error?: string;
}

/** Why a rollout cannot start. */
export type RolloutBlocker = 'active' | 'follows-latest' | 'fleet-target' | 'no-devices';

export interface RolloutPlan {
  total: number;
  /** devices the rollout updates */
  update: number;
  offline: number;
  already: number;
  /** left out: pinned by hand */
  pinned: number;
  blocker?: RolloutBlocker;
}

export interface FleetRollouts {
  enabled: boolean;
  active: RolloutSummary | null;
  history: RolloutSummary[];
}

/** The running rollouts of all fleets that the user may change. */
export interface ActiveRollouts {
  enabled: boolean;
  rollouts: RolloutSummary[];
}

export type RolloutAction = 'pause' | 'continue' | 'cancel' | 'finish' | 'retry' | 'settings';
export type RolloutDeviceFilter = RolloutDeviceState | 'offline';

export const defaultRolloutSettings: RolloutSettings = {
  parallel: 10,
  testDevices: 5,
  maxFailures: 3,
  timeLimitMinutes: 60,
  stableMinutes: 5,
};
