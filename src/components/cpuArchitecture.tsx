import * as React from 'react';
import { Create, Edit, SearchInput, SimpleForm, TextField, TextInput, Toolbar } from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid, PageLoading } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import Row from '../ui/Row';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='slug@ilike' alwaysOn />];

export const CpuArchitectureList: React.FC = () => {
  const { context, isPending } = useAdminAccessContext();
  if (isPending || !context) return <PageLoading />;
  const canManage = !context.enforcementEnabled || context.globalAdmin;

  return (
    <List filters={searchFilters} actions={canManage ? undefined : false} bulkActions={canManage ? undefined : false}>
      <Datagrid size='medium' rowClick={false} bulkActionButtons={canManage ? undefined : false}>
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

export const CpuArchitectureCreate: React.FC = () => (
  <Create title={t('Create CPU Architecture')} redirect='list'>
    <SimpleForm>
      <Row>
        <TextInput label='Slug' source='slug' size='large' />
      </Row>
    </SimpleForm>
  </Create>
);

export const CpuArchitectureEdit: React.FC = () => (
  <Edit title={t('Edit CPU Architecture')}>
    <SimpleForm>
      <Row>
        <TextInput label='ID' source='id' disabled={true} size='large' />
        <TextInput label='Slug' source='slug' size='large' />
      </Row>
    </SimpleForm>
  </Edit>
);

const cpuArchitecture = {
  list: CpuArchitectureList,
  create: CpuArchitectureCreate,
  edit: CpuArchitectureEdit,
};

export default cpuArchitecture;
