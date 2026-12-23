import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import StopIcon from '@mui/icons-material/Stop';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import AppsIcon from '@mui/icons-material/Apps';
import SettingsSuggestIcon from '@mui/icons-material/SettingsSuggest';
import ViewInArIcon from '@mui/icons-material/ViewInAr';
import AddIcon from '@mui/icons-material/Add';
import CircleIcon from '@mui/icons-material/Circle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import SpeakerNotesOffOutlinedIcon from '@mui/icons-material/SpeakerNotesOffOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';
import React from 'react';
import { Link } from 'react-router-dom';
import {
  FunctionField,
  HttpError,
  ListContextProvider,
  useAuthProvider,
  useList,
  useNotify,
  useRecordContext,
} from 'react-admin';
import { Datagrid, TableStatusWarning } from './emptyAwareList';
import { withPermissionHint } from '../lib/httpErrorMessage';
import ReleaseChip from './ReleaseChip';
import environment from '../lib/reactAppEnv';
import type { ResourceRecord } from '../types/resource';
import type { OpenBalenaAuthProvider } from '../authProvider/openbalenaAuthProvider';
import {
  containerLogSelection,
  deviceServiceLogSource,
  getServiceDownloadProgress,
  relationshipId,
  type DeviceLogServiceSelection,
  type PresentedDeviceService,
} from '../lib/deviceServicePresentation';
import { STATE_GROUPS, stateGroup, stateLabel, type StateGroup } from '../lib/containerState';
import {
  debugAccessSummary,
  formatDuration,
  type ContainerAction,
  type DeviceContainer,
} from '../lib/deviceContainers';
import { logFontFamily } from '../lib/deviceLogs';
import { ServiceBadge } from './ServiceBadge';
import { useDeviceServicePresentation } from './useDeviceServicePresentation';
import { useDeviceLogSelection } from './DeviceLogSelection';
import { refreshDeviceStateQueries, useDeviceRefreshActions } from './useDeviceRefreshActions';
import { useContainerControl, useDeviceContainers } from './useDeviceContainers';
import { ConfirmationDialog } from './ConfirmationDialog';
import { Panel, usePanelOpen } from './Panel';
import { DebugContainerDialog } from './DebugContainerDialog';
import { useQueryClient } from '@tanstack/react-query';
import { t } from '../i18n';
import { dateLocale } from '../i18n/dateTime';

// The device's App, Containers (debug containers an admin started) and Supervisor panels: one table
// with the same columns and controls for all three, built from rows that say what each can do.

interface DeviceServicesProps {
  device: ResourceRecord;
  showLogSelection?: boolean;
}

type Controls = Partial<Record<ContainerAction, () => void>>;

// The cells are drawn by functions: the list's rows are plain data (react-admin serializes them, and
// compares them by their data: what changes, like the start time, must be data too).
interface ContainerRow {
  id: string;
  label: string;
  startedAt?: string;
  name: () => React.ReactNode;
  state: (now: number) => React.ReactNode;
  version: () => React.ReactNode;
  running: boolean;
  /** the actions this row offers; the others stay disabled (remove is only shown where offered) */
  controls: Controls;
  log?: DeviceLogServiceSelection;
}

/** The symbol of a state group; a download shows its progress in the ring. */
const StateSymbol: React.FC<{ group: StateGroup; progress?: number; label: string }> = ({ group, progress, label }) => {
  const common = { 'aria-label': label, 'fontSize': 'small' as const };
  switch (group) {
    case 'running':
      return <CircleIcon {...common} sx={{ color: 'success.main', fontSize: 14 }} />;
    case 'working':
      return (
        <CircularProgress
          aria-label={label}
          aria-valuemin={progress === undefined ? undefined : 0}
          aria-valuemax={progress === undefined ? undefined : 100}
          aria-valuetext={progress === undefined ? undefined : `${label.replace(/ status$/, '')} ${progress}%`}
          size={14}
          thickness={6}
          variant={progress === undefined ? 'indeterminate' : 'determinate'}
          value={progress}
          color='info'
        />
      );
    case 'ready':
      return <RadioButtonUncheckedIcon {...common} sx={{ color: 'info.main', fontSize: 16 }} />;
    case 'failed':
      return <ErrorOutlineIcon {...common} sx={{ color: 'error.main', fontSize: 18 }} />;
    default:
      return <RadioButtonUncheckedIcon {...common} sx={{ color: 'text.disabled', fontSize: 16 }} />;
  }
};

