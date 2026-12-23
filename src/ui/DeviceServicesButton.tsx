import React from 'react';
import { Button, DialogContent, ButtonProps } from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import ListIcon from '@mui/icons-material/List';
import Tooltip from '@mui/material/Tooltip';
import DeviceServices from './DeviceServices';
import { PanelColumn } from './Panel';
import { t } from '../i18n';

export const DeviceServicesButton: React.FC<ButtonProps & { label?: string; device: any }> = ({
  label,
  device,
  ...props
}) => {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Tooltip title={t('Device Services')}>
        <Button aria-label={t('Services')} onClick={() => setOpen(true)} startIcon={<ListIcon />} {...props}>
          {label}
        </Button>
      </Tooltip>
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby='form-dialog-title'>
        <DialogTitle id='form-dialog-title'>{t('Device Services')}</DialogTitle>
        <DialogContent>
          <PanelColumn>
            <DeviceServices device={device} />
          </PanelColumn>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default DeviceServicesButton;
