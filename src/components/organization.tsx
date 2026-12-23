import * as React from 'react';
import {
  Create,
  Edit,
  ReferenceManyField,
  SearchInput,
  SimpleForm,
  SingleFieldList,
  TextField,
  TextInput,
  Toolbar,
  required,
} from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid, PageLoading } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';
import { countSort } from '../lib/clientSort';
import { t } from '../i18n';

const searchFilters = [<SearchInput key='search' source='name@ilike' alwaysOn />];

export const OrganizationList: React.FC = () => {
  const { context, isPending } = useAdminAccessContext();
  if (isPending || !context) return <PageLoading />;
  const canEdit = !context.enforcementEnabled || context.globalAdmin || context.organizationAdmin;
  const canCreate = !context.enforcementEnabled || context.globalAdmin;

  return (
    <List filters={searchFilters} actions={canCreate ? undefined : false} bulkActions={canEdit ? undefined : false}>
      <Datagrid size='medium' rowClick={false} bulkActionButtons={canEdit ? undefined : false}>
        <TextField source='name' />
        <TextField source='handle' />

        <ReferenceManyField
          label='Fleets'
          source='id'
          reference='application'
          target='organization'
          sortBy={countSort('application', 'organization')}
        >
          <SingleFieldList linkType={false}>
            <TextField source='app name' />
          </SingleFieldList>
        </ReferenceManyField>

        {canEdit ? (
          <Toolbar>
            <RowEditButton />
            <RowDeleteButton />
          </Toolbar>
        ) : null}
      </Datagrid>
    </List>
  );
};

export const OrganizationCreate: React.FC = () => (
  <Create title={t('Create Org')}>
    <SimpleForm>
      <TextInput source='name' validate={required()} size='large' fullWidth={true} />
      <TextInput source='handle' validate={required()} size='large' fullWidth={true} />
    </SimpleForm>
  </Create>
);

export const OrganizationEdit: React.FC = () => (
  <Edit title={t('Edit Org')}>
    <SimpleForm>
      <TextInput source='name' validate={required()} size='large' fullWidth={true} />
      <TextInput source='handle' validate={required()} size='large' fullWidth={true} />
    </SimpleForm>
  </Edit>
);

const organization = {
  list: OrganizationList,
  create: OrganizationCreate,
  edit: OrganizationEdit,
};

export default organization;
