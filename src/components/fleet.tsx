import * as React from 'react';
import {
  BooleanField,
  BooleanInput,
  Create,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SelectInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  maxLength,
  minLength,
  required,
  useUnique,
  CreateProps,
} from 'react-admin';
import { Datagrid } from '../ui/emptyAwareList';
import List from '../ui/AppList';
import type { SimpleFormProps } from 'react-admin';
import { v4 as uuidv4 } from 'uuid';
import DeleteFleetButton from '../ui/DeleteFleetButton';
import Row from '../ui/Row';
import { validateFleetName } from '../lib/fleet';
import { useCanEditOrganizations } from '../hooks/useCanEditOrganizations';
import { deviceStatusColumns } from '../ui/DeviceStatusCounts';
import { applicationClass, fleetClasses } from '../ui/fieldChoices';
import { FleetTargetRelease } from '../ui/FleetTargetRelease';
import { DialogListActions } from '../ui/FormDialog';
import { FleetAddDeviceRecordButton } from '../ui/FleetAddDevice';
import { t } from '../i18n';

const CustomBulkActionButtons: React.FC<{ disabled?: boolean }> = (props) => (
  <DeleteFleetButton size='small' variant='outlined' {...props}>
    {t('Delete')}
  </DeleteFleetButton>
);

const searchFilters = [<SearchInput key='search' source='#app name,slug@ilike' alwaysOn />];

export const FleetList: React.FC = () => {
  const canEditOrganizations = useCanEditOrganizations();

  return (
    <List
      filters={searchFilters}
      actions={<DialogListActions title={t('Create Fleet')} form={<FleetCreateForm />} />}
      bulkActions={<CustomBulkActionButtons />}
    >
      <Datagrid
        bulkActionButtons={<CustomBulkActionButtons />}
        rowClick={false}
        size='medium'
        sx={{
          '.column-is, .column-should.track.latest.release': {
            textAlign: 'center',
          },
          '.column-is.for-device.type': {
            textAlign: 'left',
          },
        }}
      >
        <ReferenceField label='Name' source='id' reference='application' link='show'>
          <TextField source='app name' />
        </ReferenceField>

        <ReferenceField
          label='Organization'
          source='organization'
          reference='organization'
          link={canEditOrganizations ? undefined : false}
        >
          <TextField source='name' />
        </ReferenceField>

        <TextField label='Slug' source='slug' />

        <ReferenceField label='Device Type' source='is for-device type' reference='device type'>
          <TextField source='slug' />
        </ReferenceField>

        <FunctionField
          label='Target Rel.'
          sortBy='should be running-release/version'
          render={() => <FleetTargetRelease />}
        />

        {deviceStatusColumns}

        <BooleanField label='Host' source='is host' />

        <BooleanField label='Archived' source='is archived' />

        <BooleanField label='Public' source='is public' />

        <BooleanField label='Track Latest Rel.' source='should track latest release' />

        <Toolbar>
          <FleetAddDeviceRecordButton />
          <DeleteFleetButton size='small' variant='outlined' />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create page and the create popup of the fleet list.
const FleetCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => {
  const unique = useUnique();

  return (
    <SimpleForm {...props}>
      <Row>
        <TextInput source='app name' validate={[required(), validateFleetName, unique()]} size='large' />
        <TextInput source='slug' validate={[required(), unique()]} size='large' />
      </Row>

      <TextInput
        source='uuid'
        defaultValue={uuidv4().replace(/-/g, '').toLowerCase()}
        validate={[required(), minLength(32), maxLength(32)]}
        size='large'
        fullWidth={true}
        readOnly={true}
      />

      <Row>
        {applicationClass ? (
          <SelectInput label='Class' source={applicationClass} choices={fleetClasses} defaultValue={'fleet'} />
        ) : null}

        <ReferenceInput
          label='Depends on Fleet'
          source='depends on-application'
          reference='application'
          target='id'
          allowEmpty
        >
          <SelectInput optionText='app name' optionValue='id' />
        </ReferenceInput>
      </Row>

      <Row>
        <ReferenceInput
          label='Device Type'
          source='is for-device type'
          reference='device type'
          target='id'
          perPage={1000}
          sort={{ field: 'slug', order: 'ASC' }}
        >
          <SelectInput optionText='slug' optionValue='id' validate={required()} />
        </ReferenceInput>

        <ReferenceInput
          label='Organization'
          source='organization'
          reference='organization'
          target='id'
          perPage={1000}
          sort={{ field: 'name', order: 'ASC' }}
        >
          <SelectInput optionText='name' optionValue='id' validate={required()} />
        </ReferenceInput>

        <ReferenceInput
          label='Fleet Type'
          source='application type'
          reference='application type'
          target='id'
          perPage={1000}
          sort={{ field: 'name', order: 'ASC' }}
          defaultValue={1}
        >
          <SelectInput optionText='name' optionValue='id' validate={required()} />
        </ReferenceInput>
      </Row>

      <br />

      <Row>
        <BooleanInput label='Track Latest Release' source='should track latest release' defaultValue={1} />

        <BooleanInput label='Host' source='is host' defaultValue={0} />

        <BooleanInput label='Archived' source='is archived' defaultValue={0} />

        <BooleanInput label='Public' source='is public' defaultValue={0} />
      </Row>
    </SimpleForm>
  );
};

export const FleetCreate: React.FC<CreateProps> = (props) => (
  <Create title={t('Create Fleet')} redirect='list' {...props}>
    <FleetCreateForm />
  </Create>
);

const fleet = {
  list: FleetList,
  create: FleetCreate,
};

export default fleet;
