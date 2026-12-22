import * as React from 'react';
import {
  AutocompleteInput,
  Create,
  Edit,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  required,
} from 'react-admin';
import { RowDeleteButton } from '../ui/RowActions';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import type { SimpleFormProps } from 'react-admin';
import CopyChip from '../ui/CopyChip';
import JsonValueInput from '../ui/JsonValueInput';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import DeviceVarsWithFleet from '../ui/DeviceVarsWithFleet';
import VarNameInput from '../ui/VarNameInput';
import FleetFilterInput from '../ui/FleetFilterInput';

const searchFilters = [
  <SearchInput key='search' source='#name,value,device/device name@ilike' alwaysOn />,
  <FleetFilterInput key='fleet' source='device/belongs to-application@eq' alwaysOn />,
];

export const DeviceEnvVarList: React.FC = () => {
  return (
    <List
      filters={searchFilters}
      title='Device Environment Vars'
      actions={<DialogListActions title='Create Device Environment Var' form={<DeviceEnvVarForm />} />}
    >
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='name' />

        <ReferenceField label='Device' source='device' reference='device'>
          <TextField source='device name' />
        </ReferenceField>

        <FunctionField
          label='Value'
          source='value'
          render={(record) => (
            <CopyChip
              title={record.value}
              label={record.value.slice(0, 40) + (record.value.length > 40 ? '...' : '')}
            />
          )}
        />

        <Toolbar>
          <EditDialogButton title='Edit Device Environment Var' form={<DeviceEnvVarForm />} />
          <RowDeleteButton redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

/** Tab of the device page: the device's own records plus the fleet's, with "Override". */
export const DeviceEnvVarsOfDevice: React.FC = () => (
  <DeviceVarsWithFleet
    kind='env'
    form={<DeviceEnvVarForm />}
    createTitle='Create Device Environment Var'
    editTitle='Edit Device Environment Var'
  />
);

// Shared by the create/edit pages and the popups on the device page.
export const DeviceEnvVarForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <ReferenceInput
      source='device'
      reference='device'
      target='id'
      perPage={1000}
      sort={{ field: 'device name', order: 'ASC' }}
    >
      <AutocompleteInput
        optionText='device name'
        optionValue='id'
        validate={required()}
        fullWidth={true}
        filterToQuery={(searchText) => ({ 'device name@ilike': searchText })}
      />
    </ReferenceInput>
    <VarNameInput resource='device environment variable' validate={required()} />
    <JsonValueInput label='Value' source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceEnvVarCreate: React.FC = () => (
  <Create title='Create Device Environment Var' redirect={useReturnTo()}>
    <DeviceEnvVarForm />
  </Create>
);

export const DeviceEnvVarEdit: React.FC = () => (
  <Edit redirect={useReturnTo()} title='Edit Device Environment Var'>
    <DeviceEnvVarForm />
  </Edit>
);

const deviceEnvVar = {
  list: DeviceEnvVarList,
  create: DeviceEnvVarCreate,
  edit: DeviceEnvVarEdit,
};

export default deviceEnvVar;
