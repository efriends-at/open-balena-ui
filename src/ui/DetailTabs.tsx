import * as React from 'react';
import { TabbedShowLayout, type TabbedShowLayoutProps } from 'react-admin';
import { Panel } from './Panel';

/**
 * The tabs of a detail page, routed as .../show, .../show/1, ...: the first one is the dashboard,
 * the others show only their list, full width. The children are TabbedShowLayout.Tab elements.
 */
export const DetailTabs: React.FC<Pick<TabbedShowLayoutProps, 'children'>> = ({ children }) => (
  <TabbedShowLayout
    sx={{
      'p': 0,
      '& > .MuiTabs-root, & .RaTabbedShowLayout-tabs': {
        mx: '7.5px',
        px: '15px',
        backgroundColor: 'background.paper',
        borderRadius: '4px',
        boxShadow: 1,
      },
      '& .RaTabbedShowLayout-content': { p: 0 },
      // react-admin's empty label above a tab's content would move it down a little
      '& .RaTab-row > .RaLabeled-label': { display: 'none' },
    }}
  >
    {children}
  </TabbedShowLayout>
);

/** Full-width card for the content of a tab. */
export const TabCard: React.FC<React.PropsWithChildren> = ({ children }) => (
  <Panel sx={{ margin: '7.5px' }}>{children}</Panel>
);