interface StateView {
  status: unknown;
  exitCode?: number;
  progress?: number;
  startedAt?: string;
  now: number;
  /** further tooltip lines, e.g. a debug container's settings */
  details?: string[];
  ariaLabel?: string;
}

/** A state as its symbol; the state, uptime and details are in the tooltip. */
const StateIcon: React.FC<StateView> = ({ status, exitCode, progress, startedAt, now, details = [], ariaLabel }) => {
  const label = stateLabel(status, exitCode) + (progress !== undefined ? ` ${progress}%` : '');
  const group = stateGroup(status, exitCode);
  const started = startedAt ? Date.parse(startedAt) : NaN;
  const running = group === 'running' && Number.isFinite(started);
  const title = (
    <Box sx={{ lineHeight: 1.5 }}>
      <Box sx={{ fontWeight: 500 }}>
        {label}
        {running ? t(' · up %{duration}', { duration: formatDuration(now - started) }) : ''}
      </Box>
      {running ? (
        <Box sx={{ opacity: 0.8 }}>{t('started %{date}', { date: new Date(started).toLocaleString(dateLocale) })}</Box>
      ) : null}
      {details.map((line) => (
        <Box key={line}>{line}</Box>
      ))}
    </Box>
  );
  return (
    <Tooltip title={title} placement='top' arrow>
      <Box
        component='span'
        aria-label={ariaLabel}
        sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20 }}
      >
        <StateSymbol
          group={group}
          progress={progress}
          label={t('%{state} status', { state: stateLabel(status, exitCode) })}
        />
      </Box>
    </Tooltip>
  );
};

const installState = (install: PresentedDeviceService) => ({
  status: install.status,
  progress: String(install.status).toLowerCase() === 'downloading' ? getServiceDownloadProgress(install) : undefined,
});

/** A service's state; while it is updated, the incoming service's (the current one is in the tooltip). */
export const DeviceServiceStatus: React.FC<{ service: PresentedDeviceService; startedAt?: string; now?: number }> = ({
  service,
  startedAt,
  now = Date.now(),
}) => {
  const incoming = service.targetInstall;
  if (!incoming) return <StateIcon {...installState(service)} startedAt={startedAt} now={now} />;
  const current = installState(service);
  return (
    <StateIcon
      {...installState(incoming)}
      now={now}
      ariaLabel={t('Updating to incoming service from %{state} status', {
        state: stateLabel(current.status),
      })}
      details={[t('Current: %{state}', { state: stateLabel(current.status) })]}
    />
  );
};

/** A chip that keeps to its cell: a long text ends in "…" and shows whole in the tooltip. */
const ellipsisCell = {
  'display': 'flex',
  'alignItems': 'center',
  'gap': 0.5,
  'minWidth': 0,
  '& > *, & a, & .MuiChip-root': { minWidth: 0, maxWidth: '100%' },
} as const;

/** Current → incoming, for a service that is being updated. */
const Transition: React.FC<{ from: React.ReactNode; to?: React.ReactNode; label: string }> = ({ from, to, label }) => (
  <Box sx={ellipsisCell}>
    {from}
    {to ? (
      <>
        <ArrowForwardIcon aria-label={label} sx={{ fontSize: 14, flexShrink: 0 }} />
        {to}
      </>
    ) : null}
  </Box>
);

