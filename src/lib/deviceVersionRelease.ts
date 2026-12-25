import { normalizeVersion } from './balenaVersion';
import { relationId } from './deviceBulkUpdate';
import { t } from '../i18n';

// A device's Host OS and Supervisor version: the device reports it as text ("balenaOS 6.10.24+rev2",
// "20.1.2"), its target is a release. The text links to a route that looks the release up when it
// is opened (/release-by-version/os/<device type>/<version>), so no list or page asks in advance.

export type DeviceVersionKind = 'os' | 'supervisor';

export const DEVICE_VERSION: Record<DeviceVersionKind, { reported: string; target: string; label: string }> = {
  os: { reported: 'os version', target: 'should be operated by-release', label: t('Host OS') },
  supervisor: { reported: 'supervisor version', target: 'should be managed by-release', label: t('Supervisor') },
};

export const isDeviceVersionKind = (value: unknown): value is DeviceVersionKind =>
  value === 'os' || value === 'supervisor';

/** The route that opens the release of a reported version, or undefined without type or version. */
export const deviceVersionReleasePath = (
  kind: DeviceVersionKind,
  deviceType: unknown,
  version: unknown,
): string | undefined => {
  const deviceTypeId = relationId(deviceType);
  const normalized = normalizeVersion(version);
  return deviceTypeId && normalized
    ? `/release-by-version/${kind}/${deviceTypeId}/${encodeURIComponent(normalized)}`
    : undefined;
};

/** The path of a device's reported Host OS or Supervisor version. */
export const deviceVersionPath = (
  device: Record<string, unknown>,
  kind: DeviceVersionKind,
  version: unknown = device[DEVICE_VERSION[kind].reported],
): string | undefined => deviceVersionReleasePath(kind, device['is of-device type'], version);
