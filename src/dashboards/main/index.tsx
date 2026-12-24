import { Box } from '@mui/material';
import * as React from 'react';
import { PAGE_GAP } from '../../ui/layoutSizes';
import { PanelColumn } from '../../ui/Panel';
import {
  ActivityPanel,
  AttentionPanel,
  FleetStatusPanel,
  KeyFigures,
  RolloutsPanel,
  ServicesPanel,
  VersionsPanel,
} from './panels';

/** The start page: does everything run, and what needs a look. */
const Dashboard: React.FC = () => (
  <PanelColumn>
    <KeyFigures />
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' },
        gap: `${PAGE_GAP}px`,
        alignItems: 'start',
      }}
    >
      <PanelColumn>
        <AttentionPanel />
        <ActivityPanel />
      </PanelColumn>
      <PanelColumn>
        <RolloutsPanel />
        <FleetStatusPanel />
        <ServicesPanel />
        <VersionsPanel />
      </PanelColumn>
    </Box>
  </PanelColumn>
);

export default Dashboard;
