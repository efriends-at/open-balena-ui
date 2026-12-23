import React from 'react';
import { SelectInput, useDataProvider } from 'react-admin';
import type { DataProvider, Identifier, SelectInputProps } from 'react-admin';
import { useQuery } from '@tanstack/react-query';
import { getAll } from '../lib/clientSort';
import { getManyById, refId } from '../lib/varOverrides';
import { t } from '../i18n';

// Choice of a service: of those installed on a device (the value is the service install) or of a
// fleet's (the value is the service).

interface ServiceOption {
  id: Identifier;
  name: string;
  disabled?: boolean;
}

interface SelectServiceProps extends SelectInputProps {
  /** a first choice for all services: its value and label */
  allServices?: ServiceOption;
}

/** The services installed on the device, as choices named "<fleet>: <service>". */
const loadDeviceServices = async (dataProvider: DataProvider, device: Identifier): Promise<ServiceOption[]> => {
  const installs = await getAll(dataProvider, 'service install', { device });
  const idsOf = (records: Iterable<any>, field: string) =>
    [...records].map((record) => refId(record[field])).filter((id): id is number => id != null);
  const services = await getManyById(dataProvider, 'service', idsOf(installs, 'installs-service'));
  const fleets = await getManyById(dataProvider, 'application', idsOf(services.values(), 'application'));
  return installs.flatMap((install) => {
    const service = services.get(refId(install['installs-service']) ?? -1);
    if (!service) return [];
    const fleet = fleets.get(refId(service.application) ?? -1);
    return [
      { id: install.id, name: `${fleet?.['app name'] ?? t('Unknown')}: ${service['service name'] ?? t('Unknown')}` },
    ];
  });
};

const loadFleetServices = async (dataProvider: DataProvider, application: Identifier): Promise<ServiceOption[]> =>
  (await getAll(dataProvider, 'service', { application }))
    .map(({ id, 'service name': name }) => ({ id, name: String(name) }))
    .sort((a, b) => a.name.localeCompare(b.name));

const SelectServiceOf: React.FC<
  SelectServiceProps & {
    owner?: Identifier;
    ownerType: 'device' | 'fleet';
    load: (dataProvider: DataProvider, owner: Identifier) => Promise<ServiceOption[]>;
  }
> = ({ owner, ownerType, load, allServices, ...rest }) => {
  const dataProvider = useDataProvider<DataProvider>();
  const { data: availableServices = [], isLoading } = useQuery({
    queryKey: ['service options', ownerType, owner],
    queryFn: () => load(dataProvider, owner!),
    enabled: Boolean(owner),
  });

  const services = allServices ? [allServices, ...availableServices] : availableServices;
  const choices = services.length ? services : [{ id: 0, name: t('(No services installed)'), disabled: true }];

  // until the owner and its services are known: a disabled field in the same place
  return <SelectInput choices={choices} isPending={!owner || isLoading} {...rest} />;
};

export const SelectDeviceService: React.FC<SelectServiceProps & { device?: Identifier }> = ({ device, ...props }) => (
  <SelectServiceOf {...props} owner={device} ownerType='device' load={loadDeviceServices} />
);

export const SelectFleetService: React.FC<SelectServiceProps & { fleet?: Identifier }> = ({ fleet, ...props }) => (
  <SelectServiceOf {...props} owner={fleet} ownerType='fleet' load={loadFleetServices} />
);
