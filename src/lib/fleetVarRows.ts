// Rows of a fleet's variables / tags view. Environment variables apply to all services or to one:
// both are in one list, as in the device's view (deviceVarRows).

import { loadFleetValues } from './fleetValues';
import { newEnvVar } from './newEnvVar';
import {
  ALL_SERVICES,
  fleetResource,
  getManyById,
  hasServiceColumn,
  type FleetVarKind,
  type OverridesDataProvider,
} from './varOverrides';
import { t } from '../i18n';

export interface FleetVarScope {
  /** 'env' includes the variables of single services */
  kind: Exclude<FleetVarKind, 'service'>;
  fleetId: number;
}

/** The field names are what the list shows, filters and exports. */
export interface FleetVarRow {
  /** `<resource>:<id>` of the record: unique across the merged resources */
  'id': string;
  'name': string;
  /** environment variables only */
  'service name'?: string;
  'value': string;
  /** what the row's buttons act on (an object: neither shown, filtered nor exported) */
  'ref': { kind: FleetVarKind; resource: string; id: number; serviceId?: number };
}

export const loadFleetVarRows = async (
  dp: OverridesDataProvider,
  { kind, fleetId }: FleetVarScope,
): Promise<FleetVarRow[]> => {
  const values = await loadFleetValues(dp, kind, fleetId);
  const serviceIds = values.flatMap(({ serviceId }) => (serviceId == null ? [] : [serviceId]));
  const services = await getManyById(dp, 'service', serviceIds);
  return values.map(({ id, kind: source, name, value, serviceId }) => {
    const { resource } = fleetResource(source);
    return {
      id: `${resource}:${id}`,
      name,
      ...(hasServiceColumn(kind) && {
        'service name':
          serviceId == null ? ALL_SERVICES : String(services.get(serviceId)?.['service name'] ?? `#${serviceId}`),
      }),
      value,
      ref: { kind: source, resource, id, serviceId },
    };
  });
};

export const newFleetEnvVar = newEnvVar({
  ownerField: 'application',
  serviceField: 'service',
  resourceOf: (kind) => fleetResource(kind).resource,
});

/** Text of the delete confirmation for a fleet's variables or tags. */
export const deleteFleetVarsMessage = (kind: FleetVarKind, what: string): string =>
  `${t('Delete %{what} of this fleet?', { what })} ${kind === 'tag' ? t('Tags set on its devices stay.') : t('Its devices no longer get the value; values set on the devices themselves stay.')}`;
