import DeleteIcon from '@mui/icons-material/Delete';
import { Button, ButtonProps } from '@mui/material';
import React, { useState } from 'react';
import { Identifier, useNotify, useRecordContext, useRedirect } from 'react-admin';
import { useDeleteUser, useDeleteUserBulk } from '../lib/user';
import { ConfirmationDialog } from './ConfirmationDialog';
import { t } from '../i18n';

export interface DeleteUserButtonProps {
  /** disabled without a selection (list toolbars) */
  disabled?: boolean;
  selectedIds?: Identifier[];
  redirect?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  sx?: ButtonProps['sx'];
  children?: React.ReactNode;
}

export const DeleteUserButton: React.FC<DeleteUserButtonProps> = ({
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
  const deleteUser = useDeleteUser();
  const deleteUserBulk = useDeleteUserBulk();
  const record = useRecordContext<Record<string, unknown>>();

  const handleSubmit = async () => {
    try {
      if (selectedIds?.length) {
        await deleteUserBulk(selectedIds);
      } else {
        await deleteUser(record);
      }
      notify(t('User(s) successfully deleted'), { type: 'success' });
      redirect(redirectTo);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('Unknown error');
      notify(t('Failed to delete user(s): %{error}', { error: message }), { type: 'error' });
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
        title={t('Delete User(s)')}
        content={t('Note: this action will be irreversible')}
        onConfirm={handleSubmit}
        onClose={() => setOpen(false)}
        confirmButtonText={t('Delete')}
      />
    </>
  );
};

export default DeleteUserButton;
