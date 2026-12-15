import React from 'react';
import { useLocation } from 'react-router-dom';
import { useGetOne, useResourceDefinitions } from 'react-admin';
import { formatDocumentTitle, parseAdminRoute, resourceTitle, routeTitle } from '../lib/documentTitle';

// Sets the browser window title for every page of the admin layout. By default it is derived from
// the route (menu label, record name); a page that knows better (the device view under its uuid URL)
// overrides it with useDocumentTitle.

const SetOverride = React.createContext<(title: string | undefined) => void>(() => undefined);

export const DocumentTitleProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [override, setOverride] = React.useState<string | undefined>();
  const { pathname } = useLocation();
  const definitions = useResourceDefinitions();
  const resourceKey = Object.keys(definitions).join('\n');
  const route = React.useMemo(() => parseAdminRoute(pathname, resourceKey.split('\n')), [pathname, resourceKey]);
  const definition = route.kind === 'resource' ? definitions[route.resource] : undefined;
  const parent = definition?.options?.menuParent ? definitions[definition.options.menuParent] : undefined;
  const label = definition
    ? resourceTitle(definition.options?.label ?? definition.name, parent?.options?.label)
    : undefined;
  const recordId = route.kind === 'resource' ? route.id : undefined;
  const hasRecordView =
    route.kind === 'resource' && (route.view === 'show' ? definition?.hasShow : definition?.hasEdit);
  // same query as the page's own show / edit controller, so it comes from the cache
  const { data: record } = useGetOne(
    route.kind === 'resource' ? route.resource : 'device',
    { id: recordId },
    { enabled: Boolean(hasRecordView && recordId != null) },
  );
  const title = override ?? routeTitle(route, label, record);

  React.useEffect(() => {
    document.title = title;
  }, [title]);

  return <SetOverride.Provider value={setOverride}>{children}</SetOverride.Provider>;
};

/** Window title "<name> - openBalena" while the calling page is shown. */
export const useDocumentTitle = (name: string | undefined) => {
  const set = React.useContext(SetOverride);
  React.useEffect(() => {
    if (!name) return undefined;
    set(formatDocumentTitle(name));
    return () => set(undefined);
  }, [name, set]);
};
