import { Box, LinearProgress, Typography } from '@mui/material';
import * as React from 'react';
import {
  Create,
  DatagridBody,
  ExportButton,
  FormDataConsumer,
  FunctionField,
  Pagination,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SelectInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  TopToolbar,
  required,
  useRedirect,
  useListContext,
  WithRecord,
  FunctionFieldProps,
  PaginationProps,
  ListProps,
} from 'react-admin';
import { RowShowButton } from '../ui/RowActions';
import { Datagrid } from '../ui/emptyAwareList';
import List, { embeddedListProps } from '../ui/AppList';
import type { SimpleFormProps } from 'react-admin';
import { v4 as uuidv4 } from 'uuid';
import { useCreateDevice, useSetServicesForNewDevice } from '../lib/device';
import CopyChip from '../ui/CopyChip';
import { DeviceListAddDeviceButton } from '../ui/FleetAddDevice';
import { BulkOsUpdateButton, BulkReleaseButton, BulkSupervisorUpdateButton } from '../ui/DeviceBulkActions';
import { BulkMigrate64Button } from '../ui/Migration64Overview';
import DeleteDeviceButton, { DeleteDeviceButtonProps } from '../ui/DeleteDeviceButton';
import DeviceConnectButton from '../ui/DeviceConnectButton';
import DeviceServicesButton from '../ui/DeviceServicesButton';
import Row from '../ui/Row';
import SelectOperatingSystem from '../ui/SelectOperatingSystem';
import { getSemver } from '../ui/SemVerChip';
import versions from '../versions';
import environment from '../lib/reactAppEnv';
import { DeviceStateText } from '../ui/DeviceStateText';
import DeviceStructuredFilter from '../ui/DeviceStructuredFilter';
import DeviceRelease from '../ui/DeviceRelease';
import DeviceVersionField from '../ui/DeviceVersionField';
import { getDeviceOverallState } from '../lib/deviceStatus';
import ConnectionLastConnected from '../ui/ConnectionLastConnected';
import DeviceListRefresh, { useDeviceListImageInstalls, VisibleDeviceDatagridRow } from '../ui/DeviceListRefresh';
import { steadyDeviceRefreshMs } from '../lib/deviceRefresh';
import FleetFilterInput from '../ui/FleetFilterInput';
import { FLEET_FILTER } from '../lib/deviceListLink';
import { CreateDialogButton } from '../ui/FormDialog';
import { HeartbeatStatusIcon, VpnStatusIcon } from '../ui/DeviceConnectivityStatusIcon';
import { getDeviceListUpdateProgress } from '../lib/deviceUpdateActivity';
import { t } from '../i18n';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);
const applicationClass = versions.optionalField('applicationIsOfClass', environment.REACT_APP_OPEN_BALENA_API_VERSION);

// Updating devices in the device list: a slim bar with the update's progress next to the status
// (on the same line: list rows never grow).
const ListUpdateProgress: React.FC<{ record: Record<string, any> }> = ({ record }) => {
  const installs = useDeviceListImageInstalls(record.id);
  const progress = getDeviceListUpdateProgress(record, installs);
  return (
    <Box
      component='span'
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, ml: 1, verticalAlign: 'middle' }}
    >
      <LinearProgress
        aria-label={t('Update progress')}
        variant={progress === undefined ? 'indeterminate' : 'determinate'}
        value={progress}
        sx={{ width: 60 }}
      />
      {progress !== undefined ? (
        <Typography component='span' variant='caption' color='text.secondary'>
          {progress}%
        </Typography>
      ) : null}
    </Box>
  );
};

export const OnlineField: React.FC<Omit<FunctionFieldProps<any>, 'render'> & { showUpdateProgress?: boolean }> = ({
  showUpdateProgress,
  ...props
}) => (
  <FunctionField
    {...props}
    render={(record, source) => {
      if (!source) {
        return null;
      }
      const status = getDeviceOverallState(record);
      return (
        <>
          <DeviceStateText state={status} />
          {showUpdateProgress && status === 'Updating' ? <ListUpdateProgress record={record} /> : null}
        </>
      );
    }}
  />
);

export const VpnLastConnectedField: React.FC<Omit<FunctionFieldProps<any>, 'render'>> = (props) => (
  <FunctionField
    {...props}
    render={(record) => (
      <ConnectionLastConnected
        connected={record['is connected to vpn'] === true}
        timestamp={record['last vpn event']}
      />
    )}
  />
);

