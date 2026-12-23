import { useGetList } from 'react-admin';

/** The device with a uuid, as a list of at most one: device pages are addressed by uuid. */
export const useDeviceByUuid = (uuid: string | undefined) =>
  useGetList(
    'device',
    { filter: { uuid }, pagination: { page: 1, perPage: 1 }, sort: { field: 'id', order: 'ASC' } },
    { enabled: !!uuid },
  );
