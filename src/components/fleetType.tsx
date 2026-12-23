import * as React from 'react';
import {
  BooleanField,
  Create,
  Edit,
  FunctionField,
  SearchInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
} from 'react-admin';
import { RowEditButton, RowDeleteButton } from '../ui/RowActions';
import { Datagrid, PageLoading } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import type { FunctionFieldProps, RaRecord } from 'react-admin';
import Row from '../ui/Row';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';
import { t } from '../i18n';

type BooleanBinaryFieldProps = Omit<FunctionFieldProps<RaRecord>, 'render'>;

const BooleanBinaryField: React.FC<BooleanBinaryFieldProps> = ({ source = 'enabled', ...props }) => (
  <FunctionField
    {...props}
    source={source}
    render={(record: RaRecord) => {
      const rawValue = record[source];
      const enabled = rawValue === 1 || rawValue === true;

      return <BooleanField source='enabled' record={{ ...record, enabled }} />;
    }}
  />
);

const searchFilters = [<SearchInput key='search' source='#slug,name,description@ilike' alwaysOn />];

export const FleetTypeList: React.FC = () => {
  const { context, isPending } = useAdminAccessContext();
  if (isPending || !context) return <PageLoading />;
  const canManage = !context.enforcementEnabled || context.globalAdmin;

  return (
    <List filters={searchFilters} actions={canManage ? undefined : false} bulkActions={canManage ? undefined : false}>
      <Datagrid size='medium' rowClick={false} bulkActionButtons={canManage ? undefined : false}>
        <TextField label='Name' source='name' />
        <TextField label='Slug' source='slug' />
        <TextField label='OS Version Range' source='needs-os version range' />
        <TextField label='Max Devices' source='maximum device count' />
        <TextField label='Description' source='description' />

        <BooleanBinaryField label='Web URL' source='supports web url' />

        <BooleanBinaryField label='Gateway Mode' source='supports gateway mode' />

        <BooleanBinaryField label='Payment' source='requires payment' />
        <BooleanBinaryField label='Legacy' source='is legacy' />

        <BooleanBinaryField label='Multi Container' source='supports multicontainer' />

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

export const FleetTypeCreate: React.FC = () => (
  <Create title={t('Create Fleet Type')}>
    <SimpleForm>
      <Row>
        <TextInput source='slug' size='large' />
        <TextInput source='name' size='large' />
      </Row>
    </SimpleForm>
  </Create>
);

export const FleetTypeEdit: React.FC = () => (
  <Edit title={t('Edit Fleet Type')}>
    <SimpleForm>
      <Row>
        <TextInput source='slug' size='large' />
        <TextInput source='name' size='large' />
      </Row>
    </SimpleForm>
  </Edit>
);

const fleetType = {
  list: FleetTypeList,
  create: FleetTypeCreate,
  edit: FleetTypeEdit,
};

export default fleetType;
