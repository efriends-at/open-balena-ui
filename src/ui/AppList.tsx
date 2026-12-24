import * as React from 'react';
import {
  BulkDeleteButton,
  CreateButton,
  ExportButton,
  FilterButton,
  List as RaList,
  ListPaginationContext,
  Pagination,
  TopToolbar,
  useListContext,
  useListPaginationContext,
  useResourceContext,
  useResourceDefinition,
  useStore,
  type ListProps,
} from 'react-admin';
import { Box, Divider } from '@mui/material';
import { SelectionStateProvider, SelectionSummary } from './listSelection';
import DeselectIcon from '@mui/icons-material/Deselect';
import { ActionMenu, ActionMenuItem } from './ActionMenu';
import { ICON_GAP } from './customTheme';
import GenericFilter from './GenericFilter';
import { GENERIC_FILTER } from '../lib/genericFilter';
import type { ColumnSpec } from '../lib/listColumns';
import { perPageStoreKey } from '../lib/viewSettings';
import { ListSettingsKeyContext, withConfigurableDatagrid } from './ListColumns';
import { ColumnsButtonSlotProvider, FilterChipsSlotProvider } from './FilterChipsSlot';
import { t } from '../i18n';

// List toolbar: "Save Filters" (react-admin's FilterButton; all our filters are alwaysOn, so it only
// offers saved queries) and one "Actions" dropdown holding everything else: the list's own actions
// (create, export, ...) and the actions for the selected rows (delete, device updates, ...), which
// stay disabled while nothing is selected. react-admin's bulk actions bar (a grey overlay that
// slides over the toolbar) is hidden; the Datagrid keeps its `bulkActionButtons` only so that it
// renders the checkboxes.

const flatten = (children: React.ReactNode): React.ReactNode[] =>
  React.Children.toArray(children).flatMap((child) =>
    React.isValidElement(child) && child.type === React.Fragment
      ? flatten((child.props as { children?: React.ReactNode }).children)
      : [child],
  );

/** The given bulk action buttons, disabled without a selection. */
const SelectionActions: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { selectedIds = [] } = useListContext();
  const count = selectedIds.length;
  return (
    <>
      {flatten(children).map((child) =>
        React.isValidElement<{ disabled?: boolean }>(child)
          ? React.cloneElement(child, { disabled: count === 0 || Boolean(child.props.disabled) })
          : child,
      )}
    </>
  );
};

/** react-admin's default list actions without the filter button: create (if any) and export. */
const DefaultActions: React.FC = () => {
  const { hasCreate } = useResourceDefinition();
  const { exporter } = useListContext();
  return (
    <>
      {hasCreate ? <CreateButton /> : null}
      {exporter !== false ? <ExportButton /> : null}
    </>
  );
};

const ListActionsMenu: React.FC<{ base: React.ReactNode; bulk: React.ReactNode }> = ({ base, bulk }) => {
  const { selectedIds = [], onUnselectItems } = useListContext();
  const count = selectedIds.length;
  return (
    <ActionMenu>
      {base}
      {base && bulk ? <Divider sx={{ my: 0.5 }} /> : null}
      {bulk ? <SelectionActions>{bulk}</SelectionActions> : null}
      {bulk ? (
        <ActionMenuItem
          label={t('Clear selection') + (count ? ` (${count})` : '')}
          icon={<DeselectIcon />}
          disabled={count === 0}
          onClick={() => onUnselectItems()}
        />
      ) : null}
    </ActionMenu>
  );
};

// FilterButton's own label is "Add filter"; our filters are all alwaysOn, so it only saves queries.
const saveFiltersSx = {
  '& .add-filter': {
    'fontSize': 0,
    // react-admin's own label is still there, invisible: it must not add a second gap
    'gap': 0,
    '& .MuiButton-startIcon': {
      '& svg': { display: 'none' },
      '&::before': {
        content: '""',
        display: 'block',
        width: '20px',
        height: '20px',
        mask: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z'/%3E%3C/svg%3E")`,
        maskSize: 'contain',
        backgroundColor: 'currentColor',
      },
    },
    '&::after': { content: t(JSON.stringify(t('Save Filters'))), fontSize: '0.8125rem', marginLeft: `${ICON_GAP}px` },
  },
};

// Table cells and column titles never wrap (customTheme) and end in '…' when cut: hovering one
// shows its full text.
const showCutText = (event: React.MouseEvent) => {
  const cell = (event.target as HTMLElement).closest?.('td, th');
  if (!(cell instanceof HTMLElement)) return;
  if (cell.scrollWidth > cell.clientWidth) {
    if (!cell.title) cell.title = cell.innerText.trim();
  } else if (cell.title) {
    cell.removeAttribute('title');
  }
};