export const DeviceServiceRelease: React.FC<{ service: PresentedDeviceService }> = ({ service }) => (
  <Transition
    label={t('Incoming release')}
    from={<ReleaseChip release={service['is provided by-release']} />}
    to={service.targetInstall ? <ReleaseChip release={service.targetInstall['is provided by-release']} /> : undefined}
  />
);

const LogToggle: React.FC<{ source?: DeviceLogServiceSelection }> = ({ source }) => {
  const selection = useDeviceLogSelection();
  const selected = !!source && selection.selected.some(({ serviceId }) => serviceId === source.serviceId);
  const label = t(selected ? 'Disable %{name} logs' : 'Enable %{name} logs', { name: source?.serviceName ?? '' });
  return (
    <Tooltip title={source ? label : ''}>
      <span>
        <IconButton
          aria-label={label}
          aria-pressed={selected}
          disabled={!source}
          size='small'
          onClick={(event) => {
            event.stopPropagation();
            if (source) selection.toggle(source);
          }}
        >
          {selected ? <ArticleOutlinedIcon fontSize='small' /> : <SpeakerNotesOffOutlinedIcon fontSize='small' />}
        </IconButton>
      </span>
    </Tooltip>
  );
};

const CONTROLS: { action: ContainerAction; label: string; icon: React.ReactNode }[] = [
  { action: 'start', label: t('Start'), icon: <PlayArrowIcon /> },
  { action: 'stop', label: t('Stop'), icon: <StopIcon /> },
  { action: 'restart', label: t('Restart'), icon: <RestartAltIcon /> },
  { action: 'remove', label: t('Remove'), icon: <DeleteOutlineIcon /> },
];

const ControlButtons: React.FC<{ row: ContainerRow; busy: boolean }> = ({ row, busy }) => (
  <Box sx={{ display: 'flex', alignItems: 'center' }}>
    {CONTROLS.filter(({ action }) => action !== 'remove' || row.controls.remove).map(({ action, label, icon }) => {
      const run = row.controls[action];
      const disabled = busy || !run || (action === 'start' && row.running) || (action === 'stop' && !row.running);
      return (
        <Tooltip key={action} title={disabled ? '' : label}>
          <span>
            <IconButton
              aria-label={t('%{action} %{name}', { action: label, name: row.label })}
              size='small'
              color={action === 'remove' ? 'error' : 'primary'}
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation();
                run?.();
              }}
            >
              {icon}
            </IconButton>
          </span>
        </Tooltip>
      );
    })}
  </Box>
);

/** Re-renders every 30 s, for the uptimes and removal times. */
const useNow = (intervalMs = 30_000): number => {
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
};

/** What the state symbols mean; the panels show only the symbol. */
const StateLegend: React.FC = () => (
  <Box
    aria-label={t('State legend')}
    sx={{
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 2,
      rowGap: 0.5,
      mt: 2,
      pt: 1.5,
      borderTop: 1,
      borderColor: 'divider',
      color: 'text.secondary',
    }}
  >
    {STATE_GROUPS.map(({ group, label }) => (
      <Box key={group} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <StateSymbol group={group} progress={group === 'working' ? 30 : undefined} label='' />
        <Typography variant='caption'>{label}</Typography>
      </Box>
    ))}
    <Typography variant='caption' sx={{ color: 'text.disabled' }}>
      {t('Hover a state for details')}
    </Typography>
  </Box>
);

