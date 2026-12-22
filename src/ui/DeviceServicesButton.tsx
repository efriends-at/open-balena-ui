import React from 'react';
import { Button, DialogContent, ButtonProps } from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import ListIcon from '@mui/icons-material/List';
import Tooltip from '@mui/material/Tooltip';
import DeviceServices from './DeviceServices';
import { PanelColumn } from './Panel';

export const DeviceServicesButton: React.FC<ButtonProps & { label?: string; device: any }> = ({
  label,
  device,
  ...props
}) => {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Tooltip title='Device Services'>
        <Button aria-label='services' onClick={() => setOpen(true)} startIcon={<ListIcon />} {...props}>
          {label}
        </Button>
      </Tooltip>
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby='form-dialog-title'>
        <DialogTitle id='form-dialog-title'>Device Services</DialogTitle>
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
