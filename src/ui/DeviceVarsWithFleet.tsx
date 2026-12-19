import * as React from 'react';
import {
  ExportButton,
  FunctionField,
  ListContextProvider,
  Pagination,
  RecordContextProvider,
  ResourceContextProvider,
  TextField,
  Toolbar,
  TopToolbar,
  useGetList,
  useGetMany,
  useList,
  useRecordContext,
  useTranslate,
} from 'react-admin';
import { RowDeleteButton } from './RowActions';
import { Datagrid } from './emptyAwareList';
import { Box, Chip, Tooltip } from '@mui/material';
import CopyChip from './CopyChip';
import { CreateDialogButton, EditDialogButton } from './FormDialog';
import { mergeDeviceAndFleetVars, mergeDeviceAndServiceVars, type DeviceVarRow } from '../lib/deviceVarRows';
import { refId } from '../lib/varOverrides';

// Device page "Environment / Config / Service Variables" and "Tags": the device's own records plus
// the inherited fleet records (like balenaCloud). Inherited rows show an "Override" button in the
// value column that opens the create popup prefilled with the device and the name; own rows that
// replace a fleet value show an "Overrides fleet" chip with that fleet value.

export type DeviceVarKind = 'env' | 'config' | 'tag' | 'service';

const resources = (kind: DeviceVarKind) =>
  kind === 'config'
    ? { device: 'device config variable', fleet: 'application config variable', nameField: 'name' }
    : kind === 'tag'
      ? { device: 'device tag', fleet: 'application tag', nameField: 'tag key' }
      : kind === 'service'
        ? { device: 'device service environment variable', fleet: 'service environment variable', nameField: 'name' }
        : { device: 'device environment variable', fleet: 'application environment variable', nameField: 'name' };

const all = (field: string) => ({ pagination: { page: 1, perPage: 1000 }, sort: { field, order: 'ASC' as const } });

type Transform = (data: any) => any;

const truncate = (value: string, max = 40) => value.slice(0, max) + (value.length > max ? '...' : '');

const ValueCell: React.FC<{
  row: DeviceVarRow;
  kind: DeviceVarKind;
  deviceId: number;
  createTitle: string;
  form: React.ReactElement;
  createTransform?: Transform;
}> = ({ row, kind, deviceId, createTitle, form, createTransform }) => {
  const translate = useTranslate();
  const fleetLabel = translate('obui.message.fleet_value', { _: 'Fleet value' });
  if (row.source === 'device') {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <CopyChip title={row.value} label={truncate(row.value)} />
        {row.overridesFleetValue !== undefined ? (
          <Tooltip title={`${fleetLabel}: ${row.overridesFleetValue}`}>
            <Chip label='Overrides fleet' size='small' color='primary' variant='outlined' />
          </Tooltip>
        ) : null}
      </Box>
    );
  }
  const { nameField } = resources(kind);
  const record: Record<string, unknown> = { device: deviceId, [nameField]: row.name };
  if (kind === 'service') record['service install'] = row.serviceInstallId;
  return (
    <Tooltip title={`${fleetLabel}: ${row.value}`}>
      <span>
        <CreateDialogButton
          title={createTitle}
          form={form}
          record={record}
          transform={createTransform}
          label={translate('obui.action.override', { _: 'Override' })}
          icon={null}
          variant='outlined'
        />
      </span>
    </Tooltip>
  );
};

const RowActions: React.FC<{
  row: DeviceVarRow;
  editTitle: string;
  form: React.ReactElement;
  editTransform?: Transform;
}> = ({ row, editTitle, form, editTransform }) =>
  row.source === 'device' ? (
    // the underlying device variable record, so edit/delete act on the real id
    <RecordContextProvider value={{ id: row.recordId }}>
      <Toolbar sx={{ background: 'none', p: 0, minHeight: 0, whiteSpace: 'nowrap' }}>
        <EditDialogButton title={editTitle} form={form} transform={editTransform} />
        <RowDeleteButton redirect={false} />
      </Toolbar>
    </RecordContextProvider>
  ) : null;

