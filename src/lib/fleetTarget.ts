// Changing which release a fleet runs: the newest one, always, or a fixed one.

import { fleetPinField } from './targetRelease';

export const TRACK_LATEST_FIELD = 'should track latest release';

/** The release that a fleet tracking the latest one runs, from its releases, newest first. */
export const latestRunnableRelease = <T extends Record<string, unknown>>(releases: T[]): T | undefined =>
  releases.find(
    (release) =>
      release.status === 'success' &&
      release['is final'] !== false &&
      release['is passing tests'] !== false &&
      !release['is invalidated'],
  );

/**
 * The fleet's fields for tracking the latest release. Like balena's SDK it also sets the release: the API
 * would otherwise move the fleet off its pinned one only with the next new release.
 */
export const trackLatestData = (releases: Array<Record<string, unknown>>): Record<string, unknown> => ({
  [TRACK_LATEST_FIELD]: true,
  [fleetPinField]: latestRunnableRelease(releases)?.id ?? null,
});

export const pinFleetData = (releaseId: unknown): Record<string, unknown> => ({
  [TRACK_LATEST_FIELD]: false,
  [fleetPinField]: releaseId,
});
