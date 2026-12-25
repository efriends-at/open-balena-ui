import { baseVersion, compareVersions, lowestVersion } from '../../src/lib/balenaVersion';
import type { RolloutVersion, VersionRolloutKind } from '../../src/types/rollout';
import { BalenaOsSyncManager } from '../balenaOsSync';
import { deviceTypeReleases } from '../routes/deviceUpdates';
import type { DeviceState } from './api';

/** A release of balenaOS or the Supervisor for one device type. */
export interface VersionRelease {
  version: string;
  /** missing for a Supervisor that openBalena does not have yet: it is imported at the start */
  releaseId?: number;
  knownIssues?: string[];
}

/** The releases of one version, by device type. */
export type VersionReleases = Map<number, VersionRelease>;

type ReleaseSource = (kind: VersionRolloutKind, deviceTypeId: number) => Promise<VersionRelease[]>;

export const releaseSource =
  (authorization: string): ReleaseSource =>
  async (kind, deviceTypeId) =>
    (await deviceTypeReleases(authorization, kind, deviceTypeId)).map(({ id, version, knownIssues, target }) => ({
      version,
      ...(target === 'version' ? {} : { releaseId: Number(id) }),
      ...(knownIssues ? { knownIssues } : {}),
    }));

const deviceTypesOf = (devices: DeviceState[]): number[] => [...new Set(devices.map((device) => device.deviceTypeId))];

/** The versions that at least one of the devices can be updated to, the newest first. */
export const versionsFor = async (
  source: ReleaseSource,
  kind: VersionRolloutKind,
  devices: DeviceState[],
): Promise<RolloutVersion[]> => {
  const versions = new Map<string, Set<string>>();
  for (const deviceTypeId of deviceTypesOf(devices)) {
    const ofType = devices.filter((device) => device.deviceTypeId === deviceTypeId);
    // a device that has not reported its version yet does not make the old ones a choice
    const lowest = lowestVersion(ofType.map((device) => device[kind].version));
    for (const { version, knownIssues = [] } of await source(kind, deviceTypeId)) {
      if (lowest && compareVersions(version, lowest) <= 0) continue;
      const issues = versions.get(baseVersion(version)) ?? new Set();
      knownIssues.forEach((issue) => issues.add(issue));
      versions.set(baseVersion(version), issues);
    }
  }
  return [...versions]
    .sort(([left], [right]) => compareVersions(right, left))
    .map(([version, issues]) => ({ version, ...(issues.size ? { knownIssues: [...issues] } : {}) }));
};

/** The release of the version for each type of the devices that has one: its latest revision. */
export const releasesOfVersion = async (
  source: ReleaseSource,
  kind: VersionRolloutKind,
  devices: DeviceState[],
  version: string,
): Promise<VersionReleases> => {
  const releases: VersionReleases = new Map();
  for (const deviceTypeId of deviceTypesOf(devices)) {
    const [latest] = (await source(kind, deviceTypeId))
      .filter((release) => baseVersion(release.version) === version)
      .sort((left, right) => compareVersions(right.version, left.version));
    if (latest) releases.set(deviceTypeId, latest);
  }
  return releases;
};

/** Imports the Supervisor releases that openBalena does not have yet, with the rights of the user. */
export const importMissing = async (authorization: string, releases: VersionReleases): Promise<VersionReleases> => {
  const complete: VersionReleases = new Map();
  for (const [deviceTypeId, release] of releases) {
    const releaseId =
      release.releaseId ??
      (await new BalenaOsSyncManager().importSupervisorRelease(authorization, deviceTypeId, release.version));
    complete.set(deviceTypeId, { ...release, releaseId });
  }
  return complete;
};
