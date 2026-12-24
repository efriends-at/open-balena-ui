import { pickVariable, type ConfigVariable } from './configVariables';

// The supervisor setting that switches a device's log upload on and off (device config variable,
// also inherited from the fleet). Both prefixes are read; new variables use BALENA_.
export const LOG_CONTROL_NAMES = ['BALENA_SUPERVISOR_LOG_CONTROL', 'RESIN_SUPERVISOR_LOG_CONTROL'] as const;
export const LOG_CONTROL_VARIABLE = LOG_CONTROL_NAMES[0];

const disables = (value: unknown) => typeof value === 'string' && /^(false|0|off|no)$/i.test(value.trim());

export interface LogControlState {
  enabled: boolean;
  /** where the effective value comes from */
  source: 'device' | 'fleet' | 'default';
  /** the device's own variable, if it has one */
  deviceVariable?: ConfigVariable;
  /** true when the fleet switches logs off (enabling then needs a device variable "true") */
  fleetDisables: boolean;
}

/** Effective log upload setting: the device variable wins over the fleet's; default on. */
export const logControlState = (
  deviceVariables?: ConfigVariable[],
  fleetVariables?: ConfigVariable[],
): LogControlState => {
  const deviceVariable = pickVariable(LOG_CONTROL_NAMES, deviceVariables);
  const fleetVariable = pickVariable(LOG_CONTROL_NAMES, fleetVariables);
  const fleetDisables = disables(fleetVariable?.value);
  if (deviceVariable)
    return { enabled: !disables(deviceVariable.value), source: 'device', deviceVariable, fleetDisables };
  if (fleetVariable) return { enabled: !fleetDisables, source: 'fleet', fleetDisables };
  return { enabled: true, source: 'default', fleetDisables };
};

export type LogControlChange =
  | { action: 'create'; name: string; value: 'true' | 'false' }
  | { action: 'update'; value: 'true' | 'false' }
  | { action: 'delete' }
  | { action: 'none' };

/** What to change on the device to switch its log upload on or off (as few variables as possible). */
export const logControlChange = (state: LogControlState, enable: boolean): LogControlChange => {
  if (state.enabled === enable) return { action: 'none' };
  if (enable) {
    if (state.deviceVariable && !state.fleetDisables) return { action: 'delete' };
    if (state.deviceVariable) return { action: 'update', value: 'true' };
    return { action: 'create', name: LOG_CONTROL_VARIABLE, value: 'true' };
  }
  if (state.deviceVariable) return { action: 'update', value: 'false' };
  return { action: 'create', name: LOG_CONTROL_VARIABLE, value: 'false' };
};
