import * as React from 'react';
import {
  AutocompleteInput,
  BulkDeleteButton,
  Create,
  Edit,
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
import { deviceValueColumns } from '../ui/DeviceValueColumns';
import JsonValueInput from '../ui/JsonValueInput';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import VarNameInput from '../ui/VarNameInput';
import { t } from '../i18n';

// Changes of these variables can be declined in a question (lib/osUpdateGuard), so nothing may report success before.
const mutationMode = 'pessimistic';

const searchFilters = [<SearchInput key='search' source='#name,value,device/device name@ilike' alwaysOn />];

export const DeviceConfigVarList: React.FC = () => {
  return (
    <List
      filters={searchFilters}
      bulkActions={<BulkDeleteButton label='Delete' mutationMode={mutationMode} />}
      title={t('Device Config Vars')}
      actions={<DialogListActions title={t('Create Device Config Var')} form={<DeviceConfigVarForm />} />}
    >
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='name' />

        <ReferenceField label='Device' source='device' reference='device'>
          <TextField source='device name' />
        </ReferenceField>

        {deviceValueColumns('config')}

        <Toolbar>
          <EditDialogButton title={t('Edit Device Config Var')} form={<DeviceConfigVarForm />} />
          <RowDeleteButton redirect={false} mutationMode={mutationMode} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create/edit pages and the popups on the device page.
export const DeviceConfigVarForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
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

    <VarNameInput resource='device config variable' />
    <JsonValueInput label={t('Value')} source='value' />
  </SimpleForm>
);

export const DeviceConfigVarCreate: React.FC = () => (
  <Create title={t('Create Device Config Var')} redirect={useReturnTo()}>
    <DeviceConfigVarForm />
  </Create>
);

export const DeviceConfigVarEdit: React.FC = () => (
  <Edit mutationMode={mutationMode} redirect={useReturnTo()} title={t('Edit Device Config Var')}>
    <DeviceConfigVarForm />
  </Edit>
);

const deviceConfigVar = {
  list: DeviceConfigVarList,
  create: DeviceConfigVarCreate,
  edit: DeviceConfigVarEdit,
};

export default deviceConfigVar;
