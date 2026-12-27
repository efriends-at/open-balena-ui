/** The move of a Raspberry Pi 3 or Zero 2 W from 32-bit to 64-bit balenaOS, run by the UI server (server/migration64). */

/** How far the migration has come on the device itself. */
export type DeviceMigrationPhase = 'new' | 'prepared' | 'committed' | 'testing' | 'booted' | 'rolled-back';

/** What the device script reports about the device. */
export interface DeviceMigrationStatus {
  phase: DeviceMigrationPhase;
  /** the hardware, as the board itself names it */
  model: string;
  /** the 64-bit device type of the hardware; empty if it is none that can be migrated */
  deviceType: string;
  /** the balenaOS version that the migration installs */
  targetVersion: string;
  kernel: string;
  osSlug: string;
  osVersion: string;
  /** of the running Supervisor container; empty if it does not run */
  supervisorArch: string;
  /** a step runs on the device right now */
  running: boolean;
  /** files of a migration are still on the device */
  leftover: boolean;
  /** why the device cannot be migrated */
  problem: string;
  freeMb: number;
  download: 'ok' | 'certificates' | 'offline';
  /** "<command> <exit code>" of the last finished step */
  last: string;
  /** the end of the log of the last step */
  output: string;
}

export interface MigrationCheck {
  status: DeviceMigrationStatus;
  /** the device type in openBalena */
  deviceType: string;
  /** the device type that matches the hardware and the running OS; missing for unknown hardware */
  expectedDeviceType?: string;
  /** why it cannot start, or nothing */
  blocker?: MigrationFailure;
}

export type MigrationStep =
  | 'queued'
  | 'preparing'
  | 'prepared'
  | 'waiting'
  | 'writing'
  | 'switching'
  | 'rebooting'
  | 'testing'
  | 'supervisor'
  | 'cleanup'
  | 'done'
  | 'failed';

export type MigrationFailureCode =
  | 'unsupported'
  | 'newer-os'
  | 'refused'
  | 'space'
  | 'certificates'
  | 'offline'
  | 'script'
  | 'time-limit'
  | 'not-back'
  | 'rolled-back';

export interface MigrationFailure {
  code: MigrationFailureCode;
  detail?: string;
}

export interface MigrationJob {
  deviceUuid: string;
  deviceName: string;
  /** only prepare the device; the boot path stays 32-bit */
  prepareOnly: boolean;
  step: MigrationStep;
  /** the step at which it failed */
  failedAt?: MigrationStep;
  failure?: MigrationFailure;
  model?: string;
  startedAt: string;
  stepSince: string;
  finishedAt?: string;
  /** why the last contact did not work; the job tries again */
  problem?: string;
  output: string;
}

export interface Migrations {
  jobs: MigrationJob[];
  /** no further device is switched: by the user, or because one failed */
  paused?: 'user' | 'failure';
}

export type MigrationAction = 'pause' | 'continue' | 'dismiss';