const ContainerTable: React.FC<{
  /** the open state is stored under it */
  name: 'app' | 'containers' | 'supervisor';
  title: string;
  icon: React.ReactElement;
  action?: React.ReactNode;
  rows: ContainerRow[];
  isPending: boolean;
  busy: boolean;
  showLogSelection: boolean;
  error?: string;
  /** below the table */
  footer?: React.ReactNode;
}> = ({ name, title, icon, footer, action, rows, isPending, busy, showLogSelection, error }) => {
  const now = useNow();
  const collapsible = usePanelOpen(`device.${name}`);
  const list = useList({ data: rows, isPending, perPage: 1000 });
  return (
    <Panel
      icon={icon}
      title={title}
      collapsible={collapsible}
      actions={action}
      sx={{
        // the same grid in every panel: fixed widths for name, state, controls and logs; the version takes the rest
        // (more specific than react-admin's own table-layout: auto)
        '& table.MuiTable-root': { tableLayout: 'fixed', width: '100%' },
        '& th, & td': { px: 1 },
        '& th:nth-of-type(1)': { width: '30%' },
        '& th:nth-of-type(2)': { width: 72 },
        '& th:nth-of-type(4)': { width: 152 },
        '& th:nth-of-type(5)': { width: 52 },
      }}
    >
      <ListContextProvider value={list}>
        {/* only the controls act; a click elsewhere in a row does nothing, so rows don't highlight */}
        <Datagrid
          bulkActionButtons={false}
          rowClick={false}
          hover={false}
          emptyMessage={error ? <TableStatusWarning>{error}</TableStatusWarning> : undefined}
        >
          <FunctionField label='Name' sortable={false} render={(row: ContainerRow) => row.name()} />
          <FunctionField label='State' sortable={false} render={(row: ContainerRow) => row.state(now)} />
          <FunctionField label='Version' sortable={false} render={(row: ContainerRow) => row.version()} />
          <FunctionField
            label='Controls'
            sortable={false}
            render={(row: ContainerRow) => <ControlButtons row={row} busy={busy} />}
          />
          {showLogSelection ? (
            <FunctionField
              label='Logs'
              sortable={false}
              render={(row: ContainerRow) => <LogToggle source={row.log} />}
            />
          ) : null}
        </Datagrid>
      </ListContextProvider>
      {footer}
    </Panel>
  );
};

// ---------------------------------------------------------------------------------------------
// Rows

const isRunning = (service: PresentedDeviceService) => String(service.status).toLowerCase() === 'running';

const isSupervisorCore = (service: PresentedDeviceService) =>
  service.serviceGroup === 'supervisor' && service.serviceName === 'core';

/** The engine's container of an app or supervisor service, for its uptime. */
const containerOf = (containers: DeviceContainer[], service: PresentedDeviceService) =>
  containers.find((container) =>
    isSupervisorCore(service)
      ? container.kind === 'supervisor'
      : container.kind === 'service' && container.name === service.serviceName && container.state === 'running',
  );

const serviceLogSource = (service: PresentedDeviceService): DeviceLogServiceSelection | undefined => {
  const serviceId = Number(service.serviceId);
  return Number.isFinite(serviceId)
    ? {
        serviceId,
        serviceName: service.serviceName,
        logSource: deviceServiceLogSource(service),
        serviceGroup: service.serviceGroup,
      }
    : undefined;
};

const serviceRow = (
  service: PresentedDeviceService,
  containers: DeviceContainer[],
  controls: Controls,
): ContainerRow => {
  const startedAt = containerOf(containers, service)?.startedAt;
  return {
    id: String(service.id),
    label: service.serviceName,
    name: () =>
      service.serviceId !== undefined ? (
        <Box component={Link} to={`/service/${service.serviceId}`} sx={{ textDecoration: 'none' }}>
          <ServiceBadge name={service.serviceName} />
        </Box>
      ) : (
        <ServiceBadge name={service.serviceName} />
      ),
    startedAt,
    state: (now) => <DeviceServiceStatus service={service} startedAt={startedAt} now={now} />,
    version: () => <DeviceServiceRelease service={service} />,
    running: isRunning(service),
    controls,
    log: serviceLogSource(service),
  };
};

