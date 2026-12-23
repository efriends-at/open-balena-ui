import { Box, Button, CircularProgress, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import React, { useState } from 'react';
import { t } from '../i18n';

export interface ConfirmationDialogProps {
  open?: boolean;
  title: React.ReactNode;
  content: React.ReactNode;
  onClose?: () => void;
  onConfirm?: () => Promise<void> | void;
  confirmButtonText?: React.ReactNode;
}

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  open = true,
  title,
  content,
  onClose,
  onConfirm,
  confirmButtonText,
}) => {
  const [isLoading, setIsLoading] = useState(false);

  return (
    <Dialog open={open} onClose={isLoading ? undefined : onClose}>
      <DialogTitle>{title}</DialogTitle>

      <DialogContent>
        <DialogContentText>{content}</DialogContentText>
      </DialogContent>

      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={isLoading}>
          {t('Cancel')}
        </Button>

        <Button
          variant='contained'
          disabled={isLoading}
          onClick={async () => {
            try {
              setIsLoading(true);
              await onConfirm?.();
            } finally {
              onClose?.();
              setIsLoading(false);
            }
          }}
        >
          {isLoading ? <CircularProgress size={24} sx={{ color: 'white' }} /> : confirmButtonText || t('Confirm')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
