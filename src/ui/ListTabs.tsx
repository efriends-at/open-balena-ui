import * as React from 'react';
import { Tab, Tabs } from '@mui/material';
import { useResourceDefinitions } from 'react-admin';
import { Link, useLocation } from 'react-router-dom';
import { parseAdminRoute } from '../lib/documentTitle';
import { listTabsOf, listUrl } from '../lib/navigation';
import { TabBar } from './DetailTabs';

/** The tabs above a list: the list itself and those of its records' variables, tags or labels. */
export const ListTabs: React.FC = () => {
  const { pathname } = useLocation();
  const definitions = useResourceDefinitions();
  const route = parseAdminRoute(pathname, Object.keys(definitions));
  // the create and edit pages are popups over their list
  const tabs = route.kind === 'resource' && route.view !== 'show' ? listTabsOf(definitions, route.resource) : [];
  if (route.kind !== 'resource' || !tabs.length) return null;
  return (
    <TabBar>
      <Tabs value={route.resource} variant='scrollable' scrollButtons='auto'>
        {tabs.map(({ name, label }) => (
          <Tab key={name} value={name} label={label} component={Link} to={listUrl(name)} />
        ))}
      </Tabs>
    </TabBar>
  );
};
