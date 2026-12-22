import * as React from 'react';
import {
  RecordContextProvider,
  Toolbar,
  useDataProvider,
  useListContext,
  useNotify,
  useRecordContext,
  useRefresh,
  type RaRecord,
} from 'react-admin';
import { Button } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import { ActionMenuItem } from './ActionMenu';
import { ConfirmationDialog } from './ConfirmationDialog';
import { EditDialogButton } from './FormDialog';
import { DeviceConfigVarForm } from '../components/deviceConfigVar';
import { DeviceEnvVarForm } from '../components/deviceEnvVar';
import { DeviceServiceVarEditForm } from '../components/deviceServiceVar';
import { DeviceTagForm } from '../components/deviceTag';
import { useModifyDeviceServiceVar } from '../lib/deviceServiceVar';
import { deleteOverrides } from '../lib/varOverrides';

// Edit and delete for lists merged from several resources (MergedList). A row's id is
// `<resource>:<id>` of the record behind it, so a selection can span the resources.

/** The edit popup by the record's resource. */
export type EditForms = Record<string, { title: string; form: React.ReactElement }>;

const deviceEditForms: EditForms = {
  'device environment variable': { title: 'Edit Device Environment Var', form: <DeviceEnvVarForm /> },
  'device config variable': { title: 'Edit Device Config Var', form: <DeviceConfigVarForm /> },
  'device service environment variable': { title: 'Edit Device Service Var', form: <DeviceServiceVarEditForm /> },
  'device tag': { title: 'Edit Device Tag', form: <DeviceTagForm /> },
};

/** The confirmation of a delete button; deletes the records and refreshes everything showing them. */
const DeleteConfirmation: React.FC<{
  ids: string[];
  /** what is deleted, e.g. "override" */
  noun: string;
  content: string;
  open: boolean;
  onClose: () => void;
}> = ({ ids, noun, content, open, onClose }) => {
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const refresh = useRefresh();
  const { selectedIds = [], onSelect } = useListContext();

  const onConfirm = async () => {
    try {
      await deleteOverrides(dataProvider, ids);
      onSelect(selectedIds.filter((id) => !ids.includes(String(id))));
      notify(ids.length === 1 ? `1 ${noun} deleted` : `${ids.length} ${noun}s deleted`, { type: 'success' });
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
      title={ids.length === 1 ? `Delete ${noun}?` : `Delete ${ids.length} ${noun}s?`}
      content={content}
      confirmButtonText='Delete'
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
};

/** The list's "Delete" action for the selected rows. */
export const DeleteSelectedRecords: React.FC<{
  noun: string;
  content: (count: number) => string;
  disabled?: boolean;
}> = ({ noun, content, disabled }) => {
  const { selectedIds = [] } = useListContext();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <ActionMenuItem label='Delete' icon={<DeleteIcon />} danger disabled={disabled} onClick={() => setOpen(true)} />
      <DeleteConfirmation
        ids={selectedIds.map(String)}
        noun={noun}
        content={content(selectedIds.length)}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
};

/** Edit and delete buttons of a row. */
export const RecordRowActions = <Row extends RaRecord>({
  recordOf,
  editForms = deviceEditForms,
  noun,
  content,
}: {
  /** the record behind the row; undefined: the row has no buttons */
  recordOf: (row: Row) => { resource: string; id: number } | undefined;
  /** default: of a device's records */
  editForms?: EditForms;
  noun: string;
  content: (row: Row) => string;
}) => {
  const row = useRecordContext<Row>();
  const modifyDeviceServiceVar = useModifyDeviceServiceVar();
  const [confirming, setConfirming] = React.useState(false);
  const record = row && recordOf(row);
  if (!record) return null;
  const { resource, id } = record;
  return (
    <Toolbar>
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
        ids={[String(row.id)]}
        noun={noun}
        content={content(row)}
        open={confirming}
        onClose={() => setConfirming(false)}
      />
    </Toolbar>
  );
};
