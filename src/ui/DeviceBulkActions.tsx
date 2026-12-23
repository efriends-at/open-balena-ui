import * as React from 'react';
import { useDataProvider, useGetMany, useListContext, useNotify, useRefresh, type RaRecord } from 'react-admin';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { ActionMenuItem } from './ActionMenu';
import { Dialog, DialogTitle } from './AppDialog';
import NewReleasesIcon from '@mui/icons-material/NewReleases';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';
import MemoryIcon from '@mui/icons-material/Memory';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { getSemver } from './SemVerChip';
import environment from '../lib/reactAppEnv';
import versions from '../versions';
import { allDevices, commonRelation, lowestVersion, planVersionTarget, type BulkPlan } from '../lib/deviceBulkUpdate';
import { t, tn } from '../i18n';

// Device list toolbar: set the target release, host OS or Supervisor of all selected devices.
// Targets are database fields, so this is one filtered PATCH per 100 devices; the devices apply
// them on their own afterwards (status: device list columns and the "update pending" filter).

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

type DeviceRecord = RaRecord & Record<string, any>;

interface TargetChoice {
  value: string;
  label: string;
  /** release id; null = clear the target (track the fleet release) */
  releaseId: number | null;
  version?: string;
  knownIssues?: string[];
}

const errorMessage = (error: unknown, fallback: string): string =>
  (error as { body?: { message?: string } })?.body?.message ?? (error instanceof Error ? error.message : fallback);

const useSelectedDevices = () => {
  const { selectedIds = [] } = useListContext();
  const { data = [], isPending } = useGetMany<DeviceRecord>(
    'device',
    { ids: selectedIds },
    { enabled: selectedIds.length > 0 },
  );
  return { devices: selectedIds.length > 0 ? data : [], isPending: selectedIds.length > 0 && isPending };
};

