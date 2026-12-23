import * as React from 'react';
import { TabbedShowLayout, TabbedShowLayoutTabs, type TabbedShowLayoutProps } from 'react-admin';
import { PAGE_GAP } from './layoutSizes';
import { Panel } from './Panel';

/** The panel around a page's tabs, on detail pages and above lists; the page starts below it. */
export const TabBar: React.FC<React.PropsWithChildren> = ({ children }) => (
  // the page is a flex column: without flexShrink 0 a list higher than the window squeezes the bar to a line
  <Panel disablePadding sx={{ px: `${PAGE_GAP}px`, mb: `${PAGE_GAP}px`, flexShrink: 0 }}>
    {children}
  </Panel>
);

// react-admin passes the tabs and their state to this element
const DetailTabBar: React.FC<Partial<React.ComponentProps<typeof TabbedShowLayoutTabs>>> = (props) => (
  <TabBar>
    <TabbedShowLayoutTabs {...props} />
  </TabBar>
);

/**
 * The tabs of a detail page, routed as .../show, .../show/1, ...: the first one is the dashboard,
 * the others show only their list, full width. The children are TabbedShowLayout.Tab elements.
 */
export const DetailTabs: React.FC<Pick<TabbedShowLayoutProps, 'children'>> = ({ children }) => (
  <TabbedShowLayout
    tabs={<DetailTabBar />}
    sx={{
      '& > .MuiDivider-root': { display: 'none' },
      '& .RaTabbedShowLayout-content': { p: 0 },
      // react-admin's empty label above a tab's content would move it down a little
      '& .RaTab-row > .RaLabeled-label': { display: 'none' },
    }}
  >
    {children}
  </TabbedShowLayout>
);

/** Full-width card for the content of a tab. */
export const TabCard: React.FC<React.PropsWithChildren> = ({ children }) => <Panel>{children}</Panel>;
