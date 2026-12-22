import * as React from 'react';
import { SimpleForm, required, useRecordContext, useResourceContext, type SimpleFormProps } from 'react-admin';
import { DeviceConfigVarForm } from '../../components/deviceConfigVar';
import { DeviceTagForm } from '../../components/deviceTag';
import { ALL_SERVICES_CHOICE, deviceResource, newEnvVarData, newEnvVarResource } from '../../lib/deviceVarRows';
import { ALL_SERVICES } from '../../lib/varOverrides';
import DeviceVarsWithFleet from '../../ui/DeviceVarsWithFleet';
import JsonValueInput from '../../ui/JsonValueInput';
import SelectDeviceService from '../../ui/SelectDeviceService';
import VarNameInput from '../../ui/VarNameInput';

// The device page's tabs with the device's own variables / tags and the fleet's.

/** A new environment variable of the device, for all services or for one (its record names the device). */
const DeviceEnvVarCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <SelectDeviceService
      label='Service'
      source='service install'
      device={useRecordContext()?.device}
      allServices={{ id: ALL_SERVICES_CHOICE, name: ALL_SERVICES }}
      defaultValue={ALL_SERVICES_CHOICE}
      fullWidth
      validate={required()}
    />
    <VarNameInput resource={useResourceContext() ?? deviceResource('env')} validate={required()} />
    <JsonValueInput label='Value' source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceConfigVars: React.FC = () => (
  <DeviceVarsWithFleet kind='config' create={{ title: 'Create Device Config Var', form: <DeviceConfigVarForm /> }} />
);

export const DeviceEnvVars: React.FC = () => (
  <DeviceVarsWithFleet
    kind='env'
    create={{
      title: 'Create Device Environment Var',
      form: <DeviceEnvVarCreateForm />,
      resource: newEnvVarResource,
      transform: newEnvVarData,
    }}
  />
);

export const DeviceTags: React.FC = () => (
  <DeviceVarsWithFleet kind='tag' create={{ title: 'Create Device Tag', form: <DeviceTagForm /> }} />
);
