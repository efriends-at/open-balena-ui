import * as React from 'react';
import {
  AutocompleteInput,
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
import type { ListProps } from 'react-admin';
import { deviceValueColumns } from '../ui/DeviceValueColumns';
import Row from '../ui/Row';
import { TagValueInput } from '../ui/TagValueInput';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='#tag key,value,device/device name@ilike' alwaysOn />];

export const DeviceTagList = () => {
  const listProps: Partial<ListProps> = { title: t('Device Tags') };

  return (
    <List
      filters={searchFilters}
      actions={<DialogListActions title={t('Create Device Tag')} form={<DeviceTagForm />} />}
      {...listProps}
    >
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='tag key' />

        <ReferenceField label='Device' source='device' reference='device'>
          <TextField source='device name' />
        </ReferenceField>

        {deviceValueColumns('tag')}

        <Toolbar>
          <EditDialogButton title={t('Edit Device Tag')} form={<DeviceTagForm />} />
          <RowDeleteButton redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create/edit pages and the popups on the device page.
export const DeviceTagForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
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

    <Row>
      <TextInput label='Name' source='tag key' validate={required()} size='large' />
      <TagValueInput />
    </Row>
  </SimpleForm>
);

export const DeviceTagCreate: React.FC = () => (
  <Create title={t('Create Device Tag')} redirect={useReturnTo()}>
    <DeviceTagForm />
  </Create>
);

export const DeviceTagEdit: React.FC = () => (
  <Edit redirect={useReturnTo()} title={t('Edit Device Tag')}>
    <DeviceTagForm />
  </Edit>
);

const deviceTag = {
  list: DeviceTagList,
  create: DeviceTagCreate,
  edit: DeviceTagEdit,
};

export default deviceTag;
