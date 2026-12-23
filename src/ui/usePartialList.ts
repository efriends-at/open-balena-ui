import { useGetList, type RaRecord, type UseGetListOptions } from 'react-admin';

/**
 * useGetList for just some fields of the records (e.g. the names to suggest). react-admin keeps every
 * record of a list as "the record" for the edit forms; records without their other fields would open
 * those forms empty. The meta keeps them apart: a list with `select@` must go through here (a test
 * checks it).
 */
export const usePartialList = <RecordType extends RaRecord = RaRecord>(
  resource: string,
  fields: string[],
  { filter, ...params }: Omit<NonNullable<Parameters<typeof useGetList>[1]>, 'meta'>,
  options?: UseGetListOptions<RecordType>,
) =>
  useGetList<RecordType>(
    resource,
    { ...params, filter: { ...filter, 'select@': fields.join(',') }, meta: { fields } },
    options,
  );