export const ReleaseField: React.FC<Omit<FunctionFieldProps<any>, 'render'>> = (props) => (
  <FunctionField {...props} render={(record) => <DeviceRelease device={record} />} />
);

const CustomBulkActionButtons: React.FC<DeleteDeviceButtonProps> = (props) => {
  const { selectedIds = [], onUnselectItems } = useListContext();

  return (
    <DeleteDeviceButton
      size='small'
      variant='outlined'
      selectedIds={selectedIds}
      onDeleted={() => onUnselectItems()}
      {...props}
    >
      {t('Delete')}
    </DeleteDeviceButton>
  );
};

const DeviceBulkActionButtons = (
  <>
    <BulkReleaseButton />
    <BulkOsUpdateButton />
    <BulkSupervisorUpdateButton />
    <BulkMigrate64Button />
    <CustomBulkActionButtons />
  </>
);

const ExtendedPagination: React.FC<PaginationProps> = ({
  rowsPerPageOptions = [5, 10, 25, 50, 100, 250],
  ...props
}) => <Pagination rowsPerPageOptions={rowsPerPageOptions} {...props} />;

// Standard react-admin filters array (like apiKey.tsx pattern)
const deviceFilters = [
  <SearchInput source='#uuid,device name,status@ilike' alwaysOn key='search' />,
  // same filter key as the structured filter's fleet, so both show and edit the same selection
  <FleetFilterInput source={FLEET_FILTER} alwaysOn key='fleet' />,
  <DeviceStructuredFilter alwaysOn key='structured' />,
];

// List actions (shown in the list's "Actions" menu; Save Filters is added by AppList)
const DeviceListActions = () => {
  const { filter } = useListContext();
  const createDevice = useCreateDevice();
  const setServicesForNewDevice = useSetServicesForNewDevice();
  return (
    <TopToolbar>
      <DeviceListAddDeviceButton />
      <CreateDialogButton
        label={t('Register device')}
        title={t('Register Device')}
        form={<DeviceCreateForm />}
        // the list of one fleet: registered there
        record={filter?.[FLEET_FILTER] ? { 'belongs to-application': filter[FLEET_FILTER] } : undefined}
        transform={createDevice}
        onSaved={setServicesForNewDevice}
      />
      <ExportButton />
    </TopToolbar>
  );
};

const isFleetFilter = (filter: React.ReactElement) => filter.key === 'fleet';

/** All devices or, on the fleet page, those of one fleet (without the fleet's column and filter). */
export const DeviceList: React.FC<ListProps<any> & { fleetId?: number }> = ({ fleetId, ...props }) => {
  return (
    <List
      {...props}
      {...(fleetId != null && {
        ...embeddedListProps,
        resource: 'device',
        settingsKey: 'fleet devices',
        filter: { [FLEET_FILTER]: fleetId },
      })}
      filters={fleetId == null ? deviceFilters : deviceFilters.filter((filter) => !isFleetFilter(filter))}
      // the device filter dialog covers the device-specific filters; this one any other field
      genericFilterLabel={t('Field filter')}
      actions={<DeviceListActions />}
      bulkActions={DeviceBulkActionButtons}
      // keep the toolbar (Add device / Register device) when a fleet has no devices yet, instead
      // of react-admin's empty page with only a generic Create button
      empty={false}
      sort={{ field: 'connectivity', order: 'DESC' }}
      pagination={<ExtendedPagination />}
      queryOptions={{ refetchInterval: steadyDeviceRefreshMs, refetchIntervalInBackground: false }}
    >
      <DeviceListRefresh>
        <Datagrid
          rowClick={false}
          bulkActionButtons={<CustomBulkActionButtons />}
          size='medium'
          body={<DatagridBody row={<VisibleDeviceDatagridRow />} />}
        >
          <ReferenceField label='Name' source='id' reference='device' link='show'>
            <TextField source='device name' />
          </ReferenceField>

          {fleetId == null ? (
            <ReferenceField label='Fleet' source='belongs to-application' reference='application'>
              <TextField source='app name' />
            </ReferenceField>
          ) : null}

          {/* connectivity as balenaCloud's device list shows it (VPN: as in the device details) */}
          <OnlineField label='Status' source='overall status' showUpdateProgress />
          <FunctionField
            label='Heartbeat'
            source='api heartbeat state'
            sortBy='api heartbeat state'
            render={(record: Record<string, unknown>) => <HeartbeatStatusIcon record={record} size='small' />}
          />

          <FunctionField
            label='VPN'
            source='is connected to vpn'
            sortBy='is connected to vpn'
            render={(record: Record<string, unknown>) => <VpnStatusIcon record={record} size='small' />}
          />

          <ReleaseField label='Current Release' source='is running-release' sortBy='is running-release/version' />

          <ReferenceField label='Device Type' source='is of-device type' reference='device type' link={false}>
            <TextField source='slug' />
          </ReferenceField>

          <DeviceVersionField label='OS' kind='os' source='os version' />

          <DeviceVersionField label='Supervisor' kind='supervisor' source='supervisor version' />

          <VpnLastConnectedField label='VPN last connected' source='last vpn event' sortable sortBy='last vpn event' />

          <FunctionField
            label='UUID'
            render={(record) => <CopyChip title={record['uuid']} label={record['uuid'].substring(0, 7)} />}
          />

          <Toolbar sx={{ background: 'none', padding: '0' }}>
            <RowShowButton />
            <WithRecord
              render={(device) => (
                <>
                  <DeviceServicesButton variant='outlined' size='small' device={device} />
                  <DeviceConnectButton variant='outlined' size='small' record={device} />
                </>
              )}
            />
            <DeleteDeviceButton variant='outlined' size='small' style={{ marginRight: '0 !important' }} />
          </Toolbar>
        </Datagrid>
      </DeviceListRefresh>
    </List>
  );
};

