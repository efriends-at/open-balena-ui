import React from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogContentText,
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography,
} from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import { useNotify } from 'react-admin';
import { useRemoteDevice } from './useRemoteDevice';
import type { WifiState } from '../lib/deviceWifi';
import { t } from '../i18n';
import { richText } from '../i18n/richText';

interface WifiDeleteDialogProps {
  device: { 'uuid': string; 'device name': string };
  onClose: () => void;
}

// "Delete WLAN": reads the device's active WLAN, asks once more (as "Purge data" does), then removes
// the NetworkManager connection on the device.
export const WifiDeleteDialog: React.FC<WifiDeleteDialogProps> = ({ device, onClose }) => {
  const notify = useNotify();
  const [state, setState] = React.useState<WifiState>();
  const [error, setError] = React.useState<string>();
  const [selected, setSelected] = React.useState<string>();
  const [deleting, setDeleting] = React.useState(false);

  const remote = useRemoteDevice(device.uuid);
  const request = React.useCallback(
    (body: Record<string, unknown>, signal?: AbortSignal) =>
      remote.json<Record<string, unknown> | undefined>('/remote/wifi', body, signal),
    [remote],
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
          ? t('Deleted WLAN "%{name}" on %{device}; the device dropped the connection', {
              name: connection.name,
              device: device['device name'],
            })
          : t('Deleted WLAN "%{name}" on %{device}', { name: connection.name, device: device['device name'] }),
        { type: 'success' },
      );
      onClose();
    } catch (failure) {
      notify(
        t('Error: Could not delete the WLAN on %{device}: %{error}', {
          device: device['device name'],
          error: (failure as Error).message,
        }),
        {
          type: 'error',
        },
      );
      setDeleting(false);
    }
  };

  const onlyUplink = !!state && state.otherUplinks.length === 0;

  return (
    <Dialog open onClose={deleting ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle>{t('Delete WLAN')}</DialogTitle>
      {/* a fixed size: loading and the result must not resize the dialog */}
      <DialogContent sx={{ minHeight: 160 }}>
        {error ? (
          <Alert severity='error'>{t('Could not read the WLAN of the device: %{error}', { error })}</Alert>
        ) : !state ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CircularProgress size={16} />
            <Typography variant='body2'>{t('Reading the active WLAN…')}</Typography>
          </Box>
        ) : !state.active.length ? (
          <DialogContentText>{t('This device has no active WLAN.')}</DialogContentText>
        ) : (
          <>
            <DialogContentText>
              {t(
                'Delete the WLAN configuration of this device? It disconnects from the network and forgets its credentials, also after a reboot. This cannot be undone.',
              )}
            </DialogContentText>
            {state.active.length === 1 ? (
              <Typography variant='body2' sx={{ mt: 2 }}>
                {richText('%{name} on %{device}', {
                  name: <strong>{connection?.name}</strong>,
                  device: connection?.device,
                })}
              </Typography>
            ) : (
              <RadioGroup value={selected ?? ''} onChange={(event) => setSelected(event.target.value)} sx={{ mt: 1 }}>
                {state.active.map((wifi) => (
                  <FormControlLabel
                    key={wifi.uuid}
                    value={wifi.uuid}
                    control={<Radio size='small' />}
                    label={t('%{name} on %{device}', { name: wifi.name, device: wifi.device })}
                  />
                ))}
              </RadioGroup>
            )}
            {onlyUplink ? (
              <Alert severity='error' sx={{ mt: 2 }}>
                {t('The device has no other network connection. It goes offline and can then only be reached on site.')}
              </Alert>
            ) : (
              <Alert severity='info' sx={{ mt: 2 }}>
                {t('The device stays online through %{list}.', {
                  list: state.otherUplinks.map((uplink) => uplink.device).join(', '),
                })}
              </Alert>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={deleting}>
          {t('Cancel')}
        </Button>
        {!!state?.active.length && (
          <Button variant='contained' onClick={remove} disabled={deleting || !connection}>
            {deleting ? <CircularProgress size={24} sx={{ color: 'white' }} /> : t('Delete WLAN')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
