import * as React from 'react';
import {
  Create,
  Edit,
  FormDataConsumer,
  FunctionField,
  ReferenceField,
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
import { useCreateDeviceServiceVar, useModifyDeviceServiceVar } from '../lib/deviceServiceVar';
import CopyChip from '../ui/CopyChip';
import JsonValueInput from '../ui/JsonValueInput';
import Row from '../ui/Row';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import VarNameInput from '../ui/VarNameInput';
import DeviceVarsWithFleet from '../ui/DeviceVarsWithFleet';
import SelectDevice from '../ui/SelectDevice';
import SelectDeviceService from '../ui/SelectDeviceService';

const searchFilters = [
  <SearchInput
    key='search'
    source='#name,value,service install/device/device name,service install/installs-service/service name@ilike'
    alwaysOn
  />,
];

export const DeviceServiceVarList: React.FC = () => {
  const createDeviceServiceVar = useCreateDeviceServiceVar();
  const modifyDeviceServiceVar = useModifyDeviceServiceVar();
  return (
    <List
      title='Device Service Vars'
      filters={searchFilters}
      actions={
        <DialogListActions
          title='Create Device Service Var'
          form={<DeviceServiceVarCreateForm />}
          transform={createDeviceServiceVar}
        />
      }
    >
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='name' />

        <ReferenceField label='Device' source='service install' reference='service install'>
          <ReferenceField source='device' reference='device'>
            <TextField source='device name' />
          </ReferenceField>
        </ReferenceField>

        <ReferenceField label='Service' source='service install' reference='service install' link={false}>
          <ReferenceField
            source='installs-service'
            reference='service'
            link={(record, reference) => `/${reference}/${record['installs-service']}`}
          >
            <TextField source='service name' />
          </ReferenceField>
        </ReferenceField>

        <FunctionField
          label='Value'
          source='value'
          render={(record) => (
            <CopyChip
              title={record.value}
              label={record.value?.slice(0, 40) + (record.value?.length > 40 ? '...' : '')}
            />
          )}
        />

        <Toolbar>
          <EditDialogButton
            title='Edit Device Service Var'
            form={<DeviceServiceVarEditForm />}
            transform={modifyDeviceServiceVar}
          />
          <RowDeleteButton redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Device page: own service variables plus the fleet's service variables of the installed services,
// with "Override" / "Overrides fleet" like the other device variable views.
export const DeviceServiceVarsOfDevice: React.FC = () => {
  const createDeviceServiceVar = useCreateDeviceServiceVar();
  const modifyDeviceServiceVar = useModifyDeviceServiceVar();
  return (
    <DeviceVarsWithFleet
      kind='service'
      form={<DeviceServiceVarEditForm />}
      createForm={<DeviceServiceVarCreateForm />}
      createTitle='Create Device Service Var'
      editTitle='Edit Device Service Var'
      createTransform={createDeviceServiceVar}
      editTransform={modifyDeviceServiceVar}
    />
  );
};

// Shared by the create/edit pages and the popups on the device page.
const DeviceServiceVarCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <Row>
      <SelectDevice label='Device' source='device' validate={required()} />

      <FormDataConsumer>
        {({ formData, ...rest }) =>
          formData['device'] && (
            <SelectDeviceService
              label='Service'
              source='service install'
              device={formData.device}
              fullWidth={true}
              validate={required()}
            />
          )
        }
      </FormDataConsumer>
    </Row>

    <VarNameInput resource='device service environment variable' validate={required()} />
    <JsonValueInput label='Value' source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceServiceVarCreate: React.FC = (props) => {
  const createDeviceServiceVar = useCreateDeviceServiceVar();

  return (
    <Create title='Create Device Service Var' redirect={useReturnTo()} transform={createDeviceServiceVar} {...props}>
      <DeviceServiceVarCreateForm />
    </Create>
  );
};

export const DeviceServiceVarEditForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <Row>
      <SelectDevice label='Device' source='device' validate={required()} />

      <FormDataConsumer>
        {({ formData, ...rest }) => {
          return (
            (formData['device'] || formData['service install']) && (
              <SelectDeviceService
                label='Service'
                source='service install'
                device={formData.device || -1}
                validate={required()}
              />
            )
          );
        }}
      </FormDataConsumer>
    </Row>

    <VarNameInput resource='device service environment variable' validate={required()} />
    <JsonValueInput label='Value' source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceServiceVarEdit: React.FC = () => {
  const modifyDeviceServiceVar = useModifyDeviceServiceVar();

  return (
    <Edit redirect={useReturnTo()} transform={modifyDeviceServiceVar} title='Edit Device Service Var'>
      <DeviceServiceVarEditForm />
    </Edit>
  );
};

const deviceServiceVar = {
  list: DeviceServiceVarList,
  create: DeviceServiceVarCreate,
  edit: DeviceServiceVarEdit,
};

export default deviceServiceVar;
