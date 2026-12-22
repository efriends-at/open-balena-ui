import DeleteIcon from '@mui/icons-material/Delete';
import { Button, ButtonProps, Tooltip } from '@mui/material';
import React, { useState } from 'react';
import { Identifier, useNotify, useRecordContext, useRefresh } from 'react-admin';
import { useDeleteDevice, useDeleteDeviceBulk } from '../lib/device';
import { ConfirmationDialog } from './ConfirmationDialog';

export interface DeleteDeviceButtonProps {
  /** disabled without a selection (list toolbars) */
  disabled?: boolean;
  /** delete these devices; without it: the surrounding record */
  selectedIds?: Identifier[];
  onDeleted?: () => void;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  sx?: ButtonProps['sx'];
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

export const DeleteDeviceButton: React.FC<DeleteDeviceButtonProps> = ({
  disabled: disabledProp = false,
  selectedIds,
  onDeleted,
  variant = 'contained',
  size,
  sx,
  style,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const notify = useNotify();
  const refresh = useRefresh();
  const deleteDevice = useDeleteDevice();
  const deleteDeviceBulk = useDeleteDeviceBulk();
  const record = useRecordContext<Record<string, unknown>>();

  const handleSubmit = async () => {
    try {
      // never fall back to the record without a selection: around a list it can be another resource's
      if (selectedIds) await deleteDeviceBulk(selectedIds);
      else await deleteDevice(record);
      onDeleted?.();
      notify('Device(s) successfully deleted', { type: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      notify(`Failed to delete device(s): ${message}`, { type: 'error' });
    }
    setOpen(false);
    refresh();
  };

  return (
    <>
      <Tooltip title='Delete'>
        <Button
          onClick={() => setOpen(true)}
          disabled={disabledProp}
          variant={variant}
          color='error'
          startIcon={<DeleteIcon />}
          size={size}
          sx={sx}
          style={style}
        >
          {children}
        </Button>
      </Tooltip>

      <ConfirmationDialog
        open={open}
        title='Delete Device(s)'
        content='Note: this action will be irreversible'
        onConfirm={handleSubmit}
        onClose={() => setOpen(false)}
        confirmButtonText='Delete'
      />
    </>
  );
};

export default DeleteDeviceButton;
