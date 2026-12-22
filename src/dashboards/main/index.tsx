import { Box } from '@mui/material';
import * as React from 'react';
import { Title } from 'react-admin';
import { PanelColumn } from '../../ui/Panel';
import { ActivityPanel, AttentionPanel, FleetStatusPanel, KeyFigures, ServicesPanel, VersionsPanel } from './panels';

/** The start page: does everything run, and what needs a look. */
const Dashboard: React.FC = () => (
  <PanelColumn>
    <Title title='Status' />
    <KeyFigures />
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' },
        gap: '15px',
        alignItems: 'start',
      }}
    >
      <PanelColumn>
        <AttentionPanel />
        <ActivityPanel />
      </PanelColumn>
      <PanelColumn>
        <FleetStatusPanel />
        <ServicesPanel />
        <VersionsPanel />
      </PanelColumn>
    </Box>
  </PanelColumn>
);

export default Dashboard;
