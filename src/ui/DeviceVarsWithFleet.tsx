import * as React from 'react';
import { FunctionField, Link, SearchInput, TextField, useRecordContext, useTranslate } from 'react-admin';
import { Box, Chip } from '@mui/material';
import { Datagrid } from './emptyAwareList';
import MergedList from './MergedList';
import { ValueChip } from './ValueChip';
import { CreateDialogButton, DialogListActions } from './FormDialog';
import { DeleteSelectedRecords, RecordRowActions } from './MergedRowActions';
import { deviceResource, fleetVarPath, type DeviceVarKind, type DeviceVarRow } from '../lib/deviceVarRows';
import {
  deleteOverrideMessage,
  deleteOverridesMessage,
  fleetResource,
  hasServiceColumn,
  refId,
} from '../lib/varOverrides';

// Device page "Config Vars", "Env Vars" and "Tags": the regular list (search, filter, columns,
// selection, bulk delete, export) over the device's own records plus the inherited fleet records
// (like balenaCloud; merged by the data provider, see lib/deviceVarRows). Inherited rows cannot be
// selected; they show an "Override" button that opens the create popup prefilled with the device,
// the name and the service. The fleet's and the device's value are two columns; own rows that replace
// a fleet value show an "Overrides fleet" chip linking to it.

/** The popup for a new record (what the create button and "Override" have in common). */
type CreateProps = Pick<React.ComponentProps<typeof CreateDialogButton>, 'title' | 'form' | 'resource' | 'transform'>;

const isOwnRow = (row: unknown) => (row as DeviceVarRow).source === 'device';

const DeviceValueCell: React.FC<{ row: DeviceVarRow; deviceId: number; fleetId: number; create: CreateProps }> = ({
  row,
  deviceId,
  fleetId,
  create,
}) => {
  const translate = useTranslate();
  if (isOwnRow(row)) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ValueChip value={row['device value']} />
        {row['fleet value'] !== undefined ? (
          <Chip
            label='Overrides fleet'
            size='small'
            color='primary'
            variant='outlined'
            clickable
            component={Link}
            to={fleetVarPath(fleetId, row)}
          />
        ) : null}
      </Box>
    );
  }
  const { kind, serviceInstallId } = row.ref;
  const record: Record<string, unknown> = {
    device: deviceId,
    [fleetResource(kind).nameField]: row.name,
    ...(serviceInstallId != null ? { 'service install': serviceInstallId } : {}),
  };
  return (
    <CreateDialogButton
      {...create}
      record={record}
      label={translate('obui.action.override', { _: 'Override' })}
      icon={null}
      variant='outlined'
    />
  );
};

export const DeviceVarsWithFleet: React.FC<{ kind: DeviceVarKind; create: CreateProps }> = ({ kind, create }) => {
  const device = useRecordContext<Record<string, any>>();
  if (!device) return null;
  const deviceId = Number(device.id);
  const fleetId = Number(refId(device['belongs to-application']));
  const withServices = hasServiceColumn(kind);
  const noun = kind === 'tag' ? 'tag' : 'variable';

  return (
    <MergedList
      resource={deviceResource(kind)}
      settingsKey={`device vars.${kind}`}
      meta={{ deviceVars: { kind, deviceId, fleetId } }}
      sort={{ field: 'name', order: 'ASC' }}
      perPage={25}
      filters={[
        <SearchInput
          key='search'
          source={`#name,device value,fleet value${withServices ? ',service name' : ''}@ilike`}
          alwaysOn
        />,
      ]}
      actions={<DialogListActions {...create} record={{ device: deviceId }} />}
      bulkActions={<DeleteSelectedRecords noun={noun} content={(count) => deleteOverridesMessage(count, kind)} />}
    >
      <Datagrid size='medium' rowClick={false} isRowSelectable={isOwnRow}>
        <TextField label='Name' source='name' />
        {withServices ? <TextField label='Service' source='service name' /> : null}
        <FunctionField
          label='Fleet Value'
          source='fleet value'
          render={(row: DeviceVarRow) => <ValueChip value={row['fleet value']} />}
        />
        <FunctionField
          label='Device Value'
          source='device value'
          render={(row: DeviceVarRow) => (
            <DeviceValueCell row={row} deviceId={deviceId} fleetId={fleetId} create={create} />
          )}
        />
        <RecordRowActions<DeviceVarRow>
          recordOf={(row) => (isOwnRow(row) ? row.ref : undefined)}
          noun={noun}
          content={(row) =>
            deleteOverrideMessage(
              {
                name: row.name,
                value: row['device value'] ?? '',
                deviceId,
                deviceName: device['device name'] ?? '',
                serviceName: row.ref.kind === 'service' ? (row['service name'] ?? null) : null,
              },
              kind,
            )
          }
        />
      </Datagrid>
    </MergedList>
  );
};

export default DeviceVarsWithFleet;
