import HistoryIcon from '@mui/icons-material/History';
import DevicesIcon from '@mui/icons-material/Devices';
import DnsIcon from '@mui/icons-material/Dns';
import LayersIcon from '@mui/icons-material/Layers';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Box, Tooltip, Typography } from '@mui/material';
import dateFormat from 'dateformat';
import * as React from 'react';
import { Link, useStore } from 'react-admin';
import { DEVICE_PENDING_FILTER } from '../../dataProvider/odataDataProvider';
import type { Activity, ActivityKind } from '../../lib/dashboardActivity';
import {
  devicesNeedingAttention,
  releaseCounts,
  summarizeDevices,
  versionCounts,
  vpnInstances,
  type VersionCount,
} from '../../lib/dashboardDevices';
import { deviceListPath, deviceListPathForFleet } from '../../lib/deviceListLink';
import { showPath } from '../../lib/detailPages';
import { PAGE_GAP } from '../../ui/layoutSizes';
import { deviceOnlineStatusField, deviceStateColor, getDeviceOnlineFilterValue } from '../../lib/deviceStatus';
import { countDeviceStatuses } from '../../lib/deviceStatusCounts';
import { releaseVersionLabel } from '../../lib/releaseVersion';
import { refId } from '../../lib/varOverrides';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import { formatElapsedDuration } from '../../ui/ConnectionLastConnected';
import { DetailLabel } from '../../ui/DetailFields';
import { DeviceStateText } from '../../ui/DeviceStateText';
import { StatusBar, StatusDot } from '../../ui/DeviceStatusCounts';
import { Panel } from '../../ui/Panel';
import { Limited, Loaded, PanelNote, PanelRow } from './parts';
import {
  useActivity,
  useDevices,
  useFleets,
  useRunningReleases,
  useServiceStatus,
  useVpnInstances,
} from './useDashboardData';

const Ago: React.FC<{ at: string }> = ({ at }) => (
  <Tooltip title={dateFormat(new Date(at))} placement='top' arrow>
    <span>{formatElapsedDuration(new Date(at))} ago</span>
  </Tooltip>
);

const KeyFigure: React.FC<{ label: string; to?: string; children: React.ReactNode }> = ({ label, to, children }) => (
  <Panel>
    <Typography variant='body2' color='text.secondary'>
      {label}
    </Typography>
    <Typography component='div' sx={{ fontSize: 24, fontWeight: 500, lineHeight: 1.4 }}>
      {to ? <Link to={to}>{children}</Link> : children}
    </Typography>
  </Panel>
);

export const KeyFigures: React.FC = () => {
  const { data: devices, error } = useDevices();
  const { data: activity, error: activityError } = useActivity();
  const summary = devices && summarizeDevices(devices);
  const figure = (failed: Error | null, value: React.ReactNode) => value ?? (failed ? '—' : '…');
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: `${PAGE_GAP}px` }}>
      <KeyFigure
        label='Devices online'
        to={deviceListPath({ [`${deviceOnlineStatusField}@eq`]: getDeviceOnlineFilterValue(true) })}
      >
        {figure(error, summary && `${summary.online} / ${summary.total}`)}
      </KeyFigure>
      <KeyFigure label='VPN connections'>{figure(error, summary?.vpn)}</KeyFigure>
      <KeyFigure
        label='On target release'
        to={
          summary && summary.onTarget < summary.targeted
            ? deviceListPath({ [DEVICE_PENDING_FILTER]: ['release'] })
            : undefined
        }
      >
        {figure(error, summary && `${summary.onTarget} / ${summary.targeted}`)}
      </KeyFigure>
      <KeyFigure label='New release in 24 hours'>{figure(activityError, activity?.recentlyInstalled)}</KeyFigure>
    </Box>
  );
};

const SHOWN_DEVICES = 10;

export const AttentionPanel: React.FC = () => {
  const { data, error } = useDevices();
  return (
    <Panel title='Needs attention' icon={<WarningAmberIcon />} disablePadding>
      <Loaded data={data && devicesNeedingAttention(data)} error={error}>
        {(entries) =>
          entries.length ? (
            <Limited items={entries} limit={SHOWN_DEVICES}>
              {({ id, name, state, problems, since }) => (
                <PanelRow key={id} end={since && <Ago at={since} />}>
                  <Link to={showPath('device', id)}>{name}</Link> <DeviceStateText state={state} />
                  {problems.map((problem) => ` · ${problem}`)}
                </PanelRow>
              )}
            </Limited>
          ) : (
            <PanelNote>All devices are fine</PanelNote>
          )
        }
      </Loaded>
    </Panel>
  );
};

export const FleetStatusPanel: React.FC = () => {
  const { data: devices, error: devicesError } = useDevices();
  const { data: fleets, error: fleetsError } = useFleets();
  const rows =
    devices &&
    fleets &&
    [...countDeviceStatuses(devices)]
      .map(([id, counts]) => ({
        id,
        counts,
        name: String(fleets.find((fleet) => fleet.id === id)?.['app name'] ?? `Fleet ${id}`),
      }))
      .sort((a, b) => b.counts.total - a.counts.total || a.name.localeCompare(b.name));
  return (
    <Panel title='Device status by fleet' icon={<DevicesIcon />} disablePadding>
      <Loaded data={rows} error={devicesError ?? fleetsError}>
        {(present) =>
          present.length ? (
            present.map(({ id, name, counts }) => (
              <PanelRow key={id}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
                  <Link to={showPath('application', id)}>{name}</Link>
                  <Link to={deviceListPathForFleet(id)}>{counts.total}</Link>
                </Box>
                <StatusBar fleetId={id} counts={counts} height={12} />
              </PanelRow>
            ))
          ) : (
            <PanelNote>No devices</PanelNote>
          )
        }
      </Loaded>
    </Panel>
  );
};

