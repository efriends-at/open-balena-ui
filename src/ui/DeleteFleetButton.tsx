import DeleteIcon from '@mui/icons-material/Delete';
import { Button, ButtonProps } from '@mui/material';
import React, { useState } from 'react';
import { Identifier, useNotify, useRecordContext, useRedirect } from 'react-admin';
import { useDeleteFleet, useDeleteFleetBulk } from '../lib/fleet';
import { ConfirmationDialog } from './ConfirmationDialog';
import { t } from '../i18n';

interface DeleteFleetButtonProps {
  /** disabled without a selection (list toolbars) */
  disabled?: boolean;
  selectedIds?: Identifier[];
  redirect?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  sx?: ButtonProps['sx'];
  children?: React.ReactNode;
}

export const DeleteFleetButton: React.FC<DeleteFleetButtonProps> = ({
  disabled: disabledProp = false,
  selectedIds,
  redirect: redirectTo = 'list',
  variant = 'contained',
  size,
  sx,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const notify = useNotify();
  const redirect = useRedirect();
  const deleteFleet = useDeleteFleet();
  const deleteFleetBulk = useDeleteFleetBulk();
  const record = useRecordContext<Record<string, unknown>>();

  const handleSubmit = async () => {
    try {
      if (selectedIds?.length) {
        await deleteFleetBulk(selectedIds);
      } else {
        await deleteFleet(record);
      }
      notify(t('Fleet(s) successfully deleted'), { type: 'success' });
      redirect(redirectTo, 'application');
    } catch (error) {
      const message = error instanceof Error ? error.message : t('Unknown error');
      notify(t('Failed to delete fleet(s): %{error}', { error: message }), { type: 'error' });
    }
    setOpen(false);
  };

  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        disabled={disabledProp}
        variant={variant}
        color='error'
        startIcon={<DeleteIcon />}
        size={size}
        sx={sx}
      >
        {children}
      </Button>

      <ConfirmationDialog
        open={open}
        title={t('Delete Fleet(s)')}
        content={t('Note: this action will be irreversible')}
        onConfirm={handleSubmit}
        onClose={() => setOpen(false)}
        confirmButtonText={t('Delete')}
      />
    </>
  );
};

export default DeleteFleetButton;
