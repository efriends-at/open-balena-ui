import * as React from 'react';
import {
  ChipField,
  DateField,
  FunctionField,
  Link,
  ReferenceField,
  ReferenceManyCount,
  ReferenceManyField,
  SearchInput,
  SingleFieldList,
  TextField,
  Toolbar,
  useDataProvider,
  useListContext,
  useRecordContext,
} from 'react-admin';
import { Datagrid } from '../ui/emptyAwareList';
import List, { embeddedListProps } from '../ui/AppList';
import { FLEET_FILTER } from '../lib/deviceListLink';
import type { RaRecord } from 'react-admin';
import DeleteReleaseButton from '../ui/DeleteReleaseButton';
import ReleaseShow from './releaseShow';
import SemVerTextField from '../ui/SemVerTextField';
import FleetTypeFilter from '../ui/FleetTypeFilter';
import FleetFilterInput from '../ui/FleetFilterInput';
import { FLEET_TYPE_FILTER, fleetTypeLabels, fleetTypeOf } from '../lib/fleetType';
import { t } from '../i18n';

// Fleet dropdown like the device list's; it offers the applications of the selected fleet type
// (Fleet / OS / Supervisor / Block), or all of them for "All".
const ReleaseFleetFilter: React.FC<{ source?: string; alwaysOn?: boolean }> = ({ source }) => {
  const { filterValues } = useListContext();
  const type = filterValues?.[FLEET_TYPE_FILTER];
  return <FleetFilterInput source={source} optionsFilter={type ? { [FLEET_TYPE_FILTER]: type } : {}} />;
};

// search: fleet name, version, commit and status
const releaseFilters = [
  <SearchInput source='#belongs to-application/app name,raw version,commit,status@ilike' alwaysOn key='search' />,
  <ReleaseFleetFilter source={FLEET_FILTER} alwaysOn key='fleet' />,
  <FleetTypeFilter source={FLEET_TYPE_FILTER} alwaysOn key='type' />,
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
const ReleaseTagsField: React.FC<{
  label?: string;
  filterPath?: string;
  filterMany?: boolean;
  sortBy?: string;
}> = () => (
  <ReferenceManyField source='id' reference='release tag' target='release'>
    <SingleFieldList linkType={false}>
      <TagChipField />
    </SingleFieldList>
  </ReferenceManyField>
);

// Version column: links to the release detail page. label / sortBy / filterSource are read by the
// list's column model.
const ReleaseVersionField: React.FC<{
  label?: string;
  sortable?: boolean;
  sortBy?: string;
  filterSource?: string;
}> = () => {
  const record = useRecordContext();
  if (!record) return null;
  return (
    <Link to={`/release/${record.id}/show`} title={t('Show the release details')}>
      <SemVerTextField record={record} />
    </Link>
  );
};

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
      {t('Delete')}
    </DeleteReleaseButton>
  );
};

const isFleetFilter = (filter: React.ReactElement) => filter.key === 'fleet' || filter.key === 'type';

/** All releases or, on the fleet page, those of one fleet (without the columns and filters about the fleet). */
export const ReleaseList: React.FC<{ fleetId?: number }> = ({ fleetId }) => {
  return (
    <List
      {...(fleetId != null && {
        ...embeddedListProps,
        resource: 'release',
        settingsKey: 'fleet releases',
        filter: { [FLEET_FILTER]: fleetId },
      })}
      filters={fleetId == null ? releaseFilters : releaseFilters.filter((filter) => !isFleetFilter(filter))}
      // versions sort as text (rev9 above rev24): a fleet's own list starts with its newest release
      sort={{ field: fleetId == null ? 'version' : 'created at', order: 'DESC' }}
      bulkActions={<ReleaseBulkActionButtons />}
    >
      <Datagrid size='medium' rowClick={false} bulkActionButtons={<ReleaseBulkActionButtons />}>
        <ReleaseVersionField label='Version' sortable sortBy='version' filterSource='raw version' />
        {fleetId == null ? (
          <ReferenceField label='Fleet' source='belongs to-application' reference='application'>
            <TextField source='app name' />
          </ReferenceField>
        ) : null}
        {fleetId == null ? (
          <ReferenceField
            label='Type'
            source='belongs to-application'
            reference='application'
            // the type comes from these two fields (lib/fleetType): sorting groups the types
            sortBy='belongs to-application/is host,belongs to-application/is of-class'
            link={false}
          >
            <FunctionField
              render={(app: RaRecord) => {
                const type = fleetTypeOf(app);
                return type ? fleetTypeLabels[type] : '';
              }}
            />
          </ReferenceField>
        ) : null}
        <DateField label='Date' source='created at' />
        <ReferenceManyCount
          label='Devices'
          source='id'
          reference='device'
          target='is running-release'
          link={false}
          sortBy='is running on-device/$count'
        />

        <TextField label='Status' source='status' />

        <ReleaseTagsField label='Tags' filterPath='release tag/value' filterMany sortBy='release tag/$count' />

        <Toolbar>
          <DeleteReleaseButton variant='outlined' size='small' context={useDataProvider()} redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

const release = {
  list: ReleaseList,
  show: ReleaseShow,
};

export default release;
