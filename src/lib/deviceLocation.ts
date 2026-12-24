// Where devices are. A location is a tag ("location") with the value "<latitude>, <longitude>": the device's tag wins
// over the fleet's, which is usually empty. On the map, devices without a location get an estimated area from their
// public IP address; it is never saved.

import type { DataProvider } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import type { IpLocation, IpLocations } from '../types/ipLocation';
import { getAll, type ClientSortDataProvider } from './clientSort';
import { overrideSources, refId } from './varOverrides';
import { t } from '../i18n';

export const LOCATION_TAG = 'location';

export interface Location {
  latitude: number;
  longitude: number;
}

/** undefined without a valid location, e.g. for an empty tag */
export const parseLocation = (value: unknown): Location | undefined => {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(value ?? ''));
  if (!match) return undefined;
  const [latitude, longitude] = [Number(match[1]), Number(match[2])];
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : undefined;
};

/** Why a text cannot be saved as a location; empty is allowed. */
export const validateLocation = (value: number | string): string | undefined =>
  String(value).trim() === '' || parseLocation(value)
    ? undefined
    : t('Enter latitude and longitude in degrees, e.g. 48.2082, 16.3738');

export interface DeviceLocation {
  /** the tag's text, also when it is not a location */
  value: string;
  location?: Location;
  source: 'device' | 'fleet';
}

/** The tag that applies to a device: its own one, even when empty, else the fleet's. */
export const deviceLocation = (
  deviceValue: string | null | undefined,
  fleetValue: string | null | undefined,
): DeviceLocation | undefined => {
  const value = deviceValue ?? fleetValue;
  if (value == null) return undefined;
  return { value, location: parseLocation(value), source: deviceValue != null ? 'device' : 'fleet' };
};

export const openStreetMapUrl = ({ latitude, longitude }: Location): string =>
  `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`;

type ReadProvider = Pick<ClientSortDataProvider, 'getList'>;

const loadFleetValue = async (dp: ReadProvider, fleetId: number): Promise<string | undefined> => {
  const [tag] = await getAll(dp, 'application tag', { 'application': fleetId, 'tag key': LOCATION_TAG });
  return tag && (tag.value ?? '');
};

const loadDeviceTag = async (dp: ReadProvider, deviceId: number) =>
  (await getAll(dp, 'device tag', { 'device': deviceId, 'tag key': LOCATION_TAG }))[0];

/** null: neither the device nor its fleet has the tag (a query result cannot be undefined) */
export const loadDeviceLocation = async (
  dp: ReadProvider,
  deviceId: number,
  fleetId: number | undefined,
): Promise<DeviceLocation | null> => {
  const [tag, fleetValue] = await Promise.all([
    loadDeviceTag(dp, deviceId),
    fleetId == null ? undefined : loadFleetValue(dp, fleetId),
  ]);
  return deviceLocation(tag && (tag.value ?? ''), fleetValue) ?? null;
};

/** Sets the device's tag; without a value it is removed, then the fleet's applies again. */
export const saveDeviceLocation = async (
  dp: Pick<DataProvider, 'getList' | 'create' | 'update' | 'delete'>,
  deviceId: number,
  value: string | null,
): Promise<void> => {
  const tag = await loadDeviceTag(dp, deviceId);
  const text = value?.trim();
  if (!text) {
    if (tag) await dp.delete('device tag', { id: tag.id, previousData: tag });
  } else if (tag) {
    await dp.update('device tag', { id: tag.id, data: { value: text }, previousData: tag });
  } else {
    await dp.create('device tag', { data: { 'device': deviceId, 'tag key': LOCATION_TAG, 'value': text } });
  }
};

export interface MapDevice {
  id: number;
  name: string;
  /** overall status, see deviceOverallStatuses */
  status: string;
}

export type LocatedDevice = MapDevice & Location;

/** An area with the devices estimated to be in it. */
export interface EstimatedArea extends IpLocation {
  devices: MapDevice[];
}

export interface FleetLocations {
  located: LocatedDevice[];
  estimated: EstimatedArea[];
  /** devices without a (valid) location and without an estimated one */
  missing: number;
}

/** Devices with the same estimated place share one area. */
export const estimatedAreas = (
  devices: Array<{ device: MapDevice; address: string }>,
  locations: IpLocations,
): EstimatedArea[] => {
  const areas = new Map<string, EstimatedArea>();
  for (const { device, address } of devices) {
    const location = locations[address];
    if (!location) continue;
    const key = `${location.latitude},${location.longitude},${location.radiusKm}`;
    const area = areas.get(key) ?? { ...location, devices: [] };
    area.devices.push(device);
    areas.set(key, area);
  }
  return [...areas.values()];
};

/** The first of the device's public addresses. */
const publicAddress = (device: Record<string, unknown>): string | undefined =>
  String(device['public address'] ?? '')
    .split(' ')
    .find(Boolean);

export const loadFleetLocations = async (
  dp: ReadProvider & Pick<OpenBalenaDataProvider, 'getIpLocations'>,
  fleetId: number,
): Promise<FleetLocations> => {
  const [deviceTags] = overrideSources('tag');
  const [fleetValue, tags, devices] = await Promise.all([
    loadFleetValue(dp, fleetId),
    getAll(dp, deviceTags.resource, {
      ...deviceTags.filter(fleetId, LOCATION_TAG),
      'select@': 'id,device,value',
    }),
    getAll(dp, 'device', {
      'belongs to-application': fleetId,
      'select@': 'id,device name,uuid,overall status,public address',
    }),
  ]);
  const valueOf = new Map(tags.map((tag) => [refId(tag.device), String(tag.value ?? '')]));
  const located: LocatedDevice[] = [];
  const unlocated: Array<{ device: MapDevice; address: string }> = [];
  for (const record of devices) {
    const device: MapDevice = {
      id: Number(record.id),
      name: String(record['device name'] || record.uuid || record.id),
      status: String(record['overall status'] ?? ''),
    };
    const tag = deviceLocation(valueOf.get(device.id), fleetValue);
    const address = publicAddress(record);
    if (tag?.location) located.push({ ...device, ...tag.location });
    // an own tag without a location: not to be estimated either
    else if (tag?.source !== 'device' && address) unlocated.push({ device, address });
  }
  const estimated = unlocated.length
    ? estimatedAreas(
        unlocated,
        // the map is useful without them
        await dp
          .getIpLocations({ addresses: [...new Set(unlocated.map(({ address }) => address))] })
          .catch((error: unknown): IpLocations => {
            console.warn('Could not estimate locations from IP addresses', error);
            return {};
          }),
      )
    : [];
  const shown = estimated.reduce((sum, area) => sum + area.devices.length, located.length);
  return { located, estimated, missing: devices.length - shown };
};
