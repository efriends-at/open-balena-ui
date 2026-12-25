import * as React from 'react';
import { Box, Breadcrumbs as MuiBreadcrumbs } from '@mui/material';
import { useGetOne, useResourceDefinitions, useSidebarState, type RaRecord } from 'react-admin';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { detailPageOf, deviceTabs, deviceUrl, fleetTabs, fleetUrl, openTabLabel, showPath } from '../lib/detailPages';
import { FLEET_FILTER } from '../lib/deviceListLink';
import { relationshipId } from '../lib/deviceServicePresentation';
import { getDeviceOverallState } from '../lib/deviceStatus';
import { parseAdminRoute, recordDisplayName } from '../lib/documentTitle';
import { listCrumbs, startPageCrumbs, type Crumb } from '../lib/navigation';
import { releaseVersionLabel } from '../lib/releaseVersion';
import { hasRemoteActivity } from '../lib/remoteActivity';
import { ConfirmationDialog } from './ConfirmationDialog';
import { DeviceStateText } from './DeviceStateText';
import { fleetOptionsFilter } from './FleetFilterInput';
import { MENU_BUTTON_SPACE, MENU_WIDTH, PAGE_GAP } from './layoutSizes';
import { RecordSwitcher } from './RecordSwitcher';
import { useDeviceByUuid } from './useDeviceByUuid';
import { t } from '../i18n';

/**
 * Where the open page is, in the top bar: Fleets › dev01 › Devices › P01_3900003 › Env Vars. Every
 * part leads to its page; the arrow next to a fleet, device or release changes to another one and
 * stays on the same tab. Lists take their way from the menu (lib/navigation).
 */

interface TrailCrumb extends Crumb {
  switcher?: React.ReactNode;
}

type Navigate = (event: React.MouseEvent, to: string) => void;

const NavigateContext = React.createContext<Navigate>(() => undefined);

const ellipsisSx = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } as const;

