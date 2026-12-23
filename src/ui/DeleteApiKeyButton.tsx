import DeleteIcon from '@mui/icons-material/Delete';
import { Button, ButtonProps } from '@mui/material';
import React, { useState } from 'react';
import { Identifier, useNotify, useRecordContext, useUnselectAll, useRefresh } from 'react-admin';
import { useDeleteApiKey, useDeleteApiKeyBulk } from '../lib/apiKey';
import { ConfirmationDialog } from './ConfirmationDialog';
import { t } from '../i18n';

interface DeleteApiKeyButtonProps {
  /** disabled without a selection (list toolbars) */
  disabled?: boolean;
  selectedIds?: Identifier[];
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  sx?: ButtonProps['sx'];
  children?: React.ReactNode;
}

export const DeleteApiKeyButton: React.FC<DeleteApiKeyButtonProps> = ({
  disabled: disabledProp = false,
  selectedIds,
  variant = 'contained',
  size,
  sx,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const notify = useNotify();
  const refresh = useRefresh();
  const unselectAll = useUnselectAll('api key');
  const deleteApiKey = useDeleteApiKey();
  const deleteApiKeyBulk = useDeleteApiKeyBulk();
  const record = useRecordContext<Record<string, unknown>>();

  const handleSubmit = async () => {
    try {
      if (selectedIds?.length) {
        await deleteApiKeyBulk(selectedIds);
        unselectAll();
      } else {
        await deleteApiKey(record);
      }
      notify(t('API Key(s) successfully deleted'), { type: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : t('Unknown error');
      notify(t('Failed to delete API Key(s): %{error}', { error: message }), { type: 'error' });
    }
    setOpen(false);
    refresh();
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
        title={t('Delete API Key(s)')}
        content={t('Note: this action will be irreversible')}
        onConfirm={handleSubmit}
        onClose={() => setOpen(false)}
        confirmButtonText={t('Delete')}
      />
    </>
  );
};

export default DeleteApiKeyButton;
