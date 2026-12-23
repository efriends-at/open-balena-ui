// The containers on a device's engine, read and controlled through the host OS (SSH): the app's and
// the supervisor's (for their uptime and the supervisor's controls), and debug containers that an
// admin starts from any image, e.g. with tools for debugging, next to the app.

import { hostStepsScript, parseHostStepLine, type HostStepEvent } from './hostSteps';
import { isContainerName } from './remoteTarget';
import { t } from '../i18n';

// balenaOS calls its engine balena-engine (older: balena); plain docker elsewhere
export const ENGINE_SETUP =
  'if [ -x /usr/bin/balena-engine ]; then engine=/usr/bin/balena-engine; else engine=/usr/bin/docker; fi; ';

const LABEL = 'io.efriends.debug';
const NAME_LABEL = `${LABEL}.name`;
const OPTIONS_LABEL = `${LABEL}.options`;
const EXPIRES_LABEL = `${LABEL}.expires`;

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

// ---------------------------------------------------------------------------------------------
// Debug containers: what they may access

export type DataPartitionAccess = 'none' | 'read-only' | 'read-write';

export interface DebugContainerOptions {
  /** repository[:tag][@digest], e.g. nicolaka/netshoot:v0.13 */
  image: string;
  name: string;
  /** the host's D-Bus (NetworkManager, systemd, ...) */
  dbus: boolean;
  /** the engine's socket as /var/run/docker.sock: see and control the other containers */
  dockerSocket: boolean;
  /** the data partition (/mnt/data: app volumes, supervisor database) as /mnt/data-host */
  dataPartition: DataPartitionAccess;
  hostNetwork: boolean;
  /** an app service whose network and processes the container shares (instead of the host network) */
  joinService?: string;
  /** all devices (/dev): serial ports, USB, I2C */
  privileged: boolean;
  /** run a command that keeps it running (many images just exit), instead of the image's own */
  keepRunning: boolean;
  /** removed after this many hours; 0 = until removed. It never starts again after a reboot. */
  lifetimeHours: number;
}

export const DEFAULT_DEBUG_OPTIONS: DebugContainerOptions = {
  image: '',
  name: 'debug',
  dbus: false,
  dockerSocket: false,
  dataPartition: 'none',
  hostNetwork: true,
  privileged: false,
  keepRunning: true,
  lifetimeHours: 4,
};

export const MAX_LIFETIME_HOURS = 72;

/** Images offered in the start dialog, after the ones the browser remembers. */
export const SUGGESTED_IMAGES = ['nicolaka/netshoot:latest', 'alpine:3.20', 'busybox:latest'];
export const MAX_RECENT_IMAGES = 10;

/** The browser's recent images with this one first: no duplicates, at most MAX_RECENT_IMAGES. */
export const rememberImage = (recent: unknown, image: string): string[] =>
  [image, ...(Array.isArray(recent) ? recent : [])]
    .filter((entry, index, all): entry is string => isImageReference(entry) && all.indexOf(entry) === index)
    .slice(0, MAX_RECENT_IMAGES);

/** The dialog's image choices: recent ones first, then the suggestions not among them. */
export const imageChoices = (recent: unknown): { image: string; group: 'Recent' | 'Suggestions' }[] => {
  const remembered = rememberImage(recent, ''); // '' is no image: only the stored ones, checked
  return [
    ...remembered.map((image) => ({ image, group: 'Recent' as const })),
    ...SUGGESTED_IMAGES.filter((image) => !remembered.includes(image)).map((image) => ({
      image,
      group: 'Suggestions' as const,
    })),
  ];
};

