import * as React from 'react';
import {
  ChipField,
  Create,
  Edit,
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
} from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import CopyChip from '../ui/CopyChip';
import Row from '../ui/Row';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='#label name,value,service/service name@ilike' alwaysOn />];

export const ServiceLabelList: React.FC = () => {
  return (
    <List filters={searchFilters} title={t('Service Labels')}>
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='label name' />

        <ReferenceField label='Service' source='service' reference='service'>
          <ChipField source='service name' />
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
          <RowEditButton />
          <RowDeleteButton />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

export const ServiceLabelCreate: React.FC = () => (
  <Create title={t('Create Service Label')} redirect='list'>
    <SimpleForm>
      <ReferenceInput
        source='service'
        reference='service'
        target='id'
        perPage={1000}
        sort={{ field: 'service name', order: 'ASC' }}
      >
        <SelectInput optionText='service name' optionValue='id' validate={required()} fullWidth={true} />
      </ReferenceInput>

      <Row>
        <TextInput label='Name' source='label name' validate={required()} size='large' />
        <TextInput label='Value' source='value' validate={required()} size='large' />
      </Row>
    </SimpleForm>
  </Create>
);

export const ServiceLabelEdit: React.FC = () => (
  <Edit title={t('Edit Service Label')}>
    <SimpleForm>
      <ReferenceInput
        source='service'
        reference='service'
        target='id'
        perPage={1000}
        sort={{ field: 'service name', order: 'ASC' }}
      >
        <SelectInput optionText='service name' optionValue='id' validate={required()} fullWidth={true} />
      </ReferenceInput>

      <Row>
        <TextInput label='Name' source='label name' validate={required()} size='large' />
        <TextInput label='Value' source='value' validate={required()} size='large' />
      </Row>
    </SimpleForm>
  </Edit>
);

const serviceLabel = {
  list: ServiceLabelList,
  create: ServiceLabelCreate,
  edit: ServiceLabelEdit,
};

export default serviceLabel;
