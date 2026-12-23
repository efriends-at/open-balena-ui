import * as React from 'react';
import {
  Create,
  CreateProps,
  Edit,
  FormDataConsumer,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SelectInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  required,
  type SimpleFormProps,
} from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import CopyChip from '../ui/CopyChip';
import JsonValueInput from '../ui/JsonValueInput';
import Row from '../ui/Row';
import VarNameInput from '../ui/VarNameInput';
import FleetFilterInput from '../ui/FleetFilterInput';
import { OverridesField } from '../ui/VarOverrides';
import { t } from '../i18n';

const searchFilters = [
  <SearchInput key='search' source='#name,value,service/service name@ilike' alwaysOn />,
  <FleetFilterInput key='fleet' source='service/application@eq' alwaysOn />,
];

export const ServiceEnvVarList: React.FC = () => {
  return (
    <List filters={searchFilters}>
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='name' />

        <ReferenceField label='Fleet' source='service' reference='service'>
          <ReferenceField source='application' reference='application'>
            <TextField source='app name' />
          </ReferenceField>
        </ReferenceField>

        <ReferenceField label='Service' source='service' reference='service'>
          <TextField source='service name' />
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

        <OverridesField kind='service' label='Overrides' sortBy='overrides' />

        <Toolbar>
          <RowEditButton />
          <RowDeleteButton />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

export const ServiceEnvVarCreate: React.FC<CreateProps> = (props) => {
  const processCreate = async (data) => {
    delete data.application;
    return data;
  };

  return (
    <Create title={t('Create Service Environment Var')} redirect='list' transform={processCreate} {...props}>
      <SimpleForm>
        <Row>
          <ReferenceInput
            label='Fleet'
            source='application'
            reference='application'
            target='id'
            perPage={1000}
            sort={{ field: 'app name', order: 'ASC' }}
          >
            <SelectInput optionText='app name' optionValue='id' validate={required()} fullWidth={true} />
          </ReferenceInput>

          <FormDataConsumer>
            {({ formData, ...rest }) =>
              formData['application'] && (
                <ReferenceInput
                  label='Service'
                  source='service'
                  reference='service'
                  target='id'
                  filter={{ application: formData.application }}
                  perPage={1000}
                  sort={{ field: 'service name', order: 'ASC' }}
                >
                  <SelectInput optionText='service name' optionValue='id' validate={required()} />
                </ReferenceInput>
              )
            }
          </FormDataConsumer>
        </Row>

        <VarNameInput resource='service environment variable' validate={required()} />
        <JsonValueInput label={t('Value')} source='value' validate={required()} />
      </SimpleForm>
    </Create>
  );
};

// Shared by the edit page and the fleet page's popup.
export const ServiceEnvVarEditForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <VarNameInput resource='service environment variable' validate={required()} />
    <JsonValueInput label={t('Value')} source='value' validate={required()} />
  </SimpleForm>
);

export const ServiceEnvVarEdit: React.FC = () => (
  <Edit title={t('Edit Service Environment Var')}>
    <ServiceEnvVarEditForm />
  </Edit>
);

const serviceEnvVar = {
  list: ServiceEnvVarList,
  create: ServiceEnvVarCreate,
  edit: ServiceEnvVarEdit,
};

export default serviceEnvVar;
