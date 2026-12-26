import { useGetMany, type RaRecord } from 'react-admin';

const TYPE_FIELD = 'is of-device type';

/** Device records only have the id of their type: gives the slug of a device's type once it is loaded. */
export const useDeviceTypeSlugs = (devices: RaRecord[]): ((device: RaRecord) => string | undefined) => {
  const ids = [...new Set(devices.map((device) => device[TYPE_FIELD]).filter((id) => id != null))];
  const { data } = useGetMany('device type', { ids }, { enabled: ids.length > 0 });
  return (device) => data?.find((type) => type?.id === device[TYPE_FIELD])?.slug;
};
