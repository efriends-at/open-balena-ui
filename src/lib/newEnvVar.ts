// A new environment variable of a device or fleet, for all services or for one: the choice in the
// form decides which resource the record belongs to.

import { refId } from './varOverrides';

/** Value of the form's service choice for a variable of all services. */
export const ALL_SERVICES_CHOICE = 'all';

type Data = Record<string, unknown>;

/** `resource` and `transform` of the create popup. */
export const newEnvVar = ({
  ownerField,
  serviceField,
  resourceOf,
}: {
  /** the device or fleet; a variable of one service does not name it */
  ownerField: string;
  serviceField: string;
  resourceOf: (kind: 'env' | 'service') => string;
}) => {
  const serviceOf = (data: Data): number | undefined =>
    data[serviceField] === ALL_SERVICES_CHOICE ? undefined : refId(data[serviceField]);
  return {
    resource: (data: Data): string => resourceOf(serviceOf(data) == null ? 'env' : 'service'),
    /** the record with only the fields of its resource */
    transform: (data: Data): Data => {
      const { [ownerField]: owner, [serviceField]: _choice, ...rest } = data;
      const service = serviceOf(data);
      return service == null ? { ...rest, [ownerField]: owner } : { ...rest, [serviceField]: service };
    },
  };
};
