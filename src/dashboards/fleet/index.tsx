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
import { Panel } from '../../ui/Panel';
import { DeviceList } from '../../components/device';
import { validateFleetName } from '../../lib/fleet';
import FleetDetails from './fleetDetails';
import { FleetConfigVars, FleetEnvVars, FleetTags } from './variableTabs';

/** A fleet's page, built like the device page: a summary with its details and devices, and its variables and tags. */

const FleetSummary: React.FC<{ fleetId: number }> = ({ fleetId }) => {
  const record = useRecordContext();
  if (!record) return null;
  const name = record['app name'];
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' },
        gap: '15px',
        margin: '7.5px',
      }}
    >
      <Panel
        icon={<AppsIcon />}
        title={name}
        tallHeader
        status={
          <FieldEditor
            source='app name'
            title='Fleet name'
            currentValue={name}
            required
            validate={validateFleetName}
            iconOnly
          />
        }
        actions={
          <ActionMenu>
            <FleetAddDeviceRecordButton label='Add device' />
            <DeleteFleetButton size='small' variant='outlined'>
              Delete fleet
            </DeleteFleetButton>
          </ActionMenu>
        }
      >
        <FleetDetails />
      </Panel>
      <Panel
        icon={<DevicesIcon />}
        title='Device Status'
        tallHeader
        actions={
          <Box sx={{ fontSize: 16, fontWeight: 500 }}>
            <FleetDeviceTotal fleetId={fleetId} />
          </Box>
        }
      >
        <FleetDeviceStatus fleetId={fleetId} />
      </Panel>
      <Panel icon={<DevicesIcon />} title='Devices' sx={{ gridColumn: '1 / -1' }}>
        <DeviceList key={fleetId} fleetId={fleetId} />
      </Panel>
    </Box>
  );
};

const FleetTabs: React.FC = () => {
  const record = useRecordContext();
  useDocumentTitle(record?.['app name']);
  if (!record) return <Loading />;
  const fleetId = Number(record.id);
  return (
    <DetailTabs>
      <TabbedShowLayout.Tab label='Summary'>
        <FleetSummary fleetId={fleetId} />
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab label='Config Vars'>
        <TabCard>
          <FleetConfigVars fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab label='Env Vars'>
        <TabCard>
          <FleetEnvVars fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
      <TabbedShowLayout.Tab label='Tags'>
        <TabCard>
          <FleetTags fleetId={fleetId} />
        </TabCard>
      </TabbedShowLayout.Tab>
    </DetailTabs>
  );
};

const FleetTitle: React.FC = () => <>{['Fleet', useRecordContext()?.['app name']].filter(Boolean).join(' ')}</>;

const FleetDashboard: React.FC = () => (
  <Show component='div' title={<FleetTitle />} actions={false}>
    <FleetTabs />
  </Show>
);

export default FleetDashboard;
