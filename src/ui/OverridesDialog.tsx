import * as React from 'react';
import {
  ExportButton,
  FunctionField,
  Link,
  Pagination,
  RecordContextProvider,
  SearchInput,
  TextField,
  Toolbar,
  useDataProvider,
  useListContext,
  useNotify,
  useRecordContext,
  useRefresh,
} from 'react-admin';
import { Button, Chip, DialogContent } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import { ActionMenuItem } from './ActionMenu';
import { Dialog, DialogTitle } from './AppDialog';
import { ConfirmationDialog } from './ConfirmationDialog';
import CopyChip from './CopyChip';
import { Datagrid } from './emptyAwareList';
import { EditDialogButton } from './FormDialog';
import MergedList from './MergedList';
import { DeviceConfigVarForm } from '../components/deviceConfigVar';
import { DeviceEnvVarForm } from '../components/deviceEnvVar';
import { DeviceServiceVarEditForm } from '../components/deviceServiceVar';
import { DeviceTagForm } from '../components/deviceTag';
import { useModifyDeviceServiceVar } from '../lib/deviceServiceVar';
import {
  deleteOverrideMessage,
  deleteOverrides,
  deleteOverridesMessage,
  hasServiceColumn,
  overrideSources,
  type FleetVarKind,
  type OverrideRow,
} from '../lib/varOverrides';

const editForms: Record<string, { title: string; form: React.ReactElement }> = {
  'device environment variable': { title: 'Edit Device Environment Var', form: <DeviceEnvVarForm /> },
  'device config variable': { title: 'Edit Device Config Var', form: <DeviceConfigVarForm /> },
  'device service environment variable': { title: 'Edit Device Service Var', form: <DeviceServiceVarEditForm /> },
  'device tag': { title: 'Edit Device Tag', form: <DeviceTagForm /> },
};

/** The confirmation of a delete button; deletes the overrides and refreshes everything showing them. */
const DeleteConfirmation: React.FC<{
  ids: string[];
  content: string;
  open: boolean;
  onClose: () => void;
}> = ({ ids, content, open, onClose }) => {
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const refresh = useRefresh();
  const { selectedIds = [], onSelect } = useListContext();

  const onConfirm = async () => {
    try {
      await deleteOverrides(dataProvider, ids);
      onSelect(selectedIds.filter((id) => !ids.includes(String(id))));
      notify(ids.length === 1 ? 'Override deleted' : `${ids.length} overrides deleted`, { type: 'success' });
    } catch (error) {
      notify(`Could not delete: ${(error as Error)?.message ?? error}`, { type: 'error' });
    } finally {
      // also after an error: some of them may be gone
      refresh();
    }
  };

  return (
    <ConfirmationDialog
      open={open}
      title={ids.length === 1 ? 'Delete override?' : `Delete ${ids.length} overrides?`}
      content={content}
      confirmButtonText='Delete'
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
};

const DeleteSelectedOverrides: React.FC<{ kind: FleetVarKind; disabled?: boolean }> = ({ kind, disabled }) => {
  const { selectedIds = [] } = useListContext();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <ActionMenuItem label='Delete' icon={<DeleteIcon />} danger disabled={disabled} onClick={() => setOpen(true)} />
      <DeleteConfirmation
        ids={selectedIds.map(String)}
        content={deleteOverridesMessage(selectedIds.length, kind)}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
};

const OverrideRowActions: React.FC<{ kind: FleetVarKind }> = ({ kind }) => {
  const row = useRecordContext<OverrideRow>();
  const modifyDeviceServiceVar = useModifyDeviceServiceVar();
  const [confirming, setConfirming] = React.useState(false);
  if (!row) return null;
  const { resource, id } = row.override;
  return (
    <Toolbar>
      {/* the device-level record behind the row */}
      <RecordContextProvider value={{ id }}>
        <EditDialogButton
          resource={resource}
          {...editForms[resource]}
          transform={resource === 'device service environment variable' ? modifyDeviceServiceVar : undefined}
        />
      </RecordContextProvider>
      <Button
        size='small'
        variant='outlined'
        color='error'
        aria-label='delete'
        sx={{ minWidth: 0 }}
        onClick={() => setConfirming(true)}
      >
        <DeleteIcon fontSize='small' />
      </Button>
      <DeleteConfirmation
        ids={[row.id]}
        content={deleteOverrideMessage(row.override, kind)}
        open={confirming}
        onClose={() => setConfirming(false)}
      />
    </Toolbar>
  );
};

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
  const searchFields = ['device name', 'device uuid', ...(withServices ? ['service name'] : []), 'name', 'value'];
  return (
    <Dialog open={open} onClose={onClose} maxWidth='lg' fullWidth onClick={(event) => event.stopPropagation()}>
      <DialogTitle>
        Overrides of{' '}
        {name ? (
          <Chip label={name} size='small' sx={{ fontFamily: 'monospace', fontSize: 16 }} />
        ) : kind === 'tag' ? (
          'fleet tags'
        ) : (
          'fleet variables'
        )}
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
          bulkActions={<DeleteSelectedOverrides kind={kind} />}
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
            <TextField label={kind === 'tag' ? 'Tag key' : 'Name'} source='name' />
            <FunctionField
              label='Value'
              source='value'
              render={({ value }: OverrideRow) => (
                <CopyChip title={value} label={value.slice(0, 40) + (value.length > 40 ? '...' : '')} />
              )}
            />
            <OverrideRowActions kind={kind} />
          </Datagrid>
        </MergedList>
      </DialogContent>
    </Dialog>
  );
};
