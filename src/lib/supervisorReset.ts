// "Reset supervisor": wipe the supervisor database, the containers and/or the images on the host OS
// and let the supervisor rebuild the device from its target. App volumes are never touched.

import {
  applyStepEvent,
  hostStepsScript,
  initialStepsState,
  parseHostStepLine,
  type HostStepEvent,
  type HostStepsState,
} from './hostSteps';
import { t } from '../i18n';

export type { StepStatus } from './hostSteps';

export interface SupervisorResetOptions {
  database: boolean;
  containers: boolean;
  images: boolean;
  // install the supervisor of the device's target again (a downgrade sets the target first)
  supervisor?: boolean;
}

// 'set-target' is the API step before a downgrade; it runs in the browser, not on the device
export type SupervisorResetStep =
  | 'set-target'
  | 'stop-supervisor'
  | 'stop-relay'
  | 'remove-containers'
  | 'stop-engine'
  | 'remove-images'
  | 'remove-database'
  | 'start-engine'
  | 'install-supervisor'
  | 'start-supervisor';

export const STEP_LABEL: Record<SupervisorResetStep, string> = {
  'set-target': t('Set the supervisor target'),
  'stop-supervisor': t('Stop the supervisor'),
  'stop-relay': t('Stop the supervisor API relay'),
  'remove-containers': t('Remove the containers'),
  'stop-engine': t('Stop the engine'),
  'remove-images': t('Remove the images and containers'),
  'remove-database': t('Remove the supervisor database'),
  'start-engine': t('Start the engine'),
  'install-supervisor': t('Install the supervisor again'),
  'start-supervisor': t('Start the supervisor'),
};

// images take the containers with them: their files live in the same storage
export const normalizeResetOptions = (options: SupervisorResetOptions): SupervisorResetOptions => ({
  database: options.database,
  containers: options.containers || options.images,
  images: options.images,
  supervisor: !!options.supervisor || options.images,
});

export const isResetRequest = (value: unknown): value is SupervisorResetOptions => {
  const options = value as Partial<SupervisorResetOptions> | undefined;
  return (
    !!options &&
    typeof options.database === 'boolean' &&
    typeof options.containers === 'boolean' &&
    typeof options.images === 'boolean' &&
    (options.supervisor === undefined || typeof options.supervisor === 'boolean') &&
    (options.database || options.containers || options.images || !!options.supervisor)
  );
};

// The steps in order; `always` ones also run after a failure, so the device is never left with its
// engine or supervisor stopped.
type DeviceStep = Exclude<SupervisorResetStep, 'set-target'>;

export const resetSteps = (raw: SupervisorResetOptions): { step: DeviceStep; always: boolean }[] => {
  const options = normalizeResetOptions(raw);
  // only removing the images needs the engine down; the database only needs the supervisor stopped
  const engineDown = options.images;
  return [
    { step: 'stop-supervisor' as const, always: false },
    ...(options.supervisor ? [{ step: 'stop-relay' as const, always: false }] : []),
    ...(options.containers && !options.images ? [{ step: 'remove-containers' as const, always: false }] : []),
    ...(engineDown ? [{ step: 'stop-engine' as const, always: false }] : []),
    ...(options.images ? [{ step: 'remove-images' as const, always: false }] : []),
    ...(options.database ? [{ step: 'remove-database' as const, always: false }] : []),
    ...(engineDown ? [{ step: 'start-engine' as const, always: true }] : []),
    ...(options.supervisor ? [{ step: 'install-supervisor' as const, always: false }] : []),
    { step: 'start-supervisor' as const, always: true },
  ];
};

const COMMAND: Record<DeviceStep, string> = {
  'stop-supervisor': 'systemctl stop balena-supervisor',
  // newer balenaOS relays the supervisor API through helios-api / service-relay; it would talk to the old one
  'stop-relay':
    'c=$(balena ps -q --filter=name=helios-api_); c=${c:-$(balena ps -q --filter=name=service-relay_)}; [ -z "$c" ] || balena stop $c',
  'remove-containers': 'ids=$(balena ps -aq) && { [ -z "$ids" ] || balena rm -f $ids; }',
  // the socket would start the engine again on the next request, e.g. in the middle of removing its files
  'stop-engine': 'systemctl stop balena-engine.socket 2>/dev/null; systemctl stop balena',
  'remove-images':
    'rm -rf /var/lib/docker/aufs /var/lib/docker/overlay2 /var/lib/docker/containers /var/lib/docker/image /var/lib/docker/tmp',
  'remove-database':
    'rm -f /mnt/data/resin-data/balena-supervisor/database.sqlite /mnt/data/resin-data/resin-supervisor/database.sqlite',
  'start-engine': 'systemctl start balena && { systemctl start balena-engine.socket 2>/dev/null || true; }',
  'install-supervisor': 'update-balena-supervisor',
  'start-supervisor': 'systemctl start balena-supervisor',
};

export const supervisorResetScript = (options: SupervisorResetOptions): string =>
  hostStepsScript(resetSteps(options).map((entry) => ({ ...entry, command: COMMAND[entry.step] })));

export type SupervisorResetEvent = HostStepEvent<SupervisorResetStep>;

const isStep = (value: string): value is SupervisorResetStep => value in STEP_LABEL;

export const parseResetLine = (line: string): SupervisorResetEvent | undefined => parseHostStepLine(line, isStep);

export type ResetState = HostStepsState<SupervisorResetStep>;

export const initialResetState = (options: SupervisorResetOptions): ResetState =>
  initialStepsState(resetSteps(options).map(({ step }) => step));

export const applyResetEvent = (state: ResetState, event: SupervisorResetEvent): ResetState =>
  applyStepEvent(state, event, STEP_LABEL);