const Trail: React.FC<{ crumbs: TrailCrumb[] }> = ({ crumbs }) => {
  const onNavigate = React.useContext(NavigateContext);
  if (!crumbs.length) return null;
  return (
    <MuiBreadcrumbs
      aria-label={t('Breadcrumb')}
      separator='›'
      maxItems={crumbs.length}
      sx={{
        'color': 'inherit',
        'fontSize': 16,
        '& ol': { flexWrap: 'nowrap' },
        '& li': { minWidth: 0, display: 'flex', alignItems: 'center' },
        '& a': { 'color': 'inherit', 'textDecoration': 'none', '&:hover': { textDecoration: 'underline' } },
        // a narrower window leaves out the beginning (the separators are list items too)
        '& li:nth-of-type(-n+2):not(:last-of-type)': { display: { xs: 'none', lg: 'flex' } },
        '& li:not(:nth-last-of-type(-n+3))': { display: { xs: 'none', md: 'flex' } },
      }}
    >
      {crumbs.map(({ label, to, switcher }, index) => (
        <Box key={index} component='span' sx={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
          {index === crumbs.length - 1 ? (
            <Box component='span' aria-current='page' title={label} sx={{ ...ellipsisSx, fontWeight: 'bold' }}>
              {label}
            </Box>
          ) : to ? (
            <Box component={Link} to={to} title={label} sx={ellipsisSx} onClick={(event) => onNavigate(event, to)}>
              {label}
            </Box>
          ) : (
            <Box component='span' sx={{ ...ellipsisSx, opacity: 0.7 }}>
              {label}
            </Box>
          )}
          {switcher}
        </Box>
      ))}
    </MuiBreadcrumbs>
  );
};

/** A record's name while it loads. */
const LOADING = '…';

const tabCrumbs = (label: string | undefined): TrailCrumb[] => (label ? [{ label }] : []);

/** Fleets › <fleet>; `tab`: the fleet tab that changing the fleet leads to. */
const useFleetCrumbs = (fleetId: number | string | undefined, tab: string | undefined): TrailCrumb[] => {
  const onNavigate = React.useContext(NavigateContext);
  const fleets = listCrumbs(useResourceDefinitions(), 'application');
  const { data: fleet } = useGetOne('application', { id: fleetId }, { enabled: fleetId != null });
  if (fleetId == null) return fleets;
  return [
    ...fleets,
    {
      label: recordDisplayName(fleet) ?? LOADING,
      to: fleetUrl(fleetId),
      switcher: (
        <RecordSwitcher
          name='fleet'
          resource='application'
          fields={['app name']}
          searchField='app name'
          filter={fleetOptionsFilter()}
          sort={{ field: 'app name', order: 'ASC' }}
          currentId={fleetId}
          to={({ id }) => fleetUrl(id, tab)}
          onNavigate={onNavigate}
        >
          {(record) => String(record['app name'])}
        </RecordSwitcher>
      ),
    },
  ];
};

const FleetTrail: React.FC<{ id: string; tab?: string }> = ({ id, tab }) => (
  <Trail crumbs={[...useFleetCrumbs(id, tab), ...tabCrumbs(openTabLabel(fleetTabs, tab))]} />
);

const DeviceTrail: React.FC<{ uuid: string; tab?: string }> = ({ uuid, tab }) => {
  const onNavigate = React.useContext(NavigateContext);
  const definitions = useResourceDefinitions();
  const { data } = useDeviceByUuid(uuid);
  const device: RaRecord | undefined = data?.[0];
  const fleetId = relationshipId(device?.['belongs to-application']) ?? undefined;
  const fleetCrumbs = useFleetCrumbs(fleetId, fleetTabs.devices.path);
  if (!device) return null;
  return (
    <Trail
      crumbs={[
        ...(fleetId == null
          ? listCrumbs(definitions, 'device')
          : [...fleetCrumbs, { label: fleetTabs.devices.label, to: fleetUrl(fleetId, fleetTabs.devices.path) }]),
        {
          label: recordDisplayName(device) ?? uuid,
          to: deviceUrl(uuid),
          switcher: (
            <RecordSwitcher
              name='device'
              resource='device'
              fields={['uuid', 'device name', 'overall status']}
              searchField='device name'
              filter={fleetId == null ? {} : { [FLEET_FILTER]: fleetId }}
              sort={{ field: 'device name', order: 'ASC' }}
              currentId={device.id}
              to={(record) => deviceUrl(String(record.uuid), tab)}
              onNavigate={onNavigate}
            >
              {(record) => (
                <>
                  <Box component='span' sx={ellipsisSx}>
                    {recordDisplayName(record)}
                  </Box>
                  <DeviceStateText state={getDeviceOverallState(record)} />
                </>
              )}
            </RecordSwitcher>
          ),
        },
        ...tabCrumbs(openTabLabel(deviceTabs, tab)),
      ]}
    />
  );
};

const ReleaseTrail: React.FC<{ id: string }> = ({ id }) => {
  const onNavigate = React.useContext(NavigateContext);
  const { data: release } = useGetOne('release', { id });
  const fleetId = relationshipId(release?.['belongs to-application']) ?? undefined;
  const fleetCrumbs = useFleetCrumbs(fleetId, fleetTabs.releases.path);
  if (!release || fleetId == null) return null;
  return (
    <Trail
      crumbs={[
        ...fleetCrumbs,
        { label: fleetTabs.releases.label, to: fleetUrl(fleetId, fleetTabs.releases.path) },
        {
          label: releaseVersionLabel(release),
          switcher: (
            <RecordSwitcher
              name='release'
              resource='release'
              fields={['raw version', 'status']}
              searchField='raw version'
              filter={{ [FLEET_FILTER]: fleetId }}
              sort={{ field: 'created at', order: 'DESC' }}
              currentId={release.id}
              to={(record) => showPath('release', record.id)}
              onNavigate={onNavigate}
            >
              {(record) => (
                <>
                  <Box component='span' sx={ellipsisSx}>
                    {releaseVersionLabel(record)}
                  </Box>
                  {record.status === 'success' ? null : (
                    <Box component='span' sx={{ color: 'text.secondary' }}>
                      {String(record.status)}
                    </Box>
                  )}
                </>
              )}
            </RecordSwitcher>
          ),
        },
      ]}
    />
  );
};

const PageTrail: React.FC = () => {
  const { pathname } = useLocation();
  const definitions = useResourceDefinitions();
  const page = detailPageOf(pathname);
  if (page?.resource === 'application') return <FleetTrail id={page.key} tab={page.tab} />;
  if (page?.resource === 'device') return <DeviceTrail uuid={page.key} tab={page.tab} />;
  if (page?.resource === 'release') return <ReleaseTrail id={page.key} />;
  const route = parseAdminRoute(pathname, Object.keys(definitions));
  if (route.kind === 'dashboard') return <Trail crumbs={startPageCrumbs(definitions)} />;
  // the create and edit pages are popups over their list
  return route.kind === 'resource' ? <Trail crumbs={listCrumbs(definitions, route.resource)} /> : null;
};

const opensElsewhere = (event: React.MouseEvent) =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

export const Breadcrumbs: React.FC = () => {
  const navigate = useNavigate();
  const [menuIsOpen] = useSidebarState();
  // the address waiting for the confirmation to end the running sessions
  const [waiting, setWaiting] = React.useState<string>();
  const onNavigate = React.useCallback<Navigate>((event, to) => {
    if (opensElsewhere(event) || !hasRemoteActivity()) return;
    event.preventDefault();
    setWaiting(to);
  }, []);
  return (
    <NavigateContext.Provider value={onNavigate}>
      {/* right of the menu, or of what stays of it when it is hidden: its button and, with room, the logo */}
      <Box
        sx={{
          // as wide as its text, so that the bar moves it to a line of its own when it does not fit
          flex: '1 1 auto',
          minWidth: 0,
          minHeight: 40,
          display: 'flex',
          alignItems: 'center',
          ml: {
            xs: `${MENU_BUTTON_SPACE}px`,
            sm: `${menuIsOpen ? MENU_WIDTH + PAGE_GAP : MENU_BUTTON_SPACE}px`,
            md: `${MENU_WIDTH + PAGE_GAP}px`,
          },
          color: 'common.white',
        }}
      >
        <PageTrail />
      </Box>
      {waiting !== undefined ? (
        <ConfirmationDialog
          title={t('Leave this device?')}
          content={t('A terminal is connected or a file transfer is running. Leaving the page ends it.')}
          confirmButtonText={t('Leave')}
          onClose={() => setWaiting(undefined)}
          onConfirm={() => navigate(waiting)}
        />
      ) : null}
    </NavigateContext.Provider>
  );
};
