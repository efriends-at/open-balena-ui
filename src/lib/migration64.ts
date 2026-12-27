import { t } from '../i18n';
import type {
  MigrationCheck,
  MigrationFailure,
  MigrationFailureCode,
  MigrationJob,
  MigrationStep,
} from '../types/migration64';
import type { RolloutCounts } from '../types/rollout';
import type { HostStepsState, StepStatus } from './hostSteps';

/** The move from 32-bit to 64-bit balenaOS, as the dialogs show it. */

const TYPE_32 = 'raspberrypi3';
const TYPES_64 = ['raspberrypi3-64', 'raspberrypi0-2w-64'];

export const runs32Bit = (deviceType?: string): boolean => deviceType === TYPE_32;

/** Device types whose hardware the migration knows. */
export const canCheckHardware = (deviceType?: string): boolean =>
  runs32Bit(deviceType) || TYPES_64.includes(deviceType ?? '');

type ShownStep = 'preparing' | 'writing' | 'switching' | 'rebooting' | 'testing' | 'supervisor' | 'cleanup';

export const MIGRATION_STEP_LABEL: Record<MigrationStep, string> = {
  queued: t('Waiting for the preparation'),
  preparing: t('Check and prepare'),
  prepared: t('Prepared'),
  waiting: t('Prepared, waiting for its turn'),
  writing: t('Write and verify the 64-bit system'),
  switching: t('Change device type, Supervisor and OS'),
  rebooting: t('Reboot, waiting for the device'),
  testing: t("Wait for the device's self-test"),
  supervisor: t('Switch the Supervisor to 64-bit'),
  cleanup: t('Save the logs and clean up'),
  done: t('Done'),
  failed: t('Failed'),
};

const PREPARE_STEPS: ShownStep[] = ['preparing'];
const ALL_STEPS: ShownStep[] = ['preparing', 'writing', 'switching', 'rebooting', 'testing', 'supervisor', 'cleanup'];

const FAILURES: Record<MigrationFailureCode, string> = {
  'unsupported': t('This device cannot be migrated.'),
  'newer-os': t('The device runs a newer balenaOS than the migration installs. openBalena does not allow a downgrade.'),
  'refused': t(
    'openBalena refused the change of type, Supervisor and OS. If the device still runs with 32-bit after writing, its app is paused: do not restart it.',
  ),
  'space': t('There is not enough free space on the device.'),
  'certificates': t('The certificates of the device are broken: it cannot download the image.'),
  'offline': t('The device cannot reach the download server.'),
  'script': t('A step on the device failed.'),
  'time-limit': t('The step took too long. The device can be continued from where it is.'),
  'not-back': t(
    'The device has not come back after the reboot. If it stays away, only the SD card helps: see rollback-32bit/README.txt on its boot partition.',
  ),
  'rolled-back': t('The new system did not pass its self-test. The device runs with 32-bit again, as before.'),
};

export const failureText = ({ code, detail }: MigrationFailure): string =>
  detail ? `${FAILURES[code]} (${detail})` : FAILURES[code];

export const isFinished = ({ step }: MigrationJob): boolean =>
  step === 'done' || step === 'failed' || step === 'prepared';

/** The job as the steps of HostStepsProgress. */
export const migrationSteps = (job: MigrationJob): HostStepsState<ShownStep> => {
  const failed = job.step === 'failed';
  const current = failed ? (job.failedAt ?? 'preparing') : job.step;
  // a switch that was found running is finished by a job that only prepares, too
  const switching = current === 'done' || ALL_STEPS.indexOf(current as ShownStep) > 0;
  const steps = job.prepareOnly && !switching ? PREPARE_STEPS : ALL_STEPS;
  // the prepared device waits before "writing"
  const position =
    current === 'done' || current === 'prepared'
      ? steps.length
      : current === 'waiting'
        ? 1
        : Math.max(0, steps.indexOf(current as ShownStep));
  const statusAt = (index: number): StepStatus => {
    if (index < position) return 'done';
    if (index > position || job.step === 'queued' || job.step === 'waiting') return 'pending';
    return failed ? 'failed' : 'running';
  };
  return {
    steps: steps.map((step, index) => ({ step, status: statusAt(index) })),
    output: job.output ? job.output.split('\n') : [],
    finished: isFinished(job),
    ok: !failed,
  };
};

export type MigrationView =
  /** another type is registered than the hardware and its OS have */
  | 'wrong-type'
  | 'blocked'
  | 'ready'
  | 'prepared'
  /** in the middle, e.g. because the server restarted */
  | 'interrupted'
  | 'rolled-back'
  | 'nothing-to-do';

/** What the dialog offers for the device. */
export const migrationView = ({ status, deviceType, expectedDeviceType, blocker }: MigrationCheck): MigrationView => {
  if (status.running || status.phase === 'committed' || status.phase === 'testing') return 'interrupted';
  if (expectedDeviceType && expectedDeviceType !== deviceType) return 'wrong-type';
  if (blocker) return 'blocked';
  if (status.phase === 'booted') {
    return status.leftover || status.supervisorArch !== 'arm64' ? 'interrupted' : 'nothing-to-do';
  }
  return status.phase === 'new' ? 'ready' : status.phase;
};

/**
 * Before the switch the device goes on only up to it: nobody may have confirmed it yet. A switch that already runs is
 * finished all the same.
 */
export const continuesPreparation = ({ status }: MigrationCheck): boolean =>
  status.phase === 'new' || status.phase === 'prepared';

export type MigrationGroup = 'done' | 'updating' | 'failed' | 'waiting' | 'offline';

export const migrationGroup = ({ step, problem }: MigrationJob): MigrationGroup => {
  if (step === 'done' || step === 'failed') return step;
  const waits = step === 'queued' || step === 'waiting' || step === 'prepared';
  if (!waits) return 'updating';
  return problem ? 'offline' : 'waiting';
};

export const migrationCounts = (jobs: MigrationJob[]): RolloutCounts => {
  const counts = { total: jobs.length, waiting: 0, updating: 0, done: 0, failed: 0, skipped: 0, offline: 0 };
  for (const job of jobs) {
    const group = migrationGroup(job);
    counts[group]++;
    // as in a rollout: the offline ones are waiting too
    if (group === 'offline') counts.waiting++;
  }
  return counts;
};
