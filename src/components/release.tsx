import * as React from 'react';
import {
  ChipField,
  Datagrid,
  DateField,
  FunctionField,
  ReferenceField,
  ReferenceManyCount,
  ReferenceManyField,
  SearchInput,
  SingleFieldList,
  TextField,
  Toolbar,
  useDataProvider,
  useListContext,
} from 'react-admin';
import List from '../ui/AppList';
import type { RaRecord } from 'react-admin';
import DeleteReleaseButton from '../ui/DeleteReleaseButton';
import SemVerTextField from '../ui/SemVerTextField';
import FleetTypeFilter from '../ui/FleetTypeFilter';
import { FLEET_TYPE_FILTER, fleetTypeLabels, fleetTypeOf } from '../lib/fleetType';

// search: fleet name, version, commit and status
const releaseFilters = [
  <SearchInput source='#belongs to-application/app name,raw version,commit,status@ilike' alwaysOn />,
  <FleetTypeFilter source={FLEET_TYPE_FILTER} alwaysOn />,
];

const TagChipField: React.FC = (props) => {
  return (
    <FunctionField
      {...props}
      render={(record) => (
        <ChipField source='tag' record={{ ...record, tag: `${record['tag key']}: ${record['value']}` }} />
      )}
    />
  );
};

// Tags column; filterPath / filterMany tell the list's column model (generic filter) what to match.
const ReleaseTagsField: React.FC<{ label?: string; filterPath?: string; filterMany?: boolean }> = () => (
  <ReferenceManyField source='id' reference='release tag' target='release'>
    <SingleFieldList linkType={false}>
      <TagChipField />
    </SingleFieldList>
  </ReferenceManyField>
);

// Bulk action buttons do not receive the selection as a prop in react-admin 5; read it from the
// list context (as the device list does), otherwise the bulk Delete button never enables.
const ReleaseBulkActionButtons: React.FC<{ disabled?: boolean }> = ({ disabled }) => {
  const { selectedIds } = useListContext();
  return (
    <DeleteReleaseButton
      size='small'
      variant='outlined'
      disabled={disabled}
      context={useDataProvider()}
      selectedIds={selectedIds}
      redirect={false}
    >
      Delete
    </DeleteReleaseButton>
  );
};

export const ReleaseList: React.FC = () => {
  return (
    <List
      filters={releaseFilters}
      sort={{ field: 'version', order: 'DESC' }}
      bulkActions={<ReleaseBulkActionButtons />}
    >
      <Datagrid size='medium' rowClick={false} bulkActionButtons={<ReleaseBulkActionButtons />}>
        <ReferenceField label='Fleet' source='belongs to-application' reference='application' sortable={false}>
          <TextField source='app name' />
        </ReferenceField>
        <ReferenceField
          label='Type'
          source='belongs to-application'
          reference='application'
          sortable={false}
          link={false}
        >
          <FunctionField
            render={(app: RaRecord) => {
              const type = fleetTypeOf(app);
              return type ? fleetTypeLabels[type] : '';
            }}
          />
        </ReferenceField>
        <SemVerTextField label='Version' sortable sortBy='version' filterSource='raw version' />
        <DateField label='Date' source='created at' />
        <ReferenceManyCount
          label='Devices'
          source='id'
          reference='device'
          target='is running-release'
          link={false}
          sortable={true}
        />

        <TextField label='Status' source='status' />

        <ReleaseTagsField label='Tags' filterPath='release tag/value' filterMany />

        <Toolbar>
          <DeleteReleaseButton variant='outlined' size='small' context={useDataProvider()} redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

const release = {
  list: ReleaseList,
};

export default release;
