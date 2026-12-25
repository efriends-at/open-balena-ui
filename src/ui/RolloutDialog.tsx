import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  DialogActions,
  DialogContent,
  FormControlLabel,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { useDataProvider, useGetOne, useNotify, useRefresh } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { errorText } from '../lib/errorText';
import { latestRunnableRelease, pinFleetData } from '../lib/fleetTarget';
import { fleetPinField } from '../lib/targetRelease';
import { refId } from '../lib/varOverrides';
import type { ResourceRecord } from '../types/resource';
import {
  rolloutDefaults,
  type RolloutBlocker,
  type RolloutKind,
  type RolloutRequest,
  type RolloutSettings,
} from '../types/rollout';
import { Dialog, DialogTitle } from './AppDialog';
import { ChoiceButtons } from './ChoiceButtons';
import { loadReleases } from './fieldChoices';
import { rolloutKindLabels } from './RolloutStatus';
import { getSemver } from './SemVerChip';
import { t, tn } from '../i18n';

const settingFields: Array<{ name: keyof RolloutSettings; label: string; help: string; min: number }> = [
  { name: 'parallel', label: t('Devices at the same time'), help: t('When one is done, the next one starts.'), min: 1 },
  {
    name: 'testDevices',
    label: t('Test devices first'),
    help: t('The others wait for your approval. 0: no test.'),
    min: 0,
  },
  { name: 'maxFailures', label: t('Pause after failed devices'), help: t('No more devices start then.'), min: 1 },
  {
    name: 'timeLimitMinutes',
    label: t('Time limit per device (minutes)'),
    help: t('A device that takes longer counts as failed.'),
    min: 5,
  },
];

const blockerTexts: Record<Exclude<RolloutBlocker, 'follows-latest'>, string> = {
  'active': t('A rollout is already running in this fleet.'),
  'fleet-target': t(
    'This is already the release of the fleet: the devices without a pin get it all at once. There is nothing left to roll out in steps.',
  ),
  'no-devices': t('There are no devices to update.'),
};

const descriptions: Record<RolloutKind, string> = {
  app: t(
    'Updates the devices of the fleet a few at a time. When all are done, the release becomes the release of the fleet, also for new devices.',
  ),
  os: t(
    'Updates balenaOS on the devices of the fleet a few at a time. Each device downloads the new version and reboots. There is no way back to an older version.',
  ),
  supervisor: t(
    'Updates the Supervisor on the devices of the fleet a few at a time. The devices look for it once a day, so each one can take a day.',
  ),
};

const kindChoices = (Object.keys(descriptions) as RolloutKind[]).map((value) => ({
  value,
  label: rolloutKindLabels[value],
}));

type SettingInputs = Record<keyof RolloutSettings, string>;

const inputsOf = (kind: RolloutKind) =>
  Object.fromEntries(settingFields.map(({ name }) => [name, String(rolloutDefaults[kind][name])])) as SettingInputs;