// Shared by the create page and the create popup of the device list.
const DeviceCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <Row>
      <TextInput
        label='UUID'
        source='uuid'
        defaultValue={uuidv4().replace(/-/g, '').toLowerCase()}
        validate={required()}
        size='large'
        readOnly={true}
      />

      <TextInput label='Device Name' source='device name' validate={required()} size='large' />
    </Row>

    <TextInput label='Note' source='note' size='large' fullWidth={true} />

    <Row>
      <ReferenceInput
        label='Device Type'
        source='is of-device type'
        reference='device type'
        target='id'
        perPage={1000}
        sort={{ field: 'slug', order: 'ASC' }}
      >
        <SelectInput optionText='slug' optionValue='id' validate={required()} size='large' />
      </ReferenceInput>

      <ReferenceInput label='Managed by Device' source='is managed by-device' reference='device' target='id' allowEmpty>
        <SelectInput optionText='device name' optionValue='id' size='large' />
      </ReferenceInput>
    </Row>

    <Row>
      <ReferenceInput
        label='Fleet'
        source='belongs to-application'
        reference='application'
        target='id'
        perPage={1000}
        sort={{ field: 'app name', order: 'ASC' }}
        filter={applicationClass ? { [applicationClass]: 'fleet' } : {}}
      >
        <SelectInput optionText='app name' optionValue='id' validate={required()} size='large' />
      </ReferenceInput>

      <FormDataConsumer>
        {({ formData, ...rest }) =>
          formData['belongs to-application'] && (
            <ReferenceInput
              label='Target Release'
              source={isPinnedOnRelease}
              reference='release'
              target='id'
              filter={{ 'belongs to-application': formData['belongs to-application'] }}
              perPage={1000}
              sort={{ field: 'id', order: 'DESC' }}
              allowEmpty
            >
              <SelectInput label='Target Release' optionText={(o) => getSemver(o)} optionValue='id' />
            </ReferenceInput>
          )
        }
      </FormDataConsumer>
    </Row>

    <SelectOperatingSystem label={t('Target OS')} source='should be operated by-release' />
  </SimpleForm>
);

export const DeviceCreate: React.FC = () => {
  const createDevice = useCreateDevice();
  const setServicesForNewDevice = useSetServicesForNewDevice();
  const redirect = useRedirect();

  const onSuccess = async (data) => {
    await setServicesForNewDevice(data);
    redirect('list', 'device', data.id);
  };

  return (
    <Create title={t('Create Device')} transform={createDevice} mutationOptions={{ onSuccess }}>
      <DeviceCreateForm />
    </Create>
  );
};

const device = {
  list: DeviceList,
  create: DeviceCreate,
};

export default device;
