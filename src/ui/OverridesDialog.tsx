import * as React from 'react';
import { ExportButton, FunctionField, Link, Pagination, SearchInput, TextField } from 'react-admin';
import { Chip, DialogContent } from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import CopyChip from './CopyChip';
import { ValueChip } from './ValueChip';
import { Datagrid } from './emptyAwareList';
import { DeleteSelectedRecords, RecordRowActions } from './MergedRowActions';
import MergedList from './MergedList';
import {
  deleteOverrideMessage,
  deleteOverridesMessage,
  hasServiceColumn,
  overrideSources,
  type FleetVarKind,
} from '../lib/varOverrides';
import type { OverrideRow } from '../lib/overrideRows';
import { t } from '../i18n';
import { richText } from '../i18n/richText';

/** balenaCloud-style "Overrides of NAME": every device (and device+service) override in the fleet. */
export const OverridesDialog: React.FC<{
  kind: FleetVarKind;
  fleetId: number;
  /** kind 'service': the fleet service whose variable is overridden */
  serviceId?: number;
  name?: string;
  open: boolean;
  onClose: () => void;
}> = ({ kind, fleetId, serviceId, name, open, onClose }) => {
  const withServices = hasServiceColumn(kind);
  const searchFields = [
    'device name',
    'device uuid',
    ...(withServices ? ['service name'] : []),
    'name',
    'fleet value',
    'device value',
  ];
  return (
    <Dialog open={open} onClose={onClose} maxWidth='lg' fullWidth onClick={(event) => event.stopPropagation()}>
      <DialogTitle>
        {name
          ? richText('Overrides of %{name}', {
              name: <Chip label={name} size='small' sx={{ fontFamily: 'monospace', fontSize: 16 }} />,
            })
          : kind === 'tag'
            ? t('Overrides of fleet tags')
            : t('Overrides of fleet variables')}
      </DialogTitle>
      <DialogContent>
        <MergedList
          resource={overrideSources(kind)[0].resource}
          settingsKey={`overrides.${kind}`}
          meta={{ overrides: { kind, fleetId, name, serviceId } }}
          sort={{ field: 'device name', order: 'ASC' }}
          perPage={100}
          pagination={<Pagination rowsPerPageOptions={[25, 100, 250]} />}
          filters={[<SearchInput key='search' source={`#${searchFields.join(',')}@ilike`} alwaysOn />]}
          actions={<ExportButton />}
          bulkActions={
            <DeleteSelectedRecords noun='override' content={(count) => deleteOverridesMessage(count, kind)} />
          }
        >
          <Datagrid size='medium' rowClick={false}>
            <FunctionField
              label='Device name'
              source='device name'
              render={({ 'override': { deviceId }, 'device name': deviceName }: OverrideRow) => (
                <Link to={`/device/${deviceId}/show`} onClick={onClose}>
                  {deviceName}
                </Link>
              )}
            />
            <FunctionField
              label='Device UUID'
              source='device uuid'
              render={({ 'device uuid': uuid }: OverrideRow) => <CopyChip title={uuid} label={uuid.slice(0, 7)} />}
            />
            {withServices ? (
              <FunctionField
                label='Service name'
                source='service name'
                render={(row: OverrideRow) => (
                  <Chip
                    label={row['service name']}
                    size='small'
                    color={row.override.serviceName ? 'default' : 'warning'}
                  />
                )}
              />
            ) : null}
            {/* of one variable: its name is the dialog's title (and still in "Manage columns") */}
            {name ? null : <TextField label={kind === 'tag' ? 'Tag key' : 'Name'} source='name' />}
            <FunctionField
              label='Fleet Value'
              source='fleet value'
              render={(row: OverrideRow) => <ValueChip value={row['fleet value']} />}
            />
            <FunctionField
              label='Device Value'
              source='device value'
              render={(row: OverrideRow) => <ValueChip value={row['device value']} />}
            />
            <RecordRowActions<OverrideRow>
              recordOf={(row) => row.override}
              noun='override'
              content={(row) => deleteOverrideMessage(row.override, kind)}
            />
          </Datagrid>
        </MergedList>
      </DialogContent>
    </Dialog>
  );
};
