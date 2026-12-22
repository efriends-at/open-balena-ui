import * as React from 'react';
import { defaultExporter, type Exporter } from 'react-admin';
import List, { type AppListProps } from './AppList';
import type { MergedListMeta } from '../lib/mergedLists';

// nested objects are references for the row's buttons, not columns
const exporter: Exporter = (records, ...rest) =>
  defaultExporter(
    records.map((record) =>
      Object.fromEntries(Object.entries(record).filter(([, value]) => typeof value !== 'object')),
    ) as typeof records,
    ...rest,
  );

/**
 * The regular list for rows merged from several resources (lib/mergedLists), shown inside a page or
 * dialog: that page's title and URL and the regular list's stored filters and columns stay untouched.
 */
export const MergedList: React.FC<
  Omit<AppListProps, 'resource' | 'queryOptions'> & { resource: string; meta: MergedListMeta; settingsKey: string }
> = ({ meta, ...props }) => (
  <List
    queryOptions={{ meta }}
    title={false}
    disableSyncWithLocation
    storeKey={false}
    savedFilters={false}
    exporter={exporter}
    {...props}
  />
);

export default MergedList;
