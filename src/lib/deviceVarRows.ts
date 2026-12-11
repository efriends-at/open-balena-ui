// Rows of a device's variables / tags view: the device's own records plus the fleet records it
// inherits (like balenaCloud's device variables page). A device record overrides the fleet record
// with the same name (tags: same tag key; service variables: same name and service), so inherited
// rows are only fleet records without a device value, and device rows carry the fleet value they
// replace.

import { refId } from './varOverrides';

export interface DeviceVarRow {
  /** unique row id for the list (device and fleet records have independent ids) */
  id: string;
  name: string;
  value: string;
  /** 'device' = own value (editable), 'fleet' = inherited from the fleet (can be overridden) */
  source: 'device' | 'fleet';
  /** id of the underlying device or fleet variable record */
  recordId: number;
  /** device rows only: the fleet value this device value overrides (undefined = no fleet value) */
  overridesFleetValue?: string;
  /** service variables only: service name and the device's service install of that service */
  serviceName?: string;
  serviceInstallId?: number;
}

type VarRecord = Record<string, any>;

interface Item {
  key: string;
  id: number;
  name: string;
  value: string;
  serviceName?: string;
  serviceInstallId?: number;
}

const mergeItems = (deviceItems: Item[], fleetItems: Item[]): DeviceVarRow[] => {
  const fleetByKey = new Map(fleetItems.map((item) => [item.key, item]));
  const own = new Set(deviceItems.map((item) => item.key));
  const extra = (item: Item) => ({
    ...(item.serviceName !== undefined ? { serviceName: item.serviceName } : {}),
    ...(item.serviceInstallId !== undefined ? { serviceInstallId: item.serviceInstallId } : {}),
  });
  const rows: DeviceVarRow[] = [
    ...deviceItems.map((item) => {
      const fleet = fleetByKey.get(item.key);
      return {
        id: `device:${item.id}`,
        name: item.name,
        value: item.value,
        source: 'device' as const,
        recordId: item.id,
        ...(fleet ? { overridesFleetValue: fleet.value } : {}),
        ...extra(item),
      };
    }),
    ...fleetItems
      .filter((item) => !own.has(item.key))
      .map((item) => ({
        id: `fleet:${item.id}`,
        name: item.name,
        value: item.value,
        source: 'fleet' as const,
        recordId: item.id,
        ...extra(item),
      })),
  ];
  return rows.sort((a, b) => (a.serviceName ?? '').localeCompare(b.serviceName ?? '') || a.name.localeCompare(b.name));
};

/** Env / config variables (nameField 'name') and tags (nameField 'tag key'). */
export const mergeDeviceAndFleetVars = (
  deviceVars: VarRecord[],
  fleetVars: VarRecord[],
  nameField = 'name',
): DeviceVarRow[] => {
  const toItem = (v: VarRecord): Item => ({
    key: String(v[nameField]),
    id: Number(v.id),
    name: String(v[nameField] ?? ''),
    value: v.value ?? '',
  });
  return mergeItems(deviceVars.map(toItem), fleetVars.map(toItem));
};

/**
 * Service variables of one device: its device service environment variables plus the fleet's
 * service environment variables of the services installed on the device. Matched by service and
 * name. `serviceInstalls` are the device's service installs, `services` their services.
 */
export const mergeDeviceAndServiceVars = (
  deviceServiceVars: VarRecord[],
  serviceVars: VarRecord[],
  serviceInstalls: VarRecord[],
  services: VarRecord[],
): DeviceVarRow[] => {
  const serviceName = new Map(services.map((s) => [Number(s.id), String(s['service name'] ?? '')]));
  const serviceOfInstall = new Map<number, number>();
  const installOfService = new Map<number, number>();
  for (const si of serviceInstalls) {
    const serviceId = refId(si['installs-service']);
    if (serviceId == null) continue;
    serviceOfInstall.set(Number(si.id), serviceId);
    installOfService.set(serviceId, Number(si.id));
  }
  const item = (v: VarRecord, serviceId: number | undefined, installId: number | undefined): Item => ({
    key: `${serviceId ?? '?'}:${v.name}`,
    id: Number(v.id),
    name: String(v.name ?? ''),
    value: v.value ?? '',
    serviceName: serviceId != null ? (serviceName.get(serviceId) ?? `#${serviceId}`) : '',
    ...(installId != null ? { serviceInstallId: installId } : {}),
  });
  const deviceItems = deviceServiceVars.map((v) => {
    const installId = refId(v['service install']);
    return item(v, installId != null ? serviceOfInstall.get(installId) : undefined, installId);
  });
  const fleetItems = serviceVars
    .map((v) => ({ v, serviceId: refId(v.service) }))
    .filter(({ serviceId }) => serviceId != null && installOfService.has(serviceId))
    .map(({ v, serviceId }) => item(v, serviceId, installOfService.get(serviceId as number)));
  return mergeItems(deviceItems, fleetItems);
};
