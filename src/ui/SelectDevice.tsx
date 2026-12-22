import React from 'react';
import {
  AutocompleteInput,
  FieldTitle,
  LoadingInput,
  isRequired,
  useDataProvider,
  useRecordContext,
} from 'react-admin';
import type { AutocompleteInputProps, DataProvider } from 'react-admin';
import { useFormContext } from 'react-hook-form';
import type { ResourceRecord } from '../types/resource';

type SelectDeviceProps = AutocompleteInputProps;

const inputSx = { mt: '8px', mb: '4px' };

export const SelectDevice: React.FC<SelectDeviceProps> = (props) => {
  const [isLoading, setIsLoading] = React.useState(true);
  const [availableDevices, setAvailableDevices] = React.useState<ResourceRecord[]>([]);
  const dataProvider = useDataProvider<DataProvider>();
  const record = useRecordContext<ResourceRecord>();
  const { setValue } = useFormContext();
  const { source = 'device' } = props;

  React.useEffect(() => {
    if (!isLoading) {
      return;
    }

    const fetchDevices = async () => {
      try {
        const devices = await dataProvider.getList<ResourceRecord>('device', {
          pagination: { page: 1, perPage: 1000 },
          sort: { field: 'device name', order: 'ASC' },
          filter: {},
        });

        let selectedId = record?.device;
        if (record?.['service install']) {
          const serviceInstall = await dataProvider.getOne<ResourceRecord>('service install', {
            id: record['service install'],
          });

          if (serviceInstall.data?.device) {
            selectedId = serviceInstall.data.device;
            // the record only names the install; the service choice next to this input needs the device
            setValue(source, selectedId);
          }
        }

        // Only the first 1000 devices are listed; make sure a prefilled / current device is a choice
        // (e.g. "create" from a device page in a fleet with thousands of devices).
        if (selectedId != null && !devices.data.some((device) => String(device.id) === String(selectedId))) {
          try {
            const selected = await dataProvider.getOne<ResourceRecord>('device', { id: selectedId as never });
            devices.data.unshift(selected.data);
          } catch {
            // device not accessible: keep the list as it is
          }
        }

        setAvailableDevices(devices.data);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchDevices();
  }, [dataProvider, isLoading, record, setValue, source]);

  // while loading: a disabled field in the same place
  if (isLoading) {
    const { label, validate, fullWidth } = props;
    return (
      <LoadingInput
        label={
          label === false ? undefined : <FieldTitle label={label} source={source} isRequired={isRequired(validate)} />
        }
        fullWidth={fullWidth}
        sx={inputSx}
      />
    );
  }

  return (
    <AutocompleteInput choices={availableDevices} optionText='device name' optionValue='id' sx={inputSx} {...props} />
  );
};

export default SelectDevice;
