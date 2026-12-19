import React from 'react';
import { Button, DialogContent, ButtonProps } from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import ListIcon from '@mui/icons-material/List';
import Tooltip from '@mui/material/Tooltip';
import DeviceServices from './DeviceServices';

export const DeviceServicesButton: React.FC<ButtonProps & { label?: string; device: any }> = ({
  label,
  device,
  ...props
}) => {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Tooltip title='Device Services'>
        <Button aria-label='services' onClick={() => setOpen(true)} {...props}>
          <ListIcon fontSize='small' />
          {label ? <span style={{ paddingLeft: '4px' }}>{label}</span> : ''}
        </Button>
      </Tooltip>
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby='form-dialog-title'>
        <DialogTitle id='form-dialog-title'>Device Services</DialogTitle>
        <DialogContent>
          <DeviceServices device={device} />
        </DialogContent>
      </Dialog>
    </>
  );
};

export default DeviceServicesButton;