const activityChoices: ReadonlyArray<{ value: ActivityKind | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'install', label: 'Updates' },
  { value: 'release', label: 'Releases' },
  { value: 'variable', label: 'Variables' },
  { value: 'device', label: 'New devices' },
  { value: 'connection', label: 'Connections' },
];

const SHOWN_ACTIVITIES = 15;

const ActivityText: React.FC<{ activity: Activity }> = ({ activity }) => {
  const text = (
    <span>
      {activity.text.map((part, index) =>
        typeof part === 'string' ? (
          <React.Fragment key={index}>{part}</React.Fragment>
        ) : (
          <Link key={index} to={part.to}>
            {part.text}
          </Link>
        ),
      )}
    </span>
  );
  return activity.detail ? (
    <Tooltip title={activity.detail} placement='top' arrow>
      {text}
    </Tooltip>
  ) : (
    text
  );
};

export const ActivityPanel: React.FC = () => {
  const { data, error } = useActivity();
  const [kind, setKind] = useStore<ActivityKind | 'all'>('dashboard.activity.kind', 'all');
  return (
    <Panel title='Recent activity' icon={<HistoryIcon />} disablePadding>
      <Box sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider', overflowX: 'auto' }}>
        <ChoiceButtons label='activity' choices={activityChoices} value={kind} onChange={setKind} />
      </Box>
      <Loaded data={data} error={error}>
        {({ activities }) => {
          const shown = activities
            .filter((activity) => kind === 'all' || activity.kind === kind)
            .slice(0, SHOWN_ACTIVITIES);
          return shown.length ? (
            shown.map((activity) => (
              <PanelRow key={activity.key} end={<Ago at={activity.at} />}>
                <ActivityText activity={activity} />
              </PanelRow>
            ))
          ) : (
            <PanelNote>No activity</PanelNote>
          );
        }}
      </Loaded>
    </Panel>
  );
};

const ServiceRow: React.FC<{ name: string; ok: boolean; info: React.ReactNode }> = ({ name, ok, info }) => (
  <PanelRow end={ok ? info : 'Not reachable'}>
    <Box component='span' sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      <StatusDot color={deviceStateColor(ok ? 'operational' : 'failed')} />
      {name}
    </Box>
  </PanelRow>
);

export const ServicesPanel: React.FC = () => {
  const services = useServiceStatus();
  const instances = useVpnInstances();
  const devices = useDevices();
  return (
    <Panel title='Services' icon={<DnsIcon />} disablePadding>
      <Loaded data={services.data} error={services.error}>
        {(statuses) =>
          statuses.map(({ name, ok, ms }) => <ServiceRow key={name} name={name} ok={ok} info={`${ms} ms`} />)
        }
      </Loaded>
      {/* its own answer: the VPN servers are shown even when the services could not be checked */}
      <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
        <Loaded
          data={instances.data && devices.data && vpnInstances(instances.data, devices.data)}
          error={instances.error ?? devices.error}
        >
          {(servers) =>
            servers.length ? (
              servers.map(({ id, alive, devices: connected }, index) => (
                <ServiceRow
                  key={id}
                  name={`VPN server ${index + 1}`}
                  ok={alive}
                  info={`${connected} ${connected === 1 ? 'device' : 'devices'}`}
                />
              ))
            ) : (
              <ServiceRow name='VPN server' ok={false} info={null} />
            )
          }
        </Loaded>
      </Box>
    </Panel>
  );
};

const SHOWN_VERSIONS = 6;

const VersionList: React.FC<{ label: string; versions: VersionCount[] }> = ({ label, versions }) => (
  <Box sx={{ minWidth: 0, fontSize: 14 }}>
    <DetailLabel>{label}</DetailLabel>
    <Limited items={versions} limit={SHOWN_VERSIONS}>
      {(version) => (
        <Box key={version.to} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, py: 0.25 }}>
          <Box component='span' sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {version.label}
          </Box>
          <Link to={version.to}>{version.count}</Link>
        </Box>
      )}
    </Limited>
  </Box>
);

export const VersionsPanel: React.FC = () => {
  const { data: devices, error } = useDevices();
  const { data: releases, error: releasesError } = useRunningReleases();
  const { data: fleets, error: fleetsError } = useFleets();
  // versions repeat between fleets (1.0.0+rev1 of each): the fleet belongs to the release's name
  const releaseLabel = (id: number): string => {
    const release = releases?.get(id);
    const fleetId = refId(release?.['belongs to-application']);
    const fleet = fleets?.find((entry) => entry.id === fleetId)?.['app name'];
    return release ? [releaseVersionLabel(release), fleet].filter(Boolean).join(' · ') : `Release ${id}`;
  };
  return (
    <Panel title='Versions in use' icon={<LayersIcon />}>
      <Loaded data={releases && fleets && devices} error={error ?? releasesError ?? fleetsError}>
        {(present) => (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 3 }}>
            <VersionList label='OS' versions={versionCounts(present, 'os version')} />
            <VersionList label='Supervisor' versions={versionCounts(present, 'supervisor version')} />
            <VersionList label='Release' versions={releaseCounts(present, releaseLabel)} />
          </Box>
        )}
      </Loaded>
    </Panel>
  );
};
