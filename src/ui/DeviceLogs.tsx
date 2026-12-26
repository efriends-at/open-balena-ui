import AccessTimeIcon from '@mui/icons-material/AccessTime';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  LinearProgress,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import React from 'react';
import { HttpError, useAuthProvider, useRecordContext, useStore } from 'react-admin';
import { Panel, usePanelOpen } from './Panel';
import { usePanelMaximize } from './PanelMaximize';
import environment from '../lib/reactAppEnv';
import { withPermissionHint } from '../lib/httpErrorMessage';
import type { ResourceRecord } from '../types/resource';
import type { OpenBalenaAuthProvider } from '../authProvider/openbalenaAuthProvider';
import {
  containerLogSelection,
  deviceServiceLogSource,
  HOST_LOG_SELECTION,
  isStreamedLogSource,
  SUPERVISOR_LOG_SELECTION,
  type DeviceLogServiceSelection,
} from '../lib/deviceServicePresentation';
import { useDeviceContainers } from './useDeviceContainers';
import { useStreamedLogs } from './useStreamedLogs';
import {
  clearLogBuffer,
  exportDeviceLogs,
  logFontFamily,
  logPollIntervalMs,
  logSeverity,
  mergeLogSnapshot,
  parseDeviceLogs,
  parseLogText,
  plainLogMessage,
  selectedLogSources,
  type DeviceLogBuffer,
} from '../lib/deviceLogs';
import { matchesLogFilters, type LogFilterGroup } from '../lib/deviceLogFilters';
import { DeviceLogFilters } from './DeviceLogFilters';
import { useDeviceLogSelection } from './DeviceLogSelection';
import { ServiceBadge } from './ServiceBadge';
import { useDeviceServicePresentation } from './useDeviceServicePresentation';
import { t } from '../i18n';

type DeviceRecord = ResourceRecord & { uuid: string };

const SourceMenu: React.FC<{ label: string; choices: DeviceLogServiceSelection[] }> = ({ label, choices }) => {
  const { selected, setSelected, toggle } = useDeviceLogSelection();
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const count = choices.filter((choice) => selected.some(({ serviceId }) => serviceId === choice.serviceId)).length;
  const all = choices.length > 0 && count === choices.length;
  return (
    <Stack direction='row' alignItems='center'>
      <Checkbox
        size='small'
        checked={all}
        indeterminate={count > 0 && !all}
        disabled={!choices.length}
        inputProps={{
          'aria-label': t('Toggle all %{label} logs', { label }),
          'aria-checked': count > 0 && !all ? 'mixed' : all,
        }}
        onChange={() =>
          setSelected((current) =>
            all
              ? current.filter((choice) => !choices.some(({ serviceId }) => serviceId === choice.serviceId))
              : [
                  ...current,
                  ...choices.filter((choice) => !current.some(({ serviceId }) => serviceId === choice.serviceId)),
                ],
          )
        }
      />
      <Button
        size='small'
        variant='text'
        endIcon={<ExpandMoreIcon />}
        aria-label={t('%{label} log sources', { label })}
        aria-haspopup='menu'
        aria-expanded={Boolean(anchor)}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{ minWidth: 0, px: 0.5 }}
      >
        {label}
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem
          onClick={() => {
            setSelected([]);
            setAnchor(null);
          }}
        >
          {t('Select Container (clear selection)')}
        </MenuItem>
        {choices.map((choice) => {
          const checked = selected.some(({ serviceId }) => serviceId === choice.serviceId);
          return (
            <MenuItem
              key={choice.serviceId}
              role='menuitemcheckbox'
              aria-checked={checked}
              onClick={() => toggle(choice)}
            >
              <Checkbox size='small' checked={checked} tabIndex={-1} disableRipple />
              <ServiceBadge name={choice.serviceName} />
            </MenuItem>
          );
        })}
      </Menu>
    </Stack>
  );
};

/** The host OS journal: a source of its own, so that no "all" checkbox opens a connection to the device. */
const HostSource: React.FC = () => {
  const { selected, toggle } = useDeviceLogSelection();
  return (
    <Tooltip title={t('The operating system journal, read from the device over SSH while selected')}>
      <FormControlLabel
        label={t('Host OS')}
        control={
          <Checkbox
            size='small'
            checked={selected.some(({ serviceId }) => serviceId === HOST_LOG_SELECTION.serviceId)}
            onChange={() => toggle(HOST_LOG_SELECTION)}
          />
        }
        // like the menus next to it: a checkbox and a button's label
        sx={{
          'm': 0,
          'pr': 0.5,
          '& .MuiFormControlLabel-label': {
            typography: 'button',
            fontSize: 13,
            textTransform: 'none',
            color: 'primary.main',
          },
        }}
      />
    </Tooltip>
  );
};

