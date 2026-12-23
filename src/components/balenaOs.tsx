import SyncIcon from '@mui/icons-material/Sync';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  FormControl,
  LinearProgress,
  Radio,
  RadioGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import * as React from 'react';
import { useDataProvider, useNotify } from 'react-admin';
import semver from 'semver';
import type { BalenaOsSyncMode, OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';
import { PAGE_GAP } from '../ui/layoutSizes';
import { Panel } from '../ui/Panel';
import { t } from '../i18n';
import { richText } from '../i18n/richText';

type Catalog = Awaited<ReturnType<OpenBalenaDataProvider['getBalenaOsCatalog']>>;
type SyncStatus = Awaited<ReturnType<OpenBalenaDataProvider['getBalenaOsSyncStatus']>>;

const emptyStatus: SyncStatus = {
  state: 'idle',
  phase: t('Not started'),
  processed: 0,
  total: 0,
  created: 0,
  updated: 0,
  unchanged: 0,
};

export const BalenaOsPage: React.FC = () => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const notify = useNotify();
  const [catalog, setCatalog] = React.useState<Catalog>();
  const [status, setStatus] = React.useState<SyncStatus>(emptyStatus);
  const [syncMode, setSyncMode] = React.useState<BalenaOsSyncMode>('all');
  const [version, setVersion] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string>();
  const [confirming, setConfirming] = React.useState(false);

  const loadCatalog = React.useCallback(
    async (signal?: AbortSignal) => {
      const nextCatalog = await dataProvider.getBalenaOsCatalog({ signal });
      setCatalog(nextCatalog);
    },
    [dataProvider],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    Promise.all([loadCatalog(controller.signal), dataProvider.getBalenaOsSyncStatus({ signal: controller.signal })])
      .then(([, nextStatus]) => setStatus(nextStatus))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : t('Unable to load the BalenaOS catalog.');
          setLoadError(message);
          notify(message, { type: 'error' });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [dataProvider, loadCatalog, notify]);

  React.useEffect(() => {
    if (status.state !== 'running') return;
    const controller = new AbortController();
    const interval = window.setInterval(() => {
      dataProvider
        .getBalenaOsSyncStatus({ signal: controller.signal })
        .then((nextStatus) => {
          setStatus(nextStatus);
          if (nextStatus.state === 'completed' || nextStatus.state === 'failed') {
            void loadCatalog().catch((error: unknown) => {
              notify(error instanceof Error ? error.message : t('Unable to refresh the BalenaOS catalog.'), {
                type: 'error',
              });
            });
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            notify(error instanceof Error ? error.message : t('Unable to refresh synchronization status.'), {
              type: 'error',
            });
          }
        });
    }, 5000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [dataProvider, loadCatalog, notify, status.state]);

  if (loading) {
    return (
      <Box>
        <Stack spacing={2}>
          <Typography variant='h4'>{t('BalenaOS Catalog')}</Typography>
          <Typography color='text.secondary'>{t('Loading local and upstream catalog details…')}</Typography>
          <LinearProgress aria-label={t('Loading BalenaOS catalog')} />
        </Stack>
      </Box>
    );
  }

  if (loadError) {
    return (
      <Box>
        <Alert severity='error'>{loadError}</Alert>
      </Box>
    );
  }

  const startSync = async () => {
    if (!balenaOsOrganization) return;
    try {
      await dataProvider.startBalenaOsSync({
        mode: syncMode,
        ...((syncMode === 'newer-and-in-use' || syncMode === 'single') && version.trim()
          ? { version: version.trim() }
          : {}),
      });
      setStatus(await dataProvider.getBalenaOsSyncStatus());
    } catch (error) {
      notify(error instanceof Error ? error.message : t('Unable to start BalenaOS synchronization.'), {
        type: 'error',
      });
    }
  };

  const progress = status.total > 0 ? Math.min(100, (status.processed / status.total) * 100) : 0;
  const requiresVersion = syncMode === 'newer-and-in-use' || syncMode === 'single';
  const versionError = requiresVersion && semver.valid(version.trim()) == null;
  const balenaOsOrganization = catalog?.organizations.find(({ name }) => name === 'balena_os');
  const syncModeDescription: Record<BalenaOsSyncMode, string> = {
    'all': t('Synchronize every assignable version advertised by each local device type.'),
    'latest-and-in-use': t(
      'Synchronize the latest usable version for each device type, plus versions currently in use.',
    ),
    'newer-and-in-use': t(
      'Synchronize versions strictly newer than the threshold, plus versions currently reported by local devices.',
    ),
    'in-use': t('Synchronize only versions currently reported by local devices, grouped by device type.'),
    'single': t(
      'Synchronize one semantic version for every compatible device type. Omitting +revN includes matching revisions.',
    ),
  };

  return (
    <Box>
      <Stack spacing={`${PAGE_GAP}px`}>
        <Box>
          <Typography variant='h4' gutterBottom>
            {t('BalenaOS Catalog')}
          </Typography>
          <Typography color='text.secondary'>
            {t(
              'Synchronize public BalenaOS host applications and their assignable release graph into this open-balena-api installation.',
            )}
          </Typography>
        </Box>

        <Alert severity='warning'>
          {t(
            'Synchronization can create thousands of application, release, service, image, and relationship records. It is additive and idempotent; records not present in the upstream catalog are not deleted.',
          )}
        </Alert>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={`${PAGE_GAP}px`}>
          <Panel sx={{ flex: 1 }}>
            <Typography color='text.secondary'>{t('Usable catalog versions')}</Typography>
            <Typography variant='h4'>{loading ? '…' : (catalog?.totals.availableVersions ?? 0)}</Typography>
          </Panel>
          <Panel sx={{ flex: 1 }}>
            <Typography color='text.secondary'>{t('Local Host OS applications')}</Typography>
            <Typography variant='h4'>{loading ? '…' : (catalog?.totals.localApplications ?? 0)}</Typography>
          </Panel>
          <Panel sx={{ flex: 1 }}>
            <Typography color='text.secondary'>{t('Assignable local releases')}</Typography>
            <Typography variant='h4'>{loading ? '…' : (catalog?.totals.localReleases ?? 0)}</Typography>
          </Panel>
        </Stack>

        <Panel>
          <Table size='small'>
            <TableHead>
              <TableRow>
                <TableCell>{t('Device type')}</TableCell>
                <TableCell align='right'>{t('Usable versions')}</TableCell>
                <TableCell align='right'>{t('Local applications')}</TableCell>
                <TableCell align='right'>{t('Local releases')}</TableCell>
                <TableCell>{t('Latest available')}</TableCell>
                <TableCell>{t('Latest local')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {catalog?.deviceTypes.map((deviceType) => (
                <TableRow key={deviceType.id}>
                  <TableCell>{deviceType.slug}</TableCell>
                  <TableCell align='right'>{deviceType.availableVersions}</TableCell>
                  <TableCell align='right'>{deviceType.localApplications}</TableCell>
                  <TableCell align='right'>{deviceType.localReleases}</TableCell>
                  <TableCell>{deviceType.latestAvailable ?? t('Unavailable')}</TableCell>
                  <TableCell>{deviceType.latestLocal ?? t('Not synchronized')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Alert severity='info' sx={{ mt: 2 }}>
            {t(
              "Invalidated releases are excluded from catalog counts and version ordering. They are considered only when already reported by a device, and remain invalidated so they cannot be selected as another device's target.",
            )}
          </Alert>
        </Panel>

        <Panel title={t('Synchronization')}>
          <Stack spacing={2}>
            {balenaOsOrganization ? (
              <Alert severity='info'>
                {richText(
                  'Catalog records will be synchronized into the required %{organization} system organization. Host OS releases remain available installation-wide and do not need to share an organization with a device fleet.',
                  { organization: <strong>balena_os</strong> },
                )}
              </Alert>
            ) : (
              <Alert severity='error'>
                {richText(
                  "Create the %{organization} system organization through your deployment's administrative bootstrap and grant the signed-in administrator membership before synchronizing Host OS releases.",
                  { organization: <strong>balena_os</strong> },
                )}
              </Alert>
            )}
            <FormControl disabled={status.state === 'running' || loading}>
              <FormLabel>{t('Versions to synchronize')}</FormLabel>
              <RadioGroup value={syncMode} onChange={(event) => setSyncMode(event.target.value as BalenaOsSyncMode)}>
                <FormControlLabel value='latest-and-in-use' control={<Radio />} label={t('Latest + in use')} />
                <FormControlLabel
                  value='newer-and-in-use'
                  control={<Radio />}
                  label={t('Newer than version + in use')}
                />
                <FormControlLabel value='in-use' control={<Radio />} label={t('Only versions in use')} />
                <FormControlLabel value='single' control={<Radio />} label={t('Single semantic version')} />
                <FormControlLabel value='all' control={<Radio />} label={t('All catalog versions')} />
              </RadioGroup>
              <FormHelperText>{syncModeDescription[syncMode]}</FormHelperText>
              <FormHelperText>
                {t(
                  'On API v46.1+, every scope also maintains the latest usable release and local device-type metadata for each allowlisted type. Device targets are not changed.',
                )}
              </FormHelperText>
            </FormControl>
            {requiresVersion && (
              <TextField
                label={syncMode === 'single' ? t('Semantic version') : t('Sync versions newer than')}
                placeholder='6.5.0'
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                error={versionError}
                helperText={
                  versionError
                    ? t('Enter a complete semantic version, for example 6.5.0 or 6.5.0+rev1.')
                    : syncMode === 'single'
                      ? t('Without build metadata, all matching revisions are included.')
                      : t('Currently used versions are included even when older than this threshold.')
                }
                disabled={status.state === 'running' || loading}
                fullWidth
              />
            )}
            <Button
              variant='contained'
              startIcon={<SyncIcon />}
              disabled={!balenaOsOrganization || status.state === 'running' || loading || versionError}
              onClick={() => setConfirming(true)}
            >
              {t('Sync BalenaOS catalog')}
            </Button>
            {status.state !== 'idle' && (
              <Box>
                <Stack direction='row' justifyContent='space-between'>
                  <Typography>{t(status.phase)}</Typography>
                  <Typography>
                    {status.processed} / {status.total}
                  </Typography>
                </Stack>
                <LinearProgress variant={status.total > 0 ? 'determinate' : 'indeterminate'} value={progress} />
                <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
                  {t('Created %{created}, updated %{updated}, unchanged %{unchanged}', {
                    created: status.created,
                    updated: status.updated,
                    unchanged: status.unchanged,
                  })}
                </Typography>
                {status.mode && (
                  <Typography variant='body2' color='text.secondary'>
                    {t('Mode: %{mode}', { mode: syncModeDescription[status.mode] })}
                    {status.version ? t(' Threshold/version: %{version}.', { version: status.version }) : ''}
                  </Typography>
                )}
              </Box>
            )}
            {status.state === 'failed' && <Alert severity='error'>{status.error}</Alert>}
            {status.state === 'completed' && (
              <Alert severity='success'>{t('BalenaOS catalog synchronization completed.')}</Alert>
            )}
          </Stack>
        </Panel>
      </Stack>

      <ConfirmationDialog
        open={confirming}
        title={t('Synchronize BalenaOS catalog?')}
        content={t(
          '%{value} This imports or updates the selected public Host OS release graph for every allowlisted local device type. On API v46.1+, it also maintains the latest usable release and local config metadata for each type. Keep this server running until synchronization completes.',
          { value: syncModeDescription[syncMode] },
        )}
        confirmButtonText={t('Start sync')}
        onClose={() => setConfirming(false)}
        onConfirm={startSync}
      />
    </Box>
  );
};

const balenaOs = {
  list: BalenaOsPage,
};

export default balenaOs;