const BulkTargetDialog: React.FC<{
  title: string;
  devices: DeviceRecord[];
  description: React.ReactNode;
  loadChoices: () => Promise<TargetChoice[]>;
  plan: (choice: TargetChoice) => BulkPlan;
  save: (choice: TargetChoice, ids: Array<string | number>) => Promise<void>;
  onClose: () => void;
}> = ({ title, devices, description, loadChoices, plan, save, onClose }) => {
  const notify = useNotify();
  const refresh = useRefresh();
  const { onUnselectItems } = useListContext();
  const [choices, setChoices] = React.useState<TargetChoice[]>();
  const [selected, setSelected] = React.useState('');
  const [error, setError] = React.useState<string>();
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    loadChoices()
      .then((loaded) => {
        if (!active) return;
        setChoices(loaded);
        setSelected(loaded[0]?.value ?? '');
      })
      .catch((loadError) => active && setError(errorMessage(loadError, t('Unable to load the choices.'))));
    return () => {
      active = false;
    };
    // load once per dialog
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choice = choices?.find((candidate) => candidate.value === selected);
  const preview = choice ? plan(choice) : undefined;

  const apply = async () => {
    if (!choice || !preview || preview.apply.length === 0) return;
    setSaving(true);
    setError(undefined);
    try {
      await save(choice, preview.apply);
      const skipped = preview.skip.length ? t(', %{count} skipped', { count: preview.skip.length }) : '';
      notify(
        t('%{title}: %{count} device(s) set to %{label}%{skipped}.', {
          title,
          count: preview.apply.length,
          label: choice.label,
          skipped,
        }),
        { type: 'success' },
      );
      onUnselectItems();
      refresh();
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError, t('Unable to update the devices.')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={saving ? undefined : onClose} maxWidth='sm' fullWidth>
      <DialogTitle>
        {title} ({tn(devices.length, '%{count} device', '%{count} devices')})
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <Typography variant='body2' color='text.secondary'>
          {description}
        </Typography>
        {choices === undefined && !error ? <CircularProgress size={24} /> : null}
        {choices && choices.length === 0 ? (
          <Alert severity='info'>{t('There is nothing newer to choose.')}</Alert>
        ) : null}
        {choices && choices.length > 0 ? (
          <TextField
            select
            label={t('Target')}
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            disabled={saving}
          >
            {choices.map((candidate) => (
              <MenuItem key={candidate.value} value={candidate.value}>
                {candidate.label}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        {choice?.knownIssues?.length ? (
          <Alert severity='warning'>{t('Known issues: %{issues}', { issues: choice.knownIssues.join(' ') })}</Alert>
        ) : null}
        {preview ? (
          <Box>
            <Typography variant='body2'>
              {tn(preview.apply.length, '%{count} device will be updated', '%{count} devices will be updated')}
              {preview.skip.length ? t(', %{count} skipped:', { count: preview.skip.length }) : '.'}
            </Typography>
            {preview.skip.length ? (
              <Box component='ul' sx={{ m: 0, pl: 3, maxHeight: 160, overflow: 'auto' }}>
                {preview.skip.map((item) => (
                  <Typography component='li' variant='body2' color='text.secondary' key={String(item.id)}>
                    {item.name}: {item.reason}
                  </Typography>
                ))}
              </Box>
            ) : null}
          </Box>
        ) : null}
        {error ? <Alert severity='error'>{error}</Alert> : null}
      </DialogContent>
      <DialogActions>
        <Button variant='outlined' onClick={onClose} disabled={saving}>
          {t('Cancel')}
        </Button>
        <Button variant='contained' onClick={apply} disabled={saving || !preview || preview.apply.length === 0}>
          {saving ? t('Saving…') : t('Apply')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export const BulkReleaseButton: React.FC<{ disabled?: boolean }> = ({ disabled }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const { devices, isPending } = useSelectedDevices();
  const [open, setOpen] = React.useState(false);
  const fleetId = commonRelation(devices, 'belongs to-application');
  const reason = !fleetId && devices.length ? t('All selected devices must be in the same fleet.') : undefined;
  return (
    <>
      <ActionMenuItem
        label={t('Set release')}
        icon={<NewReleasesIcon />}
        disabled={disabled || isPending || !fleetId}
        reason={reason}
        onClick={() => setOpen(true)}
      />
      {open && fleetId ? (
        <BulkTargetDialog
          title={t('Set release')}
          devices={devices}
          description={t(
            'Pin the selected devices to a release of their fleet, or let them follow the fleet release again.',
          )}
          onClose={() => setOpen(false)}
          loadChoices={async () => {
            const { data } = await dataProvider.getList('release', {
              pagination: { page: 1, perPage: 1000 },
              sort: { field: 'id', order: 'DESC' },
              filter: { 'belongs to-application': fleetId, 'status': 'success' },
            });
            return [
              { value: 'fleet', label: t('Track fleet release'), releaseId: null },
              ...data.map((release) => ({
                value: String(release.id),
                label: getSemver(release),
                releaseId: Number(release.id),
              })),
            ];
          }}
          plan={() => allDevices(devices)}
          save={async (choice, ids) => {
            await dataProvider.updateDevices({ ids, data: { [isPinnedOnRelease]: choice.releaseId } });
          }}
        />
      ) : null}
    </>
  );
};

const useVersionTargetGuard = (devices: DeviceRecord[]) => {
  const deviceTypeId = commonRelation(devices, 'is of-device type');
  const reason =
    !deviceTypeId && devices.length ? t('All selected devices must have the same device type.') : undefined;
  return { deviceTypeId, reason };
};

const loadVersionChoices = async (
  dataProvider: OpenBalenaDataProvider,
  devices: DeviceRecord[],
  deviceTypeId: number,
  kind: 'operatingSystems' | 'supervisors',
): Promise<TargetChoice[]> => {
  // options newer than the oldest selected device; devices already newer are skipped per device
  const currentOsVersion = lowestVersion(devices.map((device) => device['os version']));
  const currentSupervisorVersion = lowestVersion(devices.map((device) => device['supervisor version']));
  if (!currentOsVersion || !currentSupervisorVersion) {
    throw new Error(t('The selected devices have not reported their OS and Supervisor versions yet.'));
  }
  const options = await dataProvider.getDeviceUpdateOptions({
    deviceTypeId,
    currentOsVersion,
    currentSupervisorVersion,
  });
  return options[kind].map((option, index) => ({
    value: String(option.id),
    label: `${option.version}${index === 0 ? t(' (recommended)') : ''}`,
    releaseId: Number.isSafeInteger(Number(option.id)) ? Number(option.id) : null,
    version: option.version,
    knownIssues: option.knownIssues,
  }));
};

export const BulkOsUpdateButton: React.FC<{ disabled?: boolean }> = ({ disabled }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const { devices, isPending } = useSelectedDevices();
  const [open, setOpen] = React.useState(false);
  const { deviceTypeId, reason } = useVersionTargetGuard(devices);
  return (
    <>
      <ActionMenuItem
        label={t('Update OS')}
        icon={<SystemUpdateAltIcon />}
        disabled={disabled || isPending || !deviceTypeId}
        reason={reason}
        onClick={() => setOpen(true)}
      />
      {open && deviceTypeId ? (
        <BulkTargetDialog
          title={t('Update host OS')}
          devices={devices}
          description={t(
            'The devices download and install the new balenaOS and reboot (about 10-30 minutes, devices must be online). Downgrades are not possible.',
          )}
          onClose={() => setOpen(false)}
          loadChoices={() => loadVersionChoices(dataProvider, devices, deviceTypeId, 'operatingSystems')}
          plan={(choice) => planVersionTarget(devices, 'os version', choice.version ?? '')}
          save={async (choice, ids) => {
            if (choice.releaseId == null) throw new Error(t('The selected OS release is invalid.'));
            await dataProvider.updateDevices({ ids, data: { 'should be operated by-release': choice.releaseId } });
          }}
        />
      ) : null}
    </>
  );
};

export const BulkSupervisorUpdateButton: React.FC<{ disabled?: boolean }> = ({ disabled }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const { devices, isPending } = useSelectedDevices();
  const [open, setOpen] = React.useState(false);
  const { deviceTypeId, reason } = useVersionTargetGuard(devices);
  return (
    <>
      <ActionMenuItem
        label={t('Update Supervisor')}
        icon={<MemoryIcon />}
        disabled={disabled || isPending || !deviceTypeId}
        reason={reason}
        onClick={() => setOpen(true)}
      />
      {open && deviceTypeId ? (
        <BulkTargetDialog
          title={t('Update Supervisor')}
          devices={devices}
          description={t(
            'The devices replace their Supervisor at the next run of the host updater (15 minutes after boot, then daily). Downgrades are not possible.',
          )}
          onClose={() => setOpen(false)}
          loadChoices={() => loadVersionChoices(dataProvider, devices, deviceTypeId, 'supervisors')}
          plan={(choice) => planVersionTarget(devices, 'supervisor version', choice.version ?? '')}
          save={async (choice, ids) => {
            if (!choice.version) throw new Error(t('The selected Supervisor release has no version.'));
            // the first device creates the Supervisor release in openBalena if needed, the rest
            // get the same release id in one go
            const [first, ...rest] = ids;
            const { releaseId } = await dataProvider.setDeviceSupervisorTarget({
              deviceId: Number(first),
              version: choice.version,
            });
            if (rest.length) {
              await dataProvider.updateDevices({ ids: rest, data: { 'should be managed by-release': releaseId } });
            }
          }}
        />
      ) : null}
    </>
  );
};
