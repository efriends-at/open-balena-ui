import React from 'react';
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined';
import { Alert, Box, Button, DialogActions, DialogContent, Typography } from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import { HostStepsProgress, OptionCard, succeeded } from './HostStepsProgress';
import { useDataProvider, useNotify, useRefresh } from 'react-admin';
import { useRemoteDevice } from './useRemoteDevice';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import {
  applyResetEvent,
  initialResetState,
  normalizeResetOptions,
  STEP_LABEL,
  type ResetState,
  type SupervisorResetEvent,
  type SupervisorResetOptions,
} from '../lib/supervisorReset';
import { t } from '../i18n';
import { richText } from '../i18n/richText';

interface SupervisorResetDialogProps {
  device: {
    'id': number | string;
    'uuid': string;
    'device name': string;
    'os version'?: string | null;
    'supervisor version'?: string | null;
  };
  onClose: () => void;
  // a downgrade: set this older supervisor as the target, then reset the database and install it
  downgrade?: { version: string };
}

const OPTIONS: { key: keyof SupervisorResetOptions; title: string; detail: string; tag?: string }[] = [
  {
    key: 'database',
    title: t('Supervisor database'),
    detail: t('Forgets the local state; the supervisor rebuilds it from the target release.'),
  },
  {
    key: 'containers',
    title: t('Containers'),
    detail: t(
      'Removes all containers with their logs and local changes. They are created again from the images, nothing is downloaded.',
    ),
  },
  {
    key: 'images',
    title: t('Images'),
    tag: t('downloads everything again'),
    detail: t(
      "Removes all images, the supervisor's included; it is installed again, then every app image is downloaded. Includes containers.",
    ),
  },
];

// "Reset supervisor": choose what to wipe, then the steps run on the host OS with their progress.
export const SupervisorResetDialog: React.FC<SupervisorResetDialogProps> = ({ device, onClose, downgrade }) => {
  const remote = useRemoteDevice(device.uuid as string);
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const refresh = useRefresh();
  const notify = useNotify();
  const [options, setOptions] = React.useState<SupervisorResetOptions>({
    database: true,
    containers: true,
    images: false,
  });
  const [state, setState] = React.useState<ResetState>();
  const effective = normalizeResetOptions(
    downgrade ? { database: true, containers: false, images: false, supervisor: true } : options,
  );
  const running = !!state && !state.finished;
  const chosen = effective.database || effective.containers || effective.images;

  const start = async () => {
    let current = initialResetState(effective);
    if (downgrade) current = { ...current, steps: [{ step: 'set-target', status: 'running' }, ...current.steps] };
    setState(current);
    const apply = (event: SupervisorResetEvent) => {
      current = applyResetEvent(current, event);
      setState(current);
    };
    try {
      if (downgrade) {
        try {
          await dataProvider.setDeviceSupervisorTarget({
            deviceId: Number(device.id),
            version: downgrade.version,
            allowDowngrade: true,
          });
        } catch (failure) {
          apply({ type: 'done', step: 'set-target', code: 1 });
          throw failure;
        }
        apply({ type: 'done', step: 'set-target', code: 0 });
      }
      await remote.events<SupervisorResetEvent>('/remote/supervisor-reset', { ...effective }, apply);
      if (!current.finished) apply({ type: 'end' });
    } catch (failure) {
      apply({ type: 'error', message: (failure as Error).message });
    }
    if (downgrade) refresh();
    if (succeeded(current)) {
      notify(
        downgrade
          ? t('Installing supervisor %{version} on %{device}', {
              version: downgrade.version,
              device: device['device name'],
            })
          : t('Reset the supervisor on %{device}', { device: device['device name'] }),
        { type: 'success' },
      );
    }
  };

  return (
    <Dialog open onClose={running ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>{downgrade ? t('Downgrade supervisor') : t('Reset supervisor')}</DialogTitle>
      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          {device['device name']}
          {device['os version'] ? ` · ${device['os version']}` : ''}
          {device['supervisor version'] ? ` · Supervisor ${device['supervisor version']}` : ''}
        </Typography>

        {!state && downgrade ? (
          <>
            <Typography variant='body2' sx={{ mb: 1.5 }}>
              {richText('Install supervisor %{version} instead of %{current}?', {
                version: <strong>{downgrade.version}</strong>,
                current: device['supervisor version'] ?? t('the running one'),
              })}
            </Typography>
            <Alert severity='warning'>
              {t(
                'The supervisor database is reset, since an older supervisor cannot read a newer one, and the older supervisor is downloaded and started. The apps may restart while it takes them over again.',
              )}
            </Alert>
          </>
        ) : !state ? (
          <>
            <Typography variant='body2' sx={{ mb: 1.5 }}>
              {t('Choose what to reset. The apps are down until the supervisor has started them again.')}
            </Typography>
            {OPTIONS.map((option) => (
              <OptionCard
                key={option.key}
                title={option.title}
                detail={option.detail}
                tag={option.tag}
                checked={!!effective[option.key]}
                disabled={option.key === 'containers' && options.images}
                onChange={(checked) => setOptions((value) => ({ ...value, [option.key]: checked }))}
              />
            ))}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary', mt: 0.5 }}>
              <StorageOutlinedIcon sx={{ fontSize: 16 }} />
              <Typography variant='body2'>{t('App volumes (persistent data) are kept.')}</Typography>
            </Box>
            {effective.images && (
              <Alert severity='error' sx={{ mt: 2 }}>
                {t('Every app image is downloaded again. On a cellular connection this can be several hundred MB.')}
              </Alert>
            )}
          </>
        ) : (
          <HostStepsProgress
            state={state}
            labels={STEP_LABEL}
            success={
              <>
                {effective.images
                  ? t(
                      'Done. The supervisor now starts the apps again after downloading their images; follow it in the logs.',
                    )
                  : t('Done. The supervisor now starts the apps again; follow it in the logs.')}
              </>
            }
            failure={
              state.error
                ? t('The reset stopped: %{error}', { error: state.error })
                : t('A step failed. The engine and the supervisor were started again; see the output.')
            }
          />
        )}
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={running}>
          {state ? t('Close') : t('Cancel')}
        </Button>
        {!state && (
          <Button variant='contained' color='error' onClick={start} disabled={!downgrade && !chosen}>
            {downgrade ? t('Downgrade supervisor') : t('Reset supervisor')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
