import React from 'react';
import {
  Alert,
  Autocomplete,
  Button,
  DialogActions,
  DialogContent,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { useNotify, useStore } from 'react-admin';
import { Dialog, DialogTitle } from './AppDialog';
import { HostStepsProgress, OptionCard, succeeded } from './HostStepsProgress';
import { useRemoteDevice } from './useRemoteDevice';
import { useRefreshDeviceContainers } from './useDeviceContainers';
import {
  DEBUG_START_LABEL,
  DEFAULT_DEBUG_OPTIONS,
  debugOptionsProblem,
  debugStartSteps,
  imageChoices,
  isDebugName,
  isImageReference,
  MAX_LIFETIME_HOURS,
  rememberImage,
  type DataPartitionAccess,
  type DebugContainerOptions,
  type DebugStartEvent,
  type DebugStartStep,
} from '../lib/deviceContainers';
import { applyStepEvent, initialStepsState, type HostStepsState } from '../lib/hostSteps';
import type { ResourceRecord } from '../types/resource';
import { t } from '../i18n';

const LIFETIMES = [1, 2, 4, 8, 24, MAX_LIFETIME_HOURS];

type Flag = 'dbus' | 'dockerSocket' | 'privileged';

const FLAGS: { key: Flag; title: string; detail: string; tag?: string }[] = [
  {
    key: 'dbus',
    title: t('Host D-Bus'),
    detail: t('NetworkManager, systemd and the other host services, e.g. with nmcli or busctl.'),
  },
  {
    key: 'dockerSocket',
    title: t('Engine socket'),
    tag: t('full control'),
    detail: t('As /var/run/docker.sock: see, start and remove the other containers.'),
  },
  {
    key: 'privileged',
    title: t('Privileged'),
    tag: t('full control'),
    detail: t('All devices (/dev): serial ports, USB, I2C.'),
  },
];

/** Start a debug container: image, access and lifetime, then its steps on the device. */
export const DebugContainerDialog: React.FC<{
  device: ResourceRecord;
  /** the app's services, whose network and processes the container can share */
  services: string[];
  onClose: () => void;
}> = ({ device, services, onClose }) => {
  const remote = useRemoteDevice(device.uuid as string);
  const refresh = useRefreshDeviceContainers(device.uuid as string);
  const notify = useNotify();
  // the images started from this browser, in react-admin's store (localStorage), like the lists' columns
  const [recentImages, setRecentImages] = useStore<string[]>('debugContainer.recentImages', []);
  const choices = imageChoices(recentImages);
  const [options, setOptions] = React.useState<DebugContainerOptions>(DEFAULT_DEBUG_OPTIONS);
  const [state, setState] = React.useState<HostStepsState<DebugStartStep>>();
  const set = (changes: Partial<DebugContainerOptions>) => setOptions((current) => ({ ...current, ...changes }));
  const problem = debugOptionsProblem(options);
  const running = !!state && !state.finished;

  const start = async () => {
    let current = initialStepsState(debugStartSteps(options));
    setState(current);
    const apply = (event: DebugStartEvent) => {
      current = applyStepEvent(current, event, DEBUG_START_LABEL);
      setState(current);
    };
    try {
      await remote.events<DebugStartEvent>('/remote/containers/run', { options }, apply);
      if (!current.finished) apply({ type: 'end' });
    } catch (failure) {
      apply({ type: 'error', message: (failure as Error).message });
    }
    void refresh();
    if (succeeded(current)) {
      setRecentImages(rememberImage(recentImages, options.image));
      notify(t('Started %{name} on %{device}', { name: options.name, device: device['device name'] }), {
        type: 'success',
      });
    }
  };

  const imageError = options.image !== '' && !isImageReference(options.image);
  const nameError = !isDebugName(options.name);

  return (
    <Dialog open onClose={running ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>{t('Start container')}</DialogTitle>
      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          {String(device['device name'])}
          {device['os version'] ? ` · ${String(device['os version'])}` : ''}
        </Typography>
        {!state ? (
          <>
            {/* a dropdown that also takes any image, like the device filter's OS version */}
            <Autocomplete
              freeSolo
              forcePopupIcon
              options={choices.map(({ image }) => image)}
              groupBy={(image) => t(choices.find((choice) => choice.image === image)?.group ?? '')}
              value={options.image}
              inputValue={options.image}
              onChange={(_event, image) => set({ image: (image ?? '').trim() })}
              onInputChange={(_event, image) => set({ image: image.trim() })}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('Image and tag')}
                  error={imageError}
                  helperText={
                    imageError
                      ? t('Enter an image such as alpine:3.20.')
                      : t("It must be built for the device's architecture. Public images only.")
                  }
                  placeholder='nicolaka/netshoot:latest'
                  autoFocus
                />
              )}
              size='small'
              fullWidth
              sx={{ mt: 0.5, mb: 2 }}
            />
            <TextField
              label={t('Name')}
              value={options.name}
              onChange={(event) => set({ name: event.target.value.trim() })}
              error={nameError}
              helperText={
                nameError ? t('Use letters, digits and . _ -') : t('Shown in the panel, the terminal and the logs.')
              }
              fullWidth
              size='small'
              sx={{ mb: 2 }}
            />

            <Typography variant='subtitle2' sx={{ mb: 1 }}>
              {t('Access')}
            </Typography>
            {FLAGS.map((flag) => (
              <OptionCard
                key={flag.key}
                title={flag.title}
                detail={flag.detail}
                tag={flag.tag}
                checked={options[flag.key]}
                onChange={(checked) => set({ [flag.key]: checked })}
              />
            ))}
            <OptionCard
              title={t('Data partition')}
              detail={t('As /mnt/data-host: the app volumes and the supervisor database.')}
              checked={options.dataPartition !== 'none'}
              onChange={(checked) => set({ dataPartition: checked ? 'read-only' : 'none' })}
            >
              {options.dataPartition !== 'none' && (
                <TextField
                  select
                  size='small'
                  value={options.dataPartition}
                  onChange={(event) => set({ dataPartition: event.target.value as DataPartitionAccess })}
                  onClick={(event) => event.preventDefault()}
                  sx={{ mt: 1, minWidth: 160 }}
                >
                  <MenuItem value='read-only'>{t('Read only')}</MenuItem>
                  <MenuItem value='read-write'>{t('Read and write')}</MenuItem>
                </TextField>
              )}
            </OptionCard>
            <OptionCard
              title={t('Host network')}
              detail={t('The device’s interfaces and ports, e.g. for tcpdump.')}
              checked={options.hostNetwork}
              onChange={(checked) => set({ hostNetwork: checked, ...(checked ? { joinService: undefined } : {}) })}
            />
            <OptionCard
              title={t('Share a service')}
              detail={t('Its network and processes, to look at it from inside without changing it.')}
              checked={options.joinService !== undefined}
              disabled={!services.length}
              onChange={(checked) =>
                set(checked ? { joinService: services[0], hostNetwork: false } : { joinService: undefined })
              }
            >
              {options.joinService !== undefined && (
                <TextField
                  select
                  size='small'
                  value={options.joinService}
                  onChange={(event) => set({ joinService: event.target.value })}
                  onClick={(event) => event.preventDefault()}
                  sx={{ mt: 1, minWidth: 160 }}
                >
                  {services.map((service) => (
                    <MenuItem key={service} value={service}>
                      {service}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </OptionCard>

            <Typography variant='subtitle2' sx={{ mt: 2, mb: 1 }}>
              {t('Lifetime')}
            </Typography>
            <OptionCard
              title={t('Keep running')}
              detail={t("Runs a shell that waits, instead of the image's command (many images just exit).")}
              checked={options.keepRunning}
              onChange={(checked) => set({ keepRunning: checked })}
            />
            <OptionCard
              title={t('Remove automatically')}
              detail={t('It never starts again after a reboot either way.')}
              checked={options.lifetimeHours > 0}
              onChange={(checked) => set({ lifetimeHours: checked ? DEFAULT_DEBUG_OPTIONS.lifetimeHours : 0 })}
            >
              {options.lifetimeHours > 0 && (
                <TextField
                  select
                  size='small'
                  value={options.lifetimeHours}
                  onChange={(event) => set({ lifetimeHours: Number(event.target.value) })}
                  onClick={(event) => event.preventDefault()}
                  sx={{ mt: 1, minWidth: 160 }}
                >
                  {LIFETIMES.map((hours) => (
                    <MenuItem key={hours} value={hours}>
                      {t('after %{hours} h', { hours })}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </OptionCard>
            {(options.dockerSocket || options.privileged || options.dataPartition === 'read-write') && (
              <Alert severity='warning' sx={{ mt: 1 }}>
                {t('The container can change the device itself. Remove it when you are done.')}
              </Alert>
            )}
          </>
        ) : (
          <HostStepsProgress
            state={state}
            labels={DEBUG_START_LABEL}
            success={t('%{name} is running. Connect to it in the terminal, or follow its logs.', {
              name: options.name,
            })}
            failure={
              state.error
                ? t('The start stopped: %{error}', { error: state.error })
                : t('A step failed; see the output.')
            }
          />
        )}
      </DialogContent>
      <DialogActions className='custom'>
        <Button variant='outlined' onClick={onClose} disabled={running}>
          {state ? t('Close') : t('Cancel')}
        </Button>
        {!state && (
          <Button variant='contained' onClick={start} disabled={!!problem}>
            {t('Pull and start')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