export interface AppListProps extends ListProps {
  /**
   * Actions for the selected rows. Default: react-admin's bulk delete. `false` for lists without
   * row selection (Datagrid `bulkActionButtons={false}`).
   */
  bulkActions?: React.ReactNode | false;
  /** Label of the generic field filter button (every list has one); false hides it. */
  genericFilterLabel?: string | false;
  /** false: no "Save Filters" (saved filters are stored per resource, whichever list saved them) */
  savedFilters?: boolean;
  /**
   * Name the columns and rows per page are stored under; default: the resource. For a second, different list of
   * a resource.
   */
  settingsKey?: string;
}

/**
 * Props of a list inside a page or dialog: that page's title and URL and the stored filters and columns
 * of the resource's regular list stay untouched. Such a list needs its own `settingsKey`.
 */
export const embeddedListProps = {
  title: false,
  disableSyncWithLocation: true,
  storeKey: false,
  savedFilters: false,
} as const;

/** The list's pagination; `onPerPage` gets the rows per page the user picks (not those of a link). */
const RememberingPagination: React.FC<React.PropsWithChildren<{ onPerPage: (perPage: number) => void }>> = ({
  onPerPage,
  children,
}) => {
  const pagination = useListPaginationContext();
  const value = React.useMemo(
    () => ({
      ...pagination,
      setPerPage: (perPage: number) => {
        pagination.setPerPage(perPage);
        onPerPage(Number(perPage));
      },
    }),
    [pagination, onPerPage],
  );
  return <ListPaginationContext.Provider value={value}>{children}</ListPaginationContext.Provider>;
};

/** The list's own filters plus the generic field filter (always shown, after the others). */
const withGenericFilter = (
  filters: ListProps['filters'],
  label: string | false,
  columns: ColumnSpec[] | undefined,
): ListProps['filters'] => {
  if (label === false) return filters;
  const generic = (
    <GenericFilter key='generic-filter' source={GENERIC_FILTER} alwaysOn label={label} columns={columns} />
  );
  if (!filters) return [generic];
  return Array.isArray(filters) ? [...filters, generic] : filters;
};

export const List: React.FC<AppListProps> = ({
  actions,
  bulkActions,
  sx,
  genericFilterLabel = 'Filter',
  savedFilters = true,
  settingsKey,
  filters,
  perPage = 10,
  pagination = <Pagination />,
  children,
  ...props
}) => {
  const resource = useResourceContext(props);
  const [storedPerPage, setStoredPerPage] = useStore<number | undefined>(perPageStoreKey(settingsKey ?? resource));
  // the Datagrid gets the column chooser; the generic filter offers the same columns
  const { children: listChildren, declared } = React.useMemo(
    () => withConfigurableDatagrid(children, resource),
    [children, resource],
  );
  const bulk = bulkActions === undefined ? <BulkDeleteButton label='Delete' /> : bulkActions;
  const base = actions === undefined ? <DefaultActions /> : actions;
  const hasMenu = Boolean(base) || bulk !== false;
  // the row below the toolbar that the filters' chips are rendered into (FilterChipsSlot)
  const [chipSlot, setChipSlot] = React.useState<HTMLElement | null>(null);
  const [columnsSlot, setColumnsSlot] = React.useState<HTMLElement | null>(null);
  const toolbar = (
    <TopToolbar sx={{ alignItems: 'center', ...saveFiltersSx }}>
      {savedFilters ? <FilterButton /> : null}
      {hasMenu ? <ListActionsMenu base={base || null} bulk={bulk || null} /> : null}
      {/* the row below: filter chips on the left; selection count and "Manage columns" on the right */}
      <Box className='list-filter-row'>
        <Box ref={setChipSlot} className='list-filter-chips' />
        <Box className='list-row-end'>
          <SelectionSummary />
          <Box ref={setColumnsSlot} className='list-columns-button' />
        </Box>
      </Box>
    </TopToolbar>
  );
  return (
    <ListSettingsKeyContext.Provider value={settingsKey}>
      <SelectionStateProvider>
        <FilterChipsSlotProvider value={chipSlot}>
          <ColumnsButtonSlotProvider value={columnsSlot}>
            <Box sx={{ display: 'contents' }} onMouseOver={showCutText}>
              <RaList
                // no "No X yet" page: an empty list keeps its toolbar and shows an empty table
                empty={false}
                {...props}
                perPage={storedPerPage ?? perPage}
                pagination={
                  pagination && <RememberingPagination onPerPage={setStoredPerPage}>{pagination}</RememberingPagination>
                }
                className={['app-list', props.className].filter(Boolean).join(' ')}
                filters={withGenericFilter(filters, genericFilterLabel, declared)}
                actions={toolbar}
                sx={[{ '& .RaBulkActionsToolbar-toolbar': { display: 'none' } }, ...(Array.isArray(sx) ? sx : [sx])]}
              >
                {listChildren}
              </RaList>
            </Box>
          </ColumnsButtonSlotProvider>
        </FilterChipsSlotProvider>
      </SelectionStateProvider>
    </ListSettingsKeyContext.Provider>
  );
};

export default List;
