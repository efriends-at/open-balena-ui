import * as React from 'react';
import {
  Create,
  Edit,
  FormDataConsumer,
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
import { deviceValueColumns } from '../ui/DeviceValueColumns';
import JsonValueInput from '../ui/JsonValueInput';
import Row from '../ui/Row';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import VarNameInput from '../ui/VarNameInput';
import SelectDevice from '../ui/SelectDevice';
import { SelectDeviceService } from '../ui/SelectService';
import { t } from '../i18n';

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
      title={t('Device Service Vars')}
      filters={searchFilters}
      actions={
        <DialogListActions
          title={t('Create Device Service Var')}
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

        {deviceValueColumns('service')}

        <Toolbar>
          <EditDialogButton
            title={t('Edit Device Service Var')}
            form={<DeviceServiceVarEditForm />}
            transform={modifyDeviceServiceVar}
          />
          <RowDeleteButton redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create/edit pages and the popups on the device page.
const DeviceServiceVarCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <Row>
      <SelectDevice label={t('Device')} source='device' validate={required()} />

      <FormDataConsumer>
        {({ formData, ...rest }) =>
          formData['device'] && (
            <SelectDeviceService
              label={t('Service')}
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
    <JsonValueInput label={t('Value')} source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceServiceVarCreate: React.FC = (props) => {
  const createDeviceServiceVar = useCreateDeviceServiceVar();

  return (
    <Create
      title={t('Create Device Service Var')}
      redirect={useReturnTo()}
      transform={createDeviceServiceVar}
      {...props}
    >
      <DeviceServiceVarCreateForm />
    </Create>
  );
};

export const DeviceServiceVarEditForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <Row>
      <SelectDevice label={t('Device')} source='device' validate={required()} />

      <FormDataConsumer>
        {({ formData, ...rest }) => {
          return (
            (formData['device'] || formData['service install']) && (
              <SelectDeviceService
                label={t('Service')}
                source='service install'
                device={formData.device}
                validate={required()}
              />
            )
          );
        }}
      </FormDataConsumer>
    </Row>

    <VarNameInput resource='device service environment variable' validate={required()} />
    <JsonValueInput label={t('Value')} source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceServiceVarEdit: React.FC = () => {
  const modifyDeviceServiceVar = useModifyDeviceServiceVar();

  return (
    <Edit redirect={useReturnTo()} transform={modifyDeviceServiceVar} title={t('Edit Device Service Var')}>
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
