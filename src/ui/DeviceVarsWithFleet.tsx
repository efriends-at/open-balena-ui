import * as React from 'react';
import { FunctionField, Link, SearchInput, TextField, Toolbar, useRecordContext, useTranslate } from 'react-admin';
import { Box, Chip, Tooltip } from '@mui/material';
import { RowDeleteButton } from './RowActions';
import { Datagrid } from './emptyAwareList';
import MergedList from './MergedList';
import CopyChip from './CopyChip';
import { CreateDialogButton, DialogListActions, EditDialogButton } from './FormDialog';
import { deviceResource, fleetVarPath, type DeviceVarRow } from '../lib/deviceVarRows';
import { fleetResource, refId, type FleetVarKind } from '../lib/varOverrides';

// Device page "Config / Env / Service Vars" and "Tags": the regular list (search, filter, columns,
// selection, bulk delete, export) over the device's own records plus the inherited fleet records
// (like balenaCloud; merged by the data provider, see lib/deviceVarRows). Inherited rows cannot be
// selected; they show an "Override" button that opens the create popup prefilled with the device and
// the name. Own rows that replace a fleet value show an "Overrides fleet" chip linking to it.

type Transform = (data: any) => any;

const truncate = (value: string, max = 40) => value.slice(0, max) + (value.length > max ? '...' : '');

const isOwnRow = (row: unknown) => (row as DeviceVarRow).source === 'device';

const ValueCell: React.FC<{
  row: DeviceVarRow;
  kind: FleetVarKind;
  deviceId: number;
  fleetId: number;
  createTitle: string;
  form: React.ReactElement;
  createTransform?: Transform;
}> = ({ row, kind, deviceId, fleetId, createTitle, form, createTransform }) => {
  const translate = useTranslate();
  const fleetLabel = translate('obui.message.fleet_value', { _: 'Fleet value' });
  if (isOwnRow(row)) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <CopyChip title={row.value} label={truncate(row.value)} />
        {row['fleet value'] !== undefined ? (
          <Tooltip title={`${fleetLabel}: ${row['fleet value']}`}>
            <Chip
              label='Overrides fleet'
              size='small'
              color='primary'
              variant='outlined'
              clickable
              component={Link}
              to={fleetVarPath(kind, fleetId, row)}
            />
          </Tooltip>
        ) : null}
      </Box>
    );
  }
  const record: Record<string, unknown> = { device: deviceId, [fleetResource(kind).nameField]: row.name };
  if (kind === 'service') record['service install'] = row.ref?.serviceInstallId;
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

const OwnRowActions: React.FC<React.PropsWithChildren> = ({ children }) =>
  isOwnRow(useRecordContext() ?? {}) ? <Toolbar>{children}</Toolbar> : null;

export const DeviceVarsWithFleet: React.FC<{
  kind: FleetVarKind;
  form: React.ReactElement;
  /** create form, if it differs from the edit form (service variables) */
  createForm?: React.ReactElement;
  createTitle: string;
  editTitle: string;
  createTransform?: Transform;
  editTransform?: Transform;
}> = ({ kind, form, createForm = form, createTitle, editTitle, createTransform, editTransform }) => {
  const device = useRecordContext<Record<string, any>>();
  if (!device) return null;
  const deviceId = Number(device.id);
  const fleetId = Number(refId(device['belongs to-application']));
  const isService = kind === 'service';

  return (
    <MergedList
      resource={deviceResource(kind)}
      settingsKey={`device vars.${kind}`}
      meta={{ deviceVars: { kind, deviceId, fleetId } }}
      sort={{ field: 'name', order: 'ASC' }}
      perPage={25}
      filters={[<SearchInput key='search' source={`#name,value${isService ? ',service name' : ''}@ilike`} alwaysOn />]}
      actions={
        <DialogListActions
          title={createTitle}
          form={createForm}
          record={{ device: deviceId }}
          transform={createTransform}
        />
      }
    >
      <Datagrid size='medium' rowClick={false} isRowSelectable={isOwnRow}>
        <TextField label='Name' source='name' />
        {isService ? <TextField label='Service' source='service name' /> : null}
        <FunctionField
          label='Value'
          source='value'
          render={(row: DeviceVarRow) => (
            <ValueCell
              row={row}
              kind={kind}
              deviceId={deviceId}
              fleetId={fleetId}
              createTitle={createTitle}
              form={createForm}
              createTransform={createTransform}
            />
          )}
        />
        <OwnRowActions>
          <EditDialogButton title={editTitle} form={form} transform={editTransform} />
          <RowDeleteButton redirect={false} />
        </OwnRowActions>
      </Datagrid>
    </MergedList>
  );
};

export default DeviceVarsWithFleet;
