import * as React from 'react';
import { Create, Edit, SearchInput, SimpleForm, TextField, TextInput, Toolbar } from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid, PageLoading } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import Row from '../ui/Row';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='#slug,name@ilike' alwaysOn />];

export const DeviceManufacturerList: React.FC = () => {
  const { context, isPending } = useAdminAccessContext();
  if (isPending || !context) return <PageLoading />;
  const canManage = !context.enforcementEnabled || context.globalAdmin;

  return (
    <List
      filters={searchFilters}
      title={t('Device Manufacturers')}
      actions={canManage ? undefined : false}
      bulkActions={canManage ? undefined : false}
    >
      <Datagrid size='medium' rowClick={false} bulkActionButtons={canManage ? undefined : false}>
        <TextField label='Name' source='name' />
        <TextField label='Slug' source='slug' />
        {canManage ? (
          <Toolbar>
            <RowEditButton />
            <RowDeleteButton />
          </Toolbar>
        ) : null}
      </Datagrid>
    </List>
  );
};

export const DeviceManufacturerCreate: React.FC = () => (
  <Create title={t('Create Device Manufacturer')} redirect='list'>
    <SimpleForm>
      <Row>
        <TextInput label='Slug' source='slug' size='large' />
        <TextInput label='Name' source='name' size='large' />
      </Row>
    </SimpleForm>
  </Create>
);

export const DeviceManufacturerEdit: React.FC = () => (
  <Edit title={t('Edit Device Manufacturer')}>
    <SimpleForm>
      <Row>
        <TextInput label='Slug' source='slug' size='large' />
        <TextInput label='Name' source='name' size='large' />
      </Row>
    </SimpleForm>
  </Edit>
);

const deviceManufacturer = {
  list: DeviceManufacturerList,
  create: DeviceManufacturerCreate,
  edit: DeviceManufacturerEdit,
};

export default deviceManufacturer;
