import React from 'react';
import { SelectInput, useDataProvider } from 'react-admin';
import type { DataProvider, Identifier, SelectInputProps } from 'react-admin';
import { useQuery } from '@tanstack/react-query';
import { getAll } from '../lib/clientSort';
import { getManyById, refId } from '../lib/varOverrides';

interface SelectDeviceServiceProps extends SelectInputProps {
  device?: Identifier;
  /** a first choice for all services: its value and label */
  allServices?: ServiceOption;
}

interface ServiceOption {
  id: Identifier;
  name: string;
  disabled?: boolean;
}

/** The services installed on the device, as choices named "<fleet>: <service>". */
const loadServiceOptions = async (dataProvider: DataProvider, device: Identifier): Promise<ServiceOption[]> => {
  const installs = await getAll(dataProvider, 'service install', { device });
  const idsOf = (records: Iterable<any>, field: string) =>
    [...records].map((record) => refId(record[field])).filter((id): id is number => id != null);
  const services = await getManyById(dataProvider, 'service', idsOf(installs, 'installs-service'));
  const fleets = await getManyById(dataProvider, 'application', idsOf(services.values(), 'application'));
  return installs.flatMap((install) => {
    const service = services.get(refId(install['installs-service']) ?? -1);
    if (!service) return [];
    const fleet = fleets.get(refId(service.application) ?? -1);
    return [{ id: install.id, name: `${fleet?.['app name'] ?? 'Unknown'}: ${service['service name'] ?? 'Unknown'}` }];
  });
};

export const SelectDeviceService: React.FC<SelectDeviceServiceProps> = ({ device, allServices, ...rest }) => {
  const dataProvider = useDataProvider<DataProvider>();
  const { data: availableServices = [], isLoading } = useQuery({
    queryKey: ['service install', 'deviceServiceOptions', device],
    queryFn: () => loadServiceOptions(dataProvider, device!),
    enabled: Boolean(device),
  });

  const services = allServices ? [allServices, ...availableServices] : availableServices;
  const choices = services.length ? services : [{ id: 0, name: '(No services installed)', disabled: true }];

  // until the device and its services are known: a disabled field in the same place
  return <SelectInput choices={choices} isPending={!device || isLoading} {...rest} />;
};

export default SelectDeviceService;
