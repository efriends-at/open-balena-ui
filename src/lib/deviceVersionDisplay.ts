import { compareVersions } from './deviceBulkUpdate';
import { t } from '../i18n';

// How a device's OS / Supervisor version is shown. A device that never reported a version (both
// fields empty, e.g. after a move to this server without a supervisor restart) is "not reported",
// which is not the same as outdated: we cannot tell whether an update to the target is needed.

export const NOT_REPORTED = t('not reported');

export type VersionState = 'current' | 'pending' | 'unreported';

/** `current`, `target`: normalized versions ('' = none). Pending: the target is newer. */
export const versionState = (current: string, target: string): VersionState => {
  if (!current) return 'unreported';
  return target && compareVersions(current, target) < 0 ? 'pending' : 'current';
};

/** Tooltip for a version the device did not report. */
export const notReportedHint = (label: string, target: string): string =>
  `${target ? t('The device has not reported its %{label} version yet, so it is unknown whether the target %{target} is already running.', { label, target }) : t('The device has not reported its %{label} version yet.', { label })} ${t('A supervisor restart or reboot makes the device report it again.')}`;