const IMAGE =
  /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?(:[0-9]{1,5})?(\/[a-z0-9]([a-z0-9._-]*[a-z0-9])?)*(:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?(@sha256:[a-f0-9]{64})?$/;

export const isImageReference = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 255 && IMAGE.test(value);

/** Container and service names: letters, digits and . _ - */
export const isDebugName = (value: unknown): value is string =>
  isContainerName(value) && (value as string).length <= 48;

/** Why the options cannot be used, or undefined when they can. */
export const debugOptionsProblem = (value: unknown): string | undefined => {
  const options = value as Partial<DebugContainerOptions> | undefined;
  if (!options || typeof options !== 'object') return t('Options are missing.');
  if (!isImageReference(options.image)) return t('Enter an image such as alpine:3.20.');
  if (!isDebugName(options.name)) return t('Use letters, digits and . _ - for the name.');
  const flags = ['dbus', 'dockerSocket', 'hostNetwork', 'privileged', 'keepRunning'] as const;
  if (flags.some((flag) => typeof options[flag] !== 'boolean')) return t('Invalid options.');
  if (!['none', 'read-only', 'read-write'].includes(options.dataPartition as string))
    return t('Invalid data partition access.');
  if (options.joinService !== undefined && !isContainerName(options.joinService)) return t('Invalid service.');
  if (options.joinService !== undefined && options.hostNetwork)
    return t('A container shares either the host network or a service.');
  const hours = options.lifetimeHours;
  if (typeof hours !== 'number' || !Number.isInteger(hours) || hours < 0 || hours > MAX_LIFETIME_HOURS)
    return t('The lifetime is 0 to %{hours} hours.', { hours: MAX_LIFETIME_HOURS });
  return undefined;
};

/** The options of a request body, if they can be used. */
export const parseDebugOptions = (value: unknown): DebugContainerOptions | undefined =>
  debugOptionsProblem(value) === undefined ? (value as DebugContainerOptions) : undefined;

/** Short notes on what a debug container may access, e.g. for its row. */
export const debugAccessSummary = (options: DebugContainerOptions): string[] => [
  ...(options.dbus ? ['D-Bus'] : []),
  ...(options.dockerSocket ? [t('engine socket')] : []),
  ...(options.dataPartition !== 'none'
    ? [options.dataPartition === 'read-only' ? t('data partition (read only)') : t('data partition')]
    : []),
  ...(options.hostNetwork ? [t('host network')] : []),
  ...(options.joinService ? [t('shares %{service}', { service: options.joinService })] : []),
  ...(options.privileged ? [t('privileged')] : []),
];

const engineName = (name: string): string => `obui-debug-${name}`;
const expiryUnit = (name: string): string => `obui-debug-${name}-expire`;

// ---------------------------------------------------------------------------------------------
// Starting a debug container: steps on the host OS

export type DebugStartStep = 'check' | 'pull' | 'start' | 'schedule-removal';

export const DEBUG_START_LABEL: Record<DebugStartStep, string> = {
  'check': t('Check the device'),
  'pull': t('Download the image'),
  'start': t('Start the container'),
  'schedule-removal': t('Schedule its removal'),
};

const isDebugStartStep = (value: string): value is DebugStartStep => value in DEBUG_START_LABEL;

/** The engine's `run` arguments; $engine, $socket and $service are set by the step's script. */
export const debugRunArguments = (options: DebugContainerOptions, nowSeconds: number): string[] => {
  const expires = options.lifetimeHours ? nowSeconds + options.lifetimeHours * 3600 : 0;
  const { image, name, ...access } = options;
  return [
    'run -d',
    `--name ${quote(engineName(name))}`,
    `--label ${LABEL}=1`,
    `--label ${quote(`${NAME_LABEL}=${name}`)}`,
    `--label ${quote(`${OPTIONS_LABEL}=${JSON.stringify(access)}`)}`,
    `--label ${EXPIRES_LABEL}=${expires}`,
    '--restart no',
    ...(options.dbus
      ? ['-v /run/dbus:/host/run/dbus', '-e DBUS_SYSTEM_BUS_ADDRESS=unix:path=/host/run/dbus/system_bus_socket']
      : []),
    ...(options.dockerSocket ? ['-v "$socket":/var/run/docker.sock'] : []),
    ...(options.dataPartition !== 'none'
      ? [`-v /mnt/data:/mnt/data-host${options.dataPartition === 'read-only' ? ':ro' : ''}`]
      : []),
    ...(options.hostNetwork ? ['--network host'] : []),
    ...(options.joinService ? ['--network "container:$service"', '--pid "container:$service"'] : []),
    ...(options.privileged ? ['--privileged', '-v /dev:/dev'] : []),
    ...(options.keepRunning ? ['--entrypoint /bin/sh'] : []),
    quote(image),
    ...(options.keepRunning ? [quote('-c'), quote('trap exit TERM; while :; do sleep 3600 & wait; done')] : []),
  ];
};

const serviceContainer = (service: string) =>
  `service=$("$engine" ps -q --filter ${quote(`label=io.balena.service-name=${service}`)} | head -n 1); `;

export const debugStartScript = (options: DebugContainerOptions, nowSeconds: number): string => {
  const name = engineName(options.name);
  const resolve =
    ENGINE_SETUP +
    'socket=/var/run/balena-engine.sock; [ -S "$socket" ] || socket=/var/run/balena.sock; ' +
    (options.joinService ? serviceContainer(options.joinService) : '');
  return hostStepsScript<DebugStartStep>([
    {
      step: 'check',
      command:
        resolve +
        `if "$engine" inspect ${quote(name)} >/dev/null 2>&1; then echo "A container named ${options.name} exists already."; exit 1; fi; ` +
        (options.joinService
          ? `[ -n "$service" ] || { echo "The service ${options.joinService} is not running."; exit 1; }; `
          : '') +
        'df -h /mnt/data | tail -n 1',
    },
    { step: 'pull', command: `${resolve}"$engine" pull ${quote(options.image)}` },
    { step: 'start', command: `${resolve}"$engine" ${debugRunArguments(options, nowSeconds).join(' ')}` },
    ...(options.lifetimeHours
      ? [
          {
            step: 'schedule-removal' as const,
            command:
              ENGINE_SETUP +
              `systemd-run --unit=${quote(expiryUnit(options.name))} --on-active=${options.lifetimeHours}h ` +
              `"$engine" rm -f ${quote(name)}`,
          },
        ]
      : []),
  ]);
};

export type DebugStartEvent = HostStepEvent<DebugStartStep>;

export const parseDebugStartLine = (line: string): DebugStartEvent | undefined =>
  parseHostStepLine(line, isDebugStartStep);

export const debugStartSteps = (options: DebugContainerOptions): DebugStartStep[] => [
  'check',
  'pull',
  'start',
  ...(options.lifetimeHours ? (['schedule-removal'] as const) : []),
];

// ---------------------------------------------------------------------------------------------
// The containers on the engine

export type DeviceContainerKind = 'service' | 'supervisor' | 'debug' | 'other';

export interface DeviceContainer {
  /** the engine's name */
  container: string;
  kind: DeviceContainerKind;
  /** the app or supervisor service, or the debug container's name */
  name: string;
  state: string;
  /** set for an exited container */
  exitCode?: number;
  startedAt?: string;
  image: string;
  /** debug containers: what they may access, and when they are removed (ms since 1970) */
  options?: Omit<DebugContainerOptions, 'image' | 'name'>;
  expiresAt?: number;
}

const FIELDS = [
  '{{.Name}}',
  '{{.State.Status}}',
  '{{.State.ExitCode}}',
  '{{.State.StartedAt}}',
  '{{.Config.Image}}',
  `{{index .Config.Labels "io.balena.service-name"}}`,
  `{{index .Config.Labels "${NAME_LABEL}"}}`,
  `{{index .Config.Labels "${EXPIRES_LABEL}"}}`,
  // last: it is JSON and could hold the separator
  `{{index .Config.Labels "${OPTIONS_LABEL}"}}`,
];

export const containerListScript = (): string =>
  ENGINE_SETUP + `ids=$("$engine" ps -aq); [ -z "$ids" ] || "$engine" inspect --format '${FIELDS.join('|')}' $ids`;

const label = (value: string | undefined): string | undefined => (value && value !== '<no value>' ? value : undefined);

const SUPERVISOR_CONTAINERS = new Set(['balena_supervisor', 'resin_supervisor']);

export const parseContainerList = (output: string): DeviceContainer[] =>
  output
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.split('|').length >= FIELDS.length)
    .map((line) => {
      const parts = line.split('|');
      const [name, state, exitCode, startedAt, image, service, debugName, expires] = parts;
      const options = label(parts.slice(FIELDS.length - 1).join('|'));
      const container = name.replace(/^\//, '');
      const kind: DeviceContainerKind = SUPERVISOR_CONTAINERS.has(container)
        ? 'supervisor'
        : label(debugName)
          ? 'debug'
          : label(service)
            ? 'service'
            : 'other';
      const expiresAt = Number(label(expires)) * 1000;
      const parsedOptions = (() => {
        try {
          return options ? (JSON.parse(options) as DeviceContainer['options']) : undefined;
        } catch {
          return undefined;
        }
      })();
      return {
        container,
        kind,
        name: label(debugName) ?? label(service) ?? container,
        state,
        ...(state === 'exited' && /^\d+$/.test(exitCode) ? { exitCode: Number(exitCode) } : {}),
        startedAt: state === 'running' && startedAt && !startedAt.startsWith('0001') ? startedAt : undefined,
        image,
        ...(kind === 'debug' ? { options: parsedOptions, expiresAt: expiresAt || undefined } : {}),
      };
    });

// ---------------------------------------------------------------------------------------------
// Controls: debug containers through the engine, the supervisor through its systemd service

export type ContainerAction = 'start' | 'stop' | 'restart' | 'remove';

export type ControlTarget = { kind: 'debug'; name: string } | { kind: 'supervisor' };

export const isContainerAction = (value: unknown): value is ContainerAction =>
  value === 'start' || value === 'stop' || value === 'restart' || value === 'remove';

export const parseControlTarget = (value: unknown): ControlTarget | undefined => {
  const target = value as Partial<{ kind: string; name: string }> | undefined;
  if (target?.kind === 'supervisor') return { kind: 'supervisor' };
  if (target?.kind === 'debug' && isDebugName(target.name)) return { kind: 'debug', name: target.name };
  return undefined;
};

/** Selects the debug container by its labels: no other container can be reached this way. */
export const debugContainerSelection = (name: string): string =>
  ENGINE_SETUP +
  `cid=$("$engine" ps -aq --filter label=${LABEL}=1 --filter ${quote(`label=${NAME_LABEL}=${name}`)} | head -n 1); ` +
  `[ -n "$cid" ] || { echo "The container ${name} does not exist." >&2; exit 1; }; `;

export const containerActionScript = (target: ControlTarget, action: ContainerAction): string => {
  if (target.kind === 'supervisor') {
    if (action === 'remove') throw new Error(t('The supervisor cannot be removed.'));
    return `systemctl ${action} balena-supervisor`;
  }
  const selection = debugContainerSelection(target.name);
  return action === 'remove'
    ? selection + `systemctl stop ${quote(`${expiryUnit(target.name)}.timer`)} 2>/dev/null; "$engine" rm -f "$cid"`
    : selection + `"$engine" ${action} "$cid"`;
};

// ---------------------------------------------------------------------------------------------
// Logs of a debug container (the supervisor does not send them to the API)

export interface ContainerLogLine {
  timestamp: string;
  message: string;
}

export type ContainerLogEvent =
  ({ type: 'log' } & ContainerLogLine) | { type: 'error'; message: string } | { type: 'end' } | { type: 'ping' };

export const containerLogsScript = (name: string, tail = 200): string =>
  debugContainerSelection(name) + `exec "$engine" logs -f -t --tail ${tail} "$cid" 2>&1`;

export const parseContainerLogLine = (line: string): ContainerLogEvent | undefined => {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) ?(.*)$/.exec(line);
  return match ? { type: 'log', timestamp: match[1], message: match[2] } : undefined;
};

// ---------------------------------------------------------------------------------------------

/** A duration as "12 min", "3 h 4 min" or "8 d 1 h". */
export const formatDuration = (milliseconds: number): string => {
  const minutes = Math.max(0, Math.floor(milliseconds / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
};

/** How long a container runs, or "–" when it does not. */
export const formatUptime = (startedAt: string | undefined, now = Date.now()): string => {
  const started = startedAt ? Date.parse(startedAt) : NaN;
  return Number.isFinite(started) ? formatDuration(now - started) : '–';
};
