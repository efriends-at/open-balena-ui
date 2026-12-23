import { t } from '../i18n';

// The states the supervisor reports for a service, and the engine for a container, in five groups:
// the device page shows a group's symbol, the state itself in the symbol's tooltip.

export type StateGroup = 'running' | 'working' | 'ready' | 'stopped' | 'failed';

export const STATE_GROUPS: { group: StateGroup; label: string }[] = [
  { group: 'running', label: t('Running') },
  { group: 'working', label: t('Working (download, start, stop…)') },
  { group: 'ready', label: t('Ready') },
  { group: 'stopped', label: t('Stopped') },
  { group: 'failed', label: t('Failed') },
];

const GROUP_OF: Record<string, StateGroup> = {
  'running': 'running',
  'downloading': 'working',
  'installing': 'working',
  'starting': 'working',
  'restarting': 'working',
  'stopping': 'working',
  'handing over': 'working',
  'deleting': 'working',
  'removing': 'working',
  'downloaded': 'ready',
  'installed': 'ready',
  'awaiting handover': 'ready',
  'created': 'ready',
  'stopped': 'stopped',
  'exited': 'stopped',
  'idle': 'stopped',
  'paused': 'stopped',
  'dead': 'failed',
  'error': 'failed',
  'failed': 'failed',
};

/** The group of a state; an exit with an error code is a failure, an unknown state counts as stopped. */
export const stateGroup = (status: unknown, exitCode?: number): StateGroup => {
  const state = String(status ?? '')
    .trim()
    .toLowerCase();
  if (state === 'exited' && exitCode !== undefined && exitCode !== 0) return 'failed';
  return GROUP_OF[state] ?? 'stopped';
};

/** "Running", "Awaiting handover", "Exited (code 137)". */
export const stateLabel = (status: unknown, exitCode?: number): string => {
  const state = String(status ?? '').trim();
  if (!state) return t('Unknown');
  const label = t(state[0].toUpperCase() + state.slice(1).toLowerCase());
  return state.toLowerCase() === 'exited' && exitCode
    ? t('%{state} (code %{code})', { state: label, code: exitCode })
    : label;
};