/** Start of a staged rollout: what, and how many devices at a time. */
export const RolloutDialog: React.FC<{ fleetId: number; onClose: () => void; onStarted: () => void }> = ({
  fleetId,
  onClose,
  onStarted,
}) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const refresh = useRefresh();
  const { data: fleet } = useGetOne<ResourceRecord>('application', { id: fleetId });
  const [kind, setKind] = React.useState<RolloutKind>('app');
  const [chosen, setChosen] = React.useState<number>();
  const [chosenVersion, setChosenVersion] = React.useState<string>();
  const [includePinned, setIncludePinned] = React.useState(false);
  const [inputs, setInputs] = React.useState(() => inputsOf('app'));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  const releases = useQuery({
    queryKey: ['rollout releases', fleetId],
    queryFn: async () =>
      (await loadReleases(dataProvider, fleetId)).filter((release) => latestRunnableRelease([release])),
    enabled: kind === 'app',
  });
  const releaseId = chosen ?? (releases.data?.[0] ? Number(releases.data[0].id) : undefined);
  const versions = useQuery({
    queryKey: ['rollout versions', fleetId, kind],
    queryFn: ({ signal }) =>
      kind === 'app' ? Promise.resolve([]) : dataProvider.getRolloutVersions({ fleetId, kind, signal }),
    enabled: kind !== 'app',
  });
  const version = versions.data?.find((option) => option.version === chosenVersion) ?? versions.data?.[0];
  const choices = kind === 'app' ? releases : versions;

  const request = ((): RolloutRequest | undefined => {
    if (kind === 'app') return releaseId === undefined ? undefined : { kind, releaseId, includePinned };
    return version && { kind, version: version.version };
  })();
  const plan = useQuery({
    queryKey: ['rollout plan', fleetId, request],
    queryFn: ({ signal }) => dataProvider.getRolloutPlan({ fleetId, request: request!, signal }),
    enabled: request !== undefined,
    // devices come and go: never an old preview
    gcTime: 0,
  });

  const invalid = settingFields.filter(({ name, min }) => {
    const value = Number(inputs[name]);
    return !inputs[name].trim() || !Number.isInteger(value) || value < min;
  });
  const currentId = refId(fleet?.[fleetPinField]);
  const current = releases.data?.find((release) => Number(release.id) === currentId);

  const changeKind = (next: RolloutKind) => {
    setKind(next);
    setChosenVersion(undefined);
    setInputs(inputsOf(next));
    setError(undefined);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (failed) {
      setError(errorText(failed));
    } finally {
      setBusy(false);
    }
  };

  const holdFleet = () =>
    run(async () => {
      await dataProvider.update('application', { id: fleetId, data: pinFleetData(currentId), previousData: fleet });
      refresh();
      await plan.refetch();
    });

  const start = () =>
    run(async () => {
      const values = Object.fromEntries(settingFields.map(({ name }) => [name, Number(inputs[name])]));
      const settings = { ...rolloutDefaults[kind], ...values };
      settings.stableMinutes = Math.min(settings.stableMinutes, settings.timeLimitMinutes - 1);
      await dataProvider.startRollout({ fleetId, request: request!, settings });
      await queryClient.invalidateQueries({ queryKey: ['rollouts', fleetId] });
      notify(t('The rollout has started.'), { type: 'success' });
      onStarted();
    });

  const blocker = plan.data?.blocker;
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle>{t('Start a rollout')}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <ChoiceButtons
          label={t('What is updated')}
          choices={kindChoices}
          value={kind}
          onChange={(next) => !busy && changeKind(next)}
        />
        <Typography variant='body2' color='text.secondary'>
          {descriptions[kind]}
        </Typography>
        {choices.isPending ? <CircularProgress size={24} /> : null}
        {kind !== 'app' && versions.data?.length === 0 ? (
          <Alert severity='info'>{t('There is nothing newer to choose.')}</Alert>
        ) : null}
        {kind !== 'app' && version ? (
          <TextField
            select
            label={t('Version')}
            value={version.version}
            onChange={(event) => setChosenVersion(event.target.value)}
            disabled={busy}
          >
            {versions.data!.map((option) => (
              <MenuItem key={option.version} value={option.version}>
                {option.version}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        {kind !== 'app' && version?.knownIssues ? (
          <Alert severity='warning'>{t('Known issues: %{issues}', { issues: version.knownIssues.join(' ') })}</Alert>
        ) : null}
        {kind === 'app' && releases.data?.length === 0 ? (
          <Alert severity='info'>{t('This fleet has no release that can be rolled out.')}</Alert>
        ) : null}
        {kind === 'app' && releases.data?.length ? (
          <TextField
            select
            label={t('Release')}
            value={releaseId ?? ''}
            onChange={(event) => setChosen(Number(event.target.value))}
            disabled={busy}
          >
            {releases.data.map((release) => (
              <MenuItem key={release.id} value={Number(release.id)}>
                {getSemver(release)}
                {Number(release.id) === currentId ? t(' (current release of the fleet)') : null}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          {settingFields.map(({ name, label, help, min }) => (
            <TextField
              key={name}
              type='number'
              label={label}
              helperText={help}
              value={inputs[name]}
              onChange={(event) => setInputs({ ...inputs, [name]: event.target.value })}
              error={invalid.some((field) => field.name === name)}
              slotProps={{ htmlInput: { min, step: 1 } }}
              disabled={busy}
            />
          ))}
        </Box>
        {kind === 'app' ? (
          <FormControlLabel
            control={
              <Checkbox
                checked={includePinned}
                onChange={(event) => setIncludePinned(event.target.checked)}
                disabled={busy}
              />
            }
            label={t('Also devices that are pinned to a release by hand')}
          />
        ) : null}
        {blocker === 'follows-latest' ? (
          <Alert
            severity='warning'
            action={
              <Button color='inherit' size='small' onClick={holdFleet} disabled={busy || !currentId}>
                {t('Keep it')}
              </Button>
            }
          >
            {t(
              'This fleet follows its latest release: every new release goes to all devices at once. Keep it on %{version} first; new releases then only reach the devices with a rollout.',
              { version: current ? getSemver(current) : t('its current release') },
            )}
          </Alert>
        ) : null}
        {blocker && blocker !== 'follows-latest' ? <Alert severity='info'>{blockerTexts[blocker]}</Alert> : null}
        {plan.isFetching ? <CircularProgress size={24} /> : null}
        {plan.data && !plan.isFetching && !blocker ? (
          <Typography variant='body2'>
            {[
              tn(plan.data.update, '%{count} device will be updated', '%{count} devices will be updated'),
              plan.data.offline ? t('%{count} of them offline now', { count: plan.data.offline }) : '',
              plan.data.already ? t('%{count} already done', { count: plan.data.already }) : '',
              plan.data.pinned ? t('%{count} pinned by hand, left out', { count: plan.data.pinned }) : '',
              plan.data.unavailable
                ? t('%{count} left out: not available for their device type', { count: plan.data.unavailable })
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        ) : null}
        {error || plan.error || choices.error ? (
          <Alert severity='error'>{error ?? errorText(plan.error ?? choices.error)}</Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button variant='outlined' onClick={onClose} disabled={busy}>
          {t('Cancel')}
        </Button>
        <Button
          variant='contained'
          onClick={start}
          disabled={busy || plan.isFetching || !plan.data || Boolean(blocker) || invalid.length > 0}
        >
          {t('Start')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
