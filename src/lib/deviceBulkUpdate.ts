import { t } from '../i18n';
import { compareVersions, isVersion, normalizeVersion } from './balenaVersion';

// Bulk device actions (device list toolbar): which selected devices a target applies to.

type DeviceRecord = Record<string, unknown>;

export const relationId = (value: unknown): number | undefined => {
  const candidate = value && typeof value === 'object' && '__id' in value ? (value as { __id: unknown }).__id : value;
  const id = Number(candidate);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

/** The value all devices share (e.g. their fleet), or undefined if they differ or none is set. */
export const commonRelation = (devices: DeviceRecord[], field: string): number | undefined => {
  const ids = new Set(devices.map((device) => relationId(device[field])));
  if (ids.size !== 1) return undefined;
  const [id] = ids;
  return id;
};

export interface BulkPlan {
  apply: Array<string | number>;
  skip: Array<{ id: string | number; name: string; reason: string }>;
}

const deviceName = (device: DeviceRecord): string => String(device['device name'] ?? device.uuid ?? device.id);

/**
 * OS / Supervisor targets only move devices forward: devices already on the target version or a
 * newer one are skipped (balenaOS and the Supervisor do not support downgrades).
 */
export const planVersionTarget = (devices: DeviceRecord[], reportedField: string, target: string): BulkPlan =>
  devices.reduce<BulkPlan>(
    (plan, device) => {
      const current = normalizeVersion(device[reportedField]);
      if (isVersion(current) && compareVersions(current, target) >= 0) {
        plan.skip.push({
          id: device.id as string | number,
          name: deviceName(device),
          reason:
            compareVersions(current, target) === 0
              ? t('already runs %{current}', { current })
              : t('runs newer %{current}', { current }),
        });
      } else {
        plan.apply.push(device.id as string | number);
      }
      return plan;
    },
    { apply: [], skip: [] },
  );

export const allDevices = (devices: DeviceRecord[]): BulkPlan => ({
  apply: devices.map((device) => device.id as string | number),
  skip: [],
});