export const DeviceLogs: React.FC = () => {
  const maximize = usePanelMaximize('logs');
  const collapsible = usePanelOpen('logs');
  const { open, setOpen } = collapsible;
  // off by default: many containers already write the time into their messages
  const [showTimestamps, setShowTimestamps] = useStore<boolean>('panel.logs.timestamps', false);
  const record = useRecordContext<DeviceRecord>();
  const authProvider = useAuthProvider<OpenBalenaAuthProvider>();
  const presentation = useDeviceServicePresentation(record);
  const { selected } = useDeviceLogSelection();
  const [buffer, setBuffer] = React.useState<DeviceLogBuffer>({ entries: [] });
  const [search, setSearch] = React.useState('');
  const [filters, setFilters] = React.useState<LogFilterGroup[]>([]);
  const [error, setError] = React.useState('');
  const logsContainerRef = React.useRef<HTMLDivElement>(null);
  const follow = React.useRef(true);
  const measuredHeight = React.useRef(0);
  const active = selected.length > 0;
  // the API has the app's and the supervisor's logs; the other sources are followed on the device
  const apiActive = selected.some((source) => !isStreamedLogSource(source));
  const uuid = record?.uuid;
  const { debugContainers } = useDeviceContainers(record);
  const theme = useTheme();
  const choice = (service: (typeof presentation.services)[number]): DeviceLogServiceSelection[] => {
    const serviceId = Number(service.serviceId);
    return Number.isSafeInteger(serviceId) && serviceId > 0
      ? [
          {
            serviceId,
            serviceName: service.serviceName,
            logSource: deviceServiceLogSource(service),
            serviceGroup: service.serviceGroup,
          },
        ]
      : [];
  };
  const distinct = (choices: DeviceLogServiceSelection[]) =>
    choices.filter((entry, index) => choices.findIndex(({ serviceId }) => serviceId === entry.serviceId) === index);
  const appChoices = distinct(presentation.appServices.flatMap(choice));
  const supervisorServices = presentation.supervisorServices.flatMap(choice);
  const supervisorChoices = distinct([
    ...(supervisorServices.some(({ logSource }) => logSource === 'supervisor') ? [] : [SUPERVISOR_LOG_SELECTION]),
    ...supervisorServices,
  ]);
  const containerChoices = debugContainers.map((container) => containerLogSelection(container.name));
  for (const source of selected) {
    const choices = [HOST_LOG_SELECTION, ...appChoices, ...containerChoices, ...supervisorChoices];
    if (choices.some(({ serviceId }) => serviceId === source.serviceId)) continue;
    // Keep selected services reachable when the device changes releases or an API relationship disappears.
    const group =
      source.logSource === 'container'
        ? containerChoices
        : source.serviceGroup === 'supervisor' || source.logSource === 'supervisor'
          ? supervisorChoices
          : appChoices;
    group.push(source);
  }

  useStreamedLogs(uuid, selected, (entries) => setBuffer((current) => mergeLogSnapshot(current, entries)), setError);

  React.useEffect(() => {
    setBuffer({ entries: [] });
    setSearch('');
    setFilters([]);
  }, [uuid]);

  React.useEffect(() => {
    setError('');
    if (!active) setBuffer((current) => ({ entries: [], after: current.after }));
    if (!apiActive || !uuid) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastFailure = '';
    const poll = async () => {
      try {
        const token = authProvider?.getSession().jwt;
        if (!token) throw new Error(t('Unable to fetch logs without a valid session.'));
        const response = await fetch(`${environment.REACT_APP_OPEN_BALENA_API_URL}/device/v2/${uuid}/logs`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new HttpError(response.statusText, response.status);
        const snapshot = parseDeviceLogs(await response.json());
        if (controller.signal.aborted) return;
        setBuffer((current) => mergeLogSnapshot(current, snapshot));
        setError('');
        lastFailure = '';
      } catch (failure) {
        if (controller.signal.aborted) return;
        const message = withPermissionHint(
          t('Could not get device logs: %{error}', {
            error: failure instanceof Error ? failure.message : t('Unknown error'),
          }),
          failure instanceof HttpError ? failure.status : undefined,
        );
        if (message !== lastFailure) console.error('Device log polling failed:', failure);
        lastFailure = message;
        setError(message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void poll(), logPollIntervalMs);
      }
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, apiActive, uuid, authProvider]);

  const visible = active
    ? buffer.entries.filter(
        (entry) =>
          selectedLogSources(entry, selected).length > 0 &&
          matchesLogFilters({ ...entry, message: plainLogMessage(entry.message) }, filters, search),
      )
    : [];
  const scrollToEnd = () => {
    const element = logsContainerRef.current;
    if (follow.current && element) element.scrollTop = element.scrollHeight;
  };
  React.useEffect(scrollToEnd, [buffer, search, filters, selected, open, showTimestamps]);
  React.useEffect(() => {
    const element = logsContainerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      measuredHeight.current = element.clientHeight;
      scrollToEnd();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);

  // a log source chosen elsewhere on the page (the containers' log buttons) shows its logs
  const sourceCount = React.useRef(selected.length);
  React.useEffect(() => {
    if (selected.length > sourceCount.current) setOpen(true);
    sourceCount.current = selected.length;
  }, [selected.length, setOpen]);

  if (!record) return null;
  const { background, text: textColors } = theme.palette.logs;
  const foreground = textColors.default;
  const colors = {
    ...textColors,
    info: '#8ed08c',
    debug: '#a0ceff',
  };
  const download = () => {
    const blob = new Blob([exportDeviceLogs(visible, selected)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const name = String(record['device name'] ?? uuid).replace(/[^A-Za-z0-9_.-]/g, '_');
    anchor.download = `${name}-logs-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  return (
    <Panel
      icon={<ArticleOutlinedIcon />}
      title={t('Logs')}
      collapsible={collapsible}
      disablePadding
      maximize={maximize}
      actions={
        <>
          <SourceMenu label={t('App')} choices={appChoices} />
          <SourceMenu label={t('Containers')} choices={containerChoices} />
          <SourceMenu label={t('Supervisor')} choices={supervisorChoices} />
          <HostSource />
          <Tooltip title={showTimestamps ? t('Hide timestamps') : t('Show timestamps')}>
            <IconButton
              size='small'
              aria-label={t('Show timestamps')}
              aria-pressed={showTimestamps}
              color={showTimestamps ? 'primary' : 'default'}
              onClick={() => setShowTimestamps(!showTimestamps)}
            >
              <AccessTimeIcon fontSize='small' />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('Download displayed logs')}>
            <span>
              <IconButton
                size='small'
                aria-label={t('Download displayed logs')}
                disabled={!visible.length}
                onClick={download}
              >
                <DownloadIcon fontSize='small' />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title={t('Clear logs; show only subsequent entries')}>
            <span>
              <IconButton
                size='small'
                aria-label={t('Clear logs')}
                disabled={!active}
                onClick={() => {
                  follow.current = true;
                  setBuffer((current) => clearLogBuffer(current));
                }}
              >
                <DeleteOutlineIcon fontSize='small' />
              </IconButton>
            </span>
          </Tooltip>
        </>
      }
    >
      {presentation.error && (
        <Alert severity='error'>
          {t('Unable to load log sources: %{error}', { error: presentation.error.message })}
        </Alert>
      )}
      {presentation.isPending && <LinearProgress aria-label={t('Loading log sources')} />}
      {error && <Alert severity='error'>{error}</Alert>}
      {/* search and filters inside the dark log terminal, as in balenaCloud */}
      <Box sx={{ backgroundColor: background }}>
        <DeviceLogFilters
          search={search}
          onSearchChange={setSearch}
          filters={filters}
          onFiltersChange={setFilters}
          foreground={foreground}
        />
      </Box>
      <Box
        ref={logsContainerRef}
        role='log'
        aria-label={t('Device log contents')}
        aria-live='off'
        onScroll={(event) => {
          const element = event.currentTarget;
          // moved by a new size (maximize, restore), not by the user
          if (element.clientHeight !== measuredHeight.current) return;
          follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 30;
        }}
        sx={{
          'm': 0,
          'p': 1.5,
          ...(maximize?.active
            ? { flex: 1, minHeight: 0 }
            : { height: 'min(500px, 60vh)', minHeight: 300, maxHeight: 500 }),
          'overflow': 'auto',
          'color': foreground,
          'backgroundColor': background,
          'fontSize': '0.85rem',
          'lineHeight': 1.5,
          'whiteSpace': 'pre-wrap',
          'overflowWrap': 'anywhere',
          '&, & *': { fontFamily: `${logFontFamily} !important` },
        }}
      >
        {!active ? (
          <Typography variant='body2'>{t('No services selected. Select a log source to see logs.')}</Typography>
        ) : !visible.length ? (
          <Typography variant='body2'>{t('No matching logs.')}</Typography>
        ) : (
          visible.map((entry) => (
            <Box key={entry.key}>
              {showTimestamps && (
                <Box component='span' sx={{ color: foreground }}>
                  [{entry.timestamp}]{' '}
                </Box>
              )}
              {selectedLogSources(entry, selected).map(({ serviceId, serviceName }) => (
                <React.Fragment key={serviceId}>
                  <ServiceBadge name={serviceName} />{' '}
                </React.Fragment>
              ))}
              <Box component='span' sx={{ color: colors[logSeverity(entry)] }}>
                {parseLogText(entry.message).map((segment, index) => (
                  <Box component='span' key={index} sx={segment.style}>
                    {segment.text}
                  </Box>
                ))}
              </Box>
            </Box>
          ))
        )}
      </Box>
    </Panel>
  );
};

export default DeviceLogs;