const debugRow = (container: DeviceContainer, controls: Controls): ContainerRow => {
  const access = container.options
    ? debugAccessSummary({ ...container.options, image: container.image, name: container.name })
    : [];
  const details = (now: number) => [
    ...(access.length ? [access.join(' · ')] : []),
    ...(container.options?.keepRunning ? [t('keeps running')] : []),
    ...(container.expiresAt
      ? [t('removed in %{duration}', { duration: formatDuration(container.expiresAt - now) })]
      : []),
  ];
  return {
    id: container.container,
    label: container.name,
    startedAt: container.startedAt,
    name: () => <ServiceBadge name={container.name} />,
    state: (now) => (
      <StateIcon
        status={container.state}
        exitCode={container.exitCode}
        startedAt={container.startedAt}
        now={now}
        details={details(now)}
      />
    ),
    version: () => (
      <Box sx={ellipsisCell}>
        <Tooltip title={container.image} placement='top' arrow>
          <Chip size='small' label={container.image} sx={{ fontFamily: logFontFamily }} />
        </Tooltip>
      </Box>
    ),
    running: container.state === 'running',
    controls,
    log: containerLogSelection(container.name),
  };
};

// ---------------------------------------------------------------------------------------------
// App services: through the Supervisor API, via the openBalena API

const useServiceCommand = (device: ResourceRecord) => {
  const authProvider = useAuthProvider<OpenBalenaAuthProvider>();
  const notify = useNotify();
  const refreshActions = useDeviceRefreshActions();
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState(false);

  const run = React.useCallback(
    async (service: PresentedDeviceService, command: 'start' | 'stop' | 'restart') => {
      const jwt = authProvider?.getSession?.()?.jwt;
      const imageId = relationshipId(service['installs-image']);
      const applicationId = device['belongs to-application'];
      const deviceName = String(device['device name'] ?? 'device');
      if (!jwt || !imageId || !applicationId || !device.uuid) {
        notify(
          t("Error: Could not %{command} %{service}: the session or the device's context is missing", {
            command,
            service: service.serviceName,
          }),
          {
            type: 'error',
          },
        );
        return;
      }
      setBusy(true);
      const actionId = refreshActions.begin({
        deviceId: device.id,
        kind: command,
        imageInstallId: service.id,
        imageId,
      });
      try {
        const response = await fetch(
          `${environment.REACT_APP_OPEN_BALENA_API_URL}/supervisor/v2/applications/${applicationId}/${command}-service`,
          {
            method: 'POST',
            body: JSON.stringify({ uuid: device.uuid, data: { imageId } }),
            headers: new Headers({ 'Content-Type': 'application/json', 'Authorization': `Bearer ${jwt}` }),
            insecureHTTPParser: true,
          },
        );
        if (!response.ok) throw new HttpError(response.statusText, response.status);
        const result = (await response.text()).trim();
        if (response.status !== 204 && result !== 'OK')
          throw new Error(t('The Supervisor returned an unexpected command response.'));
        refreshActions.acknowledge(actionId);
        refreshDeviceStateQueries(queryClient, device.id);
        notify(t('Successfully executed command %{command} on device %{device}', { command, device: deviceName }), {
          type: 'success',
        });
      } catch (error) {
        refreshActions.cancel(actionId);
        notify(
          withPermissionHint(
            t('Error: Could not execute command %{label} on device %{device}', { label: command, device: deviceName }) +
              (error instanceof Error ? `: ${error.message}` : ''),
            error instanceof HttpError ? error.status : undefined,
          ),
          { type: 'error' },
        );
      } finally {
        setBusy(false);
      }
    },
    [
      authProvider,
      device,
      notify,
      refreshActions.begin,
      refreshActions.acknowledge,
      refreshActions.cancel,
      queryClient,
    ],
  );
  return { run, busy };
};

// ---------------------------------------------------------------------------------------------

interface Confirmation {
  title: string;
  content: string;
  confirm: string;
  run: () => void;
}

