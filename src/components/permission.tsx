import * as React from 'react';
import { Create, Edit, SearchInput, SimpleForm, TextField, TextInput, Toolbar, required } from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='name@ilike' alwaysOn />];

export const PermissionList: React.FC = () => {
  return (
    <List filters={searchFilters}>
      <Datagrid size='medium' rowClick={false}>
        <TextField source='name' />

        <Toolbar>
          <RowEditButton />
          <RowDeleteButton />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

export const PermissionCreate: React.FC = () => (
  <Create title={t('Create Permission')}>
    <SimpleForm>
      <TextInput source='name' validate={required()} size='large' fullWidth={true} />
    </SimpleForm>
  </Create>
);

export const PermissionEdit: React.FC = () => (
  <Edit title={t('Edit Permission')}>
    <SimpleForm>
      <TextInput source='name' validate={required()} size='large' fullWidth={true} />
    </SimpleForm>
  </Edit>
);

const permission = {
  list: PermissionList,
  create: PermissionCreate,
  edit: PermissionEdit,
};

export default permission;
