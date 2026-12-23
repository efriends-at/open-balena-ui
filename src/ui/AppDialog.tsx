import CloseIcon from '@mui/icons-material/Close';
import { Box, IconButton, Dialog as MuiDialog, DialogTitle as MuiDialogTitle } from '@mui/material';
import type { DialogProps, DialogTitleProps as MuiDialogTitleProps } from '@mui/material';
import * as React from 'react';
import { t } from '../i18n';

/**
 * The app's dialogs: use these instead of MUI's Dialog/DialogTitle (a test checks it). Every title
 * gets the close X on the right. The X closes the dialog the way Escape does, and is disabled while
 * the dialog cannot be closed: pass `onClose={busy ? undefined : close}` to the Dialog, as for Escape.
 */

const DialogCloseContext = React.createContext<{ close?: () => void } | null>(null);

export const Dialog: React.FC<DialogProps> = ({ onClose, ...props }) => {
  const value = React.useMemo(() => ({ close: onClose ? () => onClose({}, 'escapeKeyDown') : undefined }), [onClose]);
  return (
    <DialogCloseContext.Provider value={value}>
      <MuiDialog onClose={onClose} {...props} />
    </DialogCloseContext.Provider>
  );
};

export interface DialogTitleProps extends MuiDialogTitleProps {
  /** Buttons shown before the close X (e.g. a download button). */
  actions?: React.ReactNode;
}

export const DialogTitle: React.FC<DialogTitleProps> = ({ children, actions, sx, ...props }) => {
  const context = React.useContext(DialogCloseContext);
  return (
    <MuiDialogTitle
      sx={[{ display: 'flex', alignItems: 'center', gap: 1 }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...props}
    >
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1 }}>{children}</Box>
      {actions}
      {context ? (
        <IconButton aria-label={t('Close')} onClick={context.close} disabled={!context.close} sx={{ mr: -1 }}>
          <CloseIcon />
        </IconButton>
      ) : null}
    </MuiDialogTitle>
  );
};
