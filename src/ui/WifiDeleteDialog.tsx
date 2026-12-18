import React from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography,
} from '@mui/material';
import { useAuthProvider, useNotify } from 'react-admin';
import type { WifiState } from '../lib/deviceWifi';

interface WifiDeleteDialogProps {
  device: { 'uuid': string; 'device name': string };
  onClose: () => void;
}

// "Delete WLAN": reads the device's active WLAN, asks once more (as "Purge data" does), then removes
// the NetworkManager connection on the device.
export const WifiDeleteDialog: React.FC<WifiDeleteDialogProps> = ({ device, onClose }) => {
  const authProvider = useAuthProvider();
  const notify = useNotify();
  const [state, setState] = React.useState<WifiState>();
  const [error, setError] = React.useState<string>();
  const [selected, setSelected] = React.useState<string>();
  const [deleting, setDeleting] = React.useState(false);

  const request = React.useCallback(
    async (body: Record<string, unknown>, signal?: AbortSignal) => {
      const jwt = authProvider?.getSession?.()?.jwt;
      if (!jwt) throw new Error('No valid session');
      const response = await fetch('/remote/wifi', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceUuid: device.uuid, ...body }),
        signal,
      });
      const result = (await response.json().catch(() => undefined)) as Record<string, unknown> | undefined;
      if (!response.ok) throw new Error((result?.message as string) ?? `${response.status} ${response.statusText}`);
      return result;
    },
    [authProvider, device.uuid],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    request({ action: 'list' }, controller.signal)
      .then((result) => {
        const wifi = result as unknown as WifiState;
        setState(wifi);
        setSelected(wifi.active[0]?.uuid);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [request]);

  const connection = state?.active.find((wifi) => wifi.uuid === selected);
  const remove = async () => {
    if (!connection) return;
    setDeleting(true);
    try {
      const result = await request({ action: 'delete', connection: connection.uuid });
      notify(
        result?.disconnected
          ? `Deleted WLAN "${connection.name}" on ${device['device name']}; the device dropped the connection`
          : `Deleted WLAN "${connection.name}" on ${device['device name']}`,
        { type: 'success' },
      );
      onClose();
    } catch (failure) {
      notify(`Error: Could not delete the WLAN on ${device['device name']}: ${(failure as Error).message}`, {
        type: 'error',
      });
      setDeleting(false);
    }
  };

  const onlyUplink = !!state && state.otherUplinks.length === 0;

  return (
    <Dialog open onClose={deleting ? undefined : onClose}>
      <DialogTitle>Delete WLAN</DialogTitle>
      <DialogContent>
        {error ? (
          <Alert severity='error'>Could not read the WLAN of the device: {error}</Alert>
        ) : !state ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CircularProgress size={16} />
            <Typography variant='body2'>Reading the active WLAN…</Typography>
          </Box>
        ) : !state.active.length ? (
          <DialogContentText>This device has no active WLAN.</DialogContentText>
        ) : (
          <>
            <DialogContentText>
              Delete the WLAN configuration of this device? It disconnects from the network and forgets its credentials,
              also after a reboot. This cannot be undone.
            </DialogContentText>
            {state.active.length === 1 ? (
              <Typography variant='body2' sx={{ mt: 2 }}>
                <strong>{connection?.name}</strong> on {connection?.device}
              </Typography>
            ) : (
              <RadioGroup value={selected ?? ''} onChange={(event) => setSelected(event.target.value)} sx={{ mt: 1 }}>
                {state.active.map((wifi) => (
                  <FormControlLabel
                    key={wifi.uuid}
                    value={wifi.uuid}
                    control={<Radio size='small' />}
                    label={`${wifi.name} on ${wifi.device}`}
                  />
                ))}
              </RadioGroup>
            )}
            {onlyUplink ? (
              <Alert severity='error' sx={{ mt: 2 }}>
                The device has no other network connection. It goes offline and can then only be reached on site.
              </Alert>
            ) : (
              <Alert severity='info' sx={{ mt: 2 }}>
                The device stays online through {state.otherUplinks.map((uplink) => uplink.device).join(', ')}.
              </Alert>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={deleting}>
          Cancel
        </Button>
        {!!state?.active.length && (
          <Button variant='contained' onClick={remove} disabled={deleting || !connection}>
            {deleting ? <CircularProgress size={24} sx={{ color: 'white' }} /> : 'Delete WLAN'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
