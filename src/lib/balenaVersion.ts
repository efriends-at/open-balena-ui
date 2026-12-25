import semver from 'semver';

// Versions of balenaOS and the Supervisor, as devices report them and releases have them.

/** "balenaOS 7.4.0" / "v18.2.2" -> "7.4.0" / "18.2.2" */
export const normalizeVersion = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .trim()
        .replace(/^balenaOS\s+/i, '')
        .replace(/^v(?=\d)/i, '')
    : '';

const parse = (value: string): semver.SemVer | undefined => {
  const normalized = normalizeVersion(value);
  return semver.parse(normalized) ?? semver.coerce(normalized) ?? undefined;
};

const revision = (version: semver.SemVer): number => {
  const match = version.build.map((part) => /^rev(\d+)$/.exec(part)?.[1]).find((part) => part != null);
  return match == null ? 0 : Number(match);
};

/** Compares balena versions including the "+revN" build revision. Unparseable versions sort first. */
export const compareVersions = (left: string, right: string): number => {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  return semver.compare(a, b) || revision(a) - revision(b);
};

/** Whether a version can be compared. */
export const isVersion = (value: string): boolean => parse(value) !== undefined;

export const lowestVersion = (values: unknown[]): string | undefined =>
  values.map(normalizeVersion).filter(isVersion).sort(compareVersions)[0];

/** "9.4.3+rev1" -> "9.4.3": the version without its build revision, which differs between device types */
export const baseVersion = (value: string): string => parse(value)?.version ?? normalizeVersion(value);