/** Own + inherited rows of one device for one kind. */
const useDeviceRows = (kind: DeviceVarKind, deviceId: number, fleetId: number) => {
  const { device: deviceResource, fleet: fleetResource, nameField } = resources(kind);
  const isService = kind === 'service';

  // env / config / tag: device records by device, fleet records by fleet
  const deviceVars = useGetList(
    deviceResource,
    { ...all(nameField), filter: { device: deviceId } },
    { enabled: !isService && deviceId > 0 },
  );
  const fleetVars = useGetList(
    fleetResource,
    { ...all(nameField), filter: { application: fleetId } },
    { enabled: !isService && fleetId > 0 },
  );

  // service variables: by the device's service installs and their services
  const installs = useGetList(
    'service install',
    { ...all('id'), filter: { device: deviceId } },
    { enabled: isService && deviceId > 0 },
  );
  const installIds = (installs.data ?? []).map((si) => Number(si.id));
  const serviceIds = [
    ...new Set((installs.data ?? []).map((si) => refId(si['installs-service'])).filter((id) => id != null)),
  ] as number[];
  const services = useGetMany('service', { ids: serviceIds }, { enabled: isService && serviceIds.length > 0 });
  const deviceServiceVars = useGetList(
    deviceResource,
    { ...all('name'), filter: { 'service install@in': installIds } },
    { enabled: isService && installIds.length > 0 },
  );
  const serviceVars = useGetList(
    fleetResource,
    { ...all('name'), filter: { 'service@in': serviceIds } },
    { enabled: isService && serviceIds.length > 0 },
  );

  const rows = React.useMemo(
    () =>
      isService
        ? mergeDeviceAndServiceVars(
            (deviceServiceVars.data ?? []) as any[],
            (serviceVars.data ?? []) as any[],
            (installs.data ?? []) as any[],
            (services.data ?? []) as any[],
          )
        : mergeDeviceAndFleetVars((deviceVars.data ?? []) as any[], (fleetVars.data ?? []) as any[], nameField),
    [
      isService,
      nameField,
      deviceVars.data,
      fleetVars.data,
      deviceServiceVars.data,
      serviceVars.data,
      installs.data,
      services.data,
    ],
  );
  const isPending = isService
    ? installs.isPending || (installIds.length > 0 && (deviceServiceVars.isPending || serviceVars.isPending))
    : deviceVars.isPending || fleetVars.isPending;
  return { rows, isPending };
};

export const DeviceVarsWithFleet: React.FC<{
  kind: DeviceVarKind;
  form: React.ReactElement;
  /** create form, if it differs from the edit form (service variables) */
  createForm?: React.ReactElement;
  createTitle: string;
  editTitle: string;
  createTransform?: Transform;
  editTransform?: Transform;
}> = ({ kind, form, createForm = form, createTitle, editTitle, createTransform, editTransform }) => {
  const device = useRecordContext<Record<string, any>>();
  const deviceId = Number(device?.id);
  const fleetId = Number(refId(device?.['belongs to-application']));
  const { device: deviceResource } = resources(kind);
  const { rows, isPending } = useDeviceRows(kind, deviceId, fleetId);

  const listContext = useList({
    data: rows,
    isPending,
    perPage: 25,
    resource: deviceResource,
  });

  if (!device) return null;

  return (
    <ResourceContextProvider value={deviceResource}>
      <ListContextProvider value={listContext}>
        <TopToolbar>
          <CreateDialogButton
            title={createTitle}
            form={createForm}
            record={{ device: deviceId }}
            transform={createTransform}
          />
          <ExportButton />
        </TopToolbar>
        <Box sx={{ overflowX: 'auto' }}>
          <Datagrid size='medium' rowClick={false} bulkActionButtons={false}>
            {kind === 'service' ? <TextField label='Service' source='serviceName' /> : null}
            <TextField label='Name' source='name' />
            <FunctionField
              label='Value'
              source='value'
              render={(row: DeviceVarRow) => (
                <ValueCell
                  row={row}
                  kind={kind}
                  deviceId={deviceId}
                  createTitle={createTitle}
                  form={createForm}
                  createTransform={createTransform}
                />
              )}
            />
            <FunctionField
              label=''
              render={(row: DeviceVarRow) => (
                <RowActions row={row} editTitle={editTitle} form={form} editTransform={editTransform} />
              )}
            />
          </Datagrid>
          <Pagination rowsPerPageOptions={[25, 50, 100]} />
        </Box>
      </ListContextProvider>
    </ResourceContextProvider>
  );
};

export default DeviceVarsWithFleet;