export const DeviceServices: React.FC<DeviceServicesProps> = ({ device, showLogSelection = false }) => {
  const record = useRecordContext<ResourceRecord>();
  const presentation = useDeviceServicePresentation(device);
  const services = useServiceCommand(device);
  const engine = useDeviceContainers(device);
  const containerControl = useContainerControl(device);
  const [confirmation, setConfirmation] = React.useState<Confirmation>();
  const [starting, setStarting] = React.useState(false);
  const online = device['is connected to vpn'] === true;

  if (!record) return null;
  if (presentation.error) {
    return (
      <Alert severity='error'>
        {t('Unable to load device services: %{error}', { error: presentation.error.message })}
      </Alert>
    );
  }

  const appRows = presentation.appServices.map((service) =>
    serviceRow(service, engine.containers, {
      start: () => void services.run(service, 'start'),
      stop: () => void services.run(service, 'stop'),
      restart: () => void services.run(service, 'restart'),
    }),
  );

  const debugRows = engine.debugContainers.map((container) => {
    const control = (action: ContainerAction) => () =>
      void containerControl.control({ kind: 'debug', name: container.name }, action, container.name);
    return debugRow(container, {
      start: control('start'),
      stop: control('stop'),
      restart: control('restart'),
      remove: () =>
        setConfirmation({
          title: t('Remove %{name}?', { name: container.name }),
          content: t('The container and its files are removed. The image stays until the supervisor cleans up.'),
          confirm: t('Remove'),
          run: control('remove'),
        }),
    });
  });

  // the supervisor's own service runs it; its other services (API relay) are left to it
  const supervisor = (action: ContainerAction) => () =>
    void containerControl.control({ kind: 'supervisor' }, action, 'Supervisor');
  const supervisorRows = presentation.supervisorServices.map((service) =>
    serviceRow(
      service,
      engine.containers,
      isSupervisorCore(service) && online
        ? {
            start: supervisor('start'),
            restart: supervisor('restart'),
            stop: () =>
              setConfirmation({
                title: t('Stop the supervisor?'),
                content: t(
                  'The device no longer applies updates and cannot be controlled through the API until it is started again. The terminal keeps working.',
                ),
                confirm: t('Stop'),
                run: supervisor('stop'),
              }),
          }
        : {},
    ),
  );

  // also without any supervisor yet; hidden only for supervisors that have no service table
  const showSupervisor = presentation.showSupervisorServices || !device['supervisor version'];

  return (
    <>
      <ContainerTable
        name='app'
        title={t('App')}
        icon={<AppsIcon />}
        rows={appRows}
        isPending={presentation.isPending}
        busy={services.busy}
        showLogSelection={showLogSelection}
      />
      <ContainerTable
        name='containers'
        title={t('Containers')}
        icon={<ViewInArIcon />}
        action={
          <Tooltip title={online ? '' : t('The device is offline')}>
            <span>
              <Button
                size='small'
                variant='outlined'
                startIcon={<AddIcon />}
                disabled={!online}
                onClick={() => setStarting(true)}
              >
                {t('Start container')}
              </Button>
            </span>
          </Tooltip>
        }
        rows={debugRows}
        isPending={engine.isPending}
        busy={containerControl.busy}
        showLogSelection={showLogSelection}
        error={engine.error ? t('Could not read the containers: %{error}', { error: engine.error.message }) : undefined}
        footer={showSupervisor ? undefined : <StateLegend />}
      />
      {showSupervisor ? (
        <ContainerTable
          name='supervisor'
          title={t('Supervisor')}
          icon={<SettingsSuggestIcon />}
          rows={supervisorRows}
          isPending={presentation.isPending}
          busy={containerControl.busy}
          showLogSelection={showLogSelection}
          footer={<StateLegend />}
        />
      ) : null}

      {starting ? (
        <DebugContainerDialog
          device={device}
          services={presentation.appServices.filter(isRunning).map((service) => service.serviceName)}
          onClose={() => setStarting(false)}
        />
      ) : null}
      <ConfirmationDialog
        open={!!confirmation}
        title={confirmation?.title ?? ''}
        content={confirmation?.content ?? ''}
        confirmButtonText={confirmation?.confirm}
        onClose={() => setConfirmation(undefined)}
        onConfirm={() => {
          confirmation?.run();
          setConfirmation(undefined);
        }}
      />
    </>
  );
};

export default DeviceServices;
