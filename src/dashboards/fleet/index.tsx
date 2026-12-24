import * as React from 'react';
import AppsIcon from '@mui/icons-material/Apps';
import DevicesIcon from '@mui/icons-material/Devices';
import { Box } from '@mui/material';
import { Loading, Show, TabbedShowLayout, useRecordContext } from 'react-admin';
import { ActionMenu } from '../../ui/ActionMenu';
import DeleteFleetButton from '../../ui/DeleteFleetButton';
import { DetailTabs, TabCard } from '../../ui/DetailTabs';
import { FleetDeviceStatus, FleetDeviceTotal } from '../../ui/DeviceStatusCounts';
import { useDocumentTitle } from '../../ui/DocumentTitle';
import { FieldEditor } from '../../ui/FieldEditor';
import { FleetAddDeviceRecordButton } from '../../ui/FleetAddDevice';
import { FleetRollouts, RolloutButton } from '../../ui/FleetRollouts';
import { FleetMap } from '../../ui/FleetMap';
import { PAGE_GAP } from '../../ui/layoutSizes';
import { Panel } from '../../ui/Panel';
import { PanelMaximizeProvider, usePanelMaximizeState } from '../../ui/PanelMaximize';
import { DeviceList } from '../../components/device';
import { ReleaseList } from '../../components/release';
import { fleetTabs } from '../../lib/detailPages';
import { validateFleetName } from '../../lib/fleet';
import FleetDetails from './fleetDetails';
import { FleetConfigVars, FleetEnvVars, FleetTags } from './variableTabs';
import { t } from '../../i18n';

/** A fleet's page, built like the device page: a summary, its devices and releases, and its variables and tags. */

const FleetSummary: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const record = useRecordContext();
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const { value: maximizeValue, maximized } = usePanelMaximizeState(summaryRef);
  if (!record) return null;
  const name = record['app name'];
  return (
    <PanelMaximizeProvider value={maximizeValue}>
      <Box
        ref={summaryRef}
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' },
          gap: `${PAGE_GAP}px`,
          // a maximized panel fills the window; the others are hidden, but stay mounted
          ...(maximized && { '&& > :not([data-panel-maximized="true"])': { display: 'none' } }),
        }}
      >
        <Panel
          icon={<AppsIcon />}
          title={name}
          status={
            <FieldEditor
              source='app name'
              title={t('Fleet name')}
              currentValue={name}
              required
              validate={validateFleetName}
              iconOnly
            />
          }
          actions={
            <ActionMenu>
              <FleetAddDeviceRecordButton label={t('Add device')} />
              <RolloutButton fleetId={fleetId} />
              <DeleteFleetButton size='small' variant='outlined'>
                {t('Delete fleet')}
              </DeleteFleetButton>
            </ActionMenu>
          }
        >
          <FleetDetails />
        </Panel>
        <Panel
          icon={<DevicesIcon />}
          title={t('Device Status')}
          actions={
            <Box sx={{ fontSize: 16, fontWeight: 500 }}>
              <FleetDeviceTotal fleetId={fleetId} />
            </Box>
          }
        >
          <FleetDeviceStatus fleetId={fleetId} />
        </Panel>
        <FleetMap fleetId={fleetId} />
      </Box>
    </PanelMaximizeProvider>
  );
};

const FleetTabs: React.FC = () => {
  const record = useRecordContext();
  useDocumentTitle(record?.['app name']);
  if (!record) return <Loading />;
  const fleetId = Number(record.id);
  return (
    <DetailTabs>
      <TabbedShowLayout.Tab {...fleetTabs.summary}>
        <FleetSummary fleetId={fleetId} />
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab {...fleetTabs.devices}>
        <TabCard>
          <DeviceList key={fleetId} fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab {...fleetTabs.releases}>
        <TabCard>
          <ReleaseList key={fleetId} fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab {...fleetTabs.rollouts}>
        <FleetRollouts fleetId={fleetId} />
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab {...fleetTabs.configVars}>
        <TabCard>
          <FleetConfigVars fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab {...fleetTabs.envVars}>
        <TabCard>
          <FleetEnvVars fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab {...fleetTabs.tags}>
        <TabCard>
          <FleetTags fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
    </DetailTabs>
  );
};

const FleetDashboard: React.FC = () => (
  <Show component='div' title={false} actions={false}>
    <FleetTabs />
  </Show>
);

export default FleetDashboard;
