// Version label of a release, as balena cloud shows it: semver plus "+rev<N>" for the N-th
// release of the same version in a fleet (the API counts the revision up by itself).
// Current openBalena APIs deliver it ready made as 'raw version' and the counter as 'revision';
// older ones only the parts ('semver ...', counter 'semver revision').

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

export function releaseVersionLabel(record: Record<string, unknown>): string {
  const raw = text(record['raw version']).trim();
  if (raw) return raw;

  const major = text(record['semver major']) || '0';
  const minor = text(record['semver minor']) || '0';
  const patch = text(record['semver patch']) || '0';
  const prerelease = text(record['semver prerelease']);
  const build = text(record['semver build']);
  const revision = Number(record['revision'] ?? record['semver revision'] ?? 0) || 0;

  let label = [major, minor, patch].join('.');
  if (prerelease) label += '-' + prerelease;
  else if (build) label += '+' + build;
  // the OS uploads carry the revision in the build part already ("rev1")
  if (revision > 0 && build !== `rev${revision}`) label += `+rev${revision}`;
  return label;
}
